# TEST...123 – Oefentoetsen

Oefentoetsen per vak en hoofdstuk voor het secundair onderwijs. Iedereen kan zonder login toetsen maken. Wie inlogt (met een zelfgekozen gebruikersnaam en wachtwoord; later ook Google, Microsoft of Smartschool), ziet zijn historiek op elk toestel, kan lid worden van een klas en een hoofdstuk voorstellen. Leerkrachten zien de scores van hun klassen. De beheerder keurt voorstellen goed en zet ze online.

## Hoe het werkt

**Toetsen maken (iedereen, zonder login)**
- Op de startpagina staan alle hoofdstukken, gegroepeerd per vak.
- Bij elke nieuwe toets kiest de leerling hoe hij de toets maakt:
  - **Meerkeuze**: telkens kiezen uit enkele antwoorden; de verbetering komt na het indienen.
  - **Zelf antwoorden**: bij elke vraag zelf het antwoord typen (in het Nederlands) en op **Verbeter** klikken (of Enter). Het antwoord wordt meteen verbeterd: juist of fout, een korte feedback, het juiste antwoord en de uitleg. Vragen die alleen met keuzes zinvol zijn (bv. "Welke bewering is juist?"), tonen ook in deze modus hun keuzes en worden meteen verbeterd. Niet verbeterde vragen tellen bij het indienen als niet beantwoord. Deze modus heeft de server nodig; zonder server start meteen meerkeuze.
  - De laatste keuze wordt onthouden en voorgeselecteerd.
- Elke toets heeft **20 vragen**, verdeeld over de onderdelen van het hoofdstuk in verhouding tot het aantal vragen per onderdeel in de vragenbank (elk onderdeel minstens één vraag). Vragen die je al kreeg, komen pas terug als een onderdeel op is.
- Na het indienen: score, verbetering met uitleg en score per onderdeel. Optionele tijdslimiet.

**Testexamen (per vak en jaar)**
- Heeft een vak in een jaar minstens twee hoofdstukken, dan staat bij dat vak op de startpagina een kaart **Testexamen** (`#/examen/<id>`, bv. `#/examen/examen-wiskunde-1`).
- De leerling vinkt aan welke hoofdstukken in het examen komen (de laatste keuze wordt onthouden) en kiest daarna meerkeuze of zelf antwoorden, net als bij een gewone toets.
- Een examen telt altijd **40 vragen** (`EXAMEN_VRAGEN` in `js/util.js`), verdeeld over de gekozen hoofdstukken naar het aantal vragen in hun vragenbank (elk hoofdstuk minstens één). Binnen een hoofdstuk worden de vragen verdeeld over de onderdelen, zoals bij een gewone toets.
- De vragen tellen ook als "al gekregen" voor de gewone toets van dat hoofdstuk, zodat je niet steeds dezelfde vragen ziet.
- Na het indienen: score, verbetering en score per hoofdstuk. Het resultaat wordt bewaard onder het id van het examen (`examen-<vak>-<jaar>`), in de browser of in je account. Het staat bij **Mijn account** en als aparte kolom in het klasoverzicht van de leerkracht.
- Een lopend examen wordt bewaard en hervat, tenzij een van de hoofdstukken intussen veranderd is.
- Kosten: een meerkeuze-examen kost niets (alles gebeurt in de browser). Bij zelf antwoorden kost elk verbeterd antwoord hetzelfde als bij een gewone toets (één korte aanroep naar Claude Haiku); het bestaande dagplafond van 5 000 verbeteringen blijft gelden.
- Zonder login worden scores, de al gekregen vragen en een lopende toets enkel in de browser bewaard.

**Bovenaan elke pagina**
- Links een **Home**-knop (naar de startpagina) en het kruimelpad; rechts **Inloggen**, of na het inloggen je naam (en **Mijn klassen** voor leerkrachten).

**Account (optioneel, voor leerlingen en leerkrachten)**
- Via **Inloggen** → **Account maken** kiest iedereen zelf een gebruikersnaam (3 tot 30 tekens: letters, cijfers, `.`, `_`, `-`; hoofdletters maken niet uit), een naam (mag leeg; zichtbaar voor de leerkracht van een klas) en een wachtwoord van minstens 8 tekens.
- Wachtwoorden worden enkel als hash bewaard (PBKDF2-SHA256, 100 000 iteraties, eigen zout per account). Na 10 foute pogingen per kwartier voor dezelfde gebruikersnaam (of 20 vanaf hetzelfde IP-adres) wordt inloggen tijdelijk geblokkeerd.
- Er is geen e-mail, dus ook geen "wachtwoord vergeten"-link: de beheerder stelt dan onder **Beheer → Gebruikers** een tijdelijk wachtwoord in, dat de leerling daarna zelf wijzigt bij **Mijn account**.
- Later kunnen ook Google, Microsoft en Smartschool als login aangezet worden (de code is er al; enkel de logins die de beheerder instelde, worden getoond). Smartschool-co-accounts (ouders) worden dan geweigerd.
- Met een account: de historiek van alle toetsen en de al gekregen vragen staan op de server, dus op elk toestel dezelfde. Scores die al in de browser stonden, gaan bij het inloggen mee naar het account. Lukt het opslaan even niet (geen internet), dan wordt het later opnieuw geprobeerd.
- **Mijn account** (`#/mijn`): alle resultaten per hoofdstuk, lid worden van een klas met een klascode, klas verlaten, wachtwoord wijzigen, uitloggen, account en alle gegevens verwijderen.
- **Leerkrachten** (rol toegekend door de beheerder) maken via **Mijn klassen** (`#/klassen`) klassen aan en krijgen per klas een code van 6 tekens. In het klasoverzicht zien ze per leerling en per hoofdstuk de laatste score, de beste score en het aantal toetsen, enkel van toetsen gemaakt nadat de leerling lid werd.
- Een **privacyverklaring** staat op `#/privacy` (link onderaan de startpagina).

