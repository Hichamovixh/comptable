-- =====================================================================
-- Facture électronique : raccordement à une plateforme agréée (PA)
-- Documentation : docs/PLATEFORME-AGREE.md
-- Scénarios de contrôle : supabase/tests/140_… à 149_…
--
-- Principes :
-- - les utilisateurs LISENT (RLS a_acces, expert-comptable compris) ;
-- - les statuts du cycle de vie et le contenu des factures reçues ne sont
--   écrits que par le serveur (fonctions internes « _pa_… », service_role) ;
-- - les utilisateurs en écriture ne font que demander une transmission et
--   traiter une facture reçue (accepter → dépense, refuser avec motif).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Paramètres par entreprise (table séparée : rien n'est ajouté à
--    « entreprises », dont les colonnes sont exposées par document_public)
-- ---------------------------------------------------------------------
create table public.pa_parametres (
  entreprise_id uuid primary key references public.entreprises(id) on delete cascade,
  active boolean not null default false,
  adresse_electronique text not null default '' check (length(adresse_electronique) <= 100 and adresse_electronique ~ '^[A-Za-z0-9._:@+-]*$'),
  updated_at timestamptz not null default now()
);
alter table public.pa_parametres enable row level security;
create policy pa_parametres_lecture on public.pa_parametres for select to authenticated
  using (public.a_acces(entreprise_id));
-- Réglage réservé aux administrateurs (abonnement actif)
create policy pa_parametres_ajout on public.pa_parametres for insert to authenticated
  with check (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));
create policy pa_parametres_maj on public.pa_parametres for update to authenticated
  using (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true))
  with check (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));

