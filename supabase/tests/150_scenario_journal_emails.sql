\set QUIET on
-- Journal des emails (transport de test) : table interne, serveur uniquement (0021, section 1)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to anon, service_role;
-- Serveur (clé secrète) : écrit et relit
set role service_role;
insert into journal_emails(expediteur, destinataire, sujet, texte, pieces)
values ('HD <f@x.fr>', 'client@x.fr', 'Facture FA-2026-0001', 'Bonjour', '[{"nom":"FA-2026-0001.pdf","type":"application/pdf","taille":10,"sha256":"ab"}]');
select verifier((select count(*) from journal_emails) = 1, 'lecture par le serveur');
-- pièces : un tableau obligatoirement (refus attendu)
insert into journal_emails(expediteur, destinataire, sujet, texte, pieces) values ('a', 'b@x.fr', 's', 't', '{}');
reset role;
-- Utilisateur connecté : ni lecture, ni écriture (refus attendus)
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select count(*) from journal_emails;
insert into journal_emails(expediteur, destinataire, sujet, texte) values ('a', 'b@x.fr', 's', 't');
reset role;
-- Visiteur anonyme : ni lecture, ni écriture (refus attendus)
set role anon;
select count(*) from journal_emails;
insert into journal_emails(expediteur, destinataire, sujet, texte) values ('a', 'b@x.fr', 's', 't');
reset role;
select verifier((select count(*) from journal_emails) = 1, 'aucune écriture hors serveur');
-- Aucune politique RLS : même un privilège accordé par erreur ne suffirait pas
select verifier((select relrowsecurity from pg_class where oid = 'public.journal_emails'::regclass), 'RLS active');
select verifier(not exists (select 1 from pg_policies where tablename = 'journal_emails'), 'aucune politique');
