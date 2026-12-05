// Beheer (enkel admin, met wachtwoord):
//  - voorstellen van bezoekers bekijken en er met Claude een vragenbank van laten maken
//  - vragen nakijken en het hoofdstuk online zetten (de server commit naar GitHub)
//  - bestaande hoofdstukken bewerken of verwijderen, vragen aanpassen
//  - meldingen van bezoekers over vragen die niet kloppen, en berichten via het contactformulier
//  - instellingen: Claude-sleutel, GitHub-token, repo en branch (staan enkel op de server)
import { lsGet, lsSet, lsDel, esc, chapterId, validateChapter, serializeChapter, taakLoopt } from "./util.js";
import { loadCatalog, clearCatalogCache, LS_LOCAL } from "./app.js";
import { api, apiUrl, session, setSession, logout, ApiFout } from "./api.js";

const LS_DRAFT = "gebuisd.draft";

let root, draft = null;
let editQ = -1;      // vraag die nu aangepast wordt in Nakijken
let focusQ = -1;     // vraag die na het openen van een melding in beeld moet komen
let pollTimer = null;   // kijkt regelmatig of lopende opdrachten klaar zijn
const POLL_MS = 20000;

const $ = id => root.querySelector("#" + id);
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " kB";
const datum = ts => new Date(ts).toLocaleDateString("nl-BE", { day: "numeric", month: "short", year: "numeric" });
const loopt = v => taakLoopt(v.taak);   // opdracht bij Claude nog bezig
const tijdstip = ts => new Date(ts).toLocaleString("nl-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function status(id, text, kind) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = text;
  el.className = "status" + (kind ? " " + kind : "");
}

// Bij een verlopen sessie terug naar het loginscherm.
function handle(e, statusId) {
  if (e instanceof ApiFout && e.status === 401) { renderAdmin(root); return; }
  status(statusId, esc(e.message || String(e)), "err");
}

/* ---------- Login ---------- */

// Tabbladen, in de volgorde van het werk: wat moet er gebeuren, hoofdstukken (voorstel → nakijken → online),
// feedback van bezoekers, gebruikers, instellingen. Het tabblad staat in de URL (#/beheer/<tab>).
const TABS = [["todo", "Te doen"], ["hoofdstukken", "Hoofdstukken"], ["feedback", "Feedback"], ["gebruikers", "Gebruikers"], ["instellingen", "Instellingen"]];
let tab = "todo";
const tellers = {};   // aantallen voor de badges en het overzicht "Te doen", bijgewerkt door elke sectie

const laden = t => `<h2>${t}</h2><p class="sub"><span class="spin"></span>Laden…</p>`;

