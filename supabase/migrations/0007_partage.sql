-- =====================================================================
-- Partage de documents par lien sécurisé + acceptation de devis en ligne
-- Le client destinataire n'a pas de compte : l'accès passe par un jeton
-- aléatoire (192 bits) et des fonctions SECURITY DEFINER au périmètre minimal.
-- =====================================================================

create table public.partages (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  type text not null check (type in ('devis', 'facture')),
  document_id uuid not null,
  jeton text not null unique,
  cree_le timestamptz not null default now(),
  envoye_le timestamptz,
  envoye_a text,
  vu_le timestamptz,
  vues integer not null default 0,
  unique (type, document_id)
);
create index partages_document_idx on public.partages(type, document_id);

alter table public.partages enable row level security;
create policy partages_lecture on public.partages for select to authenticated using (public.a_acces(entreprise_id));
create policy partages_ajout on public.partages for insert to authenticated
  with check (public.a_acces(entreprise_id, true));
create policy partages_maj on public.partages for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));

alter table public.devis
  add column if not exists reponse_le timestamptz,
  add column if not exists reponse_par text,
  add column if not exists reponse_commentaire text,
  add column if not exists reponse_ip text;

-- Crée (ou retrouve) le lien de partage d'un document
create or replace function public.creer_partage(p_type text, p_document uuid)
returns text language plpgsql security invoker set search_path = public as $$
declare v_entreprise uuid; v_jeton text; v_statut text;
begin
  if p_type = 'devis' then
    select entreprise_id into v_entreprise from public.devis where id = p_document;
  elsif p_type = 'facture' then
    select entreprise_id, statut into v_entreprise, v_statut from public.factures where id = p_document;
    if v_statut is distinct from 'emise' then raise exception 'Seule une facture émise peut être envoyée'; end if;
  else
    raise exception 'Type inconnu';
  end if;
  if v_entreprise is null then raise exception 'Document introuvable'; end if;
  if not public.a_acces(v_entreprise, true) then raise exception 'Accès refusé'; end if;

  select jeton into v_jeton from public.partages where type = p_type and document_id = p_document;
  if v_jeton is null then
    v_jeton := translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_');
    insert into public.partages (entreprise_id, type, document_id, jeton)
    values (v_entreprise, p_type, p_document, v_jeton);
  end if;
  return v_jeton;
end;
$$;
revoke all on function public.creer_partage(text, uuid) from public, anon;
grant execute on function public.creer_partage(text, uuid) to authenticated;

-- Contenu public d'un document partagé (champs strictement nécessaires) ; compte la consultation
create or replace function public.document_public(p_jeton text, p_compter boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.partages; v_doc jsonb; v_ent jsonb; v_client jsonb; v_origine jsonb;
begin
  if p_jeton is null or length(p_jeton) < 20 then return null; end if;
  select * into p from public.partages where jeton = p_jeton;
  if not found then return null; end if;

  if p.type = 'devis' then
    select to_jsonb(d) - 'entreprise_id' - 'reponse_ip', to_jsonb(c)
      into v_doc, v_client
      from public.devis d join public.clients c on c.id = d.client_id where d.id = p.document_id;
  else
    select to_jsonb(f) - 'entreprise_id' - 'facturx_path' - 'derniere_relance',
           coalesce(f.client_snapshot, to_jsonb(c)),
           (select jsonb_build_object('numero', o.numero, 'date_emission', o.date_emission) from public.factures o where o.id = f.facture_origine_id)
      into v_doc, v_client, v_origine
      from public.factures f join public.clients c on c.id = f.client_id
      where f.id = p.document_id and f.statut = 'emise';
  end if;
  if v_doc is null then return null; end if;

  select to_jsonb(e) - 'plan' - 'essai_fin' - 'created_by' - 'stripe_customer_id' - 'stripe_subscription_id'
         - 'abonnement_statut' - 'abonnement_fin' - 'prefixe_devis' - 'prefixe_facture'
    into v_ent from public.entreprises e where e.id = p.entreprise_id;

  if p_compter then
    update public.partages set vues = vues + 1, vu_le = coalesce(vu_le, now()) where id = p.id;
  end if;
  return jsonb_build_object('type', p.type, 'document', v_doc, 'entreprise', v_ent,
                            'client', v_client - 'entreprise_id', 'origine', v_origine);
end;
$$;
revoke all on function public.document_public(text, boolean) from public;
grant execute on function public.document_public(text, boolean) to anon, authenticated;

-- Réponse du client à un devis : accord (« bon pour accord ») ou refus
create or replace function public.repondre_devis_public(
  p_jeton text, p_accepte boolean, p_nom text, p_commentaire text default '', p_ip text default ''
) returns text language plpgsql security definer set search_path = public as $$
declare p public.partages; d public.devis;
begin
  select * into p from public.partages where jeton = p_jeton and type = 'devis';
  if not found then raise exception 'Lien invalide'; end if;
  select * into d from public.devis where id = p.document_id for update;
  if d.facture_id is not null or d.statut = 'accepte' then raise exception 'Ce devis a déjà été accepté'; end if;
  if d.statut = 'refuse' then raise exception 'Ce devis a déjà reçu une réponse'; end if;
  if d.date_devis + d.validite_jours < current_date then
    raise exception 'Ce devis a expiré le % : contactez l''émetteur', to_char(d.date_devis + d.validite_jours, 'DD/MM/YYYY');
  end if;
  if length(trim(coalesce(p_nom, ''))) < 2 then raise exception 'Indiquez vos nom et prénom'; end if;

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
revoke all on function public.repondre_devis_public(text, boolean, text, text, text) from public;
grant execute on function public.repondre_devis_public(text, boolean, text, text, text) to anon, authenticated;

-- Trace d'envoi (appelée après l'envoi par l'utilisateur)
create or replace function public.noter_envoi(p_jeton text, p_destinataire text)
returns void language plpgsql security invoker set search_path = public as $$
declare p public.partages;
begin
  select * into p from public.partages where jeton = p_jeton;
  if not found or not public.a_acces(p.entreprise_id, true) then raise exception 'Accès refusé'; end if;
  update public.partages set envoye_le = now(), envoye_a = left(p_destinataire, 200) where id = p.id;
  if p.type = 'devis' then
    update public.devis set statut = 'envoye', updated_at = now() where id = p.document_id and statut = 'brouillon';
  end if;
end;
$$;
grant execute on function public.noter_envoi(text, text) to authenticated;
