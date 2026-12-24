# Zkratka „blynkr“ (akční tlačítko)

Podržíš tlačítko, přijde jedna hotová odpověď a vložíš ji. Zkratka se na nic neptá a nic se v ní nevybírá. Tón odpovědí a učení jsou jen v nastavení na webu.

Zkratka jen vyfotí obrazovku a udělá, co jí server odpoví. Texty, odkazy, číslo zkratky i adresu serveru řídí server, takže další změny už nepotřebují novou zkratku. Verze 5 dělá totéž co čtyřka, jen rychleji.

Zkratku vyrábí skript, ne ruční klikání. Na Macu (podepisuje ji příkaz `shortcuts`):

```bash
python3 tools/zkratka.py
```

Uloží podepsanou `public/blynkr.shortcut` s výchozí adresou serveru. Název souboru je i název zkratky po přidání. Starší `public/codepsat.shortcut` (verze 3) zůstává pro odkazy, které už kolují, a jako pojistka (`CODEPSAT_SHORTCUT_LATEST=3` ho vrátí na web).

Vzhled: bílá bublina chatu na světle modré (`CHATBUBBLE`, `LIGHT_BLUE`, z barev Zkratek nejblíž Blink Blue). V oznámení je malý maskot blynkr, obrázek je přímo ve zkratce (`tools/logo-oznameni.png`).

## Co zkratka dělá

1. **Čas** (milisekundy od půlnoci a `<ddHHmmss>`) a přečtení malého souboru `blynkr-znovu.txt` ze složky Zkratky.
   - Když aktuální čas v `blynkr-znovu.txt` není: **Pořídit snímek obrazovky**, druhý **Čas** a **Převést** na JPEG (kvalita 0,3, bez metadat), bez změny velikosti. Jeden krok místo dvou: na iPhonu 16 Pro zabere 40 ms místo 100 a soubor je o pětinu menší (kolem 130 kB). Server si snímek zmenší jedním dekódováním na 800 px a 644 px. Rozdíl časů ukáže, jak dlouho iOS na snímek čekal: při dvou podrženích krátce po sobě iOS 27 přidá 3 sekundy, jinak snímek trvá 0,03 s.
   - Když v souboru je (krátké okno po odpovědi, výchozích 7 s přes `CODEPSAT_ZNOVU`): nefotí se vůbec a místo snímku se připraví jen text `znovu`. Server vezme minulý snímek z paměti (drží si ho nejvýš 30 s) a pokračuje stejně, jako by přišel tentýž snímek podruhé.
2. **Vizitka** ze souboru `blynkr.txt` ve složce Zkratky: `https://server/api/reply#číslo`. Adresa i číslo v jednom, takže se kromě okna čte jediný soubor.
   Když v něm `https://` není (první podržení, nebo tam je samotné číslo z verze 4), použije se výchozí adresa a přečte se i číslo ze starší zkratky (`codepsat.txt`).
3. **Načíst obsah URL**: POST na adresu z vizitky, tělo **Soubor** = výsledek podmínky (**If Result**: JPEG, nebo text `znovu`). Část za `#` se po síti neposílá, číslo a časy jdou v hlavičkách:
   - `X-Codepsat-Id`: celá vizitka (server si z ní vezme číslo), napoprvé prázdné
   - `X-Codepsat-Stare-Id`: číslo ze starší zkratky. Server ho vezme, jen když vlastní ještě není, a pošle ho zpátky ve vizitce. Předplatné i nastavení tak po výměně zůstanou.
   - `X-Codepsat-Verze: 5`
   - `X-Codepsat-Cas`: tři časy v milisekundách od půlnoci (podržení, po snímku, těsně před odesláním) a časové pásmo telefonu, třeba `+01:00`. Při podržení bez snímku je prostřední číslo prázdné (do průměrů čekání se nepočítá, pro výpočet okna stačí čas před odesláním a pásmo). Server podle nich v přehledu `/admin` vidí, co v telefonu zdržuje.
