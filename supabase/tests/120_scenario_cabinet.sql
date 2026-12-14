\set QUIET on
-- Espace cabinet : cabinet_synthese() ne renvoie que les entreprises de l'utilisateur,
-- avec des indicateurs cohérents ; justificatif joignable après clôture mais non remplaçable.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','cabinet@x.fr');
set role authenticated;
-- A : deux entreprises (E1 suivie par le cabinet, E2 non)
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('Alpha Conseil','552032534') as e1 \gset
select creer_entreprise('Alpha Immo','732829320') as e2 \gset
update entreprises set debut_exercice = '2025-01-01', fin_exercice = '2025-12-31', regime_tva = 'reel_normal' where id in (:'e1', :'e2');
insert into invitations(entreprise_id,email,role) values (:'e1','cabinet@x.fr','comptable');
-- E1 : exercice 2025 clôturé, activité 2026
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement)
  values (:'e1','Papeterie','606400',100,20,'2025-03-01','2025-03-01') returning id as d2025 \gset
select cloturer_exercice(:'e1', '2025-01-01', '2025-12-31') is not null as cloture_2025;
insert into clients(entreprise_id, nom) values (:'e1','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes)
  values (:'e1', :'cid', '[{"designation":"Audit","quantite":2,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]') returning id as fid \gset
select numero is not null as emise from emettre_facture(:'fid', '2026-03-02');
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'e1', :'fid', 1200, '2026-03-10');
insert into factures(entreprise_id, client_id, lignes)
  values (:'e1', :'cid', '[{"designation":"Brouillon","quantite":1,"unite":"u","prix_unitaire_ht":50,"taux_tva":20}]');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement)
  values (:'e1','OVH','626000',300,60,'2026-03-05','2026-03-05') returning id as d2026 \gset
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte)
  values (:'e1','2026-03-12','PRLV INCONNU',-42,'x1');
-- B : une entreprise, en franchise, suivie par le cabinet
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','443061841') as e3 \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31', regime_tva = 'franchise' where id = :'e3';
insert into invitations(entreprise_id,email,role) values (:'e3','cabinet@x.fr','comptable');
select verifier((select array_agg(raison_sociale) from cabinet_synthese('2026-03-15')) = array['Bêta Studio'],
  'B ne voit que son entreprise');

-- Cabinet : accepte les deux invitations
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 2, 'invitations du cabinet');
select verifier((select array_agg(entreprise_id order by raison_sociale) from cabinet_synthese('2026-03-15')) = array[:'e1', :'e3']::uuid[],
  'le cabinet voit exactement ses deux clients');
select verifier(not exists (select 1 from cabinet_synthese('2026-03-15') where entreprise_id = :'e2'),
  'entreprise non partagée invisible');
select verifier((select role = 'comptable' and exercice_debut = '2026-01-01' and exercice_fin = '2026-12-31'
                   and ca_ht = 1000 and resultat = 700 and factures_brouillon = 1 and operations_a_traiter = 1
                   and depenses_sans_justificatif = 2
                   and tva_debut = '2026-03-01' and tva_fin = '2026-03-31' and tva_collectee = 200 and tva_deductible = 60
                   and precedent_debut = '2025-01-01' and precedent_fin = '2025-12-31' and derniere_cloture = '2025-12-31'
                   and derniere_activite is not null and abonnement_valide
                 from cabinet_synthese('2026-03-15') where entreprise_id = :'e1'),
  'indicateurs de Alpha Conseil');
select verifier((select tva_collectee is null and tva_debut is null and precedent_fin is null and derniere_cloture is null
                   and ca_ht = 0 and operations_a_traiter = 0
                 from cabinet_synthese('2026-03-15') where entreprise_id = :'e3'),
  'indicateurs de Bêta Studio (franchise, premier exercice)');
-- exercice courant décalé automatiquement les années suivantes
select verifier((select exercice_debut = '2028-01-01' and precedent_fin = '2027-12-31'
                 from cabinet_synthese('2028-01-01') where entreprise_id = :'e1'), 'exercice décalé');
-- lecture seule : le cabinet ne joint pas de justificatif (RLS, aucune ligne modifiée)
update depenses set justificatif_path = :'e1' || '/2026/pirate.pdf' where id = :'d2026';
select verifier((select justificatif_path is null from depenses where id = :'d2026'), 'comptable en lecture seule');

-- A : entreprises A uniquement
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier((select count(*) = 2 and bool_and(role = 'proprietaire') and bool_and(entreprise_id <> :'e3')
                 from cabinet_synthese('2026-03-15')), 'A voit ses deux entreprises seulement');
-- justificatif joint après la clôture : permis une fois, puis ni remplacé ni retiré
update depenses set justificatif_path = :'e1' || '/2026/ticket.pdf' where id = :'d2025';
select verifier((select justificatif_path is not null from depenses where id = :'d2025'), 'justificatif joint après clôture');
update depenses set justificatif_path = :'e1' || '/2026/autre.pdf' where id = :'d2025';
update depenses set justificatif_path = null where id = :'d2025';
-- période ouverte : remplacement toujours possible
update depenses set justificatif_path = :'e1' || '/2026/a.pdf' where id = :'d2026';
update depenses set justificatif_path = :'e1' || '/2026/b.pdf' where id = :'d2026';
select verifier((select justificatif_path like '%/b.pdf' from depenses where id = :'d2026'), 'remplacement en période ouverte');
select verifier((select depenses_sans_justificatif = 0 from cabinet_synthese('2026-03-15') where entreprise_id = :'e1'),
  'justificatifs comptés');

-- anonyme : refusé ; sans session : aucune ligne
reset role; set role anon;
select * from cabinet_synthese();
reset role; set role authenticated;
set request.jwt.claim.sub = '';
select verifier((select count(*) = 0 from cabinet_synthese()), 'sans session : aucune entreprise');
