# codepsat

Nahraješ screenshot chatu a dostaneš tři odpovědi v tónu, který si vybereš (Chill, Vtipná, Flirt, Drzá), a upřímný rozbor: zájem v procentech, red flagy, kdo víc píše, jak rychle odpovídá a co dělat dál. Appka je PWA, takže na mobilu jde přidat na plochu a chová se jako normální aplikace.

## Spuštění

Potřebuješ Node 22 nebo novější.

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
| `CODEPSAT_MODEL` | `claude-haiku-5-5` | model, který čte screenshoty (nejlevnější) |
| `CODEPSAT_EFFORT` | `low` | úsilí modelu (`low`, `medium`, `high`); vyšší je pomalejší a dražší |
| `CODEPSAT_FAST` | vypnuto | `1` zapne rychlý výstup (dražší) |

Další proměnné (účty, platby, limity) jsou v `.env.example` a v návodu níž.

## Co je naostro a co je ukázka

| Věc | Stav |
|---|---|
| Nahrání, vložení (⌘V/Ctrl+V) a přetažení screenshotu, kontrola rozmazaných a prázdných obrázků | naostro |
| Odpovědi, rozbor, první zpráva, vlákno konverzace | naostro s AI, jinak ukázka se štítkem |
| Úpravy odpovědí (Kratší, Víc jako já, Přidej otázku…) | naostro s AI, bez AI jednodušší úpravy přímo v telefonu |
| Kopírování, sdílení, story obrázek 1080 × 1920 | naostro |
| Historie, mazání s Vrátit, automatické mazání po 7/30/90 dnech | naostro, jen v tomhle zařízení |
| Limit 1 analýza zdarma denně, odpočet do půlnoci | se Supabase hlídá server, jinak jen zařízení |
| Pozvánky kámošů (+3 analýzy, kámoš 1 celý rozbor) | se Supabase v databázi, jinak lokální server (`data/invites.json`) |
| Platba za Plus (199 Kč měsíc, 99 Kč týden) | se Stripe naostro, jinak **testovací režim** |
| Přihlášení Google / e-mail (kód) | se Supabase naostro, jinak **testovací režim** v zařízení |

## Soukromí

Screenshoty se nikam neukládají, ani v telefonu, ani na serveru. Zmenšené se pošlou jen do Claude API, a to jen v živém režimu. V historii zůstane jen text výsledku.

## Vývojářský panel

Otevře se klávesou **Shift+D**, adresou `/#dev` nebo sedmi klepnutími na Chromíka na Domů (pak je i v Účtu). Umí přepnout ukázkový režim, vybrat ukázkový chat (A–E), nasimulovat nečitelný screenshot, vyčerpat nebo vrátit dnešní analýzu, přidat pozvaného kámoše, zrušit Plus a znovu pustit úvod.

## Struktura

```
server.mjs              server: statické soubory, /api/analyze (SSE), /api/replies, /api/rewrite, /api/invite
lib/ai.mjs              volání Claude API se strukturovaným výstupem
lib/accounts.mjs        účty, limity a pozvánky (Supabase)
lib/billing.mjs         předplatné Plus (Stripe)
supabase/schema.sql     tabulky a funkce databáze
public/js/core/cloud.js přihlášení a stav účtu v prohlížeči
public/index.html       kostra appky
public/css/             vzhled (app.css: základ, screens.css: obrazovky)
public/js/core/         navigace, stav, obrázky, téma
public/js/engine/       živá AI, ukázkový režim, texty a úpravy
public/js/screens/      jednotlivé obrazovky
public/js/ui/           Chromík, ikony, panely, toasty, konfety
public/sw.js            offline režim
```

## Spuštění naostro

Naostro běží appka na jednom Node serveru (hosting), účty a limity drží **Supabase**, platby **Stripe** a screenshoty čte **Claude Haiku 5.5**. Každá část se zapne sama, jakmile vyplníš její proměnné (viz `.env.example`). Klíče patří jen do proměnných na hostingu nebo do `.env`, nikdy do GitHubu.