-- ---------------------------------------------------------------------
-- 2. Transmissions des factures émises
--    Statuts normés du cycle de vie (codes de la réforme entre parenthèses) :
--    a_deposer (local : dépôt pas encore accepté par la PA), deposee (200),
--    emise (201), recue (202), mise_a_disposition (203), prise_en_charge (204),
--    approuvee (205), approuvee_partiellement (206), en_litige (207),
--    suspendue (208), completee (209), refusee (210), paiement_transmis (211),
--    encaissee (212), rejetee (213).
-- ---------------------------------------------------------------------
create table public.pa_transmissions (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  facture_id uuid not null references public.factures(id) on delete restrict,
  fournisseur text not null check (fournisseur ~ '^[a-z0-9_-]{2,40}$'),
  identifiant_pa text check (identifiant_pa is null or length(identifiant_pa) between 1 and 200),
  statut text not null default 'a_deposer' check (statut in ('a_deposer', 'deposee', 'emise', 'recue', 'mise_a_disposition', 'prise_en_charge', 'approuvee',
                    'approuvee_partiellement', 'en_litige', 'suspendue', 'completee', 'refusee', 'paiement_transmis',
                    'encaissee', 'rejetee')),
  statut_le timestamptz not null default now(),
  historique jsonb not null default '[]'::jsonb check (jsonb_typeof(historique) = 'array'),
  derniere_erreur text,
  tentatives integer not null default 0,
  deposee_le timestamptz,
  encaissement_declare_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pa_transmissions_facture_idx on public.pa_transmissions(facture_id);
create index pa_transmissions_suivi_idx on public.pa_transmissions(statut, updated_at);
-- Une seule transmission vivante par facture : un renvoi n'est possible qu'après un rejet
create unique index pa_transmissions_unique_idx on public.pa_transmissions(facture_id) where statut <> 'rejetee';
create unique index pa_transmissions_identifiant_idx on public.pa_transmissions(fournisseur, identifiant_pa) where identifiant_pa is not null;

alter table public.pa_transmissions enable row level security;
create policy pa_transmissions_lecture on public.pa_transmissions for select to authenticated
  using (public.a_acces(entreprise_id));
-- Aucune politique d'écriture : uniquement via demander_transmission_pa et les fonctions internes

-- ---------------------------------------------------------------------
-- 3. Factures reçues (fournisseurs) : contenu écrit par le serveur
-- ---------------------------------------------------------------------
create table public.factures_recues (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  fournisseur_pa text not null check (fournisseur_pa ~ '^[a-z0-9_-]{2,40}$'),
  identifiant_pa text not null check (length(identifiant_pa) between 1 and 200),
  fournisseur_nom text not null check (length(trim(fournisseur_nom)) > 0),
  fournisseur_siren text not null default '',
  fournisseur_tva text not null default '',
  numero text not null check (length(trim(numero)) > 0),
  type_document text not null default '380',
  date_emission date,
  date_echeance date,
  devise text not null default 'EUR',
  total_ht numeric(14,2),
  total_tva numeric(14,2),
  total_ttc numeric(14,2),
  ventilation_tva jsonb not null default '[]'::jsonb check (jsonb_typeof(ventilation_tva) = 'array'),
  lignes jsonb not null default '[]'::jsonb check (jsonb_typeof(lignes) = 'array'),
  alertes jsonb not null default '[]'::jsonb check (jsonb_typeof(alertes) = 'array'),
  fichier_path text,
  fichier_type text check (fichier_type is null or fichier_type in ('application/pdf', 'application/xml')),
  statut text not null default 'a_traiter' check (statut in ('a_traiter', 'acceptee', 'refusee')),
  motif_refus text,
  depense_id uuid references public.depenses(id) on delete set null,
  traitee_le timestamptz,
  traitee_par uuid,
  reponse_pa_le timestamptz,
  reponse_pa_erreur text,
  recue_le timestamptz not null default now(),
  unique (entreprise_id, fournisseur_pa, identifiant_pa),
  check (statut <> 'refusee' or length(trim(coalesce(motif_refus, ''))) > 0)
);
create index factures_recues_entreprise_idx on public.factures_recues(entreprise_id, statut, recue_le desc);

alter table public.factures_recues enable row level security;
create policy factures_recues_lecture on public.factures_recues for select to authenticated
  using (public.a_acces(entreprise_id));
-- Aucune politique d'écriture : traitement par accepter_facture_recue / refuser_facture_recue

-- Événements webhook déjà traités (idempotence) : jamais lisibles par les utilisateurs
create table public.pa_evenements (
  cle text primary key check (length(cle) between 3 and 300),
  type text not null,
  traite_le timestamptz not null default now()
);
alter table public.pa_evenements enable row level security;

-- ---------------------------------------------------------------------
-- 4. Cloisonnement des références (comme _meme_entreprise, 0016)
-- ---------------------------------------------------------------------
create or replace function public._pa_meme_entreprise()
returns trigger language plpgsql security definer set search_path = public as $$
declare maj boolean := tg_op = 'UPDATE';
begin
  if maj and new.entreprise_id is distinct from old.entreprise_id then
    raise exception 'Changement d''entreprise interdit';
  end if;
  if tg_table_name = 'pa_transmissions' then
    if not maj or new.facture_id is distinct from old.facture_id then
      perform public._exiger_meme_entreprise('factures', new.facture_id, new.entreprise_id, 'Facture');
    end if;
  elsif tg_table_name = 'factures_recues' then
    if not maj or new.depense_id is distinct from old.depense_id then
      perform public._exiger_meme_entreprise('depenses', new.depense_id, new.entreprise_id, 'Dépense');
    end if;
  end if;
  return new;
end;
$$;
create trigger pa_transmissions_meme_entreprise before insert or update on public.pa_transmissions
  for each row execute function public._pa_meme_entreprise();
create trigger factures_recues_meme_entreprise before insert or update on public.factures_recues
  for each row execute function public._pa_meme_entreprise();
create trigger pa_parametres_meme_entreprise before update on public.pa_parametres
  for each row execute function public._pa_meme_entreprise();

create or replace function public.pa_parametres_horodatage()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger pa_parametres_horodatage before insert or update on public.pa_parametres
  for each row execute function public.pa_parametres_horodatage();

-- ---------------------------------------------------------------------
-- 5. Demande de transmission (session de l'utilisateur, rôle en écriture)
--    Crée la transmission « a_deposer » ; le dépôt lui-même est fait par le
--    serveur, qui enregistre ensuite l'identifiant et les statuts.
--    Renvoie la transmission « a_deposer » existante (nouvel essai après une
--    erreur technique) ; refuse une seconde transmission sauf après rejet.
-- ---------------------------------------------------------------------
create or replace function public.demander_transmission_pa(p_facture uuid, p_fournisseur text)
returns uuid language plpgsql security definer set search_path = public as $$
declare f public.factures; t public.pa_transmissions; v_id uuid;
begin
  select * into f from public.factures where id = p_facture;
  if not found or not public.a_acces(f.entreprise_id) then raise exception 'Facture introuvable'; end if;
  if not public.a_acces(f.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  if f.statut <> 'emise' or f.numero is null then
    raise exception 'Seule une facture émise peut être transmise à la plateforme agréée';
  end if;
  if not exists (select 1 from public.pa_parametres where entreprise_id = f.entreprise_id and active) then
    raise exception 'Facture électronique non activée : activez-la dans Paramètres';
  end if;
  if p_fournisseur is null or p_fournisseur !~ '^[a-z0-9_-]{2,40}$' then
    raise exception 'Plateforme agréée invalide';
  end if;
  -- Deux demandes simultanées pour la même facture : traitées l'une après l'autre
  perform pg_advisory_xact_lock(hashtextextended('pa_transmission:' || p_facture::text, 0));
  select * into t from public.pa_transmissions where facture_id = p_facture and statut <> 'rejetee';
  if found then
    if t.statut = 'a_deposer' and t.fournisseur = p_fournisseur then return t.id; end if;
    raise exception 'Facture % déjà transmise à la plateforme agréée (statut : %)', f.numero, t.statut;
  end if;
  insert into public.pa_transmissions (entreprise_id, facture_id, fournisseur, statut, statut_le, historique)
  values (f.entreprise_id, f.id, p_fournisseur, 'a_deposer', now(),
          jsonb_build_array(jsonb_build_object('statut', 'a_deposer', 'le', now(), 'message', 'Transmission demandée')))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.demander_transmission_pa(uuid, text) from public, anon;
grant execute on function public.demander_transmission_pa(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Fonctions internes (serveur, service_role uniquement)
-- ---------------------------------------------------------------------

-- Statut du cycle de vie : historique horodaté (idempotent par événement),
-- statut courant mis à jour sauf statut final ou événement plus ancien.
-- Renvoie vrai si l'événement est nouveau.
create or replace function public._pa_maj_statut(p_transmission uuid, p_statut text, p_le timestamptz, p_message text default null, p_evenement text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare t public.pa_transmissions; v_le timestamptz := coalesce(p_le, now()); v_entree jsonb; v_garder boolean;
begin
  if p_statut is null or p_statut not in ('deposee', 'emise', 'recue', 'mise_a_disposition', 'prise_en_charge', 'approuvee',
       'approuvee_partiellement', 'en_litige', 'suspendue', 'completee', 'refusee', 'paiement_transmis', 'encaissee', 'rejetee') then
    raise exception 'Statut de cycle de vie invalide : %', p_statut;
  end if;
  select * into t from public.pa_transmissions where id = p_transmission for update;
  if not found then raise exception 'Transmission introuvable'; end if;
  if t.identifiant_pa is null then raise exception 'Transmission non déposée : statut refusé'; end if;
  if p_evenement is not null and t.historique @> jsonb_build_array(jsonb_build_object('evenement', p_evenement)) then
    return false;
  end if;
  if t.historique @> jsonb_build_array(jsonb_build_object('statut', p_statut, 'le', v_le)) then
    return false;
  end if;
  v_entree := jsonb_build_object('statut', p_statut, 'le', v_le);
  if p_message is not null and length(trim(p_message)) > 0 then
    v_entree := v_entree || jsonb_build_object('message', left(p_message, 500));
  end if;
  if p_evenement is not null then v_entree := v_entree || jsonb_build_object('evenement', left(p_evenement, 200)); end if;
  if jsonb_array_length(t.historique) >= 200 then raise exception 'Historique de transmission complet'; end if;
  -- Statut courant conservé si final, ou si l'événement est plus ancien (« a_deposer » est toujours remplacé)
  v_garder := t.statut in ('refusee', 'rejetee', 'encaissee') or (t.statut <> 'a_deposer' and v_le < t.statut_le);

  update public.pa_transmissions set
    historique = historique || jsonb_build_array(v_entree),
    statut = case when v_garder then t.statut else p_statut end,
    statut_le = case when v_garder then t.statut_le else v_le end,
    derniere_erreur = case
      when v_garder then t.derniere_erreur
      when p_statut in ('refusee', 'rejetee', 'en_litige', 'suspendue') then left(coalesce(p_message, ''), 500)
      else null end,
    encaissement_declare_le = case when p_statut = 'encaissee' then coalesce(t.encaissement_declare_le, now()) else t.encaissement_declare_le end,
    updated_at = now()
  where id = t.id;
  return true;
end;
$$;

-- Dépôt accepté par la PA : identifiant attribué, premier statut
create or replace function public._pa_enregistrer_depot(p_transmission uuid, p_identifiant text, p_statut text, p_le timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare t public.pa_transmissions;
begin
  if p_identifiant is null or length(trim(p_identifiant)) = 0 or length(p_identifiant) > 200 then
    raise exception 'Identifiant de plateforme invalide';
  end if;
  select * into t from public.pa_transmissions where id = p_transmission for update;
  if not found then raise exception 'Transmission introuvable'; end if;
  if t.identifiant_pa is not null then
    if t.identifiant_pa = p_identifiant then return; end if;  -- même dépôt rejoué (idempotence)
    raise exception 'Transmission déjà déposée';
  end if;
  update public.pa_transmissions set identifiant_pa = p_identifiant, deposee_le = now(), derniere_erreur = null,
    tentatives = tentatives + 1, updated_at = now()
  where id = t.id;
  perform public._pa_maj_statut(t.id, coalesce(p_statut, 'deposee'), p_le, 'Déposée sur la plateforme agréée', null);
end;
$$;

-- Échec du dépôt : erreur technique (nouvel essai possible) ou rejet définitif
-- (contrôles de la PA : un renvoi crée alors une nouvelle transmission).
create or replace function public._pa_echec_depot(p_transmission uuid, p_message text, p_definitif boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t public.pa_transmissions; v_msg text := left(coalesce(nullif(trim(p_message), ''), 'Erreur inconnue'), 500);
begin
  select * into t from public.pa_transmissions where id = p_transmission for update;
  if not found then raise exception 'Transmission introuvable'; end if;
  if t.statut <> 'a_deposer' then raise exception 'Transmission déjà déposée'; end if;
  update public.pa_transmissions set
    tentatives = tentatives + 1,
    derniere_erreur = v_msg,
    statut = case when p_definitif then 'rejetee' else statut end,
    statut_le = case when p_definitif then now() else statut_le end,
    historique = historique || jsonb_build_array(jsonb_build_object(
      'statut', case when p_definitif then 'rejetee' else 'a_deposer' end, 'le', now(), 'message', v_msg)),
    updated_at = now()
  where id = t.id;
end;
$$;

-- Entreprise destinataire d'une facture reçue : adresse électronique déclarée
-- (ou SIREN) d'une entreprise ayant activé la facture électronique. Nul si
-- aucune ou plusieurs correspondances (jamais de livraison au hasard).
create or replace function public._pa_entreprise_destinataire(p_adresse text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_ids uuid[]; v_siren text;
begin
  if p_adresse is null or length(trim(p_adresse)) = 0 then return null; end if;
  select array_agg(p.entreprise_id) into v_ids from public.pa_parametres p
    where p.active and lower(p.adresse_electronique) = lower(trim(p_adresse));
  if coalesce(array_length(v_ids, 1), 0) = 1 then return v_ids[1]; end if;
  if coalesce(array_length(v_ids, 1), 0) > 1 then return null; end if;
  v_siren := substring(trim(p_adresse) from '^(\d{9})');
  if v_siren is null then return null; end if;
  select array_agg(e.id) into v_ids from public.entreprises e
    join public.pa_parametres p on p.entreprise_id = e.id and p.active
    where e.siren = v_siren;
  if coalesce(array_length(v_ids, 1), 0) = 1 then return v_ids[1]; end if;
  return null;
end;
$$;

-- Facture reçue : enregistrement unique par (entreprise, plateforme, identifiant)
create or replace function public._pa_enregistrer_facture_recue(
  p_entreprise uuid, p_fournisseur_pa text, p_identifiant text, p_donnees jsonb, p_fichier_path text, p_fichier_type text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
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
  insert into public.factures_recues (entreprise_id, fournisseur_pa, identifiant_pa, fournisseur_nom, fournisseur_siren,
    fournisseur_tva, numero, type_document, date_emission, date_echeance, devise, total_ht, total_tva, total_ttc,
    ventilation_tva, lignes, alertes, fichier_path, fichier_type)
  values (p_entreprise, p_fournisseur_pa, p_identifiant,
    left(coalesce(nullif(trim(p_donnees->>'fournisseur_nom'), ''), 'Fournisseur inconnu'), 200),
    left(coalesce(p_donnees->>'fournisseur_siren', ''), 14),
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
    p_fichier_path, p_fichier_type)
  returning id into v_id;
  return v_id;
end;
$$;

-- Réponse (approuvée / refusée) transmise au fournisseur via la PA
create or replace function public._pa_noter_reponse_recue(p_facture_recue uuid, p_erreur text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.factures_recues set
    reponse_pa_le = case when p_erreur is null then now() else null end,
    reponse_pa_erreur = left(p_erreur, 500)
  where id = p_facture_recue and statut <> 'a_traiter';
  if not found then raise exception 'Facture reçue introuvable ou non traitée'; end if;
end;
$$;

-- Webhook : événement déjà traité ? (noté après traitement réussi)
create or replace function public._pa_noter_evenement(p_cle text, p_type text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  insert into public.pa_evenements (cle, type) values (p_cle, left(coalesce(p_type, ''), 60)) on conflict (cle) do nothing;
  get diagnostics v_n = row_count;
  return v_n = 1;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Traitement d'une facture reçue (session de l'utilisateur)
-- ---------------------------------------------------------------------

-- Accepter : dépense pré-remplie créée dans la même transaction.
-- p_justificatif : copie du PDF déposée par le serveur dans « justificatifs ».
create or replace function public.accepter_facture_recue(p_facture_recue uuid, p_compte text, p_date_paiement date default null, p_justificatif text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.factures_recues; v_regime text; v_ht numeric(14,2); v_tva numeric(14,2); v_dep uuid;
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
  if r.devise <> 'EUR' then raise exception 'Facture en % : saisissez la dépense en euros à la main', r.devise; end if;
  if not exists (select 1 from public.plan_comptes where numero = p_compte and usage_depense) then
    raise exception 'Catégorie de dépense invalide';
  end if;
  if p_justificatif is not null and (p_justificatif not like r.entreprise_id::text || '/%' or p_justificatif like '%..%') then
    raise exception 'Chemin de justificatif invalide';
  end if;
  select regime_tva into v_regime from public.entreprises where id = r.entreprise_id;
  v_ht := r.total_ht; v_tva := r.total_tva;
  if v_regime = 'franchise' then v_ht := r.total_ht + r.total_tva; v_tva := 0; end if;  -- TVA non récupérable

  insert into public.depenses (entreprise_id, date_depense, fournisseur, libelle, compte, montant_ht, montant_tva, date_paiement, justificatif_path)
  values (r.entreprise_id, coalesce(r.date_emission, current_date), r.fournisseur_nom,
          left('Facture ' || r.numero || ' (reçue par la plateforme agréée)', 500), p_compte, v_ht, v_tva, p_date_paiement, p_justificatif)
  returning id into v_dep;
  update public.factures_recues set statut = 'acceptee', depense_id = v_dep, traitee_le = now(), traitee_par = auth.uid(),
    reponse_pa_le = null, reponse_pa_erreur = null
  where id = r.id;
  return v_dep;
end;
$$;

create or replace function public.refuser_facture_recue(p_facture_recue uuid, p_motif text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.factures_recues;
begin
  select * into r from public.factures_recues where id = p_facture_recue for update;
  if not found or not public.a_acces(r.entreprise_id) then raise exception 'Facture reçue introuvable'; end if;
  if not public.a_acces(r.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  if r.statut <> 'a_traiter' then raise exception 'Facture % déjà traitée', r.numero; end if;
  if p_motif is null or length(trim(p_motif)) < 3 then raise exception 'Motif du refus requis'; end if;
  update public.factures_recues set statut = 'refusee', motif_refus = left(trim(p_motif), 500), traitee_le = now(),
    traitee_par = auth.uid(), reponse_pa_le = null, reponse_pa_erreur = null
  where id = r.id;
end;
$$;

revoke all on function public.accepter_facture_recue(uuid, text, date, text) from public, anon;
revoke all on function public.refuser_facture_recue(uuid, text) from public, anon;
grant execute on function public.accepter_facture_recue(uuid, text, date, text) to authenticated;
grant execute on function public.refuser_facture_recue(uuid, text) to authenticated;

-- Fonctions internes : jamais exécutables par les rôles clients
-- (Supabase accorde EXECUTE par défaut à anon / authenticated / service_role).
revoke all on function public._pa_meme_entreprise() from public, anon, authenticated;
revoke all on function public.pa_parametres_horodatage() from public, anon, authenticated;
revoke all on function public._pa_maj_statut(uuid, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public._pa_enregistrer_depot(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public._pa_echec_depot(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public._pa_entreprise_destinataire(text) from public, anon, authenticated;
revoke all on function public._pa_enregistrer_facture_recue(uuid, text, text, jsonb, text, text) from public, anon, authenticated;
revoke all on function public._pa_noter_reponse_recue(uuid, text) from public, anon, authenticated;
revoke all on function public._pa_noter_evenement(text, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on function public._pa_meme_entreprise() from service_role';
    execute 'grant execute on function public._pa_maj_statut(uuid, text, timestamptz, text, text) to service_role';
    execute 'grant execute on function public._pa_enregistrer_depot(uuid, text, text, timestamptz) to service_role';
    execute 'grant execute on function public._pa_echec_depot(uuid, text, boolean) to service_role';
    execute 'grant execute on function public._pa_entreprise_destinataire(text) to service_role';
    execute 'grant execute on function public._pa_enregistrer_facture_recue(uuid, text, text, jsonb, text, text) to service_role';
    execute 'grant execute on function public._pa_noter_reponse_recue(uuid, text) to service_role';
    execute 'grant execute on function public._pa_noter_evenement(text, text) to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 8. Fichiers des factures reçues : bucket privé, dossier = entreprise.
--    Lecture par les membres (expert-comptable compris) ; dépôt par le
--    serveur seulement (aucune politique d'écriture pour les utilisateurs).
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('factures_recues', 'factures_recues', false, 10485760, array['application/pdf', 'application/xml', 'text/xml'])
on conflict (id) do nothing;

create policy factures_recues_fichier_lecture on storage.objects for select to authenticated
  using (bucket_id = 'factures_recues' and public.a_acces(((storage.foldername(name))[1])::uuid));

-- ---------------------------------------------------------------------
-- 9. Limite d'usage : dépôts sur la plateforme (facturés par le partenaire)
-- ---------------------------------------------------------------------
insert into public.limites_usage (action, libelle, par_jour)
values ('transmission_pa', 'transmissions à la plateforme agréée', 300)
on conflict (action) do nothing;
