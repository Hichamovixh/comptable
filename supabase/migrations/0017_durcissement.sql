-- =====================================================================
-- Durcissement avant ouverture au public
-- Chaque section a son scénario de contrôle (supabase/tests/113_… et suivants).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Archive Factur-X inaltérable : l'exemplaire archivé est généré ET
--    déposé par le serveur (clé secrète), jamais par l'utilisateur.
--    Avant : tout membre pouvait déposer un PDF de son choix dans le bucket
--    « factures » puis l'enregistrer comme archive d'une facture émise.
--    Scénario : 113_scenario_archive_serveur.sql
-- ---------------------------------------------------------------------

-- Plus d'écriture directe des utilisateurs dans le bucket (la lecture reste
-- ouverte à tous les membres, expert-comptable compris).
drop policy if exists factures_archive_ajout on storage.objects;

-- Le chemin d'archive n'est plus modifiable par les rôles clients : seule la
-- fonction interne _enregistrer_archive_facturx (service_role) l'écrit, une fois.
create or replace function public.factures_garde()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.statut <> 'brouillon' or new.numero is not null or new.facturx_path is not null then
      raise exception 'Une facture se crée en brouillon, sans numéro';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.statut <> 'brouillon' then
      raise exception 'Facture % émise : suppression interdite, faites un avoir', old.numero;
    end if;
    return old;
  end if;
  if old.statut <> 'brouillon' then
    if old.facturx_path is not null and new.facturx_path is distinct from old.facturx_path then
      raise exception 'Archive Factur-X déjà enregistrée pour %', old.numero;
    end if;
    if new.facturx_path is distinct from old.facturx_path and current_user in ('authenticated', 'anon') then
      raise exception 'Archive Factur-X : enregistrée uniquement par le serveur';
    end if;
    if (to_jsonb(new) - 'derniere_relance' - 'facturx_path') = (to_jsonb(old) - 'derniere_relance' - 'facturx_path') then
      return new;
    end if;
    raise exception 'Facture % émise : modification interdite, faites un avoir', old.numero;
  end if;
  if new.facturx_path is not null then
    raise exception 'Un brouillon n''a pas d''archive Factur-X';
  end if;
  if (new.statut <> 'brouillon' or new.numero is not null)
     and coalesce(current_setting('compta.emission', true), '') <> 'on' then
    raise exception 'Utilisez emettre_facture() pour émettre une facture';
  end if;
  if new.entreprise_id <> old.entreprise_id then
    raise exception 'Changement d''entreprise interdit';
  end if;
  return new;
end;
$$;

-- Enregistre (une seule fois) le chemin de l'exemplaire déposé par le serveur.
-- Renvoie le chemin effectivement retenu : celui d'un appel concurrent s'il
-- a été plus rapide (le serveur supprime alors son propre dépôt).
create or replace function public._enregistrer_archive_facturx(p_facture uuid, p_chemin text)
returns text language plpgsql security definer set search_path = public as $$
declare f public.factures;
begin
  select * into f from public.factures where id = p_facture for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if f.statut <> 'emise' then raise exception 'Archive Factur-X : facture non émise'; end if;
  if f.facturx_path is not null then return f.facturx_path; end if;
  if p_chemin is null or p_chemin not like f.entreprise_id::text || '/%.pdf' or p_chemin like '%..%' then
    raise exception 'Chemin d''archive invalide';
  end if;
  update public.factures set facturx_path = p_chemin where id = f.id;
  return p_chemin;
