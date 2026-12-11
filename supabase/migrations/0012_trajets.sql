-- =====================================================================
-- Trajets professionnels et notes d'indemnités kilométriques
-- Le montant (barème fiscal progressif) est calculé par l'application ;
-- la note est enregistrée atomiquement comme dépense (625100, sans TVA)
-- et les trajets concernés sont alors figés.
-- =====================================================================

create table public.vehicules (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  nom text not null check (length(trim(nom)) > 0),
  puissance_cv smallint not null check (puissance_cv between 1 and 50),
  electrique boolean not null default false,
  proprietaire text not null default '',
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.trajets (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  vehicule_id uuid not null references public.vehicules(id) on delete restrict,
  date_trajet date not null,
  depart text not null default '',
  arrivee text not null default '',
  motif text not null check (length(trim(motif)) > 0),
  km numeric(8,1) not null check (km > 0 and km <= 5000),
  note_depense_id uuid references public.depenses(id) on delete set null,
  created_at timestamptz not null default now()
);
create index trajets_entreprise_idx on public.trajets(entreprise_id, vehicule_id, date_trajet);

do $$
declare t text;
begin
  foreach t in array array['vehicules', 'trajets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.a_acces(entreprise_id))', t || '_lecture', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.a_acces(entreprise_id, true))', t || '_ajout', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true))', t || '_maj', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.a_acces(entreprise_id, true))', t || '_suppression', t);
  end loop;
end;
$$;

-- Un trajet déjà remboursé (inclus dans une note) n'est plus modifiable ni supprimable
create or replace function public.trajets_garde()
returns trigger language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.note_depense_id is not null then
    if tg_op = 'UPDATE' and coalesce(current_setting('compta.note_ik', true), '') = 'on' then return new; end if;
    -- suppression de la note (dépense) : on set null autorisé par la cascade
    if tg_op = 'UPDATE' and new.note_depense_id is null
       and (to_jsonb(new) - 'note_depense_id') = (to_jsonb(old) - 'note_depense_id') then return new; end if;
    raise exception 'Trajet déjà inclus dans une note de frais : supprimez d''abord la dépense correspondante';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'INSERT' and new.note_depense_id is not null then raise exception 'Un nouveau trajet ne peut pas être déjà remboursé'; end if;
  return new;
end;
$$;
create trigger trajets_garde before insert or update or delete on public.trajets
  for each row execute function public.trajets_garde();

create or replace function public.enregistrer_note_ik(
  p_vehicule uuid, p_debut date, p_fin date, p_km numeric, p_montant numeric, p_libelle text
) returns uuid language plpgsql security invoker set search_path = public as $$
declare v public.vehicules; v_km numeric; v_dep uuid;
begin
  select * into v from public.vehicules where id = p_vehicule;
  if not found then raise exception 'Véhicule introuvable'; end if;
  if p_montant <= 0 then raise exception 'Montant nul'; end if;

  -- verrou et contrôle : le kilométrage calculé par l'application doit correspondre aux trajets non remboursés
  perform 1 from public.trajets t
    where t.vehicule_id = v.id and t.note_depense_id is null and t.date_trajet between p_debut and p_fin for update;
  select coalesce(sum(km), 0) into v_km from public.trajets t
    where t.vehicule_id = v.id and t.note_depense_id is null and t.date_trajet between p_debut and p_fin;
  if v_km = 0 then raise exception 'Aucun trajet à rembourser sur la période'; end if;
  if abs(v_km - p_km) > 0.05 then raise exception 'Les trajets ont changé pendant le calcul : rechargez la page'; end if;

  insert into public.depenses (entreprise_id, date_depense, fournisseur, libelle, compte, montant_ht, montant_tva)
  values (v.entreprise_id, p_fin, coalesce(nullif(trim(v.proprietaire), ''), 'Dirigeant'),
          left(p_libelle, 200), '625100', round(p_montant, 2), 0)
  returning id into v_dep;

  perform set_config('compta.note_ik', 'on', true);
  update public.trajets set note_depense_id = v_dep
    where vehicule_id = v.id and note_depense_id is null and date_trajet between p_debut and p_fin;
  perform set_config('compta.note_ik', 'off', true);
  return v_dep;
end;
$$;
revoke all on function public.enregistrer_note_ik(uuid, date, date, numeric, numeric, text) from public, anon;
grant execute on function public.enregistrer_note_ik(uuid, date, date, numeric, numeric, text) to authenticated;
