-- =====================================================================
-- Factures récurrentes et relances des impayés
-- Tâche quotidienne (cron serveur, clé secrète) : fonctions internes « _… »
-- exécutables uniquement par service_role ; les fonctions utilisateur gardent
-- leurs contrôles d'accès et délèguent aux fonctions internes.
-- =====================================================================

-- ---------- Numérotation et émission : cœur interne + façade contrôlée ----------
create or replace function public._prochain_numero(p_entreprise uuid, p_type text, p_annee integer)
returns integer language plpgsql security definer set search_path = public as $$
declare v_num integer;
begin
  insert into public.compteurs as c (entreprise_id, type, annee, dernier)
  values (p_entreprise, p_type, p_annee, 1)
  on conflict (entreprise_id, type, annee) do update set dernier = c.dernier + 1
  returning dernier into v_num;
  return v_num;
end;
$$;

create or replace function public.prochain_numero(p_entreprise uuid, p_type text, p_annee integer)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  return public._prochain_numero(p_entreprise, p_type, p_annee);
end;
$$;

create or replace function public._emettre_facture(p_facture_id uuid, p_date date)
returns public.factures language plpgsql security definer set search_path = public as $$
declare
  f public.factures;
  s public.entreprises;
  c public.clients;
  v_derniere date;
  v_num integer;
  v_annee integer := extract(year from p_date)::int;
begin
  select * into f from public.factures where id = p_facture_id for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if f.statut <> 'brouillon' then raise exception 'Facture déjà émise'; end if;
  if jsonb_array_length(f.lignes) = 0 then raise exception 'Facture sans ligne'; end if;
  if f.total_ttc <= 0 then raise exception 'Montant nul ou négatif (utilisez un avoir)'; end if;
  if p_date > current_date + 1 then raise exception 'Date d''émission dans le futur'; end if;

  select * into s from public.entreprises where id = f.entreprise_id;
  select * into c from public.clients where id = f.client_id;

  select max(date_emission) into v_derniere from public.factures
    where entreprise_id = f.entreprise_id and statut = 'emise';
  if v_derniere is not null and p_date < v_derniere then
    raise exception 'Date d''émission antérieure à la dernière facture (%)', v_derniere;
  end if;
  if f.type = 'avoir' and not exists (
    select 1 from public.factures o where o.id = f.facture_origine_id and o.statut = 'emise') then
    raise exception 'La facture d''origine doit être émise';
  end if;

  v_num := public._prochain_numero(f.entreprise_id, 'facture', v_annee);
  perform set_config('compta.emission', 'on', true);
  update public.factures set
    statut = 'emise',
    numero = s.prefixe_facture || '-' || v_annee || '-' || lpad(v_num::text, 4, '0'),
    date_emission = p_date,
    date_echeance = case when f.type = 'avoir' then p_date
                         else coalesce(f.date_echeance, p_date + s.delai_paiement_jours) end,
    client_snapshot = to_jsonb(c),
    societe_snapshot = to_jsonb(s) - 'plan' - 'essai_fin' - 'created_by' - 'stripe_customer_id'
      - 'stripe_subscription_id' - 'abonnement_statut' - 'abonnement_fin' - 'relances_auto',
    emise_le = now()
  where id = f.id
  returning * into f;
  perform set_config('compta.emission', 'off', true);
  return f;
end;
$$;

-- Façade utilisateur : même signature qu'avant, contrôle d'accès explicite
drop function if exists public.emettre_facture(uuid, date);
create function public.emettre_facture(p_facture_id uuid, p_date date default current_date)
returns public.factures language plpgsql security definer set search_path = public as $$
declare v_entreprise uuid;
begin
  select entreprise_id into v_entreprise from public.factures where id = p_facture_id;
  if v_entreprise is null or not public.a_acces(v_entreprise, false) then raise exception 'Facture introuvable'; end if;
  if not public.a_acces(v_entreprise, true) then raise exception 'Accès refusé (lecture seule ou abonnement expiré)'; end if;
  return public._emettre_facture(p_facture_id, p_date);
end;
$$;
revoke all on function public.emettre_facture(uuid, date) from public, anon;
grant execute on function public.emettre_facture(uuid, date) to authenticated;

