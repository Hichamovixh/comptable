-- =====================================================================
-- Démarrage sans friction et santé de l'installation
-- - version_schema() : version attendue par le code (contrôlée par /api/sante, exécutable par anon)
-- - import CSV des clients et du catalogue, en une transaction, avec dédoublonnage
-- - reprise d'une balance N-1 (à-nouveaux) contrôlée : équilibre, comptes connus ou créés
-- - assistant de démarrage : compteurs en une requête, masquage par utilisateur
-- Les fonctions internes « _… » ne sont exécutables par aucun rôle d'API (Supabase accorde EXECUTE
-- par défaut à anon et authenticated : retrait explicite).
-- =====================================================================

-- ---------- Version du schéma ----------
-- Numéro de la dernière migration qui change le schéma. Toute migration suivante redéfinit cette fonction
-- et met à jour VERSION_SCHEMA_ATTENDUE (src/lib/sante.ts).
create or replace function public.version_schema()
returns integer language sql immutable set search_path = public as $$ select 22 $$;
revoke all on function public.version_schema() from public;
grant execute on function public.version_schema() to anon, authenticated, service_role;

-- ---------- Fonctions internes ----------
-- Clé de dédoublonnage d'un nom : identique à cleNom() (src/lib/import/csv.ts).
create or replace function public._cle_nom(p text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(
    lower(translate(
      replace(replace(replace(replace(coalesce(p, ''), 'œ', 'oe'), 'Œ', 'oe'), 'æ', 'ae'), 'Æ', 'ae'),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ',
      'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUYY')),
    '[^a-z0-9]+', ' ', 'g'));
$$;
revoke all on function public._cle_nom(text) from public, anon, authenticated;

-- Clé de Luhn du SIREN
create or replace function public._siren_valide(p text)
returns boolean language plpgsql immutable set search_path = public as $$
declare v_somme integer := 0; v_c integer;
begin
  if p is null or p !~ '^[0-9]{9}$' then return false; end if;
  for i in 0..8 loop
    v_c := substr(p, 9 - i, 1)::integer;
    if i % 2 = 1 then
      v_c := v_c * 2;
      if v_c > 9 then v_c := v_c - 9; end if;
    end if;
    v_somme := v_somme + v_c;
  end loop;
  return v_somme % 10 = 0;
end;
$$;
revoke all on function public._siren_valide(text) from public, anon, authenticated;

-- Champ texte d'une ligne JSON : chaîne nettoyée et tronquée ('' si absent)
create or replace function public._champ(p jsonb, p_cle text, p_max integer)
returns text language sql immutable set search_path = public as $$
  select left(btrim(regexp_replace(coalesce(case when jsonb_typeof(p -> p_cle) = 'string' then p ->> p_cle end, ''), '\s+', ' ', 'g')), p_max);
$$;
revoke all on function public._champ(jsonb, text, integer) from public, anon, authenticated;

-- Numéro de ligne du fichier (pour les messages), sinon rang dans la liste
create or replace function public._ligne(p jsonb, p_rang integer)
returns integer language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p -> 'ligne') = 'number' and (p ->> 'ligne') ~ '^[0-9]{1,7}$' then (p ->> 'ligne')::integer else p_rang end;
$$;
revoke all on function public._ligne(jsonb, integer) from public, anon, authenticated;

-- ---------- Import des clients ----------
-- Une seule transaction : la moindre ligne invalide annule tout l'import.
-- Doublon : même SIREN, sinon même nom normalisé (sauf deux SIREN différents : homonymes).
-- p_mettre_a_jour : complète le client existant avec les champs non vides du fichier ; sinon la ligne est ignorée.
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

  for l in select value from jsonb_array_elements(p_lignes) loop
    v_rang := v_rang + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'Ligne % : format invalide', v_rang; end if;
    v_ligne := public._ligne(l, v_rang);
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

-- ---------- Import du catalogue ----------
-- Clé d'unicité identique à la saisie : left(lower(trim(designation)), 200). En franchise, TVA ramenée à 0 %.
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
  select e.regime_tva = 'franchise' into v_franchise from public.entreprises e where e.id = p_entreprise;

  for l in select value from jsonb_array_elements(p_lignes) loop
    v_rang := v_rang + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'Ligne % : format invalide', v_rang; end if;
    v_ligne := public._ligne(l, v_rang);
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

