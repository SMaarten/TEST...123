// Account van leerlingen en leerkrachten: inloggen, historiek, klassen en privacy.
import { lsGet, lsSet, lsDel, esc, fmt, examFor } from "./util.js";
import { api, apiUrl, user, setUser, logoutUser, serverStatus } from "./api.js";
import { loadCatalog } from "./app.js";

const NAMEN = { google: "Google", microsoft: "Microsoft", smartschool: "Smartschool" };
const LS_NA_LOGIN = "gebuisd.naLogin";
const datum = ts => new Date(ts).toLocaleDateString("nl-BE", { day: "numeric", month: "short", year: "numeric" });
const tijdstip = ts => { const d = new Date(ts); return d.toLocaleDateString("nl-BE", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" }); };

/* ---------- Gegevens voor de toets ---------- */

export const loggedIn = () => !!user();

export async function serverHistory(hoofdstuk) {
  return api("/historiek" + (hoofdstuk ? "?hoofdstuk=" + encodeURIComponent(hoofdstuk) : ""), { auth: true });
}
export const saveResult = r => api("/historiek", { method: "POST", auth: true, body: r });
export const getSeen = h => api(`/gezien/${encodeURIComponent(h)}`, { auth: true }).then(r => r.ids);
export const putSeen = (h, ids) => api(`/gezien/${encodeURIComponent(h)}`, { method: "PUT", auth: true, body: { ids } });
export const getMistakes = h => api(`/fouten/${encodeURIComponent(h)}`, { auth: true }).then(r => r.ids);
export const putMistakes = (h, ids) => api(`/fouten/${encodeURIComponent(h)}`, { method: "PUT", auth: true, body: { ids } });
export const myAssignments = () => api("/opdrachten", { auth: true });
export const getAssignment = id => api(`/opdrachten/${encodeURIComponent(id)}`, { auth: true });

/* ---------- Accountbalk bovenaan ---------- */

export async function renderAccountBar() {
  const el = document.getElementById("account");
  const u = user();
  const contact = `<a href="#/uitleg" class="acc uitleg" title="Uitleg: hoe de site werkt, van cursus insturen tot toets maken">Hoe het werkt</a>`
    + `<a href="#/contact" class="acc contact" title="Contacteer de beheerder: een probleem, vraag of idee">Contact</a>`;
  if (u) {
    el.innerHTML = `${contact}${u.rol === "leerkracht" ? `<a href="#/klassen" class="acc">Mijn klassen</a>` : ""}<a href="#/mijn" class="acc" title="Mijn account">${esc(u.naam || "Mijn account")}</a>`;
    return;
  }
  el.innerHTML = `${contact}<a href="#/login" class="acc primary">Inloggen</a>`;
}

/* ---------- Inloggen ---------- */

export async function renderLogin(root, params) {
  if (user()) { location.hash = "#/mijn"; return; }
  const s = await serverStatus();
  const fout = params.get("fout");
  const tab = params.get("nieuw") ? "nieuw" : "in";
  if (!lsGet(LS_NA_LOGIN, "")) lsSet(LS_NA_LOGIN, "#/mijn");
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">Account</span>
      <h1><mark>Inloggen</mark></h1>
      <p class="sub">Inloggen is niet nodig om toetsen te maken. Met een account zie je je historiek op elk toestel, kan je lid worden van een klas en een hoofdstuk voorstellen.</p>
    </header>
    ${fout ? `<p class="panel msg err">${esc(fout)}</p>` : ""}
    ${!s.ok ? `<p class="panel msg err">Inloggen is nu even niet mogelijk. Probeer het later opnieuw.</p>` : `
    <section class="panel form login">
      <div class="tabs" role="tablist">
        <button type="button" role="tab" id="tabIn" aria-selected="${tab === "in"}">Inloggen</button>
        <button type="button" role="tab" id="tabNieuw" aria-selected="${tab === "nieuw"}">Account maken</button>
      </div>
      <form class="form" id="inForm" ${tab === "in" ? "" : "hidden"}>
        <label class="field"><span>Gebruikersnaam</span><input id="iNaam" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        <label class="field"><span>Wachtwoord</span><input id="iPw" type="password" autocomplete="current-password" required></label>
        <div class="row"><button class="btn primary" type="submit">Inloggen</button></div>
        <p class="hint">Wachtwoord vergeten? Vraag de beheerder om een nieuw tijdelijk wachtwoord.</p>
      </form>
      <form class="form" id="nieuwForm" ${tab === "nieuw" ? "" : "hidden"}>
        <label class="field"><span>Kies een gebruikersnaam</span><input id="nNaam" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="30" required>
          <small>3 tot 30 tekens: letters, cijfers, punt, _ of -. Gebruik niet je volledige naam als je dat niet wil.</small></label>
        <label class="field"><span>Je naam <small>(mag leeg)</small></span><input id="nVol" autocomplete="name" maxlength="100">
          <small>Zo zie je leerkracht wie je bent als je lid wordt van een klas.</small></label>
        <label class="field"><span>Kies een wachtwoord</span><input id="nPw" type="password" autocomplete="new-password" minlength="8" required><small>Minstens 8 tekens.</small></label>
        <label class="field"><span>Herhaal het wachtwoord</span><input id="nPw2" type="password" autocomplete="new-password" minlength="8" required></label>
        <div class="row"><button class="btn primary" type="submit">Account maken</button></div>
        <p class="hint">Door een account te maken, ga je akkoord met de <a href="#/privacy">privacyverklaring</a>. Ben je jonger dan 13, vraag dan eerst toestemming aan je ouders.</p>
      </form>
      <p class="status" id="lStatus" role="status" aria-live="polite"></p>
      ${s.logins?.length ? `<p class="or">of</p>${s.logins.map(p => `<a class="btn provider" href="${esc(startUrl(p))}">Inloggen met ${NAMEN[p]}</a>`).join("")}` : ""}
    </section>`}`;
  if (!s.ok) return;
  const $ = id => root.querySelector("#" + id);
  const show = t => {
    $("tabIn").setAttribute("aria-selected", t === "in");
    $("tabNieuw").setAttribute("aria-selected", t === "nieuw");
    $("inForm").hidden = t !== "in";
    $("nieuwForm").hidden = t !== "nieuw";
    $("lStatus").textContent = "";
    (t === "in" ? $("iNaam") : $("nNaam")).focus();
  };
  $("tabIn").onclick = () => show("in");
  $("tabNieuw").onclick = () => show("nieuw");
  const busy = (form, on) => form.querySelector("button[type=submit]").disabled = on;
  const err = m => { $("lStatus").textContent = m; $("lStatus").className = "status err"; };
  $("inForm").onsubmit = async e => {
    e.preventDefault();
    busy(e.target, true);
    try {
      const sess = await api("/aanmelden", { method: "POST", body: { gebruikersnaam: $("iNaam").value, wachtwoord: $("iPw").value } });
      await finishLogin(root, sess.token, sess.verloopt);
    } catch (x) { err(x.message); busy(e.target, false); $("iPw").select(); }
  };
  $("nieuwForm").onsubmit = async e => {
    e.preventDefault();
    if ($("nPw").value !== $("nPw2").value) return err("De twee wachtwoorden zijn niet gelijk.");
    busy(e.target, true);
    try {
      const sess = await api("/registreer", { method: "POST", body: { gebruikersnaam: $("nNaam").value, naam: $("nVol").value, wachtwoord: $("nPw").value } });
      await finishLogin(root, sess.token, sess.verloopt);
    } catch (x) { err(x.message); busy(e.target, false); }
  };
  (tab === "in" ? $("iNaam") : $("nNaam")).focus();
}

function startUrl(p) {
  return `${apiUrl()}/auth/${p}/start?terug=${encodeURIComponent(location.origin + location.pathname)}`;
}

// Elders op de site: "log eerst in" en daarna terugkomen.
export function loginFirst(back) {
  lsSet(LS_NA_LOGIN, back || location.hash || "#/");
  location.hash = "#/login";
}

export async function handleCallback(root, params) {
  const token = params.get("t"), exp = Number(params.get("exp"));
  history.replaceState(null, "", location.pathname + "#/");   // token niet in de adresbalk laten staan
  if (!token) { location.hash = "#/login"; return; }
  await finishLogin(root, token, exp);
}

// Na inloggen (wachtwoord of externe login): profiel ophalen, lokale scores meenemen, terug naar waar je was.
async function finishLogin(root, token, exp) {
  root.innerHTML = `<p class="panel msg"><span class="spin"></span>Inloggen…</p>`;
  setUser({ token, verloopt: exp || Date.now() + 86400000 });
  try {
    const me = await api("/ik", { auth: true });
    setUser({ token, verloopt: exp, naam: me.naam, rol: me.rol });
    await importLocalHistory();
  } catch (e) {
    logoutUser();
    location.hash = "#/login?fout=" + encodeURIComponent(e.message);
    return;
  }
  renderAccountBar();
  const na = lsGet(LS_NA_LOGIN, "") || "#/mijn";
  lsDel(LS_NA_LOGIN);
  if (location.hash === na) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = na;
}

// Scores die al in deze browser stonden, mee naar het account (dubbels worden genegeerd).
async function importLocalHistory() {
  const items = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const m = /^gebuisd\.([a-z0-9-]+)\.hist$/.exec(k || "");
      if (!m) continue;
      for (const h of lsGet(k, [])) items.push({ hoofdstuk: m[1], datum: h.d, score: h.s, n: h.n || 20, tijd: h.t || 0, onderdelen: h.o || [] });
    }
  } catch {}
  if (items.length) await api("/historiek/import", { method: "POST", auth: true, body: { items } }).catch(() => {});
}

/* ---------- Mijn resultaten ---------- */

export async function renderMine(root) {
  if (!user()) return loginFirst("#/mijn");
  root.innerHTML = `<p class="sub"><span class="spin"></span>Laden…</p>`;
  let me, hist, cat;
  let opdr = [];
  try { [me, hist, cat, opdr] = await Promise.all([api("/ik", { auth: true }), serverHistory(), loadCatalog().catch(() => []), myAssignments().catch(() => [])]); }
  catch (e) { if (e.status === 401) return loginFirst("#/mijn"); root.innerHTML = `<p class="panel msg err">${esc(e.message)}</p>`; return; }
  setUser({ ...user(), naam: me.naam, rol: me.rol });
  renderAccountBar();
  const titel = id => {
    const h = cat.find(c => c.id === id);
    if (h) return `${h.vak} · ${h.nr ? "H" + h.nr + " " : ""}${h.titel}`;
    const ex = examFor(id, cat);
    if (ex) return `${ex.vak} · Testexamen${ex.graad ? " " + ex.graad : ""}`;
    if (/^opdracht-/.test(id)) { const o = opdr.find(x => "opdracht-" + x.id === id); return o ? `Opdracht · ${o.titel || opdrachtNaam(o, cat)}` : "Opdracht (verwijderd)"; }
    return id;
  };
  const link = id => /^examen-/.test(id) ? `#/examen/${encodeURIComponent(id)}`
    : /^opdracht-/.test(id) ? `#/opdracht/${encodeURIComponent(id.slice(9))}` : `#/toets/${encodeURIComponent(id)}`;
  const per = new Map();
  for (const r of hist) { if (!per.has(r.hoofdstuk)) per.set(r.hoofdstuk, []); per.get(r.hoofdstuk).push(r); }

  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">Mijn account · ${me.provider === "lokaal" ? "gebruikersnaam " + esc(me.gebruikersnaam) : esc(NAMEN[me.provider] || me.provider)}${me.rol === "leerkracht" ? " · leerkracht" : ""}</span>
      <h1>${esc(me.naam || "Mijn resultaten")}</h1>
      <p class="sub">${hist.length ? `${hist.length} toets${hist.length > 1 ? "en" : ""} gemaakt in ${per.size} hoofdstuk${per.size > 1 ? "ken" : ""}.` : "Nog geen toetsen gemaakt met dit account."}</p>
    </header>
    ${[...per].map(([id, list]) => {
      const avg = Math.round(list.reduce((a, r) => a + r.score / r.n, 0) / list.length * 100);
      return `<section class="panel hist">
        <h3><a href="${link(id)}">${esc(titel(id))}</a> <span class="muted" style="font-weight:400;font-size:14px">· gemiddeld ${avg}% over ${list.length} toets${list.length > 1 ? "en" : ""}</span></h3>
        <ol>${list.slice(0, 20).map(r => `<li><span class="muted">${tijdstip(r.datum)}</span><span class="hb"><i style="width:${r.score / r.n * 100}%"></i></span><b>${r.score}/${r.n}</b><span class="t muted">${fmt(r.tijd)}</span></li>`).join("")}</ol>
      </section>`;
    }).join("")}
    <section class="panel form">
      <h2>Mijn klassen</h2>
      ${me.klassen.length ? `<ul class="admlist">${me.klassen.map(k => `<li><span><b>${esc(k.naam)}</b> <span class="muted">· ${esc(k.leerkracht)}</span></span><button class="btn small" type="button" data-leave="${esc(k.id)}">Klas verlaten</button></li>`).join("")}</ul>` : `<p class="hint">Je zit nog in geen enkele klas.</p>`}
      <form class="row" id="joinForm">
        <input id="code" placeholder="Klascode, bv. K7M2QX" maxlength="12" autocomplete="off" style="text-transform:uppercase;flex:1 1 160px">
        <button class="btn primary" type="submit">Lid worden</button>
      </form>
      <p class="hint">Je leerkracht ziet de scores van toetsen die je maakt nadat je lid werd.</p>
      <p class="status" id="kStatus" role="status"></p>
    </section>
    <section class="panel form">
      <h2>Account</h2>
      ${me.provider === "lokaal" ? `<form class="form" id="pwForm">
        <input type="text" autocomplete="username" value="${esc(me.gebruikersnaam)}" hidden>
        <div class="fields">
          <label class="field"><span>Huidig wachtwoord</span><input id="pOud" type="password" autocomplete="current-password" required></label>
          <label class="field"><span>Nieuw wachtwoord</span><input id="pNieuw" type="password" autocomplete="new-password" minlength="8" required></label>
        </div>
        <div class="row"><button class="btn" type="submit">Wachtwoord wijzigen</button></div>
      </form>` : ""}
      <div class="row">
        <button class="btn" type="button" id="logoutBtn">Uitloggen</button>
        <button class="btn danger" type="button" id="delBtn">Mijn account en gegevens verwijderen</button>
      </div>
      <p class="hint"><a href="#/privacy">Privacyverklaring</a></p>
      <p class="status" id="aStatus" role="status"></p>
    </section>`;

  const pw = root.querySelector("#pwForm");
  if (pw) pw.onsubmit = async e => {
    e.preventDefault();
    try {
      await api("/ik/wachtwoord", { method: "PUT", auth: true, body: { oud: root.querySelector("#pOud").value, nieuw: root.querySelector("#pNieuw").value } });
      pw.reset();
      status(root, "aStatus", "Je wachtwoord is gewijzigd.", "ok");
    } catch (err) { status(root, "aStatus", esc(err.message), "err"); }
  };
  root.querySelector("#joinForm").onsubmit = async e => {
    e.preventDefault();
    const code = root.querySelector("#code").value.trim();
    if (!code) return;
    try { const r = await api("/klassen/lid", { method: "POST", auth: true, body: { code } }); await renderMine(root); status(root, "kStatus", `Je bent lid van ${esc(r.klas)}.`, "ok"); }
    catch (err) { status(root, "kStatus", esc(err.message), "err"); }
  };
  root.onclick = async e => {
    const id = e.target.dataset.leave;
    if (id && confirm("Deze klas verlaten? Je leerkracht ziet je scores dan niet meer.")) {
      try { await api(`/klassen/${id}/lid`, { method: "DELETE", auth: true }); await renderMine(root); } catch (err) { status(root, "kStatus", esc(err.message), "err"); }
    }
    if (e.target.id === "logoutBtn") { logoutUser(); renderAccountBar(); location.hash = "#/"; }
    if (e.target.id === "delBtn" && confirm("Je account, al je resultaten en je klaslidmaatschappen definitief verwijderen? Dit kan niet ongedaan gemaakt worden.")) {
      try { await api("/ik", { method: "DELETE", auth: true }); logoutUser(); renderAccountBar(); location.hash = "#/"; }
      catch (err) { status(root, "aStatus", esc(err.message), "err"); }
    }
  };
}

function status(root, id, text, kind) { const el = root.querySelector("#" + id); if (el) { el.innerHTML = text; el.className = "status" + (kind ? " " + kind : ""); } }

/* ---------- Klassen (leerkracht) ---------- */

export async function renderClasses(root, id) {
  const u = user();
  if (!u) return loginFirst(location.hash);
  if (u.rol !== "leerkracht") {
    root.innerHTML = `<header class="top"><span class="eyebrow">Klassen</span><h1>Enkel voor leerkrachten</h1></header>
      <p class="panel msg">Ben je leerkracht? Vraag de beheerder van TEST...123 om je account de rol leerkracht te geven.</p>`;
    return;
  }
  if (id) return renderClass(root, id);
  root.innerHTML = `<p class="sub"><span class="spin"></span>Laden…</p>`;
  let list;
  try { list = await api("/klassen", { auth: true }); }
  catch (e) { root.innerHTML = `<p class="panel msg err">${esc(e.message)}</p>`; return; }
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">Leerkracht</span>
      <h1>Mijn <mark>klassen</mark></h1>
      <p class="sub">Maak een klas en geef de klascode aan je leerlingen. Zodra ze ingelogd lid worden, zie je hun scores.</p>
    </header>
    <section class="panel form">
      ${list.length ? `<ul class="admlist">${list.map(k => `<li><span><a href="#/klassen/${esc(k.id)}"><b>${esc(k.naam)}</b></a> <span class="muted">· code <code>${esc(k.code)}</code> · ${k.leden} leerling${k.leden === 1 ? "" : "en"}</span></span>
        <span class="row"><a class="btn small" href="#/klassen/${esc(k.id)}">Resultaten</a><button class="btn small danger" type="button" data-delk="${esc(k.id)}">Verwijderen</button></span></li>`).join("")}</ul>` : `<p class="hint">Nog geen klassen.</p>`}
      <form class="row" id="newClass">
        <input id="kNaam" placeholder="Naam van de klas, bv. 1A wiskunde" maxlength="60" style="flex:1 1 200px">
        <button class="btn primary" type="submit">Klas maken</button>
      </form>
      <p class="status" id="cStatus" role="status"></p>
    </section>`;
  root.querySelector("#newClass").onsubmit = async e => {
    e.preventDefault();
    const naam = root.querySelector("#kNaam").value.trim();
    if (!naam) return;
    try { const k = await api("/klassen", { method: "POST", auth: true, body: { naam } }); await renderClasses(root); status(root, "cStatus", `Klas gemaakt. Klascode: <code>${esc(k.code)}</code>`, "ok"); }
    catch (err) { status(root, "cStatus", esc(err.message), "err"); }
  };
  root.onclick = async e => {
    const k = e.target.dataset.delk;
    if (k && confirm("Deze klas verwijderen? De leerlingen blijven hun eigen resultaten zien.")) {
      try { await api(`/klassen/${k}`, { method: "DELETE", auth: true }); await renderClasses(root); } catch (err) { status(root, "cStatus", esc(err.message), "err"); }
    }
  };
}

const opdrachtNaam = (o, cat) => o.hoofdstukken.map(id => cat.find(h => h.id === id)).filter(Boolean).map(h => `${h.vak} ${h.nr ? "H" + h.nr : h.titel}`).join(", ") || "Opdracht";
const pct = x => Math.round(x * 100) + "%";

async function renderClass(root, id) {
  root.innerHTML = `<p class="sub"><span class="spin"></span>Laden…</p>`;
  let d, cat;
  try { [d, cat] = await Promise.all([api(`/klassen/${encodeURIComponent(id)}`, { auth: true }), loadCatalog().catch(() => [])]); }
  catch (e) { root.innerHTML = `<p class="panel msg err">${esc(e.message)}</p>`; return; }
  const opdrachten = d.opdrachten || [];
  // resultaten van opdrachten staan apart, niet in de tabel per hoofdstuk
  const chapters = [...new Set(d.resultaten.map(r => r.hoofdstuk))].filter(h => !/^opdracht-/.test(h));
  const info = hid => {
    const h = cat.find(c => c.id === hid);
    if (h) return { vak: h.vak, kop: `${h.vak} H${h.nr}`, titel: h.titel, nr: h.nr };
    const ex = examFor(hid, cat);
    return ex ? { vak: ex.vak, kop: `${ex.vak} examen`, titel: "Testexamen", nr: "999" } : null;
  };
  chapters.sort((a, b) => (info(a)?.vak || a).localeCompare(info(b)?.vak || b, "nl") || (parseFloat(info(a)?.nr) || 0) - (parseFloat(info(b)?.nr) || 0));
  const res = (uid, hid) => d.resultaten.find(x => x.gebruiker === uid && x.hoofdstuk === hid);
  const cell = (uid, hid) => {
    const r = res(uid, hid);
    return r ? `<td><b>${esc(r.laatste)}</b><br><span class="muted">beste ${pct(r.beste)} · ${r.aantal}×</span></td>` : `<td class="muted">–</td>`;
  };
  const naam = l => esc(l.naam || l.email || "leerling");
  const byVak = new Map();
  for (const h of cat.filter(h => !h.lokaal)) { if (!byVak.has(h.vak)) byVak.set(h.vak, []); byVak.get(h.vak).push(h); }
  const morgen = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);

  root.innerHTML = `
    <header class="top">
      <span class="eyebrow"><a href="#/klassen">Mijn klassen</a></span>
      <h1>${esc(d.klas.naam)}</h1>
      <p class="sub">Klascode <code>${esc(d.klas.code)}</code> · ${d.leden.length} leerling${d.leden.length === 1 ? "" : "en"}.</p>
    </header>
    <section class="panel form">
      <h2>Opdrachten</h2>
      ${opdrachten.length ? opdrachten.map(o => {
        const done = d.leden.filter(l => res(l.id, "opdracht-" + o.id));
        const late = o.deadline && o.deadline < Date.now();
        return `<details class="opdr">
          <summary><b>${esc(o.titel || opdrachtNaam(o, cat))}</b> <span class="muted">· ${o.vragen} vragen${o.titel ? " · " + esc(opdrachtNaam(o, cat)) : ""}${o.deadline ? ` · ${late ? "deadline was" : "tegen"} ${datum(o.deadline)}` : ""}</span>
            <span class="tag">${done.length}/${d.leden.length} gemaakt</span></summary>
          ${d.leden.length ? `<ul class="admlist">${d.leden.map(l => { const r = res(l.id, "opdracht-" + o.id);
            return `<li><span>${naam(l)}</span><span>${r ? `<b>${esc(r.laatste)}</b> <span class="muted">· beste ${pct(r.beste)} · ${r.aantal}×</span>` : `<span class="muted">nog niet gemaakt</span>`}</span></li>`; }).join("")}</ul>` : `<p class="hint">Nog geen leerlingen in deze klas.</p>`}
          <div class="row"><a class="btn small" href="#/opdracht/${encodeURIComponent(o.id)}">Zelf bekijken</a><button class="btn small danger" type="button" data-delo="${esc(o.id)}">Opdracht verwijderen</button></div>
        </details>`;
      }).join("") : `<p class="hint">Nog geen opdrachten. Geef de klas een toets over de hoofdstukken die je kiest; je ziet hier wie ze maakte en met welke score.</p>`}
      <details class="opdr new"${opdrachten.length ? "" : " open"}>
        <summary><b>+ Nieuwe opdracht</b></summary>
        <form class="form" id="newTask">
          <p class="hint">Kies de hoofdstukken. Eén hoofdstuk geeft een toets van 20 vragen, meerdere hoofdstukken een toets van 40 vragen, verdeeld naar het aantal vragen per hoofdstuk.</p>
          ${[...byVak].map(([vak, list]) => `<fieldset class="vakpick"><legend>${esc(vak)}</legend><div class="picks">${list.map(h => `<label class="pick"><input type="checkbox" value="${esc(h.id)}">
            <span><b>${esc([h.graad, h.nr ? "H" + h.nr : ""].filter(Boolean).join(" "))}</b> ${esc(h.titel)}<small>${h.vragen} vragen</small></span></label>`).join("")}</div></fieldset>`).join("")}
          <div class="fields">
            <label class="field"><span>Titel (mag leeg)</span><input id="oTitel" maxlength="80" placeholder="bv. Herhaling voor de toets"></label>
            <label class="field"><span>Deadline (mag leeg)</span><input id="oDeadline" type="date" value="${morgen}"></label>
          </div>
          <div class="row"><button class="btn primary" type="submit">Opdracht geven</button></div>
        </form>
      </details>
      <p class="status" id="tStatus" role="status"></p>
    </section>
    <section class="panel">
      <h2>Resultaten per hoofdstuk</h2>
      <p class="hint">Laatste score, beste score en aantal toetsen sinds de leerling lid werd. Oefeningen (fouten, flitskaarten) tellen niet mee.</p>
      ${d.leden.length ? `<div class="tablewrap"><table class="overview">
        <thead><tr><th>Leerling</th>${chapters.map(h => `<th>${esc(info(h)?.kop || h)}<br><span class="muted">${esc(info(h)?.titel || "")}</span></th>`).join("")}<th></th></tr></thead>
        <tbody>${d.leden.map(l => `<tr><th>${naam(l)}<br><span class="muted">lid sinds ${datum(l.sinds)}</span></th>${chapters.map(h => cell(l.id, h)).join("")}<td><button class="btn small danger" type="button" data-rm="${esc(l.id)}">Uit klas</button></td></tr>`).join("")}</tbody>
      </table></div>` : `<p class="hint">Nog geen leerlingen. Geef hen de klascode <code>${esc(d.klas.code)}</code>; ze vullen die in bij "Mijn account".</p>`}
      ${d.leden.length && !chapters.length ? `<p class="hint">Nog geen toetsen gemaakt sinds de leerlingen lid werden.</p>` : ""}
      <p class="status" id="oStatus" role="status"></p>
    </section>`;

  root.querySelector("#newTask").onsubmit = async e => {
    e.preventDefault();
    const hoofdstukken = [...root.querySelectorAll("#newTask .picks input:checked")].map(i => i.value);
    if (!hoofdstukken.length) return status(root, "tStatus", "Kies minstens één hoofdstuk.", "err");
    const dl = root.querySelector("#oDeadline").value;
    // deadline: einde van die dag (lokale tijd)
    const deadline = dl ? new Date(dl + "T23:59:59").getTime() : 0;
    try {
      await api(`/klassen/${encodeURIComponent(id)}/opdrachten`, { method: "POST", auth: true, body: { hoofdstukken, deadline, titel: root.querySelector("#oTitel").value.trim() } });
      await renderClass(root, id);
      status(root, "tStatus", "De opdracht staat klaar. Je leerlingen zien ze op de startpagina als ze ingelogd zijn.", "ok");
    } catch (err) { status(root, "tStatus", esc(err.message), "err"); }
  };
  root.onclick = async e => {
    const uid = e.target.dataset.rm;
    if (uid && confirm("Deze leerling uit de klas halen?")) {
      try { await api(`/klassen/${encodeURIComponent(id)}/leden/${uid}`, { method: "DELETE", auth: true }); await renderClass(root, id); }
      catch (err) { status(root, "oStatus", esc(err.message), "err"); }
    }
    const oid = e.target.dataset.delo;
    if (oid && confirm("Deze opdracht verwijderen? De scores van de leerlingen blijven in hun eigen historiek.")) {
      try { await api(`/klassen/${encodeURIComponent(id)}/opdrachten/${encodeURIComponent(oid)}`, { method: "DELETE", auth: true }); await renderClass(root, id); }
      catch (err) { status(root, "tStatus", esc(err.message), "err"); }
    }
  };
}

/* ---------- Privacy ---------- */

export function renderPrivacy(root) {
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">TEST...123</span>
      <h1>Privacyverklaring</h1>
    </header>
    <section class="panel prose">
      <h3>Zonder account</h3>
      <p>Je kan alle toetsen maken zonder in te loggen. Je scores, de vragen die je al kreeg en de vragen die je fout had, worden dan enkel in je eigen browser bewaard. Wij ontvangen niets.</p>
      <h3>Met een account</h3>
      <p>Maak je een account met een gebruikersnaam en wachtwoord, of log je in met Google, Microsoft of Smartschool, dan bewaren we:</p>
      <ul>
        <li>je gebruikersnaam en de naam die je opgaf; bij een externe login je naam, en je e-mailadres als de login dat doorgeeft;</li>
        <li>bij een eigen account: je wachtwoord, maar enkel versleuteld (als hash). Niemand, ook de beheerder niet, kan het lezen;</li>
        <li>bij een externe login: een vaste code van je account bij die dienst, zodat we je herkennen;</li>
        <li>de resultaten van je toetsen: hoofdstuk, datum, score en duur, welke vragen je al kreeg en welke je fout had (om die te kunnen oefenen);</li>
        <li>de klassen waarvan je lid bent, en of je de opdrachten van die klassen al maakte.</li>
      </ul>
      <p>Bij een externe login krijgen we nooit je wachtwoord. We gebruiken deze gegevens enkel om je historiek te tonen en, als je lid wordt van een klas, om je scores aan de leerkracht van die klas te tonen. We delen ze met niemand anders en gebruiken ze niet voor reclame.</p>
      <h3>Het contactformulier</h3>
      <p>Stuur je een bericht via <a href="#/contact">Contact</a>, dan bewaren we je bericht, de naam en het e-mailadres die je opgaf (beide mogen leeg), de pagina waar je was en, als je ingelogd bent, je account. De beheerder gebruikt dit enkel om je te antwoorden en de site te verbeteren, en verwijdert het bericht daarna. Verwijder je je account, dan wordt het bericht losgekoppeld van je account.</p>
      <h3>Een vraag melden</h3>
      <p>Meld je dat een vraag niet klopt, dan bewaren we de vraag, de reden en je toelichting tot de beheerder de melding afhandelt. Er wordt geen naam of account aan gekoppeld.</p>
      <h3>Een hoofdstuk voorstellen</h3>
      <p>Stuur je cursusmateriaal in, dan bewaren we de bestanden, je opmerking en je naam tot de beheerder het voorstel verwijdert. De bestanden worden door een externe dienst verwerkt om de vragen te maken. Stuur alleen leerstof in, geen persoonlijke gegevens.</p>
      <h3>Waar staan de gegevens?</h3>
      <p>Accounts, resultaten en voorstellen staan op servers van Cloudflare. De website zelf staat op GitHub Pages.</p>
      <h3>Je rechten</h3>
      <p>Je kan op elk moment je account en al je gegevens zelf verwijderen via <a href="#/mijn">Mijn account</a>. Je kan ook een klas verlaten, waarna je leerkracht je scores niet meer ziet. Voor andere vragen over je gegevens kan je terecht bij de beheerder van TEST...123. (info@cloudvision.be)</p>
      <p class="muted">Ben je jonger dan 13 jaar, vraag dan eerst toestemming aan je ouders voor je een account aanmaakt.</p>
    </section>`;
}
