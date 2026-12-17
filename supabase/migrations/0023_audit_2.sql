-- =====================================================================
-- Second audit de sécurité et de correction (migrations 0017 à 0022 et
-- code associé). Chaque section a son scénario de contrôle :
--   1. invitations bloquées par l'offre Solo   → 170_scenario_audit2_invitation_solo.sql
--   2. doubles clics et requêtes simultanées   → 171_scenario_audit2_concurrence.sql
--   3. limites d'usage pendant l'essai         → 172_scenario_audit2_limites_essai.sql
--   4. reprise de balance et imports CSV       → 173_scenario_audit2_reprise_imports.sql
-- version_schema() n'est pas redéfinie ici (mise à jour à la fusion).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Invitation « membre » faite pendant l'essai, acceptée après le
--    passage à l'offre Solo.
--    Avant : accepter_invitations() insérait toutes les invitations en une
--    instruction ; la limite de l'offre (limite_offre) levait une exception
--    qui annulait TOUT (y compris les autres invitations de la personne, par
--    exemple un accès expert-comptable chez un autre client). L'application
--    ignorait l'erreur : invitation en attente, sans explication.
--    Après : chaque invitation est traitée séparément. Celle que l'offre
--    bloque reste en attente, marquée (date et motif), visible de
--    l'administrateur (Équipe) et de la personne invitée
--    (mes_invitations_en_attente()) ; elle est acceptée à la connexion
--    suivante dès que l'entreprise passe à l'offre Pro.
-- ---------------------------------------------------------------------
alter table public.invitations
  add column if not exists bloquee_le timestamptz,
  add column if not exists motif_blocage text check (motif_blocage is null or length(motif_blocage) <= 300);

-- Limite de l'offre : code d'erreur dédié (CPT01, intercepté par accepter_invitations) ; une mise à jour qui ne
-- change ni le rôle ni l'entreprise (marquage du blocage) n'est pas une nouvelle place.
create or replace function public.limite_offre()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text; v_statut text; v_n integer;
begin
  if new.role = 'comptable' or new.role = 'proprietaire' then return new; end if;
  if tg_op = 'UPDATE' and new.role = old.role and new.entreprise_id = old.entreprise_id then return new; end if;
  select plan, abonnement_statut into v_plan, v_statut from public.entreprises where id = new.entreprise_id;
  if v_plan <> 'solo' or v_statut = 'essai' then return new; end if;
  if tg_table_name = 'membres' then
    select count(*) into v_n from public.membres
      where entreprise_id = new.entreprise_id and role <> 'comptable' and user_id <> new.user_id;
  else
    select (select count(*) from public.membres where entreprise_id = new.entreprise_id and role <> 'comptable')
         + (select count(*) from public.invitations where entreprise_id = new.entreprise_id and role <> 'comptable' and id <> new.id)
      into v_n;
  end if;
  if v_n >= 1 then
    raise exception 'Offre Solo : un seul utilisateur. Passez à l''offre Pro pour inviter des collaborateurs (l''accès expert-comptable reste illimité).'
      using errcode = 'CPT01';
  end if;
  return new;
end;
$$;
revoke all on function public.limite_offre() from public, anon, authenticated;

create or replace function public.accepter_invitations()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_n integer := 0;
  v_ajout integer;
  i public.invitations;
begin
  select lower(email) into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  for i in select * from public.invitations where lower(email) = v_email order by created_at, id for update loop
    begin
      insert into public.membres (entreprise_id, user_id, role, email)
      values (i.entreprise_id, v_uid, i.role, v_email)
      on conflict (entreprise_id, user_id) do nothing;
      get diagnostics v_ajout = row_count;
      v_n := v_n + v_ajout;
      delete from public.invitations where id = i.id;
    exception when sqlstate 'CPT01' then
      -- Place refusée par l'offre : l'invitation reste en attente, avec le motif
      update public.invitations set bloquee_le = now(), motif_blocage = left(sqlerrm, 300) where id = i.id;
    end;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.accepter_invitations() from public, anon;