**Hoofdstuk voorstellen (ingelogd)**
- Via **+ Hoofdstuk toevoegen** stuurt een ingelogde gebruiker de cursus in: vak, jaar, hoofdstuk, optioneel titel en opmerking, plus de leerstof als PDF, foto's of tekst (samen max. 30 MB, max. 20 bestanden). Foto's worden in de browser verkleind.
- De bestanden gaan via de server naar de bestandsopslag van Claude en blijven daar bewaard tot de beheerder het voorstel verwijdert. Uploads waarvoor nooit een voorstel verstuurd werd, worden na een dag opgeruimd.
- Naam en e-mail van de indiener komen van het account.
- Op de pagina's voor bezoekers (startpagina, toets, verbetering bij zelf antwoorden, voorstelformulier, foutmeldingen bij het insturen) wordt Claude nergens vermeld. Alleen de beheerpagina noemt de diensten die erachter zitten.

**Beheer (alleen admin, met wachtwoord)**
- Via het linkje **Beheer** onderaan de startpagina.
- **Voorstellen**: per voorstel *Vragen laten maken*. Claude (Opus 5.5) leest de cursus en bepaalt zelf hoeveel vragen nodig zijn om de leerstof te dekken (minstens 60, zodat er minstens drie verschillende toetsen mogelijk zijn).
  - Dat gebeurt als **batch-opdracht** bij Claude: meestal klaar binnen enkele minuten tot een uur (maximaal 24 uur), aan de halve prijs. Het tabblad mag dicht; de status (*Claude maakt de vragen…*, gestart om …) staat bij het voorstel en de pagina kijkt om de 20 seconden of het klaar is.
  - Mislukt de opdracht (fout bij Claude, of na 24 uur vervallen), dan staat de reden bij het voorstel, ook als je de pagina later opnieuw opent, en kan je meteen opnieuw *Vragen laten maken*.
  - Is het klaar, dan verschijnt **Resultaat nakijken**. Het resultaat blijft op de server bewaard tot je opnieuw vragen laat maken of het voorstel verwijdert; de kostprijs wordt getoond.
  - Waarom een batch: het gratis plan van Cloudflare laat de server maar enkele milliseconden rekentijd per aanvraag toe. Het antwoord van Claude live doorsturen (zoals vroeger) overschreed dat en brak af met *De verbinding met de server werd onderbroken*.
- **Nakijken**: vragen schrappen, vak/jaar/hoofdstuk/titel aanpassen, eerst zelf uitproberen of als JSON downloaden.
- **Online zetten**: de server commit `data/<id>.json` en werkt `data/catalog.json` bij in deze repo. GitHub Pages publiceert het na ongeveer een minuut. Het voorstel blijft bewaard (gemarkeerd als *online gezet*), zodat je later opnieuw vragen kan laten maken.
- **Hoofdstukken**: bewerken, verwijderen, of een kant-en-klaar JSON-bestand laden.
- **Gebruikers**: iedereen die ooit inlogde, met de rol (leerling of leerkracht) aan te passen, een tijdelijk wachtwoord in te stellen, of te verwijderen.
- **Instellingen**: Claude API-sleutel, GitHub-token, repository, branch en de logins (client ID en secret per dienst; voor Smartschool ook het adres van de school). Geheimen staan enkel op de server en worden alleen gemaskeerd getoond. Bij elke login staat de redirect URI die je bij de registratie moet opgeven.

## Opbouw

```
index.html            pagina (startpagina, toets, voorstel, beheer)
css/style.css
js/app.js             startpagina, toets, testexamen en routering
js/account.js         inloggen en account maken, mijn account, klassen (leerkracht), privacy
js/voorstel.js        voorstelformulier
js/beheer.js          beheer (login, voorstellen, nakijken, hoofdstukken, instellingen)
js/api.js             aanroepen naar de server
js/config.js          adres van de server (API_URL)
js/util.js            gedeeld door site en server (formaat, controle, opslaan)
data/catalog.json     lijst van alle hoofdstukken
data/<id>.json        één bestand per hoofdstuk
favicon.svg, apple-touch-icon.png
worker/               de server (Cloudflare Worker), zie worker/README.md
```