-- ---------- Factures récurrentes ----------
create table public.modeles_recurrents (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict,
  nom text not null default '',
  objet text not null default '',
  nature text not null default 'services' check (nature in ('services', 'biens', 'mixte')),
  lignes jsonb not null default '[]'::jsonb,
  total_ht numeric(14,2) not null default 0,
  total_tva numeric(14,2) not null default 0,
  total_ttc numeric(14,2) not null default 0,
  ventilation_tva jsonb not null default '[]'::jsonb,
  notes text not null default '',
  frequence text not null default 'mensuel' check (frequence in ('mensuel', 'trimestriel', 'annuel')),
  jour smallint not null default 1 check (jour between 1 and 28),
  prochaine_date date not null,
  fin date,
  emettre_auto boolean not null default true,
  envoyer_auto boolean not null default false,
  actif boolean not null default true,
  nb_generees integer not null default 0,
  derniere_facture_id uuid references public.factures(id) on delete set null,
  derniere_erreur text,
  created_at timestamptz not null default now()
);
create index modeles_recurrents_echeance_idx on public.modeles_recurrents(prochaine_date) where actif;
create trigger modeles_totaux before insert or update of lignes on public.modeles_recurrents
  for each row execute function public.calculer_totaux();

create table public.recurrences_generees (
  modele_id uuid not null references public.modeles_recurrents(id) on delete cascade,
  date_prevue date not null,
  facture_id uuid references public.factures(id) on delete set null,
  cree_le timestamptz not null default now(),
  primary key (modele_id, date_prevue)
);

alter table public.modeles_recurrents enable row level security;
create policy modeles_lecture on public.modeles_recurrents for select to authenticated using (public.a_acces(entreprise_id));
create policy modeles_ajout on public.modeles_recurrents for insert to authenticated with check (public.a_acces(entreprise_id, true));
create policy modeles_maj on public.modeles_recurrents for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));
create policy modeles_suppression on public.modeles_recurrents for delete to authenticated using (public.a_acces(entreprise_id, true));
alter table public.recurrences_generees enable row level security;
create policy recurrences_lecture on public.recurrences_generees for select to authenticated
  using (exists (select 1 from public.modeles_recurrents m where m.id = modele_id and public.a_acces(m.entreprise_id)));

-- Date suivante : jour fixe (1-28) du mois/trimestre/année suivant
create or replace function public.date_suivante(p_date date, p_frequence text, p_jour integer)
returns date language sql immutable as $$
  select (date_trunc('month', p_date)
          + make_interval(months => case p_frequence when 'trimestriel' then 3 when 'annuel' then 12 else 1 end))::date
         + (p_jour - 1);
$$;

-- Libellé de période, substitué à « {periode} » dans l'objet et les lignes
create or replace function public.libelle_periode(p_date date, p_frequence text)
returns text language sql immutable as $$
  select case p_frequence
    when 'trimestriel' then 'T' || extract(quarter from p_date)::int || ' ' || extract(year from p_date)::int
    when 'annuel' then extract(year from p_date)::int::text
    else (array['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'])
           [extract(month from p_date)::int] || ' ' || extract(year from p_date)::int
  end;
$$;

