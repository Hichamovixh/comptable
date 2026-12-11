\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','i@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom, email) values (:'eid','ACME','compta@acme.fr') returning id as cid \gset
insert into modeles_recurrents(entreprise_id, client_id, nom, objet, lignes, frequence, jour, prochaine_date, envoyer_auto)
values (:'eid', :'cid', 'Infogérance', 'Infogérance M365 — {periode}',
 '[{"designation":"Maintenance {periode}","quantite":1,"unite":"mois","prix_unitaire_ht":300,"taux_tva":20}]',
 'mensuel', 5, (date_trunc('month', current_date) - interval '2 months')::date + 4, true) returning id as mid \gset
select total_ttc as modele_ttc from modeles_recurrents;
-- un utilisateur ne peut pas appeler les fonctions internes
select _generer_factures_recurrentes();
select _emettre_facture(gen_random_uuid(), current_date);
reset role; set role service_role;
select count(*) as generees_1er_passage, sum(emise::int) as emises, sum(envoyer::int) as a_envoyer from _generer_factures_recurrentes(current_date);
select count(*) as generees_2e_passage from _generer_factures_recurrentes(current_date);
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select numero, objet, lignes->0->>'designation' as ligne, date_prestation, statut from factures order by numero;
select nb_generees, prochaine_date > current_date as date_avancee, derniere_erreur from modeles_recurrents;
select generer_modele_maintenant(:'mid') is not null as gen_manuelle;
select count(*) as total_factures from factures;
-- relances : rendre la 1re facture échue depuis 20 jours
reset role;
select set_config('compta.emission','on',false);
alter table factures disable trigger factures_garde;
update factures set date_echeance = current_date - 20 where numero like 'FA-%-0001';
alter table factures enable trigger factures_garde;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select numero, jours_retard, niveau, email from relances_a_faire(:'eid');
select fa.id as fid1 from factures fa where numero like 'FA-%-0001' \gset
select enregistrer_relance(:'fid1', 2::smallint, 'messagerie', 'compta@acme.fr');
select count(*) as reste_a_relancer from relances_a_faire(:'eid');
update entreprises set relances_auto = true where id = :'eid';
select relances_auto from entreprises;
reset role; set role service_role;
select count(*) as relances_auto_dues from _relances_auto_dues(current_date);
reset role; set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as modeles_intrus from modeles_recurrents;
select generer_modele_maintenant(:'mid');
select emettre_facture(:'fid1');
