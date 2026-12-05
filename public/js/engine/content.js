// Ukázkový obsah pro režim bez AI. {kluk|holka} = tvar podle toho, jak píše uživatel.
// Když uživatel píše jako kluk, druhá strana je „ona“ (a naopak), takže i její tvary jdou první.

export const SCENARIOS = {
  A: {
    platform: 'Tinder',
    messages: [
      { from: 'me', text: 'tak co, jak dopadl ten půlmaraton?' },
      { from: 'them', text: '{přežila|přežil} jsem 😅 nohy mě nenávidí' },
      { from: 'me', text: 'respekt. já běhám jen za autobusem' },
      { from: 'them', text: 'to se dá natrénovat 😏 chce to jen dobrýho {trenéra|trenéra}' },
    ],
    analysis: {
      interest: 74, redFlags: 18, initiative: { me: 62, them: 38 }, responseTime: '4 MIN',
      verdict: 'Zájem tu je. Jen tě testuje.',
      insights: [
        'Odpovídá do pár minut a {sama|sám} rozvíjí téma.',
        'Ten 😏 je pozvánka, ne náhoda. Hraj to s nadhledem.',
        'Píšeš víc ty (62 %). Teď nech prostor {jí|jemu}.',
      ],
    },
    chromik: { mood: 'sibal', line: 'Tohle je test. Neber to vážně a vrať {jí|mu} to s úsměvem.', tip: 'Jedna věta a otázka. Ať musí reagovat {ona|on}.' },
    next: 'Navrhni společný běh nebo kafe po něm. Teď je ideální chvíle.',
    replies: {
      chill: [
        'klidně, ale začneme pomalu. fakt pomalu',
        'beru. kdy máš volný termín, {trenérko|trenére}?',
        'zní to fér. ty povedeš tempo, já budu dělat, že stíhám',
        'tak jo, ale po tréninku zveš na kafe ty',
        'dobře, {přesvědčila|přesvědčil} jsi mě',
        'jasně, v neděli ráno? pak můžu tvrdit, že jsem sportovec',
      ],
      vtipna: [
        'nabízíš se? 😄 hodinovou sazbu beru v kafi',
        'jasně, a když odpadnu po 200 metrech, počítá se to jako kardio?',
        'trenéra? jako že se hlásíš, nebo mám dát inzerát?',
        'beru, ale varuju tě: moje fyzička je zatím beta verze',
        'zní to jako plán. ty běháš, já fandím s kafem v ruce',
        'ok, ale první lekce bude teoretická. v kavárně',
      ],
      flirt: [
        'a máš volné místo pro jeden beznadějný případ? 😏',
        's tebou bych možná i ráno {vstal|vstala}',
        'kdyby {trenérka vypadala|trenér vypadal} jako ty, běhám denně',
        'nabízíš osobní přístup? to beru',
        'tak to se hlásím. ale chci individuální trénink',
        'a rande po tréninku je v ceně, nebo se platí zvlášť?',
      ],
      drza: [
        'ty ses fakt {nabídla|nabídl}, nebo se mi to zdá? 😏',
        'trenéra mám. jen mu chybí motivace. nějaký nápad?',
        'dobře, ale když tě předběhnu, zveš na víno',
        'trénovat? já spíš hledám někoho, kdo mi bude dělat zajíce',
        'zní to, jako bys mě {chtěla|chtěl} vidět {zpocenýho|zpocenou} 😄',
        'to je pozvánka na rande, jen převlečená za sport?',
      ],
    },
    follow: {
      them: 'tak to se možná přihlásím 😏 kdy?',
      analysis: {
        interest: 82, redFlags: 12, initiative: { me: 52, them: 48 }, responseTime: '3 MIN',
        verdict: '{Chytla|Chytil} se. Teď buď konkrétní.',
        insights: ['{Sama|Sám} se ptá na termín. To je jasný signál.', 'Odpovídá rychleji než minule.', 'Nedávej tři možnosti. Dej jednu konkrétní.'],
      },
      chromik: { mood: 'smich', line: 'Vyšlo to. Teď den a místo, nic víc.', tip: 'Konkrétní den a čas. Otevřené „někdy“ zabíjí rande.' },
      next: 'Až potvrdí čas, pošli místo a nech to být.',
      replies: {
        chill: ['co neděle ráno? Stromovka v 9', 'sobota dopoledne? pak můžem na snídani', 'zítra po práci? kolem šesté'],
        vtipna: ['neděle v 9. ty přineseš motivaci, já svačinu', 'sobota ráno. kdo dřív odpadne, platí kafe', 'zítra v šest. kdyby mě nebylo, hledej mě u stánku s trdelníkem'],
        flirt: ['neděle ráno. a pak tě vezmu na nejlepší snídani v Praze', 'co sobota? běh krátký, snídaně dlouhá 😏', 'zítra večer. běh volitelný, kafe povinné'],
        drza: ['neděle v 9. a nechoď pozdě, {trenérko|trenére}', 'sobota. a koukej mě nenechat vyhrát', 'zítra. jestli se nebojíš, že tě předběhnu'],
      },
    },
  },

  B: {
    platform: 'Instagram',
    messages: [
      { from: 'them', text: 'dobře, zásadní otázka. ananas na pizze ano nebo ne?' },
      { from: 'me', text: 'záleží, kdo se ptá 😄' },
      { from: 'them', text: 'já. a pozor, na tvý odpovědi hodně záleží 🍍' },
    ],
    analysis: {
      interest: 82, redFlags: 8, initiative: { me: 45, them: 55 }, responseTime: '2 MIN',
      verdict: 'Baví {ji|ho} to. Hraj dál.',
      insights: [
        '{Začala|Začal} psát {sama|sám}. To se nedělá jen tak.',
        'Odpovídá do dvou minut a vtipkuje.',
        'Hraje si s tebou. Neber to jako zkoušku, ale jako hru.',
      ],
    },
    chromik: { mood: 'smich', line: 'Tady se baví oba. Hlavně to teď nezkaz vážnou odpovědí.', tip: 'Vyber si stranu a obhaj ji s humorem. Neutrální odpověď je nuda.' },
    next: 'Nech pizzu dovést k pozvání. Téma se nabízí samo.',
    replies: {
      chill: [
        'upřímně? ano. ale jen se šunkou, nejsem barbar',
        'ne. ale kvůli tobě bych byl{|a} {ochotnej|ochotná} to přehodnotit',
        'ano a nestydím se za to',
        'záleží na pizze. a na tom, s kým ji jím',
        'ne, ananas patří do kompotu. ale respektuju tvůj názor',
        'ano. a jestli je to špatně, nechci mít pravdu',
      ],
      vtipna: [
        'ano. a jestli je to stopka, aspoň tě pozvu na tu bez ananasu',
        'tohle je otázka na první rande. odpovím u pizzy',
        'ne. ale jsem {ochotnej|ochotná} vyjednávat. půl na půl?',
        'ananas na pizze je jako já. ne každej to pochopí 🍍',
        'kdybych {odpověděl|odpověděla} špatně, dostanu druhou šanci?',
        'ano. a teď ty: kečup na pizzu, jo nebo ne?',
      ],
      flirt: [
        's tebou bych {snědl|snědla} i pizzu s ananasem 😏',
        'odpovím, ale jen osobně. nad pizzou',
        'ano. sladký a trochu překvapivý, jako ty',
        'tohle se nedá řešit přes zprávy. kdy jdeme na pizzu?',
        'záleží. když řeknu ano, dáš si se mnou kousek?',
        'ne. ale kdybys mi ho {nabídla|nabídl} ty, {nedokázal|nedokázala} bych odmítnout',
      ],
      drza: [
        'ano. a jestli se ti to nelíbí, musíme se sejít a vyřešit to osobně',
        'a když odpovím špatně? zablokuješ mě, nebo pozveš na lepší pizzu?',
        'ne. a doufám, že to nebyl test, protože bych ho stejně {zvládl|zvládla}',
        'ananas na pizze ano. ty na rande se mnou? taky ano?',
        'mám lepší otázku: kdy?',
        'ano. a ty jsi mi právě {prozradila|prozradil}, že tě zajímám 😏',
      ],
    },
    follow: {
      them: 'dobře, {prošel|prošla} jsi 😄 tak kam mě vezmeš?',
      analysis: {
        interest: 90, redFlags: 5, initiative: { me: 48, them: 52 }, responseTime: '1 MIN',
        verdict: 'Tohle je zelená. Navrhni místo.',
        insights: ['{Sama|Sám} čeká, že pozveš ty.', 'Smajlíky a rychlé odpovědi: baví {ji|ho} to.', 'Navrhni konkrétní pizzerii a den.'],
      },
      chromik: { mood: 'smich', line: '{Prošel|Prošla} jsi. Teď nezdržuj a pozvi.', tip: 'Jedno místo, jeden den. Ať stačí odpovědět ano.' },
      next: 'Až řekne ano, pošli adresu a čas. Pak klid do schůzky.',
      replies: {
        chill: ['znám jednu neapolskou pizzerii na Vinohradech. čtvrtek?', 'co pátek večer? vyber čas, já vyberu místo', 'do malé pizzerie, kde mají nejlepší těsto. sobota?'],
        vtipna: ['do pizzerie, kde ananas nemají, ať se nehádáme. čtvrtek?', 'na pizzu, samozřejmě. ananas si přineseš vlastní 😄', 'kompromis: místo, kde mají obojí. pátek?'],
        flirt: ['na nejlepší pizzu, co znám. a pak se uvidí 😏 pátek?', 'někam, kde se dá sedět dlouho. čtvrtek večer?', 'na pizzu a víno. a možná dezert. sobota?'],
        drza: ['kam chceš. hlavně ať mi tam neutečeš. čtvrtek v sedm', 'ty jsi {začala|začal}, tak vyber ty. já platím', 'pátek v sedm. a ananas objednáváš ty'],
      },
    },
  },

  C: {
    platform: 'WhatsApp',
    messages: [
      { from: 'me', text: 'tak co, platí ten čtvrtek?' },
      { from: 'me', text: 'dej vědět, ať můžu něco zarezervovat 🙂' },
      { from: 'them', text: 'sorry, teď toho mám nějak moc 🙈' },
    ],
    analysis: {
      interest: 31, redFlags: 61, initiative: { me: 80, them: 20 }, responseTime: '9 H',
      verdict: 'Teď to táhneš {sám|sama}.',
      insights: [
        'Odpověď po 9 hodinách a bez nového termínu.',
        'Píšeš 80 % zpráv. {Ona|On} jen reaguje.',
        '„Mám toho moc“ bez protinávrhu většinou znamená ne.',
      ],
    },
    chromik: { mood: 'sok', line: 'Au. Nevzdávej to, ale přestaň tlačit.', tip: 'Nech dveře otevřené a dál nenaléhej. Míč je na {její|jeho} straně.' },
    next: 'Teď nic dalšího nepiš. Když se ozve {sama|sám}, máš zelenou.',
    replies: {
      chill: [
        'v pohodě, chápu. ozvi se, až budeš mít klid',
        'jasně, žádný stres. kdyby se to uvolnilo, dej vědět',
        'chápu. tak třeba jindy 🙂',
        'rozumím. drž se, ať to zvládneš',
        'v pohodě, zkusíme to jindy. hlavně se z toho nezblázni',
        'ok, nic se neděje. kdyžtak víš, kde mě najdeš',
      ],
      vtipna: [
        'chápu, já mám taky nabitý diář. hlavně spánek a seriály 😄 ozvi se',
        'v pohodě, čtvrtek se nezlobí. dej vědět, až budeš mít čas',
        'ok, zapisuju si tě na příští rok 😄 ale kdyby se to uvolnilo dřív…',
        'jasně. kdyby ses {nudila|nudil}, nabídka platí',
        'chápu. až budeš mít volno, já budu mít kafe',
        'v pohodě. já si zatím natrénuju konverzaci, ať jsem pak zábavnější',
      ],
      flirt: [
        'škoda. ale počkám, za to stojíš',
        'chápu. jen ať víš, že se na tebe pořád těším',
        'v pohodě. až budeš mít chvíli, {rád|ráda} tě uvidím',
        'jasně. nabídka na kafe nemá datum spotřeby 😉',
        'chápu. tak aspoň pošli fotku, jak to všechno zvládáš 😄',
        'škoda, už jsem se {těšil|těšila}. tak příště?',
      ],
      drza: [
        'chápu. ale jestli je to výmluva, klidně to řekni rovnou',
        'jasně. tak se ozvi ty, až budeš chtít. já se už {ptal|ptala} dvakrát',
        'v pohodě. jen ať tě to moc nemrzí, až zjistíš, o co jsi {přišla|přišel} 😄',
        'chápu. míč je teď na tvé straně',
        'ok. až toho budeš mít míň, víš, kde mě najdeš',
        'rozumím. já mám ve čtvrtek taky moc. moc volna 😄',
      ],
    },
    follow: {
      them: 'promiň, byl to šílenej týden 😅 co příští týden?',
      analysis: {
        interest: 58, redFlags: 35, initiative: { me: 60, them: 40 }, responseTime: '2 H',
        verdict: '{Vrátila|Vrátil} se. To je dobré znamení.',
        insights: ['{Ozvala|Ozval} se {sama|sám} a {navrhla|navrhl} termín.', 'Odpovídá rychleji než minule.', 'Ještě neslav. Potvrď konkrétní den.'],
      },
      chromik: { mood: 'klid', line: 'Druhá šance. Tentokrát konkrétně a bez tlaku.', tip: 'Navrhni jeden den a čas nech na {ní|něm}.' },
      next: 'Když potvrdí den, pošli místo a čas. Pak už nic nevymýšlej.',
      replies: {
        chill: ['jasně, v pohodě. co úterý večer?', 'v klidu. středa nebo čtvrtek?', 'jasně. příští týden můžu skoro kdykoliv, vyber den'],
        vtipna: ['v pohodě, taky jsem to {přežil|přežila} 😄 úterý?', 'šílené týdny znám. tak úterý, než začne další', 'příští týden beru. tentokrát tě nepustím 😄'],
        flirt: ['jasně, {rád|ráda} tě uvidím. co úterý?', 'konečně 😊 středa večer?', 'tak to se těším. čtvrtek a tentokrát fakt'],
        drza: ['tak jo. ale tentokrát žádné „mám toho moc“ 😄 úterý?', 'dobře. středa. a když to zrušíš, platíš', 'beru. ale den vybírám já: úterý'],
      },
    },
  },

  D: {
    platform: 'Bumble',
    messages: [
      { from: 'them', text: 'ten tvůj pes na profilu je fakt boží' },
      { from: 'me', text: 'díky, je to hlavní důvod, proč mi lidi píšou 😄' },
      { from: 'them', text: 'haha, tak to ne. a co děláš o víkendu?' },
    ],
    analysis: {
      interest: 88, redFlags: 5, initiative: { me: 40, them: 60 }, responseTime: '1 MIN',
      verdict: 'Ptá se na víkend. To je pozvánka.',
      insights: [
        '{Sama|Sám} se ptá na víkend. Chce, {abys ji pozval|abys ho pozvala}.',
        'Odpovídá do minuty.',
        'Píše víc než ty (60 %). Super znamení.',
      ],
    },
    chromik: { mood: 'smich', line: 'Tohle je nahrávka na smeč. Pozvi {ji|ho}.', tip: 'Navrhni konkrétní plán. Ne „nic moc, a ty?“.' },
    next: 'Navrhni den, čas a místo. Ten pes je tvoje tajná zbraň.',
    replies: {
      chill: [
        'zatím nic. ale v sobotu bych {zašel|zašla} na kafe, přidáš se?',
        'v sobotu jdu se psem do parku, můžeš se přidat',
        'nic pevného. máš nápad?',
        'chci zkusit nové bistro na Letné. jdeš se mnou?',
        'sobota je volná. co ty?',
        'v neděli asi výlet. sobota zatím volná 🙂',
      ],
      vtipna: [
        'venčím psa a dělám, že mám život. přidáš se?',
        'zatím plánuju kafe s někým zajímavým. hledám kandidáty 😄',
        'pes si přeje procházku s tebou. já se jen přidám',
        'záleží na tobě. máš lepší plán než můj gauč?',
        'sobota: pes, park, kafe. hledám jednoho člověka do týmu',
        'nic. a tohle byla nabídka, nebo jen průzkum trhu?',
      ],
      flirt: [
        '{doufal|doufala} jsem, že se zeptáš. sobota s tebou?',
        'zatím nic. ale ty bys to {mohla|mohl} změnit 😏',
        'kafe s tebou zní jako dokonalý víkend',
        'pes chce, abys {šla|šel} s námi. a já taky',
        'sobota je volná. pro tebe',
        'to je pozvánka? protože já říkám ano',
      ],
      drza: [
        'ptáš se, protože mě chceš vidět? 😏',
        'sobota ve dvě, park u řeky. pes a já. dorazíš?',
        'mám plány. ale pro tebe je zruším',
        'zeptej se rovnou, jestli půjdu na rande. odpověď je ano',
        'nic. a ty mě v tom necháš?',
        'víkend mám volný. tvůj se teď taky uvolnil 😄',
      ],
    },
    follow: {
      them: 'sobota zní dobře! kam?',
      analysis: {
        interest: 93, redFlags: 3, initiative: { me: 45, them: 55 }, responseTime: '1 MIN',
        verdict: '{Řekla|Řekl} ano. Teď místo a čas.',
        insights: ['{Souhlasila|Souhlasil} hned. Zájem je vysoký.', 'Ptá se kam. Chce, {abys to vedl|abys to vedla} ty.', 'Vyber místo, kde se dá i projít. Pes je bonus.'],
      },
      chromik: { mood: 'smich', line: 'Ano! Teď to neprokecej. Místo a čas.', tip: 'Pošli místo a čas v jedné zprávě.' },
      next: 'Potvrď čas a místo. Pak už to nech na sobotu.',
      replies: {
        chill: ['co Letná ve 2 u kolotoče? vezmu i psa', 'kafe na Náplavce a pak procházka? ve dvě', 'Stromovka, sobota ve 2. pes se těší'],
        vtipna: ['Letná ve 2. poznáš mě podle psa, co je hezčí než já', 'Náplavka ve 2. pes slíbil, že bude hodnej. já nic neslibuju 😄', 'do parku. pes vede, my jdeme za ním. ve 2?'],
        flirt: ['Letná ve 2. a pak uvidíme, kam nás to zavede 😏', 'kafe a procházka. a pak možná víno. ve 2?', 'někam, kde si můžeme dlouho povídat. Náplavka ve 2?'],
        drza: ['Letná ve 2. nechoď pozdě, pes nesnáší čekání', 've 2 na Náplavce. a nerozmysli si to', 'sobota ve 2. kafe platíš ty, pes je na mně 😄'],
      },
    },
  },

  E: {
    platform: 'Instagram',
    messages: [
      { from: 'me', text: 'tak co, jak se máš? dlouho jsme se neslyšeli' },
      { from: 'me', text: '{viděl|viděla} jsem tvoje fotky z Itálie, vypadalo to super' },
      { from: 'them', text: 'jo dobrý' },
    ],
    analysis: {
      interest: 42, redFlags: 34, initiative: { me: 75, them: 25 }, responseTime: '3 H',
      verdict: 'Moc se nesnaží. Zatím.',
      insights: [
        'Dvě slova po třech hodinách. Moc energie do toho nedává.',
        'Neptá se tě na nic zpátky.',
        'Zkus jednu lehkou otázku. Když zase odpoví dvěma slovy, nech to být.',
      ],
    },
    chromik: { mood: 'premysli', line: 'Hmm. Krátké odpovědi, žádná otázka zpátky. Ještě to zkusíme.', tip: 'Napiš něco, na co se nedá odpovědět „jo“.' },
    next: 'Pošli jednu konkrétní otázku a počkej. Nepiš dvakrát za sebou.',
    replies: {
      chill: [
        'to {rád|ráda} slyším. co tě teď nejvíc baví?',
        'super. a jak bylo v Itálii? kde se ti líbilo nejvíc?',
        'fajn. co máš teď v plánu?',
        'dobře. a Itálie, stálo to za to?',
        'to je hlavní. a co nového?',
        'pohoda. a kam se chystáš příště?',
      ],
      vtipna: [
        '„jo dobrý“ je česká verze „mám se skvěle“, že jo 😄 tak povídej',
        'dvě slova, beru. za tři budu chtít kafe',
        'a teď verze s víc slovy 😄 jak bylo v Itálii?',
        'dobrý? já {čekal|čekala} minimálně „výborný, díky za optání“',
        'to zní jako recenze na hotel. tři hvězdy?',
        '„jo dobrý“ jako dobrý, nebo jako „nech mě být“? 😄',
      ],
      flirt: [
        'jen dobrý? to musíme změnit. kafe?',
        'to {rád|ráda} slyším. chyběly mi tvoje zprávy',
        'dobrý je málo. zasloužíš si skvělý',
        'a co bys {řekla|řekl} na kafe, aby to bylo ještě lepší?',
        'dobrý. ale určitě ne tak dobrý jako tvoje fotky z Itálie',
        'tak to jsme dva. ale se mnou by to bylo lepší 😏',
      ],
      drza: [
        'dvě slova po třech hodinách? {čekal|čekala} jsem víc 😄',
        'jo dobrý. to je všechno, co mi řekneš?',
        'budu dělat, že to bylo nadšení',
        'takhle odpovídáš každýmu, nebo jsem výjimka?',
        'dobrý. tak až budeš mít chuť psát víc než dvě slova, ozvi se',
        'zkusíme to znova: jak se máš? tentokrát s emocí 😄',
      ],
    },
    follow: {
      them: 'haha promiň, {byla|byl} jsem zrovna v práci 😅 itálie byla boží, hlavně jídlo',
      analysis: {
        interest: 61, redFlags: 22, initiative: { me: 58, them: 42 }, responseTime: '40 MIN',
        verdict: 'Rozjíždí se to.',
        insights: ['{Omluvila|Omluvil} se a {napsala|napsal} víc. Lepší.', 'Odpovídá rychleji než minule.', 'Navaž na jídlo. To je téma, které {ji|ho} baví.'],
      },
      chromik: { mood: 'klid', line: 'Lepší. Jídlo je téma, chyť se ho.', tip: 'Zeptej se na nejlepší jídlo z Itálie a navrhni italskou restauraci.' },
      next: 'Navrhni konkrétní italskou restauraci. Rande se nabízí samo.',
      replies: {
        chill: ['co bylo nejlepší? já bych {umřel|umřela} pro pořádnou carbonaru', 'to chápu. co ti tam nejvíc chutnalo?', 'jídlo v Itálii je jiná liga. kde ses {najedla|najedl} nejlíp?'],
        vtipna: ['takže jsi teď {expertka|expert} na pizzu. musím tě otestovat', 'hlavně jídlo? tak to jsme se našli 😄', 'a teď ti tady všechno chutná jako z mikrovlnky, že jo'],
        flirt: ['znám jednu italskou restauraci, co by tě mohla přesvědčit. zkusíme?', 'tak to tě musím vzít na pořádnou italskou večeři', 'jídlo a ty. to zní jako dobré rande'],
        drza: ['dobře, beru. italská restaurace, ty vybereš víno, já platím', 'hlavně jídlo? tak tě vezmu na test, jestli jsou naše restaurace dost dobrý', 'a kdy mi to ukážeš? myslím tu italskou kuchyni 😏'],
      },
    },
  },

  // První zpráva podle profilu
  O: {
    platform: 'Tinder',
    opener: true,
    profile: 'Hory, kafe a pes Bobo. Hlavní fotka je z Krkonoš.',
    messages: [],
    analysis: {
      interest: 0, redFlags: 0, initiative: { me: 50, them: 50 }, responseTime: '?',
      verdict: 'Hory a pes Bobo. Tady začni.',
      insights: [
        'Fotka z Krkonoš: zeptej se na oblíbenou trasu.',
        'Pes Bobo je nejlepší háček. Lidi rádi mluví o svých psech.',
        'Kafe v profilu je skoro pozvánka na první rande.',
      ],
    },
    chromik: { mood: 'sibal', line: 'Profil plný háčků. Bobo je tvůj vstupní lístek.', tip: 'Nepiš „ahoj, jak se máš“. Navaž na jeden detail.' },
    next: 'Pošli jeden opener a počkej. Nepiš dvakrát.',
    replies: {
      chill: [
        'ahoj, Krkonoše? která trasa je tvoje nejoblíbenější?',
        'Bobo vypadá jako pes, co má lepší život než já. jak se má?',
        'hory a kafe, dobrá kombinace. kde je nejlepší kafe na horách?',
        'ahoj! taky mám {rád|ráda} hory. {byla|byl} jsi na Sněžce?',
        'tvůj pes se jmenuje Bobo? to je nejlepší jméno',
        'hory, kafe, pes. tvůj profil je v podstatě můj ideální víkend',
      ],
      vtipna: [
        'musím vědět jednu věc: kdo je na fotkách fotogeničtější, ty nebo Bobo?',
        'Bobo mi napsal, že bys mě {měla|měl} vzít na hory. tak co?',
        'kafe a hory. jasně, ale kdo nese termosku?',
        'upřímně jsem {dal|dala} like kvůli Bobovi. ale ty taky ujdeš 😄',
        'Krkonoše? tak to bys {mohla být moje horská průvodkyně|mohl být můj horský průvodce}',
        'kafe na vrcholu, nebo v chatě? tohle o tobě hodně řekne',
      ],
      flirt: [
        's tebou bych {šel|šla} na hory i v listopadu 😏',
        'kafe s výhledem, nebo kafe se mnou? nemusíš si vybírat',
        'Bobo má štěstí. chodí s tebou na hory každý víkend',
        'takový úsměv na vrcholu… teď chápu, proč tam lidi lezou',
        'hory a kafe. a kdy přidáš rande?',
        'ahoj, já jsem {ten|ta}, kdo tě vezme na nejlepší kafe na horách',
      ],
      drza: [
        'dobře, Bobo je roztomilej. ale co nabízíš ty? 😄',
        'hory, kafe, pes. zníš jako ideální člověk na rande. ověříme to?',
        'Bobo mi dal souhlas, že tě můžu pozvat na kafe',
        'jsem tu kvůli Bobovi. ty jsi jen bonus 😏',
        'Krkonoše jsou fajn. ale vsadím se, že tě vyběhnu',
        'tak co, kafe se mnou, nebo musím přesvědčit Boba?',
      ],
    },
    follow: {
      them: 'haha Bobo by tě {rád|rád} poznal 😄 a ty máš psa?',
      analysis: {
        interest: 72, redFlags: 6, initiative: { me: 50, them: 50 }, responseTime: '20 MIN',
        verdict: 'Chytilo to. Ptá se zpátky.',
        insights: ['{Odpověděla|Odpověděl} otázkou. Chce si povídat.', 'Bobo funguje. Drž se tématu.', 'Za dvě tři zprávy navrhni procházku se psem.'],
      },
      chromik: { mood: 'smich', line: 'Opener zabral. Teď hlavně nezamrzni.', tip: 'Odpověz a vrať otázku. Ať konverzace jede v obou směrech.' },
      next: 'Až si chvíli popíšete, navrhni procházku s Bobem.',
      replies: {
        chill: ['nemám, ale Bobo by mohl být můj první 😄 kolik mu je?', 'nemám. ale jsem skvělý na drbání za ušima', 'zatím ne. jaký je Bobo povahou?'],
        vtipna: ['nemám, ale jsem {ochotný|ochotná} se nechat adoptovat Bobem', 'zatím ne. ale umím aportovat, jestli to pomůže 😄', 'nemám. ale Bobo a já bychom si rozuměli, cítím to'],
        flirt: ['nemám. ale na procházku s vámi dvěma bych {šel|šla} hned', 'zatím ne. ale můžu si Boba půjčit? i s tebou', 'nemám. ale Bobo mi právě dal důvod tě poznat'],
        drza: ['nemám. ale Bobo by mě rozhodně schválil. ty taky?', 'ne. a teď mi řekni, kdy můžu Boba poznat osobně', 'nemám. ale zvu vás oba na procházku. sobota?'],
      },
    },
  },
};

