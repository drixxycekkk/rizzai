# Zkratka „blynkr“ (akční tlačítko)

Podržíš tlačítko, přijde jedna hotová odpověď a vložíš ji. Zkratka se na nic neptá a nic se v ní nevybírá. Tón odpovědí a učení jsou jen v nastavení na webu.

Verze 4 je finální: zkratka jen vyfotí obrazovku a udělá, co jí server odpoví. Texty, odkazy, číslo zkratky i adresu serveru řídí server, takže další změny už nepotřebují novou zkratku.

Zkratku vyrábí skript, ne ruční klikání. Na Macu (podepisuje ji příkaz `shortcuts`):

```bash
python3 tools/zkratka.py
```

Uloží podepsanou `public/blynkr.shortcut` s výchozí adresou serveru. Název souboru je i název zkratky po přidání. Starší `public/codepsat.shortcut` (verze 3) zůstává pro odkazy, které už kolují, a jako pojistka (`CODEPSAT_SHORTCUT_LATEST=3` ho vrátí na web).

Vzhled: bílá bublina chatu na světle modré (`CHATBUBBLE`, `LIGHT_BLUE`, z barev Zkratek nejblíž Blink Blue). V oznámení je malý maskot blynkr, obrázek je přímo ve zkratce (`tools/logo-oznameni.png`).

## Co zkratka dělá

1. **Komentář** nahoře: co zkratka dělá, co se ukládá a jak to vypnout
2. **Pořídit snímek obrazovky**, **Změnit velikost** na šířku 800 a **Převést** na JPEG (kvalita 0,8). Server si ho pak zmenší sám, jak potřebuje.
3. **Číslo zkratky** ze souboru `blynkr.txt` ve složce Zkratky a číslo ze starší zkratky (`codepsat.txt`), když v telefonu je.
4. **Adresa serveru** ze souboru `blynkr-server.txt`, když v něm je `https://`, jinak výchozí.
5. **Načíst obsah URL**: POST na `…/api/reply`, tělo **Soubor** = obrázek. Hlavičky:
   - `X-Codepsat-Id`: číslo zkratky, napoprvé prázdné
   - `X-Codepsat-Stare-Id`: číslo ze starší zkratky. Server ho vezme, jen když vlastní ještě není, a pošle ho zpátky jako `id`. Předplatné i nastavení tak po výměně zůstanou.
   - `X-Codepsat-Verze: 4`
6. Podle odpovědi serveru (všechno nepovinné, co neposílá, musí vynechat):

| Pole | Co zkratka udělá |
|---|---|
| `reply` | zkopíruje do schránky a krátce zavibruje |
| `title` | nadpis oznámení. Bez něj se oznámení neukáže, odpověď se zkopíruje potichu. |
| `message` | text oznámení, jinak se v oznámení ukáže `reply` |
| `url` | otevře odkaz, i po úspěšné odpovědi (předplatné, nastavení, novinka) |
| `id` | uloží jako číslo zkratky do `blynkr.txt` |
| `server` | uloží do `blynkr-server.txt` a od příštího podržení volá novou adresu |

Když nepřijde nic (server neběží), ukáže oznámení „Odpověď se nepovedla“.

Odpověď jde do schránky jako úplně první věc po zavolání serveru. Logo, oznámení, odkaz i ukládání souborů jsou až za ní, takže o ni nic z toho nemůže připravit.

## Stejná na všech iPhonech

Jedna zkratka pro iOS 27, 26 i 18, žádné zvláštní verze (iOS 19 až 25 neexistují, Apple přeskočil z 18 na 26). Drží to na třech pravidlech:

1. **Jen staré akce.** Všechny jsou ve Zkratkách nejpozději od iOS 14.5. Akce z iOS 26 a 27 sem nepatří, starší iPhone by je neuměl.
2. **Nic nestojí na tom, co iOS vrátí za chybějící soubor.** Zkratky berou i prázdný text jako hodnotu, takže „má jakoukoli hodnotu“ je jen na pole ze serveru. U souborů se rozhoduje podle obsahu, nebo až na serveru.
3. **Ozdoby až za odpovědí.** Když se něco z nich nepovede, odpověď už je ve schránce.

Hlídá to `tests/zkratka.test.mjs`: vezme skutečný obsah zkratky, provede ho akci po akci proti napodobenině serveru a na Macu zkontroluje i to, že `public/blynkr.shortcut` odpovídá nástroji. Skutečný iPhone to nenahradí, před zveřejněním ji vyzkoušej aspoň na jednom.

## Přestěhování na novou adresu (vlastní doména)

1. Přidej doménu ke službě na Railway (Settings → Networking → Custom Domain) a počkej, až na ní web běží (`https://nova-adresa/api/status`).
2. Na Railway nastav `CODEPSAT_SERVER_URL=https://nova-adresa`.
3. Každá zkratka verze 4 dostane adresu v příští odpovědi, uloží si ji a od dalšího podržení volá novou adresu. iPhone se jednou zeptá, jestli se smí připojit.

Starou adresu nech běžet aspoň pár měsíců, ať se přestěhují i ti, kdo zkratku dlouho nepoužili. **Pozor:** nastav jen adresu, na které server opravdu běží. Zkratka, která si uloží špatnou adresu, se už sama nevrátí.

## Verze zkratky

Číslo je v `tools/zkratka.py` (`VERSION`) a server ho dostane v hlavičce `X-Codepsat-Verze`.

| Verze | Co je jinak |
|---|---|
| bez hlavičky | první zkratky. Odpovídají dál, ale nic z chatů se neukládá. |
| 3 | zapne učení: server ukládá celé chaty i se snímkem. Stojí to u tlačítka na webu i v komentáři zkratky. |
| 4 | blynkr, finální: všechno řídí server včetně adresy (`server`), `url` i po odpovědi, oznámení jde vypnout |

Nová verze se do iPhonu sama nedostane. Web od 23. 12. 2026 nabízí verzi 4 (`LATEST` v `server.mjs`). Starší zkratky fungují dál a jednou denně v oznámení připomenou novou verzi. Výměnou provede `/navod?nova=1`: nová se jmenuje jinak, takže se na akčním tlačítku musí vybrat znovu.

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
