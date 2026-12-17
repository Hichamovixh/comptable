-- =====================================================================
-- Facture électronique (suite) : e-reporting, avoirs fournisseurs reçus,
-- factures reçues en devise étrangère.
-- Documentation : docs/PLATEFORME-AGREE.md (« E-reporting », « Avoirs et devises »)
-- Scénarios de contrôle : supabase/tests/180_… à 189_…
--
-- Principes (comme 0020) :
-- - les utilisateurs LISENT (RLS a_acces, expert-comptable compris) ;
-- - les déclarations d'e-reporting (contenu calculé par le serveur, statuts
--   renvoyés par la plateforme agréée) ne sont écrites que par les fonctions
--   internes « _ereporting_… » (service_role uniquement) ;
-- - les utilisateurs en écriture ne font que demander une préparation,
--   qualifier une dépense d'achat à l'étranger et traiter les factures reçues.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Paramètres de l'e-reporting par entreprise
--    Fréquences nulles = valeur par défaut selon le régime de TVA de
--    l'entreprise (src/lib/ereporting/periodes.ts) ; les valeurs explicites
--    permettent de suivre une évolution de la réglementation sans migration.
-- ---------------------------------------------------------------------
create table public.ereporting_parametres (
  entreprise_id uuid primary key references public.entreprises(id) on delete cascade,
  active boolean not null default false,
  debut date not null default '2027-09-01',
  frequence_transactions text check (frequence_transactions is null or frequence_transactions in ('decade', 'mensuelle', 'bimestrielle', 'trimestrielle')),
  frequence_paiements text check (frequence_paiements is null or frequence_paiements in ('decade', 'mensuelle', 'bimestrielle', 'trimestrielle')),
  updated_at timestamptz not null default now()
);
alter table public.ereporting_parametres enable row level security;
create policy ereporting_parametres_lecture on public.ereporting_parametres for select to authenticated
  using (public.a_acces(entreprise_id));
create policy ereporting_parametres_ajout on public.ereporting_parametres for insert to authenticated
  with check (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));
create policy ereporting_parametres_maj on public.ereporting_parametres for update to authenticated
  using (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true))
  with check (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));

-- ---------------------------------------------------------------------
-- 2. Achats auprès de fournisseurs étrangers (dépenses qualifiées par
--    l'utilisateur) : table séparée, la table « depenses » n'est pas modifiée.
-- ---------------------------------------------------------------------
create table public.ereporting_achats_etrangers (
  depense_id uuid primary key references public.depenses(id) on delete cascade,
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  origine text not null check (origine in ('ue', 'hors_ue')),
  pays text not null check (pays ~ '^[A-Z]{2}$' and pays <> 'FR'),
  fournisseur_tva text not null default '' check (length(fournisseur_tva) <= 20 and fournisseur_tva ~ '^[A-Z0-9]*$'),
  created_at timestamptz not null default now()
);
create index ereporting_achats_etrangers_entreprise_idx on public.ereporting_achats_etrangers(entreprise_id);
alter table public.ereporting_achats_etrangers enable row level security;
create policy ereporting_achats_etrangers_lecture on public.ereporting_achats_etrangers for select to authenticated
  using (public.a_acces(entreprise_id));
create policy ereporting_achats_etrangers_ajout on public.ereporting_achats_etrangers for insert to authenticated
  with check (public.a_acces(entreprise_id, true));
create policy ereporting_achats_etrangers_maj on public.ereporting_achats_etrangers for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));
create policy ereporting_achats_etrangers_suppression on public.ereporting_achats_etrangers for delete to authenticated
  using (public.a_acces(entreprise_id, true));

