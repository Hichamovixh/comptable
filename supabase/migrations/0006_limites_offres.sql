-- =====================================================================
-- Limites par offre : Solo = 1 utilisateur (+ expert-comptable en lecture
-- seule, sans limite). Essai et Pro : illimité.
-- =====================================================================

create or replace function public.places_restantes(p_entreprise uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when e.plan = 'solo' and e.abonnement_statut <> 'essai'
    then greatest(0, 1
      - (select count(*) from public.membres m where m.entreprise_id = e.id and m.role <> 'comptable')
      - (select count(*) from public.invitations i where i.entreprise_id = e.id and i.role <> 'comptable'))::integer
    else 1000 end
  from public.entreprises e where e.id = p_entreprise;
$$;
revoke all on function public.places_restantes(uuid) from public, anon;
grant execute on function public.places_restantes(uuid) to authenticated;

create or replace function public.limite_offre()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text; v_statut text; v_n integer;
begin
  if new.role = 'comptable' or new.role = 'proprietaire' then return new; end if;
  select plan, abonnement_statut into v_plan, v_statut from public.entreprises where id = new.entreprise_id;
  if v_plan <> 'solo' or v_statut = 'essai' then return new; end if;
  if tg_table_name = 'membres' then
    select count(*) into v_n from public.membres
      where entreprise_id = new.entreprise_id and role <> 'comptable' and user_id <> new.user_id;
  else
    select (select count(*) from public.membres where entreprise_id = new.entreprise_id and role <> 'comptable')
         + (select count(*) from public.invitations where entreprise_id = new.entreprise_id and role <> 'comptable' and id <> new.id)
      into v_n;
  end if;
  if v_n >= 1 then
    raise exception 'Offre Solo : un seul utilisateur. Passez à l''offre Pro pour inviter des collaborateurs (l''accès expert-comptable reste illimité).';
  end if;
  return new;
end;
$$;

create trigger invitations_limite_offre before insert or update on public.invitations
  for each row execute function public.limite_offre();
create trigger membres_limite_offre before insert or update of role on public.membres
  for each row execute function public.limite_offre();
