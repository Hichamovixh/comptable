-- =====================================================================
-- Factur-X : archivage de l'exemplaire original (PDF/A-3 + XML EN 16931)
-- Le fichier est écrit une seule fois, jamais remplacé ni supprimé.
-- =====================================================================

alter table public.factures add column if not exists facturx_path text;

-- Une facture émise reste figée, sauf le suivi de relance et l'enregistrement
-- (unique) du chemin d'archive Factur-X.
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

-- La duplication ne doit pas recopier l'archive
-- (dupliquer_facture et creer_avoir n'insèrent déjà que des colonnes explicites).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('factures', 'factures', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

-- Lecture pour les membres (comptable inclus) ; ajout pour les rôles en écriture ;
-- aucune politique update/delete : l'original est inaltérable.
create policy factures_archive_lecture on storage.objects for select to authenticated
  using (bucket_id = 'factures' and public.a_acces(((storage.foldername(name))[1])::uuid));
create policy factures_archive_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'factures' and public.a_acces(((storage.foldername(name))[1])::uuid, true));
