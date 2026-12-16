\set QUIET on
-- Assistant de démarrage (etat_demarrage, demarrage_masque) et santé (version_schema) :
-- compteurs exacts, masquage personnel, isolement, fonctions internes inaccessibles aux rôles d'API.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant execute on function public.verifier(boolean, text) to anon;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','cabinet@x.fr');

-- Santé : version lisible sans connexion, fonctions internes fermées
set role anon;
select verifier(version_schema() = 22, 'version du schéma lisible par anon');
select _cle_nom('x');
select _siren_valide('552032534');
select etat_demarrage('00000000-0000-0000-0000-000000000000', '2026-01-01');
select count(*) from demarrage_masque;
reset role;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier(version_schema() = 22, 'version du schéma lisible par authenticated');
select _cle_nom('x');
select _champ('{}'::jsonb, 'x', 1);
select _ligne('{}'::jsonb, 1);
select _compte_reprise('512900');
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'ea';
select verifier((select clients = 0 and articles = 0 and factures_emises = 0 and operations_bancaires = 0
                   and not expert_comptable and not reprise_balance and not historique and not masque
                 from etat_demarrage(:'ea', '2026-01-01')), 'entreprise neuve');

insert into clients(entreprise_id, nom) values (:'ea','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes)
  values (:'ea', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]') returning id as fid \gset
select numero is not null as emise from emettre_facture(:'fid', '2026-03-02');
insert into factures(entreprise_id, client_id, lignes)
  values (:'ea', :'cid', '[{"designation":"Brouillon","quantite":1,"unite":"u","prix_unitaire_ht":50,"taux_tva":20}]');
select memoriser_articles(:'ea', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]');
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values (:'ea','2026-03-12','VIR ACME',600,'x1');
insert into invitations(entreprise_id,email,role) values (:'ea','cabinet@x.fr','comptable');
select verifier(importer_balance_ouverture(:'ea', '2026-01-01',
  '[{"compte":"512000","debit":100,"credit":0},{"compte":"101300","debit":0,"credit":100}]'::jsonb) is not null, 'reprise');
select verifier((select clients = 1 and articles = 1 and factures_emises = 1 and operations_bancaires = 1
                   and expert_comptable and reprise_balance and not historique
                 from etat_demarrage(:'ea', '2026-01-01')), 'compteurs après démarrage (brouillon non compté)');
-- Une dépense de 2025 : historique déjà présent dans l'application
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense) values (:'ea','OVH','626000',10,2,'2025-12-01');
select verifier((select historique from etat_demarrage(:'ea', '2026-01-01')), 'historique détecté');

-- Masquage personnel
insert into demarrage_masque(entreprise_id) values (:'ea');
select verifier((select masque from etat_demarrage(:'ea', '2026-01-01')), 'assistant masqué');

-- Le comptable : invitation acceptée, son propre masquage, ne peut pas masquer pour un autre
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'cabinet invité');
select verifier((select not masque and expert_comptable from etat_demarrage(:'ea', '2026-01-01')), 'masquage propre à chaque utilisateur');
select verifier((select count(*) from demarrage_masque) = 0, 'ne voit pas le masquage des autres');
insert into demarrage_masque(entreprise_id, user_id) values (:'ea', '11111111-1111-1111-1111-111111111111');

-- Isolement : B ne lit rien de A
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier(not exists (select 1 from etat_demarrage(:'ea', '2026-01-01')), 'B ne lit pas les compteurs de A');
insert into demarrage_masque(entreprise_id) values (:'ea');
delete from demarrage_masque;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier((select count(*) from demarrage_masque) = 1, 'masquage de A intact');
