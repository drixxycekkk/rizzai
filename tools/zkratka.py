#!/usr/bin/env python3
"""Vyrobí zkratku „blynkr“ pro iPhone (akční tlačítko).

Zkratka vyfotí obrazovku, pošle snímek na server a odpověď zkopíruje do schránky. Všechno ostatní řídí server:
texty oznámení, co se zkopíruje, jestli se otevře odkaz, číslo zkratky i adresa serveru. Proto by tahle verze
měla být poslední, kterou si lidé musí přidat.

Spouští se na Macu (podepisuje ji příkaz `shortcuts`, který je jen v macOS):

    python3 tools/zkratka.py                                  # výchozí adresa serveru
    python3 tools/zkratka.py --url https://blynkr.app         # jiná výchozí adresa

Hotová zkratka se uloží do public/blynkr.shortcut, odkud si ji jde stáhnout v Safari na iPhonu.
Pak ve Zkratkách Sdílet → Kopírovat odkaz iCloudu a odkaz dej do SHORTCUT_ICLOUD_URL na Railway.

Jedna zkratka pro všechny iPhony: používá jen akce, které má už iOS 14.5, žádné novinky z iOS 26 ani 27.

Co server může poslat (JSON, všechno nepovinné; co neposílá, musí vynechat, prázdný text by se bral jako hodnota):
    reply   text do schránky (a krátké zavibrování)
    title   nadpis oznámení; bez něj se oznámení neukáže (když přišlo reply, zkopíruje se potichu)
    message text oznámení; bez něj se ukáže reply
    url     odkaz, který se otevře (i po úspěšné odpovědi)
    id      číslo zkratky, uloží se do blynkr.txt
    server  nová adresa serveru, uloží se do blynkr-server.txt a od příštího podržení se volá ona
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

DEFAULT_URL = 'https://rizzai-production.up.railway.app'
# Verze zkratky, posílá se serveru v hlavičce X-Codepsat-Verze. 3 = učení z chatů, 4 = finální verze řízená serverem.
VERSION = '4'
ID_FILE = 'blynkr.txt'            # číslo zkratky, ve složce Zkratky (iCloud Drive)
OLD_ID_FILE = 'codepsat.txt'      # číslo ze starší zkratky codepsat: posílá se taky, ať zůstane předplatné i nastavení
SERVER_FILE = 'blynkr-server.txt'  # adresa serveru, když ji server změnil (třeba na vlastní doménu)
NAME = 'blynkr'
# logo do oznámení (malý náhled vpravo), je přímo ve zkratce, takže se nic nestahuje
LOGO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'logo-oznameni.png')

# vzhled: bublina chatu na světle modré (z barev Zkratek nejblíž Blink Blue #00C2F5)
ICON_GLYPH = 0xE816   # CHATBUBBLE
ICON_COLOR = 0x55DAE1FF  # LIGHT_BLUE

NOTE = (f'{NAME} · Vyfotí obrazovku, pošle ji na server {NAME} a hotovou odpověď ti zkopíruje do schránky. '
        'Snímek se neukládá. Ukládá se text chatu bez jmen, aby blynkr psal přesně jako ty. Vypneš to v nastavení: '
        'podrž tlačítko kdekoli mimo chat. Ve složce Zkratky je soubor blynkr.txt (číslo téhle zkratky, podle něj se '
        'počítají odpovědi a předplatné) a blynkr-server.txt (adresa serveru, když se změní). '
        'Zkratku není potřeba aktualizovat, všechno se mění na serveru.')


def uid():
    return str(uuid.uuid4()).upper()


def var(action_uuid, name):
    """Výstup jiné akce jako vstup (proměnná)."""
    return {'Value': {'OutputName': name, 'OutputUUID': action_uuid, 'Type': 'ActionOutput'},
            'WFSerializationType': 'WFTextTokenAttachment'}


def text(value=None, action_uuid=None, name=None, after=''):
    """Text: buď pevný, nebo výstup jiné akce (a za ním případně pevný text)."""
    if action_uuid is None:
        return {'Value': {'string': value, 'attachmentsByRange': {}}, 'WFSerializationType': 'WFTextTokenString'}
    return {'Value': {'string': '\ufffc' + after, 'attachmentsByRange': {'{0, 1}': {'OutputName': name, 'OutputUUID': action_uuid, 'Type': 'ActionOutput'}}},
            'WFSerializationType': 'WFTextTokenString'}


def headers(pairs):
    items = [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v} for k, v in pairs]
    return {'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'}


def action(identifier, **params):
    return {'WFWorkflowActionIdentifier': identifier, 'WFWorkflowActionParameters': params}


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


def same_text(source, output):
    """Akce Text s výstupem jiné akce: poslední akce ve větvi Když, ať je její výsledek k dispozici za ní."""
    return action('is.workflow.actions.gettext', UUID=uid(), WFTextActionText=text(action_uuid=source, name=output))


def when_has_value(group, action_uuid, name):
    """Když přišla hodnota ze serveru. Jen na ni: Zkratky berou i prázdný text jako hodnotu (ověřeno na jejich jádru
    v macOS 26), takže na soubor, který možná není, se tahle podmínka nehodí."""
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=0,
                  WFCondition=100, WFInput={'Type': 'Variable', 'Variable': var(action_uuid, name)})


def when_address(group, action_uuid, name):
    """Když text obsahuje https://. Platí jen pro skutečnou adresu, ať iOS vrátí za chybějící soubor nic, nebo prázdný text."""
    source = var(action_uuid, name)
    source['Value']['Aggrandizements'] = [{'Type': 'WFCoercionVariableAggrandizement', 'CoercionItemClass': 'WFStringContentItem'}]
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=0,
                  WFCondition=99, WFConditionalActionString='https://', WFInput={'Type': 'Variable', 'Variable': source})


