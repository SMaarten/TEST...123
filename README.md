# TEST...123 – Oefentoetsen

Oefentoetsen per vak en hoofdstuk voor het secundair onderwijs. Het doel: leerlingen beter voorbereiden op toetsen en examens. Iedereen kan zonder login toetsen maken, zijn fouten oefenen en flitskaarten gebruiken. Wie inlogt (met een zelfgekozen gebruikersnaam en wachtwoord; later ook Google, Microsoft of Smartschool), ziet zijn historiek op elk toestel, kan lid worden van een klas en een hoofdstuk voorstellen. Leerkrachten zien de scores van hun klassen. De beheerder keurt voorstellen goed en zet ze online.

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
- Op het keuzescherm van het examen kan je ook je fouten uit de gekozen hoofdstukken oefenen of er flitskaarten van maken (zie *Oefenen*).
- Kosten: een meerkeuze-examen kost niets (alles gebeurt in de browser). Bij zelf antwoorden kost elk verbeterd antwoord hetzelfde als bij een gewone toets (één korte aanroep naar Claude Haiku); het bestaande dagplafond van 5 000 verbeteringen blijft gelden.
- Zonder login worden scores, de al gekregen vragen en een lopende toets enkel in de browser bewaard.

**Oefenen (telt niet mee voor de scores)**
- Bij elke toets en elk testexamen staat onder de keuze voor meerkeuze of zelf antwoorden een blok **Oefenen**. Wat je daar doet, komt niet in je historiek, niet in je gemiddelde en niet bij de leerkracht, zodat de scores een eerlijk beeld blijven geven.
- **Mijn fouten**: elke vraag die je fout beantwoordt (in een toets, examen, opdracht of oefening), komt in je foutenlijst van dat hoofdstuk. Beantwoord je ze later juist, dan verdwijnt ze weer. "Mijn fouten" maakt een oefening met hoogstens 20 van die vragen. Na een toets met fouten staat in het resultaat ook een knop **Oefen je fouten**. Open gelaten vragen tellen niet als fout.
- **Flitskaarten**: 20 vragen uit het hoofdstuk (of de gekozen examenhoofdstukken), één per kaart. Je denkt aan het antwoord, draait de kaart om (knop of spatie) en zegt zelf of je het wist (J) of niet (N). Wat je niet wist, komt achteraan terug tot je het weet. De eerste keer telt voor je foutenlijst. Bij vragen die enkel met keuzes zinvol zijn, staan de keuzes op de kaart.
- **Zwakke punten**: bij *Jouw scores* van een hoofdstuk staan de (hoogstens 3) onderdelen waar je het slechtst scoort, berekend over je laatste 10 toetsen (onder 80%, met minstens 3 vragen). Met **Oefen** krijg je 10 vragen uit dat onderdeel, je fouten eruit eerst.
- Zonder login staat de foutenlijst in de browser; met een account op de server, dus op elk toestel dezelfde. Bij de eerste keer inloggen gaan de fouten van dat toestel mee naar het account.

**Een vraag melden**
- Na de verbetering staat bij elke vraag (ook op de achterkant van een flitskaart) **Klopt deze vraag niet?**. De leerling kiest een reden (juiste antwoord is fout, vraag onduidelijk, iets anders) en mag een toelichting geven. Er wordt geen naam bewaard.
- De melding komt in **Beheer → Meldingen** (zie Beheer).

**Opdrachten (leerkracht)**
- In het klasoverzicht (`#/klassen/<id>`) kiest de leerkracht onder **Opdrachten → + Nieuwe opdracht** een of meer hoofdstukken (ook van verschillende vakken), een titel en een deadline (beide mogen leeg).
- Eén hoofdstuk geeft een toets van 20 vragen, meerdere een toets van 40 vragen, verdeeld naar het aantal vragen per hoofdstuk (zoals bij het testexamen).
- Ingelogde leerlingen van die klas zien de opdracht bovenaan de startpagina onder **Mijn opdrachten** (`#/opdracht/<id>`): eerst wat nog moet gebeuren (op deadline), daarna wat de laatste twee weken af is. Een opdracht na de deadline kan nog gemaakt worden, maar staat in het rood.
- Het resultaat wordt bewaard onder `opdracht-<id>`. De leerkracht ziet per opdracht hoeveel leerlingen ze maakten en per leerling de laatste en beste score. Bij een opdracht is er geen *Oefenen*-blok: het is een toets.
- Een opdracht verwijderen haalt ze weg bij de leerlingen; hun scores blijven in hun eigen historiek.

