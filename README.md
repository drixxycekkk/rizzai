# codepsat

Nahraješ screenshot chatu a dostaneš tři odpovědi v tónu, který si vybereš (Chill, Vtipná, Flirt, Drzá), a upřímný rozbor: zájem v procentech, red flagy, kdo víc píše, jak rychle odpovídá a co dělat dál. Appka je PWA, takže na mobilu jde přidat na plochu a chová se jako normální aplikace.

## Spuštění

Potřebuješ Node 20 nebo novější.

```bash
npm install
```

```bash
npm start
```

Pak otevři http://localhost:4174. Na počítači se appka ukáže v rámečku telefonu, na mobilu přes celou obrazovku.

**Na mobilu:** server po startu vypíše řádek `mobil: http://192.168.…:4174`. Tuhle adresu otevři na telefonu, který je na stejné wifi. Přes tuhle adresu appka funguje celá, jen ji nejde nainstalovat na plochu (prohlížeč to dovolí jen přes HTTPS nebo localhost).

Při vývoji použij `npm run dev`, server se po každé úpravě sám restartuje.

## Ukázkový režim a živá AI

Bez přihlášení ke Claude běží appka v **ukázkovém režimu**: screenshot se nečte a výsledky jsou z předpřipravených chatů. Takové výsledky mají žlutý štítek **Ukázka**. Klepnutím na něj se ukáže vysvětlení.

Pro skutečné čtení screenshotů se na počítači se serverem přihlas:

```bash
ant auth login   # nebo nastav ANTHROPIC_API_KEY
```

`ant auth login` otevře prohlížeč a přihlásí tě účtem Claude Console (to je jiný účet než claude.ai, klíč nikam nekopíruješ). Druhá možnost je zkopírovat `.env.example` do `.env` a vyplnit `ANTHROPIC_API_KEY`. Pak server restartuj. Ve výpisu po startu uvidíš `mozek: Claude (…)`.

> **Pozor, jestli používáš Claude Code:** když ti Claude Code hlásí, že jeho vlastní `/login` brzy vyprší nebo už vypršel, spusť nejdřív `/login` v Claude Code. Jinak se Claude Code může bez ptaní přepnout na přihlášení z `ant auth login`. Pak by konverzace šla přes Console organizaci a účtovala by se jí.

### Nastavení serveru (`.env`)

| Proměnná | Výchozí | K čemu |
|---|---|---|
| `PORT` | `4174` | port serveru |
| `CODEPSAT_MODEL` | `claude-opus-5-5` | model, který čte screenshoty |
| `CODEPSAT_EFFORT` | `low` | úsilí modelu (`low`, `medium`, `high`); vyšší je pomalejší a dražší |
| `CODEPSAT_FAST` | vypnuto | `1` zapne rychlý výstup (dražší) |

Když je model dočasně přetížený, API samo zkusí záložní model, takže uživatel chybu většinou neuvidí.

## Co je naostro a co je ukázka

| Věc | Stav |
|---|---|
| Nahrání, vložení (⌘V/Ctrl+V) a přetažení screenshotu, kontrola rozmazaných a prázdných obrázků | naostro |
| Odpovědi, rozbor, první zpráva, vlákno konverzace | naostro s AI, jinak ukázka se štítkem |
| Úpravy odpovědí (Kratší, Víc jako já, Přidej otázku…) | naostro s AI, bez AI jednodušší úpravy přímo v telefonu |
| Kopírování, sdílení, story obrázek 1080 × 1920 | naostro |
| Historie, mazání s Vrátit, automatické mazání po 7/30/90 dnech | naostro, jen v tomhle zařízení |
| Limit 1 analýza zdarma denně, odpočet do půlnoci | naostro |
| Pozvánky kámošů (+3 analýzy, kámoš 1 celý rozbor) | naostro přes lokální server (`data/invites.json`) |
| Platba za Plus (199 Kč měsíc, 99 Kč týden) | **testovací režim**, nic se neplatí |
| Přihlášení Apple / Google / e-mail | **testovací režim**, účet se uloží jen v zařízení |

## Soukromí

Screenshoty se nikam neukládají, ani v telefonu, ani na serveru. Zmenšené se pošlou jen do Claude API, a to jen v živém režimu. V historii zůstane jen text výsledku.

## Vývojářský panel

Otevře se klávesou **Shift+D**, adresou `/#dev` nebo sedmi klepnutími na Chromíka na Domů (pak je i v Účtu). Umí přepnout ukázkový režim, vybrat ukázkový chat (A–E), nasimulovat nečitelný screenshot, vyčerpat nebo vrátit dnešní analýzu, přidat pozvaného kámoše, zrušit Plus a znovu pustit úvod.

## Struktura

```
server.mjs              server: statické soubory, /api/analyze (SSE), /api/replies, /api/rewrite, /api/invite
lib/ai.mjs              volání Claude API se strukturovaným výstupem
public/index.html       kostra appky
public/css/             vzhled (app.css: základ, screens.css: obrazovky)
public/js/core/         navigace, stav, obrázky, téma
public/js/engine/       živá AI, ukázkový režim, texty a úpravy
public/js/screens/      jednotlivé obrazovky
public/js/ui/           Chromík, ikony, panely, toasty, konfety
public/sw.js            offline režim
```

## GitHub Pages

Obsah složky `public/` je ve větvi `gh-pages`, odkud ho GitHub Pages servíruje: https://drixxycekkk.github.io/rizzai/. Tam není server, takže appka běží v ukázkovém režimu a pozvánky se nepočítají. Po změnách aktualizuješ web takhle:

```bash
git subtree push --prefix public origin gh-pages
```

Poprvé je potřeba v repozitáři nastavit **Settings → Pages → Source: Deploy from a branch → `gh-pages` / root**.