grant execute on function public.accepter_invitations() to authenticated;

-- Invitations encore en attente pour l'adresse (confirmée) de l'utilisateur connecté, avec le motif d'un blocage
create or replace function public.mes_invitations_en_attente()
returns table (invitation_id uuid, raison_sociale text, role text, invitee_le timestamptz, bloquee_le timestamptz, motif_blocage text)
language sql stable security definer set search_path = public as $$
  select i.id, e.raison_sociale, i.role, i.created_at, i.bloquee_le, i.motif_blocage
  from auth.users u
  join public.invitations i on lower(i.email) = lower(u.email)
  join public.entreprises e on e.id = i.entreprise_id
  where u.id = auth.uid() and u.email_confirmed_at is not null
  order by i.created_at, i.id;
$$;
revoke all on function public.mes_invitations_en_attente() from public, anon;
grant execute on function public.mes_invitations_en_attente() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Doubles clics et requêtes simultanées : verrous transactionnels.
--    Avant : deux encaissements simultanés du solde passaient tous les deux
--    (chacun lisait « déjà encaissé = 0 ») ; deux avoirs émis en même temps
--    pouvaient dépasser la facture d'origine ; une reprise de balance envoyée
--    deux fois doublait les à-nouveaux ; un import CSV envoyé deux fois créait
--    les clients en double.
--    Après : verrou consultatif par facture (encaissements et avoirs) et par
--    entreprise (imports, reprise) : la seconde requête attend la première
--    puis voit son résultat.
-- ---------------------------------------------------------------------
create or replace function public.paiements_garde()
returns trigger language plpgsql as $$
declare f public.factures; v_deja numeric(14,2); v_avoirs numeric(14,2);
begin
  -- Sérialise les encaissements (et avoirs) d'une même facture jusqu'à la fin de la transaction
  perform pg_advisory_xact_lock(hashtextextended('compta:facture:' || new.facture_id::text, 0));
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
revoke all on function public.paiements_garde() from public, anon, authenticated;

create or replace function public.factures_avoir_plafond()
returns trigger language plpgsql as $$
declare v_total numeric; v_deja numeric;
begin
  if not (old.statut = 'brouillon' and new.statut = 'emise' and new.type = 'avoir') then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('compta:facture:' || new.facture_origine_id::text, 0));
  select total_ttc into v_total from public.factures where id = new.facture_origine_id;
  select coalesce(sum(total_ttc), 0) into v_deja from public.factures
    where facture_origine_id = new.facture_origine_id and type = 'avoir' and statut = 'emise' and id <> new.id;
  if v_deja + new.total_ttc > v_total + 0.005 then
    raise exception 'Avoir supérieur au montant restant de la facture d''origine (% sur % TTC déjà crédités)', v_deja, v_total;
  end if;
  return new;
end;
$$;
revoke all on function public.factures_avoir_plafond() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Limites d'usage pendant l'essai.
--    Avant : chaque entreprise créée (20 par compte) avait son propre quota
--    d'emails et de lectures de justificatifs par l'IA (appels facturés) et un
--    nouvel essai complet, même pour un SIREN déjà créé par le même compte ;
--    les imports CSV (2 000 lignes) n'étaient pas plafonnés.
--    Après : plafond d'essai commun aux entreprises en essai d'un même compte
--    (par_jour_essai), y compris pour la tâche quotidienne ; pas de nouvel
--    essai pour un SIREN que le compte possède déjà ; imports plafonnés.
-- ---------------------------------------------------------------------
alter table public.limites_usage add column if not exists par_jour_essai integer check (par_jour_essai is null or par_jour_essai > 0);
update public.limites_usage set par_jour_essai = 20 where action in ('email', 'lecture_justificatif');
insert into public.limites_usage (action, libelle, par_jour) values
  ('import_csv', 'imports de fichiers (clients, catalogue, balance)', 50)
on conflict (action) do nothing;

create or replace function public._consommer_usage(p_entreprise uuid, p_action text, p_nombre integer default 1)
returns integer language plpgsql security definer set search_path = public as $$
declare
  l public.limites_usage;
  e public.entreprises;
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_n integer;
  v_essai integer;
