-- =====================================================================
-- Compta : SaaS multi-entreprises (SASU, SAS, SARL, EURL, EI)
-- Schéma, RLS par appartenance, numérotation continue, immutabilité, écritures, FEC
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Plan comptable (référentiel commun, lecture seule)
-- ---------------------------------------------------------------------
create table public.plan_comptes (
  numero  text primary key,
  libelle text not null,
  usage_depense boolean not null default false
);

insert into public.plan_comptes (numero, libelle, usage_depense) values
  ('101300', 'Capital souscrit appelé versé', false),
  ('108000', 'Compte de l''exploitant', false),
  ('110000', 'Report à nouveau (solde créditeur)', false),
  ('119000', 'Report à nouveau (solde débiteur)', false),
  ('120000', 'Résultat de l''exercice (bénéfice)', false),
  ('129000', 'Résultat de l''exercice (perte)', false),
  ('164000', 'Emprunts auprès des établissements de crédit', false),
  ('218300', 'Matériel de bureau et informatique', false),
  ('281830', 'Amortissement matériel informatique', false),
  ('401000', 'Fournisseurs', false),
  ('411000', 'Clients', false),
  ('421000', 'Personnel - rémunérations dues', false),
  ('431000', 'Sécurité sociale', false),
  ('444000', 'État - impôt sur les bénéfices', false),
  ('445510', 'TVA à décaisser', false),
  ('445660', 'TVA déductible sur ABS', false),
  ('445710', 'TVA collectée', false),
  ('445670', 'Crédit de TVA à reporter', false),
  ('455000', 'Associé - compte courant', false),
  ('512000', 'Banque', false),
  ('530000', 'Caisse', false),
  ('580000', 'Virements internes', false),
  ('601000', 'Achats stockés - matières premières', true),
  ('604000', 'Achats d''études et prestations de services', true),
  ('606100', 'Fournitures non stockables (eau, énergie)', true),
  ('606300', 'Fournitures d''entretien et petit équipement', true),
  ('606400', 'Fournitures administratives', true),
  ('607000', 'Achats de marchandises', true),
  ('611000', 'Sous-traitance générale', true),
  ('613200', 'Locations immobilières', true),
  ('613500', 'Locations mobilières', true),
  ('615000', 'Entretien et réparations', true),
  ('616000', 'Primes d''assurance', true),
  ('618000', 'Documentation, formation, séminaires', true),
  ('622600', 'Honoraires', true),
  ('622700', 'Frais d''actes et de contentieux', true),
  ('623000', 'Publicité, publications', true),
  ('625100', 'Voyages et déplacements', true),
  ('625600', 'Missions', true),
  ('625700', 'Réceptions', true),
  ('626000', 'Frais postaux et télécommunications', true),
  ('627000', 'Services bancaires', true),
  ('628100', 'Concours divers (cotisations)', true),
  ('651000', 'Redevances logiciels / SaaS', true),
  ('635110', 'Cotisation foncière des entreprises (CFE)', true),
  ('637000', 'Autres impôts et taxes', true),
  ('641000', 'Rémunération du président', true),
  ('645000', 'Charges de sécurité sociale', true),
  ('661000', 'Charges d''intérêts', true),
  ('671000', 'Charges exceptionnelles', true),
  ('681100', 'Dotations aux amortissements', false),
  ('695000', 'Impôt sur les sociétés', false),
  ('706000', 'Prestations de services', false),
  ('707000', 'Ventes de marchandises', false),
  ('708000', 'Produits des activités annexes', false),
  ('768000', 'Autres produits financiers', false),
  ('771000', 'Produits exceptionnels', false);

alter table public.plan_comptes enable row level security;
create policy plan_comptes_lecture on public.plan_comptes
  for select to authenticated using (true);

