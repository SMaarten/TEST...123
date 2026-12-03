// "Hoe het werkt": uitleg voor leerlingen en leerkrachten, van het insturen van een cursus tot het maken van een toets.
// Pagina voor bezoekers: de diensten achter de site (Claude) worden hier niet genoemd.
import { EXAMEN_VRAGEN } from "./util.js";
import { VRAGEN_PER_TOETS } from "./app.js";

const STAPPEN = [
  ["Cursus insturen", `Log in en klik op <a href="#/voorstel">+ Hoofdstuk toevoegen</a>. Kies vak, jaar en hoofdstuk en voeg de leerstof toe als PDF, foto's of tekst.`],
  ["Vragen worden gemaakt", "Uit de leerstof worden automatisch meerkeuzevragen gemaakt, elk met uitleg. Genoeg om minstens drie verschillende toetsen te maken."],
  ["Nagekeken", "De beheerder leest de vragen na en schrapt of verbetert wat niet klopt. Daarom duurt het soms even voor een hoofdstuk online staat."],
  ["Online", "Het hoofdstuk verschijnt op de startpagina bij het juiste vak. Iedereen kan er vanaf dan toetsen mee maken."],
  ["Toets maken", "Kies het hoofdstuk, maak de toets en bekijk meteen je score met de verbetering en uitleg."]
];

export function renderUitleg(root) {
  root.innerHTML = `
    <header class="top">
      <span class="eyebrow">TEST...123 · uitleg</span>
      <h1>Hoe <mark>het werkt</mark></h1>
      <p class="sub">Oefentoetsen per vak en hoofdstuk, om je voor te bereiden op toetsen en examens. Gratis, en zonder login te gebruiken.</p>
    </header>

    <section class="panel uitleg">
      <h2>Van cursus tot toets</h2>
      <ol class="flow">${STAPPEN.map(([t, u], i) => `<li><span class="stap">${i + 1}</span><div><b>${t}</b><p>${u}</p></div></li>`).join("")}</ol>
      <p class="hint">Stuur alleen leerstof in, geen persoonlijke gegevens. Mis je een vak of hoofdstuk? Iedereen met een account kan het voorstellen.</p>
    </section>

    <section class="panel uitleg prose">
      <h2>Een toets maken</h2>
      <ol>
        <li>Kies op de <a href="#/">startpagina</a> een hoofdstuk.</li>
        <li>Kies hoe je de toets maakt:
          <ul>
            <li><b>Meerkeuze</b>: je kiest telkens uit enkele antwoorden en ziet na het indienen wat juist was.</li>
            <li><b>Zelf antwoorden</b>: je typt zelf je antwoord en krijgt meteen verbetering. Een paar vragen hebben toch keuzes, omdat ze anders niet te beantwoorden zijn.</li>
          </ul></li>
        <li>Je krijgt <b>${VRAGEN_PER_TOETS} vragen</b>, verdeeld over alle onderdelen van het hoofdstuk. Vragen die je al kreeg, komen pas terug als je de andere gezien hebt. Wil je oefenen onder tijdsdruk, kies dan een tijdslimiet.</li>
        <li>Klik op <b>Indienen</b>. Je ziet je score, bij elke vraag het juiste antwoord met uitleg, en hoe je scoorde per onderdeel.</li>
      </ol>
      <p>Een toets die je niet afmaakte, wordt bewaard: kom je later terug, dan ga je verder waar je was.</p>

      <h2>Een testexamen</h2>
      <p>Heeft een vak in jouw jaar meerdere hoofdstukken, dan staat bij dat vak een kaart <b>Testexamen</b>. Je vinkt aan welke hoofdstukken in je examen zitten en krijgt <b>${EXAMEN_VRAGEN} vragen</b>, verdeeld over die hoofdstukken. Achteraf zie je je score per hoofdstuk, zodat je weet wat je nog moet herhalen.</p>

      <h2>Oefenen</h2>
      <p>Naast toetsen kan je ook oefenen. Oefeningen tellen niet mee voor je scores.</p>
      <ul>
        <li><b>Mijn fouten</b>: elke vraag die je fout had, komt in je foutenlijst. Oefen ze opnieuw; beantwoord je ze juist, dan verdwijnen ze uit de lijst.</li>
        <li><b>Flitskaarten</b>: lees de vraag, denk aan het antwoord, draai de kaart om en zeg zelf of je het wist. Wat je niet wist, komt terug tot je het kent.</li>
        <li><b>Zwakke punten</b>: bij je scores zie je in welke onderdelen je het minst goed scoort, met een knop om net dat onderdeel te oefenen.</li>
      </ul>

      <h2>Met een account</h2>
      <p>Inloggen is niet nodig. Zonder account worden je scores en fouten enkel in je browser bewaard. Met een <a href="#/login">account</a>:</p>
      <ul>
        <li>zie je je scores en fouten op elk toestel (gsm, laptop, computer op school);</li>
        <li>word je met een klascode lid van de klas van je leerkracht;</li>
        <li>zie je bovenaan de startpagina de <b>opdrachten</b> die je leerkracht gaf, met de deadline;</li>
        <li>kan je zelf een hoofdstuk voorstellen.</li>
      </ul>

      <h2>Voor leerkrachten</h2>
      <p>Vraag de beheerder om je account de rol <b>leerkracht</b> te geven. Daarna maak je via <b>Mijn klassen</b> een klas en geef je de klascode aan je leerlingen. Je ziet hun scores per hoofdstuk en je kan een <b>opdracht</b> geven: een toets over de hoofdstukken die je kiest, met een deadline. Per opdracht zie je wie ze maakte en met welke score. Oefeningen van leerlingen zie je niet, enkel hun toetsen.</p>

      <h2>Klopt er iets niet?</h2>
      <ul>
        <li>Is één vraag fout of onduidelijk? Klik na de verbetering onder die vraag op <b>Klopt deze vraag niet?</b>. De beheerder kijkt ze na en verbetert ze.</li>
        <li>Werkt er iets niet, of heb je een vraag of idee? Gebruik <a href="#/contact">Contact</a> bovenaan de pagina.</li>
      </ul>
    </section>
    <p class="foot"><a href="#/">Naar de hoofdstukken</a> · <a href="#/contact">Contact</a> · <a href="#/privacy">Privacy</a></p>`;
}
