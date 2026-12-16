\set QUIET on
-- Import CSV des clients (importer_clients) : création, doublons (SIREN puis nom normalisé, homonymes),
-- mise à jour au choix, transaction annulée sur la moindre erreur, plafond, isolement entre entreprises,
-- expert-comptable en lecture seule refusé.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','cabinet@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
insert into invitations(entreprise_id,email,role) values (:'ea','cabinet@x.fr','comptable');
insert into clients(entreprise_id, nom, siren, email) values (:'ea','Société Générale S.A.','','ancien@sg.fr');

-- 1. Création avec dédoublonnage : nom normalisé existant ignoré, SIREN déjà vu dans l'import ignoré
select verifier(importer_clients(:'ea', '[
  {"ligne":2,"nom":"ACME","siren":"443061841","email":"Compta@Acme.fr","pays":"France","regime_tva":"france","est_professionnel":true},
  {"ligne":3,"nom":"  SOCIETE   GENERALE s.a ","siren":"","ville":"Paris"},
  {"ligne":4,"nom":"Acmé Groupe","siren":"443061841"},
  {"ligne":5,"nom":"Jean Martin","est_professionnel":false},
  {"ligne":6,"nom":"Dupont","siren":"732829320","pays":"Belgique","regime_tva":"ue_services"}
]'::jsonb, false) = '{"crees":3,"mis_a_jour":0,"ignores":2}'::jsonb, 'import initial');
select verifier((select count(*) from clients where entreprise_id = :'ea') = 4, '4 clients');
select verifier((select email = 'compta@acme.fr' and code ~ '^C[0-9]{5}$' and regime_tva = 'france' from clients where siren = '443061841'),
  'email en minuscules, code client attribué');
select verifier((select not est_professionnel from clients where nom = 'Jean Martin'), 'particulier');
select verifier((select regime_tva = 'ue_services' and pays = 'Belgique' from clients where nom = 'Dupont'), 'régime UE');
select verifier((select ville = '' and email = 'ancien@sg.fr' from clients where nom = 'Société Générale S.A.'), 'doublon ignoré : client inchangé');

-- 2. Mise à jour : champs non vides du fichier seulement ; homonyme avec un autre SIREN créé à part
select verifier(importer_clients(:'ea', '[
  {"ligne":2,"nom":"SOCIÉTÉ GÉNÉRALE S.A.","ville":"Paris","email":""},
  {"ligne":3,"nom":"ACME SAS","siren":"443061841","telephone":"0102030405"},
  {"ligne":4,"nom":"Dupont","siren":"552100554"}
]'::jsonb, true) = '{"crees":1,"mis_a_jour":2,"ignores":0}'::jsonb, 'import avec mise à jour');
select verifier((select ville = 'Paris' and email = 'ancien@sg.fr' and nom = 'SOCIÉTÉ GÉNÉRALE S.A.' from clients where nom ilike 'soci%'),
  'mise à jour sans effacer');
select verifier((select nom = 'ACME SAS' and telephone = '0102030405' and email = 'compta@acme.fr' from clients where siren = '443061841'),
  'mise à jour par SIREN');
select verifier((select count(*) from clients where nom = 'Dupont') = 2, 'homonymes de SIREN différents');

-- 3. Transaction annulée : une ligne invalide (ligne 3) annule les précédentes
select importer_clients(:'ea', '[{"ligne":2,"nom":"Nouveau valide"},{"ligne":3,"nom":"Faux","siren":"552032535"}]'::jsonb);
select verifier(not exists (select 1 from clients where nom = 'Nouveau valide'), 'rien importé après erreur');
select importer_clients(:'ea', '[{"ligne":7,"nom":"   "}]'::jsonb);
select importer_clients(:'ea', '[{"ligne":8,"nom":"Mail","email":"pas-un-email"}]'::jsonb);
select importer_clients(:'ea', '[{"ligne":9,"nom":"TVA","tva_intra":"F1"}]'::jsonb);
select importer_clients(:'ea', '[]'::jsonb);
select importer_clients(:'ea', '{"nom":"pas une liste"}'::jsonb);
select importer_clients(:'ea', (select jsonb_agg(jsonb_build_object('nom', 'C' || g)) from generate_series(1, 2001) g));
select verifier((select count(*) from clients where entreprise_id = :'ea') = 5, 'toujours 5 clients');

-- 4. Isolement : B ne peut ni importer chez A ni voir ses clients
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
select importer_clients(:'ea', '[{"nom":"Intrus"}]'::jsonb);
select verifier(importer_clients(:'eb', '[{"nom":"ACME","siren":"443061841"}]'::jsonb) = '{"crees":1,"mis_a_jour":0,"ignores":0}'::jsonb,
  'doublon recherché dans sa propre entreprise seulement');
select verifier((select count(*) from clients) = 1, 'B ne voit que son client');

-- 5. Expert-comptable : lecture seule, import refusé
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'cabinet invité');
select importer_clients(:'ea', '[{"nom":"Par le comptable"}]'::jsonb);

-- 6. Anonyme : aucun droit
reset role;
set role anon;
select importer_clients(:'ea', '[{"nom":"Anonyme"}]'::jsonb);
reset role;
select verifier((select count(*) from clients where entreprise_id = :'ea') = 5, 'aucun client ajouté par les tiers');
