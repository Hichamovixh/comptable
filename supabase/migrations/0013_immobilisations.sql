-- =====================================================================
-- Immobilisations et amortissements (linéaire, prorata temporis 30/360)
-- Une dépense imputée sur un compte 2xxxxx crée l'immobilisation ; les
-- dotations de l'exercice sont passées en OD (681100 / 28xxxx), une seule fois.
-- =====================================================================

insert into public.plan_comptes (numero, libelle, usage_depense) values
  ('205000', 'Immobilisation — logiciels et licences', true),
  ('218200', 'Immobilisation — véhicule', true),
  ('218400', 'Immobilisation — mobilier', true),
  ('280500', 'Amortissement logiciels', false),
  ('281820', 'Amortissement matériel de transport', false),
  ('281840', 'Amortissement mobilier', false)
on conflict (numero) do nothing;
update public.plan_comptes set usage_depense = true, libelle = 'Immobilisation — matériel informatique (≥ 500 € HT)' where numero = '218300';

create table public.immobilisations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  depense_id uuid references public.depenses(id) on delete cascade,
  libelle text not null check (length(trim(libelle)) > 0),
  compte text not null references public.plan_comptes(numero) check (compte like '2%'),
  valeur_ht numeric(14,2) not null check (valeur_ht > 0),
  mise_en_service date not null,
  duree_mois integer not null check (duree_mois between 1 and 600),
  created_at timestamptz not null default now()
);
create index immobilisations_entreprise_idx on public.immobilisations(entreprise_id);

create table public.dotations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  immobilisation_id uuid not null references public.immobilisations(id) on delete restrict,
  exercice_fin date not null,
  montant numeric(14,2) not null check (montant > 0),
  od_id uuid references public.ecritures_od(id) on delete cascade,
  unique (immobilisation_id, exercice_fin)
);

do $$
declare t text;
begin
  foreach t in array array['immobilisations', 'dotations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.a_acces(entreprise_id))', t || '_lecture', t);
  end loop;
end;
$$;
create policy immobilisations_ajout on public.immobilisations for insert to authenticated with check (public.a_acces(entreprise_id, true));
create policy immobilisations_maj on public.immobilisations for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));
create policy immobilisations_suppression on public.immobilisations for delete to authenticated using (public.a_acces(entreprise_id, true));
-- dotations : écriture uniquement via enregistrer_dotations()

-- Une immobilisation déjà amortie n'est plus modifiable sur sa base (valeur, date, durée, compte)
create or replace function public.immobilisations_garde()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.dotations d where d.immobilisation_id = old.id)
     and (new.valeur_ht, new.mise_en_service, new.duree_mois, new.compte)
         is distinct from (old.valeur_ht, old.mise_en_service, old.duree_mois, old.compte) then
    raise exception 'Immobilisation déjà amortie : sa base ne peut plus changer';
  end if;
  return new;
end;
$$;
create trigger immobilisations_garde before update on public.immobilisations
  for each row execute function public.immobilisations_garde();

-- Dépense sur un compte d'immobilisation → fiche d'immobilisation (durée par défaut selon la nature)
create or replace function public.depenses_immobilisation()
returns trigger language plpgsql as $$
begin
  if new.compte like '2%' and new.montant_ht > 0 then
    insert into public.immobilisations (entreprise_id, depense_id, libelle, compte, valeur_ht, mise_en_service, duree_mois)
    values (new.entreprise_id, new.id, trim(new.fournisseur || ' ' || new.libelle), new.compte, new.montant_ht, new.date_depense,
            case new.compte when '218300' then 36 when '205000' then 12 when '218400' then 120 when '218200' then 60 else 60 end);
  end if;
  return new;
end;
$$;
create trigger depenses_immobilisation after insert on public.depenses
  for each row execute function public.depenses_immobilisation();

-- Enregistrement des dotations d'un exercice (montants calculés par l'application, contrôlés ici)
create or replace function public.enregistrer_dotations(p_entreprise uuid, p_fin date, p_lignes jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare l jsonb; i public.immobilisations; v_deja numeric; v_od uuid; v_n integer := 0; v_montant numeric;
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  for l in select * from jsonb_array_elements(p_lignes) loop
    select * into i from public.immobilisations where id = (l->>'immobilisation_id')::uuid and entreprise_id = p_entreprise for update;
    if not found then raise exception 'Immobilisation introuvable'; end if;
    v_montant := round((l->>'montant')::numeric, 2);
    if v_montant <= 0 then continue; end if;
    if exists (select 1 from public.dotations where immobilisation_id = i.id and exercice_fin = p_fin) then
      raise exception 'Dotation déjà enregistrée pour « % » sur cet exercice', i.libelle;
    end if;
    select coalesce(sum(montant), 0) into v_deja from public.dotations where immobilisation_id = i.id;
    if v_deja + v_montant > i.valeur_ht + 0.01 then
      raise exception 'Dotation excessive pour « % » (déjà % sur %)', i.libelle, v_deja, i.valeur_ht;
    end if;
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (p_entreprise, p_fin, 'OD', 'Dotation aux amortissements — ' || left(i.libelle, 120), '681100',
            '28' || substr(i.compte, 2, 4), v_montant, 'AMO-' || to_char(p_fin, 'YYYY'))
    returning id into v_od;
    insert into public.dotations (entreprise_id, immobilisation_id, exercice_fin, montant, od_id)
    values (p_entreprise, i.id, p_fin, v_montant, v_od);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.enregistrer_dotations(uuid, date, jsonb) from public, anon;
grant execute on function public.enregistrer_dotations(uuid, date, jsonb) to authenticated;

-- Annulation (exercice non clôturé) : supprime les OD de dotation et leurs lignes
create or replace function public.annuler_dotations(p_entreprise uuid, p_fin date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  delete from public.ecritures_od where entreprise_id = p_entreprise and piece_ref = 'AMO-' || to_char(p_fin, 'YYYY')
    and id in (select od_id from public.dotations where entreprise_id = p_entreprise and exercice_fin = p_fin);
end;
$$;
revoke all on function public.annuler_dotations(uuid, date) from public, anon;
grant execute on function public.annuler_dotations(uuid, date) to authenticated;
