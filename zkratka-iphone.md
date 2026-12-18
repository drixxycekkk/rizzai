# Zkratka „codepsat“ (akční tlačítko)

Podržíš tlačítko, přijde jedna hotová odpověď a vložíš ji. Zkratka se na nic neptá a nic se v ní nevybírá. Tón odpovědí a učení jsou jen v nastavení na webu.

Zkratku vyrábí skript, ne ruční klikání. Na Macu (podepisuje ji příkaz `shortcuts`):

```bash
python3 tools/zkratka.py
```

Uloží `public/codepsat.shortcut` s adresou serveru naostro. Web ho nabízí ke stažení, dokud není odkaz iCloudu. Pro jinou adresu (třeba vlastní doménu) přidej `--url https://tvoje-adresa`.

Vzhled: bílá bublina chatu na světle modré (ikona `CHATBUBBLE`, barva `LIGHT_BLUE`, nejblíž barvě webu). V oznámení je malý Chromík, obrázek je přímo ve zkratce (`tools/logo-oznameni.png`). Texty oznámení posílá server, takže jdou měnit bez nové zkratky.

## Co zkratka dělá

1. **Komentář** nahoře: co zkratka dělá, co se ukládá a jak to vypnout
2. **Pořídit snímek obrazovky** hned po podržení, **Změnit velikost obrázku** na šířku 800 a **Převést obrázek** na JPEG (kvalita 0,8)
3. **Žádná akce** (zahodí výstup předchozího kroku, ať se obrázek nepředá čtení souboru), pak **Načíst soubor ze složky** Zkratky, `codepsat.txt` (číslo zkratky; napoprvé neexistuje, chyba se nehlásí), a **Načíst text ze vstupu**
4. **Načíst obsah URL**: POST na `…/api/reply`, hlavičky `X-Codepsat-Id` = číslo zkratky a `X-Codepsat-Verze` = verze zkratky, tělo **Soubor** = obrázek
5. Obrázek do oznámení (**Zpracovat kód Base64**, je přímo ve zkratce) a **Načíst hodnotu ze slovníku** `reply` a `title`
6. **Když** `reply` má hodnotu: **Zkopírovat do schránky**, **Zavibrovat zařízením** a **Zobrazit oznámení** s nadpisem `title` a odpovědí
7. **Jinak**: oznámení s `title` a `message` (když chybí i `message`, tak „Server teď neodpovídá“). Když přišlo `url` (došly odpovědi zdarma, nebo na snímku není chat a je zapnuté placení), **Otevřít URL**. Je to odkaz na nastavení.
8. Když server poslal `id` (první použití), **Uložit soubor** `codepsat.txt` do složky Zkratky (přepsat, bez ptaní). Je to až na konci, ať to nezdrží odpověď.

## Verze zkratky

Číslo je v `tools/zkratka.py` (`VERSION`) a server ho dostane v hlavičce `X-Codepsat-Verze`.

| Verze | Co je jinak |
|---|---|
| bez hlavičky | první zkratky. Odpovídají dál, ale nic z chatů se neukládá. |
| 3 | zapne učení: server ukládá text chatů bez jmen. Stojí to u tlačítka na webu i v komentáři zkratky, tak to tam nech. |

Nová verze se do iPhonu sama nedostane. Kdo má starou, musí ji smazat a přidat novou. Soubor `codepsat.txt` zůstane, takže i předplatné a počty odpovědí.

## Dostat ji do iPhonu

Postup je v [NAVOD.md](NAVOD.md#6-zkratka-do-iphonu): web v Safari → Přidat zkratku do iPhonu → Přidat zkratku → Nastavení → Akční tlačítko → Zkratka → codepsat.

## Odkaz pro ostatní

1. V aplikaci Zkratky podrž **codepsat** → **Sdílet** → **Kopírovat odkaz iCloudu**.
2. Vlož ho na Railway do `SHORTCUT_ICLOUD_URL`. Tlačítko „Přidat zkratku do iPhonu“ na webu pak místo stažení souboru otevře rovnou Zkratky.

Odkaz je na tu verzi, kterou sdílíš. Po každé nové verzi zkratky ho vyrob znovu a na Railway vyměň.

**Pozor na adresu:** adresa serveru je ve zkratce natvrdo. Když se později změní, musí si každý zkratku přidat znovu. Jestli plánujete vlastní doménu, vyrobte zkratku s ní ještě před sdílením odkazu.

## Vložit v klávesnici

Zkratka umí odpověď zkopírovat, ale do pole v jiné appce ji sama nevloží. iOS 27 ukáže nad klávesnicí návrh Vložit, jen když se pole otevře až po zkopírování. Proto je nejlepší podržet tlačítko se schovanou klávesnicí a do pole klepnout potom. Když je klávesnice otevřená už předtím, podrž prst v poli a dej Vložit. Vynutit ten návrh ze zkratky nejde, vkládat rovnou by uměla jen vlastní klávesnice, a ta potřebuje appku z App Storu.

## Vyzkoušet bez iPhonu

```bash
curl -X POST https://rizzai-production.up.railway.app/api/reply -H "X-Codepsat-Id: zkouska-z-pocitace-0001" --data-binary @screenshot.png
```

Vrátí `{"title": "…", "reply": "…"}`, nebo `{"title": "…", "message": "…", "error": "…"}`. Kódy chyb jsou v [README](README.md#api). Bez hlavičky `X-Codepsat-Verze` se z takové zkoušky nic neuloží.