-- ---------------------------------------------------------------------
-- 3. Déclarations d'e-reporting (une ligne par flux, période et version)
--    flux « transactions » : ventes aux particuliers (agrégées par jour et
--    taux), ventes à des clients étrangers et achats auprès de fournisseurs
--    étrangers (détail par opération) ;
--    flux « paiements » : encaissements des prestations de services dont la
--    TVA est exigible à l'encaissement (agrégés par jour et taux).
--    Statuts : a_transmettre (préparée, pas encore acceptée au dépôt),
--    deposee, acceptee, rejetee. Une rectification ou un renvoi après rejet
--    crée une nouvelle version (remplace_id) ; une seule version en attente
--    de dépôt par période.
-- ---------------------------------------------------------------------
create table public.ereporting_declarations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  flux text not null check (flux in ('transactions', 'paiements')),
  debut date not null,
  fin date not null,
  frequence text not null check (frequence in ('decade', 'mensuelle', 'bimestrielle', 'trimestrielle')),
  version integer not null default 1 check (version between 1 and 99),
  remplace_id uuid references public.ereporting_declarations(id) on delete restrict,
  fournisseur text not null check (fournisseur ~ '^[a-z0-9_-]{2,40}$'),
  statut text not null default 'a_transmettre' check (statut in ('a_transmettre', 'deposee', 'acceptee', 'rejetee')),
  statut_le timestamptz not null default now(),
  donnees jsonb not null check (jsonb_typeof(donnees) = 'object'),
  empreinte text not null check (empreinte ~ '^[0-9a-f]{64}$'),
  nb_operations integer not null default 0 check (nb_operations >= 0),
  montant_ht numeric(14,2) not null default 0,
  montant_tva numeric(14,2) not null default 0,
  identifiant_pa text check (identifiant_pa is null or length(identifiant_pa) between 1 and 200),
  historique jsonb not null default '[]'::jsonb check (jsonb_typeof(historique) = 'array'),
  derniere_erreur text,
  tentatives integer not null default 0,
  deposee_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin >= debut and fin - debut <= 92),
  unique (entreprise_id, flux, debut, version)
);
create index ereporting_declarations_entreprise_idx on public.ereporting_declarations(entreprise_id, flux, debut desc);
create index ereporting_declarations_suivi_idx on public.ereporting_declarations(statut, updated_at);
create unique index ereporting_declarations_attente_idx on public.ereporting_declarations(entreprise_id, flux, debut) where statut = 'a_transmettre';
create unique index ereporting_declarations_identifiant_idx on public.ereporting_declarations(fournisseur, identifiant_pa) where identifiant_pa is not null;

alter table public.ereporting_declarations enable row level security;
create policy ereporting_declarations_lecture on public.ereporting_declarations for select to authenticated
  using (public.a_acces(entreprise_id));
-- Aucune politique d'écriture : uniquement par les fonctions internes « _ereporting_… »

