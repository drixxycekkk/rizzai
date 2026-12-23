# Jak blynkr rozjet a otestovat na iPhonu

Co budeš potřebovat: Mac s tímhle repem, iPhone a účty Railway (už máš), Claude Console, Supabase (projekt už máš) a Stripe.

Jak to funguje:

- **Jen Claude (Haiku 5.5):** odpovědi fungují a všechno je zdarma, jen se stropem proti zneužití. Supabase se zatím nepoužívá.
- **Claude + Supabase + Stripe:** každá zkratka má 5 odpovědí zdarma. Pak ji tlačítko pošle do nastavení na webu, kde jde předplatné koupit i zrušit a vybrat tón odpovědí. Server si navíc ukládá celé chaty i se snímky a učí se z nich, jak člověk píše. Stripe stačí v testovacím režimu, kde se skutečné peníze nestrhávají.

> Klíče patří jen do Railway → Variables. Neposílej je do chatu ani do GitHubu.

## 1. Nasadit novou verzi

Railway nasadí novou verzi sám, jakmile se změny pushnou do GitHubu (repo `rizzai`). Buď mi napiš „pushni to“, nebo to spusť v Terminálu:

```bash
cd ~/Downloads/codepsat/app && git add -A && git commit -m "Nová verze" && git push
```

Proměnné z kroků 2 až 4 jde na Railway přidat před pushem i po něm. Po každé změně proměnných se Railway nasadí znovu.

## 2. Claude API (model Haiku 5.5)

