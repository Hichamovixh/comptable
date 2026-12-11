-- =====================================================================
-- Pilotage : chiffre d'affaires et encaissements par mois
-- =====================================================================

create or replace function public.ca_mensuel(p_entreprise uuid, p_debut date, p_fin date)
returns table (mois date, ca_ht numeric, encaisse numeric)
language sql stable security invoker set search_path = public as $$
  with m as (
    select generate_series(date_trunc('month', p_debut)::date, date_trunc('month', p_fin)::date, interval '1 month')::date as mois
  ),
  ca as (
    select date_trunc('month', date_ecriture)::date as mois, sum(credit - debit) as v
    from public.ecritures
    where entreprise_id = p_entreprise and compte_num like '70%' and date_ecriture between p_debut and p_fin
    group by 1
  ),
  enc as (
    select date_trunc('month', p.date_paiement)::date as mois,
           sum(case when f.type = 'avoir' then -p.montant else p.montant end) as v
    from public.paiements p join public.factures f on f.id = p.facture_id
    where p.entreprise_id = p_entreprise and p.date_paiement between p_debut and p_fin
    group by 1
  )
  select m.mois, coalesce(ca.v, 0), coalesce(enc.v, 0)
  from m left join ca on ca.mois = m.mois left join enc on enc.mois = m.mois
  order by m.mois;
$$;
grant execute on function public.ca_mensuel(uuid, date, date) to authenticated;
