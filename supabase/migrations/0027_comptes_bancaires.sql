-- =====================================================================
-- Plusieurs comptes bancaires par entreprise
--
-- Jusqu'ici, tout l'argent passait par un compte unique (512000). Chaque
-- entreprise a désormais ses comptes bancaires (libellé, banque, IBAN, BIC),
-- chacun rattaché à un compte comptable 512xxx distinct :
--   - le compte existant 512000 devient le « compte principal », compte par
--     défaut de chaque entreprise (données existantes inchangées : toutes les
--     écritures, opérations importées et encaissements restent sur 512000) ;
--   - les comptes créés ensuite reçoivent automatiquement 512101, 512102…
--
-- Plan comptable : public.plan_comptes est COMMUN à toutes les entreprises.
-- Il n'y reçoit donc jamais un libellé saisi par un utilisateur : un compte
-- 5121xx y est créé à la demande avec un libellé générique dérivé de son
-- numéro (« Banque (512101) », même convention que la reprise de balance,
-- 0022). Le libellé choisi par l'entreprise (« Qonto », « Livret A »…) vit
-- dans comptes_bancaires, visible de ses seuls membres (RLS), et sert de
-- libellé de compte dans l'interface et dans le FEC (CompteLib).
--
-- Chaque mouvement d'argent porte son compte : encaissements, paiements de
-- dépenses, opérations importées ; les OD le portent par leur numéro 512xxx
-- (contrôlé : il doit appartenir à l'entreprise). Virements internes entre
-- comptes : deux écritures de banque via 580000 « Virements internes ».
-- Factures : IBAN du compte choisi (à défaut, du compte par défaut) figé dans
-- l'instantané société à l'émission (impression, QR code EPC, Factur-X BT-84).
--
-- Scénarios de contrôle : supabase/tests/210_… à 215_…
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Comptes bancaires
-- ---------------------------------------------------------------------
create table public.comptes_bancaires (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  libelle text not null check (length(trim(libelle)) between 1 and 80),
  banque text not null default '' check (length(banque) <= 80),
  iban text not null default '',
  bic text not null default '',
  compte_num text not null references public.plan_comptes(numero) check (compte_num ~ '^512[0-9]{3}$'),
  par_defaut boolean not null default false,
  archive boolean not null default false,
  created_at timestamptz not null default now(),
  unique (entreprise_id, compte_num),
  check (not (par_defaut and archive))
);
create unique index comptes_bancaires_defaut_idx on public.comptes_bancaires(entreprise_id) where par_defaut;

alter table public.comptes_bancaires enable row level security;
create policy comptes_bancaires_lecture on public.comptes_bancaires for select to authenticated
  using (public.a_acces(entreprise_id));
-- Aucune écriture directe : création, modification, archivage via les fonctions ci-dessous (administrateurs).
revoke all on public.comptes_bancaires from anon;
revoke insert, update, delete, truncate on public.comptes_bancaires from authenticated;

-- ---------- Fonctions internes ----------
-- IBAN : structure et clé ISO 13616 (modulo 97), comme ibanValide() côté application
create or replace function public._iban_valide(p_iban text)
returns boolean language plpgsql immutable set search_path = public as $$
declare v text; r text; c text; reste integer := 0; i integer;
begin
  v := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
  if v !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  r := substr(v, 5) || substr(v, 1, 4);
  for i in 1 .. length(r) loop
    c := substr(r, i, 1);
    if c ~ '[0-9]' then
      reste := (reste * 10 + c::integer) % 97;
    else
      reste := (reste * 100 + (ascii(c) - 55)) % 97;
    end if;
  end loop;
  return reste = 1;
end;
$$;

create or replace function public._bic_valide(p_bic text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_bic, '') = '' or p_bic ~ '^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$';
$$;

-- Compte par défaut de l'entreprise (null si aucun)
create or replace function public._compte_bancaire_defaut(p_entreprise uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select c.id from public.comptes_bancaires c where c.entreprise_id = p_entreprise and c.par_defaut limit 1;
$$;

-- Compte 512xxx du plan commun, libellé générique dérivé du numéro (jamais saisi par un utilisateur)
create or replace function public._plan_compte_banque(p_numero text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_numero !~ '^512[0-9]{3}$' then raise exception 'Compte bancaire % invalide', p_numero; end if;
  insert into public.plan_comptes (numero, libelle, usage_depense)
  values (p_numero, 'Banque (' || p_numero || ')', false)
  on conflict (numero) do nothing;
end;
$$;

create or replace function public._exiger_admin_banque(p_entreprise uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_entreprise is null or not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Comptes bancaires : réservé aux administrateurs de l''entreprise (abonnement actif)';
  end if;
end;
$$;

-- Normalisation et contrôle des coordonnées bancaires saisies
create or replace function public._coordonnees_bancaires(p_entreprise uuid, p_compte uuid, p_libelle text, p_banque text, p_iban text, p_bic text)
returns table (libelle text, banque text, iban text, bic text)
language plpgsql stable security definer set search_path = public as $$
declare v_lib text := trim(coalesce(p_libelle, ''));
        v_banque text := trim(coalesce(p_banque, ''));
        v_iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
        v_bic text := upper(regexp_replace(coalesce(p_bic, ''), '\s', '', 'g'));
        v_autre text;
begin
  if length(v_lib) = 0 then raise exception 'Libellé du compte requis (ex. « Compte courant Qonto »)'; end if;
  if length(v_lib) > 80 then raise exception 'Libellé du compte : 80 caractères maximum'; end if;
  if length(v_banque) > 80 then raise exception 'Nom de la banque : 80 caractères maximum'; end if;
  if v_iban <> '' and not public._iban_valide(v_iban) then
    raise exception 'IBAN invalide : vérifiez sa saisie (clé de contrôle incorrecte)';
  end if;
  if not public._bic_valide(v_bic) then raise exception 'BIC invalide : 8 ou 11 caractères (ex. AGRIFRPP)'; end if;
  if v_iban <> '' then
    select c.libelle into v_autre from public.comptes_bancaires c
      where c.entreprise_id = p_entreprise and c.iban = v_iban and c.id is distinct from p_compte limit 1;
    if v_autre is not null then raise exception 'IBAN déjà utilisé par le compte « % »', v_autre; end if;
  end if;
  return query select v_lib, v_banque, v_iban, v_bic;
end;
$$;

-- ---------- Création, modification, compte par défaut, archivage, suppression ----------
create or replace function public.creer_compte_bancaire(
  p_entreprise uuid, p_libelle text, p_banque text default '', p_iban text default '', p_bic text default '',
  p_par_defaut boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare k record; v_num text; v_id uuid;
begin
  perform public._exiger_admin_banque(p_entreprise);
  -- Attribution du numéro sérialisée par entreprise (deux créations simultanées)
  perform pg_advisory_xact_lock(hashtextextended('comptes_bancaires:' || p_entreprise::text, 0));
  select * into k from public._coordonnees_bancaires(p_entreprise, null, p_libelle, p_banque, p_iban, p_bic);
  select '512' || n::text into v_num from generate_series(101, 199) n
    where not exists (select 1 from public.comptes_bancaires c where c.entreprise_id = p_entreprise and c.compte_num = '512' || n::text)
    order by n limit 1;
  if v_num is null then raise exception 'Nombre maximal de comptes bancaires atteint (99)'; end if;
  perform public._plan_compte_banque(v_num);
  if coalesce(p_par_defaut, false) then
    update public.comptes_bancaires set par_defaut = false where entreprise_id = p_entreprise and par_defaut;
  end if;
  insert into public.comptes_bancaires (entreprise_id, libelle, banque, iban, bic, compte_num, par_defaut)
  values (p_entreprise, k.libelle, k.banque, k.iban, k.bic, v_num, coalesce(p_par_defaut, false))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.modifier_compte_bancaire(p_compte uuid, p_libelle text, p_banque text, p_iban text, p_bic text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.comptes_bancaires; k record;
begin
  select * into c from public.comptes_bancaires where id = p_compte for update;
  if not found or not public.a_acces(c.entreprise_id) then raise exception 'Compte bancaire introuvable'; end if;
  perform public._exiger_admin_banque(c.entreprise_id);
  select * into k from public._coordonnees_bancaires(c.entreprise_id, c.id, p_libelle, p_banque, p_iban, p_bic);
  update public.comptes_bancaires set libelle = k.libelle, banque = k.banque, iban = k.iban, bic = k.bic where id = c.id;
end;
$$;

create or replace function public.definir_compte_bancaire_defaut(p_compte uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.comptes_bancaires;
begin
  select * into c from public.comptes_bancaires where id = p_compte for update;
  if not found or not public.a_acces(c.entreprise_id) then raise exception 'Compte bancaire introuvable'; end if;
  perform public._exiger_admin_banque(c.entreprise_id);
  if c.archive then raise exception 'Compte archivé : réactivez-le avant d''en faire le compte par défaut'; end if;
  if c.par_defaut then return; end if;
  update public.comptes_bancaires set par_defaut = false where entreprise_id = c.entreprise_id and par_defaut;
  update public.comptes_bancaires set par_defaut = true where id = c.id;
end;
$$;

-- Solde comptable d'un compte bancaire (toutes dates)
create or replace function public._solde_compte_bancaire(p_compte uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.debit - e.credit), 0)::numeric(14,2)
  from public.comptes_bancaires c join public.ecritures e on e.entreprise_id = c.entreprise_id and e.compte_num = c.compte_num
  where c.id = p_compte;
$$;

-- Archivage : le compte et ses écritures restent (jamais supprimées) ; il ne reçoit plus de nouveau mouvement.
create or replace function public.archiver_compte_bancaire(p_compte uuid, p_archiver boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare c public.comptes_bancaires; v_solde numeric(14,2);
begin
  select * into c from public.comptes_bancaires where id = p_compte for update;
  if not found or not public.a_acces(c.entreprise_id) then raise exception 'Compte bancaire introuvable'; end if;
  perform public._exiger_admin_banque(c.entreprise_id);
  if not coalesce(p_archiver, true) then
    update public.comptes_bancaires set archive = false where id = c.id;
    return;
  end if;
  if c.par_defaut then
    raise exception 'Compte par défaut : choisissez d''abord un autre compte par défaut';
  end if;
  v_solde := public._solde_compte_bancaire(c.id);
  if v_solde <> 0 then
    raise exception 'Solde non nul (% €) : virez-le vers un autre compte avant d''archiver « % »', v_solde, c.libelle;
  end if;
  -- Les brouillons de facture qui affichaient cet IBAN reviennent au compte par défaut
  delete from public.factures_compte_bancaire fc
    using public.factures f
    where fc.compte_bancaire_id = c.id and f.id = fc.facture_id and f.statut = 'brouillon';
  update public.comptes_bancaires set archive = true where id = c.id;
end;
$$;

-- Suppression : seulement un compte jamais utilisé (aucune écriture, opération, encaissement ni facture)
create or replace function public.supprimer_compte_bancaire(p_compte uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.comptes_bancaires;
begin
  select * into c from public.comptes_bancaires where id = p_compte for update;
  if not found or not public.a_acces(c.entreprise_id) then raise exception 'Compte bancaire introuvable'; end if;
  perform public._exiger_admin_banque(c.entreprise_id);
  if c.par_defaut then raise exception 'Le compte par défaut ne se supprime pas'; end if;
  if exists (select 1 from public.paiements where compte_bancaire_id = c.id)
     or exists (select 1 from public.depenses where compte_bancaire_id = c.id)
     or exists (select 1 from public.operations_bancaires where compte_bancaire_id = c.id)
     or exists (select 1 from public.virements_internes where c.id in (compte_source_id, compte_destination_id))
     or exists (select 1 from public.factures_compte_bancaire fc join public.factures f on f.id = fc.facture_id
                where fc.compte_bancaire_id = c.id and f.statut = 'emise')
     or exists (select 1 from public.ecritures_od o where o.entreprise_id = c.entreprise_id
                and c.compte_num in (o.compte_debit, o.compte_credit)) then
    raise exception 'Ce compte a des écritures ou des opérations : archivez-le (rien n''est jamais supprimé de la comptabilité)';
  end if;
  delete from public.factures_compte_bancaire where compte_bancaire_id = c.id;
  delete from public.comptes_bancaires where id = c.id;
end;
$$;

-- ---------- IBAN de l'entreprise ↔ compte par défaut ----------
-- entreprises.iban / bic (Paramètres, relances, assistant de démarrage) restent le reflet
-- du compte par défaut : chaque côté met l'autre à jour (sans boucle : valeurs comparées).
create or replace function public._comptes_bancaires_vers_entreprise()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.par_defaut then
    update public.entreprises set iban = new.iban, bic = new.bic
      where id = new.entreprise_id and (iban, bic) is distinct from (new.iban, new.bic);
  end if;
  return null;
end;
$$;
create trigger comptes_bancaires_vers_entreprise after insert or update on public.comptes_bancaires
  for each row execute function public._comptes_bancaires_vers_entreprise();

create or replace function public._entreprises_vers_compte_bancaire()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.comptes_bancaires set iban = new.iban, bic = new.bic
    where entreprise_id = new.id and par_defaut and (iban, bic) is distinct from (new.iban, new.bic);
  return null;
end;
$$;
create trigger entreprises_vers_compte_bancaire after update of iban, bic on public.entreprises
  for each row execute function public._entreprises_vers_compte_bancaire();

-- Toute nouvelle entreprise naît avec son compte principal 512000 (compte par défaut)
create or replace function public._entreprises_compte_initial()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.comptes_bancaires (entreprise_id, libelle, iban, bic, compte_num, par_defaut)
  values (new.id, 'Compte principal', new.iban, new.bic, '512000', true)
  on conflict (entreprise_id, compte_num) do nothing;
  return null;
end;
$$;
create trigger entreprises_compte_initial after insert on public.entreprises
  for each row execute function public._entreprises_compte_initial();

-- ---------------------------------------------------------------------
-- 2. Reprise des données existantes (rétrocompatible)
-- ---------------------------------------------------------------------
-- Compte principal 512000 pour chaque entreprise existante (IBAN des Paramètres)
insert into public.comptes_bancaires (entreprise_id, libelle, iban, bic, compte_num, par_defaut)
select e.id, 'Compte principal', e.iban, e.bic, '512000', true from public.entreprises e
on conflict (entreprise_id, compte_num) do nothing;

-- Comptes 512xxx déjà mouvementés par des OD (ex. reprise de balance avec 512100) : rattachés à l'entreprise
insert into public.comptes_bancaires (entreprise_id, libelle, compte_num)
select distinct o.entreprise_id, left(pc.libelle, 80), pc.numero
from public.ecritures_od o
cross join lateral unnest(array[o.compte_debit, o.compte_credit]) n(numero)
join public.plan_comptes pc on pc.numero = n.numero
where n.numero ~ '^512[0-9]{3}$' and n.numero <> '512000'
on conflict (entreprise_id, compte_num) do nothing;

-- Colonnes « compte bancaire » des mouvements d'argent
alter table public.paiements add column if not exists compte_bancaire_id uuid references public.comptes_bancaires(id);
alter table public.depenses add column if not exists compte_bancaire_id uuid references public.comptes_bancaires(id);
alter table public.operations_bancaires add column if not exists compte_bancaire_id uuid references public.comptes_bancaires(id);

-- Rattachement de l'existant au compte 512000, sans déclencher les contrôles métier
-- (une période clôturée refuserait toute mise à jour, alors que rien n'y change comptablement).
alter table public.paiements disable trigger user;
alter table public.depenses disable trigger user;
alter table public.operations_bancaires disable trigger user;
update public.paiements p set compte_bancaire_id = c.id
  from public.comptes_bancaires c
  where c.entreprise_id = p.entreprise_id and c.compte_num = '512000' and p.compte_bancaire_id is null;
update public.depenses d set compte_bancaire_id = c.id
  from public.comptes_bancaires c
  where c.entreprise_id = d.entreprise_id and c.compte_num = '512000' and d.date_paiement is not null and d.compte_bancaire_id is null;
update public.operations_bancaires o set compte_bancaire_id = c.id
  from public.comptes_bancaires c
  where c.entreprise_id = o.entreprise_id and c.compte_num = '512000' and o.compte_bancaire_id is null;
alter table public.paiements enable trigger user;
alter table public.depenses enable trigger user;
alter table public.operations_bancaires enable trigger user;

alter table public.paiements alter column compte_bancaire_id set not null;
alter table public.operations_bancaires alter column compte_bancaire_id set not null;
alter table public.depenses add constraint depenses_compte_bancaire_paiement
  check ((date_paiement is null) = (compte_bancaire_id is null));

create index paiements_compte_bancaire_idx on public.paiements(compte_bancaire_id);
create index depenses_compte_bancaire_idx on public.depenses(compte_bancaire_id) where compte_bancaire_id is not null;
create index operations_compte_bancaire_idx on public.operations_bancaires(compte_bancaire_id, statut, date_operation desc);

-- Anti-doublon à l'import : par compte (deux comptes peuvent porter la même opération, ex. des frais identiques)
do $$
declare v_nom text;
begin
  for v_nom in
    select conname from pg_constraint
    where conrelid = 'public.operations_bancaires'::regclass and contype = 'u'
      and pg_get_constraintdef(oid) = 'UNIQUE (entreprise_id, empreinte)'
  loop
    execute format('alter table public.operations_bancaires drop constraint %I', v_nom);
  end loop;
end;
$$;
alter table public.operations_bancaires add constraint operations_bancaires_compte_empreinte_key
  unique (entreprise_id, compte_bancaire_id, empreinte);

-- ---------------------------------------------------------------------
-- 3. Compte choisi pour l'IBAN d'une facture
--    Table à part (et non colonne de factures) : la page publique
--    (document_public) expose la facture sans identifiant interne.
-- ---------------------------------------------------------------------
create table public.factures_compte_bancaire (
  facture_id uuid primary key references public.factures(id) on delete cascade,
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  compte_bancaire_id uuid not null references public.comptes_bancaires(id),
  created_at timestamptz not null default now()
);
create index factures_compte_bancaire_compte_idx on public.factures_compte_bancaire(compte_bancaire_id);
alter table public.factures_compte_bancaire enable row level security;
create policy factures_compte_bancaire_lecture on public.factures_compte_bancaire for select to authenticated
  using (public.a_acces(entreprise_id));
create policy factures_compte_bancaire_ajout on public.factures_compte_bancaire for insert to authenticated
  with check (public.a_acces(entreprise_id, true));
create policy factures_compte_bancaire_maj on public.factures_compte_bancaire for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));
create policy factures_compte_bancaire_suppression on public.factures_compte_bancaire for delete to authenticated
  using (public.a_acces(entreprise_id, true));
revoke all on public.factures_compte_bancaire from anon;
revoke truncate on public.factures_compte_bancaire from authenticated;

-- Choix modifiable tant que la facture est un brouillon ; figé à l'émission.
-- SECURITY INVOKER : current_user distingue l'utilisateur (authenticated, lectures soumises à la RLS)
-- des fonctions du système (émission, archivage), exécutées par le propriétaire.
create or replace function public._factures_compte_bancaire_garde()
returns trigger language plpgsql security invoker set search_path = public as $$
declare v_facture public.factures; v_cb public.comptes_bancaires; v_utilisateur boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'DELETE' then
    select * into v_facture from public.factures where id = old.facture_id;
    if v_utilisateur and found and v_facture.statut <> 'brouillon' then raise exception 'Facture émise : compte bancaire figé'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.facture_id, new.entreprise_id) is distinct from (old.facture_id, old.entreprise_id) then
    raise exception 'Changement de facture ou d''entreprise interdit';
  end if;
  select * into v_facture from public.factures where id = new.facture_id;
  if not found or v_facture.entreprise_id <> new.entreprise_id then
    raise exception 'Facture introuvable dans cette entreprise';
  end if;
  if v_utilisateur and v_facture.statut <> 'brouillon' then raise exception 'Facture émise : compte bancaire figé'; end if;
  select * into v_cb from public.comptes_bancaires where id = new.compte_bancaire_id;
  if not found or v_cb.entreprise_id <> new.entreprise_id then
    raise exception 'Compte bancaire introuvable dans cette entreprise';
  end if;
  if v_cb.archive and v_utilisateur then
    raise exception 'Compte bancaire « % » archivé : choisissez un autre compte', v_cb.libelle;
  end if;
  return new;
end;
$$;
create trigger factures_compte_bancaire_garde before insert or update or delete on public.factures_compte_bancaire
  for each row execute function public._factures_compte_bancaire_garde();

-- À l'émission : IBAN / BIC du compte choisi (sinon du compte par défaut) dans l'instantané société,
-- source de l'impression, de la page en ligne, du QR code EPC et du Factur-X (BG-16 / BT-84) ; le compte retenu est mémorisé.
create or replace function public._factures_iban_emission()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_cb public.comptes_bancaires;
begin
  if not (old.statut = 'brouillon' and new.statut = 'emise') then return new; end if;
  select fc.compte_bancaire_id into v_id from public.factures_compte_bancaire fc where fc.facture_id = new.id;
  if v_id is null then v_id := public._compte_bancaire_defaut(new.entreprise_id); end if;
  if v_id is null then return new; end if;
  select * into v_cb from public.comptes_bancaires where id = v_id and entreprise_id = new.entreprise_id;
  if not found then return new; end if;
  if v_cb.archive then
    raise exception 'Compte bancaire « % » archivé : choisissez un autre compte pour cette facture', v_cb.libelle;
  end if;
  if jsonb_typeof(new.societe_snapshot) = 'object' then
    new.societe_snapshot := new.societe_snapshot || jsonb_build_object('iban', v_cb.iban, 'bic', v_cb.bic);
  end if;
  insert into public.factures_compte_bancaire (facture_id, entreprise_id, compte_bancaire_id)
  values (new.id, new.entreprise_id, v_cb.id)
  on conflict (facture_id) do update set compte_bancaire_id = excluded.compte_bancaire_id;
  return new;
end;
$$;
create trigger factures_iban_emission before update on public.factures
  for each row execute function public._factures_iban_emission();

-- ---------------------------------------------------------------------
-- 4. Mouvements d'argent : compte renseigné (par défaut : compte par défaut),
--    de la même entreprise, actif ; jamais changé en douce sur une période close
--    ou une opération déjà rapprochée.
-- ---------------------------------------------------------------------
create or replace function public._compte_bancaire_ligne()
returns trigger language plpgsql security definer set search_path = public as $$
declare maj boolean := tg_op = 'UPDATE'; v_cb public.comptes_bancaires; v_change boolean;
begin
  if tg_table_name = 'depenses' then
    -- Dépense non payée : pas de compte ; payée : compte du paiement
    if new.date_paiement is null then
      new.compte_bancaire_id := null;
    elsif new.compte_bancaire_id is null then
      new.compte_bancaire_id := case when maj and old.date_paiement is not null then old.compte_bancaire_id end;
    end if;
    if new.date_paiement is not null and new.compte_bancaire_id is null then
      new.compte_bancaire_id := public._compte_bancaire_defaut(new.entreprise_id);
    end if;
  elsif new.compte_bancaire_id is null then
    new.compte_bancaire_id := case when maj then old.compte_bancaire_id end;
    if new.compte_bancaire_id is null then
      new.compte_bancaire_id := public._compte_bancaire_defaut(new.entreprise_id);
    end if;
  end if;

  v_change := not maj or new.compte_bancaire_id is distinct from old.compte_bancaire_id;
  if v_change and new.compte_bancaire_id is not null then
    select * into v_cb from public.comptes_bancaires where id = new.compte_bancaire_id;
    if not found or v_cb.entreprise_id <> new.entreprise_id then
      raise exception 'Compte bancaire introuvable dans cette entreprise';
    end if;
    if v_cb.archive then
      raise exception 'Compte bancaire « % » archivé : choisissez un autre compte', v_cb.libelle;
    end if;
  end if;
  if tg_table_name <> 'depenses' and new.compte_bancaire_id is null then
    raise exception 'Aucun compte bancaire par défaut pour cette entreprise';
  end if;

  if maj and new.compte_bancaire_id is distinct from old.compte_bancaire_id then
    if tg_table_name = 'depenses' then
      if public.date_verrouillee(new.entreprise_id, old.date_paiement) or public.date_verrouillee(new.entreprise_id, new.date_paiement) then
        raise exception 'Période clôturée : modification impossible (rouvrez l''exercice ou enregistrez l''opération sur l''exercice en cours)';
      end if;
    elsif tg_table_name = 'operations_bancaires' then
      if old.statut = 'rapprochee' then
        raise exception 'Opération rapprochée : annulez d''abord le rapprochement pour changer de compte';
      end if;
    elsif tg_table_name = 'paiements' then
      if exists (select 1 from public.operations_bancaires o where o.paiement_id = new.id) then
        raise exception 'Encaissement rapproché d''une opération bancaire : son compte est celui du relevé';
      end if;
    end if;
  end if;
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['paiements', 'depenses', 'operations_bancaires'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public._compte_bancaire_ligne()',
                   t || '_compte_bancaire', t);
  end loop;
end;
$$;

-- OD : un compte 512xxx doit être un compte bancaire de l'entreprise (actif, sauf à-nouveaux).
-- Reprise de balance (journal AN, administrateur) : un 512xxx inconnu devient un compte bancaire de l'entreprise.
create or replace function public._od_comptes_bancaires()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_num text; v_cb public.comptes_bancaires; v_lib text;
begin
  foreach v_num in array array[new.compte_debit, new.compte_credit] loop
    continue when v_num !~ '^512';
    continue when tg_op = 'UPDATE' and v_num in (old.compte_debit, old.compte_credit) and new.journal = old.journal
                  and new.entreprise_id = old.entreprise_id;
    select * into v_cb from public.comptes_bancaires where entreprise_id = new.entreprise_id and compte_num = v_num;
    if not found then
      if new.journal = 'AN' and v_num ~ '^512[0-9]{3}$' and (auth.uid() is null or public.est_admin(new.entreprise_id)) then
        select left(pc.libelle, 80) into v_lib from public.plan_comptes pc where pc.numero = v_num;
        insert into public.comptes_bancaires (entreprise_id, libelle, compte_num)
        values (new.entreprise_id, coalesce(v_lib, 'Banque (' || v_num || ')'), v_num)
        on conflict (entreprise_id, compte_num) do nothing;
      else
        raise exception 'Compte % : aucun compte bancaire de l''entreprise ne lui correspond (Banque › Comptes bancaires)', v_num;
      end if;
    elsif v_cb.archive and new.journal <> 'AN' then
      raise exception 'Compte bancaire « % » archivé : choisissez un autre compte', v_cb.libelle;
    end if;
  end loop;
  return new;
end;
$$;
create trigger ecritures_od_comptes_bancaires before insert or update on public.ecritures_od
  for each row execute function public._od_comptes_bancaires();

-- ---------------------------------------------------------------------
-- 5. Vue des écritures : encaissements et paiements sur le compte 512xxx
--    de leur compte bancaire (512000 pour tout l'existant). Colonnes inchangées.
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
       coalesce(cb.compte_num, '512000'), null, null, 'Règlement ' || f.numero,
       case when f.type = 'facture' then p.montant else 0 end,
       case when f.type = 'avoir' then p.montant else 0 end
from public.paiements p join public.factures f on f.id = p.facture_id
left join public.comptes_bancaires cb on cb.id = p.compte_bancaire_id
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
       coalesce(cb.compte_num, '512000'), null, null, 'Paiement ' || d.fournisseur, 0, d.montant_ttc
from public.depenses d
left join public.comptes_bancaires cb on cb.id = d.compte_bancaire_id
where d.date_paiement is not null and d.montant_ttc > 0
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

-- ---------------------------------------------------------------------
-- 6. Virements internes : sortie du compte source (580000 / 512 source),
--    entrée sur le compte destination (512 destination / 580000).
--    Le compte 580000 est soldé dès que les deux écritures existent.
-- ---------------------------------------------------------------------
insert into public.plan_comptes (numero, libelle, usage_depense) values ('580000', 'Virements internes', false)
on conflict (numero) do nothing;

create table public.virements_internes (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  compte_source_id uuid not null references public.comptes_bancaires(id),
  compte_destination_id uuid not null references public.comptes_bancaires(id),
  date_virement date not null,
  montant numeric(14,2) not null check (montant > 0),
  libelle text not null default '',
  od_sortie_id uuid not null references public.ecritures_od(id),
  od_entree_id uuid not null references public.ecritures_od(id),
  created_at timestamptz not null default now(),
  check (compte_source_id <> compte_destination_id)
);
create index virements_internes_entreprise_idx on public.virements_internes(entreprise_id, date_virement desc);
create index virements_internes_sortie_idx on public.virements_internes(od_sortie_id);
create index virements_internes_entree_idx on public.virements_internes(od_entree_id);
alter table public.virements_internes enable row level security;
create policy virements_internes_lecture on public.virements_internes for select to authenticated
  using (public.a_acces(entreprise_id));
-- Écriture uniquement via virement_interne() / supprimer_virement_interne()
revoke all on public.virements_internes from anon;
revoke insert, update, delete, truncate on public.virements_internes from authenticated;

-- Les écritures d'un virement ne se modifient ni ne se suppriment à l'unité (le 580000 resterait non soldé)
create or replace function public._od_virement_garde()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Suppression en cascade (entreprise supprimée) : laissée à la cascade
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if exists (select 1 from public.virements_internes v where old.id in (v.od_sortie_id, v.od_entree_id)) then
    raise exception 'Écriture d''un virement interne : supprimez le virement lui-même (Banque › Comptes bancaires)';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger ecritures_od_virement_garde before update or delete on public.ecritures_od
  for each row execute function public._od_virement_garde();

create or replace function public.virement_interne(p_source uuid, p_destination uuid, p_date date, p_montant numeric, p_libelle text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.comptes_bancaires; d public.comptes_bancaires; v_id uuid := gen_random_uuid();
        v_lib text; v_piece text; v_sortie uuid; v_entree uuid; v_montant numeric(14,2);
begin
  select * into s from public.comptes_bancaires where id = p_source;
  if not found or not public.a_acces(s.entreprise_id) then raise exception 'Compte bancaire introuvable'; end if;
  if not public.a_acces(s.entreprise_id, true) then raise exception 'Accès refusé (lecture seule ou abonnement expiré)'; end if;
  select * into d from public.comptes_bancaires where id = p_destination and entreprise_id = s.entreprise_id;
  if not found then raise exception 'Compte de destination introuvable dans cette entreprise'; end if;
  if s.id = d.id then raise exception 'Virement interne : choisissez deux comptes différents'; end if;
  if s.archive or d.archive then
    raise exception 'Compte bancaire « % » archivé : choisissez un autre compte', case when s.archive then s.libelle else d.libelle end;
  end if;
  if p_date is null then raise exception 'Date du virement manquante'; end if;
  v_montant := round(coalesce(p_montant, 0), 2);
  if v_montant <= 0 or v_montant > 1e11 then raise exception 'Montant positif requis'; end if;
  v_lib := coalesce(nullif(left(trim(coalesce(p_libelle, '')), 200), ''), 'Virement interne ' || s.libelle || ' vers ' || d.libelle);
  v_piece := 'VIR-' || left(v_id::text, 8);
  insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (s.entreprise_id, p_date, 'BQ', v_lib, '580000', s.compte_num, v_montant, v_piece)
  returning id into v_sortie;
  insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (s.entreprise_id, p_date, 'BQ', v_lib, d.compte_num, '580000', v_montant, v_piece)
  returning id into v_entree;
  insert into public.virements_internes (id, entreprise_id, compte_source_id, compte_destination_id, date_virement, montant, libelle, od_sortie_id, od_entree_id)
  values (v_id, s.entreprise_id, s.id, d.id, p_date, v_montant, v_lib, v_sortie, v_entree);
  return v_id;
end;
$$;

-- Suppression d'un virement : ses deux écritures (refusée sur période close) ; les opérations
-- bancaires qui y étaient rapprochées redeviennent « à traiter ».
create or replace function public.supprimer_virement_interne(p_virement uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.virements_internes;
begin
  select * into v from public.virements_internes where id = p_virement for update;
  if not found or not public.a_acces(v.entreprise_id) then raise exception 'Virement introuvable'; end if;
  if not public.a_acces(v.entreprise_id, true) then raise exception 'Accès refusé (lecture seule ou abonnement expiré)'; end if;
  delete from public.virements_internes where id = v.id;
  delete from public.ecritures_od where id in (v.od_sortie_id, v.od_entree_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Rapprochement bancaire : chaque opération sur le compte de son relevé
-- ---------------------------------------------------------------------
-- Crédit bancaire = encaissement d'une facture, sur le compte du relevé
create or replace function public.rapprocher_facture(p_op uuid, p_facture uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; f public.factures; c public.comptes_bancaires; v_id uuid;
begin
  o := public._operation_a_traiter(p_op);
  if o.montant <= 0 then raise exception 'Un débit ne peut pas encaisser une facture'; end if;
  select * into f from public.factures where id = p_facture and entreprise_id = o.entreprise_id;
  if not found or f.type <> 'facture' then raise exception 'Facture introuvable'; end if;
  select * into c from public.comptes_bancaires where id = o.compte_bancaire_id and entreprise_id = o.entreprise_id;
  if not found then raise exception 'Compte bancaire de l''opération introuvable'; end if;
  if c.archive then raise exception 'Compte bancaire « % » archivé : réactivez-le pour traiter ses opérations', c.libelle; end if;
  insert into public.paiements (entreprise_id, facture_id, date_paiement, montant, mode, reference, compte_bancaire_id)
  values (o.entreprise_id, f.id, o.date_operation, o.montant, 'virement', left(o.libelle, 120), c.id)
  returning id into v_id;
  update public.operations_bancaires set statut = 'rapprochee', paiement_id = v_id where id = o.id;
  return v_id;
end;
$$;

-- Débit bancaire = paiement d'une dépense déjà saisie, depuis le compte du relevé
create or replace function public.rapprocher_depense(p_op uuid, p_depense uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; d public.depenses; c public.comptes_bancaires;
begin
  o := public._operation_a_traiter(p_op);
  if o.montant >= 0 then raise exception 'Un crédit ne peut pas régler une dépense'; end if;
  select * into d from public.depenses where id = p_depense and entreprise_id = o.entreprise_id for update;
  if not found then raise exception 'Dépense introuvable'; end if;
  if d.date_paiement is not null then raise exception 'Dépense déjà payée'; end if;
  if abs(d.montant_ttc + o.montant) > 0.01 then
    raise exception 'Montants différents (dépense % / banque %)', d.montant_ttc, -o.montant;
  end if;
  select * into c from public.comptes_bancaires where id = o.compte_bancaire_id and entreprise_id = o.entreprise_id;
  if not found then raise exception 'Compte bancaire de l''opération introuvable'; end if;
  if c.archive then raise exception 'Compte bancaire « % » archivé : réactivez-le pour traiter ses opérations', c.libelle; end if;
  update public.depenses set date_paiement = o.date_operation, compte_bancaire_id = c.id where id = d.id;
  update public.operations_bancaires set statut = 'rapprochee', depense_id = d.id where id = o.id;
  return d.id;
end;
$$;

-- Débit bancaire sans facture saisie : crée la dépense payée depuis le compte du relevé
create or replace function public.creer_depense_depuis_operation(
  p_op uuid, p_fournisseur text, p_compte text, p_taux_tva numeric, p_libelle text default ''
) returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; c public.comptes_bancaires; v_id uuid; v_ttc numeric(14,2); v_ht numeric(14,2); v_franchise boolean;
begin
  o := public._operation_a_traiter(p_op);
  if o.montant >= 0 then raise exception 'Seul un débit peut devenir une dépense'; end if;
  if p_taux_tva not in (0, 2.1, 5.5, 10, 20) then raise exception 'Taux de TVA invalide'; end if;
  select * into c from public.comptes_bancaires where id = o.compte_bancaire_id and entreprise_id = o.entreprise_id;
  if not found then raise exception 'Compte bancaire de l''opération introuvable'; end if;
  if c.archive then raise exception 'Compte bancaire « % » archivé : réactivez-le pour traiter ses opérations', c.libelle; end if;
  select regime_tva = 'franchise' into v_franchise from public.entreprises where id = o.entreprise_id;
  v_ttc := -o.montant;
  v_ht := case when v_franchise then v_ttc else round(v_ttc / (1 + p_taux_tva / 100), 2) end;
  insert into public.depenses (entreprise_id, date_depense, fournisseur, libelle, compte, montant_ht, montant_tva, date_paiement, compte_bancaire_id)
  values (o.entreprise_id, o.date_operation, coalesce(nullif(trim(p_fournisseur), ''), left(o.libelle, 80)),
          coalesce(nullif(trim(p_libelle), ''), left(o.libelle, 200)), p_compte, v_ht, v_ttc - v_ht, o.date_operation, c.id)
  returning id into v_id;
  update public.operations_bancaires set statut = 'rapprochee', depense_id = v_id where id = o.id;
  return v_id;
end;
$$;

-- Mouvement hors ventes/achats (apport, compte courant, TVA, IS, frais…) : OD de banque sur le compte du relevé
create or replace function public.creer_od_depuis_operation(p_op uuid, p_contrepartie text, p_libelle text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; c public.comptes_bancaires; v_id uuid;
begin
  o := public._operation_a_traiter(p_op);
  if p_contrepartie is null or p_contrepartie ~ '^512' then raise exception 'Contrepartie invalide'; end if;
  select * into c from public.comptes_bancaires where id = o.compte_bancaire_id and entreprise_id = o.entreprise_id;
  if not found then raise exception 'Compte bancaire de l''opération introuvable'; end if;
  if c.archive then raise exception 'Compte bancaire « % » archivé : réactivez-le pour traiter ses opérations', c.libelle; end if;
  insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (o.entreprise_id, o.date_operation, 'BQ', coalesce(nullif(trim(p_libelle), ''), left(o.libelle, 200)),
          case when o.montant > 0 then c.compte_num else p_contrepartie end,
          case when o.montant > 0 then p_contrepartie else c.compte_num end,
          abs(o.montant), 'REL-' || left(o.id::text, 8))
  returning id into v_id;
  update public.operations_bancaires set statut = 'rapprochee', od_id = v_id where id = o.id;
  return v_id;
end;
$$;

-- Débit (ou crédit) = virement interne vers (ou depuis) un autre compte de l'entreprise.
-- Rapproche le virement déjà enregistré de l'autre côté (même sens, même montant, à 7 jours près)
-- ou l'enregistre ; l'autre relevé se rapprochera ensuite du même virement.
create or replace function public.rapprocher_virement_interne(p_op uuid, p_autre_compte uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.operations_bancaires; c public.comptes_bancaires; a public.comptes_bancaires;
        v public.virements_internes; v_source uuid; v_destination uuid; v_od uuid; v_id uuid;
begin
  o := public._operation_a_traiter(p_op);
  select * into c from public.comptes_bancaires where id = o.compte_bancaire_id and entreprise_id = o.entreprise_id;
  if not found then raise exception 'Compte bancaire de l''opération introuvable'; end if;
  if c.archive then raise exception 'Compte bancaire « % » archivé : réactivez-le pour traiter ses opérations', c.libelle; end if;
  select * into a from public.comptes_bancaires where id = p_autre_compte and entreprise_id = o.entreprise_id;
  if not found then raise exception 'Compte bancaire introuvable dans cette entreprise'; end if;
  if a.id = c.id then raise exception 'Virement interne : choisissez l''autre compte du virement'; end if;
  if o.montant < 0 then v_source := c.id; v_destination := a.id; else v_source := a.id; v_destination := c.id; end if;

  select vi.* into v from public.virements_internes vi
    where vi.entreprise_id = o.entreprise_id and vi.compte_source_id = v_source and vi.compte_destination_id = v_destination
      and vi.montant = abs(o.montant) and abs(vi.date_virement - o.date_operation) <= 7
      and not exists (select 1 from public.operations_bancaires x
                      where x.od_id = case when o.montant < 0 then vi.od_sortie_id else vi.od_entree_id end)
    order by abs(vi.date_virement - o.date_operation), vi.created_at
    limit 1;
  if not found then
    v_id := public.virement_interne(v_source, v_destination, o.date_operation, abs(o.montant), left(o.libelle, 200));
    select * into v from public.virements_internes where id = v_id;
  end if;
  v_od := case when o.montant < 0 then v.od_sortie_id else v.od_entree_id end;
  update public.operations_bancaires set statut = 'rapprochee', od_id = v_od where id = o.id;
  return v.id;
end;
$$;

-- Annulation : supprime ce que le rapprochement a créé (encaissement / OD) ou dé-paye la dépense ;
-- une opération rapprochée d'un virement interne en est seulement détachée (le virement reste, l'autre compte aussi).
create or replace function public.annuler_rapprochement(p_op uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare o public.operations_bancaires; v_virement boolean;
begin
  select * into o from public.operations_bancaires where id = p_op for update;
  if not found then raise exception 'Opération introuvable'; end if;
  if not public.a_acces(o.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  v_virement := o.od_id is not null and exists (select 1 from public.virements_internes v where o.od_id in (v.od_sortie_id, v.od_entree_id));
  update public.operations_bancaires
    set statut = 'a_traiter', paiement_id = null, depense_id = null, od_id = null where id = o.id;
  if o.paiement_id is not null then delete from public.paiements where id = o.paiement_id; end if;
  if o.od_id is not null and not v_virement then delete from public.ecritures_od where id = o.od_id; end if;
  if o.depense_id is not null then update public.depenses set date_paiement = null where id = o.depense_id; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Droits
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'creer_compte_bancaire(uuid, text, text, text, text, boolean)',
    'modifier_compte_bancaire(uuid, text, text, text, text)',
    'definir_compte_bancaire_defaut(uuid)',
    'archiver_compte_bancaire(uuid, boolean)',
    'supprimer_compte_bancaire(uuid)',
    'virement_interne(uuid, uuid, date, numeric, text)',
    'supprimer_virement_interne(uuid)',
    'rapprocher_virement_interne(uuid, uuid)',
    'rapprocher_facture(uuid, uuid)', 'rapprocher_depense(uuid, uuid)',
    'creer_depense_depuis_operation(uuid, text, text, numeric, text)',
    'creer_od_depuis_operation(uuid, text, text)', 'annuler_rapprochement(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- Fonctions internes : jamais exécutables par les rôles clients
-- (Supabase accorde EXECUTE par défaut à anon / authenticated / service_role).
do $$
declare f text;
begin
  foreach f in array array[
    '_iban_valide(text)', '_bic_valide(text)', '_compte_bancaire_defaut(uuid)', '_plan_compte_banque(text)',
    '_exiger_admin_banque(uuid)', '_coordonnees_bancaires(uuid, uuid, text, text, text, text)',
    '_solde_compte_bancaire(uuid)', '_comptes_bancaires_vers_entreprise()', '_entreprises_vers_compte_bancaire()',
    '_entreprises_compte_initial()', '_factures_compte_bancaire_garde()', '_factures_iban_emission()',
    '_compte_bancaire_ligne()', '_od_comptes_bancaires()', '_od_virement_garde()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('revoke all on function public.%s from service_role', f);
    end if;
  end loop;
end;
$$;
