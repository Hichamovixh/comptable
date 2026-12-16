-- =====================================================================
-- Fiabilité : emails testables, PDF public archivé, dates au fuseau de
-- Paris, clôture (écritures système protégées, annulations sûres).
-- Scénarios de contrôle : supabase/tests/150_… à 159_…
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Journal des emails (transport « journal », EMAIL_TRANSPORT=journal)
--    En test (CI, poste local), l'application enregistre les emails ici au
--    lieu de les envoyer via Resend. Table interne : aucun accès pour les
--    rôles clients (ni politique RLS, ni privilège) ; seul le serveur
--    (clé secrète, service_role) écrit, et les tests lisent avec cette clé.
--    Les pièces jointes sont décrites (nom, type, taille, empreinte SHA-256)
--    sans leur contenu.
--    Scénario : 150_scenario_journal_emails.sql
-- ---------------------------------------------------------------------
create table public.journal_emails (
  id uuid primary key default gen_random_uuid(),
  expediteur text not null,
  destinataire text not null,
  repondre_a text,
  sujet text not null,
  texte text not null,
  pieces jsonb not null default '[]'::jsonb check (jsonb_typeof(pieces) = 'array'),
  cree_le timestamptz not null default now()
);
create index journal_emails_destinataire_idx on public.journal_emails(destinataire, cree_le desc);
alter table public.journal_emails enable row level security;
revoke all on table public.journal_emails from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert on table public.journal_emails to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Lien public /p/[jeton]/pdf : le serveur sert l'exemplaire Factur-X
--    archivé. document_public() (anon) n'expose toujours pas facturx_path :
--    le chemin n'est lu que par le serveur (clé secrète), APRÈS validation
--    du jeton, et seulement pour la facture émise que ce jeton partage.
--    Scénario : 151_scenario_pdf_public_archive.sql
-- ---------------------------------------------------------------------
create or replace function public._archive_facture_publique(p_jeton text)
returns text language sql stable security definer set search_path = public as $$
  select f.facturx_path
  from public.partages p
  join public.factures f on f.id = p.document_id and f.entreprise_id = p.entreprise_id
  where p_jeton ~ '^[A-Za-z0-9_-]{20,64}$' and p.jeton = p_jeton and p.type = 'facture' and f.statut = 'emise';