-- ---------------------------------------------------------------------
-- Entreprises (multi-tenant) et membres
-- ---------------------------------------------------------------------
create table public.entreprises (
  id uuid primary key default gen_random_uuid(),
  raison_sociale text not null check (length(trim(raison_sociale)) > 0),
  forme_juridique text not null default 'SASU',
  capital numeric(14,2) not null default 0 check (capital >= 0),
  siren text not null check (siren ~ '^[0-9]{9}$'),
  rcs_ville text not null default '',
  code_ape text not null default '',
  adresse text not null default '',
  code_postal text not null default '',
  ville text not null default '',
  tva_intra text not null default '',
  email text not null default '',
  telephone text not null default '',
  iban text not null default '',
  bic text not null default '',
  regime_tva text not null default 'reel_simplifie'
    check (regime_tva in ('franchise', 'reel_simplifie', 'reel_normal')),
  tva_sur_debits boolean not null default false,
  regime_fiscal text not null default 'is' check (regime_fiscal in ('is', 'ir')),
  debut_exercice date not null default date_trunc('year', current_date)::date,
  fin_exercice date not null default (date_trunc('year', current_date) + interval '1 year - 1 day')::date,
  delai_paiement_jours integer not null default 30 check (delai_paiement_jours between 0 and 60),
  taux_penalites text not null default '3 fois le taux d''intérêt légal',
  prefixe_devis text not null default 'DE' check (prefixe_devis ~ '^[A-Z0-9]{1,6}$'),
  prefixe_facture text not null default 'FA' check (prefixe_facture ~ '^[A-Z0-9]{1,6}$'),
  mentions_libres text not null default '',
  plan text not null default 'essai' check (plan in ('essai', 'solo', 'pro', 'cabinet')),
  essai_fin date not null default (current_date + 30),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin_exercice > debut_exercice)
);

create table public.membres (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'membre' check (role in ('proprietaire', 'admin', 'membre', 'comptable')),
  email text not null default '',
  created_at timestamptz not null default now(),
  primary key (entreprise_id, user_id)
);
create index membres_user_idx on public.membres(user_id);

-- Contrôle d'accès central (SECURITY DEFINER : évite la récursion RLS sur membres).
-- p_ecriture = true exclut le rôle 'comptable' (lecture seule).
create or replace function public.a_acces(p_entreprise uuid, p_ecriture boolean default false)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.entreprise_id = p_entreprise
      and m.user_id = auth.uid()
      and (not p_ecriture or m.role <> 'comptable')
  );
$$;

create or replace function public.est_admin(p_entreprise uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.entreprise_id = p_entreprise and m.user_id = auth.uid()
      and m.role in ('proprietaire', 'admin')
  );
$$;
revoke all on function public.a_acces(uuid, boolean) from public, anon;
revoke all on function public.est_admin(uuid) from public, anon;
grant execute on function public.a_acces(uuid, boolean) to authenticated;
grant execute on function public.est_admin(uuid) to authenticated;

alter table public.entreprises enable row level security;
create policy entreprises_lecture on public.entreprises for select to authenticated
  using (public.a_acces(id));
create policy entreprises_maj on public.entreprises for update to authenticated
  using (public.est_admin(id)) with check (public.est_admin(id));
-- Création uniquement via creer_entreprise() ; suppression via le support.

-- Les champs commerciaux ne sont pas modifiables par le client
create or replace function public.entreprises_garde()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('compta.systeme', true), '') <> 'on' then
    new.plan := old.plan;
    new.essai_fin := old.essai_fin;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger entreprises_garde before update on public.entreprises
  for each row execute function public.entreprises_garde();

alter table public.membres enable row level security;
create policy membres_lecture on public.membres for select to authenticated
  using (public.a_acces(entreprise_id));
create policy membres_suppression on public.membres for delete to authenticated
  using (public.est_admin(entreprise_id) and role <> 'proprietaire');
create policy membres_maj on public.membres for update to authenticated
  using (public.est_admin(entreprise_id) and role <> 'proprietaire')
  with check (public.est_admin(entreprise_id) and role <> 'proprietaire');