### 1. Supabase (účty, limity, pozvánky)
1. Na [supabase.com](https://supabase.com) založ projekt (region Frankfurt).
2. **SQL Editor → New query**, vlož celý `supabase/schema.sql` a dej **Run**.
3. **Authentication → Sign In / Providers**: nech zapnutý **Email**. Pro Google zapni **Google** a vlož Client ID a Secret z [Google Cloud Console](https://console.cloud.google.com/apis/credentials) (OAuth client typu Web, do Authorized redirect URIs dej adresu, kterou ti Supabase ukáže u Google).
4. **Authentication → Emails → Magic Link**: do šablony přidej kód, třeba `<h2>{{ .Token }}</h2>`. Appka chce kód, ne jen odkaz (odkaz by se na mobilu otevřel mimo appku).
5. **Authentication → URL Configuration**: Site URL = adresa appky, do Redirect URLs přidej tutéž adresu.
6. **Project Settings → API**: zkopíruj URL, anon (publishable) klíč a service_role (secret) klíč do `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
7. Na ostrý provoz nastav vlastní SMTP (Authentication → Emails → SMTP, třeba Resend). Vestavěný posílá jen pár e-mailů za hodinu.

### 2. Stripe (Plus)
1. Na [stripe.com](https://stripe.com) založ účet. Na zkoušku stačí testovací režim, naostro Stripe chce IČO a bankovní účet.
2. **Product catalog → Add product** „codepsat Plus“ se dvěma opakovanými cenami v CZK: 199 Kč měsíčně a 99 Kč týdně. ID cen (`price_…`) dej do `STRIPE_PRICE_MONTH` a `STRIPE_PRICE_WEEK`.
3. **Developers → API keys**: Secret key do `STRIPE_SECRET_KEY`.
4. **Developers → Webhooks → Add endpoint**: `https://TVOJE-ADRESA/api/stripe/webhook`, události `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`. Signing secret do `STRIPE_WEBHOOK_SECRET`.
5. **Settings → Billing → Customer portal**: zapni a povol zrušení předplatného. Odtud uživatel ruší Plus a mění kartu.

### 3. Claude API (čtení screenshotů)
Na [console.anthropic.com](https://console.anthropic.com) si dobij kredit (Billing) a vytvoř API klíč do `ANTHROPIC_API_KEY`. Jedna analýza s Haiku 5.5 stojí odhadem kolem 0,002 $ (asi 5 haléřů). V Console si nastav měsíční limit útraty.

### 4. Hosting (třeba Railway)
1. [railway.com](https://railway.com) → New Project → Deploy from GitHub → repo `rizzai`. Railway pozná Node a spustí `npm start`.
2. Do **Variables** vlož všechny proměnné z kroků 1 až 3, k tomu `TRUST_PROXY=1` a `APP_URL=https://tvoje-adresa`.
3. **Settings → Networking → Generate Domain**. Tuhle adresu pak dej do Supabase (URL Configuration) a do Stripe webhooku.

### Limity proti zneužití
Analýzy odečítá server ještě před voláním AI a když AI selže nebo je screenshot nečitelný, vrátí je. Zdarma je 1 analýza denně na účet a max 10 analýz zdarma denně z jedné IP adresy. Plus má strop 100 analýz denně a dalších odpovědí a úprav je max 150 denně. Všechno jde změnit v proměnných `CODEPSAT_*`.

## GitHub Pages

Obsah složky `public/` je ve větvi `gh-pages`, odkud ho GitHub Pages servíruje: https://drixxycekkk.github.io/rizzai/. Tam není server, takže appka běží v ukázkovém režimu a pozvánky se nepočítají. Po změnách aktualizuješ web takhle:

```bash
git subtree push --prefix public origin gh-pages
```

Poprvé je potřeba v repozitáři nastavit **Settings → Pages → Source: Deploy from a branch → `gh-pages` / root**.