1. Otevři [console.anthropic.com](https://console.anthropic.com) a přihlas se. Je to jiný účet než claude.ai.
2. **Billing**: kup kredit, API se platí předem. Jedna odpověď s Haiku 5.5 stojí i s učením na pozadí odhadem 0,001 až 0,0025 $ (2 až 5 haléřů), takže 10 $ vystačí zhruba na 4 000 až 10 000 odpovědí.
3. **Limits**: nastav měsíční limit útraty. Je to pojistka, kdyby to někdo zneužil.
4. **API Keys → Create Key**: klíč zkopíruj. Ukáže se jen jednou.
5. Railway → projekt → služba **rizzai** → **Variables** a přidej:

| Proměnná | Hodnota |
|---|---|
| `ANTHROPIC_API_KEY` | klíč z bodu 4 |

`TRUST_PROXY` už není potřeba, na Railway se server zařídí sám. Když tam je, nevadí.

## 3. Supabase

1. [supabase.com](https://supabase.com) → tvůj projekt → **SQL Editor** → **New query**.
2. Vlož celý obsah souboru [`supabase/schema.sql`](supabase/schema.sql) a dej **Run**. Má se objevit „Success“. Spustit to znovu nevadí, nic se nesmaže.
   **Spusť ho znovu, i když už proběhl dřív.** Přibyla tabulka na texty chatů a sloupce pro učení. Dokud ho nespustíš, odpovědi fungují dál, ale nic se neukládá a v nastavení učení není vidět.
3. Zkontroluj, že na Railway ve Variables jsou `SUPABASE_URL` a `SUPABASE_SERVICE_ROLE_KEY`. Stará verze je používala, takže tam nejspíš už jsou. Kdyby chyběly:
   - `SUPABASE_URL`: Supabase → **Project Settings → Data API → Project URL** (`https://….supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → **Project Settings → API Keys**, secret key (`sb_secret_…`) nebo `service_role` v záložce Legacy

## 4. Stripe (testovací režim)

1. [dashboard.stripe.com](https://dashboard.stripe.com): vpravo nahoře zapni **Test mode** (nebo Sandbox).
2. **Product catalog → Add product**: název třeba „codepsat“, cena **Recurring**, měsíčně, částka jakákoli (je to jen test). Ulož, otevři cenu a zkopíruj její ID (`price_…`).
3. **Developers → API keys**: zkopíruj **Secret key** (`sk_test_…`).
4. **Developers → Webhooks → Add endpoint** (nebo Add destination):
   - URL: `https://rizzai-production.up.railway.app/api/stripe/webhook`
   - události: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`
   - po uložení u endpointu klikni na **Signing secret → Reveal** (`whsec_…`)
5. **Settings → Billing → Customer portal**: povol zrušení předplatného a změnu platební karty a nastavení **ulož**. Až pak se v nastavení na webu ukáže **Spravovat předplatné** (zrušení, karta, faktury). Bez uložení web zrušení neslibuje.
   Na stejné stránce jde zapnout i **odkaz pro přihlášení e-mailem** (`https://billing.stripe.com/p/login/test_…`). Je nepovinný: web ho ukáže lidem, kteří chtějí předplatné spravovat a nemají po ruce iPhone.
6. Na Macu si vyrob tajný klíč pro odkazy na nastavení:

```bash
openssl rand -hex 32
```

7. Na Railway do **Variables** přidej:

| Proměnná | Hodnota |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` z bodu 3 |
| `STRIPE_PRICE` | `price_…` z bodu 2 |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` z bodu 4 |
| `CODEPSAT_SECRET` | výstup z bodu 6 |
| `STRIPE_PORTAL_URL` | nepovinné: odkaz pro přihlášení e-mailem z bodu 5 |
| `CODEPSAT_FREE` | `2`, jen na zkoušku, ať to nemusíš mačkat pětkrát. Pak ji smaž (výchozí je 5). |

`APP_URL` není potřeba, adresu webu server pozná z Railway. Nastav ji až s vlastní doménou.

Staré proměnné `STRIPE_PRICE_MONTH`, `STRIPE_PRICE_WEEK`, `SUPABASE_ANON_KEY` a `AUTH_PROVIDERS` už nic nedělají, můžeš je smazat.

## 5. Zkontrolovat server

Otevři [rizzai-production.up.railway.app/api/status](https://rizzai-production.up.railway.app/api/status). Má tam být `"ai": true`. Se Stripem navíc `"billing": true` a `"free": 5` (nebo 2). Když je `"ai": false`, v `"reason"` je napsané proč.

Další kontrola: Railway → **Deployments → View logs**. Po startu tam má být:

```
  mozek:     Claude (claude-haiku-5-5, úsilí low)
  placení:   zapnuté, 5 odpovědí zdarma, pak předplatné (Stripe)
  úložiště:  Supabase
  učení:     z přepisů chatů, po 365 dnech se smažou
```

Kdyby tam bylo `úložiště: soubor data/phones.json`, server nevidí Supabase. Zkontroluj krok 3.

## 6. Zkratka do iPhonu

Zkratka blynkr je hotová a podepsaná (`public/blynkr.shortcut`) a míří na `rizzai-production.up.railway.app`. Přidáš ji stejně jako kdokoli jiný:

**Máš už v iPhonu starší zkratku codepsat?** Přidej novou, v bodě 2 ji vyber místo staré a jednou podrž tlačítko. Pak můžeš starou v appce Zkratky smazat. O nic nepřijdeš: nová si číslo přečte ze souboru `codepsat.txt` ve složce Zkratky, ten nech být.

**Máš už blynkr, jen starší?** Přidej novou a na dotaz iPhonu dej **Nahradit**. Pak zkontroluj, že je na tlačítku pořád vybraný blynkr.

1. V iPhonu otevři v **Safari** `https://rizzai-production.up.railway.app` a klepni na **Přidat do iPhonu**. Otevře se průvodce (`/navod`), který tě provede třemi kroky. Na počítači ukáže QR kód, ten stačí naskenovat iPhonem.
   - S odkazem iCloudu (`SHORTCUT_ICLOUD_URL`) se rovnou otevřou Zkratky, tam dej **Přidat zkratku**.
   - Bez něj se stáhne soubor. Klepni na šipku stahování v adresním řádku Safari, otevři `blynkr.shortcut` a dej **Přidat zkratku**.
   - Jde to i přes AirDrop: soubor `public/blynkr.shortcut` pošli do iPhonu a otevři ho v aplikaci **Soubory**.
2. **Nastavení → Akční tlačítko** → přejeď na **Zkratka** → vyber **blynkr**.
   Bez akčního tlačítka (starší než iPhone 15 Pro): **Nastavení → Zpřístupnění → Dotyk → Klepnutí na zadní stranu → Poklepání** → blynkr.
3. V posledním kroku průvodce je zkušební chat. Podrž na něm tlačítko a odpověď vlož do pole. Spotřebuje to jednu odpověď zdarma.

Když zkratku později vyrobíš znovu (`python3 tools/zkratka.py`, uloží ji do `public/`), je potřeba ji pushnout a v iPhonu přidat znovu.

## 7. Co vyzkoušet

1. Otevři chat (WhatsApp, Instagram, Zprávy…) a podrž akční tlačítko.
   - Nejlíp, když je klávesnice schovaná. Na snímek se vejde víc zpráv a iOS 27 pak po klepnutí do pole nabídne Vložit rovnou nad klávesnicí.
   - Napoprvé se iPhone zeptá na povolení: poslat obrázek na `rizzai-production.up.railway.app`, možná i přístup k souboru `blynkr.txt`. Dej pokaždé **Povolit vždy**, jinak se bude ptát při každém podržení.
   - Za pár vteřin telefon zavibruje a ukáže oznámení **„Zkopírováno · zbývají 4 zdarma“** s odpovědí. Klepni do pole pro zprávu a dej **Vložit**.
2. **Nejdůležitější test:** podrž tlačítko znovu. Má se ukázat „zbývají 3“. Když tam je pokaždé „zbývají 4“, iPhone neukládá číslo zkratky. Pošli mi, co se stalo.
   Číslo je v **Soubory → iCloud Drive → Zkratky → blynkr.txt**. Bez Stripu se odpovědi nepočítají, tak zkontroluj aspoň, že ten soubor existuje.
   Při druhém podržení ve stejném chatu má přijít **jiný nápad**, ne ta samá věta.
3. Podrž tlačítko na ploše nebo v jiné appce než chat. Má přijít „Na obrazovce není chat“, odpověď zdarma se neodečte a v Safari se otevře **nastavení**: kolik ti zbývá zdarma, předplatné, tón odpovědí a učení. Takhle si ho otevře každý, heslo ani e-mail nepotřebuje.
4. V nastavení vyber tón, třeba **Víc humoru**. Má se ukázat „Uloženo“. Další odpověď v chatu má být vtipnější, ale pořád tvým stylem.
5. Když odpovědi zdarma dojdou, další podržení ukáže **„Odpovědi zdarma došly“** a v Safari se otevře nastavení.
   - Dej **Předplatit**. Na testovací stránce Stripe použij kartu `4242 4242 4242 4242`, jakékoli budoucí datum a jakékoli CVC.
   - Vrátí tě to do nastavení. Po pár vteřinách tam má být „Hotovo, předplatné máš“ a datum obnovení.
6. Vrať se do chatu a podrž tlačítko. Má přijít **„Zkopírováno, stačí vložit“**, už bez počítání.
7. Učení: po pár odpovědích v různých chatech otevři nastavení. Dole má být počet uložených chatů a po pár chatech i věta, jak píšeš. Zkus učení vypnout: všechno uložené se má smazat.
8. Android a počítač: otevři `https://rizzai-production.up.railway.app/napsat`, nahraj screenshot chatu a odpověď zkopíruj. Má vlastních 5 odpovědí zdarma a vlastní nastavení, protože patří k prohlížeči, ne ke zkratce v iPhonu.
9. Zrušení: v nastavení **Spravovat předplatné** → ve Stripu **Zrušit předplatné**. Nastavení pak ukáže „Předplatné do …“ a že se už neobnoví. Odpovědi jdou do konce zaplaceného období.

Každá odpověď je v logu na Railway, třeba `odpověď ok 2300 ms, 95 kB, tokeny …, zdarma zbývá 3`. Pár vteřin po ní přijde řádek o učení, třeba `učení: uložený přepis (12 zpráv, kdo co napsal sedí)`. Obsah chatů v logu není nikdy.

## 8. Kde najdeš data

Všechno je v Supabase → **Table Editor**:

| Tabulka | Co v ní je |
|---|---|
| `codepsat_phones` | jeden řádek za každou zkratku: `free_used`, `replies`, `tone`, `plus_until` (do kdy platí předplatné), `learn` (jestli je učení zapnuté) a `style` (co se codepsat naučil) |
| `codepsat_chats` | jeden řádek za každé podržení: celý přepis i s tím, s kým a z jakého zařízení (`chat`), co codepsat navrhl (`reply`), co člověk opravdu poslal (`sent`) a jestli návrh použil (`outcome`) |
| `codepsat_prehled` | po týdnech: kolik návrhů lidi poslali, kolik si jich upravili a v kolika procentech sedělo, kdo co napsal. Podle toho poznáš, jestli se to zlepšuje. |

Když přepis v `codepsat_chats` prohodí, kdo co napsal, pošli mi, z jaké appky chat byl (sloupec `app`). Podle toho se upraví zadání pro model.

## Když něco nejde

| Co vidíš | Co s tím |
|---|---|
| „Odpovědi teď nejdou vytvořit“ | chybí `ANTHROPIC_API_KEY` nebo kredit v Console. Důvod je v `/api/status` v `reason`. |
| „Něco se pokazilo“ hned po podržení a v logu `úložiště: Supabase 4…` | neproběhl `schema.sql`, nebo nesedí `SUPABASE_*` |
| po zaplacení pořád „Odpovědi zdarma došly“ | Stripe → Webhooks → tvůj endpoint → doručené události. Chyba 400 znamená, že nesedí `STRIPE_WEBHOOK_SECRET`. |
| nastavení píše „Odkaz vypršel“ | odkaz platí 30 dní. Podrž tlačítko kdekoli mimo chat a otevře se nový. Když se to děje pořád, chybí `CODEPSAT_SECRET`. |
| v nastavení chybí **Spravovat předplatné** | ve Stripu není uložené nastavení Customer portal (krok 4, bod 5) |
| v nastavení „Tón se teď nedá uložit“ nebo chybí celé **Učení** | znovu spusť `supabase/schema.sql` (krok 3) |
| učení je v nastavení vypnuté a chaty nepřibývají | v iPhonu je ještě stará zkratka. Vyměň ji za novou (krok 6), nebo učení v nastavení zapni ručně. |
| v logu `učení chyba: …` | odpověď to neovlivní, jen se tenhle chat neuložil. Když se to opakuje, pošli mi ten řádek. |
| zkratka spadne s chybou u „Načíst hodnotu ze slovníku“ | server vrátil webovou stránku místo odpovědi, nejspíš se zrovna nasazuje nebo spadl. Mrkni do logu na Railway. |
| oznámení nepřijde vůbec | Nastavení → Oznámení → Zkratky → povolit. Odpověď už bývá ve schránce, stačí dát Vložit. |
| v přehledu na `/admin` je „někdo platí dvě předplatná“ | ve Stripu jedno zruš a peníze za něj vrať, které to jsou, je v logu |

## Než to pustíte lidem

- Stripe naostro: živé klíče, skutečná cena, nový webhook a odkaz na portál bez `test_`. Proměnnou `CODEPSAT_FREE` smaž.
- Vlastní doména: až na ní web poběží, nastav na Railway `CODEPSAT_SERVER_URL=https://tvoje-domena`. Zkratka blynkr na ni přejde sama, iPhone se jen jednou zeptá na povolení. Nové lidi ať doménu vidí od začátku: vyrob zkratku znovu s ní (`python3 tools/zkratka.py --url https://tvoje-domena`).
- Odkaz pro ostatní: Zkratky → blynkr → **Sdílet → Kopírovat odkaz iCloudu** a vlož ho na Railway do `SHORTCUT_ICLOUD_URL`. Tlačítko na webu pak místo stažení souboru otevře rovnou Zkratky, je to pro lidi o pár kroků kratší.
- Odkaz do storky: adresa webu (`https://rizzai-production.up.railway.app`, později vlastní doména). Instagram ho otevře ve svém prohlížeči, odkud zkratka přidat nejde. Web to pozná, zkusí otevřít Safari sám, a když to nevyjde, ukáže jak na to.
- Obchodní podmínky a zásady ochrany osobních údajů: prodáváte předplatné, snímky cizích chatů jdou do Claude API a jejich text se ukládá.
