-- =====================================================================
-- Espace cabinet : un expert-comptable (ou un dirigeant multi-sociétés)
-- suit toutes ses entreprises depuis un seul écran.
-- cabinet_synthese() renvoie une ligne par entreprise dont l'utilisateur
-- est membre, en une seule requête (au lieu de ~10 requêtes par entreprise).
-- SECURITY INVOKER : la RLS de chaque table s'applique telle quelle, la
-- fonction ne voit rien de plus que l'utilisateur lui-même.
-- Justificatif ajouté après coup : verrou renforcé sur les périodes closes.
-- Scénario de contrôle : supabase/tests/120_scenario_cabinet.sql
-- =====================================================================

create or replace function public.cabinet_synthese(p_jour date default current_date)
returns table (
  entreprise_id uuid,
  raison_sociale text,
  siren text,
  forme_juridique text,
  role text,
  regime_tva text,
  regime_fiscal text,
  abonnement_valide boolean,
  exercice_debut date,
  exercice_fin date,
  ca_ht numeric,
  resultat numeric,
  operations_a_traiter integer,
  depenses_sans_justificatif integer,
  factures_brouillon integer,
  tva_debut date,
  tva_fin date,
  tva_collectee numeric,
  tva_deductible numeric,
  precedent_debut date,
  precedent_fin date,
  derniere_cloture date,
  derniere_activite timestamptz
)
language sql stable security invoker set search_path = public as $$
  with adh as (
    select m.entreprise_id, m.role
    from public.membres m
    where m.user_id = auth.uid()
  ),
  ent as (
    select e.*, a.role,
           -- exercice courant : décalé d'autant d'années que nécessaire (comme exerciceCourant() côté code)
           case when p_jour <= e.fin_exercice then 0
                else extract(year from age(p_jour, e.fin_exercice + 1))::int + 1 end as decalage
    from adh a join public.entreprises e on e.id = a.entreprise_id
  ),
  ex as (
    select ent.*,
           (ent.debut_exercice + make_interval(years => ent.decalage))::date as ex_debut,
           (ent.fin_exercice + make_interval(years => ent.decalage))::date as ex_fin,
           -- période de TVA en cours : mois (réel normal), année civile (réel simplifié), aucune (franchise)
           case ent.regime_tva
             when 'reel_normal' then date_trunc('month', p_jour)::date
             when 'reel_simplifie' then date_trunc('year', p_jour)::date
           end as t_debut,
           case ent.regime_tva
             when 'reel_normal' then (date_trunc('month', p_jour) + interval '1 month - 1 day')::date
             when 'reel_simplifie' then (date_trunc('year', p_jour) + interval '1 year - 1 day')::date
           end as t_fin
    from ent
  )
  select
    x.id, x.raison_sociale, x.siren, x.forme_juridique, x.role, x.regime_tva, x.regime_fiscal,
    public.abonnement_valide(x.id),
    x.ex_debut, x.ex_fin,
    coalesce(r.ca_ht, 0), coalesce(r.resultat, 0),
    (select count(*)::int from public.operations_bancaires o where o.entreprise_id = x.id and o.statut = 'a_traiter'),
    -- exercice courant et précédent (le justificatif reste joignable après la clôture)
    (select count(*)::int from public.depenses d
      where d.entreprise_id = x.id and d.justificatif_path is null
        and d.date_depense >= (x.ex_debut - interval '1 year')::date and d.date_depense <= x.ex_fin),
    (select count(*)::int from public.factures f where f.entreprise_id = x.id and f.statut = 'brouillon'),
    x.t_debut, x.t_fin,
    case when x.t_debut is null then null else coalesce(t.collectee, 0) end,
    case when x.t_debut is null then null else coalesce(t.deductible, 0) end,
    -- exercice précédent : n'existe que si l'exercice courant n'est pas le premier, ou si une clôture existe
    case when x.decalage > 0 or c.derniere is not null then (x.ex_debut - interval '1 year')::date end,
    case when x.decalage > 0 or c.derniere is not null then x.ex_debut - 1 end,
    c.derniere,
    nullif(greatest(
      (select max(f.created_at) from public.factures f where f.entreprise_id = x.id),
      (select max(f.emise_le) from public.factures f where f.entreprise_id = x.id),
      (select max(d.created_at) from public.devis d where d.entreprise_id = x.id),
      (select max(d.created_at) from public.depenses d where d.entreprise_id = x.id),
      (select max(p.created_at) from public.paiements p where p.entreprise_id = x.id),
      (select max(o.created_at) from public.ecritures_od o where o.entreprise_id = x.id),
      (select max(b.importee_le) from public.operations_bancaires b where b.entreprise_id = x.id),
      (select max(k.cloture_le) from public.clotures k where k.entreprise_id = x.id),
      '-infinity'::timestamptz
    ), '-infinity'::timestamptz)
  from ex x
  left join lateral (
    select sum(e.credit - e.debit) filter (where e.compte_num like '70%') as ca_ht,
           sum(e.credit - e.debit) as resultat
    from public.ecritures e
    where e.entreprise_id = x.id and e.date_ecriture between x.ex_debut and x.ex_fin and e.compte_num ~ '^[67]'
  ) r on true
  left join lateral (
    select sum(s.tva) filter (where s.sens = 'collectee') as collectee,
           sum(s.tva) filter (where s.sens = 'deductible') as deductible
    from public.synthese_tva(x.id, x.t_debut, x.t_fin) s
    where x.t_debut is not null
  ) t on true
  left join lateral (
    select max(k.fin) as derniere from public.clotures k where k.entreprise_id = x.id
  ) c on true
  order by x.raison_sociale;
$$;
revoke all on function public.cabinet_synthese(date) from public, anon;
grant execute on function public.cabinet_synthese(date) to authenticated;

-- ---------------------------------------------------------------------
-- Justificatif joint après coup : sur une période close, il peut être
-- ajouté (dépense sans justificatif) mais plus remplacé ni retiré.
-- ---------------------------------------------------------------------
create or replace function public.depenses_justificatif_garde()
returns trigger language plpgsql as $$
begin
  if old.justificatif_path is not null
     and new.justificatif_path is distinct from old.justificatif_path
     and (public.date_verrouillee(old.entreprise_id, old.date_depense)
          or public.date_verrouillee(old.entreprise_id, old.date_paiement)) then
    raise exception 'Période clôturée : le justificatif de cette dépense ne peut plus être remplacé ni retiré';
  end if;
  return new;
end;
$$;
revoke all on function public.depenses_justificatif_garde() from public, anon, authenticated;
create trigger depenses_justificatif_garde before update of justificatif_path on public.depenses
  for each row execute function public.depenses_justificatif_garde();
