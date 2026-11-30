-- =====================================================================
-- Catalogue de prestations mémorisé automatiquement depuis les devis/factures
-- =====================================================================

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  cle text not null,
  designation text not null check (length(trim(designation)) > 0),
  unite text not null default '',
  prix_unitaire_ht numeric(14,2) not null default 0,
  taux_tva numeric(4,1) not null default 20 check (taux_tva in (0, 2.1, 5.5, 10, 20)),
  utilisations integer not null default 1,
  dernier_usage timestamptz not null default now(),
  unique (entreprise_id, cle)
);
create index articles_entreprise_idx on public.articles(entreprise_id, utilisations desc);

alter table public.articles enable row level security;
create policy articles_lecture on public.articles for select to authenticated using (public.a_acces(entreprise_id));
create policy articles_ajout on public.articles for insert to authenticated with check (public.a_acces(entreprise_id, true));
create policy articles_maj on public.articles for update to authenticated
  using (public.a_acces(entreprise_id, true)) with check (public.a_acces(entreprise_id, true));
create policy articles_suppression on public.articles for delete to authenticated using (public.a_acces(entreprise_id, true));

-- Mémorise les lignes (hors remises négatives) : dernier prix retenu, compteur d'usage
create or replace function public.memoriser_articles(p_entreprise uuid, p_lignes jsonb)
returns integer language plpgsql security invoker set search_path = public as $$
declare v_n integer;
begin
  if not public.a_acces(p_entreprise, true) then return 0; end if;
  insert into public.articles as a (entreprise_id, cle, designation, unite, prix_unitaire_ht, taux_tva)
  select distinct on (lower(trim(e->>'designation')))
         p_entreprise, left(lower(trim(e->>'designation')), 200), left(trim(e->>'designation'), 500),
         left(coalesce(e->>'unite', ''), 20), (e->>'prix_unitaire_ht')::numeric, (e->>'taux_tva')::numeric
  from jsonb_array_elements(p_lignes) e
  where coalesce(trim(e->>'designation'), '') <> '' and (e->>'prix_unitaire_ht')::numeric >= 0
  on conflict (entreprise_id, cle) do update set
    designation = excluded.designation,
    unite = excluded.unite,
    prix_unitaire_ht = excluded.prix_unitaire_ht,
    taux_tva = excluded.taux_tva,
    utilisations = a.utilisations + 1,
    dernier_usage = now();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.memoriser_articles(uuid, jsonb) from public, anon;
grant execute on function public.memoriser_articles(uuid, jsonb) to authenticated;

-- Reprise des derniers éléments facturés à un client (facture la plus récente, sinon devis)
create or replace function public.dernieres_lignes_client(p_client uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(
    (select lignes from public.factures where client_id = p_client and type = 'facture'
      order by coalesce(date_emission, created_at::date) desc, created_at desc limit 1),
    (select lignes from public.devis where client_id = p_client order by date_devis desc, created_at desc limit 1),
    '[]'::jsonb);
$$;
grant execute on function public.dernieres_lignes_client(uuid) to authenticated;