end;
$$;
revoke all on function public._enregistrer_archive_facturx(uuid, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._enregistrer_archive_facturx(uuid, text) to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Limites d'usage (sans infrastructure externe) : compteur atomique par
--    entreprise / action / jour (fuseau de Paris). Les plafonds sont
--    centralisés dans limites_usage (modifiables en SQL, sans redéploiement).
--    Le serveur consomme AVANT l'appel coûteux (email, lecture par Claude…).
--    Scénario : 114_scenario_limites_usage.sql
-- ---------------------------------------------------------------------
create table public.limites_usage (
  action text primary key,
  libelle text not null,
  par_jour integer not null check (par_jour > 0)
);
insert into public.limites_usage (action, libelle, par_jour) values
  ('email', 'emails envoyés', 100),
  ('lecture_justificatif', 'lectures automatiques de justificatifs', 100),
  ('partage', 'liens de partage créés', 200),
  ('import_bancaire', 'imports de relevés bancaires', 30);
alter table public.limites_usage enable row level security;
create policy limites_usage_lecture on public.limites_usage for select to authenticated using (true);

create table public.usages (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  action text not null references public.limites_usage(action),
  jour date not null,
  nombre integer not null check (nombre >= 0),
  primary key (entreprise_id, action, jour)
);
alter table public.usages enable row level security;
-- Lecture pour les membres ; aucune écriture directe (uniquement via les fonctions ci-dessous)
create policy usages_lecture on public.usages for select to authenticated using (public.a_acces(entreprise_id));

-- Interne (serveur / tâche quotidienne) : consomme p_nombre unités, ou refuse sans rien consommer.
-- Renvoie le nombre d'unités restantes aujourd'hui.
create or replace function public._consommer_usage(p_entreprise uuid, p_action text, p_nombre integer default 1)
returns integer language plpgsql security definer set search_path = public as $$
declare l public.limites_usage; v_jour date := (now() at time zone 'Europe/Paris')::date; v_n integer;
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
  return l.par_jour - v_n;
end;
$$;

-- Pour la session de l'utilisateur : réservé aux rôles en écriture de l'entreprise (abonnement actif)
create or replace function public.consommer_usage(p_entreprise uuid, p_action text, p_nombre integer default 1)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  return public._consommer_usage(p_entreprise, p_action, p_nombre);
end;
$$;

revoke all on function public._consommer_usage(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.consommer_usage(uuid, text, integer) from public, anon;
grant execute on function public.consommer_usage(uuid, text, integer) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._consommer_usage(uuid, text, integer) to service_role';
  end if;
end $$;

-- Liens de partage : chaque création par un utilisateur est décomptée, y compris
-- par insertion directe dans la table (pas seulement via creer_partage).
create or replace function public.partages_garde()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    if new.jeton !~ '^[A-Za-z0-9_-]{32,64}$' then raise exception 'Jeton de partage invalide'; end if;
    perform public.consommer_usage(new.entreprise_id, 'partage', 1);
    new.vues := 0;
    new.vu_le := null;
    new.cree_le := now();
    return new;
  end if;
  if (new.jeton, new.type, new.document_id, new.vues, new.vu_le, new.cree_le)
     is distinct from (old.jeton, old.type, old.document_id, old.vues, old.vu_le, old.cree_le) then
    raise exception 'Lien de partage : seule la trace d''envoi est modifiable';
  end if;
  return new;
end;
$$;

-- Page publique : au plus 10 réponses par lien et par heure. Les erreurs de saisie
-- sont RENVOYÉES (texte) au lieu d'être levées : une exception annulerait aussi
-- l'incrément du compteur, et les tentatives en échec ne seraient jamais comptées.
-- Valeurs de retour : 'accepte', 'refuse', ou le message d'erreur à afficher.
create table public.tentatives_publiques (
  partage_id uuid primary key references public.partages(id) on delete cascade,
  debut timestamptz not null,
  nombre integer not null
);
alter table public.tentatives_publiques enable row level security;
revoke all on public.tentatives_publiques from anon, authenticated;

create or replace function public.repondre_devis_public(
  p_jeton text, p_accepte boolean, p_nom text, p_commentaire text default '', p_ip text default ''
) returns text language plpgsql security definer set search_path = public as $$
declare p public.partages; d public.devis; v_n integer; v_max constant integer := 10;
begin
  select * into p from public.partages where jeton = p_jeton and type = 'devis';
  if not found then raise exception 'Lien invalide'; end if;

  insert into public.tentatives_publiques as t (partage_id, debut, nombre) values (p.id, now(), 1)
  on conflict (partage_id) do update set
    debut = case when t.debut < now() - interval '1 hour' then now() else t.debut end,
    nombre = case when t.debut < now() - interval '1 hour' then 1 else t.nombre + 1 end
  returning nombre into v_n;
  if v_n > v_max then
    -- l'exception annule l'incrément, le compteur reste au plafond jusqu'à la fin de la fenêtre
    raise exception 'Trop de tentatives sur ce lien : réessayez dans une heure';
  end if;

  select * into d from public.devis where id = p.document_id for update;
  if d.facture_id is not null or d.statut = 'accepte' then return 'Ce devis a déjà été accepté'; end if;
  if d.statut = 'refuse' then return 'Ce devis a déjà reçu une réponse'; end if;
  if d.date_devis + d.validite_jours < current_date then
    return format('Ce devis a expiré le %s : contactez l''émetteur', to_char(d.date_devis + d.validite_jours, 'DD/MM/YYYY'));
  end if;
  if length(trim(coalesce(p_nom, ''))) < 2 then return 'Indiquez vos nom et prénom'; end if;

  update public.devis set
    statut = case when p_accepte then 'accepte' else 'refuse' end,
    reponse_le = now(),
    reponse_par = left(trim(p_nom), 120),
    reponse_commentaire = left(coalesce(p_commentaire, ''), 1000),
    reponse_ip = left(coalesce(p_ip, ''), 64),
    updated_at = now()
  where id = d.id;
  return case when p_accepte then 'accepte' else 'refuse' end;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Facture de solde : un acompte annulé (entièrement ou en partie) par un
--    avoir émis n'est déduit que pour sa part non créditée, taux par taux.
--    Avant : l'acompte était déduit en totalité, le client était sous-facturé
--    (CA, TVA collectée et créance minorés). Même correction pour le plafond
--    des acomptes : la part créditée libère le montant du devis.
--    Scénario : 116_scenario_solde_acompte_avoir.sql
-- ---------------------------------------------------------------------
create or replace function public.convertir_devis(p_devis_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.devis; v_id uuid; v_deductions jsonb; v_brouillons integer;
begin
  select * into d from public.devis where id = p_devis_id for update;
  if not found then raise exception 'Devis introuvable'; end if;
  if d.facture_id is not null then return d.facture_id; end if;

  select count(*) into v_brouillons from public.factures where devis_id = d.id and est_acompte and statut = 'brouillon';
  if v_brouillons > 0 then raise exception 'Émettez ou supprimez d''abord la facture d''acompte en brouillon'; end if;

  with acomptes as (
    select f.id, f.numero, f.date_emission, jsonb_array_length(f.ventilation_tva) as nb_taux,
           (v->>'taux')::numeric as taux, (v->>'base_ht')::numeric as base
    from public.factures f cross join lateral jsonb_array_elements(f.ventilation_tva) v
    where f.devis_id = d.id and f.est_acompte and f.type = 'facture' and f.statut = 'emise'
  ), credits as (
    select a.facture_origine_id as id, (v->>'taux')::numeric as taux, sum((v->>'base_ht')::numeric) as base
    from public.factures a cross join lateral jsonb_array_elements(a.ventilation_tva) v
    where a.type = 'avoir' and a.statut = 'emise' and a.facture_origine_id in (select id from acomptes)
    group by 1, 2
  ), restes as (
    select ac.*, ac.base - coalesce(c.base, 0) as reste, c.base is not null as credite
    from acomptes ac left join credits c on c.id = ac.id and c.taux = ac.taux
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'designation', 'Déduction acompte ' || r.numero || ' du ' || to_char(r.date_emission, 'DD/MM/YYYY')
                          || case when r.credite then ' (part non annulée par avoir)' else '' end
                          || case when r.nb_taux > 1 then ' (TVA ' || r.taux || ' %)' else '' end,
           'quantite', 1, 'unite', '',
           'prix_unitaire_ht', -r.reste,
           'taux_tva', r.taux) order by r.date_emission, r.numero, r.taux), '[]'::jsonb)
    into v_deductions
  from restes r
  where r.reste > 0.005;

  insert into public.factures (entreprise_id, client_id, devis_id, objet, lignes, notes)
  values (d.entreprise_id, d.client_id, d.id, d.objet, d.lignes || v_deductions, d.notes)
  returning id into v_id;
  update public.devis set facture_id = v_id, statut = 'accepte', updated_at = now() where id = d.id;
  return v_id;
end;
$$;

create or replace function public.creer_acompte(p_devis uuid, p_pourcentage numeric)
returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.devis; v_deja numeric; v_lignes jsonb; v_id uuid;
begin
  if p_pourcentage is null or p_pourcentage <= 0 or p_pourcentage >= 100 then
    raise exception 'Pourcentage d''acompte entre 0 et 100 %% exclus';
  end if;
  select * into d from public.devis where id = p_devis for update;
  if not found then raise exception 'Devis introuvable'; end if;
  if d.facture_id is not null then raise exception 'Devis déjà facturé : plus d''acompte possible'; end if;
  if d.statut = 'refuse' then raise exception 'Devis refusé'; end if;
  if d.total_ht <= 0 then raise exception 'Devis sans montant'; end if;

  -- Acomptes du devis, nets des avoirs émis sur eux
  select coalesce(sum(f.total_ht), 0)
         - coalesce((select sum(a.total_ht) from public.factures a
                     where a.type = 'avoir' and a.statut = 'emise'
                       and a.facture_origine_id in (select id from public.factures where devis_id = d.id and est_acompte)), 0)
    into v_deja
  from public.factures f where f.devis_id = d.id and f.est_acompte;
  if v_deja + round(d.total_ht * p_pourcentage / 100, 2) > d.total_ht + 0.005 then
    raise exception 'Les acomptes dépasseraient le montant du devis (déjà % HT)', v_deja;
  end if;

  select jsonb_agg(jsonb_build_object(
           'designation', 'Acompte de ' || trim(to_char(p_pourcentage, 'FM990.##')) || ' % sur devis ' || d.numero
                          || case when d.objet <> '' then ' — ' || d.objet else '' end
                          || case when jsonb_array_length(d.ventilation_tva) > 1 then ' (TVA ' || (v->>'taux') || ' %)' else '' end,
           'quantite', 1, 'unite', '',
           'prix_unitaire_ht', round((v->>'base_ht')::numeric * p_pourcentage / 100, 2),
           'taux_tva', (v->>'taux')::numeric) order by (v->>'taux')::numeric)
    into v_lignes
  from jsonb_array_elements(d.ventilation_tva) v
  where (v->>'base_ht')::numeric > 0;

  insert into public.factures (entreprise_id, client_id, devis_id, est_acompte, objet, lignes, notes)
  values (d.entreprise_id, d.client_id, d.id, true,
          'Acompte sur devis ' || d.numero || case when d.objet <> '' then ' — ' || d.objet else '' end,
          v_lignes, d.notes)
  returning id into v_id;
  if d.statut in ('brouillon', 'envoye') then
    update public.devis set statut = 'accepte', updated_at = now() where id = d.id;
  end if;
  return v_id;
end;
$$;
