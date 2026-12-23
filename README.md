# blynkr

Dřív codepsat. Staré jméno zůstalo jen uvnitř: proměnné `CODEPSAT_*`, tabulky `codepsat_*`, hlavičky `X-Codepsat-*` a starší zkratka.

Podržíš akční tlačítko na iPhonu a zkratka **blynkr** vyfotí obrazovku. Server z chatu vyčte, jak píšeš a jaký má konverzace tón, a vrátí **jednu** odpověď napsanou tvým stylem. Zkratka ji zkopíruje do schránky, takže ji stačí vložit. Bez registrace a bez nastavování.

Každá zkratka má 5 odpovědí zdarma. Pak ji tlačítko pošle na web, kde si jde koupit předplatné (Stripe). Kdo nemá iPhone, nahraje screenshot na webu.

Odepisuje na cokoliv: kamarádovi, na rande, do práce, na nabídku, inzerát i e‑mail. Komu se píše, pozná model ze snímku (pole `vztah` v `lib/prompt.mjs`) a podle toho volí tón.

Web (`public/`) má pět stránek:

- `/` úvod (odkaz do storky): živý Chromík, ukázka na telefonu, vyzkoušení bez instalace, cena a otázky
- `/navod` průvodce přidáním zkratky: stáhnout, dát na tlačítko (podle displeje pozná akční tlačítko, u starších iPhonů klepnutí na záda) a vyzkoušet na chatu přímo na stránce. Na počítači ukáže QR kód.
- `/napsat` verze pro Android a počítač: člověk vybere, přetáhne nebo vloží screenshot a odpověď si zkopíruje. Platí pro ni stejné odpovědi zdarma, předplatné i učení.
- `/admin` přehled pro majitele: čísla z provozu za heslem (viz níže), nikde na něj nevede odkaz
- `/ucet` (vede tam i `/nastaveni`): odpovědi zdarma, předplatné, tón odpovědí a učení

Po každé odpovědi server chat ještě jednou v klidu přepíše do textu, uloží ho i se jmény a snímkem a učí se z něj, jak člověk píše.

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

1. Zkratka hned po podržení pořídí snímek obrazovky a převede ho na JPEG o šířce 800 px. Pak načte své číslo ze souboru `blynkr.txt` ve složce Zkratky. Napoprvé tam žádné není.
2. Snímek pošle na `POST /api/reply`. Číslo zkratky jde v hlavičce `X-Codepsat-Id`, číslo ze starší zkratky codepsat v `X-Codepsat-Stare-Id` a verze zkratky v `X-Codepsat-Verze`.
3. Server ověří, že zkratka má ještě odpovědi zdarma nebo předplatné, a pošle zmenšený snímek modelu z `CODEPSAT_MODEL` (nízké úsilí, strukturovaný výstup). Model chat nejdřív krátce rozebere: co to je a komu se píše, poslední 4 zprávy i s tím, kdo je poslal, co znamená ta poslední a co má odpověď udělat. Pak napíše dva nápady a vybere ten lepší. K tomu dostane tón z nastavení, dnešní datum, starší zprávy z rozjetého chatu a to, co se codepsat o stylu člověka naučil dřív. Háčky, první písmeno, tečku na konci, smích a emoji nakonec srovná kód (`lib/fit.mjs`, `lib/spice.mjs`) podle vlastních zpráv člověka.
4. Zkratka odpověď zkopíruje, zavibruje a ukáže oznámení. Nadpis posílá server, třeba „Zkopírováno · zbývají 3 zdarma“. Když se odpověď nepovede, ukáže důvod. Když došly odpovědi zdarma, nebo když na obrazovce není chat (třeba plocha), otevře nastavení.
5. Napoprvé server pošle nové číslo zkratky (nebo převezme to ze starší) a zkratka si ho uloží do `blynkr.txt`. Server si z čísla ukládá jen otisk SHA-256.
6. Teprve po odeslání odpovědi začne na pozadí přepis a učení, takže na ně nikdo nečeká.

