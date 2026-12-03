import { lsGet, lsSet, lsDel, esc, shuffle, fmt, sortCatalog, catalogEntry, needsChoices, examId, examFor, EXAMEN_VRAGEN } from "./util.js";
import { api, serverStatus } from "./api.js";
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
    } else if (page === "beheer") {
      show("viewAdmin");
      crumbs([["Alle hoofdstukken", "#/"], ["Beheer"]]);
      document.title = "Beheer · TEST...123";
      const mod = await import("./beheer.js");
      await mod.renderAdmin($("viewAdmin"));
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
  window.scrollTo({ top: 0 });
}

/* ---------- Startpagina ---------- */

async function renderHome() {
  const el = $("catalog");
  el.innerHTML = `<p class="sub"><span class="spin"></span>Hoofdstukken laden…</p>`;
  const cat = await loadCatalog(true);
  // laatste score per hoofdstuk: van de server als je ingelogd bent, anders uit deze browser
  let last = {};
  if (account.loggedIn()) {
    try { for (const r of await account.serverHistory()) if (!last[r.hoofdstuk]) last[r.hoofdstuk] = { s: r.score, n: r.n }; } catch {}
  } else {
    const ids = new Set(cat.flatMap(h => [h.id, examId(h.vak, h.graad)]));
    for (const id of ids) { const x = lsGet(`gebuisd.${id}.hist`, [])[0]; if (x) last[id] = { s: x.s, n: x.n || 20 }; }
  }
  if (!cat.length) { el.innerHTML = `<p class="panel">Er zijn nog geen hoofdstukken. Voeg er een toe.</p>`; return; }
  const byVak = new Map();
  for (const h of cat) { if (!byVak.has(h.vak)) byVak.set(h.vak, []); byVak.get(h.vak).push(h); }
  el.innerHTML = [...byVak].map(([vak, list]) => `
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

let ch = null;      // huidig hoofdstuk (bij een testexamen: de gekozen hoofdstukken samengevoegd)
let exam = null;    // testexamen: { id, vak, graad, entries } uit de catalogus, anders null
let state = null;   // huidige toets
let tick = null;
let pendingConfirm = false;
let draftTimer = null;
let checking = new Set();   // open vragen die nu verbeterd worden (nieuwe Set per toets)

const key = k => `gebuisd.${ch.id}.${k}`;

function migrateOldKeys() {
  // eerdere versie van de site bewaarde enkel hoofdstuk 3 wiskunde onder deze sleutels
  if (ch.id !== "wiskunde-1-h3") return;
  const old = lsGet("h3toets.history", null);
  if (old && !lsGet(key("hist"), null)) lsSet(key("hist"), old.map(h => ({ ...h, n: 20 })));
  const seen = lsGet("h3toets.seen", null);
  if (seen && !lsGet(key("seen"), null)) lsSet(key("seen"), seen);
  lsDel("h3toets.history"); lsDel("h3toets.seen");
}

// Vragen die je op een ander toestel al kreeg, ook hier overslaan.
async function syncSeen(c) {
  if (!account.loggedIn()) return;
  try {
    const k = `gebuisd.${c.id}.seen`;
    const remote = await account.getSeen(c.id);
    lsSet(k, [...new Set([...lsGet(k, []), ...remote])]);
  } catch {}
}

function resume(saved) {
  state = { mode: "mc", open: [], drafts: [], ...saved };
  delete state.done;   // van een eerdere versie
  showBar(true);
  state.start = Date.now() - (saved.elapsedAtSave || 0) * 1000;
  render();
  startTimer();
}

async function openTest(chapter) {
  ch = chapter;
  await syncSeen(ch);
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

/* ---------- Testexamen ---------- */

async function openExam(id) {
  const hash = location.hash;
  const ex = examFor(id, await loadCatalog());
  if (location.hash !== hash) return;   // intussen naar een andere pagina
  if (!ex) throw new Error("Dit examen bestaat niet (meer).");
  exam = ex;
  ch = { id, vak: ex.vak, graad: ex.graad, nr: "", titel: `Testexamen ${ex.vak}`, examen: true, onderdelen: [], vragen: [] };
  document.title = `Testexamen ${ex.vak} · TEST...123`;
  crumbs([["Alle hoofdstukken", "#/"], [ex.vak], ["Testexamen"]]);
  $("tEyebrow").textContent = [ex.vak, ex.graad, "Testexamen"].filter(Boolean).join(" · ");
  $("tTitle").textContent = `Testexamen ${ex.vak}`;
  $("tSub").textContent = `${EXAMEN_VRAGEN} vragen uit de hoofdstukken die je kiest.`;
  $("limit").value = lsGet(LS_LIMIT, "0");

  // lopend examen hervatten, als de hoofdstukken intussen niet veranderd zijn
  const saved = lsGet(key("run"), null);
  if (saved && !saved.submitted && Array.isArray(saved.chs) && Array.isArray(saved.chn)) {
    try {
      const parts = await Promise.all(saved.chs.map(loadChapter));
      if (exam !== ex) return;
      if (parts.every((c, i) => c.vragen.length === saved.chn[i])) {
        ch = mergeChapters(parts);
        if (saved.ids.every(i => ch.vragen[i])) { examSub(); return resume(saved); }
      }
    } catch {}
    if (exam !== ex) return;
  }
  await showChooser();
}

// De gekozen hoofdstukken als één "hoofdstuk": elk hoofdstuk wordt een onderdeel. Elke vraag onthoudt
// uit welk hoofdstuk (src) en met welk nummer (si) ze komt, voor de verbetering door de server.
function mergeChapters(parts) {
  const vragen = [];
  parts.forEach((c, o) => c.vragen.forEach((q, si) => vragen.push({ ...q, o, src: c.id, si })));
  return {
    id: exam.id, vak: exam.vak, graad: exam.graad, nr: "", titel: `Testexamen ${exam.vak}`, examen: true,
    parts, chs: parts.map(c => c.id), chn: parts.map(c => c.vragen.length),
    onderdelen: parts.map(c => ({ nr: c.nr ? "H" + c.nr : "", titel: c.titel })),
    vragen
  };
}

function examSub() {
  const names = ch.parts.map(c => c.nr ? "H" + c.nr : c.titel);
  $("tSub").textContent = `${EXAMEN_VRAGEN} vragen uit ${names.length === 1 ? "hoofdstuk" : "de hoofdstukken"} ${names.join(", ")}.`;
}

function examSetupHtml() {
  const keuze = lsGet(key("keuze"), null);
  const on = h => !keuze || keuze.includes(h.id);
  return `<h2>Welke hoofdstukken wil je meenemen?</h2>
    <div class="picks">${exam.entries.map(h => `<label class="pick"><input type="checkbox" value="${esc(h.id)}"${on(h) ? " checked" : ""}>
      <span><b>${esc(h.nr ? "Hoofdstuk " + h.nr : h.titel)}</b>${h.nr ? ` ${esc(h.titel)}` : ""}<small>${h.vragen} vragen in de vragenbank</small></span></label>`).join("")}</div>
    <p class="hint">Het examen telt ${EXAMEN_VRAGEN} vragen. Een hoofdstuk met meer vragen in de vragenbank krijgt er meer.</p>
    <p class="qerr" id="exErr" role="alert" hidden></p>`;
}

async function startExam(mode) {
  const box = $("test");
  const ids = [...box.querySelectorAll(".picks input:checked")].map(i => i.value);
  const err = $("exErr");
  if (!ids.length) { err.textContent = "Kies minstens één hoofdstuk."; err.hidden = false; return; }
  lsSet(key("keuze"), ids);
  const ex = exam;
  const controls = [...box.querySelectorAll("button, input")];
  controls.forEach(b => { b.disabled = true; });
  let parts;
  try {
    parts = await Promise.all(ids.map(loadChapter));
    await Promise.all(parts.map(syncSeen));
  } catch (e) {
    if (exam !== ex) return;
    controls.forEach(b => { b.disabled = false; });
    err.textContent = e.message || "De hoofdstukken konden niet geladen worden.";
    err.hidden = false;
    return;
  }
  if (exam !== ex || state) return;
  ch = mergeChapters(parts);
  examSub();
  newTest(mode);
}

function showBar(on) {
  $("bar").hidden = !on;
  document.body.classList.toggle("has-bar", on);
}

// Bij elke nieuwe toets: kiezen tussen meerkeuze en zelf antwoorden.
async function showChooser() {
  const c = ch;
  clearInterval(tick);
  clearTimeout(draftTimer);
  if (ch) lsDel(key("run"));
  state = null;
  checking = new Set();
  // zonder server (of zonder sleutel om te verbeteren) kan er niets verbeterd worden: meteen meerkeuze
  const s = await serverStatus();
  if (ch !== c || state) return;   // intussen naar een ander hoofdstuk of al een toets gestart
  if (!s.verbeteren && !exam) return newTest("mc");
  showBar(false);
  $("result").hidden = true;
  $("timer").textContent = "0:00";
  $("timer").classList.remove("warn");
  const last = lsGet(LS_MODE, "mc");
  const wat = exam ? "het examen" : "deze toets";
  // zonder verbeteren (geen server): enkel meerkeuze; bij een examen eerst de hoofdstukken kiezen
  const modes = s.verbeteren ? `<div class="modes">
      <button type="button" class="mode${last === "mc" ? " last" : ""}" data-mode="mc"><b>Meerkeuze</b><span>Kies telkens uit enkele antwoorden. Na het indienen zie je wat juist was.</span></button>
      <button type="button" class="mode${last === "open" ? " last" : ""}" data-mode="open"><b>Zelf antwoorden</b><span>Typ bij elke vraag zelf je antwoord en krijg meteen verbetering. Een paar vragen hebben toch keuzes.</span></button>
    </div>` : `<div class="row"><button type="button" class="btn primary" data-mode="mc">Start het examen</button></div>`;
  $("test").innerHTML = `<div class="panel chooser">
    ${exam ? examSetupHtml() : ""}
    ${s.verbeteren ? `<h2>Hoe wil je ${wat} maken?</h2>` : ""}
    ${modes}
  </div>`;
  renderHistory();
  if (!exam) $("test").querySelector(".mode.last")?.focus({ preventScroll: true });
}

// Verdeel de 20 vragen over de onderdelen, in verhouding tot hun aantal vragen in de bank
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
    alloc[best]--; diff++;
  }
  return alloc;
}

// Kies `total` vragen uit hoofdstuk c, verdeeld over zijn onderdelen; vragen die je al kreeg, eerst overslaan.
function pickFrom(c, total) {
  const k = `gebuisd.${c.id}.seen`;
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

// Testexamen: de vragen over de hoofdstukken verdelen naar het aantal vragen in hun vragenbank.
// De gekozen vragen tellen ook als "al gekregen" voor de gewone toets van dat hoofdstuk.
function pickExam() {
  const alloc = allocate(ch.parts.map(c => c.vragen.length), EXAMEN_VRAGEN);
  const out = [];
  let off = 0;
  ch.parts.forEach((c, i) => { out.push(...pickFrom(c, alloc[i]).map(x => x + off)); off += c.vragen.length; });
  return out;
}

function newTest(mode = "mc") {
  const ids = ch.examen ? pickExam() : pickFrom(ch, VRAGEN_PER_TOETS);
  lsSet(LS_MODE, mode);
  checking = new Set();
  showBar(true);
  state = {
    mode,
    open: ids.map(() => null),     // zelf antwoorden: { t: antwoord, ok, fb: feedback }
    drafts: ids.map(() => ""),
    ids,
    orders: ids.map(i => shuffle(ch.vragen[i].a.map((_, k) => k))),
    answers: ids.map(() => null),
    submitted: false,
    start: Date.now(),
    elapsed: 0,
    limit: Number($("limit").value) || 0,
    ...(ch.examen ? { chs: ch.chs, chn: ch.chn } : {})
  };
  saveRun();
  render();
  startTimer();
  window.scrollTo({ top: 0 });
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

function render() {
  let html = "";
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
  }
  return html + "</div>";
}

function rerenderQ(qi) {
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
    const q = ch.vragen[id];
    const r = await api("/verbeter", { method: "POST", body: { hoofdstuk: q.src || ch.id, index: q.si ?? id, vraag: q.v, antwoord } });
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
  box.innerHTML = `<div class="big">${s}<small>/${n}</small></div>
    <div><p><strong>${verdict(s, n)}</strong></p><p class="sub">Tijd: ${fmt(state.elapsed)}${state.timedOut ? " · de tijd was om" : ""}. ${state.mode === "open" ? "Bij elke vraag staat het juiste antwoord, met uitleg." : "De juiste antwoorden staan in het groen, met uitleg."}</p></div>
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
      el.innerHTML = `<h3>Jouw scores <span class="muted" style="font-weight:400;font-size:14px">· gemiddeld ${Math.round(avg)}% over ${list.length} toets${list.length > 1 ? "en" : ""}</span></h3>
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
  el.innerHTML = `<h3>Jouw scores <span class="muted" style="font-weight:400;font-size:14px">· gemiddeld ${Math.round(avg)}% over ${hist.length} toets${hist.length > 1 ? "en" : ""} op dit toestel</span></h3><ol>${rows}</ol>
    <p style="margin:10px 0 0"><button type="button" class="linkbtn" id="clearHist">Scores wissen</button></p>${loginHint}`;
}

function histRow(ts, s, n, t) {
  const d = new Date(ts);
  const ds = d.toLocaleDateString("nl-BE", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" });
  return `<li><span class="muted">${ds}</span><span class="hb"><i style="width:${s / n * 100}%"></i></span><b>${s}/${n}</b><span class="t muted">${fmt(t)}</span></li>`;
}

/* ---------- Events ---------- */

$("test").addEventListener("click", e => {
  const m = e.target.closest("[data-mode]");
  if (m) { if (exam) startExam(m.dataset.mode); else newTest(m.dataset.mode); return; }
  if (e.target.closest(".picks")) { const err = $("exErr"); if (err) err.hidden = true; return; }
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
$("submitBtn").addEventListener("click", () => { if (!state) return; if (state.submitted) showChooser(); else submit(false); });
$("newBtn").addEventListener("click", showChooser);
$("limit").addEventListener("change", e => {
  lsSet(LS_LIMIT, e.target.value);
  if (state && !state.submitted) { state.limit = Number(e.target.value) || 0; saveRun(); updateTimer(); }
});
$("hist").addEventListener("click", e => {
  if (e.target.id !== "clearHist") return;
  if (e.target.dataset.armed) { lsSet(key("hist"), []); renderHistory(); }
  else { e.target.dataset.armed = "1"; e.target.textContent = "Klik nogmaals om alle scores te wissen"; }
});
addEventListener("pagehide", saveRun);
addEventListener("hashchange", route);
route();
