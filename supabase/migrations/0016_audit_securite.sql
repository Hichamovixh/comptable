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

-- ---------------------------------------------------------------------
-- 2. Cloisonnement entre entreprises des références (clés étrangères) :
--    une clé étrangère ne vérifie que l'existence de la ligne, pas son
--    entreprise. Sans ce contrôle, un membre pouvait rattacher à sa facture
--    le client d'une autre entreprise (instantané copié à l'émission par
--    une fonction SECURITY DEFINER), ou créer un lien public vers la facture
--    d'une autre entreprise. L'entreprise d'une ligne devient immuable.
-- ---------------------------------------------------------------------
create or replace function public._exiger_meme_entreprise(p_table text, p_id uuid, p_entreprise uuid, p_libelle text)
returns void language plpgsql set search_path = public as $$
declare v_ent uuid;
begin
  if p_id is null then return; end if;
  execute format('select entreprise_id from public.%I where id = $1', p_table) into v_ent using p_id;
  if v_ent is distinct from p_entreprise then
    raise exception '% introuvable dans cette entreprise', p_libelle;
  end if;
end;
$$;

create or replace function public._meme_entreprise()
returns trigger language plpgsql security definer set search_path = public as $$
-- PL/pgSQL n'évalue pas « a and b » en court-circuit : un champ absent de la
-- table ne doit être lu que dans la branche de sa table (IF imbriqués).
declare maj boolean := tg_op = 'UPDATE';
begin
  if maj and new.entreprise_id is distinct from old.entreprise_id then
    raise exception 'Changement d''entreprise interdit';
  end if;
  if tg_table_name in ('devis', 'factures', 'modeles_recurrents') then
    if not maj or new.client_id is distinct from old.client_id then
      perform public._exiger_meme_entreprise('clients', new.client_id, new.entreprise_id, 'Client');
    end if;
  end if;
  if tg_table_name = 'factures' then
    if not maj or new.devis_id is distinct from old.devis_id then
      perform public._exiger_meme_entreprise('devis', new.devis_id, new.entreprise_id, 'Devis');
    end if;
    if not maj or new.facture_origine_id is distinct from old.facture_origine_id then
      perform public._exiger_meme_entreprise('factures', new.facture_origine_id, new.entreprise_id, 'Facture d''origine');
      if new.facture_origine_id is not null then
        if (select type from public.factures where id = new.facture_origine_id) <> 'facture' then
          raise exception 'Un avoir se rattache à une facture (pas à un avoir)';
        end if;
      end if;
    end if;
  elsif tg_table_name = 'trajets' then
    if not maj or new.vehicule_id is distinct from old.vehicule_id then
      perform public._exiger_meme_entreprise('vehicules', new.vehicule_id, new.entreprise_id, 'Véhicule');
    end if;
  elsif tg_table_name = 'immobilisations' then
    if not maj or new.depense_id is distinct from old.depense_id then
      perform public._exiger_meme_entreprise('depenses', new.depense_id, new.entreprise_id, 'Dépense');
    end if;
  elsif tg_table_name = 'relances' then
    perform public._exiger_meme_entreprise('factures', new.facture_id, new.entreprise_id, 'Facture');
  elsif tg_table_name = 'partages' then
    if not maj or (new.type, new.document_id) is distinct from (old.type, old.document_id) then
      perform public._exiger_meme_entreprise(case new.type when 'devis' then 'devis' else 'factures' end,
                                             new.document_id, new.entreprise_id, 'Document');
    end if;
  elsif tg_table_name = 'operations_bancaires' then
    if not maj or new.paiement_id is distinct from old.paiement_id then
      perform public._exiger_meme_entreprise('paiements', new.paiement_id, new.entreprise_id, 'Encaissement');
    end if;
    if not maj or new.depense_id is distinct from old.depense_id then
      perform public._exiger_meme_entreprise('depenses', new.depense_id, new.entreprise_id, 'Dépense');
    end if;
    if not maj or new.od_id is distinct from old.od_id then
      perform public._exiger_meme_entreprise('ecritures_od', new.od_id, new.entreprise_id, 'Écriture');
    end if;
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['clients', 'devis', 'factures', 'paiements', 'depenses', 'ecritures_od', 'operations_bancaires',
                           'articles', 'partages', 'modeles_recurrents', 'relances', 'vehicules', 'trajets', 'immobilisations'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public._meme_entreprise()',
                   t || '_meme_entreprise', t);
  end loop;