begin
  select * into l from public.limites_usage where action = p_action;
  if not found then raise exception 'Action limitée inconnue : %', p_action; end if;
  if p_entreprise is null or p_nombre is null or p_nombre < 1 or p_nombre > 1000 then
    raise exception 'Consommation invalide';
  end if;
  if p_nombre <= l.par_jour then
    -- Atomique : la ligne du jour est verrouillée par l'upsert, le plafond vérifié dans la même instruction
    insert into public.usages as u (entreprise_id, action, jour, nombre)
    values (p_entreprise, p_action, v_jour, p_nombre)
    on conflict (entreprise_id, action, jour) do update set nombre = u.nombre + excluded.nombre
      where u.nombre + excluded.nombre <= l.par_jour
    returning nombre into v_n;
  end if;
  if v_n is null then
    raise exception 'Limite quotidienne atteinte : % par jour au maximum (%). Réessayez demain ou contactez le support.',
      l.par_jour, l.libelle;
  end if;

  -- Essai : plafond commun à toutes les entreprises en essai créées par le même compte
  if l.par_jour_essai is not null then
    select * into e from public.entreprises where id = p_entreprise;
    if found and e.abonnement_statut = 'essai' then
      perform pg_advisory_xact_lock(hashtextextended('compta:essai:' || coalesce(e.created_by::text, e.id::text) || ':' || p_action, 0));
      select coalesce(sum(u.nombre), 0) into v_essai
      from public.usages u join public.entreprises x on x.id = u.entreprise_id
      where u.action = p_action and u.jour = v_jour and x.abonnement_statut = 'essai'
        and (x.id = e.id or x.created_by = e.created_by);
      if v_essai > l.par_jour_essai then
        -- L'exception annule aussi la consommation ci-dessus
        raise exception 'Période d''essai : % par jour au maximum (%), toutes vos entreprises en essai confondues. Souscrivez un abonnement pour la limite normale (% par jour et par entreprise).',
          l.par_jour_essai, l.libelle, l.par_jour;
      end if;
      return least(l.par_jour - v_n, l.par_jour_essai - v_essai);
    end if;
  end if;
  return l.par_jour - v_n;
end;
$$;
revoke all on function public._consommer_usage(uuid, text, integer) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._consommer_usage(uuid, text, integer) to service_role';
  end if;
end $$;

-- Création d'entreprise : un SIREN que le compte possède déjà ne rouvre pas d'essai (fin d'essai la plus ancienne reprise)
create or replace function public.creer_entreprise(
  p_raison_sociale text, p_siren text, p_forme text default 'SASU', p_adresse text default '', p_code_postal text default '',
  p_ville text default '', p_code_ape text default '', p_tva_intra text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_uid uuid := auth.uid(); v_essai_fin date; v_fin date;
begin
  if v_uid is null then raise exception 'Non authentifié'; end if;
  if (select count(*) from public.membres where user_id = v_uid and role = 'proprietaire') >= 20 then
    raise exception 'Nombre maximal d''entreprises atteint';
  end if;
  insert into public.entreprises (raison_sociale, siren, forme_juridique, adresse, code_postal, ville, code_ape, tva_intra, created_by)
  values (trim(p_raison_sociale), p_siren, coalesce(nullif(trim(p_forme), ''), 'SASU'),
          p_adresse, p_code_postal, p_ville, p_code_ape, p_tva_intra, v_uid)
  returning id, essai_fin into v_id, v_fin;

  select min(e.essai_fin) into v_essai_fin
  from public.entreprises e join public.membres m on m.entreprise_id = e.id
  where m.user_id = v_uid and m.role = 'proprietaire' and e.siren = p_siren and e.id <> v_id;
  if v_essai_fin is not null and v_essai_fin < v_fin then
    perform set_config('compta.systeme', 'on', true);
    update public.entreprises set essai_fin = v_essai_fin where id = v_id;
    perform set_config('compta.systeme', 'off', true);
  end if;

  insert into public.membres (entreprise_id, user_id, role, email)
  values (v_id, v_uid, 'proprietaire', coalesce((select email from auth.users where id = v_uid), ''));
  return v_id;
end;
$$;
revoke all on function public.creer_entreprise(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.creer_entreprise(text, text, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Reprise de balance et imports CSV.
--    a) Formules de tableur : une valeur importée commençant par « = » ou « @ »,
--       ou par « + » / « - » suivis d'autre chose qu'un nombre ou un numéro de
--       téléphone, est refusée (elle serait restituée telle quelle dans les
--       exports ouverts dans un tableur).
--    b) Reprise datée du premier jour d'un exercice uniquement.
--    c) Écritures « REPRISE-… » : créées, modifiées et supprimées uniquement par
--       importer_balance_ouverture / annuler_reprise_balance (administrateurs).
--    d) Imports et reprise sérialisés par entreprise et décomptés (import_csv).
-- ---------------------------------------------------------------------
create or replace function public._formule_tableur(p text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p ~ '^\s*[=@]' or (p ~ '^\s*[+-]' and p !~ '^\s*[+-][0-9 .,()/+-]*$'), false);
$$;
revoke all on function public._formule_tableur(text) from public, anon, authenticated;

