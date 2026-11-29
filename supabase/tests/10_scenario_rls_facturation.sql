-- Scénario : numérotation, immutabilité, encaissements, RLS (propriétaire / comptable / intrus). Erreurs attendues = garde-fous OK.
\set ON_ERROR_STOP 0
\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','compta@x.fr'),('33333333-3333-3333-3333-333333333333','intrus@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','123456789') as eid \gset
insert into entreprises(raison_sociale, siren) values ('Pirate','111111111');
update entreprises set plan='cabinet', essai_fin='2099-01-01', capital=1000 where id=:'eid';
select plan, essai_fin > current_date + 100 as triche, capital from entreprises;
insert into invitations(entreprise_id,email,role) values (:'eid','compta@x.fr','comptable');
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning code;
insert into devis(entreprise_id, client_id, lignes) select :'eid', id, '[{"designation":"Audit","quantite":2,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]' from clients returning numero, total_ttc;
select convertir_devis(id) as fid from devis \gset
select numero from emettre_facture(:'fid', current_date);
update factures set derniere_relance=current_date where id=:'fid';
update factures set objet='x' where id=:'fid';
insert into paiements(entreprise_id, facture_id, montant) values (:'eid', :'fid', 560);
select dupliquer_facture(:'fid') is not null as dup;
select * from soldes(:'eid', '2000-01-01','2100-01-01');
select * from synthese_tva(:'eid', '2000-01-01','2100-01-01');
-- comptable
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select accepter_invitations();
select count(*) as factures_vues from factures;
insert into clients(entreprise_id, nom) values (:'eid','Hack');
update entreprises set capital=5 where id=:'eid';
select capital from entreprises;
-- intrus
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as vu_intrus from ecritures;
insert into clients(entreprise_id, nom) values (:'eid','Hack');
select prochain_numero(:'eid','facture',2026);
select * from soldes(:'eid','2000-01-01','2100-01-01');
