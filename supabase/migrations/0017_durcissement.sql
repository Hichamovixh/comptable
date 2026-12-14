-- =====================================================================
-- Durcissement avant ouverture au public
-- Chaque section a son scénario de contrôle (supabase/tests/113_… et suivants).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Archive Factur-X inaltérable : l'exemplaire archivé est généré ET
--    déposé par le serveur (clé secrète), jamais par l'utilisateur.
--    Avant : tout membre pouvait déposer un PDF de son choix dans le bucket
--    « factures » puis l'enregistrer comme archive d'une facture émise.
--    Scénario : 113_scenario_archive_serveur.sql
-- ---------------------------------------------------------------------

-- Plus d'écriture directe des utilisateurs dans le bucket (la lecture reste
-- ouverte à tous les membres, expert-comptable compris).
drop policy if exists factures_archive_ajout on storage.objects;

-- Le chemin d'archive n'est plus modifiable par les rôles clients : seule la
-- fonction interne _enregistrer_archive_facturx (service_role) l'écrit, une fois.
create or replace function public.factures_garde()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.statut <> 'brouillon' or new.numero is not null or new.facturx_path is not null then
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
    if old.facturx_path is not null and new.facturx_path is distinct from old.facturx_path then
      raise exception 'Archive Factur-X déjà enregistrée pour %', old.numero;
    end if;
    if new.facturx_path is distinct from old.facturx_path and current_user in ('authenticated', 'anon') then
      raise exception 'Archive Factur-X : enregistrée uniquement par le serveur';
    end if;
    if (to_jsonb(new) - 'derniere_relance' - 'facturx_path') = (to_jsonb(old) - 'derniere_relance' - 'facturx_path') then
      return new;
    end if;
    raise exception 'Facture % émise : modification interdite, faites un avoir', old.numero;
  end if;
  if new.facturx_path is not null then
    raise exception 'Un brouillon n''a pas d''archive Factur-X';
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

-- Enregistre (une seule fois) le chemin de l'exemplaire déposé par le serveur.
-- Renvoie le chemin effectivement retenu : celui d'un appel concurrent s'il
-- a été plus rapide (le serveur supprime alors son propre dépôt).
create or replace function public._enregistrer_archive_facturx(p_facture uuid, p_chemin text)
returns text language plpgsql security definer set search_path = public as $$
declare f public.factures;
begin
  select * into f from public.factures where id = p_facture for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if f.statut <> 'emise' then raise exception 'Archive Factur-X : facture non émise'; end if;
  if f.facturx_path is not null then return f.facturx_path; end if;
  if p_chemin is null or p_chemin not like f.entreprise_id::text || '/%.pdf' or p_chemin like '%..%' then
    raise exception 'Chemin d''archive invalide';
  end if;
  update public.factures set facturx_path = p_chemin where id = f.id;
  return p_chemin;
end;
$$;
revoke all on function public._enregistrer_archive_facturx(uuid, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._enregistrer_archive_facturx(uuid, text) to service_role';
  end if;
end $$;