4. Podle odpovědi serveru (všechno nepovinné, co neposílá, musí vynechat), v tomhle pořadí:

| Pole | Co zkratka udělá |
|---|---|
| `reply` | zkopíruje do schránky |
| `id` | uloží do `blynkr.txt` jako vizitku. Od příštího podržení volá adresu, která v ní je. Přijde jen napoprvé a při změně adresy. |
| `url` | otevře odkaz, i po úspěšné odpovědi (předplatné, nastavení, novinka) |
| `title` | nadpis oznámení, pod ním `reply`. Bez nadpisu se oznámení neukáže, odpověď se zkopíruje potichu. |
| `message` | text oznámení, když `reply` nepřišla (chyba, došly odpovědi zdarma) |
| `reply` | krátce zavibruje. Až po oznámení, Zkratky totiž na konec vibrace čekají. |
| `again` | uloží do `blynkr-znovu.txt` (až za oznámením a vibrací, takže na uložení nikdo nečeká). Časy `<ddHHmmss>` podle hodin telefonu za každou sekundu, kdy smí další podržení přijít bez snímku. `-` okno zruší (třeba po restartu serveru), bez pole se fotí pokaždé. |

5. **Komentář** na konci: co zkratka dělá, co se ukládá a jak to vypnout.

Když nepřijde nic (server neběží), ukáže oznámení „Odpověď se nepovedla“.

Odpověď jde do schránky jako úplně první věc po zavolání serveru. Uložení vizitky, odkaz, logo i oznámení jsou až za ní, takže o ni nic z toho nemůže připravit.

**Když má někdo oznámení pro Zkratky vypnutá**, zkratka se na oznámení zastaví s chybou. Proto je až za vizitkou a odkazem: odpověď je ve schránce, číslo je uložené (jinak by byl při každém podržení nový člověk a psalo by se mu pořád zdarma) a stránka s předplatným se otevře. Chybí jen nadpis a vibrace. Zapíná se to v Nastavení → Oznámení → Zkratky.

## Stejná na všech iPhonech

Jedna zkratka pro iOS 27, 26 i 18, žádné zvláštní verze (iOS 19 až 25 neexistují, Apple přeskočil z 18 na 26). Drží to na třech pravidlech:

1. **Jen staré akce.** Všechny jsou ve Zkratkách nejpozději od iOS 14.5. Akce z iOS 26 a 27 sem nepatří, starší iPhone by je neuměl.
2. **Nic nestojí na tom, co iOS vrátí za chybějící soubor.** Zkratky berou i prázdný text jako hodnotu, takže „má jakoukoli hodnotu“ je jen na pole ze serveru. U souborů se rozhoduje podle obsahu, nebo až na serveru.
3. **Ozdoby až za odpovědí.** Když se něco z nich nepovede, odpověď už je ve schránce.

Hlídá to `tests/zkratka.test.mjs`: vezme skutečný obsah zkratky, provede ho akci po akci proti napodobenině serveru a na Macu zkontroluje i to, že `public/blynkr.shortcut` odpovídá nástroji. Hlídá i rychlost: pořadí kroků a kolik jich smí proběhnout, než přijde oznámení. `tests/server.test.mjs` pak stejnou zkratku pustí proti skutečnému serveru. Skutečný iPhone to nenahradí, před zveřejněním ji vyzkoušej aspoň na jednom.

## Přestěhování na novou adresu (vlastní doména)

1. Přidej doménu ke službě na Railway (Settings → Networking → Custom Domain) a počkej, až na ní web běží (`https://nova-adresa/api/status`).
2. Na Railway nastav `CODEPSAT_SERVER_URL=https://nova-adresa`.
3. Každá zkratka od verze 4 dostane novou adresu s příští odpovědí, uloží si ji a od dalšího podržení ji volá. iPhone se jednou zeptá, jestli se smí připojit.

Starou adresu nech běžet aspoň pár měsíců, ať se přestěhují i ti, kdo zkratku dlouho nepoužili. **Pozor:** nastav jen adresu, na které server opravdu běží. Zkratka, která si uloží špatnou adresu, se už sama nevrátí.

