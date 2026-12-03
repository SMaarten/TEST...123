-- Gebuisd.be: leerlingen, resultaten en klassen (Cloudflare D1)
-- Uitvoeren:  npx wrangler d1 execute gebuisd --remote --file schema.sql

CREATE TABLE IF NOT EXISTS gebruikers (
  id          TEXT PRIMARY KEY,
  provider    TEXT NOT NULL,              -- lokaal | google | microsoft | smartschool
  sub         TEXT NOT NULL,              -- vaste id bij de provider
  naam        TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  rol         TEXT NOT NULL DEFAULT 'leerling',   -- leerling | leerkracht
  aangemaakt  INTEGER NOT NULL,
  laatst      INTEGER NOT NULL,
  UNIQUE (provider, sub)
);

CREATE TABLE IF NOT EXISTS resultaten (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  gebruiker   TEXT NOT NULL REFERENCES gebruikers(id) ON DELETE CASCADE,
  hoofdstuk   TEXT NOT NULL,
  datum       INTEGER NOT NULL,
  score       INTEGER NOT NULL,
  n           INTEGER NOT NULL,
  tijd        INTEGER NOT NULL DEFAULT 0,
  onderdelen  TEXT NOT NULL DEFAULT '[]',  -- [[nr, juist, totaal], ...]
  UNIQUE (gebruiker, hoofdstuk, datum)
);
CREATE INDEX IF NOT EXISTS resultaten_gebruiker ON resultaten (gebruiker, hoofdstuk, datum);

CREATE TABLE IF NOT EXISTS gezien (
  gebruiker   TEXT NOT NULL REFERENCES gebruikers(id) ON DELETE CASCADE,
  hoofdstuk   TEXT NOT NULL,
  ids         TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (gebruiker, hoofdstuk)
);

CREATE TABLE IF NOT EXISTS klassen (
  id          TEXT PRIMARY KEY,
  naam        TEXT NOT NULL,
  code        TEXT NOT NULL UNIQUE,
  leerkracht  TEXT NOT NULL REFERENCES gebruikers(id) ON DELETE CASCADE,
  aangemaakt  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leden (
  klas        TEXT NOT NULL REFERENCES klassen(id) ON DELETE CASCADE,
  gebruiker   TEXT NOT NULL REFERENCES gebruikers(id) ON DELETE CASCADE,
  sinds       INTEGER NOT NULL,
  PRIMARY KEY (klas, gebruiker)
);
CREATE INDEX IF NOT EXISTS leden_gebruiker ON leden (gebruiker);

-- Eigen accounts (gebruikersnaam + wachtwoord). De gebruikersnaam staat in gebruikers.sub
-- met provider 'lokaal'; hier staat enkel de hash van het wachtwoord (PBKDF2-SHA256).
CREATE TABLE IF NOT EXISTS wachtwoorden (
  gebruiker   TEXT PRIMARY KEY REFERENCES gebruikers(id) ON DELETE CASCADE,
  hash        TEXT NOT NULL,
  gewijzigd   INTEGER NOT NULL
);

-- tellers tegen misbruik (aantal aanvragen per IP of gebruiker per tijdvak); de server maakt deze tabel zo nodig ook zelf aan
CREATE TABLE IF NOT EXISTS tellers (
  sleutel     TEXT PRIMARY KEY,           -- soort:wie:tijdvak
  aantal      INTEGER NOT NULL,
  verloopt    INTEGER NOT NULL            -- unix-tijd (s) waarna de teller weg mag
);
CREATE INDEX IF NOT EXISTS tellers_verloopt ON tellers (verloopt);

-- Fout beantwoorde vragen per leerling en hoofdstuk (om "mijn fouten" te oefenen).
-- Deze drie tabellen maakt de server zo nodig ook zelf aan (src/oefenen.js).
CREATE TABLE IF NOT EXISTS fouten (
  gebruiker   TEXT NOT NULL REFERENCES gebruikers(id) ON DELETE CASCADE,
  hoofdstuk   TEXT NOT NULL,
  ids         TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (gebruiker, hoofdstuk)
);

-- Opdrachten van een leerkracht voor een klas; resultaten staan in resultaten onder hoofdstuk "opdracht-<id>".
CREATE TABLE IF NOT EXISTS opdrachten (
  id           TEXT PRIMARY KEY,
  klas         TEXT NOT NULL REFERENCES klassen(id) ON DELETE CASCADE,
  titel        TEXT NOT NULL DEFAULT '',
  hoofdstukken TEXT NOT NULL,              -- JSON-lijst van hoofdstuk-id's
  vragen       INTEGER NOT NULL,           -- 20 bij één hoofdstuk, anders 40
  deadline     INTEGER NOT NULL DEFAULT 0, -- ms, 0 = geen
  aangemaakt   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS opdrachten_klas ON opdrachten (klas);

-- Meldingen van bezoekers over een vraag die niet klopt (Beheer → Meldingen).
CREATE TABLE IF NOT EXISTS meldingen (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  hoofdstuk   TEXT NOT NULL,
  idx         INTEGER NOT NULL,
  vraag       TEXT NOT NULL,
  reden       TEXT NOT NULL,              -- antwoord | onduidelijk | andere
  opmerking   TEXT NOT NULL DEFAULT '',
  datum       INTEGER NOT NULL
);

-- Berichten via het contactformulier (Beheer → Berichten). Ook door de server zelf aangemaakt.
CREATE TABLE IF NOT EXISTS berichten (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  datum       INTEGER NOT NULL,
  soort       TEXT NOT NULL,              -- probleem | vraag | idee | andere
  naam        TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',   -- enkel als de afzender een antwoord wil
  bericht     TEXT NOT NULL,
  pagina      TEXT NOT NULL DEFAULT '',   -- waar op de site het bericht verstuurd werd
  gebruiker   TEXT NOT NULL DEFAULT '',   -- account, als de afzender ingelogd was
  gelezen     INTEGER NOT NULL DEFAULT 0
);