create or replace function public.creer_entreprise(
  p_raison_sociale text, p_siren text, p_forme text default 'SASU',
  p_adresse text default '', p_code_postal text default '', p_ville text default '',
  p_code_ape text default '', p_tva_intra text default ''
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Non authentifié'; end if;
  if (select count(*) from public.membres where user_id = v_uid and role = 'proprietaire') >= 20 then
    raise exception 'Nombre maximal d''entreprises atteint';
  end if;
  insert into public.entreprises (raison_sociale, siren, forme_juridique, adresse, code_postal, ville, code_ape, tva_intra, created_by)
  values (trim(p_raison_sociale), p_siren, coalesce(nullif(trim(p_forme), ''), 'SASU'),
          p_adresse, p_code_postal, p_ville, p_code_ape, p_tva_intra, v_uid)
  returning id into v_id;
  insert into public.membres (entreprise_id, user_id, role, email)
  values (v_id, v_uid, 'proprietaire', coalesce((select email from auth.users where id = v_uid), ''));
  return v_id;
end;
$$;
revoke all on function public.creer_entreprise(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.creer_entreprise(text, text, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Invitations (membre, ou expert-comptable en lecture seule)
-- ---------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role text not null default 'membre' check (role in ('admin', 'membre', 'comptable')),
  invite_par uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (entreprise_id, email)
);
alter table public.invitations enable row level security;
create policy invitations_admin on public.invitations for all to authenticated
  using (public.est_admin(entreprise_id)) with check (public.est_admin(entreprise_id));

create or replace function public.accepter_invitations()
returns integer
language plpgsql security definer set search_path = public as $$
declare v_email text; v_n integer;
begin
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is null then return 0; end if;
  insert into public.membres (entreprise_id, user_id, role, email)
  select i.entreprise_id, auth.uid(), i.role, v_email from public.invitations i where lower(i.email) = v_email
  on conflict (entreprise_id, user_id) do nothing;
  get diagnostics v_n = row_count;
  delete from public.invitations where lower(email) = v_email;
  return v_n;
end;
$$;
revoke all on function public.accepter_invitations() from public, anon;
grant execute on function public.accepter_invitations() to authenticated;

-- ---------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  code text not null default '',
  nom text not null check (length(trim(nom)) > 0),
  est_professionnel boolean not null default true,
  siren text not null default '' check (siren = '' or siren ~ '^[0-9]{9}$'),
  tva_intra text not null default '',
  adresse text not null default '',
  code_postal text not null default '',
  ville text not null default '',
  pays text not null default 'France',
  email text not null default '',
  telephone text not null default '',
  created_at timestamptz not null default now(),
  unique (entreprise_id, code)
);
create index clients_entreprise_idx on public.clients(entreprise_id);

-- ---------------------------------------------------------------------
-- Compteurs (numérotation continue et atomique, par entreprise)
-- ---------------------------------------------------------------------
create table public.compteurs (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  type text not null check (type in ('devis', 'facture', 'client')),
  annee integer not null,
  dernier integer not null default 0,
  primary key (entreprise_id, type, annee)
);
alter table public.compteurs enable row level security;
create policy compteurs_lecture on public.compteurs for select to authenticated
  using (public.a_acces(entreprise_id));

create or replace function public.prochain_numero(p_entreprise uuid, p_type text, p_annee integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_num integer;
begin
  if not public.a_acces(p_entreprise, true) then
    raise exception 'Accès refusé';
  end if;
  insert into public.compteurs as c (entreprise_id, type, annee, dernier)
  values (p_entreprise, p_type, p_annee, 1)
  on conflict (entreprise_id, type, annee) do update set dernier = c.dernier + 1
  returning dernier into v_num;
  return v_num;
end;
$$;
revoke all on function public.prochain_numero(uuid, text, integer) from public, anon;
grant execute on function public.prochain_numero(uuid, text, integer) to authenticated;

create or replace function public.clients_code_auto()
returns trigger language plpgsql as $$
begin
  if new.code is null or new.code = '' then
    new.code := 'C' || lpad(public.prochain_numero(new.entreprise_id, 'client', 0)::text, 5, '0');
  end if;
  return new;
end;
$$;
create trigger clients_code_auto before insert on public.clients
  for each row execute function public.clients_code_auto();

-- ---------------------------------------------------------------------
-- Calcul des totaux depuis les lignes (source de vérité côté base)
-- ligne = {designation, quantite, unite, prix_unitaire_ht, taux_tva}
-- ---------------------------------------------------------------------
create or replace function public.calculer_totaux()
returns trigger language plpgsql as $$
declare
  l jsonb;
  v_ht numeric(14,2) := 0;
  v_tva numeric(14,2) := 0;
  v_vent jsonb := '[]'::jsonb;
  r record;
begin
  if jsonb_typeof(new.lignes) is distinct from 'array' then
    raise exception 'Les lignes doivent être un tableau';
  end if;
  if jsonb_array_length(new.lignes) > 200 then
    raise exception 'Maximum 200 lignes';
  end if;
  for l in select * from jsonb_array_elements(new.lignes) loop
    if coalesce(trim(l->>'designation'), '') = '' then
      raise exception 'Chaque ligne doit avoir une désignation';
    end if;
    if (l->>'quantite') is null or (l->>'prix_unitaire_ht') is null or (l->>'taux_tva') is null then
      raise exception 'Ligne incomplète : %', l->>'designation';
    end if;
    if (l->>'taux_tva')::numeric not in (0, 2.1, 5.5, 10, 20) then
      raise exception 'Taux de TVA invalide : %', l->>'taux_tva';
    end if;
  end loop;
  for r in
    select (e->>'taux_tva')::numeric as taux,
           sum(round((e->>'quantite')::numeric * (e->>'prix_unitaire_ht')::numeric, 2)) as base
    from jsonb_array_elements(new.lignes) e
    group by 1 order by 1
  loop
    v_ht := v_ht + r.base;
    v_tva := v_tva + round(r.base * r.taux / 100, 2);
    v_vent := v_vent || jsonb_build_object('taux', r.taux, 'base_ht', r.base, 'tva', round(r.base * r.taux / 100, 2));
  end loop;
  new.total_ht := v_ht;
  new.total_tva := v_tva;
  new.total_ttc := v_ht + v_tva;
  new.ventilation_tva := v_vent;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Devis
-- ---------------------------------------------------------------------
create table public.devis (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict,
  numero text not null default '',
  date_devis date not null default current_date,
  validite_jours integer not null default 30 check (validite_jours between 1 and 365),
  objet text not null default '',
  lignes jsonb not null default '[]'::jsonb,
  total_ht numeric(14,2) not null default 0,
  total_tva numeric(14,2) not null default 0,
  total_ttc numeric(14,2) not null default 0,
  ventilation_tva jsonb not null default '[]'::jsonb,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'envoye', 'accepte', 'refuse')),
  notes text not null default '',
  facture_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entreprise_id, numero)
);
create index devis_entreprise_idx on public.devis(entreprise_id, date_devis desc);