-- ---------- Reprise d'une balance N-1 ----------
-- Écritures du journal AN datées du premier jour repris (pièce REPRISE-AAAA), une par paire débit / crédit
-- (appariement des soldes : la somme est conservée au centime). Classes 6 et 7 regroupées dans le résultat
-- de l'exercice précédent (120000 bénéfice, 129000 perte). Compte absent du plan : créé s'il prolonge un compte
-- existant de même racine (ex. 512100 sous 512000), avec un libellé dérivé (jamais saisi par l'utilisateur,
-- le plan étant commun à toutes les entreprises).
create or replace function public._compte_reprise(p_compte text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_lib text;
begin
  if p_compte !~ '^[1-5][0-9]{5}$' then return false; end if;
  if exists (select 1 from public.plan_comptes where numero = p_compte) then return false; end if;
  select pc.libelle into v_lib from public.plan_comptes pc where pc.numero like left(p_compte, 3) || '%' order by pc.numero limit 1;
  if v_lib is null then
    select pc.libelle into v_lib from public.plan_comptes pc where pc.numero like left(p_compte, 2) || '%' order by pc.numero limit 1;
  end if;
  if v_lib is null then
    raise exception 'Compte % inconnu du plan comptable : regroupez-le sur un compte existant de la même classe', p_compte;
  end if;
  insert into public.plan_comptes (numero, libelle, usage_depense)
  values (p_compte, left(v_lib, 150) || ' (' || p_compte || ')', false)
  on conflict (numero) do nothing;
  return true;
end;
$$;
revoke all on function public._compte_reprise(text) from public, anon, authenticated;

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
begin
  if p_entreprise is null or not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Reprise de balance réservée aux administrateurs de l''entreprise (abonnement actif)';
  end if;
  if p_date is null then raise exception 'Date de reprise manquante'; end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Balance vide';
  end if;
  if jsonb_array_length(p_lignes) > 2000 then raise exception 'Balance : 2 000 lignes maximum'; end if;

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

-- Annulation de la reprise (administrateurs ; refusée par le verrouillage si la période est clôturée)
create or replace function public.annuler_reprise_balance(p_entreprise uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if p_entreprise is null or not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Reprise de balance réservée aux administrateurs de l''entreprise (abonnement actif)';
  end if;
  delete from public.ecritures_od o where o.entreprise_id = p_entreprise and o.journal = 'AN' and o.piece_ref like 'REPRISE-%';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.annuler_reprise_balance(uuid) from public, anon;
grant execute on function public.annuler_reprise_balance(uuid) to authenticated;

-- ---------- Assistant de démarrage ----------
create table public.demarrage_masque (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  masque_le timestamptz not null default now(),
  primary key (entreprise_id, user_id)
);
alter table public.demarrage_masque enable row level security;
create policy demarrage_masque_lecture on public.demarrage_masque for select to authenticated
  using (user_id = auth.uid() and public.a_acces(entreprise_id));
create policy demarrage_masque_ajout on public.demarrage_masque for insert to authenticated
  with check (user_id = auth.uid() and public.a_acces(entreprise_id));
create policy demarrage_masque_suppression on public.demarrage_masque for delete to authenticated
  using (user_id = auth.uid() and public.a_acces(entreprise_id));
revoke all on public.demarrage_masque from anon;

-- Compteurs de l'assistant en une requête (SECURITY INVOKER : RLS appliquée ; invitations visibles des administrateurs)
create or replace function public.etat_demarrage(p_entreprise uuid, p_debut_exercice date)
returns table (
  clients integer, articles integer, factures_emises integer, operations_bancaires integer,
  expert_comptable boolean, reprise_balance boolean, historique boolean, masque boolean
)
language sql stable security invoker set search_path = public as $$
  select
    (select count(*) from public.clients c where c.entreprise_id = p_entreprise)::integer,
    (select count(*) from public.articles a where a.entreprise_id = p_entreprise)::integer,
    (select count(*) from public.factures f where f.entreprise_id = p_entreprise and f.statut = 'emise')::integer,
    (select count(*) from public.operations_bancaires o where o.entreprise_id = p_entreprise)::integer,
    exists (select 1 from public.membres m where m.entreprise_id = p_entreprise and m.role = 'comptable')
      or exists (select 1 from public.invitations i where i.entreprise_id = p_entreprise and i.role = 'comptable'),
    exists (select 1 from public.ecritures_od o where o.entreprise_id = p_entreprise and o.journal = 'AN' and o.piece_ref like 'REPRISE-%'),
    exists (select 1 from public.ecritures e where e.entreprise_id = p_entreprise and e.date_ecriture < p_debut_exercice
              and not (e.journal_code = 'AN' and e.piece_ref like 'REPRISE-%')),
    exists (select 1 from public.demarrage_masque d where d.entreprise_id = p_entreprise and d.user_id = auth.uid())
  where public.a_acces(p_entreprise);
$$;
revoke all on function public.etat_demarrage(uuid, date) from public, anon;
grant execute on function public.etat_demarrage(uuid, date) to authenticated;
