-- Rebell, Migration 0004: Protokoll der Modellaufrufe (F5, Modell-Gateway)
-- Jeder Aufruf eines KI-Modells steht mit Modell, Version der Anweisungen, Tokens, Kosten und Dauer hier.
-- Unveränderbar; Grundlage für Kosten pro Kunde und das Ausgabenlimit.

create table rebell.modell_aufruf (
  id bigint generated always as identity primary key,
  mandant_id uuid references rebell.mandant (id),
  unternehmen_id uuid,
  agent text not null,
  zweck text not null,
  modell text not null,
  anweisungen_version text not null,
  eingabe_tokens integer not null default 0,
  ausgabe_tokens integer not null default 0,
  cache_tokens integer not null default 0,
  kosten_usd numeric(14, 6) not null default 0,
  dauer_ms integer not null default 0,
  ergebnis text not null check (ergebnis in ('ok', 'fehler', 'limit', 'abgelehnt')),
  fehler text,
  zeitpunkt timestamptz not null default clock_timestamp()
);
create index modell_aufruf_monat on rebell.modell_aufruf (zeitpunkt);

create trigger modell_aufruf_unveraenderbar before update or delete on rebell.modell_aufruf
  for each row execute function rebell.unveraenderbar('protokoll_unveraenderbar');

alter table rebell.modell_aufruf enable row level security;
alter table rebell.modell_aufruf force row level security;
create policy modell_aufruf_lesen on rebell.modell_aufruf for select
  using (mandant_id = rebell.aktueller_mandant());

grant select on rebell.modell_aufruf to rebell_app;

-- Schreiben und Monatssumme nur über diese Funktionen (auch Aufrufe ohne Mandant, z. B. Firmen-Agenten)
create function rebell.modell_aufruf_erfassen(p jsonb) returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  insert into rebell.modell_aufruf (mandant_id, unternehmen_id, agent, zweck, modell, anweisungen_version, eingabe_tokens,
                                    ausgabe_tokens, cache_tokens, kosten_usd, dauer_ms, ergebnis, fehler)
  values ((p ->> 'mandant_id')::uuid, (p ->> 'unternehmen_id')::uuid, p ->> 'agent', p ->> 'zweck', p ->> 'modell',
          p ->> 'anweisungen_version', coalesce((p ->> 'eingabe_tokens')::int, 0), coalesce((p ->> 'ausgabe_tokens')::int, 0),
          coalesce((p ->> 'cache_tokens')::int, 0), coalesce((p ->> 'kosten_usd')::numeric, 0),
          coalesce((p ->> 'dauer_ms')::int, 0), p ->> 'ergebnis', p ->> 'fehler');
end $$;

create function rebell.modell_kosten_monat() returns numeric
language sql stable security definer set search_path = rebell, pg_temp as $$
  select coalesce(sum(kosten_usd), 0) from rebell.modell_aufruf where zeitpunkt >= date_trunc('month', now())
$$;

grant execute on function rebell.modell_aufruf_erfassen(jsonb), rebell.modell_kosten_monat() to rebell_app;
