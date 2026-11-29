-- =====================================================================
-- Banque : import de relevés (CSV/OFX) et rapprochement
-- Les opérations bancaires ne génèrent pas d'écriture : elles sont la
-- preuve externe. Le rapprochement crée/relie l'encaissement, la dépense
-- ou l'OD qui, eux, alimentent le compte 512.
-- =====================================================================

create table public.operations_bancaires (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  date_operation date not null,
  libelle text not null default '',
  montant numeric(14,2) not null check (montant <> 0), -- > 0 crédit, < 0 débit
  empreinte text not null,                              -- anti-doublon à l'import
  statut text not null default 'a_traiter' check (statut in ('a_traiter', 'rapprochee', 'ignoree')),
  paiement_id uuid references public.paiements(id) on delete set null,
  depense_id uuid references public.depenses(id) on delete set null,
  od_id uuid references public.ecritures_od(id) on delete set null,
  importee_le timestamptz not null default now(),
  unique (entreprise_id, empreinte)
);
create index operations_entreprise_idx on public.operations_bancaires(entreprise_id, statut, date_operation desc);

alter table public.operations_bancaires enable row level security;
create policy operations_bancaires_lecture on public.operations_bancaires for select to authenticated
  using (public.a_acces(entreprise_id));
create policy operations_bancaires_ajout on public.operations_bancaires for insert to authenticated
  with check (public.a_acces(entreprise_id, true));
create policy operations_bancaires_maj on public.operations_bancaires for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));
create policy operations_bancaires_suppression on public.operations_bancaires for delete to authenticated
  using (public.a_acces(entreprise_id, true) and statut <> 'rapprochee');

-- Verrouille une opération à traiter (RLS + rôle écriture)
create or replace function public._operation_a_traiter(p_op uuid)
returns public.operations_bancaires language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires;
begin
  select * into o from public.operations_bancaires where id = p_op for update;
  if not found then raise exception 'Opération introuvable'; end if;
  if not public.a_acces(o.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  if o.statut <> 'a_traiter' then raise exception 'Opération déjà traitée'; end if;
  return o;
end;
$$;

-- Crédit bancaire = encaissement d'une facture
create or replace function public.rapprocher_facture(p_op uuid, p_facture uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; f public.factures; v_id uuid;
begin
  o := public._operation_a_traiter(p_op);
  if o.montant <= 0 then raise exception 'Un débit ne peut pas encaisser une facture'; end if;
  select * into f from public.factures where id = p_facture and entreprise_id = o.entreprise_id;
  if not found or f.type <> 'facture' then raise exception 'Facture introuvable'; end if;
  insert into public.paiements (entreprise_id, facture_id, date_paiement, montant, mode, reference)
  values (o.entreprise_id, f.id, o.date_operation, o.montant, 'virement', left(o.libelle, 120))
  returning id into v_id;
  update public.operations_bancaires set statut = 'rapprochee', paiement_id = v_id where id = o.id;
  return v_id;
end;
$$;

-- Débit bancaire = paiement d'une dépense déjà saisie
create or replace function public.rapprocher_depense(p_op uuid, p_depense uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; d public.depenses;
begin
  o := public._operation_a_traiter(p_op);
  if o.montant >= 0 then raise exception 'Un crédit ne peut pas régler une dépense'; end if;
  select * into d from public.depenses where id = p_depense and entreprise_id = o.entreprise_id for update;
  if not found then raise exception 'Dépense introuvable'; end if;
  if d.date_paiement is not null then raise exception 'Dépense déjà payée'; end if;
  if abs(d.montant_ttc + o.montant) > 0.01 then
    raise exception 'Montants différents (dépense % / banque %)', d.montant_ttc, -o.montant;
  end if;
  update public.depenses set date_paiement = o.date_operation where id = d.id;
  update public.operations_bancaires set statut = 'rapprochee', depense_id = d.id where id = o.id;
  return d.id;
end;
$$;

-- Débit bancaire sans facture saisie : crée la dépense payée
create or replace function public.creer_depense_depuis_operation(
  p_op uuid, p_fournisseur text, p_compte text, p_taux_tva numeric, p_libelle text default ''
) returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; v_id uuid; v_ttc numeric(14,2); v_ht numeric(14,2); v_franchise boolean;
begin
  o := public._operation_a_traiter(p_op);
  if o.montant >= 0 then raise exception 'Seul un débit peut devenir une dépense'; end if;
  if p_taux_tva not in (0, 2.1, 5.5, 10, 20) then raise exception 'Taux de TVA invalide'; end if;
  select regime_tva = 'franchise' into v_franchise from public.entreprises where id = o.entreprise_id;
  v_ttc := -o.montant;
  v_ht := case when v_franchise then v_ttc else round(v_ttc / (1 + p_taux_tva / 100), 2) end;
  insert into public.depenses (entreprise_id, date_depense, fournisseur, libelle, compte, montant_ht, montant_tva, date_paiement)
  values (o.entreprise_id, o.date_operation, coalesce(nullif(trim(p_fournisseur), ''), left(o.libelle, 80)),
          coalesce(nullif(trim(p_libelle), ''), left(o.libelle, 200)), p_compte, v_ht, v_ttc - v_ht, o.date_operation)
  returning id into v_id;
  update public.operations_bancaires set statut = 'rapprochee', depense_id = v_id where id = o.id;
  return v_id;
end;
$$;

-- Mouvement hors ventes/achats (apport, compte courant, TVA, IS, frais…) : OD de banque
create or replace function public.creer_od_depuis_operation(p_op uuid, p_contrepartie text, p_libelle text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; v_id uuid;
begin
  o := public._operation_a_traiter(p_op);
  if p_contrepartie = '512000' then raise exception 'Contrepartie invalide'; end if;
  insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (o.entreprise_id, o.date_operation, 'BQ', coalesce(nullif(trim(p_libelle), ''), left(o.libelle, 200)),
          case when o.montant > 0 then '512000' else p_contrepartie end,
          case when o.montant > 0 then p_contrepartie else '512000' end,
          abs(o.montant), 'REL-' || left(o.id::text, 8))
  returning id into v_id;
  update public.operations_bancaires set statut = 'rapprochee', od_id = v_id where id = o.id;
  return v_id;
end;
$$;

-- Annulation : supprime ce que le rapprochement a créé (encaissement / OD) ou dé-paye la dépense
create or replace function public.annuler_rapprochement(p_op uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires;
begin
  select * into o from public.operations_bancaires where id = p_op for update;
  if not found then raise exception 'Opération introuvable'; end if;
  if not public.a_acces(o.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  update public.operations_bancaires
    set statut = 'a_traiter', paiement_id = null, depense_id = null, od_id = null where id = o.id;
  if o.paiement_id is not null then delete from public.paiements where id = o.paiement_id; end if;
  if o.od_id is not null then delete from public.ecritures_od where id = o.od_id; end if;
  if o.depense_id is not null then update public.depenses set date_paiement = null where id = o.depense_id; end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'rapprocher_facture(uuid, uuid)', 'rapprocher_depense(uuid, uuid)',
    'creer_depense_depuis_operation(uuid, text, text, numeric, text)',
    'creer_od_depuis_operation(uuid, text, text)', 'annuler_rapprochement(uuid)', '_operation_a_traiter(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
