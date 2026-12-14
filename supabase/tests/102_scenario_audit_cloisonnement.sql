\set QUIET on
-- Références croisées entre entreprises (clés étrangères valides, mais d'une autre entreprise)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','v@x.fr');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Victime','552032534') as vid \gset
insert into clients(entreprise_id, nom, email) values (:'vid','Client secret','secret@v.fr') returning id as vcid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'vid', :'vcid', '[{"designation":"V","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as vfid \gset
select numero from emettre_facture(:'vfid');
insert into paiements(entreprise_id, facture_id, montant) values (:'vid', :'vfid', 10) returning id as vpid \gset
insert into vehicules(entreprise_id, nom, puissance_cv) values (:'vid', 'Clio', 4) returning id as vvid \gset
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('Attaquant','552032534') as eid \gset
select creer_entreprise('Filiale','552032534') as e2 \gset
insert into clients(entreprise_id, nom) values (:'eid','Mon client') returning id as cid \gset
-- client d'une autre entreprise : facture (instantané à l'émission), devis, modèle récurrent
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'vcid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]');
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'vcid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]');
insert into modeles_recurrents(entreprise_id, client_id, prochaine_date, lignes) values (:'eid', :'vcid', current_date, '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]');
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
update factures set client_id = :'vcid' where id = :'fid';
-- avoir rattaché à la facture d'une autre entreprise
insert into factures(entreprise_id, client_id, type, facture_origine_id, lignes) values (:'eid', :'cid', 'avoir', :'vfid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]');
-- lien public vers la facture d'une autre entreprise
insert into partages(entreprise_id, type, document_id, jeton) values (:'eid', 'facture', :'vfid', 'jetonchoisiparlattaquant0123456789');
-- véhicule, relance, rapprochement bancaire d'une autre entreprise
insert into trajets(entreprise_id, vehicule_id, date_trajet, motif, km) values (:'eid', :'vvid', current_date, 'Client', 10);
insert into relances(entreprise_id, facture_id, niveau) values (:'eid', :'vfid', 1);
insert into operations_bancaires(entreprise_id, date_operation, montant, empreinte) values (:'eid', current_date, 10, 'h1') returning id as oid \gset
update operations_bancaires set statut = 'rapprochee', paiement_id = :'vpid' where id = :'oid';
-- changement d'entreprise (membre des deux) : contournerait le verrouillage de période
insert into depenses(entreprise_id, fournisseur, compte, montant_ht) values (:'eid', 'OVH', '651000', 10) returning id as did \gset
update depenses set entreprise_id = :'e2' where id = :'did';
-- usages légitimes inchangés
select numero is not null as emise from emettre_facture(:'fid');
select creer_avoir(:'fid') is not null as avoir_ok;