-- Génère l'occurrence courante d'un modèle (idempotent par date prévue)
create or replace function public._generer_occurrence(p_modele uuid, p_emission date default null)
returns table (facture_id uuid, emise boolean)
language plpgsql security definer set search_path = public as $$
declare m public.modeles_recurrents; v_label text; v_id uuid; v_emise boolean := false;
begin
  select * into m from public.modeles_recurrents where id = p_modele for update;
  if not found or not m.actif then return; end if;

  insert into public.recurrences_generees (modele_id, date_prevue) values (m.id, m.prochaine_date)
  on conflict do nothing;
  if not found then
    -- déjà générée (double exécution) : on avance simplement la date
    update public.modeles_recurrents set prochaine_date = public.date_suivante(m.prochaine_date, m.frequence, m.jour) where id = m.id;
    return;
  end if;

  v_label := public.libelle_periode(m.prochaine_date, m.frequence);
  insert into public.factures (entreprise_id, client_id, nature, objet, lignes, notes, date_prestation)
  values (m.entreprise_id, m.client_id, m.nature,
          replace(m.objet, '{periode}', v_label),
          replace(m.lignes::text, '{periode}', v_label)::jsonb,
          m.notes, v_label)
  returning id into v_id;
  update public.recurrences_generees set facture_id = v_id where modele_id = m.id and date_prevue = m.prochaine_date;

  if m.emettre_auto then
    begin
      perform public._emettre_facture(v_id, coalesce(p_emission, least(greatest(current_date, m.prochaine_date), current_date)));
      v_emise := true;
      update public.modeles_recurrents set derniere_erreur = null where id = m.id;
    exception when others then
      update public.modeles_recurrents set derniere_erreur = left(sqlerrm, 300) where id = m.id;
    end;
  end if;

  update public.modeles_recurrents set
    prochaine_date = public.date_suivante(m.prochaine_date, m.frequence, m.jour),
    nb_generees = nb_generees + 1,
    derniere_facture_id = v_id,
    actif = case when m.fin is not null and public.date_suivante(m.prochaine_date, m.frequence, m.jour) > m.fin then false else true end
  where id = m.id;
  return query select v_id, v_emise;
end;
$$;

-- Tâche quotidienne : toutes les occurrences dues (rattrapage limité à 12 par modèle)
create or replace function public._generer_factures_recurrentes(p_date date default current_date)
returns table (modele_id uuid, entreprise_id uuid, facture_id uuid, emise boolean, envoyer boolean)
language plpgsql security definer set search_path = public as $$
declare m record; r record; v_tours integer;
begin
  for m in
    select mr.id, mr.entreprise_id, mr.envoyer_auto from public.modeles_recurrents mr
    where mr.actif and mr.prochaine_date <= p_date and public.abonnement_valide(mr.entreprise_id)
    order by mr.prochaine_date
  loop
    v_tours := 0;
    while v_tours < 12 and exists (
      select 1 from public.modeles_recurrents x where x.id = m.id and x.actif and x.prochaine_date <= p_date) loop
      v_tours := v_tours + 1;
      for r in select * from public._generer_occurrence(m.id) loop
        modele_id := m.id; entreprise_id := m.entreprise_id; facture_id := r.facture_id;
        emise := r.emise; envoyer := m.envoyer_auto and r.emise;
        return next;
      end loop;
    end loop;
  end loop;
end;
$$;

