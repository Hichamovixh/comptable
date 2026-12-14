-- =====================================================================
-- Avoirs et reste dû : un avoir émis réduit la créance client (411000)
-- comme un encaissement. Jusqu'ici, une facture entièrement annulée par
-- avoir restait « due » : elle apparaissait dans les relances (et partait
-- en relance automatique par email au client) et acceptait encore un
-- encaissement de son montant total.
-- =====================================================================

-- Total TTC des avoirs émis sur une facture (0 si aucun)
create or replace function public.avoirs_emis(p_facture uuid)
returns numeric language sql stable security invoker set search_path = public as $$
  select coalesce(sum(a.total_ttc), 0)::numeric(14,2) from public.factures a
  where a.facture_origine_id = p_facture and a.type = 'avoir' and a.statut = 'emise';
$$;
revoke all on function public.avoirs_emis(uuid) from public, anon;
grant execute on function public.avoirs_emis(uuid) to authenticated, service_role;

-- Relances : reste dû = TTC − encaissements − avoirs émis
create or replace function public.relances_a_faire(p_entreprise uuid, p_date date default current_date)
returns table (facture_id uuid, numero text, client text, email text, reste numeric, date_echeance date,
               jours_retard integer, niveau smallint, derniere_relance date)
language sql stable security invoker set search_path = public as $$
  with f as (
    select f.id, f.numero, coalesce(f.client_snapshot->>'nom', '') as client,
           coalesce(c.email, f.client_snapshot->>'email', '') as email,
           f.total_ttc - coalesce((select sum(p.montant) from public.paiements p where p.facture_id = f.id), 0)
             - public.avoirs_emis(f.id) as reste,
           f.date_echeance, (p_date - f.date_echeance) as jours,
           (select max(r.niveau) from public.relances r where r.facture_id = f.id) as fait,
           (select max(r.envoyee_le)::date from public.relances r where r.facture_id = f.id) as derniere
    from public.factures f join public.clients c on c.id = f.client_id
    where f.entreprise_id = p_entreprise and f.statut = 'emise' and f.type = 'facture' and f.date_echeance < p_date
  )
  select id, numero, client, email, reste, date_echeance, jours, public.niveau_relance_du(jours), derniere
  from f
  where reste > 0.005 and public.niveau_relance_du(jours) > coalesce(fait, 0)
  order by jours desc;
$$;
grant execute on function public.relances_a_faire(uuid, date) to authenticated;

-- Encaissement plafonné au reste dû, avoirs émis déduits
create or replace function public.paiements_garde()
returns trigger language plpgsql as $$
declare f public.factures; v_deja numeric(14,2); v_avoirs numeric(14,2);
begin
  select * into f from public.factures where id = new.facture_id;
  if not found or f.statut <> 'emise' then
    raise exception 'Encaissement possible uniquement sur une facture émise';
  end if;
  if f.entreprise_id <> new.entreprise_id then raise exception 'Entreprise incohérente'; end if;
  select coalesce(sum(montant), 0) into v_deja from public.paiements
    where facture_id = new.facture_id and id <> new.id;
  v_avoirs := case when f.type = 'facture' then public.avoirs_emis(f.id) else 0 end;
  -- Seule une hausse est contrôlée : un encaissement antérieur à l'avoir reste modifiable à la baisse
  if (tg_op = 'INSERT' or new.montant > old.montant) and v_deja + new.montant > f.total_ttc - v_avoirs + 0.005 then
    raise exception 'Montant supérieur au reste dû (%)', greatest(f.total_ttc - v_avoirs - v_deja, 0);
  end if;
  return new;
end;
$$;
