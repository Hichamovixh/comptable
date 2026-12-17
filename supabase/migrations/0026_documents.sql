-- =====================================================================
-- Documents à l'image de l'entreprise : logo, couleur d'accent, textes
-- d'introduction et de conclusion, conditions de paiement (escompte, mode
-- de règlement préféré).
-- - identite_documents : réglages par entreprise (lecture : membres, dont
--   l'expert-comptable ; écriture : administrateurs, abonnement actif)
-- - bucket privé « logos » (un dossier par entreprise, PNG ré-encodé par le
--   serveur, sans transparence ni métadonnées)
-- - textes et conditions figés dans chaque devis / facture (repris par
--   défaut à la création, modifiables tant que le document l'est)
-- - lien public : couleur et présence du logo seulement (identite_document_public) ;
--   le fichier du logo est servi par le serveur après validation du jeton
--   (_logo_document_public, clé secrète uniquement). document_public()
--   n'est pas modifiée : les réglages ne sont pas dans « entreprises ».
-- Scénarios de contrôle : supabase/tests/200_… à 209_…
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Contraste minimal sur fond blanc (WCAG 2.x, texte normal : 4,5:1)
-- ---------------------------------------------------------------------
create or replace function public.contraste_sur_blanc(p_hex text)
returns numeric language plpgsql immutable set search_path = public as $$
declare
  v_l numeric := 0;
  v_c numeric;
  v_poids numeric[] := array[0.2126, 0.7152, 0.0722];
begin
  if p_hex is null or p_hex !~ '^#[0-9a-f]{6}$' then return null; end if;
  for i in 0..2 loop
    v_c := ('x' || lpad(substr(p_hex, 2 + i * 2, 2), 8, '0'))::bit(32)::integer / 255.0;
    v_c := case when v_c <= 0.03928 then v_c / 12.92 else power((v_c + 0.055) / 1.055, 2.4) end;
    v_l := v_l + v_poids[i + 1] * v_c;
  end loop;
  return round(1.05 / (v_l + 0.05), 2);
end;
$$;
revoke all on function public.contraste_sur_blanc(text) from public, anon;
grant execute on function public.contraste_sur_blanc(text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Réglages des documents (une ligne par entreprise, facultative :
--    sans ligne, valeurs par défaut = documents inchangés)
-- ---------------------------------------------------------------------
create table public.identite_documents (
  entreprise_id uuid primary key references public.entreprises(id) on delete cascade,
  logo_chemin text,
  logo_largeur integer check (logo_largeur is null or logo_largeur between 1 and 2000),
  logo_hauteur integer check (logo_hauteur is null or logo_hauteur between 1 and 2000),
  logo_maj timestamptz,
  -- null : documents en noir (présentation d'origine)
  couleur_accent text check (couleur_accent is null or (couleur_accent ~ '^#[0-9a-f]{6}$' and public.contraste_sur_blanc(couleur_accent) >= 4.5)),
  intro_devis text not null default '' check (length(intro_devis) <= 2000),
  conclusion_devis text not null default '' check (length(conclusion_devis) <= 2000),
  intro_facture text not null default '' check (length(intro_facture) <= 2000),
  conclusion_facture text not null default '' check (length(conclusion_facture) <= 2000),
  escompte_taux numeric(5,2) not null default 0 check (escompte_taux >= 0 and escompte_taux <= 20),
  escompte_jours smallint not null default 0 check (escompte_jours >= 0 and escompte_jours <= 365),
  mode_reglement text not null default '' check (mode_reglement in ('', 'virement', 'cheque', 'carte', 'especes', 'prelevement')),
  updated_at timestamptz not null default now(),
  -- Le logo est rangé dans le dossier de l'entreprise, sous un nom généré par le serveur
  constraint identite_logo_chemin check (
    logo_chemin is null
    or logo_chemin ~ ('^' || entreprise_id::text || '/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$')
  ),
  constraint identite_logo_complet check ((logo_chemin is null) = (logo_maj is null)),
  constraint identite_escompte_delai check (escompte_taux = 0 or escompte_jours > 0)
);

alter table public.identite_documents enable row level security;
create policy identite_documents_lecture on public.identite_documents for select to authenticated
  using (public.a_acces(entreprise_id));
create policy identite_documents_ajout on public.identite_documents for insert to authenticated
  with check (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));
create policy identite_documents_maj on public.identite_documents for update to authenticated
  using (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true))
  with check (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));
create policy identite_documents_suppression on public.identite_documents for delete to authenticated
  using (public.est_admin(entreprise_id) and public.a_acces(entreprise_id, true));
revoke all on table public.identite_documents from anon;

create or replace function public.identite_documents_horodatage()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger identite_documents_horodatage before update on public.identite_documents
  for each row execute function public.identite_documents_horodatage();

-- ---------------------------------------------------------------------
-- 3. Stockage des logos : bucket privé, un dossier par entreprise.
--    Lecture : membres (expert-comptable compris). Dépôt et suppression :
--    administrateurs avec abonnement actif. Pas de remplacement en place
--    (nouveau nom à chaque envoi, l'ancien fichier est supprimé).
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', false, 2097152, array['image/png'])
on conflict (id) do nothing;

create policy logos_lecture on storage.objects for select to authenticated
  using (bucket_id = 'logos' and public.a_acces(((storage.foldername(name))[1])::uuid));
create policy logos_ajout on storage.objects for insert to authenticated
  with check (
    bucket_id = 'logos'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$'
    and public.est_admin(((storage.foldername(name))[1])::uuid)
    and public.a_acces(((storage.foldername(name))[1])::uuid, true)
  );
create policy logos_suppression on storage.objects for delete to authenticated
  using (
    bucket_id = 'logos'
    and public.est_admin(((storage.foldername(name))[1])::uuid)
    and public.a_acces(((storage.foldername(name))[1])::uuid, true)
  );

-- ---------------------------------------------------------------------
-- 4. Textes et conditions de paiement figés dans chaque document.
--    Colonnes sans valeur par défaut : un document créé sans les préciser
--    (création dans l'application, conversion d'un devis, duplication,
--    facture récurrente, acompte) reçoit les textes par défaut de
--    l'entreprise. Les documents existants gardent leur présentation.
-- ---------------------------------------------------------------------
alter table public.devis
  add column if not exists texte_intro text not null default '' check (length(texte_intro) <= 2000),
  add column if not exists texte_conclusion text not null default '' check (length(texte_conclusion) <= 2000);
alter table public.devis alter column texte_intro drop default, alter column texte_conclusion drop default;

alter table public.factures
  add column if not exists texte_intro text not null default '' check (length(texte_intro) <= 2000),
  add column if not exists texte_conclusion text not null default '' check (length(texte_conclusion) <= 2000),
  add column if not exists escompte_taux numeric(5,2) not null default 0 check (escompte_taux >= 0 and escompte_taux <= 20),
  add column if not exists escompte_jours smallint not null default 0 check (escompte_jours >= 0 and escompte_jours <= 365),
  add column if not exists mode_reglement text not null default '' check (mode_reglement in ('', 'virement', 'cheque', 'carte', 'especes', 'prelevement'));
alter table public.factures add constraint factures_escompte_delai check (escompte_taux = 0 or escompte_jours > 0);
alter table public.factures
  alter column texte_intro drop default, alter column texte_conclusion drop default,
  alter column escompte_taux drop default, alter column escompte_jours drop default,
  alter column mode_reglement drop default;

-- Valeurs par défaut de l'entreprise (droits de l'appelant : la ligne insérée
-- doit de toute façon appartenir à une entreprise qu'il peut modifier).
create or replace function public.documents_textes_defaut()
returns trigger language plpgsql set search_path = public as $$
declare i public.identite_documents;
begin
  select * into i from public.identite_documents where entreprise_id = new.entreprise_id;
  if tg_table_name = 'devis' then
    new.texte_intro := coalesce(new.texte_intro, i.intro_devis, '');
    new.texte_conclusion := coalesce(new.texte_conclusion, i.conclusion_devis, '');
  elsif new.type = 'avoir' then
    -- Avoir : ni texte commercial ni condition de règlement
    new.texte_intro := coalesce(new.texte_intro, '');
    new.texte_conclusion := coalesce(new.texte_conclusion, '');
    new.escompte_taux := coalesce(new.escompte_taux, 0);
    new.escompte_jours := coalesce(new.escompte_jours, 0);
    new.mode_reglement := coalesce(new.mode_reglement, '');
  else
    new.texte_intro := coalesce(new.texte_intro, i.intro_facture, '');
    new.texte_conclusion := coalesce(new.texte_conclusion, i.conclusion_facture, '');
    if new.escompte_taux is null then
      new.escompte_taux := coalesce(i.escompte_taux, 0);
      new.escompte_jours := coalesce(new.escompte_jours, i.escompte_jours, 0);
    end if;
    new.escompte_jours := coalesce(new.escompte_jours, 0);
    new.mode_reglement := coalesce(new.mode_reglement, i.mode_reglement, '');
  end if;
  return new;
end;
$$;
revoke all on function public.documents_textes_defaut() from public, anon, authenticated;
create trigger devis_textes_defaut before insert on public.devis
  for each row execute function public.documents_textes_defaut();
create trigger factures_textes_defaut before insert on public.factures
  for each row execute function public.documents_textes_defaut();

-- Devis accepté en ligne : ses textes sont figés comme le reste de son contenu
create or replace function public.devis_textes_figes()
returns trigger language plpgsql as $$
begin
  if old.reponse_le is not null and old.statut = 'accepte'
     and (new.texte_intro, new.texte_conclusion) is distinct from (old.texte_intro, old.texte_conclusion) then
    raise exception 'Devis % accepté en ligne par le client : contenu figé (dupliquez-le pour une nouvelle version)', old.numero;
  end if;
  return new;
end;
$$;
create trigger devis_textes_figes before update on public.devis
  for each row execute function public.devis_textes_figes();

-- ---------------------------------------------------------------------
-- 5. Lien public : strict nécessaire à l'habillage (couleur, présence et
--    version du logo), pour un jeton valide seulement. Le chemin du fichier
--    n'est lu que par le serveur (clé secrète), après validation du jeton.
-- ---------------------------------------------------------------------
create or replace function public._partage_documente(p_jeton text)
returns uuid language sql stable security definer set search_path = public as $$
  select p.entreprise_id
  from public.partages p
  where p_jeton ~ '^[A-Za-z0-9_-]{20,64}$' and p.jeton = p_jeton
    and (p.type = 'devis'
         or exists (select 1 from public.factures f where f.id = p.document_id and f.entreprise_id = p.entreprise_id and f.statut = 'emise'));
$$;
revoke all on function public._partage_documente(text) from public, anon, authenticated;

create or replace function public.identite_document_public(p_jeton text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'couleur_accent', i.couleur_accent,
    'logo', i.logo_chemin is not null,
    'logo_version', case when i.logo_maj is null then null else floor(extract(epoch from i.logo_maj))::bigint end
  )
  from public.identite_documents i
  where i.entreprise_id = public._partage_documente(p_jeton);
$$;
revoke all on function public.identite_document_public(text) from public;
grant execute on function public.identite_document_public(text) to anon, authenticated, service_role;

create or replace function public._logo_document_public(p_jeton text)
returns text language sql stable security definer set search_path = public as $$
  select i.logo_chemin from public.identite_documents i where i.entreprise_id = public._partage_documente(p_jeton);
$$;
revoke all on function public._logo_document_public(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._logo_document_public(text) to service_role';
    execute 'grant select on table public.identite_documents to service_role';
  end if;
end $$;
