#!/usr/bin/env python3
"""Vyrobí zkratku „blynkr“ pro iPhone (akční tlačítko).

Zkratka vyfotí obrazovku, pošle snímek na server a odpověď zkopíruje do schránky. Všechno ostatní řídí server:
texty oznámení, co se zkopíruje, jestli se otevře odkaz, číslo zkratky i adresa serveru. Nová verze je proto potřeba
jen výjimečně.

Každý krok tu stojí čas, na který člověk čeká. Při úpravách platí:
  - Snímek co nejdřív po podržení. Před ním je jen zapsání času a čtení malého souboru, podle kterého se pozná, že snímek
    vůbec není potřeba: iOS 27 na druhý snímek krátce po prvním čeká tři sekundy (první trvá 0,03 s). Kdo tlačítko podrží
    hned po odpovědi, chce na tentýž chat jinou, tak se místo snímku pošle jen „znovu“ a server vezme ten minulý.
  - Snímek se jen uloží jako JPEG v nižší kvalitě, nezmenšuje se. Je to jeden krok místo dvou: na iPhonu 16 Pro 40 ms místo 100
    a soubor je o pětinu menší. Zmenší ho až server, písmo pak AI přečte stejně dobře a přepis na učení líp.
  - Před odesláním se čte jediný soubor. Čtení z iCloud Drivu je z drobných kroků nejpomalejší.
  - Vibrace až po oznámení. Zkratky čekají, až telefon dovibruje, a do té doby by oznámení nepřišlo.
  - Oznámení až po schránce, vizitce a odkazu. Kdo má oznámení pro Zkratky vypnutá, tomu se zkratka na tomhle kroku zastaví.
    Bez uložené vizitky by byl při každém podržení nový člověk a stránka s předplatným by se mu nikdy neotevřela.

Spouští se na Macu (podepisuje ji příkaz `shortcuts`, který je jen v macOS):

    python3 tools/zkratka.py                                  # výchozí adresa serveru
    python3 tools/zkratka.py --url https://blynkr.app         # jiná výchozí adresa

Hotová zkratka se uloží do public/blynkr.shortcut, odkud si ji jde stáhnout v Safari na iPhonu.
Pak ve Zkratkách Sdílet → Kopírovat odkaz iCloudu a odkaz dej do SHORTCUT_ICLOUD_URL na Railway.

Jedna zkratka pro všechny iPhony: používá jen akce, které má už iOS 14.5, žádné novinky z iOS 26 ani 27.

Co server může poslat (JSON, všechno nepovinné; co neposílá, musí vynechat, prázdný text by se bral jako hodnota):
    reply   text do schránky a do oznámení (a krátké zavibrování)
    title   nadpis oznámení; když přišlo reply bez něj, zkopíruje se potichu
    message text oznámení, když reply nepřišlo
    url     odkaz, který se otevře (i po úspěšné odpovědi)
    again   kdy smí další podržení přijít bez snímku: časy „<ddHHmmss>“ podle hodin telefonu, jeden za každou sekundu. Uloží se
            do blynkr-znovu.txt. Jak dlouho to platí a jestli vůbec, řídí server, bez tohohle pole se fotí pokaždé.
    id      vizitka do blynkr.txt: „https://adresa-serveru/api/reply#číslo“. Příště zkratka volá tuhle adresu a celou vizitku
            pošle v hlavičce X-Codepsat-Id. Server tak jedním textem řídí číslo zkratky i to, kam se posílá (stěhování na
            vlastní doménu). Co je za #, se v adrese po síti neposílá. V souboru může být i samotné číslo z verze 4.
Když nepřijde nic (server neběží), ukáže se oznámení, že se odpověď nepovedla.
"""
import argparse
import base64
import os
import plistlib
import subprocess
import sys
import tempfile
import uuid

DEFAULT_URL = 'https://rizzai-production.up.railway.app'  # stejná je v server.mjs (SHORTCUT_HOME)
# Verze zkratky, posílá se serveru v hlavičce X-Codepsat-Verze. 3 = učení z chatů, 4 = všechno řídí server, 5 = rychlejší.
VERSION = '5'
QUALITY = 0.3  # kvalita JPEG celého snímku: chat má kolem 130 kB
ID_FILE = 'blynkr.txt'        # vizitka od serveru (adresa a číslo zkratky), ve složce Zkratky (iCloud Drive)
OLD_ID_FILE = 'codepsat.txt'  # číslo ze starší zkratky codepsat: čte se jen napoprvé, ať zůstane předplatné i nastavení
AGAIN_FILE = 'blynkr-znovu.txt'  # do kdy smí další podržení přijít bez snímku (posílá server)
NAME = 'blynkr'
# logo do oznámení (malý náhled vpravo), je přímo ve zkratce, takže se nic nestahuje
LOGO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'logo-oznameni.png')