-- Bouton « Générer maintenant » (utilisateur)
create or replace function public.generer_modele_maintenant(p_modele uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_entreprise uuid; v_id uuid;
begin
  select entreprise_id into v_entreprise from public.modeles_recurrents where id = p_modele;
  if v_entreprise is null or not public.a_acces(v_entreprise, true) then raise exception 'Accès refusé'; end if;
  select facture_id into v_id from public._generer_occurrence(p_modele, current_date);
  if v_id is null then raise exception 'Occurrence déjà générée ou modèle inactif'; end if;
  return v_id;
end;
$$;
revoke all on function public.generer_modele_maintenant(uuid) from public, anon;
grant execute on function public.generer_modele_maintenant(uuid) to authenticated;

-- ---------- Relances ----------
alter table public.entreprises add column if not exists relances_auto boolean not null default false;

create table public.relances (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  facture_id uuid not null references public.factures(id) on delete cascade,
  niveau smallint not null check (niveau between 1 and 3),
  canal text not null default 'manuel' check (canal in ('auto', 'email', 'messagerie', 'manuel')),
  destinataire text not null default '',
  envoyee_le timestamptz not null default now(),
  unique (facture_id, niveau)
);
alter table public.relances enable row level security;
create policy relances_lecture on public.relances for select to authenticated using (public.a_acces(entreprise_id));
create policy relances_ajout on public.relances for insert to authenticated with check (public.a_acces(entreprise_id, true));
create policy relances_suppression on public.relances for delete to authenticated using (public.a_acces(entreprise_id, true));

-- Paliers : 1 = J+3 (courtois), 2 = J+15 (ferme), 3 = J+30 (dernier rappel avant recouvrement)
create or replace function public.niveau_relance_du(p_jours integer)
returns smallint language sql immutable as $$
  select case when p_jours >= 30 then 3 when p_jours >= 15 then 2 when p_jours >= 3 then 1 else 0 end::smallint;
$$;

create or replace function public.relances_a_faire(p_entreprise uuid, p_date date default current_date)
returns table (facture_id uuid, numero text, client text, email text, reste numeric, date_echeance date,
               jours_retard integer, niveau smallint, derniere_relance date)
language sql stable security invoker set search_path = public as $$
  with f as (
    select f.id, f.numero, coalesce(f.client_snapshot->>'nom', '') as client,
           coalesce(c.email, f.client_snapshot->>'email', '') as email,
           f.total_ttc - coalesce((select sum(p.montant) from public.paiements p where p.facture_id = f.id), 0) as reste,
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

create or replace function public.enregistrer_relance(p_facture uuid, p_niveau smallint, p_canal text, p_destinataire text)
returns void language plpgsql security invoker set search_path = public as $$
declare v_entreprise uuid;
begin
  select entreprise_id into v_entreprise from public.factures where id = p_facture and statut = 'emise';
  if v_entreprise is null then raise exception 'Facture introuvable'; end if;
  insert into public.relances (entreprise_id, facture_id, niveau, canal, destinataire)
  values (v_entreprise, p_facture, p_niveau, p_canal, left(coalesce(p_destinataire, ''), 200))
  on conflict (facture_id, niveau) do nothing;
  update public.factures set derniere_relance = current_date where id = p_facture;
end;
$$;
grant execute on function public.enregistrer_relance(uuid, smallint, text, text) to authenticated;

-- Tâche quotidienne : relances automatiques dues (entreprises ayant activé l'option)
create or replace function public._relances_auto_dues(p_date date default current_date)
returns table (entreprise_id uuid, facture_id uuid, niveau smallint, numero text, client text, email text,
               reste numeric, date_echeance date, jours_retard integer)
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  for e in select id from public.entreprises where relances_auto and public.abonnement_valide(id) loop
    return query
      select e.id, r.facture_id, r.niveau, r.numero, r.client, r.email, r.reste, r.date_echeance, r.jours_retard
      from public.relances_a_faire(e.id, p_date) r
      where r.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  end loop;
end;
$$;

create or replace function public._enregistrer_relance_auto(p_facture uuid, p_niveau smallint, p_destinataire text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.relances (entreprise_id, facture_id, niveau, canal, destinataire)
  select entreprise_id, id, p_niveau, 'auto', left(p_destinataire, 200) from public.factures where id = p_facture
  on conflict (facture_id, niveau) do nothing;
  update public.factures set derniere_relance = current_date where id = p_facture;
end;
$$;

-- Partage sans session utilisateur (envoi automatique)
create or replace function public._creer_partage(p_type text, p_document uuid, p_entreprise uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_jeton text;
begin
  select jeton into v_jeton from public.partages where type = p_type and document_id = p_document;
  if v_jeton is null then
    v_jeton := translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_');
    insert into public.partages (entreprise_id, type, document_id, jeton) values (p_entreprise, p_type, p_document, v_jeton);
  end if;
  return v_jeton;
end;
$$;

create or replace function public._noter_envoi_auto(p_jeton text, p_destinataire text)
returns void language sql security definer set search_path = public as $$
  update public.partages set envoye_le = now(), envoye_a = left(p_destinataire, 200) where jeton = p_jeton;
$$;

-- Fonctions internes : serveur uniquement
do $$
declare f text;
begin
  foreach f in array array[
    '_prochain_numero(uuid, text, integer)', '_emettre_facture(uuid, date)', '_generer_occurrence(uuid, date)',
    '_generer_factures_recurrentes(date)', '_relances_auto_dues(date)', '_enregistrer_relance_auto(uuid, smallint, text)',
    '_creer_partage(text, uuid, uuid)', '_noter_envoi_auto(text, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end;
$$;

-- Le champ relances_auto est un réglage utilisateur (pas un champ commercial protégé)
