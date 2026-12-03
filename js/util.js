// Gedeelde hulpfuncties voor de toets en het beheer.

export function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
export function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
export function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

export function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function fmt(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); }

export function slug(s) {
  return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

const graadSlug = graad => slug(graad || "").replace(/-?(ste|de|e)-?jaar$/, "").replace(/-?jaar$/, "");

export function chapterId(vak, graad, nr) {
  return [slug(vak), graadSlug(graad), "h" + slug(nr)].filter(Boolean).join("-");
}

// Testexamen: één per vak en jaar, bv. "examen-wiskunde-1". Resultaten worden onder dit id bewaard.
export const EXAMEN_VRAGEN = 40;
export function examId(vak, graad) { return ["examen", slug(vak), graadSlug(graad)].filter(Boolean).join("-"); }
export function examFor(id, cat) {
  if (!/^examen-/.test(id || "")) return null;
  const entries = cat.filter(h => examId(h.vak, h.graad) === id);
  return entries.length ? { id, vak: entries[0].vak, graad: entries[0].graad, entries } : null;
}

/**
 * Hoofdstukformaat (data/<id>.json):
 * { id, vak, graad, nr, titel, beschrijving,
 *   onderdelen: [{ nr, titel }],
 *   vragen: [{ o: index onderdeel, v: vraag, a: [juist, fout, ...], u: uitleg }] }
 * Het eerste antwoord in `a` is altijd het juiste; de toets schudt de volgorde.
 */
export function validateChapter(c) {
  const errs = [];
  if (!c || typeof c !== "object") return ["Geen geldig hoofdstukbestand."];
  for (const k of ["id", "vak", "titel"]) if (!c[k] || typeof c[k] !== "string") errs.push(`Veld "${k}" ontbreekt.`);
  if (c.id && !/^[a-z0-9-]+$/.test(c.id)) errs.push(`Id "${c.id}" mag enkel kleine letters, cijfers en - bevatten.`);
  if (!Array.isArray(c.onderdelen) || !c.onderdelen.length) errs.push("Er zijn geen onderdelen.");
  if (!Array.isArray(c.vragen) || !c.vragen.length) errs.push("Er zijn geen vragen.");
  if (errs.length) return errs;
  c.vragen.forEach((q, i) => {
    const n = i + 1;
    if (!Number.isInteger(q.o) || q.o < 0 || q.o >= c.onderdelen.length) errs.push(`Vraag ${n}: onderdeel ${q.o} bestaat niet.`);
    if (!q.v || typeof q.v !== "string") errs.push(`Vraag ${n}: vraagtekst ontbreekt.`);
    if (!Array.isArray(q.a) || q.a.length < 2 || q.a.length > 6) errs.push(`Vraag ${n}: moet 2 tot 6 antwoorden hebben.`);
    else if (new Set(q.a.map(x => String(x).trim())).size !== q.a.length) errs.push(`Vraag ${n}: twee antwoorden zijn gelijk.`);
  });
  return errs.slice(0, 12);
}

export function catalogEntry(c) {
  return { id: c.id, vak: c.vak, graad: c.graad || "", nr: c.nr || "", titel: c.titel, vragen: c.vragen.length, bestand: `data/${c.id}.json` };
}

// Eén vraag per regel, zodat wijzigingen in git leesbaar blijven.
export function serializeChapter(c) {
  const { vragen, ...rest } = c;
  const head = JSON.stringify(rest, null, 2).replace(/\n}$/, "");
  return head + ',\n  "vragen": [\n' + vragen.map(v => "    " + JSON.stringify({ o: v.o, v: v.v, a: v.a, u: v.u || "", ...(v.k ? { k: 1 } : {}) })).join(",\n") + "\n  ]\n}\n";
}

// Vragen die enkel met de keuzes erbij te beantwoorden zijn (bv. "Welke bewering is juist?").
// Nieuwe hoofdstukken hebben daarvoor het veld k; voor oudere raden we het uit de vraagtekst.
const KEUZE_RE = [
  /\b(welke|wat)\b[^?]*\b(bewering|uitspraak|stelling|zin|zinnen|antwoord|reeks|vorm|vormen|volgorde|schrijfwijze|notatie|uitdrukking|woordenlijstvorm)\b[^?]*\b(juist|waar|fout|correct|onjuist|niet)\b/i,
  /^welke? (zin|zinnen|uitspraak|bewering|stelling|rangschikking|getal|breuk|vorm|reeks|naamwoordgroep|woordgroep)\b/i,
  /^welke?\b[^?]*\b(klopt|past|hoort)\b/i,
  /^welke?\b[^?]*\bis (geen|zeker|niet)\b/i,
  /^welke?\b[^?]*\b(kleinst|grootst|verst|dichtst)(e|en)?\b(?!\s+gemene)/i,   // "Welk getal is het kleinste?", niet "grootste gemene deler"
  /\bvan de volgende\b|\bwelke van (deze|de)\b|\b(waar of onwaar|juist of fout)\b/i
];
export function needsChoices(q) { return !!q.k || q.a.length <= 2 || KEUZE_RE.some(r => r.test(q.v)); }

// Loopt de batch-opdracht voor een voorstel nog bij Claude? (gedeeld door site en server)
export const taakLoopt = t => !!(t && t.batch && !t.klaar && !t.fout);

export function sortCatalog(list) {
  const num = s => parseFloat(String(s).replace(",", ".")) || 0;
  return list.slice().sort((a, b) =>
    a.vak.localeCompare(b.vak, "nl") || String(a.graad).localeCompare(String(b.graad), "nl") || num(a.nr) - num(b.nr) || a.titel.localeCompare(b.titel, "nl"));
}