export async function renderAdmin(el, start) {
  root = el;
  if (!apiUrl()) {
    root.innerHTML = `<header class="top"><span class="eyebrow">Beheer</span><h1>Server nog niet ingesteld</h1></header>
      <p class="panel msg">Vul in <code>js/config.js</code> het adres van de TEST...123 API in. Zie <code>worker/README.md</code>.</p>`;
    return;
  }
  if (!session()) return renderLogin();
  draft = lsGet(LS_DRAFT, null);
  if (start && TABS.some(([k]) => k === start)) tab = start;
  for (const k of Object.keys(tellers)) delete tellers[k];
  settingsLoaded = false;
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">TEST...123</span>
      <div class="row admhead"><h1>Beheer</h1><button class="btn small" type="button" id="logoutBtn">Uitloggen</button></div>
    </header>
    <nav class="tabs admtabs" role="tablist" aria-label="Beheer">
      ${TABS.map(([k, t]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="pane-${k}" data-tab="${k}">${t}<span class="badge" id="badge-${k}" hidden></span></button>`).join("")}
    </nav>
    <div class="tabpane" id="pane-todo" role="tabpanel" aria-labelledby="tab-todo">
      <section class="panel form" id="todo">${laden("Te doen")}</section>
    </div>
    <div class="tabpane" id="pane-hoofdstukken" role="tabpanel" aria-labelledby="tab-hoofdstukken">
      <p class="hint flowhint"><b>1</b> Voorstel → <b>2</b> Vragen laten maken → <b>3</b> Nakijken → <b>4</b> Online zetten</p>
      <section class="panel form" id="proposals">${laden("Voorstellen")}</section>
      <section class="panel form" id="review" hidden></section>
      <section class="panel form" id="existing">${laden("Online hoofdstukken")}</section>
    </div>
    <div class="tabpane" id="pane-feedback" role="tabpanel" aria-labelledby="tab-feedback">
      <section class="panel form" id="reports">${laden("Meldingen over vragen")}</section>
      <section class="panel form" id="messages">${laden("Berichten")}</section>
    </div>
    <div class="tabpane" id="pane-gebruikers" role="tabpanel" aria-labelledby="tab-gebruikers">
      <section class="panel form" id="users">${laden("Gebruikers")}</section>
    </div>
    <div class="tabpane" id="pane-instellingen" role="tabpanel" aria-labelledby="tab-instellingen">
      <section class="panel form" id="settings"><h2>Instellingen</h2><div class="form" id="settingsBody"><p class="sub"><span class="spin"></span>Laden…</p></div></section>
    </div>`;
  $("logoutBtn").onclick = () => { logout(); renderAdmin(root); };
  root.querySelector(".admtabs").onclick = e => { const b = e.target.closest("[data-tab]"); if (b) switchTab(b.dataset.tab); };
  root.querySelector(".admtabs").onkeydown = e => {
    // pijltjes links/rechts tussen de tabbladen
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const i = TABS.findIndex(([k]) => k === tab);
    const n = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length][0];
    switchTab(n);
    $("tab-" + n).focus();
  };
  switchTab(tab);
  renderReview();
  await Promise.all([renderProposals(), renderMessages(), renderReports(), renderExisting(), renderUsers()]);
}

let settingsLoaded = false;
function switchTab(k) {
  tab = k;
  for (const [t] of TABS) {
    const on = t === k;
    const b = $("tab-" + t);
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
    $("pane-" + t).hidden = !on;
  }
  history.replaceState(null, "", "#/beheer/" + k);   // geen hashchange: de pagina wordt niet opnieuw geladen
  if (k === "instellingen" && !settingsLoaded) { settingsLoaded = true; renderSettings(); }
}

// Naar een sectie gaan, ook als die in een ander tabblad staat.
function goTo(id, block = "start") {
  const pane = $(id)?.closest(".tabpane");
  if (pane) switchTab(pane.id.slice(5));
  $(id)?.scrollIntoView({ behavior: "smooth", block });
}

function setCount(k, n) {
  tellers[k] = n;
  const b = (id, v) => { const el = $("badge-" + id); if (el) { el.textContent = v; el.hidden = !v; } };
  b("hoofdstukken", tellers.voorstellen || 0);
  b("feedback", (tellers.meldingen || 0) + (tellers.berichten || 0));
  renderTodo();
}

/* ---------- Te doen ---------- */

function renderTodo() {
  const box = $("todo");
  if (!box) return;
  const t = tellers;
  const items = [
    [t.klaar, "vragenbank klaar om na te kijken", "vragenbanken klaar om na te kijken", "proposals", "Bekijken"],
    [draft ? 1 : 0, `hoofdstuk in Nakijken: ${draft ? esc([draft.vak, draft.nr ? "H" + draft.nr : "", draft.titel].filter(Boolean).join(" ")) : ""}`, "", "review", "Verder nakijken"],
    [t.nieuw, "nieuw voorstel: vragen laten maken", "nieuwe voorstellen: vragen laten maken", "proposals", "Bekijken"],
    [t.fout, "voorstel waarbij het maken van de vragen mislukte", "voorstellen waarbij het maken van de vragen mislukte", "proposals", "Bekijken"],
    [t.meldingen, "gemelde vraag", "gemelde vragen", "reports", "Nakijken"],
    [t.berichten, "nieuw bericht", "nieuwe berichten", "messages", "Lezen"]
  ].filter(([n]) => n);
  const bezig = t.loopt ? `<p class="hint"><span class="spin"></span>Voor ${t.loopt} voorstel${t.loopt === 1 ? "" : "len"} worden nu vragen gemaakt. Je mag dit tabblad sluiten.</p>` : "";
  const stats = [
    t.hoofdstukken !== undefined ? `${t.hoofdstukken} hoofdstukken online` : "",
    t.gebruikers !== undefined ? `${t.gebruikers} accounts, waarvan ${t.leerkrachten} leerkracht${t.leerkrachten === 1 ? "" : "en"}` : ""
  ].filter(Boolean).join(" · ");
  box.innerHTML = `<h2>Te doen</h2>
    ${items.length ? `<ul class="todo">${items.map(([n, een, meer, id, knop]) => `<li><span class="n">${n}</span><span>${n === 1 || !meer ? een : meer}</span>
      <button type="button" class="btn small" data-goto="${id}">${knop}</button></li>`).join("")}</ul>`
      : `<p class="sub">Alles is afgehandeld.</p>`}
    ${bezig}
    ${stats ? `<p class="hint">${stats}</p>` : ""}`;
  box.onclick = e => { const g = e.target.closest("[data-goto]"); if (g) goTo(g.dataset.goto); };
}

function renderLogin() {
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">Beheer</span>
      <h1>Inloggen</h1>
      <p class="sub">Enkel voor de beheerder. Bezoekers hebben geen login nodig om toetsen te maken of een hoofdstuk voor te stellen.</p>
    </header>
    <form class="panel form login" id="loginForm">
      <label class="field"><span>Wachtwoord</span><input type="password" id="pw" autocomplete="current-password" required></label>
      <div class="row"><button class="btn primary" type="submit">Inloggen</button></div>
      <p class="status" id="lStatus" role="status"></p>
    </form>`;
  $("pw").focus();
  $("loginForm").onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter || root.querySelector("button[type=submit]");
    btn.disabled = true;
    status("lStatus", `<span class="spin"></span>Controleren…`);
    try {
      setSession(await api("/login", { method: "POST", body: { wachtwoord: $("pw").value } }));
      renderAdmin(root);
    } catch (err) {
      status("lStatus", esc(err.message), "err");
      btn.disabled = false;
      $("pw").select();
    }
  };
}

/* ---------- Voorstellen ---------- */

// Toestand van een voorstel, voor de knoppen en de statusregel:
//  loopt | fout | nakijken (staat nu in Nakijken) | klaar (nieuwe vragen wachten) | online (niets meer te doen) | nieuw
function proposalState(v, cat) {
  if (loopt(v)) return "loopt";
  if (v.taak?.fout) return "fout";
  if (draft?.voorstel === v.id) return "nakijken";
  const cid = v.hoofdstuk || chapterId(v.vak, v.graad, v.nr);
  const live = !!v.online || cat.some(h => h.id === cid && !h.lokaal);
  // vragen die gemaakt werden na het online zetten, zijn nieuw en moeten nog nagekeken worden
  if (v.taak?.klaar && !(live && (!v.online || v.taak.klaar <= v.online))) return "klaar";
  return live ? "online" : "nieuw";
}

async function renderProposals() {
  const box = $("proposals");
  let list, cat;
  try { [list, cat] = await Promise.all([api("/admin/voorstellen", { admin: true }), loadCatalog().catch(() => [])]); }
  catch (e) { if (e.status === 401) return renderAdmin(root); box.innerHTML = `<h2>Voorstellen</h2><p class="status err">${esc(e.message)}</p>`; return; }
  const st = new Map(list.map(v => [v.id, proposalState(v, cat)]));
  const open = list.filter(v => st.get(v.id) !== "online").length;
  for (const k of ["klaar", "nieuw", "loopt", "fout"]) tellers[k] = [...st.values()].filter(x => x === k).length;
  setCount("voorstellen", open);
  box.innerHTML = `<h2>Voorstellen <span class="muted" style="font-weight:400;font-size:15px">· ${open} te behandelen</span></h2>
    ${list.length ? "" : `<p class="hint">Nog geen voorstellen. Bezoekers sturen ze in via "+ Hoofdstuk toevoegen" op de startpagina.</p>`}
    ${list.map(v => {
      const s = st.get(v.id);
      const main = s === "klaar" ? `<button class="btn small primary" type="button" data-res="${esc(v.id)}">Resultaat nakijken</button>`
        : s === "nakijken" ? `<button class="btn small primary" type="button" data-goto="review">Naar Nakijken</button>`
        : s === "online" && v.taak?.klaar ? `<button class="btn small" type="button" data-res="${esc(v.id)}">Opnieuw nakijken</button>` : "";
      return `
      <div class="vs${s === "online" ? " klaar" : ""}" data-id="${esc(v.id)}">
        <div class="top">
          <p><b>${esc(v.vak)}</b> · ${esc([v.graad, "hoofdstuk " + v.nr].filter(Boolean).join(" · "))}${v.titel ? " · " + esc(v.titel) : ""}
            ${s === "online" ? `<span class="tag">online gezet</span>` : ""}</p>
          <span class="row">
            ${main}
            <button class="btn small${s === "nieuw" || s === "fout" ? " primary" : ""}" type="button" data-gen="${esc(v.id)}" ${s === "loopt" ? "disabled" : ""}>${v.online || v.taak?.klaar ? "Opnieuw vragen maken" : "Vragen laten maken"}</button>
            <button class="btn small danger" type="button" data-delv="${esc(v.id)}">Verwijderen</button>
          </span>
        </div>
        <p class="muted">Ingediend ${datum(v.ingediend)}${v.naam ? " door " + esc(v.naam) : ""}${v.email ? ` (${esc(v.email)})` : ""}${v.online ? ` · online sinds ${datum(v.online)}` : ""}</p>
        <p class="muted">${v.bestanden.map(f => `${esc(f.naam)} (${kb(f.grootte)})`).join(" · ")}</p>
        ${v.opmerking ? `<p>“${esc(v.opmerking)}”</p>` : ""}
        <p class="status" id="g-${esc(v.id)}" role="status" aria-live="polite"></p>
      </div>`;
    }).join("")}`;
  box.onclick = e => {
    const g = e.target.dataset.gen, d = e.target.dataset.delv, r = e.target.dataset.res;
    if (g) generate(list.find(v => v.id === g), e.target);
    if (r) loadResult(list.find(v => v.id === r), e.target);
    if (d) deleteProposal(d, e.target);
    if (e.target.dataset.goto) goTo("review");
  };
  for (const v of list) {
    const s = st.get(v.id);
    if (s === "loopt") showRunning(v);
    else if (s === "fout") status("g-" + v.id, `Het maken van de vragen (gestart ${tijdstip(v.taak.gestart)}) is mislukt: ${esc(v.taak.fout)}`, "err");
    else if (s === "nakijken") status("g-" + v.id, "Deze vragen staan hieronder in <b>Nakijken</b>. Klik daar op <b>Online zetten</b> als alles klopt.");
    else if (s === "klaar") status("g-" + v.id, `${v.online ? "Er zijn nieuwe vragen gemaakt na het online zetten" : "De vragen zijn klaar"} (${tijdstip(v.taak.klaar)}). Klik op <b>Resultaat nakijken</b>.`, "ok");
    else if (s === "online") status("g-" + v.id, v.online ? "Afgerond: dit hoofdstuk staat online." : "Er staat al een hoofdstuk met dit vak, jaar en nummer online.", "ok");
  }
  schedulePoll(list);
}

function showRunning(v) {
  const m = Math.max(0, Math.round((Date.now() - v.taak.gestart) / 60000));
  status("g-" + v.id, `<span class="spin"></span>Claude maakt de vragen… <span class="muted">(gestart ${tijdstip(v.taak.gestart)}${m ? `, ${m} min geleden` : ""})</span>
<small class="muted">Meestal klaar binnen enkele minuten tot een uur. Je mag dit tabblad sluiten: het resultaat wacht hier tot je terugkomt.</small>`);
}

// Zolang er opdrachten lopen: om de 20 seconden vragen of ze klaar zijn.
function schedulePoll(list) {
  clearTimeout(pollTimer);
  const running = list.filter(loopt);
  if (!running.length) return;
  pollTimer = setTimeout(async () => {
    if (!$("proposals")) return;   // beheerpagina verlaten
    let changed = false;
    for (const v of running) {
      try {
        const r = await api(`/admin/voorstellen/${v.id}/genereer`, { admin: true });
        if (r.status === "bezig") showRunning(v);
        else changed = true;
      } catch (e) {
        if (e.status === 401) return renderAdmin(root);
        console.error(e);   // even geen verbinding: volgende keer opnieuw
      }
    }
    if (changed) await renderProposals();
    else schedulePoll(list);
  }, POLL_MS);
}

async function deleteProposal(id, btn) {
  if (!confirm("Dit voorstel en de ingestuurde cursus verwijderen? Een hoofdstuk dat al online staat, blijft online.")) return;
  btn.disabled = true;
  try { await api(`/admin/voorstellen/${id}`, { method: "DELETE", admin: true }); await renderProposals(); }
  catch (e) { btn.disabled = false; handle(e, "g-" + id); }
}

async function generate(v, btn) {
  const sid = "g-" + v.id;
  if (v.taak?.klaar && !confirm("Er staat al een vragenbank klaar voor dit voorstel. Die wordt vervangen door een nieuwe. Doorgaan?")) return;
  btn.disabled = true;
  status(sid, `<span class="spin"></span>Opdracht indienen…`);
  try {
    await api(`/admin/voorstellen/${v.id}/genereer`, { method: "POST", admin: true });
    await renderProposals();
  } catch (e) {
    btn.disabled = false;
    handle(e, sid);
  }
}

async function loadResult(v, btn) {
  const sid = "g-" + v.id;
  if (draft && !confirm("Er staat nog een niet-opgeslagen vragenbank klaar om na te kijken. Die wordt vervangen. Doorgaan?")) return;
  btn.disabled = true;
  status(sid, `<span class="spin"></span>Resultaat ophalen…`);
  try {
    const done = await api(`/admin/voorstellen/${v.id}/genereer`, { admin: true });
    if (done.status === "fout") throw new Error(done.melding);
    if (done.status !== "klaar") throw new Error("De vragen zijn nog niet klaar.");
    if (done.stop_reason === "refusal") throw new Error("Claude weigerde dit materiaal te verwerken. Controleer of de bestanden enkel leerstof bevatten.");
    if (done.stop_reason === "max_tokens") throw new Error("Het antwoord werd te lang en is afgebroken. Splits het hoofdstuk in twee voorstellen.");
    let out;
    try { out = JSON.parse(done.tekst); } catch { throw new Error("Het antwoord van Claude was geen geldige vragenbank. Probeer opnieuw."); }
    draft = toChapter(out, v);
    const errs = validateChapter(draft);
    if (errs.length) throw new Error("De vragenbank heeft fouten:\n" + errs.join("\n"));
    lsSet(LS_DRAFT, draft);
    const u = done.usage || {};
    // batchprijs: de helft van $4 / $20 per miljoen tokens
    const cost = ((u.input_tokens || 0) * 4 + (u.output_tokens || 0) * 20) / 1e6 / (done.batch ? 2 : 1);
    status(sid, `Klaar: ${draft.vragen.length} vragen in ${draft.onderdelen.length} onderdelen. <span class="muted">Kostprijs ongeveer $${cost.toFixed(2)}.</span> Kijk ze hieronder na.`, "ok");
    renderReview();
    renderProposals();   // knop wordt "Naar Nakijken"
    goTo("review");
  } catch (e) {
    console.error(e);
    handle(e, sid);
  } finally {
    btn.disabled = false;
  }
}

function toChapter(out, v) {
  const onderdelen = [], vragen = [];
  for (const o of out.onderdelen || []) {
    const qs = (o.vragen || []).filter(q => q.vraag && q.juist && Array.isArray(q.fout) && q.fout.length);
    if (!qs.length) continue;
    const idx = onderdelen.length;
    onderdelen.push({ nr: String(o.nr || "").trim(), titel: String(o.titel || "").trim() });
    for (const q of qs) {
      const a = [q.juist, ...q.fout.slice(0, 5)].map(x => String(x).trim());
      if (new Set(a).size !== a.length) continue; // dubbele antwoorden: vraag overslaan
      vragen.push({ o: idx, v: q.vraag.trim(), a, u: (q.uitleg || "").trim(), ...(q.keuze ? { k: 1 } : {}) });
    }
  }
  return {
    id: chapterId(v.vak, v.graad, v.nr),
    vak: v.vak, graad: v.graad, nr: v.nr,
    titel: v.titel || String(out.titel || "").trim() || `Hoofdstuk ${v.nr}`,
    beschrijving: String(out.beschrijving || "").trim(),
    onderdelen, vragen,
    voorstel: v.id
  };
}

/* ---------- Nakijken ---------- */

function renderReview() {
  const box = $("review");
  renderTodo();
  if (!draft) { box.hidden = true; box.innerHTML = ""; return; }
  const per = draft.onderdelen.map((_, s) => draft.vragen.filter(q => q.o === s).length);
  const tests = Math.floor(draft.vragen.length / 20);
  box.innerHTML = `
    <h2>Nakijken</h2>
    <p class="hint">Lees de vragen na en schrap wat fout of onduidelijk is. Het groene antwoord is het juiste. Wijzigingen worden meteen bewaard in deze browser.
      ${draft.vragen.length} vragen: genoeg voor ${tests || "minder dan"} ${tests === 1 ? "toets" : "toetsen"} van 20 zonder herhaling.</p>
    <div class="fields">
      <label class="field"><span>Vak</span><input data-m="vak" value="${esc(draft.vak)}"></label>
      <label class="field"><span>Jaar</span><input data-m="graad" value="${esc(draft.graad)}"></label>
      <label class="field"><span>Hoofdstuk</span><input data-m="nr" value="${esc(draft.nr)}"></label>
    </div>
    <label class="field"><span>Titel</span><input data-m="titel" value="${esc(draft.titel)}"></label>
    <label class="field"><span>Korte info voor de leerling</span><input data-m="beschrijving" value="${esc(draft.beschrijving || "")}"></label>
    <p class="hint">Bestandsnaam: <code>data/${esc(draft.id)}.json</code></p>
    ${draft.onderdelen.map((o, s) => `
      <details ${(focusQ >= 0 || editQ >= 0) ? ([focusQ, editQ].some(i => draft.vragen[i]?.o === s) ? "open" : "") : s === 0 ? "open" : ""}>
        <summary><b>${esc(o.nr)} ${esc(o.titel)}</b> <span class="muted">· ${per[s]} vragen</span></summary>
        <div class="preview" style="margin-top:10px">
          ${draft.vragen.map((q, i) => q.o !== s ? "" : i === editQ ? editHtml(q, i) : `
            <div class="pq${i === focusQ ? " focus" : ""}" id="pq${i}"><div class="top"><p>${esc(q.v)}</p><span class="row"><button class="btn small" type="button" data-editq="${i}">Aanpassen</button><button class="btn small danger" type="button" data-rmq="${i}">Schrappen</button></span></div>
              <ul>${q.a.map((a, k) => `<li class="${k === 0 ? "ok" : ""}">${esc(a)}</li>`).join("")}</ul>
              ${q.u ? `<p class="u">${esc(q.u)}</p>` : ""}
            </div>`).join("")}
        </div>
      </details>`).join("")}
    <div class="row">
      <button class="btn primary" type="button" id="pubBtn">Online zetten</button>
      <button class="btn" type="button" id="tryBtn">Eerst zelf uitproberen</button>
      <button class="btn" type="button" id="dlBtn">JSON downloaden</button>
      <button class="btn danger" type="button" id="discardBtn">Weggooien</button>
    </div>
    <p class="hint">Aangepaste of geschrapte vragen staan pas voor iedereen online na <b>Online zetten</b>. Online zetten bewaart het hoofdstuk in de repo. GitHub Pages heeft daarna ongeveer een minuut nodig; op dit toestel staat het er meteen.</p>
    <p class="status" id="pStatus" role="status"></p>`;
  box.hidden = false;

  box.oninput = e => {
    const k = e.target.dataset.m;
    if (!k) return;
    draft[k] = e.target.value.trim();
    if (["vak", "graad", "nr"].includes(k)) draft.id = chapterId(draft.vak, draft.graad, draft.nr);
    lsSet(LS_DRAFT, draft);
    const code = box.querySelector("code");
    if (code) code.textContent = `data/${draft.id}.json`;
  };
  const rerender = () => {
    const open = [...box.querySelectorAll("details")].map(d => d.open);
    renderReview();
    box.querySelectorAll("details").forEach((d, i) => { d.open = open[i] || d.open; });
  };
  box.onclick = e => {
    const t = e.target;
    if (t.dataset.rmq !== undefined) {
      if (!confirm("Deze vraag schrappen?")) return;
      draft.vragen.splice(Number(t.dataset.rmq), 1);
      lsSet(LS_DRAFT, draft);
      editQ = focusQ = -1;
      rerender();
    }
    if (t.dataset.editq !== undefined) { editQ = Number(t.dataset.editq); rerender(); box.querySelector(".pq.editing textarea")?.focus(); }
    if (t.dataset.cancelq !== undefined) { editQ = -1; rerender(); }
    if (t.dataset.saveq !== undefined) saveQuestion(Number(t.dataset.saveq), rerender);
    if (t.id === "dlBtn") download();
    if (t.id === "tryBtn") tryLocal();
    if (t.id === "pubBtn") publish(t);
    if (t.id === "discardBtn" && confirm("Deze vragenbank weggooien?")) { draft = null; lsDel(LS_DRAFT); renderReview(); renderProposals(); }
  };
}

function editHtml(q, i) {
  const field = (label, k, v, area) => `<label class="field"><span>${label}</span>${area
    ? `<textarea data-eq="${k}" rows="2">${esc(v)}</textarea>` : `<input data-eq="${k}" value="${esc(v)}">`}</label>`;
  const fout = q.a.slice(1).concat(q.a.length < 6 ? [""] : []);   // één leeg vak om een fout antwoord toe te voegen
  return `<div class="pq editing" id="pq${i}">
    ${field("Vraag", "v", q.v, true)}
    ${field("Juist antwoord", "a0", q.a[0])}
    ${fout.map((a, k) => field(`Fout antwoord ${k + 1}${a ? "" : " (mag leeg)"}`, "a" + (k + 1), a)).join("")}
    ${field("Uitleg", "u", q.u || "", true)}
    <label class="check"><input type="checkbox" data-eq="k"${q.k ? " checked" : ""}> Alleen met de keuzes erbij te beantwoorden (bv. "Welke bewering is juist?")</label>
    <div class="row"><button class="btn small primary" type="button" data-saveq="${i}">Bewaren</button><button class="btn small" type="button" data-cancelq>Annuleren</button></div>
    <p class="status" id="qStatus" role="status"></p>
  </div>`;
}

function saveQuestion(i, rerender) {
  const box = $("pq" + i);
  const val = k => box.querySelector(`[data-eq="${k}"]`);
  const a = [...box.querySelectorAll('[data-eq^="a"]')].map(x => x.value.trim()).filter((x, k) => k === 0 || x);
  const v = val("v").value.trim();
  if (!v) return status("qStatus", "De vraag is leeg.", "err");
  if (!a[0]) return status("qStatus", "Vul het juiste antwoord in.", "err");
  if (a.length < 2) return status("qStatus", "Geef minstens één fout antwoord.", "err");
  if (new Set(a).size !== a.length) return status("qStatus", "Twee antwoorden zijn gelijk.", "err");
  const q = draft.vragen[i];
  draft.vragen[i] = { o: q.o, v, a, u: val("u").value.trim(), ...(val("k").checked ? { k: 1 } : {}) };
  lsSet(LS_DRAFT, draft);
  editQ = -1;
  focusQ = i;
  rerender();
  status("pStatus", "Vraag aangepast. Klik op <b>Online zetten</b> om ze voor iedereen te bewaren.", "ok");
}

function checkDraft() {
  const errs = validateChapter(draft);
  if (errs.length) { status("pStatus", errs.map(esc).join("\n"), "err"); return false; }
  return true;
}

function chapterOnly(d) { const { voorstel, ...c } = d; return c; }

function download() {
  if (!checkDraft()) return;
  const blob = new Blob([serializeChapter(chapterOnly(draft))], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = draft.id + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function tryLocal() {
  if (!checkDraft()) return;
  const local = lsGet(LS_LOCAL, {});
  local[draft.id] = { chapter: chapterOnly(draft), published: false };
  lsSet(LS_LOCAL, local);
  clearCatalogCache();
  location.hash = "#/toets/" + encodeURIComponent(draft.id);
}

async function publish(btn, overschrijven = false) {
  if (!checkDraft()) return;
  btn.disabled = true;
  status("pStatus", `<span class="spin"></span>Online zetten…`);
  try {
    await api("/admin/hoofdstukken", { method: "POST", admin: true, body: { hoofdstuk: chapterOnly(draft), voorstel: draft.voorstel || null, overschrijven } });
    const local = lsGet(LS_LOCAL, {});
    local[draft.id] = { chapter: chapterOnly(draft), published: true };
    lsSet(LS_LOCAL, local);
    clearCatalogCache();
    const id = draft.id;
    draft = null;
    lsDel(LS_DRAFT);
    await renderAdmin(root);
    status("eStatus", `Online gezet. Over ongeveer een minuut staat het voor iedereen op de site. <a href="#/toets/${encodeURIComponent(id)}">Toets openen</a>`, "ok");
    goTo("existing");
  } catch (e) {
    btn.disabled = false;
    if (e.status === 409 && !overschrijven) {
      if (confirm(`Er bestaat al een hoofdstuk data/${draft.id}.json. Overschrijven?`)) return publish(btn, true);
      return status("pStatus", "Niet online gezet. Pas het vak, jaar of hoofdstuknummer aan voor een nieuw hoofdstuk.");
    }
    handle(e, "pStatus");
  }
}

/* ---------- Bestaande hoofdstukken ---------- */

async function renderExisting() {
  const box = $("existing");
  const cat = await loadCatalog(true).catch(() => []);
  setCount("hoofdstukken", cat.filter(h => !h.lokaal).length);
  box.innerHTML = `<h2>Online hoofdstukken</h2>
    ${cat.length ? `<ul class="admlist">${cat.map(h => `<li><span><b>${esc(h.vak)}</b> · ${esc([h.graad, h.nr ? "H" + h.nr : ""].filter(Boolean).join(" "))} ${esc(h.titel)} <span class="muted">(${h.vragen} vragen${h.lokaal ? ", " + esc(h.lokaal) : ""})</span></span>
      <span class="row"><a class="btn small" href="#/toets/${encodeURIComponent(h.id)}">Openen</a><button class="btn small" type="button" data-edit="${esc(h.id)}">Bewerken</button><button class="btn small danger" type="button" data-del="${esc(h.id)}">Verwijderen</button></span></li>`).join("")}</ul>` : `<p class="hint">Nog geen hoofdstukken.</p>`}
    <p class="hint">Een kant-en-klare vragenbank? <button type="button" class="linkbtn" id="jsonBtn">Laad een JSON-bestand</button></p>
    <input type="file" id="fJson" accept="application/json,.json" hidden>
    <p class="status" id="eStatus" role="status"></p>`;
  box.onclick = e => {
    if (e.target.dataset.del) removeChapter(e.target.dataset.del, e.target);
    if (e.target.dataset.edit) editChapter(e.target.dataset.edit);
    if (e.target.id === "jsonBtn") $("fJson").click();
  };
  $("fJson").onchange = importJson;
}

function replaceDraft(c, msg) {
  if (draft && !confirm("Er staat nog een niet-opgeslagen vragenbank klaar. Die wordt vervangen. Doorgaan?")) return false;
  draft = c;
  editQ = focusQ = -1;
  lsSet(LS_DRAFT, draft);
  renderReview();
  if (msg) status("pStatus", msg, "ok");
  goTo("review");
  return true;
}

async function importJson() {
  const f = $("fJson").files[0];
  $("fJson").value = "";
  if (!f) return;
  try {
    const c = JSON.parse(await f.text());
    const errs = validateChapter(c);
    if (errs.length) throw new Error(errs.join("\n"));
    replaceDraft(c, `${esc(f.name)} geladen: ${c.vragen.length} vragen.`);
  } catch (e) {
    status("eStatus", "Dit bestand is geen geldige vragenbank:\n" + esc(e.message), "err");
  }
}

async function editChapter(id, vraag) {
  // staat dit hoofdstuk al in Nakijken, dan dat concept gebruiken (met eventuele aanpassingen)
  if (vraag && draft?.id === id) return showQuestion(vraag);
  try {
    const local = lsGet(LS_LOCAL, {});
    let c = local[id]?.chapter;
    if (!c) {
      const cat = await loadCatalog();
      const r = await fetch(cat.find(h => h.id === id).bestand, { cache: "no-cache" });
      c = await r.json();
    }
    editQ = focusQ = -1;
    if (!replaceDraft(c)) return;
    if (vraag) showQuestion(vraag);
  } catch (e) { status(vraag ? "mStatus" : "eStatus", "Kon dit hoofdstuk niet openen.", "err"); }
}

// Een gemelde vraag in Nakijken tonen en meteen openen om aan te passen (zoeken op nummer, anders op tekst).
function showQuestion({ idx, tekst }) {
  let i = draft.vragen[idx]?.v === tekst ? idx : draft.vragen.findIndex(q => q.v === tekst);
  if (i < 0) { status("pStatus", "De gemelde vraag staat niet (meer) in dit hoofdstuk. Misschien werd ze al aangepast of geschrapt.", "err"); goTo("review"); return; }
  focusQ = editQ = i;
  renderReview();
  goTo("pq" + i, "center");
}

/* ---------- Berichten (contactformulier) ---------- */

const SOORT = { probleem: "Er werkt iets niet", vraag: "Vraag", idee: "Idee", andere: "Iets anders" };

async function renderMessages() {
  const box = $("messages");
  let list;
  try { list = await api("/admin/berichten", { admin: true }); }
  catch (e) { if (e.status === 401) return renderAdmin(root); box.innerHTML = `<h2>Berichten</h2><p class="status err">${esc(e.message)}</p>`; return; }
  const nieuw = list.filter(m => !m.gelezen).length;
  setCount("berichten", nieuw);
  box.innerHTML = `<h2>Berichten <span class="muted" style="font-weight:400;font-size:15px">· ${nieuw} nieuw</span></h2>
    ${list.length ? "" : `<p class="hint">Nog geen berichten. Bezoekers sturen ze via <b>Contact</b> bovenaan elke pagina.</p>`}
    ${list.map(m => {
      const wie = [m.naam, m.account && m.account !== m.naam ? `account: ${m.account}${m.rol === "leerkracht" ? " (leerkracht)" : ""}` : ""].filter(Boolean).join(" · ") || "anoniem";
      const reply = m.email ? `<a class="btn small" href="mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Je bericht aan TEST...123")}&body=${encodeURIComponent("\n\n---\nJe schreef:\n" + m.bericht)}">Antwoorden</a>` : "";
      return `<div class="vs${m.gelezen ? "" : " nieuw"}">
        <div class="top"><p><b>${esc(SOORT[m.soort] || m.soort)}</b> · ${tijdstip(m.datum)} · ${esc(wie)}${m.email ? ` · ${esc(m.email)}` : ""}</p>
          <span class="row">${reply}<button class="btn small" type="button" data-readm="${m.id}" data-to="${m.gelezen ? 0 : 1}">${m.gelezen ? "Markeer als nieuw" : "Gelezen"}</button><button class="btn small danger" type="button" data-delm="${m.id}">Verwijderen</button></span></div>
        <p>${esc(m.bericht)}</p>
        ${/^#\/[\w\-\/?=&%.]*$/.test(m.pagina || "") ? `<p class="muted">Verstuurd vanaf <a href="${esc(m.pagina)}">${esc(m.pagina)}</a></p>` : ""}
      </div>`;
    }).join("")}
    <p class="status" id="bStatus" role="status"></p>`;
  box.onclick = async e => {
    const r = e.target.dataset.readm, d = e.target.dataset.delm;
    if (!r && !d) return;
    if (d && !confirm("Dit bericht verwijderen?")) return;
    e.target.disabled = true;
    try {
      if (r) await api(`/admin/berichten/${r}`, { method: "PUT", admin: true, body: { gelezen: e.target.dataset.to === "1" } });
      else await api(`/admin/berichten/${d}`, { method: "DELETE", admin: true });
      await renderMessages();
    } catch (err) { e.target.disabled = false; handle(err, "bStatus"); }
  };
}

/* ---------- Meldingen ---------- */

const REDEN = { antwoord: "juiste antwoord is fout", onduidelijk: "vraag is onduidelijk", andere: "iets anders" };

async function renderReports() {
  const box = $("reports");
  let list, cat;
  try { [list, cat] = await Promise.all([api("/admin/meldingen", { admin: true }), loadCatalog().catch(() => [])]); }
  catch (e) { if (e.status === 401) return renderAdmin(root); box.innerHTML = `<h2>Meldingen</h2><p class="status err">${esc(e.message)}</p>`; return; }
  // meldingen over dezelfde vraag samen
  const groups = new Map();
  for (const m of list) {
    const k = m.hoofdstuk + "|" + m.vraag;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  const naam = id => { const h = cat.find(c => c.id === id); return h ? `${h.vak} · ${[h.graad, h.nr ? "H" + h.nr : ""].filter(Boolean).join(" ")} ${h.titel}` : id; };
  const gs = [...groups.values()];
  setCount("meldingen", gs.length);
  box.innerHTML = `<h2>Meldingen over vragen <span class="muted" style="font-weight:400;font-size:15px">· ${gs.length} ${gs.length === 1 ? "vraag" : "vragen"}</span></h2>
    ${gs.length ? "" : `<p class="hint">Geen meldingen. Leerlingen kunnen na de verbetering bij elke vraag melden dat ze niet klopt.</p>`}
    ${gs.map((g, n) => `<div class="vs">
      <div class="top"><p><b>${esc(naam(g[0].hoofdstuk))}</b> · vraag ${g[0].idx + 1}${g.length > 1 ? ` <span class="tag">${g.length}× gemeld</span>` : ""}</p>
        <span class="row"><button class="btn small primary" type="button" data-openm="${n}">Openen in Nakijken</button><button class="btn small" type="button" data-donem="${n}">Afgehandeld</button></span></div>
      <p>“${esc(g[0].vraag)}”</p>
      <ul class="plain muted">${g.map(m => `<li>${datum(m.datum)} · ${esc(REDEN[m.reden] || m.reden)}${m.opmerking ? `: “${esc(m.opmerking)}”` : ""}</li>`).join("")}</ul>
    </div>`).join("")}
    <p class="status" id="mStatus" role="status"></p>`;
  box.onclick = async e => {
    const o = e.target.dataset.openm, d = e.target.dataset.donem;
    if (o !== undefined) { const m = gs[o][0]; editChapter(m.hoofdstuk, { idx: m.idx, tekst: m.vraag }); }
    if (d !== undefined) {
      e.target.disabled = true;
      try { for (const m of gs[d]) await api(`/admin/meldingen/${m.id}`, { method: "DELETE", admin: true }); await renderReports(); }
      catch (err) { e.target.disabled = false; handle(err, "mStatus"); }
    }
  };
}

async function removeChapter(id, btn) {
  const local = lsGet(LS_LOCAL, {});
  if (local[id] && !local[id].published) {
    delete local[id];
    lsSet(LS_LOCAL, local);
    clearCatalogCache();
    return renderExisting();
  }
  if (!confirm(`Hoofdstuk "${id}" voor iedereen van de site verwijderen? De vragen blijven in de git-geschiedenis.`)) return;
  btn.disabled = true;
  status("eStatus", `<span class="spin"></span>Verwijderen…`);
  try {
    await api(`/admin/hoofdstukken/${encodeURIComponent(id)}`, { method: "DELETE", admin: true });
    delete local[id];
    lsSet(LS_LOCAL, local);
    clearCatalogCache();
    await renderExisting();
    status("eStatus", "Verwijderd. Over ongeveer een minuut is het ook online weg.", "ok");
  } catch (e) { btn.disabled = false; handle(e, "eStatus"); }
}

/* ---------- Gebruikers ---------- */

const NAMEN = { lokaal: "eigen account", google: "Google", microsoft: "Microsoft", smartschool: "Smartschool" };

// Leesbaar tijdelijk wachtwoord, zonder tekens die je verwart bij het overtypen (0/O, 1/l/I).
function makePassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(12));
  const s = [...b].map(x => abc[x % abc.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const klasLabel = k => `${k.naam} (${k.leerkrachtNaam || "leerkracht"})`;
// Klassen aanvinken, gegroepeerd per leerkracht.
function classPicker(klassen, gekozen, name) {
  if (!klassen.length) return `<p class="hint">Er zijn nog geen klassen. Maak er een onder <b>Klassen</b> hieronder.</p>`;
  const per = new Map();
  for (const k of klassen) { if (!per.has(k.leerkrachtNaam)) per.set(k.leerkrachtNaam, []); per.get(k.leerkrachtNaam).push(k); }
  return [...per].map(([lk, list]) => `<fieldset class="vakpick"><legend>${esc(lk || "leerkracht")}</legend><div class="picks">${list.map(k =>
    `<label class="pick"><input type="checkbox" name="${name}" value="${esc(k.id)}"${gekozen.includes(k.id) ? " checked" : ""}><span><b>${esc(k.naam)}</b><small>${k.leden} leerling${k.leden === 1 ? "" : "en"} · code ${esc(k.code)}</small></span></label>`).join("")}</div></fieldset>`).join("");
}
const checked = (box, name) => [...box.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);

let editUser = null;   // id van de gebruiker die nu bewerkt wordt

// created: net aangemaakt account, om de inloggegevens te tonen
async function renderUsers(created) {
  const box = $("users");
  let list, klassen;
  try { [list, klassen] = await Promise.all([api("/admin/gebruikers", { admin: true }), api("/admin/klassen", { admin: true })]); }
  catch (e) { if (e.status === 401) return renderAdmin(root); box.innerHTML = `<h2>Gebruikers</h2><p class="status err">${esc(e.message)}</p>`; return; }
  const lk = list.filter(u => u.rol === "leerkracht");
  tellers.leerkrachten = lk.length;
  setCount("gebruikers", list.length);
  const kById = new Map(klassen.map(k => [k.id, k]));
  const zoekVorig = $("uZoek")?.value || "";
  box.innerHTML = `<h2>Gebruikers <span class="muted" style="font-weight:400;font-size:15px">· ${list.length} account${list.length === 1 ? "" : "s"}, ${lk.length} leerkracht${lk.length === 1 ? "" : "en"}</span></h2>
    <p class="hint">Iedereen die zelf een account maakt, is eerst leerling. Geef leerkrachten de rol leerkracht; dan kunnen ze klassen maken en de scores van hun klassen zien. Met <b>Bewerken</b> pas je naam, rol en klassen aan: een leerling in een klas zetten koppelt hem aan de leerkracht van die klas.</p>
    ${created ? `<div class="vs nieuw created">
      <p><b>Account gemaakt.</b> Geef deze gegevens door aan ${esc(created.naam)}:</p>
      <p class="cred">Gebruikersnaam: <code>${esc(created.gebruikersnaam)}</code><br>Wachtwoord: <code>${esc(created.wachtwoord)}</code><br>Inloggen op: <code>${esc(location.origin + location.pathname)}#/login</code></p>
      <p class="muted">Het wachtwoord wordt nergens bewaard en is hierna niet meer te zien. Vraag om het na de eerste keer inloggen te wijzigen bij <b>Mijn account</b>.</p>
      <div class="row"><button class="btn small primary" type="button" id="copyCred">Kopiëren</button></div>
    </div>` : ""}
    <details class="opdr new"${list.length && !created ? "" : " open"}>
      <summary><b>+ Account maken</b></summary>
      <form class="form" id="newUser" autocomplete="off">
        <div class="fields">
          <label class="field"><span>Gebruikersnaam</span><input id="nuNaam" required minlength="3" maxlength="30" placeholder="bv. jan.peeters" autocapitalize="off" spellcheck="false"></label>
          <label class="field"><span>Naam (zichtbaar voor de leerkracht)</span><input id="nuVolledig" maxlength="100" placeholder="bv. Jan Peeters"></label>
        </div>
        <div class="fields">
          <label class="field"><span>Rol</span><select id="nuRol"><option value="leerling">leerling</option><option value="leerkracht">leerkracht</option></select></label>
          <label class="field"><span>Tijdelijk wachtwoord (min. 8 tekens)</span><span class="row nowrap"><input id="nuPw" required minlength="8" maxlength="200" value="${makePassword()}" spellcheck="false" style="flex:1"><button class="btn small" type="button" id="nuGen">Nieuw</button></span></label>
        </div>
        <p class="hint">Gebruikersnaam: 3 tot 30 tekens, letters, cijfers, punt, liggend streepje of koppelteken (hoofdletters maken niet uit).</p>
        <div class="nuKlassen"><p><b>Klassen</b> <span class="muted">(mag leeg)</span></p>${classPicker(klassen, [], "nuK")}</div>
        <div class="row"><button class="btn primary" type="submit">Account maken</button></div>
      </form>
    </details>
    ${list.length > 8 ? `<input id="uZoek" placeholder="Zoeken op naam, gebruikersnaam, e-mail of klas" style="max-width:360px" value="${esc(zoekVorig)}">` : ""}
    ${list.length ? `<ul class="admlist" id="uList">${list.map(u => {
      const ks = u.klassen.map(id => kById.get(id)).filter(Boolean);
      const eigen = klassen.filter(k => k.leerkracht === u.id);
      return `<li data-zoek="${esc((u.naam + " " + u.email + " " + (u.gebruikersnaam || "") + " " + ks.map(k => k.naam + " " + k.leerkrachtNaam).join(" ")).toLowerCase())}">
      <span><b>${esc(u.naam || "(geen naam)")}</b>${u.rol === "leerkracht" ? ` <span class="tag">leerkracht</span>` : ""} <span class="muted">· ${u.gebruikersnaam ? "@" + esc(u.gebruikersnaam) + " · " : ""}${esc(u.email || NAMEN[u.provider] || u.provider)}${u.email ? " · " + esc(NAMEN[u.provider] || u.provider) : ""} · ${u.toetsen} toets${u.toetsen === 1 ? "" : "en"} · laatst ${datum(u.laatst)}</span>
        ${ks.length ? `<br><span class="muted">Klas: ${ks.map(k => esc(klasLabel(k))).join(", ")}</span>` : ""}
        ${eigen.length ? `<br><span class="muted">Geeft les aan: ${eigen.map(k => esc(k.naam)).join(", ")}</span>` : ""}</span>
      <span class="row">
        <button class="btn small" type="button" data-editu="${esc(u.id)}">Bewerken</button>
        ${u.provider === "lokaal" ? `<button class="btn small" type="button" data-pw="${esc(u.id)}" data-naam="${esc(u.gebruikersnaam)}">Nieuw wachtwoord</button>` : ""}
        <button class="btn small danger" type="button" data-delu="${esc(u.id)}">Verwijderen</button>
      </span>
      ${editUser === u.id ? `<form class="form useredit" data-uid="${esc(u.id)}">
        <div class="fields">
          <label class="field"><span>Naam</span><input name="naam" maxlength="100" value="${esc(u.naam)}"></label>
          <label class="field"><span>Rol</span><select name="rol"><option value="leerling"${u.rol === "leerling" ? " selected" : ""}>leerling</option><option value="leerkracht"${u.rol === "leerkracht" ? " selected" : ""}>leerkracht</option></select></label>
        </div>
        <div><p><b>Klassen</b> <span class="muted">· de leerkracht ziet de toetsen van na het lid worden</span></p>${classPicker(klassen, u.klassen, "uk")}</div>
        <div class="row"><button class="btn small primary" type="submit">Bewaren</button><button class="btn small" type="button" data-canceledit>Annuleren</button></div>
      </form>` : ""}</li>`;
    }).join("")}</ul>` : `<p class="hint">Nog geen accounts.</p>`}
    <p class="status" id="uStatus" role="status"></p>
    <h2 class="sub2">Klassen <span class="muted" style="font-weight:400;font-size:15px">· ${klassen.length}</span></h2>
    ${klassen.length ? `<ul class="admlist">${klassen.map(k => `<li><span><b>${esc(k.naam)}</b> <span class="muted">· ${esc(k.leerkrachtNaam)} · code <code>${esc(k.code)}</code> · ${k.leden} leerling${k.leden === 1 ? "" : "en"}</span></span></li>`).join("")}</ul>` : `<p class="hint">Nog geen klassen. Leerkrachten maken ze zelf via <b>Mijn klassen</b>, of je maakt er hier een voor hen.</p>`}
    <form class="row" id="newClass">
      <input id="ncNaam" maxlength="60" placeholder="Naam van de klas, bv. 1A wiskunde" required style="flex:1 1 200px">
      <select id="ncLk" required aria-label="Leerkracht">${lk.length ? `<option value="">Kies de leerkracht…</option>${lk.map(u => `<option value="${esc(u.id)}">${esc(u.naam || u.gebruikersnaam || u.email)}</option>`).join("")}` : `<option value="">Nog geen leerkrachten</option>`}</select>
      <button class="btn" type="submit"${lk.length ? "" : " disabled"}>Klas maken</button>
    </form>
    <p class="status" id="kStatus" role="status"></p>`;

  $("nuGen").onclick = () => { $("nuPw").value = makePassword(); };
  $("newUser").onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter || $("newUser").querySelector("[type=submit]");
    const body = { gebruikersnaam: $("nuNaam").value.trim(), naam: $("nuVolledig").value.trim(), rol: $("nuRol").value, wachtwoord: $("nuPw").value, klassen: checked($("newUser"), "nuK") };
    btn.disabled = true;
    try {
      const r = await api("/admin/gebruikers", { method: "POST", admin: true, body });
      editUser = null;
      await renderUsers({ ...r, wachtwoord: body.wachtwoord });
      $("users").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) { btn.disabled = false; handle(err, "uStatus"); }
  };
  const cp = $("copyCred");
  if (cp) cp.onclick = async () => {
    const t = `Je account voor TEST...123\nGebruikersnaam: ${created.gebruikersnaam}\nWachtwoord: ${created.wachtwoord}\nInloggen op: ${location.origin + location.pathname}#/login\nWijzig je wachtwoord na de eerste keer inloggen bij Mijn account.`;
    try { await navigator.clipboard.writeText(t); cp.textContent = "Gekopieerd"; } catch { cp.textContent = "Kopiëren lukt niet, selecteer de tekst hierboven"; }
  };
  $("newClass").onsubmit = async e => {
    e.preventDefault();
    try {
      const k = await api("/admin/klassen", { method: "POST", admin: true, body: { naam: $("ncNaam").value.trim(), leerkracht: $("ncLk").value } });
      await renderUsers();
      status("kStatus", `Klas ${esc(k.naam)} gemaakt, klascode <code>${esc(k.code)}</code>. Zet leerlingen erin met <b>Bewerken</b>, of geef hen de klascode.`, "ok");
    } catch (err) { handle(err, "kStatus"); }
  };
  const zoek = $("uZoek");
  const filter = () => { const q = zoek.value.trim().toLowerCase(); box.querySelectorAll("#uList li").forEach(li => { li.hidden = q && !li.dataset.zoek.includes(q); }); };
  if (zoek) { zoek.oninput = filter; if (zoek.value) filter(); }
  box.onsubmit = async e => {
    const f = e.target.closest(".useredit");
    if (!f) return;
    e.preventDefault();
    const id = f.dataset.uid;
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      await api(`/admin/gebruikers/${id}`, { method: "PUT", admin: true, body: { naam: f.elements.naam.value.trim(), rol: f.elements.rol.value } });
      await api(`/admin/gebruikers/${id}/klassen`, { method: "PUT", admin: true, body: { klassen: checked(f, "uk") } });
      editUser = null;
      await renderUsers();
      status("uStatus", "Bewaard. De gebruiker ziet een nieuwe rol na opnieuw laden.", "ok");
    } catch (err) { btn.disabled = false; handle(err, "uStatus"); }
  };
  box.onclick = async e => {
    const eu = e.target.dataset.editu;
    if (eu) { editUser = editUser === eu ? null : eu; await renderUsers(); box.querySelector(".useredit input")?.focus(); return; }
    if (e.target.dataset.canceledit !== undefined) { editUser = null; await renderUsers(); return; }
    const pid = e.target.dataset.pw;
    if (pid) {
      const pw = prompt(`Nieuw tijdelijk wachtwoord voor @${e.target.dataset.naam} (minstens 8 tekens). Geef het door aan de leerling; die kan het daarna zelf wijzigen bij Mijn account.`, makePassword());
      if (!pw) return;
      try { await api(`/admin/gebruikers/${pid}/wachtwoord`, { method: "PUT", admin: true, body: { wachtwoord: pw } }); status("uStatus", `Nieuw wachtwoord ingesteld voor @${esc(e.target.dataset.naam)}: <code>${esc(pw)}</code>`, "ok"); }
      catch (err) { handle(err, "uStatus"); }
      return;
    }
    const id = e.target.dataset.delu;
    if (!id || !confirm("Dit account met alle resultaten en klassen definitief verwijderen?")) return;
    try { await api(`/admin/gebruikers/${id}`, { method: "DELETE", admin: true }); await renderUsers(); status("uStatus", "Verwijderd.", "ok"); }
    catch (err) { handle(err, "uStatus"); }
  };
}

