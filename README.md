# codepsat

Podržíš akční tlačítko na iPhonu a zkratka **codepsat** vyfotí obrazovku. Server z chatu vyčte, jak píšeš a jaký má konverzace tón, a vrátí **jednu** odpověď napsanou tvým stylem. Zkratka ji zkopíruje do schránky, takže ji stačí vložit. Žádný účet ani nastavování.

Každá zkratka má 5 odpovědí zdarma. Pak ji tlačítko pošle na web, kde si jde koupit předplatné (Stripe). Web (`public/`) má jen dvě stránky: návod, jak si zkratku přidat (`/`), a předplatné (`/predplatne`).

Tohle je verze 1. Plná appka (rozbor chatu, návod na člověka, účty) je zálohovaná ve složce `../app-plna-verze/` mimo git.

**Jak to nasadit a otestovat na iPhonu, krok za krokem: [NAVOD.md](NAVOD.md).**

## Spuštění na počítači

Potřebuješ Node 22 nebo novější.

```bash
npm install
```

```bash
npm start
```

Pak otevři http://localhost:4174. Při vývoji použij `npm run dev`, server se po každé úpravě sám restartuje.

Odpovědi píše Claude. Na počítači se serverem se přihlas:

```bash
ant auth login   # nebo nastav ANTHROPIC_API_KEY
```

`ant auth login` otevře prohlížeč a přihlásí tě účtem Claude Console (to je jiný účet než claude.ai, klíč nikam nekopíruješ). Druhá možnost je zkopírovat `.env.example` do `.env` a vyplnit `ANTHROPIC_API_KEY`. Ve výpisu po startu pak uvidíš `mozek: Claude (…)`. Bez přihlášení server běží, ale zkratka ukáže „Odpovědi teď nejdou vytvořit“.

> **Pozor, jestli používáš Claude Code:** když ti Claude Code hlásí, že jeho vlastní `/login` brzy vyprší nebo už vypršel, spusť nejdřív `/login` v Claude Code. Jinak se Claude Code může bez ptaní přepnout na přihlášení z `ant auth login`. Pak by konverzace šla přes Console organizaci a účtovala by se jí.

Bez Stripu je placení vypnuté a všechno je zdarma (jen se stropy). Se Stripem a bez Supabase se počty odpovědí ukládají do `data/phones.json`, což stačí na zkoušení na počítači.

## Jak to funguje

1. Zkratka načte své číslo ze souboru `codepsat.txt` ve složce Zkratky. Napoprvé tam žádné není.
2. Pořídí snímek obrazovky, převede ho na JPEG o šířce 800 px a pošle ho na `POST /api/reply`. Číslo zkratky jde v hlavičce `X-Codepsat-Id`.
3. Server ověří, že zkratka má ještě odpovědi zdarma nebo předplatné, a pošle snímek Claude Opus 5.5 (nízké úsilí, strukturovaný výstup). Model bere bubliny vpravo jako tvoje zprávy a kopíruje z nich délku, velká písmena, interpunkci, háčky, emoji a slang.
4. Zkratka odpověď zkopíruje, zavibruje a ukáže oznámení. Nadpis posílá server, třeba „Zkopírováno · zbývají 3 zdarma“. Když se odpověď nepovede, ukáže důvod. Když došly odpovědi zdarma, otevře stránku předplatného.
5. Napoprvé server pošle nové číslo zkratky a ta si ho uloží do `codepsat.txt`. Server si z čísla ukládá jen otisk SHA-256.

Odpověď, která se nepovede (na snímku není chat, chyba AI, strop), se nepočítá. Odpověď zdarma se vrátí.

Jak zkratku vyrobit, je v [zkratka-iphone.md](zkratka-iphone.md).

## Předplatné

1. Když zkratce dojdou odpovědi zdarma, server pošle `url` na `/predplatne#t=…`. Lístek `t` je otisk zkratky podepsaný `CODEPSAT_SECRET`, platí 7 dní.
2. Stránka ukáže cenu (bere se ze Stripu podle `STRIPE_PRICE`) a tlačítko na platbu. `POST /api/checkout` vytvoří platbu Stripe Checkout s otiskem zkratky v `client_reference_id` a v metadatech.
3. Stripe pošle webhook na `/api/stripe/webhook` a server zapíše, do kdy předplatné platí (konec období + 1 den rezerva). Zrušení nebo nezaplacení přijde taky webhookem.
4. Zrušit jde přes zákaznický portál Stripe (`STRIPE_PORTAL_URL`, odkaz je na webu dole).

Cena v kódu není. Mění se ve Stripu (nová cena → nové `STRIPE_PRICE`).

## API

`POST /api/reply`: v těle obrázek (PNG, JPEG, WebP nebo GIF). Bere ho přímo, jako multipart, nebo jako JSON s base64 pod klíčem `image`. Volitelně hlavička `X-Codepsat-Id` s číslem zkratky. Odpovídá vždycky **200**, aby zkratka uměla ukázat i chybu:

- povedlo se: `{"title": "Zkopírováno · zbývají 4 zdarma", "reply": "…"}`
- nepovedlo se: `{"title": "Odpověď se nepovedla", "message": "…", "error": "kód"}` (pole `reply` chybí)
- došly odpovědi zdarma: navíc `"url": "https://…/predplatne#t=…"`
- zkratka ještě nemá číslo: navíc `"id": "…"`, které si má uložit

