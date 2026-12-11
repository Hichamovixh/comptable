-- =====================================================================
-- TVA internationale : régime porté par le client (figé dans l'instantané
-- client à l'émission). Contrôles à l'émission : n° de TVA du client UE,
-- lignes à 0 % hors régime français.
-- =====================================================================

alter table public.clients add column if not exists regime_tva text not null default 'france'
  check (regime_tva in ('france', 'ue_services', 'ue_biens', 'hors_ue'));

create or replace function public.factures_regime()
returns trigger language plpgsql as $$
declare c public.clients; v_taux numeric;
begin
  if not (old.statut = 'brouillon' and new.statut = 'emise') then return new; end if;
  select * into c from public.clients where id = new.client_id;
  if c.regime_tva = 'france' then return new; end if;
  if c.regime_tva in ('ue_services', 'ue_biens') and coalesce(trim(c.tva_intra), '') = '' then
    raise exception 'Client UE en autoliquidation / livraison intracommunautaire : son numéro de TVA intracommunautaire est obligatoire';
  end if;
  select max((l->>'taux_tva')::numeric) into v_taux from jsonb_array_elements(new.lignes) l;
  if v_taux > 0 then
    raise exception 'Client hors régime français : les lignes doivent être à 0 %% de TVA (mention légale ajoutée automatiquement)';
  end if;
  return new;
end;
$$;
create trigger factures_regime before update on public.factures
  for each row execute function public.factures_regime();
