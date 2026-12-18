# Jak codepsat rozjet a otestovat na iPhonu

Co budeš potřebovat: Mac s tímhle repem, iPhone a účty Railway (už máš), Claude Console, Supabase (projekt už máš) a Stripe.

Jak to funguje:

- **Jen Claude (Opus 5.5):** odpovědi fungují a všechno je zdarma, jen se stropem proti zneužití. Supabase se zatím nepoužívá.
- **Claude + Supabase + Stripe:** každá zkratka má 5 odpovědí zdarma. Pak ji tlačítko pošle na předplatné. Stripe stačí v testovacím režimu, kde se skutečné peníze nestrhávají.

> Klíče patří jen do Railway → Variables. Neposílej je do chatu ani do GitHubu.

## 1. Nasadit novou verzi

Na `https://rizzai-production.up.railway.app` zatím běží stará appka. Railway nasadí novou sám, jakmile se změny pushnou do GitHubu (repo `rizzai`). Buď mi napiš „pushni to“, nebo to spusť v Terminálu:

```bash
cd ~/Downloads/codepsat/app && git add -A && git commit -m "Verze 1: zkratka, 5 odpovědí zdarma, předplatné" && git push
```

Proměnné z kroků 2 až 4 jde na Railway přidat před pushem i po něm. Po každé změně proměnných se Railway nasadí znovu.

## 2. Claude API (model Opus 5.5)