**Hoe het werkt**
- Bovenaan elke pagina (en onderaan de startpagina) staat **Hoe het werkt** (`#/uitleg`, tekst in `js/uitleg.js`): een stappenschema van cursus insturen tot toets maken, en uitleg over toetsen, het testexamen, oefenen, accounts, leerkrachten en wat je doet als iets niet klopt. Zoals op alle pagina's voor bezoekers wordt Claude er niet genoemd ("de vragen worden automatisch gemaakt"). Pas de tekst aan als de werking van de site verandert.

**Contact**
- Bovenaan elke pagina (en onderaan de startpagina) staat **Contact** (`#/contact`): een formulier om de beheerder een probleem, vraag of idee te sturen. Naam en e-mailadres mogen leeg; wie een antwoord wil, vult een e-mailadres in. Ingelogd wordt ook het account meegestuurd, en altijd de pagina waar de bezoeker vandaan kwam.
- Berichten komen in **Beheer → Berichten** (er wordt geen mail verstuurd). Max. 5 berichten per uur per IP-adres en 100 per dag in totaal.

**Bovenaan elke pagina**
- Links een **Home**-knop (naar de startpagina) en het kruimelpad; rechts **Hoe het werkt**, **Contact** en **Inloggen**, of na het inloggen je naam (en **Mijn klassen** voor leerkrachten).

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
- Op de pagina's voor bezoekers (startpagina, toets, verbetering bij zelf antwoorden, voorstelformulier, foutmeldingen bij het insturen, "Hoe het werkt", contact) wordt Claude nergens vermeld. Alleen de beheerpagina noemt de diensten die erachter zitten.

**Beheer (alleen admin, met wachtwoord)**
- Via het linkje **Beheer** onderaan de startpagina. Beheer is ingedeeld in tabbladen, in de volgorde van het werk. Het gekozen tabblad staat in de URL (`#/beheer/<tab>`), dus herladen houdt je op dezelfde plek. Pijltjes links/rechts wisselen van tabblad. Een teller op **Hoofdstukken** en **Feedback** toont wat nog moet gebeuren.

*Te doen* (`#/beheer/todo`, standaard)
- Overzicht van wat wacht: vragenbanken klaar om na te kijken, het hoofdstuk dat in Nakijken staat, nieuwe voorstellen, mislukte opdrachten, gemelde vragen en nieuwe berichten. Elke regel heeft een knop die meteen naar de juiste plek gaat. Onderaan: aantal hoofdstukken online en aantal accounts.

*Hoofdstukken* (`#/beheer/hoofdstukken`): voorstel → vragen laten maken → nakijken → online zetten
- **Voorstellen**: per voorstel *Vragen laten maken*. Claude (Opus 5.5) leest de cursus en bepaalt zelf hoeveel vragen nodig zijn om de leerstof te dekken (minstens 60, zodat er minstens drie verschillende toetsen mogelijk zijn).
  - Dat gebeurt als **batch-opdracht** bij Claude: meestal klaar binnen enkele minuten tot een uur (maximaal 24 uur), aan de halve prijs. Het tabblad mag dicht; de status (*Claude maakt de vragen…*, gestart om …) staat bij het voorstel en de pagina kijkt om de 20 seconden of het klaar is.
  - Mislukt de opdracht (fout bij Claude, of na 24 uur vervallen), dan staat de reden bij het voorstel, ook als je de pagina later opnieuw opent, en kan je meteen opnieuw *Vragen laten maken*.
  - De knoppen volgen de toestand van het voorstel: **Resultaat nakijken** als er een nieuwe vragenbank klaarstaat (ook als die gemaakt werd nadat het hoofdstuk al online stond); **Naar Nakijken** als die vragen nu in Nakijken staan; is het hoofdstuk online en is er niets nieuws, dan het label *online gezet* met enkel een gewone knop **Opnieuw nakijken**. Een hoofdstuk dat langs een andere weg online kwam (bv. via Bewerken of een JSON-bestand) wordt herkend aan vak, jaar en nummer.
  - Het resultaat blijft op de server bewaard tot je opnieuw vragen laat maken of het voorstel verwijdert; de kostprijs wordt getoond bij het ophalen.
  - Waarom een batch: het gratis plan van Cloudflare laat de server maar enkele milliseconden rekentijd per aanvraag toe. Het antwoord van Claude live doorsturen (zoals vroeger) overschreed dat en brak af met *De verbinding met de server werd onderbroken*.
