\set QUIET on
-- Dates au fuseau de Paris côté base, quel que soit le fuseau de la session (0021, section 3).
-- Les sessions à UTC+14 et UTC-12 encadrent Paris : à toute heure, l'une d'elles n'a pas la date de Paris.
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
create function public.jour_paris() returns date language sql as $$ select (now() at time zone 'Europe/Paris')::date $$;
grant execute on function public.verifier(boolean, text) to authenticated;
-- Paramétrage : chaque fonction qui lit la date du jour s'exécute à Paris
do $$
declare f text;
begin
  foreach f in array array['abonnement_valide', '_emettre_facture', 'emettre_facture', '_generer_occurrence', '_generer_factures_recurrentes',
                           'generer_modele_maintenant', 'relances_a_faire', 'enregistrer_relance', '_relances_auto_dues',
                           '_enregistrer_relance_auto', 'cloturer_exercice', 'repondre_devis_public', 'cabinet_synthese'] loop
    perform verifier(exists (select 1 from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace
                             and 'TimeZone=Europe/Paris' = any(p.proconfig)), 'fuseau de Paris pour ' || f);
  end loop;
end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom, email) values (:'eid','ACME','c@acme.fr') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes, date_echeance) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]', current_date - 40) returning id as fid \gset
select numero from emettre_facture(:'fid', current_date - 50) \gset
reset role;
select set_config('test.fid', :'fid', false) as a, set_config('test.eid', :'eid', false) as b \gset
grant execute on function public.jour_paris() to authenticated;
set role authenticated;
set timezone = 'Etc/GMT-14';
do $$ begin
  perform verifier((select jours_retard from relances_a_faire(current_setting('test.eid')::uuid))
                   = jour_paris() - (select date_echeance from factures where id = current_setting('test.fid')::uuid), 'retard (UTC+14)');
  perform enregistrer_relance(current_setting('test.fid')::uuid, 2::smallint, 'manuel', 'téléphone');
  perform verifier((select derniere_relance from factures where id = current_setting('test.fid')::uuid) = jour_paris(), 'dernière relance (UTC+14)');
  perform verifier((select derniere_relance from relances_a_faire(current_setting('test.eid')::uuid, jour_paris() + 30)) = jour_paris(), 'relance envoyée le (UTC+14)');
end $$;
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva) values (:'eid', 'Fuseau +14', '606400', 10, 2);
set timezone = 'Etc/GMT+12';
do $$ begin
  perform verifier((select jours_retard from relances_a_faire(current_setting('test.eid')::uuid, jour_paris() + 30))
                   = jour_paris() + 30 - (select date_echeance from factures where id = current_setting('test.fid')::uuid), 'retard explicite');
  perform enregistrer_relance(current_setting('test.fid')::uuid, 3::smallint, 'manuel', 'courrier');
  perform verifier((select derniere_relance from factures where id = current_setting('test.fid')::uuid) = jour_paris(), 'dernière relance (UTC-12)');
end $$;
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva) values (:'eid', 'Fuseau -12', '606400', 10, 2);
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]');
do $$ begin
  perform verifier((select bool_and(date_depense = jour_paris()) from depenses), 'date de dépense par défaut');
  perform verifier((select bool_and(date_devis = jour_paris()) from devis), 'date de devis par défaut');
end $$;
reset timezone;
-- Clôture : l'exercice qui se termine aujourd'hui (date de Paris) n'est pas terminé
do $$ begin
  begin
    perform cloturer_exercice(current_setting('test.eid')::uuid, jour_paris() - 364, jour_paris());
    raise exception 'clôture acceptée';
  exception when others then
    if sqlerrm not like 'L''exercice n''est pas terminé%' then raise exception 'ÉCHEC : %', sqlerrm; end if;
  end;
end $$;
reset role;