1. Otevři [console.anthropic.com](https://console.anthropic.com) a přihlas se. Je to jiný účet než claude.ai.
2. **Billing**: kup kredit, API se platí předem. Jedna odpověď s Opus 5.5 stojí odhadem 0,01 až 0,02 $, takže 10 $ vystačí zhruba na 500 až 1000 odpovědí.
3. **Limits**: nastav měsíční limit útraty. Je to pojistka, kdyby to někdo zneužil.
4. **API Keys → Create Key**: klíč zkopíruj. Ukáže se jen jednou.
5. Railway → projekt → služba **rizzai** → **Variables** a přidej:

| Proměnná | Hodnota |
|---|---|
| `ANTHROPIC_API_KEY` | klíč z bodu 4 |
| `TRUST_PROXY` | `1` |

## 3. Supabase

1. [supabase.com](https://supabase.com) → tvůj projekt → **SQL Editor** → **New query**.
2. Vlož celý obsah souboru [`supabase/schema.sql`](supabase/schema.sql) a dej **Run**. Má se objevit „Success“. Spustit to znovu nevadí, nic se nesmaže.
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
5. **Settings → Billing → Customer portal**: zapni odkaz pro zákazníky a zkopíruj ho (`https://billing.stripe.com/p/login/test_…`). Přes něj si lidi předplatné zruší. Bez něj web neslibuje „Zrušit jde kdykoli“.
6. Na Macu si vyrob tajný klíč pro odkazy na předplatné:

```bash
openssl rand -hex 32
```

7. Na Railway do **Variables** přidej:

| Proměnná | Hodnota |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` z bodu 3 |
| `STRIPE_PRICE` | `price_…` z bodu 2 |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` z bodu 4 |
| `STRIPE_PORTAL_URL` | odkaz z bodu 5 |
| `CODEPSAT_SECRET` | výstup z bodu 6 |
| `APP_URL` | `https://rizzai-production.up.railway.app` |
| `CODEPSAT_FREE` | `2`, jen na zkoušku, ať to nemusíš mačkat pětkrát. Pak ji smaž (výchozí je 5). |

Staré proměnné `STRIPE_PRICE_MONTH`, `STRIPE_PRICE_WEEK`, `SUPABASE_ANON_KEY` a `AUTH_PROVIDERS` už nic nedělají, můžeš je smazat.

## 5. Zkontrolovat server

Otevři [rizzai-production.up.railway.app/api/status](https://rizzai-production.up.railway.app/api/status). Má tam být `"ai": true`. Se Stripem navíc `"billing": true` a `"free": 5` (nebo 2). Když je `"ai": false`, v `"reason"` je napsané proč.

Další kontrola: Railway → **Deployments → View logs**. Po startu tam má být:

```
  mozek:     Claude (claude-opus-5-5, úsilí low)
  placení:   zapnuté, 5 odpovědí zdarma, pak předplatné (Stripe)
  úložiště:  Supabase
```

Kdyby tam bylo `úložiště: soubor data/phones.json`, server nevidí Supabase. Zkontroluj krok 3.

## 6. Zkratka do iPhonu

Zkratka je hotová a podepsaná. Je to soubor `codepsat.shortcut` ve složce `codepsat` (o úroveň výš než tohle repo) a míří na `rizzai-production.up.railway.app`.

1. Ve Finderu na soubor klikni pravým → **Sdílet → AirDrop** → tvůj iPhone.
2. V iPhonu otevři aplikaci **Soubory** → **Stažené** (nebo vyhledej „codepsat“) a klepni na soubor. Otevřou se Zkratky, tam dej **Přidat zkratku**.
3. **Nastavení → Akční tlačítko** → přejeď na **Zkratka** → vyber **codepsat**.
   Bez akčního tlačítka (starší než iPhone 15 Pro): **Nastavení → Zpřístupnění → Dotyk → Klepnutí na zadní stranu → Poklepání** → codepsat.

Když zkratku později vyrobíš znovu (`python3 tools/zkratka.py --out ../codepsat.shortcut`), je potřeba ji v iPhonu přidat znovu.

## 7. Co vyzkoušet

1. Otevři chat (WhatsApp, Instagram, Zprávy…) a podrž akční tlačítko.
   - Napoprvé se iPhone zeptá na povolení: poslat obrázek na `rizzai-production.up.railway.app`, možná i přístup k souboru `codepsat.txt`. Dej vždycky **Vždy povolit** nebo **Povolit**.
   - Za pár vteřin telefon zavibruje a ukáže oznámení **„Zkopírováno · zbývají 4 zdarma“** s odpovědí. Podrž prst v poli pro zprávu a dej **Vložit**.
2. **Nejdůležitější test:** podrž tlačítko znovu. Má se ukázat „zbývají 3“. Když tam je pokaždé „zbývají 4“, iPhone neukládá číslo zkratky. Pošli mi, co se stalo.
   Číslo je v **Soubory → iCloud Drive → Zkratky → codepsat.txt**. Bez Stripu se odpovědi nepočítají, tak zkontroluj aspoň, že ten soubor existuje.
3. Podrž tlačítko na ploše nebo v jiné appce než chat. Má přijít „Na obrazovce není chat“ a odpověď zdarma se neodečte.
4. Když odpovědi zdarma dojdou, další podržení ukáže **„Odpovědi zdarma došly“** a v Safari se otevře stránka předplatného.
   - Dej **Pokračovat k platbě**. Na testovací stránce Stripe použij kartu `4242 4242 4242 4242`, jakékoli budoucí datum a jakékoli CVC.
   - Vrátí tě to na „Hotovo, předplatné máš“.
5. Vrať se do chatu a podrž tlačítko. Má přijít **„Zkopírováno, stačí vložit“**, už bez počítání.
6. V Supabase → **Table Editor → codepsat_phones** uvidíš svůj řádek: `free_used`, `replies` a `plus_until` (do kdy platí předplatné).
7. Zrušení: Stripe → **Subscriptions** → tvoje předplatné → **Cancel** → **Immediately**. Další podržení zase ukáže „Odpovědi zdarma došly“.

Každá odpověď je v logu na Railway, třeba `odpověď ok 2300 ms, 95 kB, tokeny …, zdarma zbývá 3`.

## Když něco nejde

| Co vidíš | Co s tím |
|---|---|
| „Odpovědi teď nejdou vytvořit“ | chybí `ANTHROPIC_API_KEY` nebo kredit v Console. Důvod je v `/api/status` v `reason`. |
| „Něco se pokazilo“ hned po podržení a v logu `úložiště: Supabase 4…` | neproběhl `schema.sql`, nebo nesedí `SUPABASE_*` |
| po zaplacení pořád „Odpovědi zdarma došly“ | Stripe → Webhooks → tvůj endpoint → doručené události. Chyba 400 znamená, že nesedí `STRIPE_WEBHOOK_SECRET`. |
| stránka předplatného píše „Odkaz už neplatí“ | odkaz platí 7 dní. Podrž tlačítko v chatu znovu. Když se to děje pořád, chybí `CODEPSAT_SECRET`. |
| zkratka spadne s chybou u „Načíst hodnotu ze slovníku“ | server vrátil webovou stránku místo odpovědi, nejspíš se zrovna nasazuje nebo spadl. Mrkni do logu na Railway. |
| oznámení nepřijde vůbec | Nastavení → Oznámení → Zkratky → povolit |

## Než to pustíte lidem

- Stripe naostro: živé klíče, skutečná cena, nový webhook a odkaz na portál bez `test_`. Proměnnou `CODEPSAT_FREE` smaž.
- Vlastní doména: adresa je ve zkratce natvrdo, takže zkratku vyrob s doménou dřív, než ji sdílíš (`python3 tools/zkratka.py --url https://tvoje-domena`). Doménu pak uvidí i lidi v dotazu na povolení.
- Odkaz pro ostatní: Zkratky → codepsat → **Sdílet → Kopírovat odkaz iCloudu** a vlož ho na Railway do `SHORTCUT_ICLOUD_URL`. Tlačítko na webu se samo zapne.
- Obchodní podmínky a zásady ochrany osobních údajů: prodáváte předplatné a snímky cizích chatů jdou do Claude API.