Když člověk ve stejném chatu do čtvrt hodiny podrží tlačítko znovu, návrh mu nesedl a chce jiný. Server nejdřív bez AI porovná obrazovku s minulou (`lib/screen.mjs`: mřížka jasu ze středu snímku, bez stavové lišty, oznámení a pole pro psaní). Když je stejná, snímek se nečte a hned přijde druhý nápad, který model napsal už s první odpovědí: nečeká se na něj a nic nestojí. Když je obrazovka jiná, model přečte poslední zprávy a podle nich se pozná, jestli v chatu něco přibylo. Třetí a další návrh se píše jen z textu a model ví, co už nesedlo. Připravený nápad se zahodí, když si člověk mezitím změní tón nebo co o sobě napsal, a když pečlivý přepis zjistí, že rychlé čtení popletlo strany. Poslední chat, jeho rozbor a návrhy jsou jen v paměti serveru.

Aby odpověď přišla co nejdřív: model nepřemýšlí předem a rozbor píše zkráceně rovnou do odpovědi, server ji odešle hned, jak je vybraný lepší nápad (nečeká na zbytek JSON), zadání si API pamatuje a u zkratky použité v posledních 12 hodinách se píše zároveň s odečtením odpovědi v databázi. Když model včas nezačne psát, dostane tentýž chat i záložní (`CODEPSAT_SLOW`).

