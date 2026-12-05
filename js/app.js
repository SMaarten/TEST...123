import { lsGet, lsSet, lsDel, esc, shuffle, fmt, sortCatalog, catalogEntry, needsChoices, examId, examFor, EXAMEN_VRAGEN } from "./util.js";
import { api, apiUrl, serverStatus } from "./api.js";
import * as account from "./account.js";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
export const VRAGEN_PER_TOETS = 20;
const LS_LIMIT = "gebuisd.limit";
const LS_MODE = "gebuisd.modus";   // laatst gekozen manier: mc (meerkeuze) of open (zelf antwoorden)
// Hoofdstukken die op dit toestel klaarstaan: net online gezet (GitHub Pages bouwt nog) of enkel lokaal uitgeprobeerd.
export const LS_LOCAL = "gebuisd.local";

const $ = id => document.getElementById(id);

/* ---------- Gegevens laden ---------- */

let catalogCache = null;

export async function loadCatalog(force) {
  if (catalogCache && !force) return catalogCache;
  let remote = [];
  try {
    const r = await fetch("data/catalog.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    remote = (await r.json()).hoofdstukken || [];
  } catch (e) {
    if (location.protocol === "file:") throw new Error("Open de site via een webserver (bv. GitHub Pages of `python3 -m http.server`), niet als los bestand: de browser blokkeert dan het laden van de vragen.");
    throw new Error("De lijst met hoofdstukken kon niet geladen worden.");
  }
  // lokale kopieën opruimen zodra de online versie er is
  const local = lsGet(LS_LOCAL, {});
  let changed = false;
  for (const id of Object.keys(local)) {
    const onl = remote.find(h => h.id === id);
    if (local[id].published && onl && onl.vragen === local[id].chapter.vragen.length) { delete local[id]; changed = true; }
  }
  if (changed) lsSet(LS_LOCAL, local);
  const list = remote.filter(h => !local[h.id]);
  for (const [id, l] of Object.entries(local)) list.push({ ...catalogEntry(l.chapter), lokaal: l.published ? "wordt online gezet" : "alleen op dit toestel" });
  catalogCache = sortCatalog(list);
  return catalogCache;
}

export function clearCatalogCache() { catalogCache = null; }

async function loadChapter(id) {
  const local = lsGet(LS_LOCAL, {});
  if (local[id]) return local[id].chapter;
  const cat = await loadCatalog();
  const entry = cat.find(h => h.id === id);
  if (!entry) throw new Error("Dit hoofdstuk bestaat niet (meer).");
  const r = await fetch(entry.bestand, { cache: "no-cache" });
  if (!r.ok) throw new Error("Het hoofdstuk kon niet geladen worden.");
  return r.json();
}

/* ---------- Router ---------- */

function show(view) {
  for (const v of ["viewHome", "viewTest", "viewAdmin"]) $(v).hidden = v !== view;
  const bar = view === "viewTest";
  $("bar").hidden = !bar;
  document.body.classList.toggle("has-bar", bar);
  $("loadMsg").hidden = true;
}

function message(text, isErr) {
  const m = $("loadMsg");
  m.textContent = text;
  m.classList.toggle("err", !!isErr);
  m.hidden = false;
}

function crumbs(items) {
  items = items.filter(([, href]) => href !== "#/");   // "Home" staat al als knop bovenaan
  $("crumbs").innerHTML = items.map(([label, href]) => href ? `<a href="${href}">${esc(label)}</a>` : `<span>${esc(label)}</span>`).join("<span aria-hidden=\"true\">›</span>");
}

let vorigePagina = "#/";   // voor het contactformulier: waar kwam de bezoeker vandaan?

async function route() {
  clearTimeout(draftTimer);
  saveRun();
  // de vorige toets is bewaard; zo kan niets ze nog onder een ander hoofdstuk wegschrijven
  state = null;
  exam = null;
  clearInterval(tick);
  const h = location.hash.replace(/^#\/?/, "");
  const [path, query] = h.split("?");
  const [page, arg] = path.split("/");
  const params = new URLSearchParams(query || "");
  account.renderAccountBar();
  const page2 = (title, crumb) => { show("viewAdmin"); crumbs([["Alle hoofdstukken", "#/"], [crumb]]); document.title = `${title} · TEST...123`; return $("viewAdmin"); };
  try {
    if (page === "aangemeld") {
      await account.handleCallback(page2("Inloggen", "Inloggen"), params);
    } else if (page === "login") {
      await account.renderLogin(page2("Inloggen", "Inloggen"), params);
    } else if (page === "mijn") {
      await account.renderMine(page2("Mijn account", "Mijn account"));
    } else if (page === "klassen") {
      await account.renderClasses(page2("Mijn klassen", "Mijn klassen"), arg ? decodeURIComponent(arg) : null);
    } else if (page === "privacy") {
      account.renderPrivacy(page2("Privacy", "Privacy"));
    } else if (page === "toets" && arg) {
      show("viewTest");
      const ch = await loadChapter(decodeURIComponent(arg));
      await openTest(ch);
    } else if (page === "examen" && arg) {
      show("viewTest");
      await openExam(decodeURIComponent(arg));
    } else if (page === "opdracht" && arg) {
      show("viewTest");
      await openAssignment(decodeURIComponent(arg));
    } else if (page === "uitleg") {
      const root = page2("Hoe het werkt", "Hoe het werkt");
      const mod = await import("./uitleg.js");
      mod.renderUitleg(root);
    } else if (page === "contact") {
      const root = page2("Contact", "Contact");
      const mod = await import("./contact.js");
      mod.renderContact(root, vorigePagina);
    } else if (page === "beheer") {
      show("viewAdmin");
      crumbs([["Alle hoofdstukken", "#/"], ["Beheer"]]);
      document.title = "Beheer · TEST...123";
      const mod = await import("./beheer.js");
      await mod.renderAdmin($("viewAdmin"), arg);
    } else if (page === "voorstel") {
      const root = page2("Hoofdstuk voorstellen", "Hoofdstuk voorstellen");
      const mod = await import("./voorstel.js");
      await mod.renderPropose(root);
    } else {
      show("viewHome");
      crumbs([]);
      document.title = "TEST...123 Oefentoetsen";
      await renderHome();
    }
  } catch (e) {
    console.error(e);
    $("viewTest").hidden = true;
    $("bar").hidden = true;
    message(e.message || String(e), true);
  }
  if (page !== "contact") vorigePagina = location.hash || "#/";
  window.scrollTo({ top: 0 });
}

/* ---------- Startpagina ---------- */

const dag = ts => new Date(ts).toLocaleDateString("nl-BE", { weekday: "short", day: "numeric", month: "short" });
const chapterNames = (ids, cat) => ids.map(id => cat.find(h => h.id === id)).filter(Boolean).map(h => `${h.vak} ${h.nr ? "H" + h.nr : h.titel}`).join(", ");

async function renderHome() {
  const el = $("catalog");
  el.innerHTML = `<p class="sub"><span class="spin"></span>Hoofdstukken laden…</p>`;
  const cat = await loadCatalog(true);
  // laatste score per hoofdstuk: van de server als je ingelogd bent, anders uit deze browser
  let last = {};
  let tasks = [];
  if (account.loggedIn()) {
    const [hist, opdr] = await Promise.all([account.serverHistory().catch(() => []), account.myAssignments().catch(() => [])]);
    for (const r of hist) if (!last[r.hoofdstuk]) last[r.hoofdstuk] = { s: r.score, n: r.n };
    tasks = opdr;
  } else {
    const ids = new Set(cat.flatMap(h => [h.id, examId(h.vak, h.graad)]));
    for (const id of ids) { const x = lsGet(`gebuisd.${id}.hist`, [])[0]; if (x) last[id] = { s: x.s, n: x.n || 20 }; }
  }
  if (!cat.length) { el.innerHTML = `<p class="panel">Er zijn nog geen hoofdstukken. Voeg er een toe.</p>`; return; }
  const byVak = new Map();
  for (const h of cat) { if (!byVak.has(h.vak)) byVak.set(h.vak, []); byVak.get(h.vak).push(h); }
  el.innerHTML = taskCards(tasks, cat) + [...byVak].map(([vak, list]) => `
    <section class="vak"><h2>${esc(vak)}</h2><div class="cards">
      ${list.map(h => {
        const best = last[h.id] ? ` · laatste ${last[h.id].s}/${last[h.id].n}` : "";
        return `<a class="card" href="#/toets/${encodeURIComponent(h.id)}">
          <span class="k">${esc([h.graad, h.nr ? "Hoofdstuk " + h.nr : ""].filter(Boolean).join(" · "))}</span>
          <b>${esc(h.titel)}</b>
          <span class="meta">${h.vragen} vragen${best}${h.lokaal ? ` · <em>${esc(h.lokaal)}</em>` : ""}</span>
        </a>`;
      }).join("")}
      ${examCards(vak, list, last)}
    </div></section>`).join("");
}

// Opdrachten van je leerkracht(en): eerst wat nog moet gebeuren, dan wat de laatste twee weken af is.
function taskCards(tasks, cat) {
  const now = Date.now();
  const recent = 14 * 24 * 3600 * 1000;
  const todo = tasks.filter(o => !o.gemaakt).sort((a, b) => (a.deadline || Infinity) - (b.deadline || Infinity));
  const done = tasks.filter(o => o.gemaakt && now - o.aangemaakt < recent);
  const list = [...todo, ...done].slice(0, 12);
  if (!list.length) return "";
  return `<section class="vak opdrachten"><h2>Mijn opdrachten</h2><div class="cards">
    ${list.map(o => {
      const late = !o.gemaakt && o.deadline && o.deadline < now;
      const stat = o.gemaakt ? `gemaakt · beste ${Math.round((o.beste || 0) * 100)}%` : late ? "deadline voorbij" : "nog te maken";
      return `<a class="card task${o.gemaakt ? " done" : ""}${late ? " late" : ""}" href="#/opdracht/${encodeURIComponent(o.id)}">
        <span class="k">${esc(o.klas)}${o.deadline ? " · tegen " + esc(dag(o.deadline)) : ""}</span>
        <b>${esc(o.titel || chapterNames(o.hoofdstukken, cat) || "Opdracht")}</b>
        <span class="meta">${o.vragen} vragen · ${stat}</span>
      </a>`;
    }).join("")}
  </div></section>`;
}

// Per jaar met minstens twee hoofdstukken: een testexamen waarin je zelf de hoofdstukken kiest.
function examCards(vak, list, last) {
  const graden = new Map();
  for (const h of list) graden.set(h.graad, (graden.get(h.graad) || 0) + 1);
  return [...graden].filter(([, n]) => n >= 2).map(([graad, n]) => {
    const id = examId(vak, graad);
    const best = last[id] ? ` · laatste ${last[id].s}/${last[id].n}` : "";
    return `<a class="card exam" href="#/examen/${encodeURIComponent(id)}">
      <span class="k">${esc([graad, "Testexamen"].filter(Boolean).join(" · "))}</span>
      <b>Testexamen ${esc(vak)}</b>
      <span class="meta">${EXAMEN_VRAGEN} vragen uit ${n} hoofdstukken naar keuze${best}</span>
    </a>`;
  }).join("");
}

/* ---------- Toets ---------- */

let ch = null;      // huidig hoofdstuk (bij een examen of opdracht: de hoofdstukken samengevoegd)
let exam = null;    // examen of opdracht: { id, soort, titel, vak, graad, entries, n, vast, deadline, klas }, anders null
let state = null;   // huidige toets, oefening of reeks flitskaarten
let tick = null;
let pendingConfirm = false;
let draftTimer = null;
let checking = new Set();   // open vragen die nu verbeterd worden (nieuwe Set per toets)
let reportOpen = -1;        // vraag waarvan het meldformulier openstaat

const key = k => `gebuisd.${ch.id}.${k}`;
const OEFEN_VRAGEN = 20;     // hoogstens zoveel vragen bij "mijn fouten" en flitskaarten
const ONDERDEEL_VRAGEN = 10; // een zwak onderdeel oefenen

function migrateOldKeys() {
  // eerdere versie van de site bewaarde enkel hoofdstuk 3 wiskunde onder deze sleutels
  if (ch.id !== "wiskunde-1-h3") return;
  const old = lsGet("h3toets.history", null);
  if (old && !lsGet(key("hist"), null)) lsSet(key("hist"), old.map(h => ({ ...h, n: 20 })));
  const seen = lsGet("h3toets.seen", null);
  if (seen && !lsGet(key("seen"), null)) lsSet(key("seen"), seen);
  lsDel("h3toets.history"); lsDel("h3toets.seen");
}

/* ---------- Al gekregen vragen en fouten (per hoofdstuk, met account ook op de server) ---------- */

const seenKey = id => `gebuisd.${id}.seen`;
const foutKey = id => `gebuisd.${id}.fout`;

async function syncChapter(c) {
  if (!account.loggedIn()) return;
  await Promise.all([
    // al gekregen: samenvoegen
    account.getSeen(c.id).then(remote => lsSet(seenKey(c.id), [...new Set([...lsGet(seenKey(c.id), []), ...remote])])).catch(() => {}),
    // fouten: de server is de waarheid (een vraag die je elders juist had, moet hier ook weg);
    // staat er op de server nog niets, dan gaan de fouten van dit toestel mee
    account.getMistakes(c.id).then(remote => {
      const local = lsGet(foutKey(c.id), []);
      if (!remote.length && local.length) return account.putMistakes(c.id, local);
      lsSet(foutKey(c.id), remote);
    }).catch(() => {})
  ]);
}

// Waar komt vraag `id` van het huidige (samengevoegde) hoofdstuk vandaan?
const srcOf = id => { const q = ch.vragen[id]; return { h: q.src || ch.id, i: q.si ?? id }; };

// Na verbeteren: juist beantwoorde vragen uit de fouten, fout beantwoorde erin.
function noteMistakes(items) {
  const per = new Map();
  for (const { id, right } of items) {
    const { h, i } = srcOf(id);
    if (!per.has(h)) per.set(h, new Set(lsGet(foutKey(h), [])));
    if (right) per.get(h).delete(i); else per.get(h).add(i);
  }
  for (const [h, set] of per) {
    const ids = [...set].slice(-2000);
    lsSet(foutKey(h), ids);
    if (account.loggedIn()) account.putMistakes(h, ids).catch(() => {});
  }
}

// Fouten van het huidige hoofdstuk (of de gekozen hoofdstukken), als nummers in ch.vragen.
function mistakeIds() {
  if (!ch.parts) return lsGet(foutKey(ch.id), []).filter(i => ch.vragen[i]);
  const out = [];
  let off = 0;
  for (const c of ch.parts) { out.push(...lsGet(foutKey(c.id), []).filter(i => c.vragen[i]).map(i => i + off)); off += c.vragen.length; }
  return out;
}

// Vragen in de volgorde van de onderdelen (zo krijgt elk onderdeel één kop).
const byOnderdeel = ids => ids.slice().sort((a, b) => ch.vragen[a].o - ch.vragen[b].o || a - b);

/* ---------- Openen ---------- */

function resume(saved) {
  state = { mode: "mc", open: [], drafts: [], ...saved };
  delete state.done;   // van een eerdere versie
  state.start = Date.now() - (saved.elapsedAtSave || 0) * 1000;
  if (state.mode === "kaart") { showBar(false); renderCards(); renderHistory(); return; }
  showBar(true);
  render();
  startTimer();
}

async function openTest(chapter) {
  ch = chapter;
  await syncChapter(ch);
  migrateOldKeys();
  document.title = `${ch.titel} · TEST...123`;
  crumbs([["Alle hoofdstukken", "#/"], [ch.vak], [ch.nr ? "Hoofdstuk " + ch.nr : ch.titel]]);
  $("tEyebrow").textContent = [ch.vak, ch.graad, ch.nr ? "Hoofdstuk " + ch.nr : ""].filter(Boolean).join(" · ");
  $("tTitle").textContent = ch.titel;
  $("tSub").textContent = `${Math.min(VRAGEN_PER_TOETS, ch.vragen.length)} vragen uit alle onderdelen. ${ch.beschrijving || ""}`.trim();
  $("limit").value = lsGet(LS_LIMIT, "0");

  const saved = lsGet(key("run"), null);
  if (saved && !saved.submitted && !saved.chs && saved.ids.every(i => ch.vragen[i])) resume(saved);
  else await showChooser();
}

/* ---------- Testexamen en opdracht: meerdere hoofdstukken in één toets ---------- */

async function openExam(id) {
  const hash = location.hash;
  const ex = examFor(id, await loadCatalog());
  if (location.hash !== hash) return;   // intussen naar een andere pagina
  if (!ex) throw new Error("Dit examen bestaat niet (meer).");
  await openMulti({ ...ex, soort: "examen", titel: `Testexamen ${ex.vak}`, n: EXAMEN_VRAGEN, vast: false });
}

async function openAssignment(oid) {
  if (!account.loggedIn()) return account.loginFirst(location.hash);
  const hash = location.hash;
  const [o, cat] = await Promise.all([account.getAssignment(oid), loadCatalog()]);
  if (location.hash !== hash) return;
  const entries = o.hoofdstukken.map(id => cat.find(h => h.id === id)).filter(Boolean);
  if (!entries.length) throw new Error("De hoofdstukken van deze opdracht staan niet meer op de site.");
  const vak = [...new Set(entries.map(e => e.vak))].join(", ");
  await openMulti({
    id: "opdracht-" + o.id, soort: "opdracht", titel: o.titel || `Opdracht ${chapterNames(o.hoofdstukken, cat)}`,
    vak, graad: entries[0].graad, entries, n: o.vragen, vast: true, deadline: o.deadline, klas: o.klas
  });
}

async function openMulti(ex) {
  exam = ex;
  ch = { id: ex.id, vak: ex.vak, graad: ex.graad, nr: "", titel: ex.titel, examen: true, onderdelen: [], vragen: [] };
  document.title = `${ex.titel} · TEST...123`;
  crumbs([["Alle hoofdstukken", "#/"], ex.soort === "opdracht" ? ["Opdracht"] : [ex.vak], ...(ex.soort === "examen" ? [["Testexamen"]] : [])]);
  $("tEyebrow").textContent = (ex.soort === "opdracht" ? [ex.klas, "Opdracht"] : [ex.vak, ex.graad, "Testexamen"]).filter(Boolean).join(" · ");
  $("tTitle").textContent = ex.titel;
  $("tSub").textContent = ex.vast ? multiSub(ex.entries) : `${ex.n} vragen uit de hoofdstukken die je kiest.`;
  $("limit").value = lsGet(LS_LIMIT, "0");

  // lopend examen hervatten, als de hoofdstukken intussen niet veranderd zijn
  const saved = lsGet(key("run"), null);
  if (saved && !saved.submitted && Array.isArray(saved.chs) && Array.isArray(saved.chn)) {
    try {
      const parts = await Promise.all(saved.chs.map(loadChapter));
      if (exam !== ex) return;
      if (parts.every((c, i) => c.vragen.length === saved.chn[i])) {
        ch = mergeChapters(parts);
        if (saved.ids.every(i => ch.vragen[i])) { $("tSub").textContent = multiSub(parts); return resume(saved); }
      }
    } catch {}
    if (exam !== ex) return;
  }
  await showChooser();
}

// De hoofdstukken als één "hoofdstuk": elk hoofdstuk wordt een onderdeel. Elke vraag onthoudt
// uit welk hoofdstuk (src) en met welk nummer (si) ze komt, voor de verbetering, de fouten en meldingen.
function mergeChapters(parts) {
  const vragen = [];
  parts.forEach((c, o) => c.vragen.forEach((q, si) => vragen.push({ ...q, o, src: c.id, si })));
  return {
    id: exam.id, vak: exam.vak, graad: exam.graad, nr: "", titel: exam.titel, examen: true, n: exam.n,
    parts, chs: parts.map(c => c.id), chn: parts.map(c => c.vragen.length),
    onderdelen: parts.map(c => ({ nr: c.nr ? "H" + c.nr : "", titel: c.titel })),
    vragen
  };
}

function multiSub(parts) {
  const vakken = new Set(parts.map(c => c.vak)).size;
  const names = parts.map(c => `${vakken > 1 ? c.vak + " " : ""}${c.nr ? "H" + c.nr : c.titel}`);
  const dl = exam.deadline ? ` Maken vóór ${dag(exam.deadline)}.` : "";
  return `${exam.n} vragen uit ${names.length === 1 ? "hoofdstuk" : "de hoofdstukken"} ${names.join(", ")}.${dl}`;
}

function multiSetupHtml() {
  if (exam.vast) {
    const late = exam.deadline && exam.deadline < Date.now();
    return `<h2>Deze opdracht gaat over</h2>
      <ul class="plain">${exam.entries.map(h => `<li><b>${esc(h.vak)} ${esc(h.nr ? "H" + h.nr : "")}</b> ${esc(h.titel)}</li>`).join("")}</ul>
      <p class="hint">${exam.deadline ? `Maken vóór <b>${esc(dag(exam.deadline))}</b>${late ? " (de deadline is voorbij, maar je kan ze nog maken)" : ""}. ` : ""}Je leerkracht ziet je score.</p>
      <p class="qerr" id="exErr" role="alert" hidden></p>`;
  }
  const keuze = lsGet(key("keuze"), null);
  const on = h => !keuze || keuze.includes(h.id);
  return `<h2>Welke hoofdstukken wil je meenemen?</h2>
    <div class="picks">${exam.entries.map(h => `<label class="pick"><input type="checkbox" value="${esc(h.id)}"${on(h) ? " checked" : ""}>
      <span><b>${esc(h.nr ? "Hoofdstuk " + h.nr : h.titel)}</b>${h.nr ? ` ${esc(h.titel)}` : ""}<small>${h.vragen} vragen in de vragenbank</small></span></label>`).join("")}</div>
    <p class="hint">Het examen telt ${exam.n} vragen. Een hoofdstuk met meer vragen in de vragenbank krijgt er meer.</p>
    <p class="qerr" id="exErr" role="alert" hidden></p>`;
}

// Gekozen hoofdstukken laden en dan een toets (mode), "mijn fouten" of flitskaarten starten.
async function startMulti(mode, oefen) {
  const box = $("test");
  const ids = exam.vast ? exam.entries.map(h => h.id) : [...box.querySelectorAll(".picks input:checked")].map(i => i.value);
  const err = $("exErr");
  if (!ids.length) { err.textContent = "Kies minstens één hoofdstuk."; err.hidden = false; return; }
  if (!exam.vast) lsSet(key("keuze"), ids);
  const ex = exam;
  const controls = [...box.querySelectorAll("button, input")];
  controls.forEach(b => { b.disabled = true; });
  let parts;
  try {
    parts = await Promise.all(ids.map(loadChapter));
    await Promise.all(parts.map(syncChapter));
  } catch (e) {
    if (exam !== ex) return;
    controls.forEach(b => { b.disabled = false; });
    err.textContent = e.message || "De hoofdstukken konden niet geladen worden.";
    err.hidden = false;
    return;
  }
  if (exam !== ex || state) return;
  ch = mergeChapters(parts);
  $("tSub").textContent = multiSub(parts);
  if (!oefen) return newTest(mode);
  if (oefen === "kaart") return newCards();
  const fouten = mistakeIds();
  if (!fouten.length) {
    controls.forEach(b => { b.disabled = false; });
    err.textContent = "Je hebt nog geen fouten in deze hoofdstukken. Vragen die je fout beantwoordt, komen hier.";
    err.hidden = false;
    return;
  }
  newTest(lastMode(), byOnderdeel(shuffle(fouten).slice(0, OEFEN_VRAGEN)), "fouten");
}

/* ---------- Keuze bij het begin ---------- */

function showBar(on) {
  $("bar").hidden = !on;
  document.body.classList.toggle("has-bar", on);
}

let canGrade = false;   // kan de server open antwoorden verbeteren?
const lastMode = () => canGrade ? lsGet(LS_MODE, "mc") : "mc";

// Bij elke nieuwe toets: meerkeuze of zelf antwoorden, of oefenen (fouten, flitskaarten).
async function showChooser() {
  const c = ch;
  clearInterval(tick);
  clearTimeout(draftTimer);
  if (ch) lsDel(key("run"));
  state = null;
  reportOpen = -1;
  checking = new Set();
  const s = await serverStatus();
  if (ch !== c || state) return;   // intussen naar een ander hoofdstuk of al een toets gestart
  canGrade = !!s.verbeteren;
  showBar(false);
  $("result").hidden = true;
  $("timer").textContent = "0:00";
  $("timer").classList.remove("warn");
  const last = lsGet(LS_MODE, "mc");
  const wat = !exam ? "deze toets" : exam.soort === "opdracht" ? "de opdracht" : "het examen";
  // zonder verbeteren (geen server): enkel meerkeuze
  const modes = canGrade ? `<div class="modes">
      <button type="button" class="mode${last === "mc" ? " last" : ""}" data-mode="mc"><b>Meerkeuze</b><span>Kies telkens uit enkele antwoorden. Na het indienen zie je wat juist was.</span></button>
      <button type="button" class="mode${last === "open" ? " last" : ""}" data-mode="open"><b>Zelf antwoorden</b><span>Typ bij elke vraag zelf je antwoord en krijg meteen verbetering. Een paar vragen hebben toch keuzes.</span></button>
    </div>` : `<div class="row"><button type="button" class="btn primary" data-mode="mc">Start ${wat}</button></div>`;
  // oefenen telt niet mee voor de scores; niet bij een opdracht (die is een toets voor de leerkracht)
  let oefen = "";
  if (!exam || exam.soort === "examen") {
    const nf = exam ? -1 : mistakeIds().length;
    const foutTekst = nf === 0 ? "Nog geen fouten. Vragen die je fout beantwoordt, komen hier terug."
      : `Opnieuw de vragen die je fout had${exam ? " in de gekozen hoofdstukken" : ""}. Beantwoord je een vraag juist, dan verdwijnt ze uit de lijst.`;
    oefen = `<h2 class="oefen-h">Oefenen <span class="muted">· telt niet mee voor je scores</span></h2>
      <div class="modes">
        <button type="button" class="mode" data-oefen="fouten"${nf === 0 ? " disabled" : ""}><b>Mijn fouten${nf > 0 ? ` (${nf})` : ""}</b><span>${foutTekst}</span></button>
        <button type="button" class="mode" data-oefen="kaart"><b>Flitskaarten</b><span>Lees de vraag, denk aan het antwoord en draai de kaart om. Wat je nog niet wist, komt terug.</span></button>
      </div>`;
  }
  $("test").innerHTML = `<div class="panel chooser">
    ${exam ? multiSetupHtml() : ""}
    ${canGrade ? `<h2>Hoe wil je ${wat} maken?</h2>` : ""}
    ${modes}
    ${oefen}
  </div>`;
  renderHistory();
  if (!exam) $("test").querySelector(".mode.last")?.focus({ preventScroll: true });
}

/* ---------- Vragen kiezen ---------- */

// Verdeel de vragen over de onderdelen, in verhouding tot hun aantal vragen in de bank
// (elk onderdeel minstens 1, nooit meer dan het heeft).
export function allocate(counts, total = VRAGEN_PER_TOETS) {
  const sum = counts.reduce((a, b) => a + b, 0);
  total = Math.min(total, sum);
  if (!total) return counts.map(() => 0);
  const share = counts.map(n => total * n / sum);
  const alloc = counts.map((n, i) => n ? Math.min(n, Math.max(1, Math.floor(share[i]))) : 0);
  let diff = total - alloc.reduce((a, b) => a + b, 0);
  while (diff > 0) {  // tekort: geef aan het onderdeel dat het verst onder zijn aandeel zit
    let best = -1;
    alloc.forEach((a, i) => { if (a < counts[i] && (best < 0 || share[i] - a > share[best] - alloc[best])) best = i; });
    alloc[best]++; diff--;
  }
  while (diff < 0) {  // te veel (door het minimum van 1): neem af van wie het verst boven zijn aandeel zit
    let best = -1;
    alloc.forEach((a, i) => { if (a > 1 && (best < 0 || a - share[i] > alloc[best] - share[best])) best = i; });
    if (best < 0) break;
    alloc[best]--; diff++;
  }
  return alloc;
}

// Kies `total` vragen uit hoofdstuk c, verdeeld over zijn onderdelen; vragen die je al kreeg, eerst overslaan.
function pickFrom(c, total) {
  const k = seenKey(c.id);
  let seen = lsGet(k, []).filter(i => c.vragen[i]);
  let picked = [];
  const ids = c.onderdelen.map((_, sec) => c.vragen.map((q, i) => q.o === sec ? i : -1).filter(i => i >= 0));
  const alloc = allocate(ids.map(l => l.length), total);
  ids.forEach((secIds, sec) => {
    let fresh = secIds.filter(i => !seen.includes(i));
    if (fresh.length < alloc[sec]) {
      // alle vragen van dit onderdeel gezien: opnieuw beginnen
      seen = seen.filter(i => c.vragen[i].o !== sec);
      fresh = secIds;
    }
    picked.push(...shuffle(fresh).slice(0, alloc[sec]));
  });
  // minder vragen dan onderdelen (kan bij een examen): elk onderdeel kreeg er één, houd er willekeurig `total` over
  if (picked.length > total) { const keep = new Set(shuffle(picked).slice(0, total)); picked = picked.filter(i => keep.has(i)); }
  const all = seen.concat(picked);
  lsSet(k, all);
  if (account.loggedIn()) account.putSeen(c.id, all).catch(() => {});
  return picked;
}

// Examen of opdracht: de vragen over de hoofdstukken verdelen naar het aantal vragen in hun vragenbank.
// De gekozen vragen tellen ook als "al gekregen" voor de gewone toets van dat hoofdstuk.
function pickMulti(total) {
  const alloc = allocate(ch.parts.map(c => c.vragen.length), total);
  const out = [];
  let off = 0;
  ch.parts.forEach((c, i) => { out.push(...pickFrom(c, alloc[i]).map(x => x + off)); off += c.vragen.length; });
  return out;
}

const pickQuestions = total => ch.parts ? pickMulti(total) : pickFrom(ch, total);

// Eén zwak onderdeel oefenen: eerst je fouten uit dat onderdeel, aangevuld met andere vragen eruit.
function pickSection(sec) {
  const all = ch.vragen.map((q, i) => q.o === sec ? i : -1).filter(i => i >= 0);
  const fout = new Set(mistakeIds());
  const first = shuffle(all.filter(i => fout.has(i)));
  const rest = shuffle(all.filter(i => !fout.has(i)));
  return first.concat(rest).slice(0, ONDERDEEL_VRAGEN).sort((a, b) => a - b);
}

/* ---------- Toets (ook "mijn fouten" en een onderdeel oefenen) ---------- */

// oefen: null (toets, telt mee), "fouten" of "onderdeel" (oefening, telt niet mee)
function newTest(mode = "mc", ids = null, oefen = null) {
  ids = ids || pickQuestions(ch.n || VRAGEN_PER_TOETS);
  if (!oefen) lsSet(LS_MODE, mode);
  checking = new Set();
  reportOpen = -1;
  showBar(true);
  state = {
    mode,
    oefen,
    open: ids.map(() => null),     // zelf antwoorden: { t: antwoord, ok, fb: feedback }
    drafts: ids.map(() => ""),
    ids,
    orders: ids.map(i => shuffle(ch.vragen[i].a.map((_, k) => k))),
    answers: ids.map(() => null),
    submitted: false,
    start: Date.now(),
    elapsed: 0,
    limit: oefen ? 0 : Number($("limit").value) || 0,
    ...(ch.parts ? { chs: ch.chs, chn: ch.chn } : {})
  };
  saveRun();
  render();
  startTimer();
  window.scrollTo({ top: 0 });
}

function startOefen(kind, sec) {
  if (kind === "kaart") return newCards();
  if (kind === "onderdeel") return newTest(lastMode(), pickSection(sec), "onderdeel");
  const fouten = mistakeIds();
  if (fouten.length) newTest(lastMode(), byOnderdeel(shuffle(fouten).slice(0, OEFEN_VRAGEN)), "fouten");
  else showChooser();
}

function saveRun() {
  if (!state || !ch) return;
  if (state.submitted) { lsDel(key("run")); return; }
  lsSet(key("run"), { ...state, elapsedAtSave: elapsedNow() });
}

function elapsedNow() { return state.submitted ? state.elapsed : (Date.now() - state.start) / 1000; }

function updateTimer() {
  const el = $("timer");
  const e = elapsedNow();
  if (state.limit && !state.submitted) {
    const left = state.limit * 60 - e;
    el.textContent = fmt(left);
    el.title = "Resterende tijd";
    el.classList.toggle("warn", left <= 60);
    if (left <= 0) submit(true);
  } else {
    el.textContent = fmt(e);
    el.title = state.submitted ? "Gebruikte tijd" : "Verstreken tijd";
    el.classList.remove("warn");
  }
}

function startTimer() { clearInterval(tick); updateTimer(); tick = setInterval(updateTimer, 500); }

function secLabel(s) { return ch.onderdelen[s].nr || (ch.examen ? "•" : String(s + 1)); }

const OEFEN_LABEL = { fouten: "Mijn fouten oefenen", onderdeel: "Onderdeel oefenen" };

function render() {
  if (state.mode === "kaart") return renderCards();
  let html = state.oefen ? `<p class="panel oefenband"><b>${OEFEN_LABEL[state.oefen]}</b> · telt niet mee voor je scores</p>` : "";
  let lastSec = -1;
  state.ids.forEach((id, qi) => {
    const q = ch.vragen[id];
    if (q.o !== lastSec) {
      if (lastSec >= 0) html += "</section>";
      html += `<section class="sec"><h2><span class="secnr">${esc(secLabel(q.o))}</span>${esc(ch.onderdelen[q.o].titel)}</h2>`;
      lastSec = q.o;
    }
    html += qHtml(qi);
  });
  if (lastSec >= 0) html += "</section>";
  $("test").innerHTML = html;
  renderResult();
  updateProgress();
  renderHistory();
}

const isOpen = qi => state.mode === "open" && !needsChoices(ch.vragen[state.ids[qi]]);
// meerkeuze: verbetering na het indienen; zelf antwoorden: meteen, zodra de vraag een antwoord heeft
const isDone = qi => state.submitted || (state.mode === "open" && state.answers[qi] !== null);

function qHtml(qi) {
  const q = ch.vragen[state.ids[qi]];
  const n = qi + 1;
  const chosen = state.answers[qi];
  const done = isDone(qi);
  let cls = "q";
  if (done) cls += chosen === 0 ? " right" : " wrong";
  let html = `<div class="${cls}" id="q${qi}"><div class="qhead"><span class="qnr">${n}</span><p class="qtext">${esc(q.v)}</p></div>`;
  if (isOpen(qi)) {
    const o = state.open[qi];
    if (!done) {
      const busy = checking.has(qi);
      html += `<div class="answer"><textarea rows="2" maxlength="500" data-q="${qi}" aria-label="Jouw antwoord op vraag ${n}" placeholder="Typ je antwoord…" ${busy ? "disabled" : ""}>${esc(state.drafts[qi] || "")}</textarea>
        <button type="button" class="btn primary" data-check="${qi}" ${busy ? "disabled" : ""}>${busy ? `<span class="spin"></span>Verbeteren…` : "Verbeter"}</button></div>
        <p class="qerr" id="qerr${qi}" role="alert" hidden></p>`;
    } else if (o) {
      html += `<p class="given"><span class="muted">Jouw antwoord:</span> ${esc(o.t)}</p>`;
    }
  } else {
    html += `<div class="opts" role="radiogroup" aria-label="Vraag ${n}">`;
    state.orders[qi].forEach((oi, pos) => {
      let oc = "opt";
      if (chosen === oi) oc += " sel";
      if (done) {
        if (oi === 0) oc += " is-correct";
        else if (chosen === oi) oc += " is-wrong";
      }
      html += `<button type="button" class="${oc}" role="radio" aria-checked="${chosen === oi}" data-q="${qi}" data-o="${oi}" ${done ? "disabled" : ""}><span class="letter">${LETTERS[pos]}</span><span class="val">${esc(q.a[oi])}</span></button>`;
    });
    html += "</div>";
  }
  if (done) {
    const lead = chosen === null ? "Niet beantwoord." : chosen === 0 ? "Juist!" : "Fout.";
    const o = isOpen(qi) ? state.open[qi] : null;
    let body = esc(o?.fb || "");
    if (isOpen(qi) && chosen !== 0) body += `${body ? " " : ""}Juist antwoord: <strong>${esc(q.a[0])}</strong>.`;
    html += `<p class="expl"><b>${lead}</b>${body}${body && q.u ? "<br>" : ""}${esc(q.u)}</p>`;
    html += reportHtml(qi);
  }
  return html + "</div>";
}

function rerenderQ(qi) {
  if (state?.mode === "kaart") return renderCards();
  const el = $("q" + qi);
  if (el) el.outerHTML = qHtml(qi);
}

async function checkOpen(qi) {
  if (!state || isDone(qi) || checking.has(qi)) return;
  const ta = $("test").querySelector(`textarea[data-q="${qi}"]`);
  const antwoord = (ta ? ta.value : state.drafts[qi] || "").trim();
  const err = $("qerr" + qi);
  if (!antwoord) { if (err) { err.textContent = "Typ eerst een antwoord."; err.hidden = false; } ta?.focus(); return; }
  const run = state;
  const id = state.ids[qi];
  state.drafts[qi] = antwoord;
  const busy = checking;   // een antwoord dat terugkomt na een nieuwe toets, raakt die niet
  busy.add(qi);
  rerenderQ(qi);
  try {
    const { h, i } = srcOf(id);
    // ingelogd: de login meesturen, zodat de limiet per leerling telt en niet die van het hele schoolnetwerk
    const r = await api("/verbeter", { method: "POST", auth: account.loggedIn(), body: { hoofdstuk: h, index: i, vraag: ch.vragen[id].v, antwoord } });
    busy.delete(qi);
    if (state !== run || state.submitted) return;
    state.open[qi] = { t: antwoord, ok: !!r.juist, fb: r.feedback || "" };
    state.answers[qi] = r.juist ? 0 : -1;
    saveRun();
    rerenderQ(qi);
    updateProgress();
    // door naar de volgende vraag die nog open staat
    const next = $("test").querySelector(".answer textarea:not(:disabled)");
    if (next) next.focus({ preventScroll: false });
  } catch (e) {
    busy.delete(qi);
    if (state !== run) return;
    rerenderQ(qi);
    const el = $("qerr" + qi);
    if (el) { el.textContent = e.message || "Verbeteren lukt nu even niet. Probeer opnieuw."; el.hidden = false; }
  }
}

function score() { return state.answers.filter(a => a === 0).length; }

function updateProgress() {
  if (state.mode === "kaart") return;
  const done = state.answers.filter(a => a !== null).length;
  const total = state.ids.length;
  $("progText").textContent = state.submitted ? `Ingediend · ${score()} van ${total} juist` : `${done} van ${total} beantwoord`;
  $("progBar").style.width = (state.submitted ? score() : done) / total * 100 + "%";
  $("submitBtn").textContent = state.submitted ? "Nieuwe vragen" : "Indienen";
  $("confirmMsg").hidden = true;
  pendingConfirm = false;
}

function verdict(s, n) {
  const p = s / n;
  if (p >= .9) return `Uitstekend! Je beheerst ${ch.examen ? "deze leerstof" : "dit hoofdstuk"}.`;
  if (p >= .7) return "Goed gedaan. Bekijk de fouten nog even.";
  if (p >= .5) return `Voldoende. Herhaal ${ch.examen ? "de hoofdstukken" : "de onderdelen"} met de meeste fouten.`;
  return "Nog niet voldoende. Lees de theorie opnieuw en probeer nog een toets.";
}

function renderResult() {
  const box = $("result");
  if (!state.submitted) { box.hidden = true; box.innerHTML = ""; return; }
  const s = score(), n = state.ids.length;
  let secs = "";
  ch.onderdelen.forEach((o, sec) => {
    let ok = 0, tot = 0;
    state.ids.forEach((id, qi) => { if (ch.vragen[id].o === sec) { tot++; if (state.answers[qi] === 0) ok++; } });
    if (tot) secs += `<div><b>${ok}/${tot}</b>${esc(secLabel(sec))} ${esc(o.titel)}</div>`;
  });
  const left = state.oefen ? mistakeIds().length : 0;
  const extra = state.oefen === "fouten" ? ` ${left ? `Nog ${left} vraag${left === 1 ? "" : "en"} bij je fouten.` : "Al je fouten zijn weggewerkt!"}`
    : state.oefen ? " Deze oefening telt niet mee voor je scores." : "";
  box.innerHTML = `<div class="big">${s}<small>/${n}</small></div>
    <div><p><strong>${verdict(s, n)}</strong></p><p class="sub">Tijd: ${fmt(state.elapsed)}${state.timedOut ? " · de tijd was om" : ""}. ${state.mode === "open" ? "Bij elke vraag staat het juiste antwoord, met uitleg." : "De juiste antwoorden staan in het groen, met uitleg."}${extra}</p>
    ${!state.oefen && s < n && (!exam || exam.soort === "examen") ? `<p style="margin:8px 0 0"><button type="button" class="btn small" data-oefen="fouten">Oefen je fouten</button></p>` : ""}</div>
    <div class="bysec">${secs}</div>`;
  box.hidden = false;
}

function submit(force) {
  if (state.submitted) return;
  const open = state.answers.filter(a => a === null).length;
  if (open && !force && !pendingConfirm) {
    pendingConfirm = true;
    const m = $("confirmMsg");
    m.textContent = `Nog ${open} open. Klik opnieuw om toch in te dienen.`;
    m.hidden = false;
    $("submitBtn").textContent = "Toch indienen";
    return;
  }
  state.elapsed = (Date.now() - state.start) / 1000;
  if (state.limit) state.elapsed = Math.min(state.elapsed, state.limit * 60);
  state.timedOut = !!force;
  state.submitted = true;
  // fouten bijwerken: enkel beantwoorde vragen (een open gelaten vraag zegt niets)
  noteMistakes(state.ids.map((id, qi) => ({ id, a: state.answers[qi] })).filter(x => x.a !== null).map(x => ({ id: x.id, right: x.a === 0 })));
  if (!state.oefen) {
    const onderdelen = ch.onderdelen.map((o, sec) => {
      let ok = 0, tot = 0;
      state.ids.forEach((id, qi) => { if (ch.vragen[id].o === sec) { tot++; if (state.answers[qi] === 0) ok++; } });
      return [o.nr || (ch.examen ? o.titel.slice(0, 10) : String(sec + 1)), ok, tot];
    }).filter(o => o[2]);
    const entry = { d: Date.now(), s: score(), n: state.ids.length, t: Math.round(state.elapsed), o: onderdelen, m: state.mode };
    const hist = lsGet(key("hist"), []);
    hist.unshift(entry);
    lsSet(key("hist"), hist.slice(0, 30));
    if (account.loggedIn()) {
      // naar je account; lukt dat niet (geen internet), dan later opnieuw
      const r = { hoofdstuk: ch.id, datum: entry.d, score: entry.s, n: entry.n, tijd: entry.t, onderdelen };
      account.saveResult(r).then(renderHistory).catch(() => { const q = lsGet(LS_QUEUE, []); q.push(r); lsSet(LS_QUEUE, q); });
    }
  }
  saveRun();
  render();
  updateTimer();
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

const LS_QUEUE = "gebuisd.wachtrij";

async function flushQueue() {
  const q = lsGet(LS_QUEUE, []);
  if (!q.length) return;
  const rest = [];
  for (const r of q) { try { await account.saveResult(r); } catch (e) { if (e.status !== 400) rest.push(r); } }
  lsSet(LS_QUEUE, rest);
}

/* ---------- Flitskaarten ---------- */

// Een reeks kaarten: vraag, omdraaien, "wist ik" of "wist ik niet". Wat je niet wist, komt achteraan terug
// tot je het weet. De eerste keer telt voor je fouten. Telt niet mee voor je scores.
function newCards() {
  const ids = byOnderdeel(pickQuestions(OEFEN_VRAGEN));
  reportOpen = -1;
  clearInterval(tick);
  showBar(false);
  $("result").hidden = true;
  $("timer").textContent = "–";
  state = {
    mode: "kaart", oefen: "kaart", ids,
    orders: ids.map(i => shuffle(ch.vragen[i].a.map((_, k) => k))),
    answers: ids.map(() => null),
    queue: ids.map((_, qi) => qi), tries: ids.map(() => 0), meteen: 0, flipped: false,
    submitted: false, start: Date.now(), elapsed: 0, limit: 0,
    ...(ch.parts ? { chs: ch.chs, chn: ch.chn } : {})
  };
  saveRun();
  renderCards();
  renderHistory();
  window.scrollTo({ top: 0 });
}

function renderCards() {
  const n = state.ids.length;
  if (!state.queue.length) {
    $("test").innerHTML = `<div class="panel flash">
      <h2>Klaar met deze kaarten</h2>
      <p>Je wist er <b>${state.meteen} van de ${n}</b> meteen.${state.meteen < n ? " Die andere staan nu bij je fouten, zodat je ze later nog eens kan oefenen." : ""}</p>
      <div class="row"><button type="button" class="btn primary" data-cards="meer">Nieuwe kaarten</button><button type="button" class="btn" data-cards="stop">Terug</button></div>
    </div>`;
    $("test").querySelector("[data-cards=meer]").focus({ preventScroll: true });
    return;
  }
  const qi = state.queue[0];
  const q = ch.vragen[state.ids[qi]];
  const known = n - new Set(state.queue).size;
  const choices = needsChoices(q)
    ? `<ul class="fopts">${state.orders[qi].map((oi, pos) => `<li class="${state.flipped && oi === 0 ? "ok" : ""}"><span class="letter">${LETTERS[pos]}</span>${esc(q.a[oi])}</li>`).join("")}</ul>` : "";
  $("test").innerHTML = `<div class="panel flash">
    <div class="fmeta"><span>${esc(secLabel(q.o))} ${esc(ch.onderdelen[q.o].titel)}</span><span>${known} van ${n} gekend${state.tries[qi] ? " · nog eens" : ""}</span></div>
    <div class="fprog"><i style="width:${known / n * 100}%"></i></div>
    <div class="fcard${state.flipped ? " flipped" : ""}" id="q${qi}">
      <p class="qtext">${esc(q.v)}</p>
      ${choices}
      ${state.flipped ? `<div class="fback">${needsChoices(q) ? "" : `<p class="fans">${esc(q.a[0])}</p>`}${q.u ? `<p class="u">${esc(q.u)}</p>` : ""}</div>${reportHtml(qi)}` : ""}
    </div>
    <div class="row fbtns">${state.flipped
      ? `<button type="button" class="btn primary" data-know="1">Wist ik</button><button type="button" class="btn" data-know="0">Wist ik niet</button>`
      : `<button type="button" class="btn primary" data-flip>Toon het antwoord</button>`}
      <span class="muted fkeys">${state.flipped ? "toets J of N" : "of druk op spatie"}</span></div>
  </div>`;
  if (reportOpen < 0) $("test").querySelector(".fbtns .btn")?.focus({ preventScroll: true });
}

function flipCard() { if (state?.mode === "kaart" && !state.flipped && state.queue.length) { state.flipped = true; saveRun(); renderCards(); } }

function knowCard(yes) {
  if (state?.mode !== "kaart" || !state.flipped) return;
  const qi = state.queue.shift();
  if (!state.tries[qi]) {
    if (yes) state.meteen++;
    noteMistakes([{ id: state.ids[qi], right: yes }]);
  }
  state.tries[qi]++;
  if (!yes) state.queue.push(qi);
  state.flipped = false;
  reportOpen = -1;
  saveRun();
  renderCards();
}

/* ---------- Een vraag melden die niet klopt ---------- */

const LS_GEMELD = "gebuisd.gemeld";
const reportKey = qi => { const { h, i } = srcOf(state.ids[qi]); return `${h}:${i}`; };

function reportHtml(qi) {
  if (!apiUrl()) return "";
  if (lsGet(LS_GEMELD, []).includes(reportKey(qi))) return `<p class="report muted">Bedankt, je melding is doorgestuurd.</p>`;
  if (reportOpen !== qi) return `<p class="report"><button type="button" class="linkbtn" data-report="${qi}">Klopt deze vraag niet?</button></p>`;
  return `<div class="reportform" data-rf="${qi}">
    <p><b>Wat klopt er niet?</b></p>
    <label><input type="radio" name="reden${qi}" value="antwoord" checked> Het juiste antwoord is fout</label>
    <label><input type="radio" name="reden${qi}" value="onduidelijk"> De vraag is onduidelijk</label>
    <label><input type="radio" name="reden${qi}" value="andere"> Iets anders</label>
    <textarea rows="2" maxlength="500" placeholder="Toelichting (mag leeg)" aria-label="Toelichting"></textarea>
    <div class="row"><button type="button" class="btn small primary" data-sendreport="${qi}">Versturen</button><button type="button" class="btn small" data-report="-1">Annuleren</button></div>
    <p class="qerr" role="alert" hidden></p>
  </div>`;
}

async function sendReport(qi, btn) {
  const form = btn.closest(".reportform");
  const err = form.querySelector(".qerr");
  const id = state.ids[qi];
  const { h, i } = srcOf(id);
  const run = state;
  btn.disabled = true;
  try {
    await api("/melding", { method: "POST", body: {
      hoofdstuk: h, index: i, vraag: ch.vragen[id].v,
      reden: form.querySelector("input:checked")?.value || "andere", opmerking: form.querySelector("textarea").value.trim()
    } });
    lsSet(LS_GEMELD, [...lsGet(LS_GEMELD, []), `${h}:${i}`].slice(-500));
    if (state !== run) return;
    reportOpen = -1;
    rerenderQ(qi);
  } catch (e) {
    btn.disabled = false;
    err.textContent = e.message || "Versturen lukt nu even niet.";
    err.hidden = false;
  }
}

/* ---------- Historiek en zwakke punten ---------- */

let histReq = 0;
async function renderHistory() {
  const el = $("hist");
  const id = ch.id;
  if (account.loggedIn()) {
    // historiek van je account (alle toestellen)
    const req = ++histReq;
    if (!el.dataset.loaded || el.dataset.loaded !== id) el.innerHTML = `<h3>Jouw scores</h3><p class="empty"><span class="spin"></span>Laden…</p>`;
    try {
      await flushQueue();
      const list = await account.serverHistory(id);
      if (req !== histReq || !ch || ch.id !== id) return;
      el.dataset.loaded = id;
      if (!list.length) { el.innerHTML = `<h3>Jouw scores</h3><p class="empty">Nog geen toetsen ingediend met je account. Na het indienen verschijnt je score hier, op elk toestel.</p>`; return; }
      const avg = list.reduce((a, r) => a + r.score / r.n, 0) / list.length * 100;
      el.innerHTML = weakHtml(list.map(r => r.onderdelen)) + `<h3>Jouw scores <span class="muted" style="font-weight:400;font-size:14px">· gemiddeld ${Math.round(avg)}% over ${list.length} toets${list.length > 1 ? "en" : ""}</span></h3>
        <ol>${list.slice(0, 10).map(r => histRow(r.datum, r.score, r.n, r.tijd)).join("")}</ol>
        <p style="margin:10px 0 0"><a class="linkbtn" href="#/mijn">Al mijn resultaten</a></p>`;
      return;
    } catch (e) {
      if (req !== histReq) return;
      if (!account.loggedIn()) return renderHistory();  // sessie verlopen: toon lokale scores
    }
  }
  el.dataset.loaded = "";
  const hist = lsGet(key("hist"), []);
  const loginHint = account.loggedIn() ? "" : `<p class="hint" style="margin:10px 0 0"><a href="#/login">Log in</a> om je historiek op elk toestel te zien.</p>`;
  if (!hist.length) {
    el.innerHTML = `<h3>Jouw scores</h3><p class="empty">Nog geen toetsen ingediend. Na het indienen verschijnt je score hier, zodat je je vooruitgang ziet.</p>${loginHint}`;
    return;
  }
  const pct = h => h.s / (h.n || 20);
  const avg = hist.reduce((a, h) => a + pct(h), 0) / hist.length * 100;
  const rows = hist.slice(0, 10).map(h => histRow(h.d, h.s, h.n || 20, h.t)).join("");
  el.innerHTML = weakHtml(hist.map(h => h.o || [])) + `<h3>Jouw scores <span class="muted" style="font-weight:400;font-size:14px">· gemiddeld ${Math.round(avg)}% over ${hist.length} toets${hist.length > 1 ? "en" : ""} op dit toestel</span></h3><ol>${rows}</ol>
    <p style="margin:10px 0 0"><button type="button" class="linkbtn" id="clearHist">Scores wissen</button></p>${loginHint}`;
}

// Zwakke punten: score per onderdeel over je laatste 10 toetsen van dit hoofdstuk (per onderdeel [nr, juist, totaal]).
// Toont de (hoogstens 3) onderdelen onder 80% met minstens 3 vragen, met een knop om ze te oefenen.
function weakHtml(lists) {
  if (ch.examen || (state && !state.submitted)) return "";
  const per = new Map();
  for (const list of lists.slice(0, 10)) for (const [nr, ok, tot] of list || []) {
    const x = per.get(nr) || { ok: 0, tot: 0 };
    x.ok += ok; x.tot += tot; per.set(nr, x);
  }
  const weak = [...per].map(([nr, x]) => ({ nr, sec: ch.onderdelen.findIndex((o, s) => (o.nr || String(s + 1)) === nr), p: x.ok / x.tot, tot: x.tot }))
    .filter(w => w.sec >= 0 && w.tot >= 3 && w.p < 0.8).sort((a, b) => a.p - b.p).slice(0, 3);
  if (!weak.length) return "";
  return `<div class="weak"><h3>Hier scoor je het zwakst</h3>
    <ul>${weak.map(w => `<li><span><b>${esc(secLabel(w.sec))}</b> ${esc(ch.onderdelen[w.sec].titel)}</span><span class="hb"><i style="width:${w.p * 100}%"></i></span><b>${Math.round(w.p * 100)}%</b>
      <button type="button" class="btn small" data-oefen="onderdeel" data-sec="${w.sec}">Oefen</button></li>`).join("")}</ul>
    <p class="hint">Op basis van je laatste toetsen. Oefenen telt niet mee voor je scores.</p></div>`;
}

function histRow(ts, s, n, t) {
  const d = new Date(ts);
  const ds = d.toLocaleDateString("nl-BE", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" });
  return `<li><span class="muted">${ds}</span><span class="hb"><i style="width:${s / n * 100}%"></i></span><b>${s}/${n}</b><span class="t muted">${fmt(t)}</span></li>`;
}

/* ---------- Events ---------- */

function onOefen(btn) {
  const kind = btn.dataset.oefen;
  if (exam && !state) return startMulti(null, kind);   // op het keuzescherm: eerst de aangevinkte hoofdstukken laden
  clearInterval(tick);
  if (ch) lsDel(key("run"));
  state = null;
  startOefen(kind, Number(btn.dataset.sec));
}

$("test").addEventListener("click", e => {
  const m = e.target.closest("[data-mode]");
  if (m) { if (exam) startMulti(m.dataset.mode); else newTest(m.dataset.mode); return; }
  const oe = e.target.closest("[data-oefen]");
  if (oe) { onOefen(oe); return; }
  if (e.target.closest(".picks")) { const err = $("exErr"); if (err) err.hidden = true; return; }
  const rp = e.target.closest("[data-report]");
  if (rp && state) {
    const prev = reportOpen;
    reportOpen = Number(rp.dataset.report);
    if (prev >= 0 && prev !== reportOpen) rerenderQ(prev);
    rerenderQ(reportOpen >= 0 ? reportOpen : prev);
    $("test").querySelector(".reportform textarea")?.focus({ preventScroll: true });
    return;
  }
  const sr = e.target.closest("[data-sendreport]");
  if (sr) { sendReport(Number(sr.dataset.sendreport), sr); return; }
  if (e.target.closest("[data-flip]")) { flipCard(); return; }
  const kn = e.target.closest("[data-know]");
  if (kn) { knowCard(kn.dataset.know === "1"); return; }
  const cd = e.target.closest("[data-cards]");
  if (cd) { if (cd.dataset.cards === "meer") newCards(); else showChooser(); return; }
  const c = e.target.closest("[data-check]");
  if (c) { checkOpen(Number(c.dataset.check)); return; }
  const b = e.target.closest(".opt");
  if (!b || !state || isDone(Number(b.dataset.q))) return;
  const qi = Number(b.dataset.q), oi = Number(b.dataset.o);
  state.answers[qi] = oi;
  if (state.mode === "open") {
    // zelf antwoorden: ook keuzevragen meteen verbeteren
    saveRun();
    rerenderQ(qi);
    updateProgress();
    return;
  }
  b.parentElement.querySelectorAll(".opt").forEach(x => {
    const on = Number(x.dataset.o) === oi;
    x.classList.toggle("sel", on);
    x.setAttribute("aria-checked", on);
  });
  saveRun();
  updateProgress();
});

$("test").addEventListener("input", e => {
  const ta = e.target.closest("textarea[data-q]");
  if (!ta || !state) return;
  state.drafts[Number(ta.dataset.q)] = ta.value;
  const err = $("qerr" + ta.dataset.q);
  if (err) err.hidden = true;
  // opslaan na een korte pauze (bij het sluiten van de pagina gebeurt het sowieso)
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveRun, 600);
});
$("test").addEventListener("keydown", e => {
  // Enter = verbeteren, Shift+Enter = nieuwe regel
  const ta = e.target.closest("textarea[data-q]");
  if (!ta || e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  checkOpen(Number(ta.dataset.q));
});
// flitskaarten: spatie draait om, J = wist ik, N = wist ik niet (niet tijdens typen in het meldformulier)
document.addEventListener("keydown", e => {
  if (state?.mode !== "kaart" || $("viewTest").hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest("textarea, input, select")) return;
  if (!state.flipped && e.key === " " && !e.target.closest("button:not([data-flip])")) { e.preventDefault(); flipCard(); }
  else if (state.flipped && /^[jJ]$/.test(e.key)) knowCard(true);
  else if (state.flipped && /^[nN]$/.test(e.key)) knowCard(false);
});
$("submitBtn").addEventListener("click", () => { if (!state) return; if (state.submitted) showChooser(); else submit(false); });
$("newBtn").addEventListener("click", showChooser);
$("limit").addEventListener("change", e => {
  lsSet(LS_LIMIT, e.target.value);
  if (state && !state.submitted && !state.oefen) { state.limit = Number(e.target.value) || 0; saveRun(); updateTimer(); }
});
$("result").addEventListener("click", e => { const oe = e.target.closest("[data-oefen]"); if (oe) onOefen(oe); });
$("hist").addEventListener("click", e => {
  const oe = e.target.closest("[data-oefen]");
  if (oe) { onOefen(oe); return; }
  if (e.target.id !== "clearHist") return;
  if (e.target.dataset.armed) { lsSet(key("hist"), []); renderHistory(); }
  else { e.target.dataset.armed = "1"; e.target.textContent = "Klik nogmaals om alle scores te wissen"; }
});
addEventListener("pagehide", saveRun);
addEventListener("hashchange", route);
route();