-- Contrôle de toutes les valeurs texte d'une ligne importée
create or replace function public._ligne_sans_formule(p jsonb, p_ligne integer)
returns void language plpgsql immutable set search_path = public as $$
declare v_cle text; v_val text;
begin
  for v_cle, v_val in select key, value from jsonb_each_text(p) where jsonb_typeof(p -> key) = 'string' loop
    if public._formule_tableur(v_val) then
      raise exception 'Ligne % : valeur « % » refusée, elle commence par =, +, - ou @ (formule de tableur)', p_ligne, left(v_val, 40);
    end if;
  end loop;
end;
$$;
revoke all on function public._ligne_sans_formule(jsonb, integer) from public, anon, authenticated;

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
    if old.piece_ref like 'REPRISE-%' then
      raise exception 'Écriture de reprise de balance : utilisez « Annuler la reprise » (États financiers → Reprise, administrateurs)';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (new.piece_ref like 'AFF-%' or new.piece_ref like 'AMO-%') then
    raise exception 'Pièces « AFF-… » et « AMO-… » réservées à l''affectation du résultat et aux amortissements';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.piece_ref like 'REPRISE-%' then
    raise exception 'Pièces « REPRISE-… » réservées à la reprise de balance (États financiers → Reprise, administrateurs)';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.ecritures_od_systeme_garde() from public, anon, authenticated;

