// Contactformulier: een probleem, vraag of idee naar de beheerder sturen (komt in Beheer → Berichten).
import { esc } from "./util.js";
import { api, apiUrl, user } from "./api.js";

const SOORTEN = [
  ["probleem", "Er werkt iets niet"],
  ["vraag", "Ik heb een vraag"],
  ["idee", "Ik heb een idee"],
  ["andere", "Iets anders"]
];

// vanaf: de pagina waar de bezoeker vandaan kwam (helpt de beheerder om een probleem terug te vinden)
export function renderContact(root, vanaf) {
  const u = user();
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">Contact</span>
      <h1>Contacteer de <mark>beheerder</mark></h1>
      <p class="sub">Werkt er iets niet, heb je een vraag of een idee? Laat het hier weten. Klopt één bepaalde vraag in een toets niet, gebruik dan liever <b>Klopt deze vraag niet?</b> onder die vraag.</p>
    </header>
    ${apiUrl() ? `<form class="panel form" id="contactForm">
      <fieldset class="soorten"><legend>Waarover gaat het?</legend>
        ${SOORTEN.map(([k, t], i) => `<label><input type="radio" name="soort" value="${k}"${i === 0 ? " checked" : ""}> ${t}</label>`).join("")}
      </fieldset>
      <label class="field"><span>Je bericht</span><textarea id="cBericht" rows="6" maxlength="3000" required placeholder="Beschrijf zo precies mogelijk wat er gebeurde: welk vak, welk hoofdstuk, wat je deed en wat je zag."></textarea></label>
      <div class="fields">
        <label class="field"><span>Je naam (mag leeg)</span><input id="cNaam" maxlength="100" autocomplete="name" value="${esc(u?.naam || "")}"></label>
        <label class="field"><span>Je e-mailadres (enkel als je een antwoord wil)</span><input id="cEmail" type="email" maxlength="200" autocomplete="email"></label>
      </div>
      <p class="hint">${u ? "Je bent ingelogd: de beheerder ziet bij je bericht ook je account. " : ""}Je bericht wordt bewaard tot de beheerder het verwijdert. Zie de <a href="#/privacy">privacyverklaring</a>.</p>
      <div class="row"><button class="btn primary" type="submit">Versturen</button></div>
      <p class="status" id="cStatus" role="status"></p>
    </form>` : `<p class="panel msg">Het contactformulier werkt nog niet: de server is niet ingesteld.</p>`}`;
  const form = root.querySelector("#contactForm");
  if (!form) return;
  root.querySelector("#cBericht").focus();
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    const st = root.querySelector("#cStatus");
    const bericht = root.querySelector("#cBericht").value.trim();
    if (bericht.length < 5) { st.textContent = "Schrijf eerst je bericht."; st.className = "status err"; return; }
    btn.disabled = true;
    st.innerHTML = `<span class="spin"></span>Versturen…`;
    st.className = "status";
    try {
      await api("/contact", { method: "POST", auth: !!u, body: {
        soort: form.querySelector("input[name=soort]:checked")?.value, bericht,
        naam: root.querySelector("#cNaam").value.trim(), email: root.querySelector("#cEmail").value.trim(), pagina: vanaf || ""
      } });
      const email = root.querySelector("#cEmail").value.trim();
      form.outerHTML = `<div class="panel">
        <h2>Bedankt, je bericht is verstuurd</h2>
        <p class="sub">${email ? `De beheerder antwoordt naar <b>${esc(email)}</b>.` : "Je gaf geen e-mailadres op, dus je krijgt geen persoonlijk antwoord."}</p>
        <div class="row"><a class="btn primary" href="${esc(vanaf || "#/")}">Terug</a><a class="btn" href="#/contact" id="cAgain">Nog een bericht</a></div>
      </div>`;
      root.querySelector("#cAgain").onclick = ev => { ev.preventDefault(); renderContact(root, vanaf); };
    } catch (err) {
      btn.disabled = false;
      st.textContent = err.status === 429 ? "Je stuurde al veel berichten. Probeer het over een uur opnieuw." : err.message;
      st.className = "status err";
    }
  };
}