# vzhled: bublina chatu na světle modré (z barev Zkratek nejblíž Blink Blue #00C2F5)
ICON_GLYPH = 0xE816   # CHATBUBBLE
ICON_COLOR = 0x55DAE1FF  # LIGHT_BLUE

NOTE = (f'{NAME} · Vyfotí obrazovku, pošle ji na server {NAME} a hotovou odpověď ti zkopíruje do schránky. '
        'Aby blynkr psal přesně jako ty, ukládá se celý chat i se jmény a snímkem. Vypneš to v nastavení: '
        'podrž tlačítko kdekoli mimo chat. Ve složce Zkratky je soubor blynkr.txt: adresa serveru a číslo téhle zkratky, '
        'podle kterého se počítají odpovědi a předplatné. Nikomu ho neposílej.')


def uid():
    return str(uuid.uuid4()).upper()


def var(action_uuid, name):
    """Výstup jiné akce jako vstup (proměnná)."""
    return {'Value': {'OutputName': name, 'OutputUUID': action_uuid, 'Type': 'ActionOutput'},
            'WFSerializationType': 'WFTextTokenAttachment'}


def text(value='', *outputs):
    """Text: pevný, nebo složený z výstupů jiných akcí za sebou (dvojice číslo akce a název výstupu)."""
    spots = {f'{{{i}, 1}}': {'OutputName': name, 'OutputUUID': action_uuid, 'Type': 'ActionOutput'} for i, (action_uuid, name) in enumerate(outputs)}
    return {'Value': {'string': '\ufffc' * len(outputs) + value, 'attachmentsByRange': spots}, 'WFSerializationType': 'WFTextTokenString'}


def headers(pairs):
    items = [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v} for k, v in pairs]
    return {'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'}


def action(identifier, **params):
    return {'WFWorkflowActionIdentifier': identifier, 'WFWorkflowActionParameters': params}


def now(form='A'):
    """Čas v telefonu. Výchozí A = kolik milisekund uběhlo od půlnoci, podle toho server pozná, co v telefonu zdržuje."""
    return {'Value': {'string': '\ufffc', 'attachmentsByRange': {'{0, 1}': {'Type': 'CurrentDate', 'Aggrandizements': [
        {'Type': 'WFDateFormatVariableAggrandizement', 'WFDateFormatStyle': 'Custom', 'WFDateFormat': form, 'WFISO8601IncludeTime': False}]}}},
        'WFSerializationType': 'WFTextTokenString'}


def zone():
    """Časové pásmo telefonu, třeba +01:00."""
    return now('xxx')


def joined(*parts):
    """Text složený z pevných kousků (str), výstupů akcí (dvojice číslo akce a název) a hotových textů, třeba now()."""
    string, spots = '', {}
    for part in parts:
        if isinstance(part, str):
            string += part
            continue
        value = part['Value'] if isinstance(part, dict) else text('', part)['Value']
        for at, spot in value['attachmentsByRange'].items():
            spots[f"{{{len(string) + int(at[1:].split(',')[0])}, 1}}"] = spot
        string += value['string']
    return {'Value': {'string': string, 'attachmentsByRange': spots}, 'WFSerializationType': 'WFTextTokenString'}


def nothing():
    """Žádná akce: zahodí výstup předchozího kroku, ať se nepředá dál (třeba čtení souboru jako složka, ve které hledat)."""
    return action('is.workflow.actions.nothing', UUID=uid())


def value_of(action_uuid, source, key):
    return action('is.workflow.actions.getvalueforkey', UUID=action_uuid, WFGetDictionaryValueType='Value',
                  WFDictionaryKey=key, WFInput=var(source, 'Contents of URL'))


def read_file(file_uuid, text_uuid, name):
    """Text souboru ze složky Zkratky. Když soubor není, je prázdný a chyba se nehlásí."""
    return [action('is.workflow.actions.documentpicker.open', UUID=file_uuid, WFGetFilePath=name,
                   WFFileErrorIfNotFound=False, WFShowFilePicker=False),
            action('is.workflow.actions.detect.text', UUID=text_uuid, WFInput=var(file_uuid, 'File'))]


def save_file(source, name, output='Text'):
    return action('is.workflow.actions.documentpicker.save', UUID=uid(), WFInput=var(source, output), WFAskWhereToSave=False,
                  WFFileDestinationPath=name, WFSaveFileOverwrite=True)


def when_has_value(group, action_uuid, name):
    """Když přišla hodnota ze serveru. Jen na ni: Zkratky berou i prázdný text jako hodnotu (ověřeno na jejich jádru
    v macOS 26), takže na soubor, který možná není, se tahle podmínka nehodí."""
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=0,
                  WFCondition=100, WFInput={'Type': 'Variable', 'Variable': var(action_uuid, name)})