- **Nakijken** (verschijnt enkel als er iets na te kijken is): vragen **aanpassen** (vraag, juist antwoord, foute antwoorden, uitleg, en of de vraag enkel met keuzes te beantwoorden is) of schrappen, vak/jaar/hoofdstuk/titel aanpassen, eerst zelf uitproberen of als JSON downloaden. Let op: een vraag schrappen verschuift de nummers van de vragen erna, waardoor "al gekregen" en de foutenlijsten van leerlingen voor dat hoofdstuk een beetje door elkaar raken. Een foute vraag liever aanpassen dan schrappen.
- **Online zetten**: de server commit `data/<id>.json` en werkt `data/catalog.json` bij in deze repo. GitHub Pages publiceert het na ongeveer een minuut. Het voorstel blijft bewaard (gemarkeerd als *online gezet*), zodat je later opnieuw vragen kan laten maken.
- **Online hoofdstukken**: bewerken, verwijderen, of een kant-en-klaar JSON-bestand laden.

*Feedback* (`#/beheer/feedback`)
- **Meldingen over vragen**: gemelde vragen, met de redenen en toelichtingen (meldingen over dezelfde vraag samen). **Openen in Nakijken** laadt het hoofdstuk (tabblad Hoofdstukken) en opent die vraag meteen om aan te passen (gezocht op nummer, en anders op vraagtekst). Na het aanpassen: **Online zetten**, en dan **Afgehandeld**.
- **Berichten**: wat bezoekers via **Contact** stuurden, nieuwe bovenaan en gemarkeerd. Per bericht: soort, naam, account, e-mailadres, de pagina waar het verstuurd werd, en de knoppen **Antwoorden** (opent je mailprogramma, als er een e-mailadres is), **Gelezen** en **Verwijderen**.

*Gebruikers* (`#/beheer/gebruikers`)
- **+ Account maken**: de beheerder maakt zelf een account (gebruikersnaam en wachtwoord) voor een leerling of leerkracht, bv. voor wie geen e-mail heeft of voor een hele klas. Kies gebruikersnaam, naam, rol en eventueel meteen een of meer klassen. Het tijdelijke wachtwoord wordt voorgesteld (leesbaar, zonder tekens die je verwart, bv. `4dvt-e5kk-xs4c`; **Nieuw** maakt een ander) en mag je zelf aanpassen. Daarna toont Beheer de inloggegevens één keer, met een knop **Kopiëren** (tekst om door te geven). Het wachtwoord wordt nergens leesbaar bewaard; de gebruiker wijzigt het best bij **Mijn account**. Dezelfde controles als bij zelf registreren: geldige en vrije gebruikersnaam, minstens 8 tekens, de gebruikersnaam niet in het wachtwoord.
- **Lijst**: iedereen met een account, met per gebruiker de klassen waarin hij zit (met de leerkracht) en, bij leerkrachten, de klassen waaraan ze lesgeven. Zoeken kan ook op klas of leerkracht.
- **Bewerken** per gebruiker: naam, rol (leerling of leerkracht) en klassen. Een leerling in een klas zetten koppelt hem aan de leerkracht van die klas. Wie al in een klas zat, behoudt zijn oorspronkelijke datum; in een nieuwe klas telt het vanaf nu (de leerkracht ziet enkel toetsen van na het lid worden, net als bij lid worden met een klascode).
- **Nieuw wachtwoord** (enkel bij eigen accounts; stelt meteen een leesbaar wachtwoord voor) en **Verwijderen**.
- **Klassen**: alle klassen met leerkracht, klascode en aantal leerlingen. Onderaan maak je een klas voor een leerkracht (die moet eerst de rol leerkracht hebben); zet er daarna leerlingen in met **Bewerken**, of geef hen de klascode.

*Instellingen* (`#/beheer/instellingen`, pas geladen als je het tabblad opent)
- Claude API-sleutel, GitHub-token, repository, branch en de logins (client ID en secret per dienst; voor Smartschool ook het adres van de school). Geheimen staan enkel op de server en worden alleen gemaskeerd getoond. Bij elke login staat de redirect URI die je bij de registratie moet opgeven.

## Opbouw

