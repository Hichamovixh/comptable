-- =====================================================================
-- Abonnements (Stripe) : état de l'abonnement et passage en lecture seule
-- Seul le serveur (clé secrète, via maj_abonnement) modifie ces champs.
-- =====================================================================

alter table public.entreprises
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text unique,
  add column if not exists abonnement_statut text not null default 'essai'
    check (abonnement_statut in ('essai', 'actif', 'impaye', 'annule')),
  add column if not exists abonnement_fin timestamptz;

-- Écriture autorisée : essai en cours, abonnement actif, ou impayé depuis moins de 14 jours.
-- Après : lecture seule (consultation, PDF, FEC restent accessibles : les données appartiennent au client).
create or replace function public.abonnement_valide(p_entreprise uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case e.abonnement_statut
      when 'essai'  then e.essai_fin >= current_date
      when 'actif'  then true
      when 'impaye' then coalesce(e.abonnement_fin, now()) + interval '14 days' >= now()
      else false
    end
    from public.entreprises e where e.id = p_entreprise
  ), false);
$$;
revoke all on function public.abonnement_valide(uuid) from public, anon;
grant execute on function public.abonnement_valide(uuid) to authenticated;

-- Le contrôle d'accès en écriture intègre désormais l'abonnement : toutes les
-- politiques RLS et fonctions métier existantes en héritent sans modification.
create or replace function public.a_acces(p_entreprise uuid, p_ecriture boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.entreprise_id = p_entreprise
      and m.user_id = auth.uid()
      and (not p_ecriture or (m.role <> 'comptable' and public.abonnement_valide(p_entreprise)))
  );
$$;

-- Champs commerciaux protégés (plan, essai, Stripe)
create or replace function public.entreprises_garde()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('compta.systeme', true), '') <> 'on' then
    new.plan := old.plan;
    new.essai_fin := old.essai_fin;
    new.created_by := old.created_by;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.abonnement_statut := old.abonnement_statut;
    new.abonnement_fin := old.abonnement_fin;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Appelée uniquement côté serveur avec la clé secrète (webhook Stripe, création du client Stripe)
create or replace function public.maj_abonnement(
  p_entreprise uuid,
  p_customer text default null,
  p_subscription text default null,
  p_statut text default null,
  p_plan text default null,
  p_fin timestamptz default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('compta.systeme', 'on', true);
  update public.entreprises set
    stripe_customer_id = coalesce(p_customer, stripe_customer_id),
    stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id),
    abonnement_statut = coalesce(p_statut, abonnement_statut),
    plan = coalesce(p_plan, plan),
    abonnement_fin = coalesce(p_fin, abonnement_fin)
  where id = p_entreprise;
  if not found then raise exception 'Entreprise inconnue %', p_entreprise; end if;
  perform set_config('compta.systeme', 'off', true);
end;
$$;
revoke all on function public.maj_abonnement(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.maj_abonnement(uuid, text, text, text, text, timestamptz) to service_role';
  end if;
end $$;

-- Instantané Factur-X : on n'expose pas les identifiants Stripe dans les factures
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
  if not public.a_acces(f.entreprise_id, true) then raise exception 'Accès refusé (lecture seule ou abonnement expiré)'; end if;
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
    societe_snapshot = to_jsonb(s) - 'plan' - 'essai_fin' - 'created_by' - 'stripe_customer_id'
      - 'stripe_subscription_id' - 'abonnement_statut' - 'abonnement_fin',
    emise_le = now()
  where id = f.id
  returning * into f;
  perform set_config('compta.emission', 'off', true);
  return f;
end;
$$;
