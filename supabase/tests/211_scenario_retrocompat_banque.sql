\set QUIET on
-- Rétrocompatibilité de la migration 0027 sur des données existantes : une base annexe reçoit les migrations
-- antérieures (0001 à 0022), des données d'avant (encaissements, dépenses, opérations importées et rapprochées,
-- OD, reprise de balance avec 512100, exercice clôturé), puis 0027. Tout reste sur 512000 (ou sur le 512xxx
-- de la reprise), les soldes et le journal sont identiques, la période close reste verrouillée.
-- La base annexe est supprimée à la fin.
select current_database() as base_origine, current_database() || '_retro' as base \gset
\ir 00_stub_supabase_local.sql
\set QUIET on
\ir ../migrations/0001_init.sql
\ir ../migrations/0002_facturx.sql
\ir ../migrations/0003_banque.sql
\ir ../migrations/0004_abonnements.sql
\ir ../migrations/0005_articles.sql
\ir ../migrations/0006_limites_offres.sql
\ir ../migrations/0007_partage.sql
\ir ../migrations/0008_recurrences_relances.sql
\ir ../migrations/0009_pilotage.sql
\ir ../migrations/0010_cloture.sql
\ir ../migrations/0011_acomptes.sql
\ir ../migrations/0012_trajets.sql
\ir ../migrations/0013_immobilisations.sql
\ir ../migrations/0014_tva_internationale.sql
\ir ../migrations/0015_jetons_partage_pgcrypto.sql
\ir ../migrations/0016_audit_securite.sql
\ir ../migrations/0017_durcissement.sql
\ir ../migrations/0018_cabinet.sql
\ir ../migrations/0019_avoirs_reste_du.sql
\ir ../migrations/0020_plateforme_agreee.sql
\ir ../migrations/0021_fiabilite.sql
\ir ../migrations/0022_onboarding.sql
\set QUIET on
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'), ('22222222-2222-2222-2222-222222222222','b@x.fr');

-- ---------- Données d'avant la migration ----------
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set iban = 'FR7630006000011234567890189', bic = 'AGRIFRPP', debut_exercice = '2025-01-01', fin_exercice = '2025-12-31' where id = :'ea';
select verifier((importer_balance_ouverture(:'ea', '2025-01-01',
  '[{"compte":"101300","debit":0,"credit":1500},{"compte":"512000","debit":1000,"credit":0},{"compte":"512100","debit":500,"credit":0}]'::jsonb) ->> 'ecritures')::int = 2,
  'reprise d''avant');
insert into clients(entreprise_id, nom) values (:'ea','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid', '2025-03-01');
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'ea', :'fid', 200, '2025-04-01');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement)
  values (:'ea','OVH','651000',10,2,'2025-05-01','2025-05-01') returning id as did_payee \gset
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense)
  values (:'ea','Papeterie','606400',50,10,'2025-06-01') returning id as did_ouverte \gset
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', '2025-02-01', 'BQ', 'Virement vers le livret', '512100', '512000', 100);
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values
  (:'ea', '2025-06-10', 'VIR ACME', 1000, 'r1'), (:'ea', '2025-06-11', 'CB AMAZON', -24, 'r2'), (:'ea', '2026-01-05', 'FRAIS', -3, 'r3');
select id as op1 from operations_bancaires where empreinte = 'r1' \gset
select id as op2 from operations_bancaires where empreinte = 'r2' \gset
select rapprocher_facture(:'op1', :'fid') as pid_rappro \gset
select creer_depense_depuis_operation(:'op2', 'Amazon', '606300', 20) is not null as dep;
select verifier(cloturer_exercice(:'ea', '2025-01-01', '2025-12-31') is not null, 'clôture 2025');
reset role;
create table public.avant_soldes as select entreprise_id, compte_num, sum(debit) as debit, sum(credit) as credit
  from public.ecritures group by 1, 2;
create table public.avant_journal as select entreprise_id, journal_code, piece_ref, source_id, ordre, compte_num, debit, credit
  from public.ecritures;

