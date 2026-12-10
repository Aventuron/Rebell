-- Rebell, Migration 0012: Favoriten im Menu (Sprint 4, Vorgabe Reto 10.12.2026)
-- Jeder Benutzer wählt seine Favoriten selbst (Stern neben dem Menupunkt). Sie gelten für die Person,
-- unabhängig vom gewählten Unternehmen. «punkt» ist der Schlüssel des Menupunkts in der Oberfläche.
-- Eine persönliche Einstellung der Oberfläche, kein Buchhaltungsdatum: darum ohne Änderungsprotokoll.

create table rebell.benutzer_favorit (
  mandant_id uuid not null,
  benutzer_id uuid not null,
  punkt text not null check (punkt ~ '^[a-z0-9-]{1,60}$'),
  erstellt_am timestamptz not null default now(),
  primary key (benutzer_id, punkt),
  foreign key (mandant_id, benutzer_id) references rebell.benutzer (mandant_id, id) on delete cascade
);

alter table rebell.benutzer_favorit enable row level security;
alter table rebell.benutzer_favorit force row level security;

-- Nur die angemeldete Person selbst sieht und ändert ihre Favoriten; API-Schlüssel haben keine.
create function rebell.eigener_benutzer(benutzer uuid) returns boolean
language sql stable as $$
  select coalesce(current_setting('rebell.absender_typ', true), '') = 'benutzer'
     and benutzer::text = coalesce(current_setting('rebell.absender_id', true), '')
$$;

create policy benutzer_favorit_lesen on rebell.benutzer_favorit for select
  using (mandant_id = rebell.aktueller_mandant() and rebell.eigener_benutzer(benutzer_id));
create policy benutzer_favorit_anlegen on rebell.benutzer_favorit for insert
  with check (mandant_id = rebell.aktueller_mandant() and rebell.eigener_benutzer(benutzer_id));
create policy benutzer_favorit_loeschen on rebell.benutzer_favorit for delete
  using (mandant_id = rebell.aktueller_mandant() and rebell.eigener_benutzer(benutzer_id));

grant select, insert, delete on rebell.benutzer_favorit to rebell_app;