| `error` | kdy |
|---|---|
| `paywall` | došly odpovědi zdarma a zkratka nemá předplatné |
| `image`, `format`, `too_large` | chybí obrázek, jiný formát, nebo víc než 5 MB |
| `unreadable` | na snímku není chat ani profil (věta od modelu, co na snímku vidí) |
| `ip_cap`, `day_cap`, `phone_cap` | denní strop: zdarma z jedné IP, zdarma celkem, s předplatným na jednu zkratku |
| `busy_ip` | z téhle IP už běží 2 požadavky najednou |
| `ai_off` | server nemá přístup ke Claude API |
| `busy`, `slow`, `refusal`, `failed` | přetížení, odpověď trvala přes 25 s, model odmítl, jiná chyba |

Další adresy:

- `GET /api/status`: jestli běží AI, model, placení, kolik je zdarma a odkaz na zkratku (`shortcutUrl`)
- `GET /api/plan`: cena předplatného pro web (`label`, třeba „199 Kč měsíčně“) a odkaz na portál
- `POST /api/checkout` s `{"t": "lístek"}`: vrátí `{"url": "…"}` na platbu Stripe
- `POST /api/stripe/webhook`: webhooky ze Stripu (ověřuje podpis)

## Nastavení

| Proměnná | Výchozí | K čemu |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | klíč ke Claude API (na hostingu povinný) |
| `CODEPSAT_MODEL` | `claude-opus-5-5` | model, který píše odpovědi (`claude-haiku-5-5` je zhruba 40× levnější) |
| `CODEPSAT_EFFORT` | `low` | úsilí modelu; vyšší je pomalejší a dražší |
| `STRIPE_SECRET_KEY` | – | tajný klíč Stripe; bez něj, ceny a webhooku je placení vypnuté |
| `STRIPE_PRICE` | – | ID ceny předplatného (`price_…`) |
| `STRIPE_WEBHOOK_SECRET` | – | podpisový klíč webhooku (`whsec_…`) |
| `STRIPE_PORTAL_URL` | – | odkaz na zákaznický portál Stripe (zrušení předplatného) |
| `CODEPSAT_SECRET` | – | tajný klíč pro odkazy na předplatné; bez něj přestanou platit po restartu |
| `APP_URL` | z požadavku | veřejná adresa webu pro odkazy a návrat z platby |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | – | kde se ukládají počty odpovědí a předplatné (místo `data/phones.json`) |
| `CODEPSAT_FREE` | `5` | odpovědí zdarma na zkratku (platí jen se zapnutým placením) |
| `CODEPSAT_PLUS_DAILY` | `300` | strop odpovědí za den na zkratku s předplatným |
| `CODEPSAT_PER_IP` | `200` | strop odpovědí zdarma z jedné IP adresy za den |
| `CODEPSAT_DAILY_CAP` | `5000` | strop odpovědí zdarma celkem za den |
| `SHORTCUT_ICLOUD_URL` | – | odkaz iCloudu na zkratku; dokud chybí, tlačítko na webu je šedé |
| `TRUST_PROXY` | – | `1` za proxy (Railway), aby server viděl skutečnou IP adresu a adresu webu |
| `CODEPSAT_DATA_DIR` | `data` | složka pro `phones.json`, když není Supabase |
| `PORT` | `4174` | port serveru |

Denní stropy se počítají v paměti serveru po pražských dnech a restart je vynuluje. Počítají se jen hotové odpovědi. Jedna odpověď stojí s Opus 5.5 odhadem kolem 0,01 až 0,02 $ (s Haiku 5.5 kolem 0,0005 $), takže strop 5000 odpovědí zdarma za den znamená až zhruba 50 až 100 $ denně. Pro začátek ho klidně sniž.

`SUPABASE_SECRET_KEY` funguje taky (místo `SUPABASE_SERVICE_ROLE_KEY`). Tabulku a funkce vytvoří [supabase/schema.sql](supabase/schema.sql).

## Soukromí

Server snímek obrazovky drží jen v paměti po dobu jedné odpovědi, pak ho zahodí. Nikam ho neukládá a v logu je jen čas, velikost a počet tokenů. O zkratce ukládá jen otisk jejího čísla, počty odpovědí a stav předplatného ve Stripu.

## Struktura

```
server.mjs          server: web, API, odpovědi zdarma, denní stropy
lib/ai.mjs          volání Claude API: zadání, schéma odpovědi, chyby
lib/image.mjs       vytažení obrázku z požadavku a kontrola formátu
lib/ids.mjs         číslo zkratky, jeho otisk a podepsané odkazy na předplatné
lib/phones.mjs      počty odpovědí a předplatné (Supabase, nebo soubor)
lib/billing.mjs     Stripe: cena, platba, webhooky
supabase/schema.sql tabulka codepsat_phones a funkce codepsat_take / codepsat_refund
tools/zkratka.py    vyrobí a podepíše zkratku codepsat.shortcut
public/             web: návod (index.html, site.js), předplatné (predplatne.html, predplatne.js), site.css
public/sw.js        odhlásí service worker staré appky v prohlížečích, kde zůstal
NAVOD.md            jak to nasadit a otestovat na iPhonu
```