$$;
revoke all on function public._archive_facture_publique(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._archive_facture_publique(text) to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Dates : fuseau Europe/Paris côté base, comme dans l'application.
--    La base Supabase est en UTC : entre minuit et 1 h (2 h l'été), heure de
--    Paris, current_date valait encore la veille (retard des relances, date
--    de dernière relance, date d'émission automatique, contrôle « exercice
--    terminé »…). Les fonctions qui lisent la date du jour s'exécutent
--    désormais au fuseau de Paris, quel que soit le fuseau de la session ;
--    les valeurs par défaut des dates de saisie aussi. L'application passe
--    la date du jour (Paris) aux fonctions dont le paramètre a une valeur
--    par défaut (évaluée chez l'appelant).
--    Scénario : 152_scenario_fuseau_paris.sql
-- ---------------------------------------------------------------------
-- Relances à faire : la date par défaut (évaluée chez l'appelant) est elle aussi celle de Paris.
create or replace function public.relances_a_faire(p_entreprise uuid, p_date date default ((now() at time zone 'Europe/Paris')::date))
returns table (facture_id uuid, numero text, client text, email text, reste numeric, date_echeance date,
               jours_retard integer, niveau smallint, derniere_relance date)
language sql stable security invoker set search_path = public set timezone = 'Europe/Paris' as $$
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

-- Fonctions lisant la date du jour : exécutées au fuseau de Paris (signature absente : ignorée,
-- pour ne pas bloquer la migration si une fonction a été redéfinie autrement).
do $$
declare f text;
begin
  foreach f in array array[
    'public.abonnement_valide(uuid)',
    'public._emettre_facture(uuid, date)',
    'public.emettre_facture(uuid, date)',
    'public._generer_occurrence(uuid, date)',
    'public._generer_factures_recurrentes(date)',
    'public.generer_modele_maintenant(uuid)',
    'public.relances_a_faire(uuid, date)',
    'public.enregistrer_relance(uuid, smallint, text, text)',
    'public._relances_auto_dues(date)',
    'public._enregistrer_relance_auto(uuid, smallint, text)',
    'public.cloturer_exercice(uuid, date, date)',
    'public.repondre_devis_public(text, boolean, text, text, text)',
    'public.cabinet_synthese(date)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s set timezone = %L', f, 'Europe/Paris');
    else
      raise warning 'Fuseau de Paris non appliqué : fonction % introuvable', f;
    end if;
  end loop;
end;
$$;

alter table public.devis alter column date_devis set default ((now() at time zone 'Europe/Paris')::date);
alter table public.paiements alter column date_paiement set default ((now() at time zone 'Europe/Paris')::date);
alter table public.depenses alter column date_depense set default ((now() at time zone 'Europe/Paris')::date);
alter table public.ecritures_od alter column date_ecriture set default ((now() at time zone 'Europe/Paris')::date);

-- ---------------------------------------------------------------------
-- 4. Écritures système de la clôture : l'affectation du résultat (AFF-…)
--    et les dotations aux amortissements (AMO-…) ne se créent, ne se
--    modifient et ne se suppriment que par leurs fonctions dédiées.
--    Avant : la croix du journal supprimait une écriture d'affectation en
--    laissant la clôture « affectée » (résultat jamais soldé, réouverture
--    impossible) ; une OD saisie avec la pièce « AFF-2025 » était effacée
--    par « Annuler l'affectation ».
--    Scénario : 153_scenario_reouverture_annulations.sql
-- ---------------------------------------------------------------------
create or replace function public.ecritures_od_systeme_garde()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    if old.piece_ref like 'AFF-%' then
      raise exception 'Écriture d''affectation du résultat : utilisez « Annuler l''affectation » (États financiers)';
    end if;
    if old.piece_ref like 'AMO-%' or exists (select 1 from public.dotations d where d.od_id = old.id) then
      raise exception 'Dotation aux amortissements : utilisez « Annuler les dotations » (États financiers)';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (new.piece_ref like 'AFF-%' or new.piece_ref like 'AMO-%') then
    raise exception 'Pièces « AFF-… » et « AMO-… » réservées à l''affectation du résultat et aux amortissements';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger ecritures_od_systeme_garde before insert or update or delete on public.ecritures_od
  for each row execute function public.ecritures_od_systeme_garde();

-- Annulation de l'affectation : refusée si des dividendes ont déjà été versés
-- (sinon le compte 457000 resterait débiteur sans dette), et ne supprime que
-- les écritures d'affectation (pièce AFF- et compte 120000).
create or replace function public.annuler_affectation(p_cloture uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures; v_versement date;
begin
  select * into c from public.clotures where id = p_cloture for update;
  if not found or not public.est_admin(c.entreprise_id) or not public.a_acces(c.entreprise_id, true) then
    raise exception 'Accès refusé';
  end if;
  if c.affecte_le is null then raise exception 'Aucune affectation à annuler'; end if;
  if coalesce(c.dividendes, 0) > 0 then
    select min(o.date_ecriture) into v_versement from public.ecritures_od o
      where o.entreprise_id = c.entreprise_id and o.compte_debit = '457000' and o.piece_ref not like 'AFF-%'
        and o.date_ecriture >= c.affecte_le;
    if v_versement is not null then
      raise exception 'Dividendes déjà versés (écriture du %) : annulez d''abord ce versement', to_char(v_versement, 'DD/MM/YYYY');
    end if;
  end if;
  delete from public.ecritures_od
    where entreprise_id = c.entreprise_id and piece_ref = 'AFF-' || to_char(c.fin, 'YYYY')
      and '120000' in (compte_debit, compte_credit);
  update public.clotures set affecte_le = null, reserve_legale = null, dividendes = null, report_a_nouveau = null where id = c.id;
end;
$$;
revoke all on function public.annuler_affectation(uuid) from public, anon;
grant execute on function public.annuler_affectation(uuid) to authenticated;

-- Dotations et IS : l'IS est calculé sur le résultat APRÈS dotations. Ajouter ou
-- annuler des dotations une fois l'IS de l'exercice comptabilisé fausserait l'IS.
create or replace function public._is_comptabilise(p_entreprise uuid, p_fin date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ecritures_od o
                 where o.entreprise_id = p_entreprise and o.date_ecriture = p_fin and o.compte_debit like '695%');
$$;
revoke all on function public._is_comptabilise(uuid, date) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on function public._is_comptabilise(uuid, date) from service_role';
  end if;
end $$;

create or replace function public.dotations_garde()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public._is_comptabilise(new.entreprise_id, new.exercice_fin) then
    raise exception 'IS de l''exercice déjà comptabilisé : supprimez l''écriture d''IS (Journal), enregistrez les dotations, puis recomptabilisez l''IS';
  end if;
  return new;
end;
$$;
revoke all on function public.dotations_garde() from public, anon, authenticated;
create trigger dotations_garde before insert on public.dotations
  for each row execute function public.dotations_garde();

-- Annulation des dotations : message explicite (aucune dotation),
-- refus si l'IS en tient compte ou si les dotations de l'exercice suivant existent
-- (le plan d'amortissement serait incohérent).
create or replace function public.annuler_dotations(p_entreprise uuid, p_fin date)
returns void language plpgsql security definer set search_path = public as $$
declare v_n integer; v_suivante date;
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  -- Exercice clos : refusé par le verrouillage des périodes (garde_periode) lors de la suppression
  select count(*) into v_n from public.dotations where entreprise_id = p_entreprise and exercice_fin = p_fin;
  if v_n = 0 then raise exception 'Aucune dotation enregistrée sur cet exercice'; end if;
  select min(s.exercice_fin) into v_suivante from public.dotations s
    where s.entreprise_id = p_entreprise and s.exercice_fin > p_fin
      and s.immobilisation_id in (select d.immobilisation_id from public.dotations d where d.entreprise_id = p_entreprise and d.exercice_fin = p_fin);
  if v_suivante is not null then
    raise exception 'Annulez d''abord les dotations de l''exercice clos le %', to_char(v_suivante, 'DD/MM/YYYY');
  end if;
  if public._is_comptabilise(p_entreprise, p_fin) then
    raise exception 'IS de l''exercice déjà comptabilisé sur le résultat après dotations : supprimez d''abord l''écriture d''IS (Journal)';
  end if;
  delete from public.ecritures_od where entreprise_id = p_entreprise and piece_ref = 'AMO-' || to_char(p_fin, 'YYYY')
    and id in (select od_id from public.dotations where entreprise_id = p_entreprise and exercice_fin = p_fin);
end;
$$;
revoke all on function public.annuler_dotations(uuid, date) from public, anon;
grant execute on function public.annuler_dotations(uuid, date) to authenticated;