end;
$$;

-- Fonctions internes : jamais exécutables par les rôles clients
-- (Supabase accorde EXECUTE par défaut à anon / authenticated / service_role).
revoke all on function public._exiger_meme_entreprise(text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public._meme_entreprise() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on function public._exiger_meme_entreprise(text, uuid, uuid, text) from service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Liens de partage : un membre ne choisit ni le jeton (devinable), ni le
--    document, ni le compteur de consultations ; seule la trace d'envoi
--    (noter_envoi) reste modifiable. Les fonctions SECURITY DEFINER
--    (document_public, _creer_partage…) s'exécutent sous le propriétaire.
-- ---------------------------------------------------------------------
create or replace function public.partages_garde()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    if new.jeton !~ '^[A-Za-z0-9_-]{32,64}$' then raise exception 'Jeton de partage invalide'; end if;
    new.vues := 0;
    new.vu_le := null;
    new.cree_le := now();
    return new;
  end if;
  if (new.jeton, new.type, new.document_id, new.vues, new.vu_le, new.cree_le)
     is distinct from (old.jeton, old.type, old.document_id, old.vues, old.vu_le, old.cree_le) then
    raise exception 'Lien de partage : seule la trace d''envoi est modifiable';
  end if;
  return new;
end;
$$;
create trigger partages_garde before insert or update on public.partages
  for each row execute function public.partages_garde();

-- ---------------------------------------------------------------------
-- 4. Preuve d'acceptation d'un devis (« bon pour accord ») : nom, date et IP
--    ne sont écrits que par repondre_devis_public() ; un devis accepté en
--    ligne a un contenu figé (sinon la preuve porterait sur un autre texte).
-- ---------------------------------------------------------------------
create or replace function public.devis_reponse_garde()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    new.reponse_le := null;
    new.reponse_par := null;
    new.reponse_commentaire := null;
    new.reponse_ip := null;
    return new;
  end if;
  if (new.reponse_le, new.reponse_par, new.reponse_commentaire, new.reponse_ip)
     is distinct from (old.reponse_le, old.reponse_par, old.reponse_commentaire, old.reponse_ip) then
    raise exception 'La réponse du client (bon pour accord) ne peut pas être modifiée';
  end if;
  if old.reponse_le is not null and old.statut = 'accepte'
     and (new.statut, new.numero, new.client_id, new.date_devis, new.validite_jours, new.objet, new.lignes, new.notes)
         is distinct from (old.statut, old.numero, old.client_id, old.date_devis, old.validite_jours, old.objet, old.lignes, old.notes) then
    raise exception 'Devis % accepté en ligne par le client : contenu figé (dupliquez-le pour une nouvelle version)', old.numero;
  end if;
  return new;
end;
$$;
create trigger devis_reponse_garde before insert or update on public.devis
  for each row execute function public.devis_reponse_garde();

-- ---------------------------------------------------------------------
-- 5. Invitations : rattachement seulement pour une adresse email confirmée
--    (sinon, si la confirmation est désactivée, n'importe qui s'inscrivant
--    avec l'adresse invitée obtenait l'accès à l'entreprise).
-- ---------------------------------------------------------------------
create or replace function public.accepter_invitations()
returns integer
language plpgsql security definer set search_path = public as $$
declare v_email text; v_n integer;
begin
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  insert into public.membres (entreprise_id, user_id, role, email)
  select i.entreprise_id, auth.uid(), i.role, v_email from public.invitations i where lower(i.email) = v_email
  on conflict (entreprise_id, user_id) do nothing;
  get diagnostics v_n = row_count;
  delete from public.invitations where lower(email) = v_email;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Membres : seul le rôle est modifiable (pas l'entreprise ni l'utilisateur,
--    qui permettaient de déplacer un membre ou d'y substituer un autre compte).
-- ---------------------------------------------------------------------
create or replace function public.membres_garde()
returns trigger language plpgsql as $$
begin
  if (new.entreprise_id, new.user_id) is distinct from (old.entreprise_id, old.user_id) then
    raise exception 'Seul le rôle d''un membre est modifiable';
  end if;
  return new;
end;
$$;
create trigger membres_garde before update on public.membres
  for each row execute function public.membres_garde();

-- ---------------------------------------------------------------------
-- 7. Numérotation des factures : continue et sans trou. Le compteur
--    « facture » n'est plus incrémentable par un appel direct (seule
--    l'émission l'utilise, via _prochain_numero).
-- ---------------------------------------------------------------------
create or replace function public.prochain_numero(p_entreprise uuid, p_type text, p_annee integer)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public.a_acces(p_entreprise, true) then raise exception 'Accès refusé'; end if;
  if p_type is distinct from 'devis' and p_type is distinct from 'client' then
    raise exception 'Numéro de facture attribué uniquement à l''émission';
  end if;
  return public._prochain_numero(p_entreprise, p_type, p_annee);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Montants des lignes : NaN / ±Infinity (acceptés par le type numeric)
--    rendaient les totaux NaN et la facture émettable.
-- ---------------------------------------------------------------------
create or replace function public.calculer_totaux()
returns trigger language plpgsql as $$
declare
  l jsonb;
  v_ht numeric(14,2) := 0;
  v_tva numeric(14,2) := 0;
  v_vent jsonb := '[]'::jsonb;
  r record;
begin
  if jsonb_typeof(new.lignes) is distinct from 'array' then
    raise exception 'Les lignes doivent être un tableau';
  end if;
  if jsonb_array_length(new.lignes) > 200 then
    raise exception 'Maximum 200 lignes';
  end if;
  for l in select * from jsonb_array_elements(new.lignes) loop
    if coalesce(trim(l->>'designation'), '') = '' then
      raise exception 'Chaque ligne doit avoir une désignation';
    end if;
    if (l->>'quantite') is null or (l->>'prix_unitaire_ht') is null or (l->>'taux_tva') is null then
      raise exception 'Ligne incomplète : %', l->>'designation';
    end if;
    if not ((l->>'quantite')::numeric > '-Infinity'::numeric and (l->>'quantite')::numeric < 'Infinity'::numeric
            and (l->>'prix_unitaire_ht')::numeric > '-Infinity'::numeric and (l->>'prix_unitaire_ht')::numeric < 'Infinity'::numeric) then
      raise exception 'Quantité ou prix invalide : %', l->>'designation';
    end if;
    if (l->>'taux_tva')::numeric not in (0, 2.1, 5.5, 10, 20) then
      raise exception 'Taux de TVA invalide : %', l->>'taux_tva';
    end if;
  end loop;
  for r in
    select (e->>'taux_tva')::numeric as taux,
           sum(round((e->>'quantite')::numeric * (e->>'prix_unitaire_ht')::numeric, 2)) as base
    from jsonb_array_elements(new.lignes) e
    group by 1 order by 1
  loop
    v_ht := v_ht + r.base;
    v_tva := v_tva + round(r.base * r.taux / 100, 2);
    v_vent := v_vent || jsonb_build_object('taux', r.taux, 'base_ht', r.base, 'tva', round(r.base * r.taux / 100, 2));
  end loop;
  new.total_ht := v_ht;
  new.total_tva := v_tva;
  new.total_ttc := v_ht + v_tva;
  new.ventilation_tva := v_vent;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Avoirs plafonnés : le cumul des avoirs émis sur une facture ne peut
--    dépasser son montant (sinon CA, TVA collectée et créance négatifs).
-- ---------------------------------------------------------------------
create or replace function public.factures_avoir_plafond()
returns trigger language plpgsql as $$
declare v_total numeric; v_deja numeric;
begin
  if not (old.statut = 'brouillon' and new.statut = 'emise' and new.type = 'avoir') then return new; end if;
  select total_ttc into v_total from public.factures where id = new.facture_origine_id;
  select coalesce(sum(total_ttc), 0) into v_deja from public.factures
    where facture_origine_id = new.facture_origine_id and type = 'avoir' and statut = 'emise' and id <> new.id;
  if v_deja + new.total_ttc > v_total + 0.005 then
    raise exception 'Avoir supérieur au montant restant de la facture d''origine (% sur % TTC déjà crédités)', v_deja, v_total;
  end if;
  return new;
end;
$$;
create trigger factures_avoir_plafond before update on public.factures
  for each row execute function public.factures_avoir_plafond();

create or replace function public.creer_avoir(p_facture_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare f public.factures; v_id uuid; v_deja numeric;
begin
  select * into f from public.factures where id = p_facture_id;
  if not found then raise exception 'Facture introuvable'; end if;
  if f.statut <> 'emise' or f.type <> 'facture' then
    raise exception 'Un avoir se crée depuis une facture émise';
  end if;
  select coalesce(sum(total_ttc), 0) into v_deja from public.factures
    where facture_origine_id = f.id and type = 'avoir' and statut = 'emise';
  if v_deja >= f.total_ttc - 0.005 then
    raise exception 'Facture % déjà entièrement créditée par avoir', f.numero;
  end if;
  insert into public.factures (entreprise_id, client_id, type, facture_origine_id, nature, objet, lignes, date_prestation)
  values (f.entreprise_id, f.client_id, 'avoir', f.id, f.nature, 'Avoir sur facture ' || f.numero, f.lignes, f.date_prestation)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Clôture : paramètres nuls (affectation enregistrée sans écriture) et
--     opérations d'administration possibles en lecture seule (abonnement expiré).
-- ---------------------------------------------------------------------
create or replace function public.affecter_resultat(
  p_cloture uuid, p_date date, p_reserve_legale numeric, p_dividendes numeric, p_report numeric
) returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures; v_lib text;
begin
  if p_date is null or p_reserve_legale is null or p_dividendes is null or p_report is null then
    raise exception 'Date et montants de l''affectation requis';
  end if;
  select * into c from public.clotures where id = p_cloture for update;
  if not found or not public.est_admin(c.entreprise_id) or not public.a_acces(c.entreprise_id, true) then
    raise exception 'Accès refusé';
  end if;
  if c.affecte_le is not null then raise exception 'Résultat déjà affecté le %', to_char(c.affecte_le, 'DD/MM/YYYY'); end if;
  if p_date <= c.fin then raise exception 'La décision d''affectation est postérieure à la clôture'; end if;
  if least(p_reserve_legale, p_dividendes) < 0 then raise exception 'Montants positifs attendus'; end if;
  if c.resultat < 0 and (p_reserve_legale <> 0 or p_dividendes <> 0) then
    raise exception 'Une perte s''affecte entièrement en report à nouveau';
  end if;
  if abs(p_reserve_legale + p_dividendes + p_report - c.resultat) > 0.01 then
    raise exception 'La répartition (%) doit égaler le résultat (%)', p_reserve_legale + p_dividendes + p_report, c.resultat;
  end if;

  v_lib := 'Affectation du résultat ' || to_char(c.debut, 'YYYY') || case when to_char(c.debut, 'YYYY') <> to_char(c.fin, 'YYYY') then '-' || to_char(c.fin, 'YY') else '' end;
  if p_reserve_legale > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : réserve légale', '120000', '106100', p_reserve_legale, 'AFF-' || to_char(c.fin, 'YYYY'));
  end if;
  if p_dividendes > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : dividendes', '120000', '457000', p_dividendes, 'AFF-' || to_char(c.fin, 'YYYY'));
  end if;
  if p_report > 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : report à nouveau', '120000', '110000', p_report, 'AFF-' || to_char(c.fin, 'YYYY'));
  elsif p_report < 0 then
    insert into public.ecritures_od (entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
    values (c.entreprise_id, p_date, 'OD', v_lib || ' : report à nouveau (perte)', '119000', '120000', -p_report, 'AFF-' || to_char(c.fin, 'YYYY'));
  end if;

  update public.clotures set affecte_le = p_date, reserve_legale = p_reserve_legale, dividendes = p_dividendes,
    report_a_nouveau = p_report where id = c.id;
end;
$$;

create or replace function public.annuler_affectation(p_cloture uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures;
begin
  select * into c from public.clotures where id = p_cloture for update;
  if not found or not public.est_admin(c.entreprise_id) or not public.a_acces(c.entreprise_id, true) then
    raise exception 'Accès refusé';
  end if;
  if c.affecte_le is null then raise exception 'Aucune affectation à annuler'; end if;
  delete from public.ecritures_od where entreprise_id = c.entreprise_id and piece_ref = 'AFF-' || to_char(c.fin, 'YYYY');
  update public.clotures set affecte_le = null, reserve_legale = null, dividendes = null, report_a_nouveau = null where id = c.id;
end;
$$;

create or replace function public.rouvrir_exercice(p_entreprise uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.clotures;
begin
  if not public.est_admin(p_entreprise) or not public.a_acces(p_entreprise, true) then
    raise exception 'Réservé aux administrateurs (abonnement actif)';
  end if;
  select * into c from public.clotures where entreprise_id = p_entreprise order by fin desc limit 1;
  if not found then raise exception 'Aucun exercice clôturé'; end if;
  if c.affecte_le is not null then raise exception 'Résultat déjà affecté : annulez d''abord l''affectation'; end if;
  delete from public.clotures where id = c.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 11. Banque : une opération « rapprochée » dont l'encaissement, la dépense
--     ou l'OD a été supprimé redevient « à traiter » (au lieu de rester
--     rapprochée sans contrepartie, hors du compte 512).
-- ---------------------------------------------------------------------
create or replace function public.operations_bancaires_coherence()
returns trigger language plpgsql as $$
begin
  if new.statut = 'rapprochee' and new.paiement_id is null and new.depense_id is null and new.od_id is null then
    new.statut := 'a_traiter';
  end if;
  return new;
end;
$$;
create trigger operations_bancaires_coherence before update on public.operations_bancaires
  for each row execute function public.operations_bancaires_coherence();

-- ---------------------------------------------------------------------
-- 12. Page publique : ni identifiants internes (client, devis, facture
--     d'origine, entreprise), ni réglages internes de l'entreprise.
-- ---------------------------------------------------------------------
create or replace function public.document_public(p_jeton text, p_compter boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  p public.partages; v_doc jsonb; v_ent jsonb; v_client jsonb; v_origine jsonb;
  v_internes text[] := array['id', 'entreprise_id', 'created_by', 'created_at', 'updated_at', 'plan', 'essai_fin',
    'stripe_customer_id', 'stripe_subscription_id', 'abonnement_statut', 'abonnement_fin', 'relances_auto',
    'prefixe_devis', 'prefixe_facture', 'debut_exercice', 'fin_exercice', 'regime_fiscal'];
begin
  if p_jeton is null or length(p_jeton) < 20 then return null; end if;
  select * into p from public.partages where jeton = p_jeton;
  if not found then return null; end if;

  if p.type = 'devis' then
    select to_jsonb(d) - array['id', 'entreprise_id', 'client_id', 'reponse_ip', 'created_at'], to_jsonb(c)
      into v_doc, v_client
      from public.devis d join public.clients c on c.id = d.client_id where d.id = p.document_id;
  else
    select to_jsonb(f) - array['id', 'entreprise_id', 'client_id', 'devis_id', 'facture_origine_id', 'facturx_path',
                               'derniere_relance', 'created_at'],
           coalesce(f.client_snapshot, to_jsonb(c)),
           (select jsonb_build_object('numero', o.numero, 'date_emission', o.date_emission) from public.factures o where o.id = f.facture_origine_id)
      into v_doc, v_client, v_origine
      from public.factures f join public.clients c on c.id = f.client_id
      where f.id = p.document_id and f.statut = 'emise';
    if v_doc is not null then
      if jsonb_typeof(v_doc->'client_snapshot') = 'object' then
        v_doc := jsonb_set(v_doc, '{client_snapshot}', (v_doc->'client_snapshot') - array['id', 'entreprise_id', 'created_at']);
      end if;
      if jsonb_typeof(v_doc->'societe_snapshot') = 'object' then
        v_doc := jsonb_set(v_doc, '{societe_snapshot}', (v_doc->'societe_snapshot') - v_internes);
      end if;
    end if;
  end if;
  if v_doc is null then return null; end if;

  select to_jsonb(e) - v_internes into v_ent from public.entreprises e where e.id = p.entreprise_id;

  if p_compter then
    update public.partages set vues = vues + 1, vu_le = coalesce(vu_le, now()) where id = p.id;
  end if;
  return jsonb_build_object('type', p.type, 'document', v_doc, 'entreprise', v_ent,
                            'client', v_client - array['id', 'entreprise_id', 'created_at'], 'origine', v_origine);
end;
$$;
