-- =====================================================================
-- Audit de sécurité et de correction (avant mise en production)
-- Chaque section corrige un problème identifié ; scénario de contrôle :
-- supabase/tests/1xx_scenario_audit_*.sql (un scénario par section)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Jetons de partage : pgcrypto est installé dans le schéma « extensions »
--    sur Supabase ; avec search_path = public, gen_random_bytes() est
--    introuvable et « Envoyer » échouait systématiquement.
-- ---------------------------------------------------------------------
alter function public.creer_partage(text, uuid) set search_path = public, extensions;
alter function public._creer_partage(text, uuid, uuid) set search_path = public, extensions;
