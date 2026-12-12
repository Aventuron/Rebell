-- Rebell, Migration 0016: Darstellung je Benutzer (Sprint 8 «UX», Entscheide Reto 12.12.2026)
-- Jede Person wählt ihre Ansicht (Hell oder Retro, sonst wie das Gerät) und die Dichte der Seiten
-- (übersichtlich oder kompakt). Die Wahl gehört zur Person, gilt für alle ihre Unternehmen und auf jedem Gerät.

alter table rebell.benutzer
  add column ansicht text not null default 'system' check (ansicht in ('system', 'hell', 'retro')),
  add column dichte text not null default 'uebersichtlich' check (dichte in ('uebersichtlich', 'kompakt'));

-- Die angemeldete Person ändert ihre eigene Darstellung; null lässt den Wert, wie er ist.
-- Nur für Benutzer, nicht für API-Schlüssel; die Änderung steht im Änderungsprotokoll.
create function rebell.darstellung_aendern(p_ansicht text, p_dichte text) returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  v_id uuid;
begin
  if coalesce(current_setting('rebell.absender_typ', true), '') <> 'benutzer' then
    perform rebell.fehler('keine_berechtigung', 'Ein Profil gibt es nur für angemeldete Benutzer');
  end if;
  v_id := current_setting('rebell.absender_id', true)::uuid;
  if p_ansicht is not null and p_ansicht not in ('system', 'hell', 'retro') then
    perform rebell.fehler('ungueltige_eingabe', 'Ansicht: system, hell oder retro');
  end if;
  if p_dichte is not null and p_dichte not in ('uebersichtlich', 'kompakt') then
    perform rebell.fehler('ungueltige_eingabe', 'Dichte: uebersichtlich oder kompakt');
  end if;
  update rebell.benutzer set ansicht = coalesce(p_ansicht, ansicht), dichte = coalesce(p_dichte, dichte)
    where id = v_id and aktiv
      and (ansicht is distinct from coalesce(p_ansicht, ansicht) or dichte is distinct from coalesce(p_dichte, dichte));
end $$;

grant execute on function rebell.darstellung_aendern(text, text) to rebell_app;