-- ---------- Migration 0027 ----------
\ir ../migrations/0027_comptes_bancaires.sql
\set QUIET on

-- ---------- Contrôles ----------
select verifier((select count(*) = 2 from comptes_bancaires where par_defaut and compte_num = '512000' and libelle = 'Compte principal'),
                'compte principal 512000 par défaut pour chaque entreprise');
select verifier((select iban = 'FR7630006000011234567890189' and bic = 'AGRIFRPP' from comptes_bancaires where entreprise_id = :'ea' and par_defaut),
                'IBAN des Paramètres repris sur le compte principal');
select verifier((select count(*) = 1 and bool_and(not par_defaut and not archive and libelle = 'Banque (512100)') from comptes_bancaires
                 where entreprise_id = :'ea' and compte_num = '512100'), 'compte 512100 de la reprise rattaché à l''entreprise');
select verifier((select count(*) = 0 from comptes_bancaires where entreprise_id = :'eb' and compte_num <> '512000'), 'B : compte principal seul');
select verifier((select bool_and(p.compte_bancaire_id = c.id) from paiements p join comptes_bancaires c on c.entreprise_id = p.entreprise_id and c.compte_num = '512000'),
                'encaissements existants sur 512000');
select verifier((select bool_and(o.compte_bancaire_id = c.id) and count(*) = 3 from operations_bancaires o join comptes_bancaires c on c.entreprise_id = o.entreprise_id and c.compte_num = '512000'),
                'opérations importées existantes sur 512000');
select verifier((select compte_bancaire_id is not null from depenses where id = :'did_payee')
                and (select compte_bancaire_id is null from depenses where id = :'did_ouverte'), 'dépenses payées sur 512000, non payées sans compte');
select verifier(not exists (
  (select entreprise_id, compte_num, sum(debit), sum(credit) from ecritures group by 1, 2)
  except select * from avant_soldes) and not exists (
  select * from avant_soldes except (select entreprise_id, compte_num, sum(debit), sum(credit) from ecritures group by 1, 2)),
  'soldes identiques avant / après');
select verifier(not exists (
  (select entreprise_id, journal_code, piece_ref, source_id, ordre, compte_num, debit, credit from ecritures) except select * from avant_journal)
  and (select count(*) from ecritures) = (select count(*) from avant_journal), 'journal identique ligne à ligne');
select verifier((select count(*) = 0 from pg_constraint where conrelid = 'public.operations_bancaires'::regclass
                 and pg_get_constraintdef(oid) = 'UNIQUE (entreprise_id, empreinte)'), 'anti-doublon par compte');
select verifier((select count(*) from pg_trigger where tgrelid in ('public.paiements'::regclass, 'public.depenses'::regclass, 'public.operations_bancaires'::regclass)
                 and not tgisinternal and tgenabled = 'D') = 0, 'contrôles métier réactivés');

-- Après migration : période close toujours verrouillée, nouveaux mouvements sur le bon compte
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select id as livret from comptes_bancaires where entreprise_id = :'ea' and compte_num = '512100' \gset
update depenses set compte_bancaire_id = :'livret' where id = :'did_payee';
delete from paiements where id = :'pid_rappro';
select id as op3 from operations_bancaires where empreinte = 'r3' \gset
select verifier(creer_od_depuis_operation(:'op3', '627000', 'Frais') is not null, 'rapprochement après migration');
select verifier((select compte_credit = '512000' from ecritures_od where libelle = 'Frais'), 'sur 512000');
select verifier(virement_interne(:'livret', (select id from comptes_bancaires where entreprise_id = :'ea' and par_defaut), '2026-01-10', 100) is not null,
                'virement interne depuis le compte de reprise');
select verifier((select sum(debit) = sum(credit) from ecritures where entreprise_id = :'ea'), 'journal équilibré');

-- Nettoyage de la base annexe
reset role;
\c :base_origine
drop database :"base";
