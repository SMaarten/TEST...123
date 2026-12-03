// Beter voorbereiden op toetsen: fouten bijhouden, opdrachten van leerkrachten, meldingen over foute vragen,
// en het contactformulier (berichten aan de beheerder).
import { Fout, clean, newId, rateLimits, ip } from "./common.js";

const HID = /^[a-z0-9-]{1,80}$/;
const OID = /^[a-z0-9-]{1,40}$/;
const REDENEN = ["antwoord", "onduidelijk", "andere"];

// Deze tabellen kwamen later dan schema.sql; de server maakt ze zo nodig zelf aan (één keer per Worker-instantie).
const TABELLEN = [
  `CREATE TABLE IF NOT EXISTS fouten (
     gebruiker TEXT NOT NULL REFERENCES gebruikers(id) ON DELETE CASCADE,
     hoofdstuk TEXT NOT NULL, ids TEXT NOT NULL DEFAULT '[]',
     PRIMARY KEY (gebruiker, hoofdstuk))`,
  `CREATE TABLE IF NOT EXISTS opdrachten (
     id TEXT PRIMARY KEY, klas TEXT NOT NULL REFERENCES klassen(id) ON DELETE CASCADE,
     titel TEXT NOT NULL DEFAULT '', hoofdstukken TEXT NOT NULL, vragen INTEGER NOT NULL,
     deadline INTEGER NOT NULL DEFAULT 0, aangemaakt INTEGER NOT NULL)`,
  "CREATE INDEX IF NOT EXISTS opdrachten_klas ON opdrachten (klas)",
  `CREATE TABLE IF NOT EXISTS meldingen (
     id INTEGER PRIMARY KEY AUTOINCREMENT, hoofdstuk TEXT NOT NULL, idx INTEGER NOT NULL,
     vraag TEXT NOT NULL, reden TEXT NOT NULL, opmerking TEXT NOT NULL DEFAULT '', datum INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS berichten (
     id INTEGER PRIMARY KEY AUTOINCREMENT, datum INTEGER NOT NULL, soort TEXT NOT NULL,
     naam TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', bericht TEXT NOT NULL,
     pagina TEXT NOT NULL DEFAULT '', gebruiker TEXT NOT NULL DEFAULT '', gelezen INTEGER NOT NULL DEFAULT 0)`
];
let klaar = false;
export async function ensureTables(env) {
  if (klaar) return;
  await env.DB.batch(TABELLEN.map(q => env.DB.prepare(q)));
  klaar = true;
}

/* ---------- Fouten (per leerling en hoofdstuk: de nummers van fout beantwoorde vragen) ---------- */

export async function getMistakes(env, u, h) {
  if (!HID.test(h)) throw new Fout(400, "Ongeldig hoofdstuk.");
  await ensureTables(env);
  const r = await env.DB.prepare("SELECT ids FROM fouten WHERE gebruiker = ? AND hoofdstuk = ?").bind(u.id, h).first();
  return { ids: r ? JSON.parse(r.ids) : [] };
}

export async function putMistakes(env, u, h, body) {
  if (!HID.test(h)) throw new Fout(400, "Ongeldig hoofdstuk.");
  await ensureTables(env);
  const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).filter(Number.isInteger))].slice(-2000);
  await env.DB.prepare("INSERT INTO fouten (gebruiker, hoofdstuk, ids) VALUES (?, ?, ?) ON CONFLICT (gebruiker, hoofdstuk) DO UPDATE SET ids = excluded.ids")
    .bind(u.id, h, JSON.stringify(ids)).run();
  return { ok: true };
}

/* ---------- Opdrachten (leerkracht geeft een klas een toets met gekozen hoofdstukken en een deadline) ---------- */

const toOpdracht = o => ({ ...o, hoofdstukken: JSON.parse(o.hoofdstukken || "[]") });