-- ---------------------------------------------------------------------
-- 4. Factures reçues : devise (taux fourni par la facture, taux appliqué)
--    et avoirs (facture d'origine, écritures créées)
-- ---------------------------------------------------------------------
alter table public.factures_recues add column if not exists taux_change numeric(18,8) check (taux_change is null or (taux_change > 0 and taux_change < 100000));
alter table public.factures_recues add column if not exists taux_change_applique numeric(18,8) check (taux_change_applique is null or (taux_change_applique > 0 and taux_change_applique < 100000));
alter table public.factures_recues add column if not exists facture_origine_numero text not null default '' check (length(facture_origine_numero) <= 100);
alter table public.factures_recues add column if not exists facture_origine_id uuid references public.factures_recues(id) on delete set null;
alter table public.factures_recues add column if not exists avoir_piece_ref text check (avoir_piece_ref is null or length(avoir_piece_ref) between 1 and 60);

-- ---------------------------------------------------------------------
-- 5. Cloisonnement des références et horodatage
-- ---------------------------------------------------------------------
create or replace function public._ereporting_meme_entreprise()
returns trigger language plpgsql security definer set search_path = public as $$
declare maj boolean := tg_op = 'UPDATE';
begin
  if maj and new.entreprise_id is distinct from old.entreprise_id then
    raise exception 'Changement d''entreprise interdit';
  end if;
  if tg_table_name = 'ereporting_achats_etrangers' then
    if not maj or new.depense_id is distinct from old.depense_id then
      perform public._exiger_meme_entreprise('depenses', new.depense_id, new.entreprise_id, 'Dépense');
    end if;
  elsif tg_table_name = 'ereporting_declarations' then
    if not maj or new.remplace_id is distinct from old.remplace_id then
      perform public._exiger_meme_entreprise('ereporting_declarations', new.remplace_id, new.entreprise_id, 'Déclaration remplacée');
    end if;
  elsif tg_table_name = 'factures_recues' then
    if not maj or new.facture_origine_id is distinct from old.facture_origine_id then
      perform public._exiger_meme_entreprise('factures_recues', new.facture_origine_id, new.entreprise_id, 'Facture d''origine');
    end if;
  end if;
  if tg_table_name in ('ereporting_parametres', 'ereporting_declarations') then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger ereporting_parametres_meme_entreprise before insert or update on public.ereporting_parametres
  for each row execute function public._ereporting_meme_entreprise();
create trigger ereporting_achats_etrangers_meme_entreprise before insert or update on public.ereporting_achats_etrangers
  for each row execute function public._ereporting_meme_entreprise();
create trigger ereporting_declarations_meme_entreprise before insert or update on public.ereporting_declarations
  for each row execute function public._ereporting_meme_entreprise();
create trigger factures_recues_origine_meme_entreprise before insert or update of facture_origine_id on public.factures_recues
  for each row execute function public._ereporting_meme_entreprise();

-- ---------------------------------------------------------------------
-- 6. Demande de préparation (session de l'utilisateur, rôle en écriture)
--    Contrôle d'accès et de cohérence ; le calcul et l'écriture sont faits
--    ensuite par le serveur (_ereporting_preparer). Renvoie la dernière
--    version existante pour la période, ou null.
-- ---------------------------------------------------------------------
create or replace function public.demander_ereporting(p_entreprise uuid, p_flux text, p_debut date, p_fin date)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_entreprise is null or not public.a_acces(p_entreprise) then raise exception 'Entreprise introuvable'; end if;
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  if p_flux is null or p_flux not in ('transactions', 'paiements') then raise exception 'Flux d''e-reporting invalide'; end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 92 then raise exception 'Période invalide'; end if;
  if p_fin >= (now() at time zone 'Europe/Paris')::date then
    raise exception 'Période en cours : l''e-reporting se transmet une fois la période terminée';
  end if;
  if not exists (select 1 from public.pa_parametres where entreprise_id = p_entreprise and active) then
    raise exception 'Facture électronique non activée : activez-la dans Paramètres';
  end if;
  select id into v_id from public.ereporting_declarations
    where entreprise_id = p_entreprise and flux = p_flux and debut = p_debut
    order by version desc limit 1;
  return v_id;
end;
$$;
revoke all on function public.demander_ereporting(uuid, text, date, date) from public, anon;
grant execute on function public.demander_ereporting(uuid, text, date, date) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Fonctions internes (serveur, service_role uniquement)
-- ---------------------------------------------------------------------

-- Préparation d'une déclaration à partir des données calculées par le serveur.
--  - aucune version : version 1 (sauf période sans opération : rien n'est créé, renvoie null) ;
--  - version en attente de dépôt : contenu remplacé ;
--  - dernière version rejetée : nouvelle version ;
--  - dernière version déposée ou acceptée : inchangée si le contenu est identique ;
--    sinon nouvelle version rectificative seulement si p_rectifier (demande explicite).
create or replace function public._ereporting_preparer(
  p_entreprise uuid, p_flux text, p_debut date, p_fin date, p_frequence text, p_fournisseur text,
  p_donnees jsonb, p_empreinte text, p_nb integer, p_ht numeric, p_tva numeric, p_rectifier boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare d public.ereporting_declarations; v_id uuid;
begin
  if p_entreprise is null or not exists (select 1 from public.entreprises where id = p_entreprise) then
    raise exception 'Entreprise introuvable';
  end if;
  if p_flux is null or p_flux not in ('transactions', 'paiements') then raise exception 'Flux d''e-reporting invalide'; end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 92 then raise exception 'Période invalide'; end if;
  if p_fin >= (now() at time zone 'Europe/Paris')::date then raise exception 'Période en cours : préparation impossible'; end if;
  if p_fournisseur is null or p_fournisseur !~ '^[a-z0-9_-]{2,40}$' then raise exception 'Plateforme agréée invalide'; end if;
  if jsonb_typeof(p_donnees) is distinct from 'object' then raise exception 'Données d''e-reporting invalides'; end if;
  if p_empreinte is null or p_empreinte !~ '^[0-9a-f]{64}$' then raise exception 'Empreinte invalide'; end if;
  if p_nb is null or p_nb < 0 then raise exception 'Nombre d''opérations invalide'; end if;
  if pg_column_size(p_donnees) > 4 * 1024 * 1024 then raise exception 'Déclaration trop volumineuse'; end if;

  perform pg_advisory_xact_lock(hashtextextended('ereporting:' || p_entreprise::text || ':' || p_flux || ':' || p_debut::text, 0));
  select * into d from public.ereporting_declarations
    where entreprise_id = p_entreprise and flux = p_flux and debut = p_debut
    order by version desc limit 1 for update;

  if not found then
    if p_nb = 0 then return null; end if;
    insert into public.ereporting_declarations (entreprise_id, flux, debut, fin, frequence, version, fournisseur, donnees, empreinte,
      nb_operations, montant_ht, montant_tva, historique)
    values (p_entreprise, p_flux, p_debut, p_fin, p_frequence, 1, p_fournisseur, p_donnees, p_empreinte, p_nb, coalesce(p_ht, 0), coalesce(p_tva, 0),
      jsonb_build_array(jsonb_build_object('statut', 'a_transmettre', 'le', now(), 'message', 'Déclaration préparée')))
    returning id into v_id;
    return v_id;
  end if;

  if d.fin <> p_fin then raise exception 'Période incohérente avec la déclaration existante (fréquence modifiée ?)'; end if;

  if d.statut = 'a_transmettre' then
    if d.empreinte = p_empreinte and d.fournisseur = p_fournisseur then return d.id; end if;
    update public.ereporting_declarations set donnees = p_donnees, empreinte = p_empreinte, nb_operations = p_nb,
      montant_ht = coalesce(p_ht, 0), montant_tva = coalesce(p_tva, 0), fournisseur = p_fournisseur, frequence = p_frequence,
      historique = case when jsonb_array_length(historique) >= 200 then historique
        else historique || jsonb_build_array(jsonb_build_object('statut', 'a_transmettre', 'le', now(), 'message', 'Données recalculées')) end
    where id = d.id;
    return d.id;
  end if;

  if d.statut in ('deposee', 'acceptee') then
    if d.empreinte = p_empreinte or not coalesce(p_rectifier, false) then return d.id; end if;
  end if;
  -- Nouvelle version : renvoi après rejet, ou rectification demandée
  if d.version >= 99 then raise exception 'Nombre maximal de versions atteint pour cette période'; end if;
  insert into public.ereporting_declarations (entreprise_id, flux, debut, fin, frequence, version, remplace_id, fournisseur, donnees, empreinte,
    nb_operations, montant_ht, montant_tva, historique)
  values (p_entreprise, p_flux, p_debut, p_fin, p_frequence, d.version + 1, d.id, p_fournisseur, p_donnees, p_empreinte, p_nb,
    coalesce(p_ht, 0), coalesce(p_tva, 0),
    jsonb_build_array(jsonb_build_object('statut', 'a_transmettre', 'le', now(),
      'message', case when d.statut = 'rejetee' then 'Nouvelle version après rejet' else 'Déclaration rectificative' end)))
  returning id into v_id;
  return v_id;
end;
$$;

-- Statut renvoyé par la plateforme : historique horodaté (idempotent par
-- événement), statut courant conservé s'il est final (acceptée, rejetée) ou
-- si l'événement est plus ancien. Renvoie vrai si l'événement est nouveau.
create or replace function public._ereporting_maj_statut(p_declaration uuid, p_statut text, p_le timestamptz, p_message text default null, p_evenement text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare d public.ereporting_declarations; v_le timestamptz := coalesce(p_le, now()); v_entree jsonb; v_garder boolean;
begin
  if p_statut is null or p_statut not in ('deposee', 'acceptee', 'rejetee') then
    raise exception 'Statut d''e-reporting invalide : %', p_statut;
  end if;
  select * into d from public.ereporting_declarations where id = p_declaration for update;
  if not found then raise exception 'Déclaration introuvable'; end if;
  if d.identifiant_pa is null then raise exception 'Déclaration non déposée : statut refusé'; end if;
  if p_evenement is not null and d.historique @> jsonb_build_array(jsonb_build_object('evenement', p_evenement)) then
    return false;
  end if;
  if d.historique @> jsonb_build_array(jsonb_build_object('statut', p_statut, 'le', v_le)) then
    return false;
  end if;
  if jsonb_array_length(d.historique) >= 200 then raise exception 'Historique de déclaration complet'; end if;
  v_entree := jsonb_build_object('statut', p_statut, 'le', v_le);
  if p_message is not null and length(trim(p_message)) > 0 then
    v_entree := v_entree || jsonb_build_object('message', left(p_message, 500));
  end if;
  if p_evenement is not null then v_entree := v_entree || jsonb_build_object('evenement', left(p_evenement, 200)); end if;
  -- « a_transmettre » est toujours remplacé (statut local antérieur au dépôt)
  v_garder := d.statut in ('acceptee', 'rejetee') or (d.statut <> 'a_transmettre' and v_le < d.statut_le);
  update public.ereporting_declarations set
    historique = historique || jsonb_build_array(v_entree),
    statut = case when v_garder then d.statut else p_statut end,
    statut_le = case when v_garder then d.statut_le else v_le end,
    derniere_erreur = case
      when v_garder then d.derniere_erreur
      when p_statut = 'rejetee' then left(coalesce(nullif(trim(p_message), ''), 'Rejet de la plateforme'), 500)
      else null end
  where id = d.id;
  return true;
end;
$$;

-- Dépôt accepté par la plateforme : identifiant attribué, premier statut
create or replace function public._ereporting_enregistrer_depot(p_declaration uuid, p_identifiant text, p_statut text, p_le timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare d public.ereporting_declarations;
begin
  if p_identifiant is null or length(trim(p_identifiant)) = 0 or length(p_identifiant) > 200 then
    raise exception 'Identifiant de plateforme invalide';
  end if;
  select * into d from public.ereporting_declarations where id = p_declaration for update;
  if not found then raise exception 'Déclaration introuvable'; end if;
  if d.identifiant_pa is not null then
    if d.identifiant_pa = p_identifiant then return; end if;  -- même dépôt rejoué (idempotence)
    raise exception 'Déclaration déjà déposée';
  end if;
  if d.statut <> 'a_transmettre' then raise exception 'Déclaration non transmissible (statut : %)', d.statut; end if;
  update public.ereporting_declarations set identifiant_pa = p_identifiant, deposee_le = now(), derniere_erreur = null,
    tentatives = tentatives + 1
  where id = d.id;
  perform public._ereporting_maj_statut(d.id, coalesce(p_statut, 'deposee'), p_le, 'Déposée sur la plateforme agréée', null);
end;
$$;

-- Échec du dépôt : erreur technique (nouvel essai possible) ou rejet définitif
create or replace function public._ereporting_echec_depot(p_declaration uuid, p_message text, p_definitif boolean)
returns void language plpgsql security definer set search_path = public as $$
declare d public.ereporting_declarations; v_msg text := left(coalesce(nullif(trim(p_message), ''), 'Erreur inconnue'), 500);
begin
  select * into d from public.ereporting_declarations where id = p_declaration for update;
  if not found then raise exception 'Déclaration introuvable'; end if;
  if d.statut <> 'a_transmettre' or d.identifiant_pa is not null then raise exception 'Déclaration déjà déposée'; end if;
  update public.ereporting_declarations set
    tentatives = tentatives + 1,
    derniere_erreur = v_msg,
    statut = case when p_definitif then 'rejetee' else statut end,
    statut_le = case when p_definitif then now() else statut_le end,
    historique = case when jsonb_array_length(historique) >= 200 then historique
      else historique || jsonb_build_array(jsonb_build_object(
        'statut', case when p_definitif then 'rejetee' else 'a_transmettre' end, 'le', now(), 'message', v_msg)) end
  where id = d.id;
end;
$$;

-- Facture reçue (redéfinition de 0020) : même contrat, plus le taux de change
-- fourni par la facture et la référence de la facture d'origine (avoir),
-- rattachée à la facture reçue du même fournisseur quand elle est identifiable.
create or replace function public._pa_enregistrer_facture_recue(
  p_entreprise uuid, p_fournisseur_pa text, p_identifiant text, p_donnees jsonb, p_fichier_path text, p_fichier_type text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_taux numeric; v_origine_num text; v_origine uuid; v_siren text; v_nom text;
begin
  if p_entreprise is null or not exists (select 1 from public.entreprises where id = p_entreprise) then
    raise exception 'Entreprise destinataire introuvable';
  end if;
  if jsonb_typeof(p_donnees) is distinct from 'object' then raise exception 'Données de facture invalides'; end if;
  if p_fichier_path is not null and (p_fichier_path not like p_entreprise::text || '/%' or p_fichier_path like '%..%') then
    raise exception 'Chemin de fichier invalide';
  end if;
  select id into v_id from public.factures_recues
    where entreprise_id = p_entreprise and fournisseur_pa = p_fournisseur_pa and identifiant_pa = p_identifiant;
  if found then return v_id; end if;

  -- Taux de change : ignoré s'il est hors bornes (saisie à l'acceptation)
  if jsonb_typeof(p_donnees->'taux_change') = 'number' then
    v_taux := (p_donnees->>'taux_change')::numeric;
    if v_taux <= 0 or v_taux >= 100000 then v_taux := null; end if;
  end if;
  v_origine_num := left(trim(coalesce(p_donnees->>'facture_origine_numero', '')), 100);
  v_siren := left(coalesce(p_donnees->>'fournisseur_siren', ''), 14);
  v_nom := left(coalesce(nullif(trim(p_donnees->>'fournisseur_nom'), ''), 'Fournisseur inconnu'), 200);
  if v_origine_num <> '' then
    -- Facture d'origine : même fournisseur (SIREN, sinon nom), une seule correspondance
    select (array_agg(r.id))[1] into v_origine from public.factures_recues r
      where r.entreprise_id = p_entreprise and r.numero = v_origine_num and r.type_document <> '381'
        and ((v_siren <> '' and r.fournisseur_siren = v_siren) or (v_siren = '' and lower(r.fournisseur_nom) = lower(v_nom)))
      having count(*) = 1;
  end if;

  insert into public.factures_recues (entreprise_id, fournisseur_pa, identifiant_pa, fournisseur_nom, fournisseur_siren,
    fournisseur_tva, numero, type_document, date_emission, date_echeance, devise, total_ht, total_tva, total_ttc,
    ventilation_tva, lignes, alertes, fichier_path, fichier_type, taux_change, facture_origine_numero, facture_origine_id)
  values (p_entreprise, p_fournisseur_pa, p_identifiant, v_nom, v_siren,
    left(coalesce(p_donnees->>'fournisseur_tva', ''), 20),
    left(coalesce(nullif(trim(p_donnees->>'numero'), ''), p_identifiant), 100),
    left(coalesce(nullif(p_donnees->>'type_document', ''), '380'), 3),
    (p_donnees->>'date_emission')::date,
    (p_donnees->>'date_echeance')::date,
    left(coalesce(nullif(p_donnees->>'devise', ''), 'EUR'), 3),
    (p_donnees->>'total_ht')::numeric,
    (p_donnees->>'total_tva')::numeric,
    (p_donnees->>'total_ttc')::numeric,
    coalesce(p_donnees->'ventilation_tva', '[]'::jsonb),
    coalesce(p_donnees->'lignes', '[]'::jsonb),
    coalesce(p_donnees->'alertes', '[]'::jsonb),
    p_fichier_path, p_fichier_type, v_taux, v_origine_num, v_origine)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Traitement d'une facture reçue (session de l'utilisateur)
-- ---------------------------------------------------------------------

-- Taux de change applicable : saisi (prioritaire), sinon fourni par la facture.
-- 1 unité de la devise de la facture = p_taux euros.
create or replace function public._taux_change_recue(r public.factures_recues, p_taux numeric)
returns numeric language plpgsql immutable set search_path = public as $$
declare v_taux numeric := coalesce(p_taux, r.taux_change);
begin
  if r.devise = 'EUR' then return 1; end if;
  if v_taux is null then
    raise exception 'Facture en % : indiquez le taux de change (1 % = ? €)', r.devise, r.devise;
  end if;
  if v_taux <= 0 or v_taux >= 100000 then raise exception 'Taux de change invalide'; end if;
  return v_taux;
end;
$$;

-- Accepter une facture : dépense pré-remplie en euros, créée dans la même
-- transaction (remplace la version de 0020 : paramètre p_taux_change ajouté
-- pour les factures en devise étrangère).
drop function if exists public.accepter_facture_recue(uuid, text, date, text);
create or replace function public.accepter_facture_recue(p_facture_recue uuid, p_compte text, p_date_paiement date default null,
  p_justificatif text default null, p_taux_change numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.factures_recues; v_regime text; v_taux numeric; v_ht numeric(14,2); v_tva numeric(14,2); v_dep uuid; v_libelle text;
begin
  select * into r from public.factures_recues where id = p_facture_recue for update;
  if not found or not public.a_acces(r.entreprise_id) then raise exception 'Facture reçue introuvable'; end if;
  if not public.a_acces(r.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  if r.statut <> 'a_traiter' then raise exception 'Facture % déjà traitée', r.numero; end if;
  if r.type_document = '381' then
    raise exception 'Avoir fournisseur : à enregistrer à la main (déduction d''une dépense existante)';
  end if;
  if r.total_ht is null or r.total_tva is null or r.total_ht < 0 or r.total_tva < 0 then
    raise exception 'Montants absents ou négatifs : saisissez la dépense à la main dans Dépenses';
  end if;
  if not exists (select 1 from public.plan_comptes where numero = p_compte and usage_depense) then
    raise exception 'Catégorie de dépense invalide';
  end if;
  if p_justificatif is not null and (p_justificatif not like r.entreprise_id::text || '/%' or p_justificatif like '%..%') then
    raise exception 'Chemin de justificatif invalide';
  end if;
  v_taux := public._taux_change_recue(r, p_taux_change);
  v_ht := round(r.total_ht * v_taux, 2);
  v_tva := round(r.total_tva * v_taux, 2);
  select regime_tva into v_regime from public.entreprises where id = r.entreprise_id;
  if v_regime = 'franchise' then v_ht := v_ht + v_tva; v_tva := 0; end if;  -- TVA non récupérable
  v_libelle := 'Facture ' || r.numero || ' (reçue par la plateforme agréée)';
  if r.devise <> 'EUR' then
    v_libelle := v_libelle || ' — ' || r.total_ttc || ' ' || r.devise || ' au taux de ' || trim(to_char(v_taux, 'FM9999990.0999999')) || ' €';
  end if;

  insert into public.depenses (entreprise_id, date_depense, fournisseur, libelle, compte, montant_ht, montant_tva, date_paiement, justificatif_path)
  values (r.entreprise_id, coalesce(r.date_emission, (now() at time zone 'Europe/Paris')::date), r.fournisseur_nom,
          left(v_libelle, 500), p_compte, v_ht, v_tva, p_date_paiement, p_justificatif)
  returning id into v_dep;
  update public.factures_recues set statut = 'acceptee', depense_id = v_dep, traitee_le = now(), traitee_par = auth.uid(),
    taux_change_applique = case when r.devise = 'EUR' then null else v_taux end,
    reponse_pa_le = null, reponse_pa_erreur = null
  where id = r.id;
  return v_dep;
end;
$$;

-- Accepter un avoir fournisseur (type 381) : la table des dépenses n'admet
-- que des montants positifs (et la vue des écritures n'en reprend que les
-- montants > 0) ; l'avoir est donc comptabilisé en opérations diverses qui
-- contre-passent la charge : 401000 (fournisseur) au débit, compte de charge
-- (HT) et TVA déductible 445660 au crédit (TTC en une ligne en franchise).
-- Renvoie l'identifiant de la première écriture.
create or replace function public.accepter_avoir_recu(p_facture_recue uuid, p_compte text, p_taux_change numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.factures_recues; o public.factures_recues; v_regime text; v_taux numeric; v_ht numeric(14,2); v_tva numeric(14,2);
        v_date date; v_piece text; v_libelle text; v_premiere uuid;
begin
  select * into r from public.factures_recues where id = p_facture_recue for update;
  if not found or not public.a_acces(r.entreprise_id) then raise exception 'Facture reçue introuvable'; end if;
  if not public.a_acces(r.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  if r.type_document <> '381' then raise exception 'Ce document n''est pas un avoir'; end if;
  if r.statut <> 'a_traiter' then raise exception 'Avoir % déjà traité', r.numero; end if;
  if r.total_ht is null or r.total_tva is null then
    raise exception 'Montants de l''avoir absents : enregistrez l''opération à la main dans le journal';
  end if;
  if not exists (select 1 from public.plan_comptes where numero = p_compte and usage_depense and numero !~ '^2') then
    raise exception 'Catégorie de charge invalide';
  end if;
  v_taux := public._taux_change_recue(r, p_taux_change);
  -- Montants d'un avoir positifs (EN 16931) ; un avoir émis en négatif est ramené au positif
  v_ht := round(abs(r.total_ht) * v_taux, 2);
  v_tva := round(abs(r.total_tva) * v_taux, 2);
  if v_ht + v_tva <= 0 then raise exception 'Avoir de montant nul'; end if;
  select regime_tva into v_regime from public.entreprises where id = r.entreprise_id;
  if v_regime = 'franchise' then v_ht := v_ht + v_tva; v_tva := 0; end if;
  if r.facture_origine_id is not null then
    select * into o from public.factures_recues where id = r.facture_origine_id;
  end if;
  v_date := coalesce(r.date_emission, (now() at time zone 'Europe/Paris')::date);
  v_piece := left('AVF-' || r.numero, 60);
  v_libelle := left('Avoir ' || r.numero || ' ' || r.fournisseur_nom
    || case when o.id is not null then ' (sur facture ' || o.numero || ')' else '' end
    || case when r.devise <> 'EUR' then ' — taux ' || trim(to_char(v_taux, 'FM9999990.0999999')) || ' €/' || r.devise else '' end, 500);

  insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (r.entreprise_id, v_date, 'OD', v_libelle, '401000', p_compte, v_ht, v_piece)
  returning id into v_premiere;
  if v_tva > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (r.entreprise_id, v_date, 'OD', left('TVA déductible à reverser — ' || v_libelle, 500), '401000', '445660', v_tva, v_piece);
  end if;
  update public.factures_recues set statut = 'acceptee', avoir_piece_ref = v_piece, traitee_le = now(), traitee_par = auth.uid(),
    taux_change_applique = case when r.devise = 'EUR' then null else v_taux end,
    reponse_pa_le = null, reponse_pa_erreur = null
  where id = r.id;
  return v_premiere;
end;
$$;

revoke all on function public.accepter_facture_recue(uuid, text, date, text, numeric) from public, anon;
grant execute on function public.accepter_facture_recue(uuid, text, date, text, numeric) to authenticated;
revoke all on function public.accepter_avoir_recu(uuid, text, numeric) from public, anon;
grant execute on function public.accepter_avoir_recu(uuid, text, numeric) to authenticated;

-- Fonctions internes : jamais exécutables par les rôles clients
-- (Supabase accorde EXECUTE par défaut à anon / authenticated / service_role).
revoke all on function public._ereporting_meme_entreprise() from public, anon, authenticated;
revoke all on function public._ereporting_preparer(uuid, text, date, date, text, text, jsonb, text, integer, numeric, numeric, boolean) from public, anon, authenticated;
revoke all on function public._ereporting_maj_statut(uuid, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public._ereporting_enregistrer_depot(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public._ereporting_echec_depot(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public._taux_change_recue(public.factures_recues, numeric) from public, anon, authenticated;
revoke all on function public._pa_enregistrer_facture_recue(uuid, text, text, jsonb, text, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on function public._ereporting_meme_entreprise() from service_role';
    execute 'revoke all on function public._taux_change_recue(public.factures_recues, numeric) from service_role';
    execute 'grant execute on function public._ereporting_preparer(uuid, text, date, date, text, text, jsonb, text, integer, numeric, numeric, boolean) to service_role';
    execute 'grant execute on function public._ereporting_maj_statut(uuid, text, timestamptz, text, text) to service_role';
    execute 'grant execute on function public._ereporting_enregistrer_depot(uuid, text, text, timestamptz) to service_role';
    execute 'grant execute on function public._ereporting_echec_depot(uuid, text, boolean) to service_role';
    execute 'grant execute on function public._pa_enregistrer_facture_recue(uuid, text, text, jsonb, text, text) to service_role';
  end if;
end $$;
