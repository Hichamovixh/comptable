\set QUIET on
-- Clôture avec deux comptes bancaires : à-nouveaux par compte 512xxx (580000 soldé, absent), équilibre,
-- verrouillage de la période close (compte d'un mouvement, virement daté ou supprimé dans la période),
-- archivage refusé tant que le compte a un solde.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set capital = 1000, debut_exercice = '2025-01-01', fin_exercice = '2025-12-31' where id = :'ea';
select id as principal from comptes_bancaires where entreprise_id = :'ea' and par_defaut \gset
select creer_compte_bancaire(:'ea', 'Qonto', 'Qonto', '', '') as qonto \gset

insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', '2025-01-05', 'BQ', 'Apport capital', '512000', '101300', 1000);
select virement_interne(:'principal', :'qonto', '2025-02-01', 300, 'Alimentation Qonto') as vir \gset
insert into clients(entreprise_id, nom) values (:'ea','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid', '2025-06-01');
insert into paiements(entreprise_id, facture_id, montant, date_paiement, compte_bancaire_id) values (:'ea', :'fid', 600, '2025-07-01', :'qonto') returning id as pid \gset
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement, compte_bancaire_id)
  values (:'ea','OVH','651000',100,20,'2025-03-01','2025-03-01', :'qonto') returning id as did \gset

select verifier(cloturer_exercice(:'ea', '2025-01-01', '2025-12-31') = 400, 'résultat 2025');

-- À-nouveaux au 01/01/2026 : un solde par compte bancaire
select verifier((select array_agg(compte_num || ':' || (debit - credit)::text order by compte_num) from soldes_ouverture(:'ea', '2026-01-01'))
  = array['101300:-1000.00', '120000:-400.00', '445660:20.00', '445710:-100.00', '512000:700.00', '512101:780.00'],
  'à-nouveaux par compte bancaire, 580000 soldé');
select verifier((select sum(debit) = sum(credit) from soldes_ouverture(:'ea', '2026-01-01')), 'à-nouveaux équilibrés');

-- Période close : le compte d'un mouvement ne change plus
update depenses set compte_bancaire_id = :'principal' where id = :'did';
update paiements set compte_bancaire_id = :'principal' where id = :'pid';
select verifier((select compte_bancaire_id = :'qonto' from depenses where id = :'did') and (select compte_bancaire_id = :'qonto' from paiements where id = :'pid'),
                'comptes inchangés sur la période close');
-- Ni nouveau virement, ni suppression de virement dans la période close
select virement_interne(:'qonto', :'principal', '2025-12-31', 50);
select supprimer_virement_interne(:'vir');
select verifier((select count(*) = 1 from virements_internes), 'virement de la période close conservé');
-- Exercice suivant : virement possible
select verifier(virement_interne(:'qonto', :'principal', '2026-01-10', 80) is not null, 'virement sur l''exercice ouvert');
-- Archivage refusé tant qu'un solde reste sur le compte
select archiver_compte_bancaire(:'qonto');
select verifier((select not archive from comptes_bancaires where id = :'qonto'), 'compte non archivé');

-- Réouverture puis nouvelle clôture : mêmes soldes d'ouverture
select rouvrir_exercice(:'ea');
select verifier(cloturer_exercice(:'ea', '2025-01-01', '2025-12-31') = 400, 'reclôture');
select verifier((select (debit - credit) = 780 from soldes_ouverture(:'ea', '2026-01-01') where compte_num = '512101'), 'solde Qonto repris');