def when_lacks(group, action_uuid, name, what):
    """Když text neobsahuje what. Platí i pro nic a prázdný text (ověřeno na jádru Zkratek v macOS 26)."""
    source = var(action_uuid, name)
    source['Value']['Aggrandizements'] = [{'Type': 'WFCoercionVariableAggrandizement', 'CoercionItemClass': 'WFStringContentItem'}]
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=0,
                  WFCondition=999, WFConditionalActionString=what, WFInput={'Type': 'Variable', 'Variable': source})


def otherwise(group):
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=1)


def end_if(group, result=None):
    """Konec podmínky. result = číslo pro výstup „If Result“, tedy to, co vrátil poslední krok větve, která proběhla."""
    return action('is.workflow.actions.conditional', UUID=result or uid(), GroupingIdentifier=group, WFControlFlowMode=2)


def logo():
    """Logo do oznámení: text v base64 → obrázek blynkr.png. Vrátí kroky a číslo hotového obrázku."""
    with open(LOGO, 'rb') as fh:
        data = base64.b64encode(fh.read()).decode()
    raw, decoded, named = (uid() for _ in range(3))
    return [action('is.workflow.actions.gettext', UUID=raw, WFTextActionText=text(data)),
            action('is.workflow.actions.base64encode', UUID=decoded, WFEncodeMode='Decode', WFInput=var(raw, 'Text')),
            action('is.workflow.actions.setitemname', UUID=named, WFName=f'{NAME}.png', WFInput=var(decoded, 'Base64 Encoded'))], named


def notify(title, body, picture):
    return action('is.workflow.actions.notification', UUID=uid(), WFNotificationActionTitle=title,
                  WFNotificationActionBody=body, WFNotificationActionSound=False, WFInput=var(picture, 'Renamed Item'))


