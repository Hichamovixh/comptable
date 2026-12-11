-- =====================================================================
-- Clôture d'exercice : verrouillage des périodes closes, à-nouveaux
-- (soldes d'ouverture calculés), affectation du résultat.
-- Les écritures étant dérivées des documents, le résultat des exercices
-- passés est présenté sur le compte 120000 « Résultat en attente
-- d'affectation » ; l'affectation (OD) le solde vers réserves / dividendes /
-- report à nouveau.
-- =====================================================================

insert into public.plan_comptes (numero, libelle, usage_depense) values
  ('106100', 'Réserve légale', false),
  ('106800', 'Autres réserves', false),
  ('457000', 'Associés - dividendes à payer', false)
on conflict (numero) do nothing;

create table public.clotures (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  debut date not null,
  fin date not null,
  resultat numeric(14,2) not null,
  cloture_le timestamptz not null default now(),
  cloture_par uuid default auth.uid(),
  affecte_le date,
  reserve_legale numeric(14,2),
  dividendes numeric(14,2),
  report_a_nouveau numeric(14,2),
  unique (entreprise_id, fin),
  check (fin > debut)
);
alter table public.clotures enable row level security;
create policy clotures_lecture on public.clotures for select to authenticated using (public.a_acces(entreprise_id));
-- Écriture uniquement via les fonctions ci-dessous (administrateurs).

create or replace function public.date_verrouillee(p_entreprise uuid, p_date date)
returns boolean language sql stable security definer set search_path = public as $$
  select p_date is not null and exists (select 1 from public.clotures c where c.entreprise_id = p_entreprise and p_date <= c.fin);
$$;
revoke all on function public.date_verrouillee(uuid, date) from public, anon;
grant execute on function public.date_verrouillee(uuid, date) to authenticated;

-- ---------- Verrouillage des tables comptables ----------
create or replace function public.garde_periode()
returns trigger language plpgsql as $$
declare v_ent uuid; v_dates date[]; v_change boolean := true;
begin
  if tg_op = 'DELETE' then v_ent := old.entreprise_id; else v_ent := new.entreprise_id; end if;

  if tg_table_name = 'paiements' then
    v_dates := case tg_op when 'INSERT' then array[new.date_paiement] when 'DELETE' then array[old.date_paiement]
               else array[old.date_paiement, new.date_paiement] end;
  elsif tg_table_name = 'ecritures_od' then
    v_dates := case tg_op when 'INSERT' then array[new.date_ecriture] when 'DELETE' then array[old.date_ecriture]
               else array[old.date_ecriture, new.date_ecriture] end;
  elsif tg_table_name = 'depenses' then
    v_dates := case tg_op when 'INSERT' then array[new.date_depense, new.date_paiement]
               when 'DELETE' then array[old.date_depense, old.date_paiement]
               else array[old.date_depense, old.date_paiement, new.date_depense, new.date_paiement] end;
    if tg_op = 'UPDATE' then
      -- joindre un justificatif après clôture reste permis
      v_change := (old.date_depense, old.date_paiement, old.montant_ht, old.montant_tva, old.compte, old.fournisseur)
        is distinct from (new.date_depense, new.date_paiement, new.montant_ht, new.montant_tva, new.compte, new.fournisseur);
    end if;
  end if;

  if v_change and exists (select 1 from unnest(v_dates) d where public.date_verrouillee(v_ent, d)) then
    raise exception 'Période clôturée : modification impossible (rouvrez l''exercice ou enregistrez l''opération sur l''exercice en cours)';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger paiements_periode before insert or update or delete on public.paiements
  for each row execute function public.garde_periode();
create trigger depenses_periode before insert or update or delete on public.depenses
  for each row execute function public.garde_periode();
create trigger od_periode before insert or update or delete on public.ecritures_od
  for each row execute function public.garde_periode();

-- Émission d'une facture datée dans une période close
create or replace function public.factures_periode()
returns trigger language plpgsql as $$
begin
  if old.statut = 'brouillon' and new.statut = 'emise' and public.date_verrouillee(new.entreprise_id, new.date_emission) then
    raise exception 'Période clôturée : émettez la facture à une date de l''exercice en cours';
  end if;
  return new;
end;
$$;
create trigger factures_periode before update on public.factures
  for each row execute function public.factures_periode();

-- ---------- Clôture / réouverture ----------
create or replace function public.cloturer_exercice(p_entreprise uuid, p_debut date, p_fin date)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_derniere date; v_resultat numeric(14,2);
begin
  if not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Réservé aux administrateurs (abonnement actif)';
  end if;
  if p_fin >= current_date then raise exception 'L''exercice n''est pas terminé (fin le %)', to_char(p_fin, 'DD/MM/YYYY'); end if;
  select max(fin) into v_derniere from public.clotures where entreprise_id = p_entreprise;
  if v_derniere is not null and p_debut <> v_derniere + 1 then
    raise exception 'L''exercice doit commencer le lendemain de la dernière clôture (%)', to_char(v_derniere + 1, 'DD/MM/YYYY');
  end if;
  if v_derniere is not null and p_fin <= v_derniere then raise exception 'Exercice déjà clôturé'; end if;

  select coalesce(sum(credit - debit), 0) into v_resultat
  from public.ecritures
  where entreprise_id = p_entreprise and date_ecriture between p_debut and p_fin and compte_num ~ '^[67]';

  insert into public.clotures (entreprise_id, debut, fin, resultat) values (p_entreprise, p_debut, p_fin, v_resultat);
  return v_resultat;
end;
$$;
revoke all on function public.cloturer_exercice(uuid, date, date) from public, anon;
grant execute on function public.cloturer_exercice(uuid, date, date) to authenticated;

-- Réouverture de la dernière clôture (avant dépôt des comptes), si son résultat n'est pas encore affecté
create or replace function public.rouvrir_exercice(p_entreprise uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures;
begin
  if not public.est_admin(p_entreprise) then raise exception 'Réservé aux administrateurs'; end if;
  select * into c from public.clotures where entreprise_id = p_entreprise order by fin desc limit 1;
  if not found then raise exception 'Aucun exercice clôturé'; end if;
  if c.affecte_le is not null then raise exception 'Résultat déjà affecté : annulez d''abord l''affectation'; end if;
  delete from public.clotures where id = c.id;
end;
$$;
revoke all on function public.rouvrir_exercice(uuid) from public, anon;
grant execute on function public.rouvrir_exercice(uuid) to authenticated;

-- ---------- Affectation du résultat (décision de l'associé unique / AG) ----------
create or replace function public.affecter_resultat(
  p_cloture uuid, p_date date, p_reserve_legale numeric, p_dividendes numeric, p_report numeric
) returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures; v_lib text;
begin
  select * into c from public.clotures where id = p_cloture for update;
  if not found or not public.est_admin(c.entreprise_id) or not public.a_acces(c.entreprise_id, true) then
    raise exception 'Accès refusé';
  end if;
  if c.affecte_le is not null then raise exception 'Résultat déjà affecté le %', to_char(c.affecte_le, 'DD/MM/YYYY'); end if;
  if p_date <= c.fin then raise exception 'La décision d''affectation est postérieure à la clôture'; end if;
  if least(p_reserve_legale, p_dividendes) < 0 then raise exception 'Montants positifs attendus'; end if;
  if c.resultat < 0 and (p_reserve_legale <> 0 or p_dividendes <> 0) then
    raise exception 'Une perte s''affecte entièrement en report à nouveau';
  end if;
  if abs(p_reserve_legale + p_dividendes + p_report - c.resultat) > 0.01 then
    raise exception 'La répartition (%) doit égaler le résultat (%)', p_reserve_legale + p_dividendes + p_report, c.resultat;
  end if;

  v_lib := 'Affectation du résultat ' || to_char(c.debut, 'YYYY') || case when to_char(c.debut, 'YYYY') <> to_char(c.fin, 'YYYY') then '-' || to_char(c.fin, 'YY') else '' end;
  if p_reserve_legale > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : réserve légale', '120000', '106100', p_reserve_legale, 'AFF-' || to_char(c.fin, 'YYYY'));
  end if;
  if p_dividendes > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : dividendes', '120000', '457000', p_dividendes, 'AFF-' || to_char(c.fin, 'YYYY'));
  end if;
  if p_report > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : report à nouveau', '120000', '110000', p_report, 'AFF-' || to_char(c.fin, 'YYYY'));
  elsif p_report < 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : report à nouveau (perte)', '119000', '120000', -p_report, 'AFF-' || to_char(c.fin, 'YYYY'));
  end if;

  update public.clotures set affecte_le = p_date, reserve_legale = p_reserve_legale, dividendes = p_dividendes,
    report_a_nouveau = p_report where id = c.id;
end;
$$;
revoke all on function public.affecter_resultat(uuid, date, numeric, numeric, numeric) from public, anon;
grant execute on function public.affecter_resultat(uuid, date, numeric, numeric, numeric) to authenticated;

create or replace function public.annuler_affectation(p_cloture uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures;
begin
  select * into c from public.clotures where id = p_cloture for update;
  if not found or not public.est_admin(c.entreprise_id) then raise exception 'Accès refusé'; end if;
  if c.affecte_le is null then raise exception 'Aucune affectation à annuler'; end if;
  delete from public.ecritures_od where entreprise_id = c.entreprise_id and piece_ref = 'AFF-' || to_char(c.fin, 'YYYY');
  update public.clotures set affecte_le = null, reserve_legale = null, dividendes = null, report_a_nouveau = null where id = c.id;
end;
$$;
revoke all on function public.annuler_affectation(uuid) from public, anon;
grant execute on function public.annuler_affectation(uuid) to authenticated;

-- ---------- À-nouveaux : soldes d'ouverture à une date ----------
-- Comptes de bilan (classes 1 à 5) à leur solde ; résultat cumulé des exercices précédents
-- (classes 6 et 7) présenté sur 120000 « Résultat en attente d'affectation ».
create or replace function public.soldes_ouverture(p_entreprise uuid, p_date date)
returns table (compte_num text, debit numeric, credit numeric)
language sql stable security invoker set search_path = public as $$
  with s as (
    select case when e.compte_num ~ '^[67]' then '120000' else e.compte_num end as compte, sum(e.debit - e.credit) as net
    from public.ecritures e
    where e.entreprise_id = p_entreprise and e.date_ecriture < p_date
    group by 1
  )
  select compte, greatest(net, 0)::numeric(14,2), greatest(-net, 0)::numeric(14,2)
  from s where abs(net) >= 0.005 order by compte;
$$;
grant execute on function public.soldes_ouverture(uuid, date) to authenticated;
