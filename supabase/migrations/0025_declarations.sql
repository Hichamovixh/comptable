-- =====================================================================
-- Déclarations fiscales préparées depuis la comptabilité (aucun dépôt EDI) :
--  - données de TVA détaillées par régime client, nature, taux et compte
--    (CA3 / CA12), mouvements de comptes par journal (contrôles, 2033-C) ;
--  - liquidation de la TVA d'une période en un clic (OD 445710 / 445660 /
--    445670, comme le modèle d'OD existant « Imputation TVA déductible sur
--    collectée » ; le solde dû reste au crédit du 445710, soldé par
--    « Paiement de TVA » en banque), puis période de TVA verrouillée ;
--  - réintégrations / déductions et paramètres fiscaux mémorisés par exercice.
-- Lecture : tout membre (expert-comptable compris) ; écriture : rôles non
-- « comptable » avec abonnement valide (public.a_acces(…, true)).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Données de TVA d'une période (SECURITY INVOKER : RLS appliquée)
--    Collectée : régime France à l'encaissement (sauf option débits), comme
--    synthese_tva ; opérations hors régime France (UE, export, toujours à 0 %)
--    à la date d'émission. Déductible : à la date de paiement de la dépense.
--    Agrégées (une ligne par sens / régime / nature / taux / compte) : pas de
--    limite de lignes de l'API, pièces sources listées.
-- ---------------------------------------------------------------------
create or replace function public.donnees_tva(p_entreprise uuid, p_debut date, p_fin date)
returns table (sens text, regime text, nature text, taux numeric, compte text, base_ht numeric, tva numeric, nb integer, pieces text[])
language sql stable security invoker set search_path = public as $$
  with s as (select coalesce((select e.tva_sur_debits from public.entreprises e where e.id = p_entreprise), false) as debits),
  collecte as (
    select coalesce(f.client_snapshot->>'regime_tva', 'france') as regime, f.nature,
           (v->>'taux')::numeric as taux,
           case when f.nature = 'biens' then '707000' else '706000' end as compte,
           (case when f.type = 'avoir' then -1 else 1 end) * (v->>'base_ht')::numeric as base_ht,
           (case when f.type = 'avoir' then -1 else 1 end) * (v->>'tva')::numeric as tva,
           f.numero as piece
    from public.factures f cross join lateral jsonb_array_elements(f.ventilation_tva) v, s
    where f.entreprise_id = p_entreprise and f.statut = 'emise'
      and f.date_emission between p_debut and p_fin
      and (s.debits or coalesce(f.client_snapshot->>'regime_tva', 'france') <> 'france')
    union all
    select 'france', f.nature,
           (v->>'taux')::numeric,
           case when f.nature = 'biens' then '707000' else '706000' end,
           (case when f.type = 'avoir' then -1 else 1 end) * round((v->>'base_ht')::numeric * p.montant / nullif(f.total_ttc, 0), 2),
           (case when f.type = 'avoir' then -1 else 1 end) * round((v->>'tva')::numeric * p.montant / nullif(f.total_ttc, 0), 2),
           f.numero
    from public.paiements p
    join public.factures f on f.id = p.facture_id
    cross join lateral jsonb_array_elements(f.ventilation_tva) v, s
    where not s.debits and p.entreprise_id = p_entreprise and p.date_paiement between p_debut and p_fin
      and coalesce(f.client_snapshot->>'regime_tva', 'france') = 'france'
  ),
  deduc as (
    select d.compte, d.montant_ht, d.montant_tva, 'D-' || left(d.id::text, 8) || ' ' || d.fournisseur as piece
    from public.depenses d
    where d.entreprise_id = p_entreprise and d.date_paiement between p_debut and p_fin and d.montant_tva > 0
  )
  select 'collectee'::text, c.regime, c.nature, c.taux, c.compte,
         coalesce(sum(c.base_ht), 0)::numeric(14,2), coalesce(sum(c.tva), 0)::numeric(14,2),
         count(*)::integer, array_agg(distinct c.piece order by c.piece)
  from collecte c group by c.regime, c.nature, c.taux, c.compte
  union all
  select 'deductible'::text, 'france'::text, 'achats'::text, null::numeric, d.compte,
         sum(d.montant_ht)::numeric(14,2), sum(d.montant_tva)::numeric(14,2),
         count(*)::integer, array_agg(distinct d.piece order by d.piece)
  from deduc d group by d.compte
  order by 1, 2, 3, 4, 5;
$$;
revoke all on function public.donnees_tva(uuid, date, date) from public, anon;
grant execute on function public.donnees_tva(uuid, date, date) to authenticated;