```
index.html            pagina (startpagina, toets, voorstel, beheer)
css/style.css
js/app.js             startpagina, toets, testexamen, opdracht, oefenen (fouten, onderdeel, flitskaarten), melden, routering
js/account.js         inloggen en account maken, mijn account, klassen en opdrachten (leerkracht), privacy
js/voorstel.js        voorstelformulier
js/uitleg.js          pagina "Hoe het werkt"
js/contact.js         contactformulier
js/beheer.js          beheer in tabbladen (te doen, hoofdstukken: voorstellen/nakijken/online, feedback: meldingen/berichten, gebruikers, instellingen)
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
- Zelf antwoorden: de server zoekt de vraag en het juiste antwoord zelf op in de repo (de browser stuurt enkel hoofdstuk, vraagnummer en antwoord), zodat de verbetering niet als gratis chatdienst te misbruiken is. Max. 150 verbeteringen per uur per ingelogde leerling, 2 000 per uur per IP-adres (een school deelt vaak één adres) en 5 000 per dag in totaal (het dagplafond houdt de kosten onder ongeveer $2 per dag). Wat een leerling typt, wordt behandeld als antwoord, nooit als opdracht (`<` en `>` worden vervangen door `‹` en `›`, zodat het antwoord niet uit zijn afbakening kan breken maar "x > 3" leesbaar blijft). Zelf antwoorden wordt enkel aangeboden als de server kan verbeteren (`/status` → `verbeteren`); anders start meteen meerkeuze.
- Meldingen: iedereen kan melden (zonder login), max. 20 per uur per IP-adres en 300 per dag in totaal. Er wordt geen naam of IP-adres bij bewaard.
- Opdrachten: enkel de leerkracht van de klas maakt of verwijdert ze; een opdracht openen kan enkel wie lid is van die klas (of de leerkracht).
- Tegen misbruik: per gebruiker max. 30 uploads en 5 voorstellen per uur, en samen max. 50 voorstellen per dag. Claude maakt alleen vragen als de beheerder erop klikt, dus voorstellen kosten op zich niets.
- Het GitHub-token geef je best enkel toegang tot deze repo, met *Contents: Read and write*.

## Capaciteit

Berekend op 3 december 2026, met de gratis plannen van Cloudflare (Workers: 100 000 aanvragen per dag en 10 ms rekentijd per aanvraag; D1: 5 miljoen rijen lezen en 100 000 rijen schrijven per dag; KV: 100 000 keer lezen en 1 000 keer schrijven per dag). Over een daglimiet heen faalt het betrokken deel tot middernacht UTC (1 of 2 uur 's nachts in België).

| Wat | Serveraanvragen | Grens |
|---|---|---|
| Toets zonder login (meerkeuze) | 1 per bezoek | praktisch onbeperkt (GitHub Pages levert de vragen) |
| Toets met login (meerkeuze) | ongeveer 12 per toets, ongeveer 6 rijen geschreven | ongeveer 8 000 toetsen per dag |
| Examen of opdracht met login | ongeveer 16 per examen | ongeveer 6 000 per dag |
| Zelf antwoorden | +1 per verbeterd antwoord (+ Claude) | 5 000 antwoorden per dag = ongeveer 250 toetsen van 20 vragen |
| Vragen laten maken, online zetten | een handvol, enkel de beheerder | Batch API van Claude; GitHub Pages bouwt hoogstens ongeveer 10 keer per uur |

- **Tegelijk**: de Worker schaalt vanzelf. Een volledige school die in dezelfde minuut indient, is maar een tiental aanvragen per seconde, ruim binnen wat D1 aankan. De grens is dus de **daglimiet**, niet het aantal leerlingen tegelijk: met login ongeveer 1 500 leerlingen die elk 5 toetsen per dag maken.
- **Zelf antwoorden** hangt daarnaast af van de limieten van je Claude-account (aantal aanvragen per minuut, volgens je tier in de Claude Console).
- **Vragen laten maken** loopt via de Batch API, apart van de verbeteringen, en hindert de leerlingen niet. Tijdens het bouwen van GitHub Pages (ongeveer een minuut) krijgen leerlingen nog de vorige versie.
- **Als het misloopt**: zonder server werken meerkeuzetoetsen gewoon verder. Een resultaat dat niet bewaard kan worden, blijft in de browser staan en wordt later opnieuw verstuurd.
- **Op te volgen**: inloggen met een eigen account rekent het wachtwoord na met 100 000 rondes PBKDF2. Dat kan op het gratis plan boven de 10 ms rekentijd gaan wanneer een hele klas tegelijk inlogt (fout 1102). Een sessie blijft 30 dagen geldig, dus dat gebeurt zelden. Kijk na de eerste klasgebruiken in het Cloudflare-dashboard naar *CPU time* en fouten.
- **Groeien**: het betaalde Workers-plan ($5 per maand) verhoogt de aanvragen naar miljoenen per maand en de rekentijd naar 30 seconden. Het aantal tabellen of de code hoeft daarvoor niet te veranderen.