// Pokračování pro ukázkovou „vlastní“ odpověď (když scénář nemá vlastní pokračování).
export const SCENARIO_IDS = ['A', 'B', 'C', 'D', 'E'];

/** Čtení tónů pro každý scénář: sady po třech. */
export function replySets(list) {
  const sets = [];
  for (let i = 0; i < list.length; i += 3) sets.push(list.slice(i, i + 3));
  return sets.length ? sets : [[]];
}

// Chromíkovy hlášky na domovské obrazovce
export const QUIPS = {
  morning: ['Dobré ráno. Nepiš nic, dokud nemáš kafe.', 'Ráno se odpovídá nejlíp. Říkám to já, koule.'],
  day: ['Hoď sem screenshot, já to rozlousknu.', 'Nevíš, co odepsat? Na to jsem tady.'],
  evening: ['Večer je čas na odvážnější odpovědi. 😏', 'Večerní chaty mají nejvíc zájmu. Statistika. Asi.'],
  night: ['Po půlnoci nic neposílej, ráno mi poděkuješ.', 'Noční směna? Tak aspoň ať to stojí za to.'],
  tap: [
    'Hej, to lechtá.',
    'Jsem z chromu, ne z gumy.',
    'Ještě jednou a začnu se točit.',
    'Ťuk ťuk. Kdo tam? Tvůj wingman.',
    'Radši mi ukaž chat, ne prst.',
    'Leštěný každé ráno. Díky za optání.',
    'Kdybych měl ruce, dal bych ti high five.',
  ],
};