-- Mouvements de comptes d'une période par journal (contrôles TVA, tableau des immobilisations 2033-C)
create or replace function public.mouvements_comptes(p_entreprise uuid, p_debut date, p_fin date)
returns table (compte_num text, journal_code text, debit numeric, credit numeric)
language sql stable security invoker set search_path = public as $$
  select e.compte_num, e.journal_code, sum(e.debit)::numeric(14,2), sum(e.credit)::numeric(14,2)
  from public.ecritures e
  where e.entreprise_id = p_entreprise and e.date_ecriture between p_debut and p_fin
  group by e.compte_num, e.journal_code
  order by e.compte_num, e.journal_code;
$$;
revoke all on function public.mouvements_comptes(uuid, date, date) from public, anon;
grant execute on function public.mouvements_comptes(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Déclarations de TVA liquidées (écriture uniquement par liquider_tva)
-- ---------------------------------------------------------------------
create table public.declarations_tva (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  formulaire text not null check (formulaire in ('CA3', 'CA12')),
  debut date not null,
  fin date not null,
  piece_ref text not null,
  collectee numeric(14,2) not null,
  deductible numeric(14,2) not null,
  credit_anterieur numeric(14,2) not null default 0,
  credit_impute numeric(14,2) not null default 0,
  acomptes numeric(14,2) not null default 0,
  tva_nette numeric(14,2) not null default 0,
  credit_a_reporter numeric(14,2) not null default 0,
  cases jsonb not null default '{}'::jsonb,
  liquidee_le timestamptz not null default now(),
  liquidee_par uuid default auth.uid(),
  unique (entreprise_id, debut),
  check (fin >= debut)
);
create index declarations_tva_entreprise_idx on public.declarations_tva(entreprise_id, fin);
alter table public.declarations_tva enable row level security;
create policy declarations_tva_lecture on public.declarations_tva for select to authenticated using (public.a_acces(entreprise_id));
-- Aucune politique d'écriture : liquider_tva() / annuler_liquidation_tva() seulement.

-- ---------------------------------------------------------------------
-- 3. Saisies fiscales mémorisées par exercice
-- ---------------------------------------------------------------------
create table public.declarations_parametres (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  formulaire text not null check (formulaire in ('CA12', 'LIASSE')),
  fin date not null,
  valeurs jsonb not null default '{}'::jsonb check (jsonb_typeof(valeurs) = 'object' and length(valeurs::text) <= 4000),
  maj_le timestamptz not null default now(),
  unique (entreprise_id, formulaire, fin)
);

create table public.declarations_ajustements (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  exercice_fin date not null,
  sens text not null check (sens in ('reintegration', 'deduction')),
  nature text not null check (nature ~ '^[a-z_]{1,40}$'),
  libelle text not null check (length(trim(libelle)) between 1 and 200),
  montant numeric(14,2) not null check (montant > 0),
  created_at timestamptz not null default now()
);
create index declarations_ajustements_idx on public.declarations_ajustements(entreprise_id, exercice_fin);

do $$
declare t text;
begin
  foreach t in array array['declarations_parametres', 'declarations_ajustements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.a_acces(entreprise_id))', t || '_lecture', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.a_acces(entreprise_id, true))', t || '_ajout', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true))', t || '_maj', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.a_acces(entreprise_id, true))', t || '_suppression', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Liquidation de la TVA d'une période
