\set QUIET on
-- Avoirs et reste dû (migration 0019) : une facture annulée par avoir n'est plus relancée
-- ni encaissable ; un avoir partiel réduit d'autant le reste dû.
insert into auth.users values ('13013013-1301-1301-1301-130130130130','avoir-reste@x.fr');
set role authenticated;
set request.jwt.claim.sub = '13013013-1301-1301-1301-130130130130';
select creer_entreprise('Avoirs Reste Dû','552032534') as eid \gset
insert into clients(entreprise_id, nom, email) values (:'eid','ACME','compta@acme.fr') returning id as cid \gset
-- Facture 1 : 1 200 TTC, échue depuis 20 jours
insert into factures(entreprise_id, client_id, date_echeance, lignes) values (:'eid', :'cid', current_date - 20, '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as f1 \gset
select numero from emettre_facture(:'f1', current_date - 40);
-- Facture 2 : 1 200 TTC, échue depuis 20 jours
insert into factures(entreprise_id, client_id, date_echeance, lignes) values (:'eid', :'cid', current_date - 20, '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as f2 \gset
select numero from emettre_facture(:'f2', current_date - 40);
select count(*) as a_relancer_avant from relances_a_faire(:'eid');
-- Facture 1 entièrement annulée par avoir
select creer_avoir(:'f1') as a1 \gset
select numero from emettre_facture(:'a1');
-- Facture 2 : avoir partiel de 600 TTC
select creer_avoir(:'f2') as a2 \gset
update factures set lignes = '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":500,"taux_tva":20}]' where id = :'a2';
select numero from emettre_facture(:'a2');
-- Seule la facture 2 reste à relancer, pour 600 TTC
select numero, reste, niveau from relances_a_faire(:'eid');
select avoirs_emis(:'f1') as avoirs_f1, avoirs_emis(:'f2') as avoirs_f2;
-- Encaissement sur la facture annulée : refusé
insert into paiements(entreprise_id, facture_id, montant) values (:'eid', :'f1', 1);
-- Encaissement au-delà du reste dû de la facture 2 (600) : refusé ; le solde exact passe
insert into paiements(entreprise_id, facture_id, montant) values (:'eid', :'f2', 700);
insert into paiements(entreprise_id, facture_id, montant) values (:'eid', :'f2', 600) returning id as p2 \gset
select count(*) as a_relancer_apres from relances_a_faire(:'eid');
-- Encaissement antérieur à l'avoir : modifiable à la baisse, pas à la hausse
update paiements set montant = 500 where id = :'p2';
update paiements set montant = 650 where id = :'p2';
