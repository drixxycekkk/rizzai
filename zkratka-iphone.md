# Zkratka „codepsat“ (akční tlačítko)

Zkratku vyrábí skript, ne ruční klikání. Na Macu (podepisuje ji příkaz `shortcuts`):

```bash
python3 tools/zkratka.py
```

Uloží `public/codepsat.shortcut` s adresou serveru naostro. Web ho nabízí ke stažení, dokud není odkaz iCloudu. Pro jinou adresu (třeba vlastní doménu) přidej `--url https://tvoje-adresa`.

Vzhled: bílá bublina chatu na světle modré (ikona `CHATBUBBLE`, barva `LIGHT_BLUE`, nejblíž barvě webu). Texty oznámení posílá server, takže jdou měnit bez nové zkratky.

## Co zkratka dělá

1. **Komentář** nahoře: co zkratka dělá a že server snímek neukládá
2. **Načíst soubor** `codepsat.txt` ze složky Zkratky (číslo zkratky; napoprvé neexistuje, chyba se nehlásí) a **vzít z něj text**
3. **Pořídit snímek obrazovky**, **převést** na JPEG (kvalita 0,8), **změnit velikost** na šířku 800
4. **Načíst obsah URL**: POST na `…/api/reply`, hlavička `X-Codepsat-Id` = číslo zkratky, tělo **Soubor** = obrázek
5. Hodnoty `reply` a `title` ze slovníku
6. **Když** `reply` má hodnotu: **zkopírovat do schránky**, **zavibrovat** a **oznámení** s nadpisem `title` a odpovědí
7. **Jinak**: oznámení s `title` a `message` (když chybí i `message`, tak „Server teď neodpovídá“). Když přišlo `url` (došly odpovědi zdarma, nebo na snímku není chat a je zapnuté placení), **otevřít** ho. Je to odkaz na účet.
8. Když server poslal `id` (první použití), **uložit soubor** `codepsat.txt` do složky Zkratky (přepsat, bez ptaní). Je to až na konci, ať to nezdrží odpověď.

## Dostat ji do iPhonu

Postup je v [NAVOD.md](NAVOD.md#6-zkratka-do-iphonu): web v Safari → Přidat zkratku do iPhonu → Přidat zkratku → Nastavení → Akční tlačítko → Zkratka → codepsat.

## Odkaz pro ostatní

1. V aplikaci Zkratky podrž **codepsat** → **Sdílet** → **Kopírovat odkaz iCloudu**.
2. Vlož ho na Railway do `SHORTCUT_ICLOUD_URL`. Tlačítko „Přidat zkratku do iPhonu“ na webu pak místo stažení souboru otevře rovnou Zkratky.

**Pozor na adresu:** adresa serveru je ve zkratce natvrdo. Když se později změní, musí si každý zkratku přidat znovu. Jestli plánujete vlastní doménu, vyrobte zkratku s ní ještě před sdílením odkazu.

## Vyzkoušet bez iPhonu

```bash
curl -X POST https://rizzai-production.up.railway.app/api/reply -H "X-Codepsat-Id: zkouska-z-pocitace-0001" --data-binary @screenshot.png
```

Vrátí `{"title": "…", "reply": "…"}`, nebo `{"title": "…", "message": "…", "error": "…"}`. Kódy chyb jsou v [README](README.md#api).

## Co ještě není ověřené

Názvy akcí a jejich parametrů jsou zkontrolované proti tomu, co zná macOS, a zkratka jde podepsat. V iPhonu ji ale ještě nikdo nespustil. Hlavně se neví:

- jestli se iPhone u souboru `codepsat.txt` na něco ptá a jestli si číslo opravdu pamatuje. Pozná se to tak, že počet „zbývá … zdarma“ při dalším podržení klesá.
- jestli prázdný soubor při prvním spuštění nevadí akci „Načíst soubor“