--    C = TVA collectée exigible, D = TVA déductible, K = crédit antérieur
--    (solde débiteur du 445670 avant la période), A = acomptes (CA12).
--    OD : 445710 / 445660 (imputation), 445670 / 445660 (excédent →
--    crédit), 445670 / 445710 (avoirs nets), 445710 / 445670 (crédit imputé).
--    Le solde restant au crédit du 445710 est la TVA à payer.
-- ---------------------------------------------------------------------
create or replace function public.liquider_tva(
  p_entreprise uuid, p_formulaire text, p_debut date, p_fin date, p_acomptes numeric default 0, p_cases jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_regime text; v_c numeric(14,2); v_d numeric(14,2); v_k numeric(14,2); v_a numeric(14,2);
  v_pos numeric(14,2); v_e1 numeric(14,2); v_e2 numeric(14,2); v_e3 numeric(14,2); v_e4 numeric(14,2);
  v_nette numeric(14,2); v_credit numeric(14,2); v_piece text; v_lib text; v_id uuid; d public.declarations_tva;
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  if p_formulaire is null or p_formulaire not in ('CA3', 'CA12') then raise exception 'Formulaire inconnu (CA3 ou CA12)'; end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then raise exception 'Période invalide'; end if;
  select e.regime_tva into v_regime from public.entreprises e where e.id = p_entreprise;
  if v_regime = 'franchise' then raise exception 'Franchise en base de TVA : aucune déclaration à déposer'; end if;
  if p_fin >= current_date then raise exception 'La période n''est pas terminée (fin le %)', to_char(p_fin, 'DD/MM/YYYY'); end if;
  if p_formulaire = 'CA3' and (extract(day from p_debut) <> 1
       or p_fin not in ((date_trunc('month', p_debut) + interval '1 month - 1 day')::date,
                        (date_trunc('month', p_debut) + interval '3 months - 1 day')::date)) then
    raise exception 'Une CA3 couvre un mois ou un trimestre civil';
  end if;
  if p_formulaire = 'CA12' and p_fin > (p_debut + interval '24 months')::date then
    raise exception 'Une CA12 couvre une année (ou un exercice de 24 mois au plus)';
  end if;
  if p_cases is null or jsonb_typeof(p_cases) <> 'object' or length(p_cases::text) > 20000 then
    raise exception 'Détail des cases invalide';
  end if;
  v_a := case when p_formulaire = 'CA12' then round(coalesce(p_acomptes, 0), 2) else 0 end;
  if v_a < 0 then raise exception 'Acomptes positifs attendus'; end if;

  select * into d from public.declarations_tva x
    where x.entreprise_id = p_entreprise and x.debut <= p_fin and x.fin >= p_debut limit 1;
  if found then
    raise exception 'Période déjà déclarée (% du % au %)', d.formulaire, to_char(d.debut, 'DD/MM/YYYY'), to_char(d.fin, 'DD/MM/YYYY');
  end if;
  if exists (select 1 from public.declarations_tva x where x.entreprise_id = p_entreprise and x.debut > p_fin) then
    raise exception 'Une période postérieure est déjà déclarée : annulez-la d''abord (report de crédit)';
  end if;

  select coalesce(sum(t.tva) filter (where t.sens = 'collectee' and t.regime = 'france'), 0),
         coalesce(sum(t.tva) filter (where t.sens = 'deductible'), 0)
    into v_c, v_d
    from public.donnees_tva(p_entreprise, p_debut, p_fin) t;
  select greatest(coalesce(sum(e.debit - e.credit), 0), 0) into v_k
    from public.ecritures e where e.entreprise_id = p_entreprise and e.compte_num = '445670' and e.date_ecriture < p_debut;

  v_pos := greatest(v_c, 0);
  v_e1 := least(v_d, v_pos);
  v_e2 := v_d - v_e1;
  v_e3 := greatest(-v_c, 0);
  v_e4 := least(v_k, v_pos - v_e1);
  v_nette := v_c - v_d - v_k;
  v_credit := greatest(-v_nette, 0);
  v_nette := greatest(v_nette, 0);

  v_piece := 'TVA-' || p_formulaire || '-' || to_char(p_fin, 'YYYYMM');
  v_lib := 'Liquidation TVA ' || p_formulaire || ' du ' || to_char(p_debut, 'DD/MM/YYYY') || ' au ' || to_char(p_fin, 'DD/MM/YYYY');
  if v_e1 > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (p_entreprise, p_fin, 'OD', v_lib || ' : TVA déductible imputée', '445710', '445660', v_e1, v_piece);
  end if;
  if v_e2 > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (p_entreprise, p_fin, 'OD', v_lib || ' : excédent de TVA déductible (crédit)', '445670', '445660', v_e2, v_piece);
  end if;
  if v_e3 > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (p_entreprise, p_fin, 'OD', v_lib || ' : TVA collectée négative (avoirs)', '445670', '445710', v_e3, v_piece);
  end if;
  if v_e4 > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (p_entreprise, p_fin, 'OD', v_lib || ' : crédit antérieur imputé', '445710', '445670', v_e4, v_piece);
  end if;

  insert into public.declarations_tva (entreprise_id, formulaire, debut, fin, piece_ref, collectee, deductible, credit_anterieur,
                                       credit_impute, acomptes, tva_nette, credit_a_reporter, cases)
  values (p_entreprise, p_formulaire, p_debut, p_fin, v_piece, v_c, v_d, v_k, v_e4, v_a, v_nette, v_credit, p_cases)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.liquider_tva(uuid, text, date, date, numeric, jsonb) from public, anon;
grant execute on function public.liquider_tva(uuid, text, date, date, numeric, jsonb) to authenticated;

-- Annulation de la dernière déclaration (administrateur) : OD supprimées, période déverrouillée
create or replace function public.annuler_liquidation_tva(p_declaration uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.declarations_tva;
begin
  select * into d from public.declarations_tva where id = p_declaration for update;
  if not found or not public.est_admin(d.entreprise_id) or not public.a_acces(d.entreprise_id, true) then
    raise exception 'Accès refusé';
  end if;
  if exists (select 1 from public.declarations_tva x where x.entreprise_id = d.entreprise_id and x.debut > d.fin) then
    raise exception 'Annulez d''abord la déclaration de la période suivante';
  end if;
  delete from public.declarations_tva where id = d.id;
  perform set_config('compta.liquidation_tva', 'on', true);
  delete from public.ecritures_od where entreprise_id = d.entreprise_id and journal = 'OD' and piece_ref = d.piece_ref;
  perform set_config('compta.liquidation_tva', 'off', true);
end;
$$;
revoke all on function public.annuler_liquidation_tva(uuid) from public, anon;
grant execute on function public.annuler_liquidation_tva(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Verrouillage des périodes de TVA déclarées
--    Encaissements (TVA sur encaissements, facture avec TVA), dépenses avec
--    TVA par leur date de paiement, émission de facture, OD de liquidation.
--    Joindre un justificatif reste possible.
-- ---------------------------------------------------------------------
create or replace function public._garde_tva_declaree()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ent uuid; v_dates date[] := array[]::date[]; d public.declarations_tva; v_debits boolean; v_tva numeric;
begin
  if tg_op = 'DELETE' then v_ent := old.entreprise_id; else v_ent := new.entreprise_id; end if;
  if not exists (select 1 from public.declarations_tva x where x.entreprise_id = v_ent) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_table_name = 'paiements' then
    select e.tva_sur_debits into v_debits from public.entreprises e where e.id = v_ent;
    select f.total_tva into v_tva from public.factures f
      where f.id = case when tg_op = 'DELETE' then old.facture_id else new.facture_id end;
    if not coalesce(v_debits, false) and coalesce(v_tva, 0) <> 0 then
      v_dates := case tg_op when 'INSERT' then array[new.date_paiement] when 'DELETE' then array[old.date_paiement]
                 else array[old.date_paiement, new.date_paiement] end;
    end if;
  elsif tg_table_name = 'depenses' then
    if tg_op = 'INSERT' then
      if new.montant_tva > 0 then v_dates := array[new.date_paiement]; end if;
    elsif tg_op = 'DELETE' then
      if old.montant_tva > 0 then v_dates := array[old.date_paiement]; end if;
    elsif (old.date_paiement, old.montant_ht, old.montant_tva, old.compte)
          is distinct from (new.date_paiement, new.montant_ht, new.montant_tva, new.compte)
          and (old.montant_tva > 0 or new.montant_tva > 0) then
      v_dates := array[old.date_paiement, new.date_paiement];
    end if;
  elsif tg_table_name = 'factures' then
    if tg_op = 'UPDATE' and old.statut = 'brouillon' and new.statut = 'emise' then
      v_dates := array[new.date_emission];
    end if;
  elsif tg_table_name = 'ecritures_od' then
    if coalesce(current_setting('compta.liquidation_tva', true), '') <> 'on'
       and tg_op in ('UPDATE', 'DELETE')
       and exists (select 1 from public.declarations_tva x where x.entreprise_id = v_ent and x.piece_ref = old.piece_ref)
       and old.journal = 'OD' then
      raise exception 'Écriture de liquidation de TVA : annulez la déclaration (Déclarations › TVA) au lieu de la modifier';
    end if;
  end if;

  select x.* into d from public.declarations_tva x, unnest(v_dates) u(jour)
    where x.entreprise_id = v_ent and u.jour is not null and u.jour between x.debut and x.fin
    order by x.debut limit 1;
  if found then
    raise exception 'Période de TVA déclarée (% du % au %) : modification impossible. Datez l''opération après le % ou annulez d''abord la déclaration.',
      d.formulaire, to_char(d.debut, 'DD/MM/YYYY'), to_char(d.fin, 'DD/MM/YYYY'), to_char(d.fin, 'DD/MM/YYYY');
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public._garde_tva_declaree() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on function public._garde_tva_declaree() from service_role';
  end if;
end $$;

create trigger paiements_tva_declaree before insert or update or delete on public.paiements
  for each row execute function public._garde_tva_declaree();
create trigger depenses_tva_declaree before insert or update or delete on public.depenses
  for each row execute function public._garde_tva_declaree();
create trigger factures_tva_declaree before update on public.factures
  for each row execute function public._garde_tva_declaree();
create trigger od_tva_declaree before update or delete on public.ecritures_od
  for each row execute function public._garde_tva_declaree();
