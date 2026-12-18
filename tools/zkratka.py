#!/usr/bin/env python3
"""Vyrobí zkratku „codepsat“ pro iPhone (akční tlačítko).

Zkratka vyfotí obrazovku, pošle snímek na server a odpověď zkopíruje do schránky.
Spouští se na Macu (podepisuje ji příkaz `shortcuts`, který je jen v macOS):

    python3 tools/zkratka.py                                  # ostrá adresa
    python3 tools/zkratka.py --url https://codepsat.cz        # jiná adresa serveru

Hotová zkratka se uloží do public/codepsat.shortcut, odkud si ji web nabídne ke stažení.
Do vlastního iPhonu ji pošli AirDropem, otevři ji v appce Soubory a dej Přidat zkratku.
Pak ve Zkratkách Sdílet → Kopírovat odkaz iCloudu a odkaz dej do SHORTCUT_ICLOUD_URL na Railway.

Texty oznámení posílá server (pole "title" a "message"), takže jdou měnit bez nové zkratky.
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
# Verze zkratky, posílá se serveru. Od verze 3 se ukládá text chatů (viz LEARN_SINCE v server.mjs), proto to musí být
# napsané u tlačítka na webu i v komentáři níž.
VERSION = '3'
ID_FILE = 'codepsat.txt'  # číslo zkratky, ve složce Zkratky (iCloud Drive)
# logo do oznámení (malý náhled vpravo), je přímo ve zkratce, takže se nic nestahuje
LOGO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'logo-oznameni.png')

# vzhled: bublina chatu na světle modré (nejblíž barvě webu #4FC3F7)
ICON_GLYPH = 0xE816   # CHATBUBBLE
ICON_COLOR = 0x55DAE1FF  # LIGHT_BLUE

NOTE = ('codepsat · Vyfotí obrazovku a pošle ji na server, který napíše odpověď. Tu ti zkopíruje do schránky. '
        'Snímek se neukládá. Ukládá se text chatu bez jmen, aby codepsat psal víc jako ty. Vypneš to v nastavení: '
        'podrž tlačítko kdekoli mimo chat. Soubor codepsat.txt ve složce Zkratky je číslo téhle zkratky, '
        'podle něj server počítá odpovědi zdarma a předplatné.')


def uid():
    return str(uuid.uuid4()).upper()


def var(action_uuid, name):
    """Výstup jiné akce jako vstup (proměnná)."""
    return {'Value': {'OutputName': name, 'OutputUUID': action_uuid, 'Type': 'ActionOutput'},
            'WFSerializationType': 'WFTextTokenAttachment'}


def text(value=None, action_uuid=None, name=None):
    """Text: buď pevný, nebo jen výstup jiné akce."""
    if action_uuid is None:
        return {'Value': {'string': value, 'attachmentsByRange': {}}, 'WFSerializationType': 'WFTextTokenString'}
    return {'Value': {'string': '\ufffc', 'attachmentsByRange': {'{0, 1}': {'OutputName': name, 'OutputUUID': action_uuid, 'Type': 'ActionOutput'}}},
            'WFSerializationType': 'WFTextTokenString'}


def headers(pairs):
    items = [{'WFItemType': 0, 'WFKey': text(k), 'WFValue': v} for k, v in pairs]
    return {'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'}


def action(identifier, **params):
    return {'WFWorkflowActionIdentifier': identifier, 'WFWorkflowActionParameters': params}


def value_of(action_uuid, source, key):
    return action('is.workflow.actions.getvalueforkey', UUID=action_uuid, WFGetDictionaryValueType='Value',
                  WFDictionaryKey=key, WFInput=var(source, 'Contents of URL'))


def when_has_value(group, action_uuid, name):
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=0,
                  WFCondition=100, WFInput={'Type': 'Variable', 'Variable': var(action_uuid, name)})


def otherwise(group):
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=1)


def end_if(group):
    return action('is.workflow.actions.conditional', UUID=uid(), GroupingIdentifier=group, WFControlFlowMode=2)


def notify(title, body, logo):
    return action('is.workflow.actions.notification', UUID=uid(), WFNotificationActionTitle=title,
                  WFNotificationActionBody=body, WFNotificationActionSound=False, WFInput=var(logo, 'Renamed Item'))


def build(url):
    shot, small, jpeg, f, saved_id, http = (uid() for _ in range(6))
    reply, title, message, link, new_id = (uid() for _ in range(5))
    logo_text, logo_data, logo = (uid() for _ in range(3))
    with open(LOGO, 'rb') as fh:
        logo_b64 = base64.b64encode(fh.read()).decode()
    g_reply, g_message, g_link, g_id = (uid() for _ in range(4))
    dv = 'Dictionary Value'
    return {
        'WFWorkflowActions': [
            action('is.workflow.actions.comment', UUID=uid(), WFCommentActionText=NOTE),
            # snímek hned po podržení: šířka 800 px a JPEG, text je dobře čitelný a odešle se rychle
            action('is.workflow.actions.takescreenshot', UUID=shot),
            action('is.workflow.actions.image.resize', UUID=small, WFImageResizeKey='Size', WFImageResizeWidth='800',
                   WFImage=var(shot, 'Screenshot')),
            action('is.workflow.actions.image.convert', UUID=jpeg, WFImageFormat='JPEG', WFImageCompressionQuality=0.8,
                   WFImagePreserveMetadata=False, WFInput=var(small, 'Resized Image')),
            # Žádná akce: zahodí výstup předchozího kroku, jinak by se obrázek mohl předat čtení souboru jako složka, ve které hledat
            action('is.workflow.actions.nothing', UUID=uid()),
            # číslo zkratky (po prvním použití je uložené v souboru)
            action('is.workflow.actions.documentpicker.open', UUID=f, WFGetFilePath=ID_FILE,
                   WFFileErrorIfNotFound=False, WFShowFilePicker=False),
            action('is.workflow.actions.detect.text', UUID=saved_id, WFInput=var(f, 'File')),
            action('is.workflow.actions.downloadurl', UUID=http, WFURL=url.rstrip('/') + '/api/reply', WFHTTPMethod='POST',
                   ShowHeaders=True, WFHTTPHeaders=headers([('X-Codepsat-Id', text(action_uuid=saved_id, name='Text')),
                                                            ('X-Codepsat-Verze', text(VERSION))]),
                   WFHTTPBodyType='File', WFRequestVariable=var(jpeg, 'Converted Image')),
            # logo do oznámení: text v base64 → obrázek codepsat.png
            action('is.workflow.actions.gettext', UUID=logo_text, WFTextActionText=text(logo_b64)),
            action('is.workflow.actions.base64encode', UUID=logo_data, WFEncodeMode='Decode', WFInput=var(logo_text, 'Text')),
            action('is.workflow.actions.setitemname', UUID=logo, WFName='codepsat.png', WFInput=var(logo_data, 'Base64 Encoded')),
            value_of(reply, http, 'reply'),
            value_of(title, http, 'title'),
            # odpověď přišla: do schránky, krátce zavibrovat a ukázat ji
            when_has_value(g_reply, reply, dv),
            action('is.workflow.actions.setclipboard', UUID=uid(), WFInput=var(reply, dv)),
            action('is.workflow.actions.vibrate', UUID=uid()),
            notify(text(action_uuid=title, name=dv), text(action_uuid=reply, name=dv), logo),
            otherwise(g_reply),
            # nepovedlo se: ukázat proč (věta od serveru), a když server poslal odkaz (nastavení), otevřít ho
            value_of(message, http, 'message'),
            when_has_value(g_message, message, dv),
            notify(text(action_uuid=title, name=dv), text(action_uuid=message, name=dv), logo),
            otherwise(g_message),
            notify(text('Odpověď se nepovedla'), text('Server teď neodpovídá. Zkus to za chvíli.'), logo),
            end_if(g_message),
            value_of(link, http, 'url'),
            when_has_value(g_link, link, dv),
            action('is.workflow.actions.openurl', UUID=uid(), WFInput=var(link, dv)),
            end_if(g_link),
            end_if(g_reply),
            # první použití: uložit číslo zkratky, které poslal server (až na konci, ať nic nezdrží odpověď)
            value_of(new_id, http, 'id'),
            when_has_value(g_id, new_id, dv),
            action('is.workflow.actions.documentpicker.save', UUID=uid(), WFInput=var(new_id, dv), WFAskWhereToSave=False,
                   WFFileDestinationPath=ID_FILE, WFSaveFileOverwrite=True),
            end_if(g_id),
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
    ap.add_argument('--url', default=DEFAULT_URL, help=f'adresa serveru (výchozí {DEFAULT_URL})')
    # výchozí místo je public/, odkud si ji web stáhne (tlačítko Přidat zkratku, dokud není odkaz z iCloudu)
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'codepsat.shortcut')
    ap.add_argument('--out', default=out, help='kam uložit podepsanou zkratku (výchozí public/codepsat.shortcut)')
    ap.add_argument('--unsigned', action='store_true', help='nepodepisovat (jen pro kontrolu obsahu)')
    a = ap.parse_args()

    data = plistlib.dumps(build(a.url), fmt=plistlib.FMT_BINARY)
    if a.unsigned:
        with open(a.out, 'wb') as f:
            f.write(data)
        print('nepodepsaná zkratka:', a.out)
        return
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, 'zkratka.shortcut')
        with open(raw, 'wb') as f:
            f.write(data)
        r = subprocess.run(['shortcuts', 'sign', '--mode', 'anyone', '--input', raw, '--output', a.out], capture_output=True, text=True)
        if r.returncode != 0 or not os.path.exists(a.out):
            sys.exit(f'Podepsání se nepovedlo: {r.stderr.strip() or r.stdout.strip()}')
    print('zkratka:', a.out, '→', a.url.rstrip('/') + '/api/reply')


if __name__ == '__main__':
    main()