def otherwise(group):
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=1)


def end_if(group, end_uuid=None):
    """Konec bloku Když. Jeho výstup (If Result) je výstup poslední akce ve větvi, která proběhla."""
    return action('is.workflow.actions.conditional', UUID=end_uuid or uid(), GroupingIdentifier=group, WFControlFlowMode=2)


def notify(title, body, logo):
    return action('is.workflow.actions.notification', UUID=uid(), WFNotificationActionTitle=title,
                  WFNotificationActionBody=body, WFNotificationActionSound=False, WFInput=var(logo, 'Renamed Item'))


def build(url):
    shot, small, jpeg, http = (uid() for _ in range(4))
    f_id, t_id, f_old, t_old = (uid() for _ in range(4))
    f_srv, t_srv, saved, srv_result = (uid() for _ in range(4))
    reply, title, message, link, new_id, new_srv, body_result = (uid() for _ in range(7))
    logo_text, logo_data, logo = (uid() for _ in range(3))
    g = {k: uid() for k in ('srv', 'copy', 'body', 'note', 'silent', 'link', 'new_id', 'new_srv')}
    with open(LOGO, 'rb') as fh:
        logo_b64 = base64.b64encode(fh.read()).decode()
    dv = 'Dictionary Value'
    result = 'If Result'
    return {
        'WFWorkflowActions': [
            action('is.workflow.actions.comment', UUID=uid(), WFCommentActionText=NOTE),
            # snímek hned po podržení: šířka 800 px a JPEG, text je dobře čitelný a odešle se rychle (server si ho zmenší sám)
            action('is.workflow.actions.takescreenshot', UUID=shot),
            action('is.workflow.actions.image.resize', UUID=small, WFImageResizeKey='Size', WFImageResizeWidth='800',
                   WFImage=var(shot, 'Screenshot')),
            action('is.workflow.actions.image.convert', UUID=jpeg, WFImageFormat='JPEG', WFImageCompressionQuality=0.8,
                   WFImagePreserveMetadata=False, WFInput=var(small, 'Resized Image')),

            # číslo zkratky: z blynkr.txt i ze starší zkratky (codepsat.txt). Pošlou se obě, každé ve své hlavičce. Server vezme
            # vlastní, a když ještě není, to starší a nechá ho uložit. Na telefonu se nic nerozhoduje a předplatné zůstane.
            nothing(),
            *read_file(f_id, t_id, ID_FILE),
            nothing(),
            *read_file(f_old, t_old, OLD_ID_FILE),

            # adresa serveru: uložená (server ji jednou změnil), jinak výchozí. Akce Text z chybějícího souboru udělá prázdný text,
            # takže podmínka vždycky dostane text a nezáleží na tom, co která verze iOS dělá s ničím.
            nothing(),
            *read_file(f_srv, t_srv, SERVER_FILE),
            action('is.workflow.actions.gettext', UUID=saved, WFTextActionText=text(action_uuid=t_srv, name='Text')),
            when_address(g['srv'], saved, 'Text'),
            same_text(saved, 'Text'),
            otherwise(g['srv']),
            action('is.workflow.actions.gettext', UUID=uid(), WFTextActionText=text(url.rstrip('/'))),
            end_if(g['srv'], srv_result),

            action('is.workflow.actions.downloadurl', UUID=http, WFURL=text(action_uuid=srv_result, name=result, after='/api/reply'),
                   WFHTTPMethod='POST', ShowHeaders=True,
                   WFHTTPHeaders=headers([('X-Codepsat-Id', text(action_uuid=t_id, name='Text')),
                                          ('X-Codepsat-Stare-Id', text(action_uuid=t_old, name='Text')),
                                          ('X-Codepsat-Verze', text(VERSION))]),
                   WFHTTPBodyType='File', WFRequestVariable=var(jpeg, 'Converted Image')),

            # nejdřív to hlavní: odpověď do schránky a krátce zavibrovat. Kdyby se cokoli dalšího nepovedlo, odpověď už tam je.
            value_of(reply, http, 'reply'),
            when_has_value(g['copy'], reply, dv),
            action('is.workflow.actions.setclipboard', UUID=uid(), WFInput=var(reply, dv)),
            action('is.workflow.actions.vibrate', UUID=uid()),
            end_if(g['copy']),

            # logo do oznámení: text v base64 → obrázek blynkr.png
            action('is.workflow.actions.gettext', UUID=logo_text, WFTextActionText=text(logo_b64)),
            action('is.workflow.actions.base64encode', UUID=logo_data, WFEncodeMode='Decode', WFInput=var(logo_text, 'Text')),
            action('is.workflow.actions.setitemname', UUID=logo, WFName=f'{NAME}.png', WFInput=var(logo_data, 'Base64 Encoded')),

            # text oznámení: message, jinak odpověď
            value_of(title, http, 'title'),
            value_of(message, http, 'message'),
            when_has_value(g['body'], message, dv),
            same_text(message, dv),
            otherwise(g['body']),
            same_text(reply, dv),
            end_if(g['body'], body_result),

            # oznámení: s nadpisem od serveru; bez nadpisu potichu, nebo „nepovedlo se“, když nepřišlo vůbec nic
            when_has_value(g['note'], title, dv),
            notify(text(action_uuid=title, name=dv), text(action_uuid=body_result, name=result), logo),
            otherwise(g['note']),
            when_has_value(g['silent'], reply, dv),
            otherwise(g['silent']),
            notify(text('Odpověď se nepovedla'), text('Server teď neodpovídá. Zkus to za chvíli.'), logo),
            end_if(g['silent']),
            end_if(g['note']),

            # odkaz od serveru (předplatné, nastavení, novinka) se otevře, až je odpověď ve schránce
            value_of(link, http, 'url'),
            when_has_value(g['link'], link, dv),
            action('is.workflow.actions.openurl', UUID=uid(), WFInput=var(link, dv)),
            end_if(g['link']),

            # až na konci, ať nic nezdrží odpověď: nové číslo zkratky a nová adresa serveru
            value_of(new_id, http, 'id'),
            when_has_value(g['new_id'], new_id, dv),
            save_file(new_id, ID_FILE, dv),
            end_if(g['new_id']),
            value_of(new_srv, http, 'server'),
            when_has_value(g['new_srv'], new_srv, dv),
            save_file(new_srv, SERVER_FILE, dv),
            end_if(g['new_srv']),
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