/* ---------- Instellingen ---------- */

async function renderSettings() {
  const body = $("settingsBody");
  let s;
  try { s = await api("/admin/instellingen", { admin: true }); }
  catch (e) { if (e.status === 401) return renderAdmin(root); body.innerHTML = `<p class="status err">${esc(e.message)}</p>`; return; }
  body.innerHTML = `
    <p class="hint">De sleutels staan enkel op de server en worden hier nooit volledig getoond. Laat een veld leeg om de huidige waarde te houden.</p>
    <div class="fields">
      <label class="field"><span>Claude API-sleutel</span>
        <input type="password" id="sKey" autocomplete="off" spellcheck="false" placeholder="${esc(s.anthropicKey || "nog niet ingesteld")}">
        <small>Huidig: ${s.anthropicKey ? `<code>${esc(s.anthropicKey)}</code>` : "geen"}. Maak er een op <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>.</small>
      </label>
      <label class="field"><span>GitHub-token</span>
        <input type="password" id="sGh" autocomplete="off" spellcheck="false" placeholder="${esc(s.githubToken || "nog niet ingesteld")}">
        <small>Huidig: ${s.githubToken ? `<code>${esc(s.githubToken)}</code>` : "geen"}. Fine-grained token, enkel deze repo, <i>Contents: Read and write</i>. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Token maken</a>.</small>
      </label>
      <label class="field"><span>Repository</span><input id="sRepo" spellcheck="false" value="${esc(s.repo)}"><small>eigenaar/naam</small></label>
      <label class="field"><span>Branch</span><input id="sBranch" spellcheck="false" value="${esc(s.branch)}"><small>de branch die GitHub Pages publiceert</small></label>
    </div>
    <div class="row">
      <button class="btn primary" type="button" id="sSave">Bewaren</button>
      <button class="btn" type="button" id="sTest">Verbinding testen</button>
    </div>
    <h3 style="margin-top:8px">Logins voor leerlingen en leerkrachten</h3>
    <p class="hint">Vul per dienst de gegevens in die je bij de registratie van de app krijgt. Gebruik daar als <i>redirect URI</i> exact het adres dat hieronder staat. Laat het geheim leeg om het huidige te houden. Een login zonder volledige gegevens wordt niet getoond.</p>
    ${["google", "microsoft", "smartschool"].map(p => {
      const x = s.login[p];
      const titel = { google: "Google", microsoft: "Microsoft", smartschool: "Smartschool" }[p];
      const help = {
        google: `<a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Google Cloud Console</a> → OAuth-client-ID → type <i>Webtoepassing</i>.`,
        microsoft: `<a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener">Microsoft Entra</a> → App-registraties → <i>Accounts in elke organisatiemap en persoonlijke Microsoft-accounts</i>, platform <i>Web</i>.`,
        smartschool: `Aanvragen via het <a href="https://www.smartschool.be/oauth/oauth-aanvraagformulier-voor-scholen/" target="_blank" rel="noopener">aanvraagformulier voor scholen</a>, met scope <i>userinfo</i>.`
      }[p];
      const actief = x.clientId && x.clientSecret && (p !== "smartschool" || x.platform);
      return `<fieldset class="login-cfg" data-login="${p}">
        <legend><b>${titel}</b> ${actief ? '<span class="tag">actief</span>' : '<span class="muted">· niet actief</span>'}</legend>
        <p class="hint">${help}<br>Redirect URI: <code>${esc(x.callback)}</code></p>
        <div class="fields">
          ${p === "smartschool" ? `<label class="field"><span>Smartschool-adres</span><input data-k="platform" spellcheck="false" placeholder="https://school.smartschool.be" value="${esc(x.platform)}"></label>` : ""}
          <label class="field"><span>Client ID</span><input data-k="clientId" spellcheck="false" value="${esc(x.clientId)}"></label>
          <label class="field"><span>Client secret</span><input data-k="clientSecret" type="password" autocomplete="off" spellcheck="false" placeholder="${esc(x.clientSecret || "nog niet ingesteld")}"></label>
        </div>
        ${actief ? `<button type="button" class="linkbtn" data-wis="${p}">Deze login uitschakelen</button>` : ""}
      </fieldset>`;
    }).join("")}
    <div class="row"><button class="btn primary" type="button" id="sSave2">Logins bewaren</button></div>
    <p class="hint">Het admin-wachtwoord wijzig je op de server met <code>npx wrangler secret put ADMIN_PASSWORD</code> (in de map <code>worker</code>). Daarna moet je overal opnieuw inloggen.</p>
    <p class="status" id="sStatus" role="status"></p>`;
  const loginBody = () => {
    const login = {};
    body.querySelectorAll("[data-login]").forEach(f => {
      const o = {};
      f.querySelectorAll("[data-k]").forEach(i => { o[i.dataset.k] = i.value; });
      login[f.dataset.login] = o;
    });
    return login;
  };
  body.onclick = async e => {
    const p = e.target.dataset.wis;
    if (!p || !confirm("Deze login uitschakelen? Wie zo inlogde, kan dan niet meer inloggen tot je hem opnieuw instelt.")) return;
    try { await api("/admin/instellingen", { method: "PUT", admin: true, body: { login: { [p]: { wis: true } } } }); await renderSettings(); status("sStatus", "Login uitgeschakeld.", "ok"); }
    catch (err) { handle(err, "sStatus"); }
  };
  $("sSave2").onclick = () => $("sSave").click();
  $("sSave").onclick = async () => {
    status("sStatus", `<span class="spin"></span>Bewaren…`);
    try {
      await api("/admin/instellingen", { method: "PUT", admin: true, body: { anthropicKey: $("sKey").value, githubToken: $("sGh").value, repo: $("sRepo").value, branch: $("sBranch").value, login: loginBody() } });
      await renderSettings();
      status("sStatus", "Bewaard.", "ok");
    } catch (e) { handle(e, "sStatus"); }
  };
  $("sTest").onclick = async () => {
    status("sStatus", `<span class="spin"></span>Testen…`);
    try {
      const r = await api("/admin/instellingen/test", { method: "POST", admin: true });
      status("sStatus", `Claude: ${esc(r.claude.melding)}\nGitHub: ${esc(r.github.melding)}`, r.claude.ok && r.github.ok ? "ok" : "err");
    } catch (e) { handle(e, "sStatus"); }
  };
}