create or replace function public.devis_numero_auto()
returns trigger language plpgsql as $$
declare v_prefixe text; v_annee int := extract(year from new.date_devis)::int;
begin
  if new.numero = '' then
    select prefixe_devis into v_prefixe from public.entreprises where id = new.entreprise_id;
    new.numero := coalesce(v_prefixe, 'DE') || '-' || v_annee || '-'
      || lpad(public.prochain_numero(new.entreprise_id, 'devis', v_annee)::text, 4, '0');
  end if;
  return new;
end;
$$;
create trigger devis_numero_auto before insert on public.devis
  for each row execute function public.devis_numero_auto();
create trigger devis_totaux before insert or update of lignes on public.devis
  for each row execute function public.calculer_totaux();

-- ---------------------------------------------------------------------
-- Factures et avoirs
-- ---------------------------------------------------------------------
create table public.factures (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict,
  type text not null default 'facture' check (type in ('facture', 'avoir')),
  facture_origine_id uuid references public.factures(id) on delete restrict,
  devis_id uuid references public.devis(id) on delete set null,
  numero text,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'emise')),
  date_emission date,
  date_echeance date,
  date_prestation text not null default '',
  nature text not null default 'services' check (nature in ('services', 'biens', 'mixte')),
  objet text not null default '',
  lignes jsonb not null default '[]'::jsonb,
  total_ht numeric(14,2) not null default 0,
  total_tva numeric(14,2) not null default 0,
  total_ttc numeric(14,2) not null default 0,
  ventilation_tva jsonb not null default '[]'::jsonb,
  notes text not null default '',
  client_snapshot jsonb,
  societe_snapshot jsonb,
  emise_le timestamptz,
  derniere_relance date,
  created_at timestamptz not null default now(),
  check (type = 'facture' or facture_origine_id is not null),
  unique (entreprise_id, numero)
);
create index factures_entreprise_idx on public.factures(entreprise_id, date_emission desc);