## Verze zkratky

Číslo je v `tools/zkratka.py` (`VERSION`) a server ho dostane v hlavičce `X-Codepsat-Verze`.

| Verze | Co je jinak |
|---|---|
| bez hlavičky | první zkratky. Odpovídají dál, ale nic z chatů se neukládá. |
| 3 | zapne učení: server ukládá celé chaty i se snímkem. Stojí to u tlačítka na webu i v komentáři zkratky. |
| 4 | blynkr: všechno řídí server včetně adresy (`server`, uloží se do `blynkr-server.txt`), `url` i po odpovědi, oznámení jde vypnout |
| 5 | totéž, jen rychleji: krátké okno pro další podržení bez nového snímku (`blynkr-znovu.txt`, pole `again`, při podržení hned po odpovědi pošle jen `znovu`), jediný převod na JPEG (kvalita 0,3) bez změny velikosti (na iPhonu 16 Pro 40 ms místo 100 a soubor o pětinu menší), hlavička `X-Codepsat-Cas`, jeden soubor s vizitkou místo tří a oznámení před vibrací. Do oznámení proběhne nejvýš 36 kroků (bez snímku 34) a mezi odpovědí serveru a oznámením jsou jen drobné, na Macu pod půl milisekundy každý. Funguje i s vypnutými oznámeními. |

Nová verze se do iPhonu sama nedostane. Kterou web nabízí, říká `LATEST` v `server.mjs`. Starší zkratky fungují dál a jednou denně v oznámení připomenou novou verzi. Výměnou provede:

- `/navod?nova=1` u zkratky codepsat (do verze 3): nová se jmenuje jinak, takže se na akčním tlačítku musí vybrat znovu,
- `/navod?nova=2` u zkratky blynkr (od verze 4): jmenuje se stejně, iPhone nabídne **Nahradit**.

**Návrat serveru na verzi před vizitkou** (před 23. 12. 2026 večer): starší server vizitce nerozumí, bral by ji jako neplatné číslo a dal telefonu nové. Lidé by přišli o předplatné a nastavení. Když je potřeba se vrátit, nech v kódu aspoň `idFrom` z `lib/ids.mjs`.

## Dostat ji do iPhonu

1. V Safari na iPhonu otevři `https://rizzai-production.up.railway.app/navod` a klepni na **Stáhnout zkratku** (nebo rovnou `/blynkr.shortcut`) → **Přidat zkratku**.
2. Nastavení → Akční tlačítko → Zkratka → Vybrat zkratku → **blynkr**. Bez akčního tlačítka: Nastavení → Zpřístupnění → Dotyk → Klepnutí na zadní stranu → Poklepání.
3. První podržení: povol připojení k serveru (a případně přístup k souborům).

## Odkaz pro ostatní

1. V aplikaci Zkratky podrž **blynkr** → **Sdílet** → **Kopírovat odkaz iCloudu**.
2. Vlož ho na Railway do `SHORTCUT_ICLOUD_URL`. Tlačítko „Přidat zkratku“ na webu pak otevře rovnou Zkratky.

## Vložit v klávesnici

Zkratka umí odpověď zkopírovat, ale do pole v jiné appce ji sama nevloží. iOS ukáže nad klávesnicí návrh Vložit, jen když se pole otevře až po zkopírování. Proto je nejlepší podržet tlačítko se schovanou klávesnicí a do pole klepnout potom. Vkládat rovnou by uměla jen vlastní klávesnice, a ta potřebuje appku z App Storu.

## Vyzkoušet bez iPhonu

```bash
curl -X POST https://rizzai-production.up.railway.app/api/reply -H "X-Codepsat-Id: zkouska-z-pocitace-0001" --data-binary @screenshot.png
```

Vrátí `{"title": "…", "reply": "…"}`, nebo `{"title": "…", "message": "…", "error": "…"}`. Kódy chyb jsou v [README](README.md#api). Bez hlavičky `X-Codepsat-Verze` se z takové zkoušky nic neuloží.
