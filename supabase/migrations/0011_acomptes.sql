-- =====================================================================
-- Factures d'acompte sur devis et facture de solde avec déduction
-- L'acompte est une facture à part entière (TVA exigible à l'encaissement) ;
-- la facture finale reprend le devis et déduit chaque acompte émis, taux par taux.
-- =====================================================================

alter table public.factures add column if not exists est_acompte boolean not null default false;
create index if not exists factures_devis_idx on public.factures(devis_id) where devis_id is not null;

-- Brouillon de facture d'acompte : p_pourcentage du devis, une ligne par taux de TVA
create or replace function public.creer_acompte(p_devis uuid, p_pourcentage numeric)
returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.devis; v_deja numeric; v_lignes jsonb; v_id uuid;
begin
  if p_pourcentage is null or p_pourcentage <= 0 or p_pourcentage >= 100 then
    raise exception 'Pourcentage d''acompte entre 0 et 100 %% exclus';
  end if;
  select * into d from public.devis where id = p_devis for update;
  if not found then raise exception 'Devis introuvable'; end if;
  if d.facture_id is not null then raise exception 'Devis déjà facturé : plus d''acompte possible'; end if;
  if d.statut = 'refuse' then raise exception 'Devis refusé'; end if;
  if d.total_ht <= 0 then raise exception 'Devis sans montant'; end if;

  select coalesce(sum(f.total_ht), 0) into v_deja from public.factures f
    where f.devis_id = d.id and f.est_acompte;
  if v_deja + round(d.total_ht * p_pourcentage / 100, 2) > d.total_ht + 0.005 then
    raise exception 'Les acomptes dépasseraient le montant du devis (déjà % HT)', v_deja;
  end if;

  select jsonb_agg(jsonb_build_object(
           'designation', 'Acompte de ' || trim(to_char(p_pourcentage, 'FM990.##')) || ' % sur devis ' || d.numero
                          || case when d.objet <> '' then ' — ' || d.objet else '' end
                          || case when jsonb_array_length(d.ventilation_tva) > 1 then ' (TVA ' || (v->>'taux') || ' %)' else '' end,
           'quantite', 1, 'unite', '',
           'prix_unitaire_ht', round((v->>'base_ht')::numeric * p_pourcentage / 100, 2),
           'taux_tva', (v->>'taux')::numeric) order by (v->>'taux')::numeric)
    into v_lignes
  from jsonb_array_elements(d.ventilation_tva) v
  where (v->>'base_ht')::numeric > 0;

  insert into public.factures (entreprise_id, client_id, devis_id, est_acompte, objet, lignes, notes)
  values (d.entreprise_id, d.client_id, d.id, true,
          'Acompte sur devis ' || d.numero || case when d.objet <> '' then ' — ' || d.objet else '' end,
          v_lignes, d.notes)
  returning id into v_id;
  if d.statut in ('brouillon', 'envoye') then
    update public.devis set statut = 'accepte', updated_at = now() where id = d.id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.creer_acompte(uuid, numeric) from public, anon;
grant execute on function public.creer_acompte(uuid, numeric) to authenticated;

-- Facture de solde : lignes du devis + déduction de chaque acompte émis (par taux)
create or replace function public.convertir_devis(p_devis_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.devis; v_id uuid; v_deductions jsonb; v_brouillons integer;
begin
  select * into d from public.devis where id = p_devis_id for update;
  if not found then raise exception 'Devis introuvable'; end if;
  if d.facture_id is not null then return d.facture_id; end if;

  select count(*) into v_brouillons from public.factures where devis_id = d.id and est_acompte and statut = 'brouillon';
  if v_brouillons > 0 then raise exception 'Émettez ou supprimez d''abord la facture d''acompte en brouillon'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'designation', 'Déduction acompte ' || f.numero || ' du ' || to_char(f.date_emission, 'DD/MM/YYYY')
                          || case when jsonb_array_length(f.ventilation_tva) > 1 then ' (TVA ' || (v->>'taux') || ' %)' else '' end,
           'quantite', 1, 'unite', '',
           'prix_unitaire_ht', -(v->>'base_ht')::numeric,
           'taux_tva', (v->>'taux')::numeric) order by f.date_emission, f.numero, (v->>'taux')::numeric), '[]'::jsonb)
    into v_deductions
  from public.factures f cross join lateral jsonb_array_elements(f.ventilation_tva) v
  where f.devis_id = d.id and f.est_acompte and f.statut = 'emise' and (v->>'base_ht')::numeric <> 0;

  insert into public.factures (entreprise_id, client_id, devis_id, objet, lignes, notes)
  values (d.entreprise_id, d.client_id, d.id, d.objet, d.lignes || v_deductions, d.notes)
  returning id into v_id;
  update public.devis set facture_id = v_id, statut = 'accepte', updated_at = now() where id = d.id;
  return v_id;
end;
$$;
grant execute on function public.convertir_devis(uuid) to authenticated;

-- La duplication d'une facture d'acompte donne une facture ordinaire
-- (dupliquer_facture n'insère que des colonnes explicites : est_acompte reste à false).