De website is statisch (GitHub Pages). De server is een kleine Cloudflare Worker die de geheime sleutels bewaart, zodat ze nooit in de browser van een bezoeker terechtkomen, en die de accounts, resultaten en klassen bijhoudt in een Cloudflare D1-database. Zonder server werken de meerkeuzetoetsen gewoon (zonder login); accounts, zelf antwoorden, voorstellen en beheer hebben hem nodig.

### Hoofdstukformaat

Het eerste antwoord in `a` is altijd het juiste; de toets schudt de volgorde. 2 tot 6 antwoorden per vraag. `o` is de index van het onderdeel. `"k": 1` betekent dat de vraag alleen met de keuzes erbij te beantwoorden is; die vraag toont ook bij *zelf antwoorden* haar keuzes. Nieuwe hoofdstukken krijgen dat veld bij het maken van de vragen; bij oudere hoofdstukken herkent de site zulke vragen aan de vraagtekst (`needsChoices` in `js/util.js`) en aan vragen met maar twee antwoorden.

```json
{
  "id": "wiskunde-1-h3", "vak": "Wiskunde", "graad": "1ste jaar", "nr": "3",
  "titel": "Bewerkingen met positieve getallen",
  "beschrijving": "Zonder rekentoestel.",
  "onderdelen": [{ "nr": "3.1", "titel": "Ordenen en de getallenas" }],
  "vragen": [{ "o": 0, "v": "Welk getal is het kleinst?", "a": ["52,000 9", "52,001", "52,01", "52,1"], "u": "Uitleg…" }]
}
```

## Installeren

1. **Website**: Settings → Pages → *Deploy from a branch* → `main`, map `/ (root)`. Voor gebuisd.be: vul het in onder *Custom domain*.
2. **Server**: volg [worker/README.md](worker/README.md) en vul daarna het adres van de server in `js/config.js` in.
3. **Eerste keer inloggen**: ga naar *Beheer*, log in met het admin-wachtwoord en vul onder *Instellingen* de Claude API-sleutel en het GitHub-token in. Klik op *Verbinding testen*.
4. **Logins via Google, Microsoft of Smartschool** (optioneel, voor later): registreer de app bij die dienst (zie [worker/README.md](worker/README.md#logins-via-google-microsoft-of-smartschool)) en vul de gegevens in onder *Instellingen*. Zonder dat werkt inloggen met gebruikersnaam en wachtwoord gewoon.
5. **Privacyverklaring**: lees `#/privacy` na (tekst in `js/account.js`) en vul aan waar nodig, bv. een contactadres.

Lokaal testen: `python3 -m http.server 8765` en open http://localhost:8765. Rechtstreeks `index.html` openen werkt niet, omdat de browser dan geen vragenbestanden laadt.

## Veiligheid

- Bezoekers zien nooit sleutels; de server doet alle aanroepen naar Claude en GitHub.
- Eigen accounts: wachtwoorden enkel als PBKDF2-hash, afremming tegen raden, en de foutmelding verraadt niet of een gebruikersnaam bestaat.
- Externe logins gebruiken OAuth2 met `state` (en PKCE bij Google en Microsoft). De site krijgt nooit een wachtwoord van een leerling. Een leerlingensessie blijft 30 dagen geldig en is ondertekend met een geheime sleutel die de server zelf aanmaakt.
- Een leerkracht ziet enkel leerlingen die met de klascode zelf lid werden, en enkel hun toetsen van na dat moment.
- Het admin-wachtwoord staat als geheim op de server. Na 10 foute pogingen per uur wordt een IP-adres tijdelijk geblokkeerd. Een sessie blijft 7 dagen geldig; een nieuw wachtwoord maakt alle sessies ongeldig.
- Zelf antwoorden: de server zoekt de vraag en het juiste antwoord zelf op in de repo (de browser stuurt enkel hoofdstuk, vraagnummer en antwoord), zodat de verbetering niet als gratis chatdienst te misbruiken is. Max. 400 verbeteringen per uur per IP-adres (een klas deelt vaak één adres) en 5 000 per dag in totaal. Wat een leerling typt, wordt behandeld als antwoord, nooit als opdracht (`<` en `>` worden vervangen door `‹` en `›`, zodat het antwoord niet uit zijn afbakening kan breken maar "x > 3" leesbaar blijft). Zelf antwoorden wordt enkel aangeboden als de server kan verbeteren (`/status` → `verbeteren`); anders start meteen meerkeuze.
- Tegen misbruik: per gebruiker max. 30 uploads en 5 voorstellen per uur, en samen max. 50 voorstellen per dag. Claude maakt alleen vragen als de beheerder erop klikt, dus voorstellen kosten op zich niets.
- Het GitHub-token geef je best enkel toegang tot deze repo, met *Contents: Read and write*.
