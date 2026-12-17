\set QUIET on
-- Comptes bancaires d'une entreprise : compte principal 512000 créé avec l'entreprise, création de comptes
-- (IBAN / BIC contrôlés, numéro 5121xx attribué automatiquement, libellé propre à l'entreprise hors du plan commun),
-- compte par défaut unique synchronisé avec l'IBAN des Paramètres, archivage et suppression encadrés,
-- réservé aux administrateurs, cloisonné entre entreprises.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','cabinet@x.fr'),
  ('44444444-4444-4444-4444-444444444444','membre@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
insert into invitations(entreprise_id,email,role) values (:'ea','cabinet@x.fr','comptable'), (:'ea','membre@x.fr','membre');

-- Compte principal créé avec l'entreprise
select verifier((select count(*) = 1 and bool_and(par_defaut and compte_num = '512000' and libelle = 'Compte principal' and not archive)
                 from comptes_bancaires where entreprise_id = :'ea'), 'compte principal 512000 par défaut');
select id as principal from comptes_bancaires where entreprise_id = :'ea' and compte_num = '512000' \gset

-- IBAN des Paramètres → compte par défaut
update entreprises set iban = 'FR7630006000011234567890189', bic = 'AGRIFRPP' where id = :'ea';
select verifier((select iban = 'FR7630006000011234567890189' and bic = 'AGRIFRPP' from comptes_bancaires where id = :'principal'),
                'IBAN des Paramètres recopié sur le compte par défaut');

-- Contrôles de saisie (rien n'est créé)
select creer_compte_bancaire(:'ea', '', 'Qonto', '', '');
select creer_compte_bancaire(:'ea', 'Qonto', 'Qonto', 'FR7630006000011234567890188', '');
select creer_compte_bancaire(:'ea', 'Qonto', 'Qonto', 'FR1420041010050500013M02606', 'QNTO');
select creer_compte_bancaire(:'ea', 'Doublon', '', 'FR76 3000 6000 0112 3456 7890 189', '');
select creer_compte_bancaire(:'ea', repeat('x', 81), '', '', '');
select verifier((select count(*) = 1 from comptes_bancaires where entreprise_id = :'ea'), 'aucun compte créé après refus');

-- Création : numéros 512101, 512102… ; IBAN normalisé ; libellé de l'entreprise absent du plan commun
select creer_compte_bancaire(:'ea', 'Qonto courant', 'Qonto', 'fr14 2004 1010 0505 0001 3m02 606', 'qntofrp1') as qonto \gset
select creer_compte_bancaire(:'ea', 'Livret A', 'La Banque Postale', 'DE89370400440532013000', 'PSSTFRPPXXX') as livret \gset
select verifier((select compte_num = '512101' and iban = 'FR1420041010050500013M02606' and bic = 'QNTOFRP1' and not par_defaut
                 from comptes_bancaires where id = :'qonto'), 'premier compte en 512101, IBAN / BIC normalisés');
select verifier((select compte_num = '512102' from comptes_bancaires where id = :'livret'), 'deuxième compte en 512102');
select verifier((select libelle = 'Banque (512101)' from plan_comptes where numero = '512101'), 'libellé générique dans le plan commun');
select verifier(not exists (select 1 from plan_comptes where libelle ilike '%qonto%' or libelle ilike '%livret%'),
                'libellé saisi jamais écrit dans le plan commun');

-- Modification
select modifier_compte_bancaire(:'qonto', 'Qonto principal', 'Qonto', 'FR1420041010050500013M02606', '');
select verifier((select libelle = 'Qonto principal' and bic = '' from comptes_bancaires where id = :'qonto'), 'modification');
select modifier_compte_bancaire(:'qonto', 'Qonto principal', 'Qonto', 'FR7630006000011234567890189', '');

-- Compte par défaut : unique, IBAN reporté dans les Paramètres
select definir_compte_bancaire_defaut(:'qonto');
select verifier((select count(*) = 1 from comptes_bancaires where entreprise_id = :'ea' and par_defaut), 'un seul compte par défaut');
select verifier((select par_defaut from comptes_bancaires where id = :'qonto'), 'Qonto par défaut');
select verifier((select iban = 'FR1420041010050500013M02606' and bic = '' from entreprises where id = :'ea'),
                'IBAN du compte par défaut reporté dans les Paramètres');
-- Paramètres → nouveau compte par défaut seulement
update entreprises set bic = 'QNTOFRP1' where id = :'ea';
select verifier((select bic = 'QNTOFRP1' from comptes_bancaires where id = :'qonto')
                and (select bic = 'AGRIFRPP' from comptes_bancaires where id = :'principal'), 'synchronisation avec le seul compte par défaut');

-- Écriture directe interdite (fonctions seulement)
insert into comptes_bancaires(entreprise_id, libelle, compte_num) values (:'ea', 'Pirate', '512000');
update comptes_bancaires set par_defaut = false where id = :'qonto';
delete from comptes_bancaires where id = :'livret';
select verifier((select par_defaut from comptes_bancaires where id = :'qonto') and exists (select 1 from comptes_bancaires where id = :'livret'),
                'aucune écriture directe');

-- Archivage : pas le compte par défaut ; pas avec un solde ; archivé = plus de nouveau mouvement
select archiver_compte_bancaire(:'qonto');
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', current_date, 'BQ', 'Apport livret', '512102', '455000', 50);
select archiver_compte_bancaire(:'livret');
select virement_interne(:'livret', :'principal', current_date, 50, 'Solde du livret') is not null as solde_vire;
select archiver_compte_bancaire(:'livret');
select verifier((select archive from comptes_bancaires where id = :'livret'), 'livret archivé');
select definir_compte_bancaire_defaut(:'livret');
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', current_date, 'BQ', 'Sur compte archivé', '512102', '455000', 10);
insert into operations_bancaires(entreprise_id, compte_bancaire_id, date_operation, libelle, montant, empreinte)
  values (:'ea', :'livret', current_date, 'VIR', 10, 'arch1');
select archiver_compte_bancaire(:'livret', false);
select verifier((select not archive from comptes_bancaires where id = :'livret'), 'réactivation');

-- Suppression : refusée avec des écritures (archiver), acceptée pour un compte jamais utilisé
select supprimer_compte_bancaire(:'livret');
select supprimer_compte_bancaire(:'qonto');
select creer_compte_bancaire(:'ea', 'Compte inutile', '', '', '') as inutile \gset
select verifier((select compte_num = '512103' from comptes_bancaires where id = :'inutile'), 'numéro suivant');
select supprimer_compte_bancaire(:'inutile');
select verifier(not exists (select 1 from comptes_bancaires where id = :'inutile'), 'compte jamais utilisé supprimé');
select creer_compte_bancaire(:'ea', 'Réutilisé', '', '', '') as reutilise \gset
select verifier((select compte_num = '512103' from comptes_bancaires where id = :'reutilise'), 'numéro libéré réattribué');

-- OD sur un 512 qui n'est pas un compte de l'entreprise : refusée
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', current_date, 'BQ', 'Compte inconnu', '512150', '455000', 10);

-- Membre non administrateur : lit, ne gère pas les comptes (mais saisit des mouvements)
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 1, 'membre invité');
select verifier((select count(*) = 4 from comptes_bancaires), 'le membre lit les comptes');
select creer_compte_bancaire(:'ea', 'Par un membre', '', '', '');
select modifier_compte_bancaire(:'qonto', 'Renommé', '', '', '');
select archiver_compte_bancaire(:'livret');
select definir_compte_bancaire_defaut(:'principal');
select verifier(virement_interne(:'principal', :'qonto', current_date, 5) is not null, 'le membre saisit un virement');

-- Expert-comptable : lecture seule
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'cabinet invité');
select verifier((select count(*) = 4 from comptes_bancaires), 'le cabinet lit les comptes');
select creer_compte_bancaire(:'ea', 'Par le cabinet', '', '', '');
select virement_interne(:'principal', :'qonto', current_date, 5);

-- Isolement entre entreprises
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
select verifier((select count(*) = 1 and bool_and(compte_num = '512000') from comptes_bancaires), 'B ne voit que son compte principal');
select id as principal_b from comptes_bancaires where entreprise_id = :'eb' \gset
select creer_compte_bancaire(:'ea', 'Intrus', '', '', '');
select modifier_compte_bancaire(:'qonto', 'Intrus', '', '', '');
select definir_compte_bancaire_defaut(:'livret');
select archiver_compte_bancaire(:'livret');
select supprimer_compte_bancaire(:'livret');
select virement_interne(:'qonto', :'principal_b', current_date, 5);
select virement_interne(:'principal_b', :'qonto', current_date, 5);
-- Mouvements de B sur un compte de A : refusés
insert into operations_bancaires(entreprise_id, compte_bancaire_id, date_operation, libelle, montant, empreinte)
  values (:'eb', :'qonto', current_date, 'VIR', 10, 'b1');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_paiement, compte_bancaire_id)
  values (:'eb', 'OVH', '651000', 10, 2, current_date, :'qonto');
-- Le premier compte créé par B reçoit aussi 512101 (numéros propres à chaque entreprise)
select creer_compte_bancaire(:'eb', 'Shine', '', '', '') as shine \gset
select verifier((select compte_num = '512101' from comptes_bancaires where id = :'shine'), 'B : 512101');

-- Anonyme
reset role;
set role anon;
select count(*) from comptes_bancaires;
select creer_compte_bancaire(:'ea', 'Anonyme', '', '', '');