async function ownClass(env, u, klas) {
  if (u.rol !== "leerkracht") throw new Fout(403, "Enkel voor leerkrachten.");
  const k = await env.DB.prepare("SELECT id FROM klassen WHERE id = ? AND leerkracht = ?").bind(klas, u.id).first();
  if (!k) throw new Fout(404, "Deze klas bestaat niet.");
}

export async function classAssignments(env, klas) {
  await ensureTables(env);
  const r = await env.DB.prepare("SELECT id, titel, hoofdstukken, vragen, deadline, aangemaakt FROM opdrachten WHERE klas = ? ORDER BY aangemaakt DESC").bind(klas).all();
  return r.results.map(toOpdracht);
}

export async function createAssignment(env, u, klas, body) {
  await ownClass(env, u, klas);
  await ensureTables(env);
  const hs = [...new Set(Array.isArray(body?.hoofdstukken) ? body.hoofdstukken : [])].filter(h => HID.test(String(h)) && !/^(examen|opdracht)-/.test(h));
  if (!hs.length) throw new Fout(400, "Kies minstens één hoofdstuk.");
  if (hs.length > 12) throw new Fout(400, "Kies hoogstens 12 hoofdstukken.");
  const deadline = Math.max(0, Math.round(Number(body?.deadline) || 0));
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM opdrachten WHERE klas = ?").bind(klas).first();
  if (n.n >= 200) throw new Fout(400, "Deze klas heeft al 200 opdrachten. Verwijder eerst oude.");
  const o = { id: newId(), titel: clean(body?.titel, 80), hoofdstukken: hs, vragen: hs.length === 1 ? 20 : 40, deadline, aangemaakt: Date.now() };
  await env.DB.prepare("INSERT INTO opdrachten (id, klas, titel, hoofdstukken, vragen, deadline, aangemaakt) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(o.id, klas, o.titel, JSON.stringify(hs), o.vragen, deadline, o.aangemaakt).run();
  return o;
}

export async function deleteAssignment(env, u, klas, oid) {
  await ownClass(env, u, klas);
  await ensureTables(env);
  await env.DB.prepare("DELETE FROM opdrachten WHERE id = ? AND klas = ?").bind(oid, klas).run();
  return { ok: true };
}

// Alle opdrachten van de klassen waarvan je lid bent, met je eigen beste score (resultaten onder "opdracht-<id>").
export async function myAssignments(env, u) {
  await ensureTables(env);
  const r = await env.DB.prepare(
    `SELECT o.id, o.titel, o.hoofdstukken, o.vragen, o.deadline, o.aangemaakt, k.naam AS klas,
            (SELECT COUNT(*) FROM resultaten r WHERE r.gebruiker = ?1 AND r.hoofdstuk = 'opdracht-' || o.id) AS gemaakt,
            (SELECT MAX(CAST(r.score AS REAL) / r.n) FROM resultaten r WHERE r.gebruiker = ?1 AND r.hoofdstuk = 'opdracht-' || o.id) AS beste
     FROM opdrachten o JOIN leden l ON l.klas = o.klas AND l.gebruiker = ?1 JOIN klassen k ON k.id = o.klas
     ORDER BY o.aangemaakt DESC LIMIT 100`
  ).bind(u.id).all();
  return r.results.map(toOpdracht);
}

// Eén opdracht: voor leden van de klas en voor de leerkracht zelf.
export async function getAssignment(env, u, oid) {
  if (!OID.test(oid)) throw new Fout(400, "Ongeldige opdracht.");
  await ensureTables(env);
  const o = await env.DB.prepare(
    `SELECT o.id, o.titel, o.hoofdstukken, o.vragen, o.deadline, o.aangemaakt, k.naam AS klas
     FROM opdrachten o JOIN klassen k ON k.id = o.klas
     WHERE o.id = ?1 AND (k.leerkracht = ?2 OR EXISTS (SELECT 1 FROM leden l WHERE l.klas = o.klas AND l.gebruiker = ?2))`
  ).bind(oid, u.id).first();
  if (!o) throw new Fout(404, "Deze opdracht bestaat niet (meer) of je zit niet in die klas.");
  return toOpdracht(o);
}

/* ---------- Meldingen (iedereen kan een vraag melden die niet klopt) ---------- */

export async function report(req, env) {
  await rateLimits(env, [["melding", ip(req), 20, 3600], ["melding-dag", "alle", 300, 24 * 3600]]);
  const b = await req.json().catch(() => ({}));
  const h = String(b.hoofdstuk || ""), idx = Number(b.index);
  if (!HID.test(h) || !Number.isInteger(idx) || idx < 0) throw new Fout(400, "Ongeldige vraag.");
  const reden = REDENEN.includes(b.reden) ? b.reden : "andere";
  const vraag = clean(b.vraag, 500);
  if (!vraag) throw new Fout(400, "Ongeldige vraag.");
  await ensureTables(env);
  await env.DB.prepare("INSERT INTO meldingen (hoofdstuk, idx, vraag, reden, opmerking, datum) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(h, idx, vraag, reden, clean(b.opmerking, 500), Date.now()).run();
  return { ok: true };
}

export async function listReports(env) {
  await ensureTables(env);
  const r = await env.DB.prepare("SELECT id, hoofdstuk, idx, vraag, reden, opmerking, datum FROM meldingen ORDER BY datum DESC LIMIT 300").all();
  return r.results;
}

export async function deleteReport(env, id) {
  await ensureTables(env);
  await env.DB.prepare("DELETE FROM meldingen WHERE id = ?").bind(Number(id)).run();
  return { ok: true };
}

/* ---------- Contactformulier (iedereen; komt in Beheer → Berichten) ---------- */

const SOORTEN = ["probleem", "vraag", "idee", "andere"];
// enkel een intern adres van de site (#/...), nooit een link die iets anders doet als de beheerder erop klikt
const safePage = s => { s = clean(s, 200); return /^#\/[\w\-\/?=&%.]*$/.test(s) ? s : ""; };
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export async function contact(req, env, u) {
  await rateLimits(env, [["contact", ip(req), 5, 3600], ["contact-dag", "alle", 100, 24 * 3600]]);
  const b = await req.json().catch(() => ({}));
  const bericht = clean(String(b.bericht || "").replace(/\r/g, ""), 3000).replace(/[\u0000-\u0009\u000b-\u001f]/g, "");
  if (bericht.length < 5) throw new Fout(400, "Schrijf eerst je bericht.");
  const email = clean(b.email, 200);
  if (email && !EMAIL.test(email)) throw new Fout(400, "Dit e-mailadres klopt niet. Laat het leeg als je geen antwoord nodig hebt.");
  await ensureTables(env);
  await env.DB.prepare("INSERT INTO berichten (datum, soort, naam, email, bericht, pagina, gebruiker) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(Date.now(), SOORTEN.includes(b.soort) ? b.soort : "andere", clean(b.naam, 100), email, bericht, safePage(b.pagina), u?.id || "").run();
  return { ok: true };
}

export async function listMessages(env) {
  await ensureTables(env);
  const r = await env.DB.prepare(
    `SELECT b.id, b.datum, b.soort, b.naam, b.email, b.bericht, b.pagina, b.gelezen, g.naam AS account, g.rol
     FROM berichten b LEFT JOIN gebruikers g ON g.id = b.gebruiker ORDER BY b.gelezen, b.datum DESC LIMIT 300`
  ).all();
  return r.results;
}

export async function markMessage(env, id, body) {
  await ensureTables(env);
  await env.DB.prepare("UPDATE berichten SET gelezen = ? WHERE id = ?").bind(body?.gelezen ? 1 : 0, Number(id)).run();
  return { ok: true };
}

export async function deleteMessage(env, id) {
  await ensureTables(env);
  await env.DB.prepare("DELETE FROM berichten WHERE id = ?").bind(Number(id)).run();
  return { ok: true };
}