alter table public.devis
  add constraint devis_facture_fk foreign key (facture_id) references public.factures(id) on delete set null;

create trigger factures_totaux before insert or update of lignes on public.factures
  for each row execute function public.calculer_totaux();

-- Une facture émise est figée : numérotation continue, pas de suppression,
-- correction uniquement par avoir. Seule emettre_facture() change le statut.
create or replace function public.factures_garde()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.statut <> 'brouillon' or new.numero is not null then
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
    -- seul le suivi de relance reste modifiable
    if (to_jsonb(new) - 'derniere_relance') = (to_jsonb(old) - 'derniere_relance') then
      return new;
    end if;
    raise exception 'Facture % émise : modification interdite, faites un avoir', old.numero;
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
create trigger factures_garde before insert or update or delete on public.factures
  for each row execute function public.factures_garde();

create or replace function public.emettre_facture(p_facture_id uuid, p_date date default current_date)
returns public.factures
language plpgsql security invoker set search_path = public as $$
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
  if not public.a_acces(f.entreprise_id, true) then raise exception 'Accès refusé'; end if;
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

  v_num := public.prochain_numero(f.entreprise_id, 'facture', v_annee);
  perform set_config('compta.emission', 'on', true);
  update public.factures set
    statut = 'emise',
    numero = s.prefixe_facture || '-' || v_annee || '-' || lpad(v_num::text, 4, '0'),
    date_emission = p_date,
    date_echeance = case when f.type = 'avoir' then p_date
                         else coalesce(f.date_echeance, p_date + s.delai_paiement_jours) end,
    client_snapshot = to_jsonb(c),
    societe_snapshot = to_jsonb(s) - 'plan' - 'essai_fin' - 'created_by',
    emise_le = now()
  where id = f.id
  returning * into f;
  perform set_config('compta.emission', 'off', true);
  return f;
end;
$$;
revoke all on function public.emettre_facture(uuid, date) from public, anon;
grant execute on function public.emettre_facture(uuid, date) to authenticated;