Odpověď, která se nepovede (na snímku není chat, chyba AI, strop), se z odpovědí zdarma neodečte, vrátí se. Do denních stropů se počítá, viz [Nastavení](#nastavení).

### Kdo co napsal

Pravidla jsou v `lib/prompt.mjs` (`WHO`) a používá je odpověď i přepis: rozhoduje strana bubliny, ne barva. Potvrzuje se to podle fotky u cizích zpráv a podle „Přečteno“ nebo fajfek u vlastních. Zvlášť jsou popsané appky, které mají všechno vlevo (Snapchat, Discord), citované zprávy, rozepsaný text v poli a oznámení přes obrazovku. Jak často rychlé čtení sedí s pečlivým přepisem, ukazuje sloupec `sides_ok` a pohled `codepsat_prehled`.

Jak zkratku vyrobit, je v [zkratka-iphone.md](zkratka-iphone.md).

## Testy

```bash
npm test
```

Spustí všechny testy (`tests/`): server se spustí naostro proti napodobeninám Claude API, Stripu a Supabase (Supabase jako skutečný Postgres přes PGlite se skutečným `schema.sql`), porovnání obrazovek, úpravy odpovědí (`lib/fit.mjs`) a ukázky. Nic se neplatí a nic nejde ven.

## Učení z chatů

Běží jen se zapnutým placením a jen u zkratek verze 3 a novějších (`LEARN_SINCE` v `server.mjs`), protože u jejich přidání stojí, že se text chatu ukládá. Starší zkratce server odpovídá dál, ale nic z jejích chatů neuloží.

1. **Přepis** (`lib/learning.mjs`, zadání `READ`): model přepíše celý chat ze snímku do textu a u každé zprávy určí, kdo ji poslal. Uloží se celý, i se jmény a se snímkem (viz Soukromí).
2. **Co se neukládá:** když model chat označí jako citlivý (sex, zdraví, víra, politika, hesla a údaje ke kartě, někdo mladší 18 let), neuloží se vůbec nic. Popis stylu a ukázky zpráv, které AI dostává zpátky, jsou bez jmen.
3. **Co člověk nakonec poslal:** z dalšího snímku stejného chatu se pozná, jestli návrh poslal (`sent`), upravil (`edited`), nebo napsal něco jiného (`own`). Když si ve stejném chatu řekne o další návrh, ten předchozí je odmítnutý (`again`); snímek se kvůli tomu znovu nečte. Ke každému návrhu se uloží i rozbor (`info`): jak AI chat pochopila, kolikátý návrh to byl, kudy šel a za jak dlouho.
4. **Styl:** po 8 vlastních zprávách člověka vznikne krátký popis, jak píše, a po každých dalších 10 se obnoví. Je v něm i to, co na návrzích mění nebo odmítá. K tomu server spočítá zvyky v číslech (`lib/habits.mjs`: délka, čárky, emoji, smích) a zprávy kamarádům drží zvlášť od těch do práce. Tohle všechno a pár ukázek dostane model ke každé další odpovědi. Návrhy codepsatu mezi jeho zprávy nepatří, ať se AI neučí sama od sebe.
5. **Vypnutí:** v nastavení. Smaže přepisy i naučený styl. Jinak se přepisy smažou samy po roce (`CODEPSAT_CHAT_DAYS`).

Model se tím nepřetrénuje, Claude zůstává stejný pro všechny. Zlepšuje se to, co k chatu dostane: popis stylu konkrétního člověka a lepší zadání. Na zadání je pohled `codepsat_prehled` v Supabase: po týdnech ukazuje, kolik návrhů lidi poslali, kolik si jich upravili a jestli sedělo, kdo co napsal. Po úpravě zadání změň `PROMPT_VERSION`, ukládá se ke každému přepisu.

## Nastavení a předplatné

1. Nastavení nemá heslo, patří ke zkratce. Odkaz na něj server pošle zkratce v `url`, když dojdou odpovědi zdarma a když na snímku není chat (podržení na ploše). Vede na `/ucet#t=…`. Lístek `t` je otisk zkratky podepsaný `CODEPSAT_SECRET` a platí 30 dní. Stránka si ho uloží v prohlížeči, takže příště ho otevře i odkaz „Nastavení“ na úvodu.
2. Stránka ukazuje odpovědi zdarma, předplatné (stav se bere živě ze Stripu: obnovení, zrušení ke konci období, nezaplacená platba), tón odpovědí a učení.
3. **Předplatit**: `POST /api/checkout` vytvoří platbu Stripe Checkout s otiskem zkratky v `client_reference_id` a v metadatech. Po zaplacení se Stripe vrátí na `/ucet?hotovo=1` a stránka počká na webhook.
4. Stripe pošle webhook na `/api/stripe/webhook` a server zapíše, do kdy předplatné platí (konec období + 1 den rezerva). Zrušení nebo nezaplacení přijde taky webhookem.
5. **Spravovat předplatné**: `POST /api/portal` otevře zákaznický portál Stripe (zrušení, karta, faktury). Ve Stripu musí být uložené nastavení Customer portal, jinak web zrušení neslibuje a tlačítko neukazuje. `STRIPE_PORTAL_URL` (přihlášení e-mailem) je jen náhradní cesta pro lidi bez iPhonu po ruce.
6. **Tón**: `POST /api/tone` uloží tón ke zkratce (`lib/tones.mjs`: podle chatu, víc flirtu, víc humoru, stručně, mile). Při odpovědi se přidá jako pokyn k požadavku na Claude. Styl psaní se kopíruje vždycky.
7. **Učení**: `POST /api/learn` ho zapne, nebo vypne a smaže všechno uložené.

Cena v kódu není. Mění se ve Stripu (nová cena → nové `STRIPE_PRICE`).

## API

`POST /api/reply`: v těle obrázek (PNG, JPEG, WebP nebo GIF). Bere ho přímo, jako multipart, nebo jako JSON s base64 pod klíčem `image`. Volitelně hlavičky `X-Codepsat-Id` s číslem zkratky (nebo celou vizitkou), `X-Codepsat-Stare-Id` s číslem ze starší zkratky a `X-Codepsat-Verze` s její verzí (od verze 3 se zapne učení). Odpovídá vždycky **200**, aby zkratka uměla ukázat i chybu:

- povedlo se: `{"title": "Zkopírováno · zbývají 4 zdarma", "reply": "…"}`
- nepovedlo se: `{"title": "Odpověď se nepovedla", "message": "…", "error": "kód"}` (pole `reply` chybí)
- došly odpovědi zdarma: navíc `"url": "https://…/ucet#t=…"` (se zapnutým placením i u `unreadable`, s `?z=plocha`)
- zkratka má uloženo něco jiného, než má mít: navíc `"id": "…"`, které si uloží. Verze 5 dostává vizitku `https://server/api/reply#číslo` (adresa i číslo v jednom), starší jen číslo.
- zkratka verze 4 a na Railway je `CODEPSAT_SERVER_URL`: navíc `"server": "https://…"`, kam se má zkratka přestěhovat (viz [zkratka-iphone.md](zkratka-iphone.md))
- `left` u povedené odpovědi: kolik odpovědí zdarma zbývá (`null` = předplatné). Čte ho `/napsat`, zkratka ne.

Hlavička `X-Codepsat-Siroky: 1` řekne, že snímek je z počítače (chat může být jen v části okna). Posílá ji `/napsat`.

| `error` | kdy |
|---|---|
| `paywall` | došly odpovědi zdarma a zkratka nemá předplatné |
| `image`, `format`, `too_large` | chybí obrázek, jiný formát, nebo víc než 5 MB |
| `unreadable` | na snímku není chat ani profil (věta od modelu, co na snímku vidí) |
| `ip_cap`, `day_cap`, `phone_cap` | denní strop: zdarma z jedné IP, zdarma celkem, s předplatným na jednu zkratku |
| `busy_ip` | zkratka už čeká na 2 odpovědi najednou, nebo z jedné IP běží víc než `CODEPSAT_BUSY_IP` požadavků |
| `ai_off` | server nemá přístup ke Claude API |
| `busy`, `slow`, `refusal`, `failed` | přetížení, odpověď trvala přes 25 s, model odmítl, jiná chyba |

Další adresy:

- `GET /api/status`: jestli běží AI, model, placení, kolik je zdarma a odkud se zkratka přidává (`shortcut`: `icloud`, `file`, nebo `null`; `shortcutUrl`)
- `GET /api/plan`: cena předplatného pro web (`label`, třeba „199 Kč měsíčně“), jestli jde předplatné zrušit v portálu (`manage`) a odkaz pro přihlášení e-mailem (`portalUrl`)
- `POST /api/account` s `{"t": "lístek"}`: všechno pro stránku nastavení (zdarma, předplatné, tón a nabídka tónů, `learn` = učení, nebo `null`, když databáze nemá nové sloupce)
- `POST /api/tone` s `{"t": "lístek", "tone": "humor"}`: uloží tón
- `POST /api/learn` s `{"t": "lístek", "on": false}`: zapne učení, nebo ho vypne a smaže uložené chaty i styl. Vrátí `{"learn": {"on", "chats", "style"}}`
- `POST /api/checkout` s `{"t": "lístek"}`: vrátí `{"url": "…"}` na platbu Stripe (409 `already`, když předplatné už běží)
- `POST /api/portal` s `{"t": "lístek"}`: vrátí `{"url": "…"}` do zákaznického portálu Stripe
- `POST /api/stripe/webhook`: webhooky ze Stripu (ověřuje podpis)
- `POST /api/try` s `{"text": "…", "tone": "auto"}`: vyzkoušení na úvodu. Odepíše za člověka na další zprávu ukázkového chatu. `"ready": true` znamená připravenou ukázku místo AI (AI nejde, nebo je vyčerpaný strop) a stránka to napíše. Nic se neukládá.
- `POST /api/link` s hlavičkou `X-Codepsat-Id`: vrátí `{"t": "lístek"}` do nastavení pro lidi z `/napsat`
- `GET /qr.svg`: QR kód s odkazem na průvodce (`lib/qr.mjs`, bez cizí služby)
- `GET /zkratka`: přesměruje na odkaz iCloudu, nebo na soubor `/blynkr.shortcut`. Odkazy `/nastaveni` a `/predplatne` ukážou stejnou stránku jako `/ucet`.

## Nastavení

| Proměnná | Výchozí | K čemu |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | klíč ke Claude API (na hostingu povinný) |
| `CODEPSAT_MODEL` | `claude-haiku-5-5` | model, který píše odpovědi. Naostro běží `claude-sonnet-5-6` (lepší, zhruba 10× dražší), viz níže |
| `CODEPSAT_READER` | `claude-haiku-5-5` | levný model na práci na pozadí: přepis chatu a styl člověka |
| `CODEPSAT_SMART` | `claude-sonnet-5-5` | platí, jen když hlavní model je Haiku: Haiku přečte snímek a tenhle model napíše flirt a usnulé chaty z textu (asi 7 haléřů místo 3); `0` = všechno píše `CODEPSAT_MODEL` |
| `CODEPSAT_EFFORT` | `low` | úsilí modelu; vyšší je pomalejší a dražší |
| `CODEPSAT_THINK` | vypnuté | `1` = vedle rychlé odpovědi poběží i ta s rozmyšlením předem (lepší, ale s příručkou trvá přes 10 s) |
| `CODEPSAT_WAIT` | `4500` | kolik milisekund nejvýš čekat na odpověď s rozmyšlením, pak odejde ta rychlá |
| `CODEPSAT_SLOW` | `2500` | jen Sonnet 5.6 a novější: když do téhle doby (ms) nezačne psát, dostane tentýž chat i Sonnet 5.5 a platí, co je dřív hotové |
| `STRIPE_SECRET_KEY` | – | tajný klíč Stripe; bez něj, ceny a webhooku je placení vypnuté |
| `STRIPE_PRICE` | – | ID ceny předplatného (`price_…`) |
| `STRIPE_WEBHOOK_SECRET` | – | podpisový klíč webhooku (`whsec_…`) |
| `STRIPE_PORTAL_URL` | – | nepovinný odkaz pro přihlášení e-mailem do portálu Stripe (pro lidi bez iPhonu po ruce) |
| `CODEPSAT_SECRET` | – | tajný klíč pro odkazy na nastavení; bez něj přestanou platit po restartu |
| `APP_URL` | adresa z Railway, jinak z požadavku | veřejná adresa webu pro odkazy a návrat z platby; nastav s vlastní doménou |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | – | kde se ukládají počty odpovědí, předplatné, naučený styl a přepisy chatů (místo souborů v `data/`) |
| `CODEPSAT_ADMIN_PASSWORD` | – | heslo do přehledu na `/admin`, aspoň 12 znaků; bez něj je přehled vypnutý |
| `CODEPSAT_FREE` | `5` | odpovědí zdarma na zkratku (platí jen se zapnutým placením) |
| `CODEPSAT_CHAT_DAYS` | `365` | po kolika dnech se přepisy chatů samy smažou (`0` = nikdy). Web slibuje rok, tak při změně uprav i texty. |
| `CODEPSAT_PLUS_DAILY` | `60` | strop odpovědí za den na zkratku s předplatným |
| `CODEPSAT_PER_IP` | `40` | strop odpovědí zdarma z jedné IP adresy za den |
| `CODEPSAT_NEW_PER_IP` | `15` | kolik nových zkratek denně smí začít z jedné IP adresy. Každá se počítá jednou. |
| `CODEPSAT_DAILY_CAP` | `1500` | strop odpovědí zdarma celkem za den |
| `CODEPSAT_HOUR_CAP` | `400` | strop odpovědí zdarma celkem za hodinu |
| `CODEPSAT_BUSY_IP` | `8` | kolik odpovědí najednou smí běžet z jedné IP adresy |
| `CODEPSAT_TRY_PER_IP` | `60` | vyzkoušení na úvodu: kolik odpovědí od AI denně z jedné IP adresy, pak připravená ukázka |
| `CODEPSAT_TRY_DAILY` | `1500` | vyzkoušení na úvodu: kolik odpovědí od AI denně celkem |
| `SHORTCUT_ICLOUD_URL` | – | odkaz iCloudu na zkratku; dokud chybí, tlačítko na webu stáhne soubor `public/blynkr.shortcut` |
| `CODEPSAT_SHORTCUT_LATEST` | `5` | nejnovější verze zkratky. Starší jednou denně připomenou výměnu. `3` vrátí na web starší `codepsat.shortcut`. |
| `TRUST_PROXY` | na Railway samo | `1` za jinou proxy, aby server viděl skutečnou IP adresu |
| `CODEPSAT_DATA_DIR` | `data` | složka pro `phones.json` a `chats.json`, když není Supabase |
| `PORT` | `4174` | port serveru |

Denní stropy se počítají v paměti serveru po pražských dnech a restart je vynuluje. Odpověď se do nich počítá od chvíle, kdy ji AI začne psát, takže je nejde obejít hromadou snímků naráz. Počítá se i chat, který AI odmítne, a podržení, které člověk zruší: obojí se platí. Výpadek AI se nepočítá. Jedna odpověď stojí naostro (Sonnet 5.6) odhadem 13 haléřů a přepis chatu na pozadí další 2 až 4 haléře. Strop 1500 odpovědí zdarma za den tak znamená nejvýš zhruba 250 Kč denně. Je to odhad, skutečné počty tokenů jsou v logu u každé odpovědi i u každého přepisu.

`SUPABASE_SECRET_KEY` funguje taky (místo `SUPABASE_SERVICE_ROLE_KEY`). Tabulky, funkce a přehled vytvoří [supabase/schema.sql](supabase/schema.sql). Jde spustit opakovaně. Dokud v Supabase není poslední verze, odpovědi fungují dál a jen učení je vypnuté a v nastavení není vidět.

## Soukromí

Se zapnutým učením se od všech ukládá celý přepis chatu (`codepsat_chats`) i se jmény, s kým si člověk píše, z jakého zařízení, co měl rozepsané, a k tomu snímek obrazovky v uzavřeném úložišti Supabase `snimky` (`lib/pictures.mjs`). Citlivé chaty (pravidlo `private` v `lib/prompt.mjs`) se neukládají vůbec. V logu je jen čas, velikost a počet tokenů, nikdy obsah chatu.

Co se ukládá, musí sedět s tím, co lidem říká web: `/navod`, `/napsat`, `/nastaveni`, otázky na úvodu a komentář ve zkratce (`tools/zkratka.py`). Když se změní jedno, změň i druhé.

Snímky zabírají nejvýš `CODEPSAT_SNIMKY_MB` (800 MB, Supabase dává zdarma 1 GB). Když se to zaplní, server smaže nejstarší snímky a texty nechá.

O zkratce ukládá otisk jejího čísla, počty odpovědí, tón a stav předplatného ve Stripu. Se zapnutým učením navíc popis stylu a posledních 40 vlastních zpráv člověka, to všechno bez jmen, ať je AI nepíše jiným lidem. K tabulkám v Supabase smí jen server.

Uložené chaty jsou osobní údaje, i těch, se kterými si člověk píše a kteří o tom nevědí.

## Struktura

```
server.mjs          server: web, API, odpovědi zdarma, denní stropy
lib/ai.mjs          volání Claude API: odpověď, přepis, styl, chyby
lib/prompt.mjs      zadání pro model a tvar toho, co vrací
lib/fit.mjs         srovná odpověď podle toho, jak člověk píše (háčky, velká písmena, tečka, emoji)
lib/learning.mjs    učení na pozadí: přepis, mazání jmen, co člověk poslal, styl
lib/image.mjs       vytažení obrázku z požadavku a kontrola formátu
lib/ids.mjs         číslo zkratky, jeho otisk a podepsané odkazy na nastavení
lib/phones.mjs      počty odpovědí, nastavení, předplatné a přepisy (Supabase, nebo soubory)
lib/tones.mjs       tóny odpovědí a pokyny pro model
lib/mozek/          příručka od Opusu, podle které Haiku odpovídá (odpoved.md, a dalsi.md, když naposled psal uživatel)
lib/billing.mjs     Stripe: cena, platba, portál, webhooky
lib/try.mjs         vyzkoušení na úvodu: připravená odpověď, když AI zrovna nejde
lib/assets.mjs      soubory webu: komprese, otisky v adresách (dlouhá cache), bezpečnostní hlavičky
lib/qr.mjs          QR kód pro průvodce na počítači
supabase/schema.sql tabulky codepsat_phones a codepsat_chats, funkce codepsat_take / codepsat_refund, přehled codepsat_prehled
tools/zkratka.py    vyrobí a podepíše zkratku blynkr.shortcut
tools/nahled.html   předloha obrázku, který se ukáže u poslaného odkazu (public/icons/nahled.jpg; úvodní stránka má vlastní nahled2.jpg)
public/             web: úvod (index.html, uvod.js a záběr nahoře tech2.js s 3D studiem tech2-studio.js), průvodce (navod), screenshot (napsat), nastavení (ucet), 404.html, site.css, codepsat.shortcut
public/chromik.js   živý Chromík: koule počítaná na grafické kartě (WebGL 2), odráží img/okoli.webp; bez WebGL zůstane obrázek
public/img/         obrázky vykreslené pro nás: Chromík (výrazy), iPhone z boku a zezadu, obloha a mraky, odrazy, fotky na úvod (foto/)
public/sw.js        odhlásí service worker staré appky v prohlížečích, kde zůstal
NAVOD.md            jak to nasadit a otestovat na iPhonu
```

## Přepnutí na Sonnet 5.6

Od 22. 12. 2026 běží naostro. Zapíná se proměnnou `CODEPSAT_MODEL=claude-sonnet-5-6`, zpátky to jde stejně, na `claude-sonnet-5-5`.

Cena za token je stejná, ale tenhle model přemýšlí před každou odpovědí a vypnout to nejde ([průvodce](https://platform.claude.com/docs/en/models/sonnet-5-6/migration-guide)). Přemýšlení se platí jako výstup a chvíli trvá. Server proto (`lib/ai.mjs`):

- chce nejnižší úsilí a co nejmíň přemýšlení a nechá na něj místo v limitu,
- nepoužije odpověď, která nedodržela tvar,
- pošle tentýž chat Sonnetu 5.5, když nový model vrátí chybu nebo do 2,5 s (`CODEPSAT_SLOW`) nezačne psát. Odmítnutý chat jinam neposílá.

Překlep v názvu modelu nebo model, ke kterému účet nemá přístup, odpovědi taky nezastaví: píše Sonnet 5.5 a důvod je v logu.

Jestli je nový model pomalejší, ukáže `/admin` (Čísla: rychlost podle nastaveného modelu a kolikrát zaskočil záložní). Kvalitu na skutečných chatech testy neměří.

## Přehled pro majitele (`/admin`)

- **Zapnutí:** nastavit `CODEPSAT_ADMIN_PASSWORD` a spustit poslední `supabase/schema.sql`. Změna hesla všechny odhlásí.
- **Přihlášení** (`lib/admin.mjs`): podepsaná cookie na týden, 8 špatných pokusů z jedné adresy za čtvrt hodiny.
- **Čísla** (`lib/stats.mjs`): počítá se jen kolikrát se co za den stalo, do tabulky `codepsat_dny` se přičítá každých 20 sekund. Žádné texty ani IP adresy. Návštěvy a odpovědi po dnech jsou až od nasazení přehledu, lidé a předplatné z tabulky `codepsat_phones`.
- **Data** (`lib/data.mjs`): uložené konverzace s návrhem a tím, co člověk opravdu poslal. Hledání, filtry, mazání po jedné a stažení (`/api/admin/data.csv`, `/api/admin/data.jsonl`). Místo otisku zkratky je v souborech jméno, které telefonu dáš v přehledu, nebo krátká značka člověka. Jsou to osobní údaje, stažené soubory nikam neposílat. Na webu je u tlačítek napsané, že chaty ukládáme a čteme.
- Cena umělé inteligence je odhad z počtu tokenů a ceníku v `lib/stats.mjs`. Platný účet je v Claude Console.

## Pozvánky, ukázky a verze zkratky

- **Pozvánky** (`lib/invites.mjs`): odkaz `/p/KOD`, QR kód `/qr.svg?p=KOD`. Pozvaný má 5 odpovědí navíc, kdo pozval 10 (a předplatitel 50 % kredit ve Stripu), až má pozvaný 3 odpovědi. Pozvánka platí jen u zkratky, ze které už někdo něco poslal, vymyšlené číslo nestačí. Sleva, kterou Stripe nevezme napoprvé, se zkusí ještě třikrát a pak je v přehledu mezi chybami. Potřebuje nové `supabase/schema.sql`; bez něj web o pozvánkách mlčí.
- **Ukázky** na úvodu: texty scén jsou jen v `public/ukazky.js`.
- **E-maily**: pozná je stejné čtení snímku (`kind: email`). Ukládají se, ale styl se z nich neučí.
- **Nová verze zkratky**: zvedni `VERSION` v `tools/zkratka.py` a `LATEST` v `server.mjs`. Staré zkratky fungují dál a jednou denně připomenou výměnu. `OLDEST` je vypne úplně.
