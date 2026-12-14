\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid');
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values
  (:'eid', current_date, 'VIR ACME', 1200, 'h1'), (:'eid', current_date, 'CB', -12, 'h2');
select id as o1 from operations_bancaires where empreinte = 'h1' \gset
select id as o2 from operations_bancaires where empreinte = 'h2' \gset
select rapprocher_facture(:'o1', :'fid') as pid \gset
select creer_depense_depuis_operation(:'o2', 'OVH', '651000', 20) as did \gset
-- suppression de l'encaissement / de la dépense : l'opération redevient à traiter
delete from paiements where id = :'pid';
delete from depenses where id = :'did';
select verifier((select bool_and(statut = 'a_traiter') from operations_bancaires), 'opérations restées rapprochées');
select rapprocher_facture(:'o1', :'fid') is not null as rapprochable_de_nouveau;
-- statut forcé sans contrepartie : ramené à traiter
update operations_bancaires set statut = 'rapprochee' where id = :'o2';
select verifier((select statut = 'a_traiter' from operations_bancaires where id = :'o2'), 'rapprochement sans contrepartie');