create or replace function public.convertir_devis(p_devis_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.devis; v_id uuid;
begin
  select * into d from public.devis where id = p_devis_id for update;
  if not found then raise exception 'Devis introuvable'; end if;
  if d.facture_id is not null then return d.facture_id; end if;
  insert into public.factures (entreprise_id, client_id, devis_id, objet, lignes, notes)
  values (d.entreprise_id, d.client_id, d.id, d.objet, d.lignes, d.notes)
  returning id into v_id;
  update public.devis set facture_id = v_id, statut = 'accepte', updated_at = now() where id = d.id;
  return v_id;
end;
$$;
grant execute on function public.convertir_devis(uuid) to authenticated;

create or replace function public.creer_avoir(p_facture_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare f public.factures; v_id uuid;
begin
  select * into f from public.factures where id = p_facture_id;
  if not found then raise exception 'Facture introuvable'; end if;
  if f.statut <> 'emise' or f.type <> 'facture' then
    raise exception 'Un avoir se crée depuis une facture émise';
  end if;
  insert into public.factures (entreprise_id, client_id, type, facture_origine_id, nature, objet, lignes, date_prestation)
  values (f.entreprise_id, f.client_id, 'avoir', f.id, f.nature, 'Avoir sur facture ' || f.numero, f.lignes, f.date_prestation)
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.creer_avoir(uuid) to authenticated;

create or replace function public.dupliquer_facture(p_facture_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare f public.factures; v_id uuid;
begin
  select * into f from public.factures where id = p_facture_id;
  if not found then raise exception 'Facture introuvable'; end if;
  insert into public.factures (entreprise_id, client_id, nature, objet, lignes, notes)
  values (f.entreprise_id, f.client_id, f.nature, f.objet, f.lignes, f.notes)
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.dupliquer_facture(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Encaissements
-- ---------------------------------------------------------------------
create table public.paiements (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  facture_id uuid not null references public.factures(id) on delete restrict,
  date_paiement date not null default current_date,
  montant numeric(14,2) not null check (montant > 0),
  mode text not null default 'virement'
    check (mode in ('virement', 'cb', 'cheque', 'especes', 'prelevement', 'compensation', 'autre')),
  reference text not null default '',
  created_at timestamptz not null default now()
);
create index paiements_facture_idx on public.paiements(facture_id);
create index paiements_entreprise_idx on public.paiements(entreprise_id, date_paiement);

create or replace function public.paiements_garde()
returns trigger language plpgsql as $$
declare f public.factures; v_deja numeric(14,2);
begin
  select * into f from public.factures where id = new.facture_id;
  if not found or f.statut <> 'emise' then
    raise exception 'Encaissement possible uniquement sur une facture émise';
  end if;
  if f.entreprise_id <> new.entreprise_id then raise exception 'Entreprise incohérente'; end if;
  select coalesce(sum(montant), 0) into v_deja from public.paiements
    where facture_id = new.facture_id and id <> new.id;
  if v_deja + new.montant > f.total_ttc then
    raise exception 'Montant supérieur au reste dû (%)', f.total_ttc - v_deja;
  end if;
  return new;
end;
$$;
create trigger paiements_garde before insert or update on public.paiements
  for each row execute function public.paiements_garde();

-- ---------------------------------------------------------------------
-- Dépenses
-- ---------------------------------------------------------------------
create table public.depenses (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  date_depense date not null default current_date,
  fournisseur text not null check (length(trim(fournisseur)) > 0),
  libelle text not null default '',
  compte text not null references public.plan_comptes(numero),
  montant_ht numeric(14,2) not null check (montant_ht >= 0),
  montant_tva numeric(14,2) not null default 0 check (montant_tva >= 0),
  montant_ttc numeric(14,2) generated always as (montant_ht + montant_tva) stored,
  date_paiement date,
  justificatif_path text,
  created_at timestamptz not null default now()
);
create index depenses_entreprise_idx on public.depenses(entreprise_id, date_depense desc);

-- ---------------------------------------------------------------------
-- Opérations diverses (capital, rémunération, IS, à-nouveaux…)
-- ---------------------------------------------------------------------
create table public.ecritures_od (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  date_ecriture date not null default current_date,
  journal text not null default 'OD' check (journal in ('OD', 'BQ', 'AN')),
  libelle text not null check (length(trim(libelle)) > 0),
  compte_debit text not null references public.plan_comptes(numero),
  compte_credit text not null references public.plan_comptes(numero),
  montant numeric(14,2) not null check (montant > 0),
  piece_ref text not null default '',
  created_at timestamptz not null default now(),
  check (compte_debit <> compte_credit)
);
create index od_entreprise_idx on public.ecritures_od(entreprise_id, date_ecriture);

-- ---------------------------------------------------------------------
-- RLS uniforme sur les tables métier
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['clients', 'devis', 'factures', 'paiements', 'depenses', 'ecritures_od'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.a_acces(entreprise_id))', t || '_lecture', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.a_acces(entreprise_id, true))', t || '_ajout', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true))', t || '_maj', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.a_acces(entreprise_id, true))', t || '_suppression', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Vue des écritures (partie double) : journal, balance, TVA, FEC
-- ---------------------------------------------------------------------
create or replace view public.ecritures with (security_invoker = true) as
select f.entreprise_id, 'VE'::text as journal_code, 'Ventes'::text as journal_lib,
       f.date_emission as date_ecriture, f.numero as piece_ref, f.date_emission as piece_date,
       f.id as source_id, 1 as ordre,
       '411000'::text as compte_num, (f.client_snapshot->>'code') as aux_num, (f.client_snapshot->>'nom') as aux_lib,
       (case when f.type = 'avoir' then 'Avoir ' else 'Facture ' end) || f.numero || ' ' || (f.client_snapshot->>'nom') as libelle,
       case when f.type = 'facture' then f.total_ttc else 0 end::numeric(14,2) as debit,
       case when f.type = 'avoir' then f.total_ttc else 0 end::numeric(14,2) as credit
from public.factures f where f.statut = 'emise'
union all
select f.entreprise_id, 'VE', 'Ventes', f.date_emission, f.numero, f.date_emission, f.id, 2,
       case when f.nature = 'biens' then '707000' else '706000' end, null, null,
       (case when f.type = 'avoir' then 'Avoir ' else 'Facture ' end) || f.numero || ' HT ' || (v->>'taux') || '%',
       case when f.type = 'avoir' then (v->>'base_ht')::numeric else 0 end,
       case when f.type = 'facture' then (v->>'base_ht')::numeric else 0 end
from public.factures f cross join lateral jsonb_array_elements(f.ventilation_tva) v
where f.statut = 'emise' and (v->>'base_ht')::numeric <> 0
union all
select f.entreprise_id, 'VE', 'Ventes', f.date_emission, f.numero, f.date_emission, f.id, 3,
       '445710', null, null, 'TVA collectée ' || (v->>'taux') || '% ' || f.numero,
       case when f.type = 'avoir' then (v->>'tva')::numeric else 0 end,
       case when f.type = 'facture' then (v->>'tva')::numeric else 0 end
from public.factures f cross join lateral jsonb_array_elements(f.ventilation_tva) v
where f.statut = 'emise' and (v->>'tva')::numeric <> 0
union all
select p.entreprise_id, 'BQ', 'Banque', p.date_paiement, f.numero, p.date_paiement, p.id, 1,
       '512000', null, null, 'Règlement ' || f.numero,
       case when f.type = 'facture' then p.montant else 0 end,
       case when f.type = 'avoir' then p.montant else 0 end
from public.paiements p join public.factures f on f.id = p.facture_id
union all
select p.entreprise_id, 'BQ', 'Banque', p.date_paiement, f.numero, p.date_paiement, p.id, 2,
       '411000', (f.client_snapshot->>'code'), (f.client_snapshot->>'nom'), 'Règlement ' || f.numero,
       case when f.type = 'avoir' then p.montant else 0 end,
       case when f.type = 'facture' then p.montant else 0 end
from public.paiements p join public.factures f on f.id = p.facture_id
union all
select d.entreprise_id, 'AC', 'Achats', d.date_depense, 'D-' || left(d.id::text, 8), d.date_depense, d.id, 1,
       d.compte, null, null, d.fournisseur || ' ' || d.libelle, d.montant_ht, 0
from public.depenses d where d.montant_ht > 0
union all
select d.entreprise_id, 'AC', 'Achats', d.date_depense, 'D-' || left(d.id::text, 8), d.date_depense, d.id, 2,
       '445660', null, null, 'TVA déductible ' || d.fournisseur, d.montant_tva, 0
from public.depenses d where d.montant_tva > 0
union all
select d.entreprise_id, 'AC', 'Achats', d.date_depense, 'D-' || left(d.id::text, 8), d.date_depense, d.id, 3,
       '401000', 'F' || upper(left(md5(lower(trim(d.fournisseur))), 7)), d.fournisseur,
       d.fournisseur || ' ' || d.libelle, 0, d.montant_ttc
from public.depenses d where d.montant_ttc > 0
union all
select d.entreprise_id, 'BQ', 'Banque', d.date_paiement, 'D-' || left(d.id::text, 8), d.date_paiement, d.id, 4,
       '401000', 'F' || upper(left(md5(lower(trim(d.fournisseur))), 7)), d.fournisseur,
       'Paiement ' || d.fournisseur, d.montant_ttc, 0
from public.depenses d where d.date_paiement is not null and d.montant_ttc > 0
union all
select d.entreprise_id, 'BQ', 'Banque', d.date_paiement, 'D-' || left(d.id::text, 8), d.date_paiement, d.id, 5,
       '512000', null, null, 'Paiement ' || d.fournisseur, 0, d.montant_ttc
from public.depenses d where d.date_paiement is not null and d.montant_ttc > 0
union all
select o.entreprise_id, o.journal,
       case o.journal when 'BQ' then 'Banque' when 'AN' then 'À-nouveaux' else 'Opérations diverses' end,
       o.date_ecriture, coalesce(nullif(o.piece_ref, ''), 'OD-' || left(o.id::text, 8)), o.date_ecriture, o.id, 1,
       o.compte_debit, null, null, o.libelle, o.montant, 0
from public.ecritures_od o
union all
select o.entreprise_id, o.journal,
       case o.journal when 'BQ' then 'Banque' when 'AN' then 'À-nouveaux' else 'Opérations diverses' end,
       o.date_ecriture, coalesce(nullif(o.piece_ref, ''), 'OD-' || left(o.id::text, 8)), o.date_ecriture, o.id, 2,
       o.compte_credit, null, null, o.libelle, 0, o.montant
from public.ecritures_od o;

grant select on public.ecritures to authenticated;

create or replace function public.soldes(p_entreprise uuid, p_debut date, p_fin date)
returns table (compte_num text, debit numeric, credit numeric)
language sql stable security invoker set search_path = public as $$
  select e.compte_num, sum(e.debit), sum(e.credit)
  from public.ecritures e
  where e.entreprise_id = p_entreprise and e.date_ecriture between p_debut and p_fin
  group by e.compte_num
  order by e.compte_num;
$$;
grant execute on function public.soldes(uuid, date, date) to authenticated;

-- TVA d'une période (CA3 mensuelle/trimestrielle, CA12 annuelle).
-- Collectée : à l'encaissement (prestations) sauf option sur les débits.
-- Déductible : à la date de paiement de la dépense (règle prudente).
create or replace function public.synthese_tva(p_entreprise uuid, p_debut date, p_fin date)
returns table (sens text, taux numeric, base_ht numeric, tva numeric)
language sql stable security invoker set search_path = public as $$
  with s as (select coalesce((select tva_sur_debits from public.entreprises where id = p_entreprise), false) as debits),
  collecte as (
    select (v->>'taux')::numeric as taux,
           (case when f.type = 'avoir' then -1 else 1 end) * (v->>'base_ht')::numeric as base_ht,
           (case when f.type = 'avoir' then -1 else 1 end) * (v->>'tva')::numeric as tva
    from public.factures f cross join lateral jsonb_array_elements(f.ventilation_tva) v, s
    where s.debits and f.entreprise_id = p_entreprise and f.statut = 'emise'
      and f.date_emission between p_debut and p_fin
    union all
    select (v->>'taux')::numeric,
           (case when f.type = 'avoir' then -1 else 1 end) * round((v->>'base_ht')::numeric * p.montant / nullif(f.total_ttc, 0), 2),
           (case when f.type = 'avoir' then -1 else 1 end) * round((v->>'tva')::numeric * p.montant / nullif(f.total_ttc, 0), 2)
    from public.paiements p
    join public.factures f on f.id = p.facture_id
    cross join lateral jsonb_array_elements(f.ventilation_tva) v, s
    where not s.debits and p.entreprise_id = p_entreprise and p.date_paiement between p_debut and p_fin
  )
  select 'collectee', taux, sum(base_ht), sum(tva) from collecte group by taux
  union all
  select 'deductible', null, sum(d.montant_ht), sum(d.montant_tva)
  from public.depenses d
  where d.entreprise_id = p_entreprise and d.date_paiement between p_debut and p_fin and d.montant_tva > 0
  having count(*) > 0;
$$;
grant execute on function public.synthese_tva(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------
-- Justificatifs : bucket privé, dossier = id de l'entreprise
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('justificatifs', 'justificatifs', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy justificatifs_lecture on storage.objects for select to authenticated
  using (bucket_id = 'justificatifs' and public.a_acces(((storage.foldername(name))[1])::uuid));
create policy justificatifs_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'justificatifs' and public.a_acces(((storage.foldername(name))[1])::uuid, true));
create policy justificatifs_suppression on storage.objects for delete to authenticated
  using (bucket_id = 'justificatifs' and public.a_acces(((storage.foldername(name))[1])::uuid, true));