def build(url):
    pressed, clock, f_again, t_again, window, shot, shown, body, http, again = (uid() for _ in range(10))
    f_card, t_card, card, f_old, t_old, first = (uid() for _ in range(6))
    reply, title, message, link, new_card = (uid() for _ in range(5))
    g = {k: uid() for k in ('shot', 'first', 'reply', 'card', 'link', 'say', 'title', 'bad', 'again')}
    logo_steps, picture = logo()
    dv = 'Dictionary Value'
    return {
        'WFWorkflowActions': [
            # Hned po odpovědi nový snímek není potřeba (proč, je nahoře): server minule poslal, do kdy to platí. Čas je v závorkách
            # „<…>“, aby prázdný text nikdy neseděl. Časy pressed a shown ukážou, jestli iOS na snímek nečekal.
            action('is.workflow.actions.gettext', UUID=pressed, WFTextActionText=now()),
            action('is.workflow.actions.gettext', UUID=clock, WFTextActionText=joined('<', now('ddHHmmss'), '>')),
            nothing(),
            *read_file(f_again, t_again, AGAIN_FILE),
            action('is.workflow.actions.gettext', UUID=window, WFTextActionText=text('', (t_again, 'Text'))),
            when_lacks(g['shot'], window, 'Text', text('', (clock, 'Text'))),
            action('is.workflow.actions.takescreenshot', UUID=shot),
            action('is.workflow.actions.gettext', UUID=shown, WFTextActionText=now()),
            # celý snímek jako JPEG v nižší kvalitě, zmenší si ho až server (proč, je nahoře)
            action('is.workflow.actions.image.convert', UUID=uid(), WFImageFormat='JPEG', WFImageCompressionQuality=QUALITY,
                   WFImagePreserveMetadata=False, WFInput=var(shot, 'Screenshot')),
            otherwise(g['shot']),
            action('is.workflow.actions.gettext', UUID=uid(), WFTextActionText=text('znovu')),
            end_if(g['shot'], body),

            # vizitka od serveru. Akce Text z chybějícího souboru udělá prázdný text, takže se dál vždycky pracuje s textem.
            nothing(),
            *read_file(f_card, t_card, ID_FILE),
            action('is.workflow.actions.gettext', UUID=card, WFTextActionText=text('', (t_card, 'Text'))),

            # jen napoprvé, než server vizitku pošle: výchozí adresa a číslo ze starší zkratky codepsat (server vezme vlastní číslo,
            # a když ještě není, to starší). Příště se tenhle blok přeskočí.
            when_lacks(g['first'], card, 'Text', 'https://'),
            nothing(),
            *read_file(f_old, t_old, OLD_ID_FILE),
            action('is.workflow.actions.gettext', UUID=first, WFTextActionText=text(f"{url.rstrip('/')}/api/reply#")),
            end_if(g['first']),

            # adresa = vizitka; napoprvé výchozí adresa a za # to, co v souboru je (nic, nebo číslo z verze 4)
            action('is.workflow.actions.downloadurl', UUID=http, WFURL=text('', (first, 'Text'), (card, 'Text')),
                   WFHTTPMethod='POST', ShowHeaders=True,
                   WFHTTPHeaders=headers([('X-Codepsat-Id', text('', (card, 'Text'))),
                                          ('X-Codepsat-Stare-Id', text('', (t_old, 'Text'))),
                                          ('X-Codepsat-Verze', text(VERSION)),
                                          ('X-Codepsat-Cas', joined((pressed, 'Text'), ' ', (shown, 'Text'), ' ', now(), ' ', zone()))]),
                   WFHTTPBodyType='File', WFRequestVariable=var(body, 'If Result')),

            # Nejdřív to hlavní, odpověď do schránky. Kdyby se cokoli dalšího nepovedlo, už tam je.
            value_of(reply, http, 'reply'),
            when_has_value(g['reply'], reply, dv),
            action('is.workflow.actions.setclipboard', UUID=uid(), WFInput=var(reply, dv)),
            end_if(g['reply']),

            # Nová vizitka (server ji posílá jen napoprvé a při stěhování) a odkaz (předplatné, nastavení, novinka).
            # Obojí před oznámením: s vypnutými oznámeními by na ně už nedošlo.
            value_of(new_card, http, 'id'),
            when_has_value(g['card'], new_card, dv),
            save_file(new_card, ID_FILE, dv),
            end_if(g['card']),
            value_of(link, http, 'url'),
            when_has_value(g['link'], link, dv),
            action('is.workflow.actions.openurl', UUID=uid(), WFInput=var(link, dv)),
            end_if(g['link']),

            # oznámení a úplně nakonec vibrace
            *logo_steps,
            value_of(title, http, 'title'),
            when_has_value(g['say'], reply, dv),
            when_has_value(g['title'], title, dv),
            notify(text('', (title, dv)), text('', (reply, dv)), picture),
            end_if(g['title']),
            action('is.workflow.actions.vibrate', UUID=uid()),

            # bez odpovědi: proč to nešlo, nebo „nepovedlo se“, když nepřišlo vůbec nic
            otherwise(g['say']),
            value_of(message, http, 'message'),
            when_has_value(g['bad'], title, dv),
            notify(text('', (title, dv)), text('', (message, dv)), picture),
            otherwise(g['bad']),
            notify(text('Odpověď se nepovedla'), text('Server teď neodpovídá. Zkus to za chvíli.'), picture),
            end_if(g['bad']),
            end_if(g['say']),

            # do kdy smí další podržení přijít bez snímku. Až úplně nakonec, na uložení nikdo nečeká.
            value_of(again, http, 'again'),
            when_has_value(g['again'], again, dv),
            save_file(again, AGAIN_FILE, dv),
            end_if(g['again']),
            action('is.workflow.actions.comment', UUID=uid(), WFCommentActionText=NOTE),
        ],
        'WFWorkflowClientVersion': '2607.0.2',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': ICON_COLOR, 'WFWorkflowIconGlyphNumber': ICON_GLYPH},
        'WFWorkflowImportQuestions': [],
        'WFWorkflowInputContentItemClasses': [],
        'WFWorkflowTypes': [],
        'WFQuickActionSurfaces': [],
        'WFWorkflowHasShortcutInputVariables': False,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--url', default=DEFAULT_URL, help=f'výchozí adresa serveru (výchozí {DEFAULT_URL})')
    # výchozí místo je public/, odkud si ji jde stáhnout (dokud není odkaz z iCloudu)
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', f'{NAME}.shortcut')
    ap.add_argument('--out', default=out, help=f'kam uložit podepsanou zkratku (výchozí public/{NAME}.shortcut)')
    ap.add_argument('--unsigned', action='store_true', help='nepodepisovat (jen pro kontrolu obsahu)')
    a = ap.parse_args()

    data = plistlib.dumps(build(a.url), fmt=plistlib.FMT_BINARY)
    if a.unsigned:
        with open(a.out, 'wb') as f:
            f.write(data)
        print('nepodepsaná zkratka:', a.out)
        return
    with tempfile.TemporaryDirectory() as tmp:
        # název souboru = název zkratky po přidání
        raw = os.path.join(tmp, f'{NAME}.shortcut')
        with open(raw, 'wb') as f:
            f.write(data)
        r = subprocess.run(['shortcuts', 'sign', '--mode', 'anyone', '--input', raw, '--output', a.out], capture_output=True, text=True)
        if r.returncode != 0 or not os.path.exists(a.out):
            sys.exit(f'Podepsání se nepovedlo: {r.stderr.strip() or r.stdout.strip()}')
    print('zkratka:', a.out, '→', a.url.rstrip('/') + '/api/reply')


if __name__ == '__main__':
    main()
