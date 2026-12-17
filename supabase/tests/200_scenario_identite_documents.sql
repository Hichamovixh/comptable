\set QUIET on
-- Réglages des documents (0026, sections 1 et 2) : administrateur seul en écriture, expert-comptable et
-- membre en lecture, autre entreprise invisible, couleur lisible, logo rangé dans le dossier de l'entreprise.
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),
  ('33333333-3333-3333-3333-333333333333','m@x.fr'),('44444444-4444-4444-4444-444444444444','autre@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant execute on function public.verifier(boolean, text) to authenticated;
-- Contraste : même calcul que contrasteSurBlanc() (src/lib/identite.ts)
select verifier(contraste_sur_blanc('#1e3a8a') = 10.36, 'contraste bleu nuit');
select verifier(contraste_sur_blanc('#ff0000') = 4.00, 'contraste rouge');
select verifier(contraste_sur_blanc('#000000') = 21.00, 'contraste noir');
select verifier(contraste_sur_blanc('rouge') is null, 'format invalide');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr'),
  (:'eid', '33333333-3333-3333-3333-333333333333', 'membre', 'm@x.fr');
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select creer_entreprise('Autre SAS','732829320') as autre \gset

-- 1) Administrateur : réglages enregistrés
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into identite_documents(entreprise_id, couleur_accent, intro_facture, escompte_taux, escompte_jours, mode_reglement)
  values (:'eid', '#1e3a8a', 'Merci pour votre confiance.', 2, 8, 'virement');
update identite_documents set conclusion_devis = 'Bon pour accord.' where entreprise_id = :'eid';
select verifier((select conclusion_devis = 'Bon pour accord.' and updated_at is not null from identite_documents where entreprise_id = :'eid'), 'mise à jour');
-- couleur trop claire (contraste < 4,5:1) : refus attendu
update identite_documents set couleur_accent = '#ffcc00' where entreprise_id = :'eid';
-- couleur au mauvais format (refus attendu)
update identite_documents set couleur_accent = 'red' where entreprise_id = :'eid';
-- escompte sans délai (refus attendu)
update identite_documents set escompte_taux = 3, escompte_jours = 0 where entreprise_id = :'eid';
-- escompte excessif (refus attendu)
update identite_documents set escompte_taux = 50, escompte_jours = 8 where entreprise_id = :'eid';
-- mode de règlement inconnu (refus attendu)
update identite_documents set mode_reglement = 'bitcoin' where entreprise_id = :'eid';
-- logo hors du dossier de l'entreprise (refus attendu)
update identite_documents set logo_chemin = :'autre' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png', logo_maj = now() where entreprise_id = :'eid';
-- logo au nom non généré par le serveur (refus attendu)
update identite_documents set logo_chemin = :'eid' || '/../logo.svg', logo_maj = now() where entreprise_id = :'eid';
-- chemin sans date de mise à jour (refus attendu)
update identite_documents set logo_chemin = :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png' where entreprise_id = :'eid';
update identite_documents set logo_chemin = :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png', logo_maj = now(),
  logo_largeur = 600, logo_hauteur = 200 where entreprise_id = :'eid';
select verifier((select logo_chemin is not null and couleur_accent = '#1e3a8a' from identite_documents where entreprise_id = :'eid'), 'logo et couleur conservés');
-- texte trop long (refus attendu)
update identite_documents set intro_devis = repeat('x', 2001) where entreprise_id = :'eid';
-- réglages d'une autre entreprise : création refusée (refus attendu), lecture et modification sans effet
insert into identite_documents(entreprise_id) values (:'autre');

-- 2) Expert-comptable : lecture seule
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) from identite_documents where entreprise_id = :'eid') = 1, 'lecture par l''expert-comptable');
update identite_documents set couleur_accent = '#9f1239' where entreprise_id = :'eid';
delete from identite_documents where entreprise_id = :'eid';
-- 3) Membre (non administrateur) : lecture seule
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier((select count(*) from identite_documents where entreprise_id = :'eid') = 1, 'lecture par un membre');
update identite_documents set couleur_accent = '#9f1239' where entreprise_id = :'eid';
-- 4) Autre entreprise : rien de visible, rien de modifiable
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier((select count(*) from identite_documents where entreprise_id = :'eid') = 0, 'cloisonnement');
update identite_documents set couleur_accent = '#9f1239' where entreprise_id = :'eid';
reset role;
select verifier((select couleur_accent = '#1e3a8a' from identite_documents where entreprise_id = :'eid'), 'aucune modification par un rôle non administrateur');
select verifier((select count(*) from identite_documents) = 1, 'aucune ligne créée pour une autre entreprise');
-- 5) Anonyme : aucun accès à la table (refus attendu)
set role anon;
select count(*) from identite_documents;
reset role;