create or replace function public.importer_clients(p_entreprise uuid, p_lignes jsonb, p_mettre_a_jour boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l jsonb;
  v_rang integer := 0;
  v_ligne integer;
  v_nom text; v_siren text; v_tva text; v_email text; v_pays text; v_regime text; v_pro boolean;
  v_id uuid;
  v_crees integer := 0; v_maj integer := 0; v_ignores integer := 0;
begin
  if p_entreprise is null or not public.a_acces(p_entreprise, true) then
    raise exception 'Accès refusé : import réservé aux utilisateurs qui peuvent modifier cette entreprise (abonnement actif)';
  end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Import : aucune ligne à importer';
  end if;
  if jsonb_array_length(p_lignes) > 2000 then
    raise exception 'Import : 2 000 lignes maximum par fichier';
  end if;
  -- Un import à la fois par entreprise (double clic) ; décompté seulement s'il aboutit
  perform pg_advisory_xact_lock(hashtextextended('compta:import:' || p_entreprise::text, 0));
  perform public._consommer_usage(p_entreprise, 'import_csv', 1);

  for l in select value from jsonb_array_elements(p_lignes) loop
    v_rang := v_rang + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'Ligne % : format invalide', v_rang; end if;
    v_ligne := public._ligne(l, v_rang);
    perform public._ligne_sans_formule(l, v_ligne);
    v_nom := public._champ(l, 'nom', 200);
    if v_nom = '' then raise exception 'Ligne % : nom vide', v_ligne; end if;
    v_siren := regexp_replace(public._champ(l, 'siren', 20), '\s', '', 'g');
    if v_siren <> '' and not public._siren_valide(v_siren) then
      raise exception 'Ligne % : SIREN invalide (%)', v_ligne, v_siren;
    end if;
    v_tva := upper(regexp_replace(public._champ(l, 'tva_intra', 20), '\s', '', 'g'));
    if v_tva <> '' and v_tva !~ '^[A-Z]{2}[0-9A-Z]{2,13}$' then
      raise exception 'Ligne % : n° de TVA invalide (%)', v_ligne, v_tva;
    end if;
    v_email := lower(public._champ(l, 'email', 200));
    if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Ligne % : email invalide (%)', v_ligne, v_email;
    end if;
    v_pays := public._champ(l, 'pays', 100);
    v_regime := public._champ(l, 'regime_tva', 20);
    if v_regime not in ('france', 'ue_services', 'ue_biens', 'hors_ue') then v_regime := 'france'; end if;
    v_pro := case when jsonb_typeof(l -> 'est_professionnel') = 'boolean' then (l ->> 'est_professionnel')::boolean else true end;

    v_id := null;
    if v_siren <> '' then
      select c.id into v_id from public.clients c
      where c.entreprise_id = p_entreprise and c.siren = v_siren order by c.created_at limit 1;
    end if;
    if v_id is null then
      select c.id into v_id from public.clients c
      where c.entreprise_id = p_entreprise and public._cle_nom(c.nom) = public._cle_nom(v_nom)
        and (c.siren = '' or v_siren = '')
      order by c.created_at limit 1;
    end if;

    if v_id is null then
      insert into public.clients (entreprise_id, nom, siren, tva_intra, adresse, code_postal, ville, pays, email, telephone,
                                  est_professionnel, regime_tva)
      values (p_entreprise, v_nom, v_siren, v_tva, public._champ(l, 'adresse', 500), public._champ(l, 'code_postal', 20),
              public._champ(l, 'ville', 200), coalesce(nullif(v_pays, ''), 'France'), v_email, public._champ(l, 'telephone', 50),
              v_pro, v_regime);
      v_crees := v_crees + 1;
    elsif p_mettre_a_jour then
      update public.clients c set
        nom = v_nom,
        siren = coalesce(nullif(v_siren, ''), c.siren),
        tva_intra = coalesce(nullif(v_tva, ''), c.tva_intra),
        adresse = coalesce(nullif(public._champ(l, 'adresse', 500), ''), c.adresse),
        code_postal = coalesce(nullif(public._champ(l, 'code_postal', 20), ''), c.code_postal),
        ville = coalesce(nullif(public._champ(l, 'ville', 200), ''), c.ville),
        pays = coalesce(nullif(v_pays, ''), c.pays),
        regime_tva = case when v_pays <> '' then v_regime else c.regime_tva end,
        email = coalesce(nullif(v_email, ''), c.email),
        telephone = coalesce(nullif(public._champ(l, 'telephone', 50), ''), c.telephone),
        est_professionnel = v_pro
      where c.id = v_id and c.entreprise_id = p_entreprise;
      v_maj := v_maj + 1;
    else
      v_ignores := v_ignores + 1;
    end if;
  end loop;
  return jsonb_build_object('crees', v_crees, 'mis_a_jour', v_maj, 'ignores', v_ignores);
end;
$$;
revoke all on function public.importer_clients(uuid, jsonb, boolean) from public, anon;
grant execute on function public.importer_clients(uuid, jsonb, boolean) to authenticated;

create or replace function public.importer_articles(p_entreprise uuid, p_lignes jsonb, p_mettre_a_jour boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l jsonb;
  v_rang integer := 0;
  v_ligne integer;
  v_des text; v_cle text; v_prix numeric; v_taux numeric;
  v_franchise boolean;
  v_crees integer := 0; v_maj integer := 0; v_ignores integer := 0;
begin
  if p_entreprise is null or not public.a_acces(p_entreprise, true) then
    raise exception 'Accès refusé : import réservé aux utilisateurs qui peuvent modifier cette entreprise (abonnement actif)';
  end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Import : aucune ligne à importer';
  end if;
  if jsonb_array_length(p_lignes) > 2000 then
    raise exception 'Import : 2 000 lignes maximum par fichier';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('compta:import:' || p_entreprise::text, 0));
  perform public._consommer_usage(p_entreprise, 'import_csv', 1);
  select e.regime_tva = 'franchise' into v_franchise from public.entreprises e where e.id = p_entreprise;

  for l in select value from jsonb_array_elements(p_lignes) loop
    v_rang := v_rang + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'Ligne % : format invalide', v_rang; end if;
    v_ligne := public._ligne(l, v_rang);
    perform public._ligne_sans_formule(l, v_ligne);
    v_des := public._champ(l, 'designation', 500);
    if v_des = '' then raise exception 'Ligne % : désignation vide', v_ligne; end if;
    v_cle := left(lower(v_des), 200);
    if jsonb_typeof(l -> 'prix_unitaire_ht') <> 'number' then raise exception 'Ligne % : prix HT manquant', v_ligne; end if;
    v_prix := round((l ->> 'prix_unitaire_ht')::numeric, 2);
    if v_prix < 0 or v_prix > 10000000 then raise exception 'Ligne % : prix HT hors limites (%)', v_ligne, v_prix; end if;
    if jsonb_typeof(l -> 'taux_tva') <> 'number' then raise exception 'Ligne % : taux de TVA manquant', v_ligne; end if;
    v_taux := (l ->> 'taux_tva')::numeric;
    if v_taux not in (0, 2.1, 5.5, 10, 20) then raise exception 'Ligne % : taux de TVA non autorisé (%)', v_ligne, v_taux; end if;
    if v_franchise then v_taux := 0; end if;

    if not exists (select 1 from public.articles a where a.entreprise_id = p_entreprise and a.cle = v_cle) then
      insert into public.articles (entreprise_id, cle, designation, unite, prix_unitaire_ht, taux_tva, utilisations)
      values (p_entreprise, v_cle, v_des, public._champ(l, 'unite', 20), v_prix, v_taux, 0);
      v_crees := v_crees + 1;
    elsif p_mettre_a_jour then
      update public.articles a set designation = v_des, unite = public._champ(l, 'unite', 20), prix_unitaire_ht = v_prix, taux_tva = v_taux
      where a.entreprise_id = p_entreprise and a.cle = v_cle;
      v_maj := v_maj + 1;
    else
      v_ignores := v_ignores + 1;
    end if;
  end loop;
  return jsonb_build_object('crees', v_crees, 'mis_a_jour', v_maj, 'ignores', v_ignores);
end;
$$;
revoke all on function public.importer_articles(uuid, jsonb, boolean) from public, anon;
grant execute on function public.importer_articles(uuid, jsonb, boolean) to authenticated;

-- Premier jour d'un exercice de l'entreprise : début du premier exercice connu (ou d'un exercice antérieur de
-- même date anniversaire), ou lendemain de la fin d'un exercice (exercice suivant, premier exercice long compris).
create or replace function public._debut_exercice_valide(p_entreprise uuid, p_date date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.entreprises e, generate_series(0, 100) k
    where e.id = p_entreprise
      and p_date in ((e.debut_exercice - make_interval(years => k))::date, (e.fin_exercice + 1 + make_interval(years => k))::date)
  );
$$;
revoke all on function public._debut_exercice_valide(uuid, date) from public, anon, authenticated;

create or replace function public.importer_balance_ouverture(p_entreprise uuid, p_date date, p_lignes jsonb, p_remplacer boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l jsonb;
  v_rang integer := 0;
  v_ligne integer;
  v_compte text;
  v_total_d numeric(16,2) := 0;
  v_total_c numeric(16,2) := 0;
  v_resultat numeric(16,2);
  v_d_comptes text[]; v_d_montants numeric[];
  v_c_comptes text[]; v_c_montants numeric[];
  i integer := 1; j integer := 1;
  v_m numeric;
  v_ecritures integer := 0;
  v_crees integer := 0;
  v_supprimees integer := 0;
  v_piece text;
  v_debut date;
begin
  if p_entreprise is null or not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Reprise de balance réservée aux administrateurs de l''entreprise (abonnement actif)';
  end if;
  if p_date is null then raise exception 'Date de reprise manquante'; end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Balance vide';
  end if;
  if jsonb_array_length(p_lignes) > 2000 then raise exception 'Balance : 2 000 lignes maximum'; end if;
  -- Une reprise à la fois par entreprise (double clic : la seconde voit la première et exige « remplacer »)
  perform pg_advisory_xact_lock(hashtextextended('compta:import:' || p_entreprise::text, 0));

  -- Contrôle de chaque ligne
  for l in select value from jsonb_array_elements(p_lignes) loop
    v_rang := v_rang + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'Ligne % : format invalide', v_rang; end if;
    v_ligne := public._ligne(l, v_rang);
    v_compte := public._champ(l, 'compte', 10);
    if v_compte !~ '^[1-7][0-9]{5}$' then raise exception 'Ligne % : compte invalide (%), 6 chiffres de classe 1 à 7 attendus', v_ligne, v_compte; end if;
    if jsonb_typeof(l -> 'debit') <> 'number' or jsonb_typeof(l -> 'credit') <> 'number'
       or (l ->> 'debit')::numeric < 0 or (l ->> 'credit')::numeric < 0
       or (l ->> 'debit')::numeric > 1e11 or (l ->> 'credit')::numeric > 1e11 then
      raise exception 'Ligne % : débit et crédit positifs attendus', v_ligne;
    end if;
    v_total_d := v_total_d + round((l ->> 'debit')::numeric, 2);
    v_total_c := v_total_c + round((l ->> 'credit')::numeric, 2);
  end loop;
  if v_total_d <> v_total_c then
    raise exception 'Balance déséquilibrée : total débit % ≠ total crédit % (écart %)', v_total_d, v_total_c, v_total_d - v_total_c;
  end if;
  if v_total_d = 0 then raise exception 'Balance vide : tous les soldes sont nuls'; end if;

  -- À-nouveaux : au premier jour d'un exercice, jamais en cours d'exercice
  if not public._debut_exercice_valide(p_entreprise, p_date) then
    select debut_exercice into v_debut from public.entreprises where id = p_entreprise;
    raise exception 'Date de reprise : le % n''est pas le premier jour d''un exercice (votre exercice commence le %)',
      to_char(p_date, 'DD/MM/YYYY'), to_char(v_debut, 'DD/MM');
  end if;
  perform public._consommer_usage(p_entreprise, 'import_csv', 1);

  -- Reprise précédente : remplacée sur demande seulement
  if exists (select 1 from public.ecritures_od o where o.entreprise_id = p_entreprise and o.journal = 'AN' and o.piece_ref like 'REPRISE-%') then
    if not p_remplacer then
      raise exception 'Une balance d''ouverture a déjà été reprise : cochez « Remplacer la reprise existante »';
    end if;
    delete from public.ecritures_od o where o.entreprise_id = p_entreprise and o.journal = 'AN' and o.piece_ref like 'REPRISE-%';
    get diagnostics v_supprimees = row_count;
  end if;

  -- Les soldes d'ouverture ne se reprennent qu'avant toute autre écriture
  if exists (select 1 from public.ecritures e where e.entreprise_id = p_entreprise and e.date_ecriture < p_date) then
    raise exception 'Des opérations sont déjà enregistrées avant le % : la reprise doit être datée du premier jour de votre premier exercice dans l''application', to_char(p_date, 'DD/MM/YYYY');
  end if;

  -- Soldes nets par compte (classes 6 et 7 → résultat)
  with lignes as (
    select case when public._champ(e, 'compte', 10) ~ '^[67]' then 'R' else public._champ(e, 'compte', 10) end as compte,
           round((e ->> 'debit')::numeric, 2) - round((e ->> 'credit')::numeric, 2) as net
    from jsonb_array_elements(p_lignes) e
  ), nets as (
    select case when compte <> 'R' then compte when sum(net) > 0 then '129000' else '120000' end as compte, sum(net) as net
    from lignes group by compte
  ), regroupes as (
    select compte, sum(net) as net from nets group by compte having sum(net) <> 0
  )
  select array_agg(compte order by compte) filter (where net > 0), array_agg(net order by compte) filter (where net > 0),
         array_agg(compte order by compte) filter (where net < 0), array_agg(-net order by compte) filter (where net < 0)
  into v_d_comptes, v_d_montants, v_c_comptes, v_c_montants
  from regroupes;

  select coalesce(sum(round((e ->> 'credit')::numeric, 2) - round((e ->> 'debit')::numeric, 2)), 0) into v_resultat
  from jsonb_array_elements(p_lignes) e where public._champ(e, 'compte', 10) ~ '^[67]';

  -- Comptes absents du plan (au plus 50 par reprise)
  select count(*) into v_crees from (
    select distinct c from unnest(coalesce(v_d_comptes, '{}') || coalesce(v_c_comptes, '{}')) c
    where not exists (select 1 from public.plan_comptes pc where pc.numero = c)
  ) x;
  if v_crees > 50 then raise exception 'Trop de comptes inconnus (%) : regroupez-les sur les comptes du plan', v_crees; end if;
  v_crees := 0;
  for v_compte in select distinct c from unnest(coalesce(v_d_comptes, '{}') || coalesce(v_c_comptes, '{}')) c loop
    if not exists (select 1 from public.plan_comptes pc where pc.numero = v_compte) then
      if v_compte !~ '^[1-5]' then
        raise exception 'Compte % inconnu du plan comptable', v_compte;
      end if;
      if public._compte_reprise(v_compte) then v_crees := v_crees + 1; end if;
    end if;
  end loop;

  -- Appariement des soldes débiteurs et créditeurs
  v_piece := 'REPRISE-' || to_char(p_date, 'YYYY');
  while i <= coalesce(array_length(v_d_comptes, 1), 0) and j <= coalesce(array_length(v_c_comptes, 1), 0) loop
    v_m := least(v_d_montants[i], v_c_montants[j]);
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (p_entreprise, p_date, 'AN', 'Reprise de la balance d''ouverture', v_d_comptes[i], v_c_comptes[j], v_m, v_piece);
    v_ecritures := v_ecritures + 1;
    v_d_montants[i] := v_d_montants[i] - v_m;
    v_c_montants[j] := v_c_montants[j] - v_m;
    if v_d_montants[i] = 0 then i := i + 1; end if;
    if v_c_montants[j] = 0 then j := j + 1; end if;
  end loop;

  return jsonb_build_object(
    'ecritures', v_ecritures,
    'comptes', coalesce(array_length(v_d_comptes, 1), 0) + coalesce(array_length(v_c_comptes, 1), 0),
    'comptes_crees', v_crees,
    'total', v_total_d,
    'resultat', v_resultat,
    'remplacees', v_supprimees
  );
end;
$$;
revoke all on function public.importer_balance_ouverture(uuid, date, jsonb, boolean) from public, anon;
grant execute on function public.importer_balance_ouverture(uuid, date, jsonb, boolean) to authenticated;

create or replace function public.annuler_reprise_balance(p_entreprise uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if p_entreprise is null or not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Reprise de balance réservée aux administrateurs de l''entreprise (abonnement actif)';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('compta:import:' || p_entreprise::text, 0));
  delete from public.ecritures_od o where o.entreprise_id = p_entreprise and o.journal = 'AN' and o.piece_ref like 'REPRISE-%';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.annuler_reprise_balance(uuid) from public, anon;
grant execute on function public.annuler_reprise_balance(uuid) to authenticated;
