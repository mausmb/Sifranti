'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { initSifrantiConfig, SIFRANTI_INI_CATALOG } = require('../src/config/bootConfig');
const rosSkupni = require('@ros/skupni');
const {
  SIFRANTI_CATEGORIES,
  ALL_SIFRANTI_DEFINITIONS,
  getSifrantBySlug,
  findSifrantByTable
} = require('../src/services/sifrantiCatalog');
const { validateNivo4BusinessRules, dolociNivo4Id, getNivo4HierarchyLocks } = require('../src/modules/nivo4/nivo4ModuleService');
const { decideTemporalAction, validateRecepturaVrstica, formatIsoDate } = require('../src/modules/recepture/receptureService');
const {
  validateCenikGl,
  validateCenikVr,
  validateCenikVrVr,
  calcVrVrTotals
} = require('../src/modules/ceniki/cenikiService');
const { createApp } = require('../src/app');

test('1. Centralni katalog šifrantov vsebuje vseh 5 kategorij in vse znane tabele (NIVO4, PARTNER, FAKTSKUPINE, CRMRAZRED, ...)', () => {
  initSifrantiConfig();
  assert.equal(SIFRANTI_CATEGORIES.length, 5);
  assert.ok(ALL_SIFRANTI_DEFINITIONS.length >= 40, `Pričakovanih >= 40 šifrantov, najdenih ${ALL_SIFRANTI_DEFINITIONS.length}`);

  const nivo4 = ALL_SIFRANTI_DEFINITIONS.find((d) => d.slug === 'nivo4');
  assert.ok(nivo4, 'NIVO4 mora biti v katalogu');
  assert.equal(nivo4.allowCreate, false, 'NIVO4 pregled mora imeti ločen vnos prek kompleksnega modula');
  assert.ok(
    Array.isArray(nivo4.rowActions) && nivo4.rowActions.some((a) => String(a.hrefTemplate).includes('/moduli/nivo4/vnos/')),
    'NIVO4 pregled mora imeti povezavo na /moduli/nivo4/vnos'
  );

  assert.ok(findSifrantByTable('PARTNER').length >= 1);
  assert.ok(findSifrantByTable('NIVO4BAR').length >= 1);
  assert.ok(findSifrantByTable('FAKTSKUPINE').length >= 1);
  assert.ok(findSifrantByTable('CRMRAZRED').length >= 1);

  assert.equal(getSifrantBySlug('nivo4')?.allowCreate, false);
  assert.equal(getSifrantBySlug('nivo4a')?.table, 'NIVO4A');
  assert.equal(getSifrantBySlug('nivo5')?.table, 'NIVO4BAR');
  assert.equal(getSifrantBySlug('neobstojec-slug'), null);
});

test('2. Kompleksni modul NIVO4 validira obvezna pravila vnosa (FormNivo4Novo + DataNivo4)', async () => {
  const bad = validateNivo4BusinessRules({ NIVO4_ID: 0, NIVO3_ID: 0, NAZIV: 'A' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 3);

  const ok = validateNivo4BusinessRules({ NIVO4_ID: 1001, NIVO3_ID: 10, NAZIV: 'Testni artikel ČŠŽ', TARIFA_ID: 1, ENOTA_MERE_ID: 1 });
  assert.equal(ok.ok, true);
  assert.equal(ok.errors.length, 0);

  // Medsebojno izključevanje SIFRA_RECEPTURE vs AKCIZA
  const bothRecAkc = validateNivo4BusinessRules({ NIVO4_ID: 1001, NIVO3_ID: 10, NAZIV: 'Test', SIFRA_RECEPTURE: 1001, AKCIZA: 1001 });
  assert.equal(bothRecAkc.ok, false);

  // PENZION_OBROK=2 ni dovoljen za recepture/akcize
  const penzRec = validateNivo4BusinessRules({ NIVO4_ID: 1001, NIVO3_ID: 10, NAZIV: 'Test', SIFRA_RECEPTURE: 1001, PENZION_OBROK: 2 });
  assert.equal(penzRec.ok, false);

  // Konsignacija zahteva PRETEZNI_DOBAVITELJ
  const kons = validateNivo4BusinessRules(
    { NIVO4_ID: 1001, NIVO3_ID: 10, NIVO2_ID: 860, NAZIV: 'Konsignacija', PRETEZNI_DOBAVITELJ: 0 },
    { rules: { nivo2Konsignacija: '10,860' } }
  );
  assert.equal(kons.ok, false);

  // Zaklenjena polja ob obstoječih transakcijah (MATE_VR / RACPOZIC)
  const txLocked = validateNivo4BusinessRules(
    { NIVO4_ID: 1001, NIVO3_ID: 10, NAZIV: 'Test', ENOTA_MERE_ID: 2, SIFRA_RECEPTURE: 0, AKCIZA: 0, PENZION_OBROK: 1 },
    { isEdit: true, hasTransactions: true, original: { ENOTA_MERE_ID: 1, SIFRA_RECEPTURE: 0, AKCIZA: 0, PENZION_OBROK: 1 } }
  );
  assert.equal(txLocked.ok, false);

  // DolociNivo4Id: pri urejanju ne-admin ne sme spreminjati šifre; Nivo4jeNivo3 vrne NIVO3_ID
  const lockedEdit = await dolociNivo4Id({ currentNivo4Id: 500, isEdit: true, isAdmin: false });
  assert.equal(lockedEdit.allowed, false);
  const jeNivo3 = await dolociNivo4Id({
    nivo3Id: 777,
    isEdit: false,
    rules: { modelKrka: false, aiNivo4Single: false, nivo4izNivo3: false, nivo4izNivo2: false, nivo4izNivo1: false, nivo4jeNivo3: true }
  });
  assert.equal(jeNivo3.nivo4Id, 777);

  // Zaklepanje hierarhije NIVO1..NIVO4 (Edit vs Insert z Nivo4izNivo3/2/1)
  assert.deepEqual(getNivo4HierarchyLocks({ isEdit: true }), { lockNivo1: true, lockNivo2: true, lockNivo3: true, lockNivo4: true });
  assert.deepEqual(getNivo4HierarchyLocks({ isEdit: false, rules: { nivo4izNivo3: true, nivo4izNivo2: false, nivo4izNivo1: false } }), { lockNivo1: true, lockNivo2: true, lockNivo3: false, lockNivo4: false });
  assert.deepEqual(getNivo4HierarchyLocks({ isEdit: false, rules: { nivo4izNivo3: false, nivo4izNivo2: true, nivo4izNivo1: false } }), { lockNivo1: true, lockNivo2: false, lockNivo3: false, lockNivo4: false });
  assert.deepEqual(getNivo4HierarchyLocks({ isEdit: false, rules: { nivo4izNivo3: false, nivo4izNivo2: false, nivo4izNivo1: true } }), { lockNivo1: false, lockNivo2: false, lockNivo3: false, lockNivo4: false });

  // Strežniška zavrnitev spremembe NIVO1..3 pri Edit
  const editChangeHierarchy = validateNivo4BusinessRules(
    { NIVO4_ID: 1001, NIVO3_ID: 99, NIVO2_ID: 20, NIVO1_ID: 1, NAZIV: 'Test' },
    { isEdit: true, original: { NIVO4_ID: 1001, NIVO3_ID: 10, NIVO2_ID: 20, NIVO1_ID: 1 } }
  );
  assert.equal(editChangeHierarchy.ok, false);
});

test('3. Express aplikacija se zažene, /health vrne 200 in /login uporablja skupni @ros/skupni zaslon', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const base = `http://127.0.0.1:${server.address().port}`;

    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'ros-web-sifranti');
    assert.ok(health.sifrantiCount >= 40);

    const loginRes = await fetch(`${base}/login`);
    assert.equal(loginRes.status, 200);
    const loginHtml = await loginRes.text();
    assert.match(loginHtml, /ROS ŠIFRANTI/);
    assert.match(loginHtml, /sifranti_tab_active/);

    const rootRes = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(rootRes.status, 302);
    assert.match(rootRes.headers.get('location') || '', /^\/(login|setup)$/);

    // /sifranti mora imeti definiran route (preusmeri na / za prijavljenega uporabnika, nikoli 404)
    const hasSifrantiRootRoute = app._router.stack.some(
      (layer) => layer.route && layer.route.path === '/sifranti' && layer.route.methods.get
    );
    assert.equal(hasSifrantiRootRoute, true, 'GET /sifranti mora biti registriran');

    // /admin/ini mora biti zaščiten s prijavo (302 -> /login ali /setup)
    const iniRes = await fetch(`${base}/admin/ini`, { redirect: 'manual' });
    assert.equal(iniRes.status, 302);
    assert.match(iniRes.headers.get('location') || '', /^\/(login|setup)$/);

    // /moduli/recepture mora biti zaščiten s prijavo (302 -> /login ali /setup)
    const recRes = await fetch(`${base}/moduli/recepture`, { redirect: 'manual' });
    assert.equal(recRes.status, 302);
    assert.match(recRes.headers.get('location') || '', /^\/(login|setup)$/);

    // /moduli/ceniki in /moduli/ceniki/aktivni morata biti zaščitena s prijavo
    const cenRes = await fetch(`${base}/moduli/ceniki`, { redirect: 'manual' });
    assert.equal(cenRes.status, 302);
    assert.match(cenRes.headers.get('location') || '', /^\/(login|setup)$/);

    const cenAktRes = await fetch(`${base}/moduli/ceniki/aktivni`, { redirect: 'manual' });
    assert.equal(cenAktRes.status, 302);
    assert.match(cenAktRes.headers.get('location') || '', /^\/(login|setup)$/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('4. Katalog SIFRANTIINI vsebuje aktivne Globals.pas parametre (NIVO4 + Recepture) in parseIniText pravilno razčleni INI', () => {
  assert.ok(SIFRANTI_INI_CATALOG.length >= 120, `Pričakovanih >= 120 INI parametrov, najdenih ${SIFRANTI_INI_CATALOG.length}`);
  const keys = new Set(SIFRANTI_INI_CATALOG.map((c) => `${c.sekcija}|${c.kljuc}`));
  assert.ok(keys.has('PRIORITETE|ŠTEVILKA PROJEKTA'));
  assert.ok(keys.has('PARAMETRI|Nivo4aAktiven'));
  assert.ok(keys.has('PARAMETRI|AliJeReceptura'));
  assert.ok(keys.has('PARAMETRI|Obdelujem recepture po FIRMAH in DATUMU'));
  assert.ok(keys.has('PARAMETRI|VRSTACENE'));
  assert.ok(keys.has('PARAMETRI|SKLADSTRM'));

  const parsed = rosSkupni.parseIniText(`
    ; komentar
    [PARAMETRI]
    Obdelujem recepture po FIRMAH in DATUMU =1
    FilterCenik='(NIVO1_ID<>1)'
    [PRIORITETE]
    ŠTEVILKA PROJEKTA=90
  `);
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[0], { sekcija: 'PARAMETRI', kljuc: 'Obdelujem recepture po FIRMAH in DATUMU', vrednost: '1' });
  assert.deepEqual(parsed[1], { sekcija: 'PARAMETRI', kljuc: 'FilterCenik', vrednost: '(NIVO1_ID<>1)' });
  assert.deepEqual(parsed[2], { sekcija: 'PRIORITETE', kljuc: 'ŠTEVILKA PROJEKTA', vrednost: '90' });
});

test('5. Modul Recepture pravilno obravnava RecepturePoCasu (verziranje, zaklepanje, soft-close) in rekurzijo', () => {
  // Rekurzija
  assert.equal(validateRecepturaVrstica({ recepturaId: 100, nivo4Id: 100, kolicina: 1 }).ok, false);
  assert.equal(validateRecepturaVrstica({ recepturaId: 100, nivo4Id: 200, kolicina: 0 }).ok, false);
  assert.equal(validateRecepturaVrstica({ recepturaId: 100, nivo4Id: 200, kolicina: 0.25 }).ok, true);

  // Klasični način (RecepturePoCasu = False)
  assert.equal(decideTemporalAction({ operation: 'delete', recepturePoCasu: false }).action, 'delete');

  // RecepturePoCasu = True: INSERT po predhodnem VELJA_DO -> +1 dan
  const ins = decideTemporalAction({
    operation: 'insert',
    recepturePoCasu: true,
    maxPrevVeljaDo: '2026-05-31',
    zaklenjenoDo: '2026-06-30'
  });
  assert.equal(ins.action, 'insert');
  assert.equal(formatIsoDate(ins.newVeljaOd), '2026-06-01');

  // RecepturePoCasu = True: UPDATE zaklenjenega zapisa -> SCD Type 2 version_split
  const updSplit = decideTemporalAction({
    operation: 'update',
    recepturePoCasu: true,
    veljaOd: '2026-01-01',
    veljaDo: null,
    zaklenjenoDo: '2026-06-30',
    changedCore: true
  });
  assert.equal(updSplit.action, 'version_split');
  assert.equal(formatIsoDate(updSplit.archiveVeljaDo), '2026-06-30');
  assert.equal(formatIsoDate(updSplit.newVeljaOd), '2026-07-01');

  // RecepturePoCasu = True: UPDATE pretečenega zapisa -> reject
  const updExpired = decideTemporalAction({
    operation: 'update',
    recepturePoCasu: true,
    veljaOd: '2025-01-01',
    veljaDo: '2025-12-31',
    zaklenjenoDo: '2026-06-30'
  });
  assert.equal(updExpired.action, 'reject');

  // RecepturePoCasu = True: DELETE zaklenjenega zapisa -> soft_close (VELJA_DO = ZAKLENJENO)
  const delClose = decideTemporalAction({
    operation: 'delete',
    recepturePoCasu: true,
    veljaOd: '2026-01-01',
    veljaDo: null,
    zaklenjenoDo: '2026-06-30'
  });
  assert.equal(delClose.action, 'soft_close');
  assert.equal(formatIsoDate(delClose.closeVeljaDo), '2026-06-30');

  // RecepturePoCasu = True: DELETE nezaklenjenega zapisa -> hard_delete
  const delHard = decideTemporalAction({
    operation: 'delete',
    recepturePoCasu: true,
    veljaOd: '2026-07-01',
    veljaDo: null,
    zaklenjenoDo: '2026-06-30'
  });
  assert.equal(delHard.action, 'hard_delete');
});

test('6. Modul Ceniki validira CENIKGL, CENIKVR, CENIKVR_VR (isti cenik, IZVOR_STRM_ID <> 0, brez rekurzije) in retrogradni DDV', () => {
  // CENIKGL validacija
  assert.equal(validateCenikGl({ STROSKOVNO_ID: 0, DATUM: '', NAZIV: '' }).valid, false);
  assert.equal(validateCenikGl({ STROSKOVNO_ID: 512200, DATUM: '2026-05-22', NAZIV: 'Kasa aktiven 2026' }).valid, true);

  // CENIKVR validacija
  assert.equal(validateCenikVr({ NIVO4_ID: 0, NAZIV: '', NAZIV_ZA_RAC: '' }).valid, false);
  assert.equal(validateCenikVr({ NIVO4_ID: 1000250022, NAZIV: 'PAKET PROPLAY', NAZIV_ZA_RAC: 'PAKET PROPLAY' }).valid, true);

  // CENIKVR_VR: prepoved rekurzije (NIVO4_ID === CENIKVRNIVO4_ID)
  const selfRec = validateCenikVrVr(
    { NIVO4_ID: 1000250022, IZVOR_STRM_ID: 10000, KOLICINA: 1 },
    { cenikVrNivo4Id: 1000250022, existsInSameCenikVr: true }
  );
  assert.equal(selfRec.valid, false);

  // CENIKVR_VR: artikel mora biti iz istega CENIKVR in ne sme biti paket (PAKET = 0 ali NULL)
  const foreignArt = validateCenikVrVr(
    { NIVO4_ID: 312010002, IZVOR_STRM_ID: 10000, KOLICINA: 1 },
    { cenikVrNivo4Id: 1000250022, existsInSameCenikVr: false }
  );
  assert.equal(foreignArt.valid, false);

  const nestedPaket = validateCenikVrVr(
    { NIVO4_ID: 312010002, IZVOR_STRM_ID: 10000, KOLICINA: 1 },
    { cenikVrNivo4Id: 1000250022, existsInSameCenikVr: true, targetIsPaket: true }
  );
  assert.equal(nestedPaket.valid, false);

  // CENIKVR_VR: Oracle ENABLE VALIDATE constraint IZVOR_STRM_ID NOT NULL AND <> 0
  const zeroStrm = validateCenikVrVr(
    { NIVO4_ID: 312010002, IZVOR_STRM_ID: 0, KOLICINA: 1 },
    { cenikVrNivo4Id: 1000250022, existsInSameCenikVr: true }
  );
  assert.equal(zeroStrm.valid, false);

  const validVrVr = validateCenikVrVr(
    { NIVO4_ID: 312010002, IZVOR_STRM_ID: 10000, KOLICINA: '1,5' },
    { cenikVrNivo4Id: 1000250022, existsInSameCenikVr: true }
  );
  assert.equal(validVrVr.valid, true);

  // Retrogradni izračun Osnova + DDV (enak primer kot na sliki DialogCenikVr: 2 x 10 EUR @ 22%)
  const calc = calcVrVrTotals([
    { KOLICINA: 1, CENA1: 10, CENA2: 0, DAVEK_PROC: 22 },
    { KOLICINA: 1, CENA1: 10, CENA2: 0, DAVEK_PROC: 22 }
  ]);
  assert.equal(calc.rows[0].OSNOVA, 8.1967);
  assert.equal(calc.rows[0].DDV, 1.8033);
  assert.equal(calc.totals.osnova, 16.3934);
  assert.equal(calc.totals.ddv, 3.6066);
  assert.equal(calc.totals.sCena1, 20);
  assert.equal(calc.totals.sCena2, 0);
});

test('7. Vse EJS predloge (Sifranti + @ros/skupni) se uspešno prevedejo brez sintaktičnih napak', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const ejs = require('ejs');

  const roots = [
    path.join(__dirname, '..', 'views'),
    rosSkupni.VIEWS_DIR
  ];

  const collectEjs = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectEjs(full));
      else if (entry.isFile() && entry.name.endsWith('.ejs')) out.push(full);
    }
    return out;
  };

  let count = 0;
  for (const root of roots) {
    for (const file of collectEjs(root)) {
      const src = fs.readFileSync(file, 'utf8');
      assert.doesNotThrow(() => ejs.compile(src, { filename: file, views: roots }), `EJS napaka v ${file}`);
      if (root === roots[0]) {
        assert.equal(
          /\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/.test(src),
          false,
          `Prepovedan brskalniški alert/confirm/prompt v ${file} — uporabi uiDialogs (data-confirm / window.uiAlert)`
        );
        // Vsaka <table> v Sifranti/views mora imeti data-grid-filter="true" (filtre po stolpcih)
        const tableTags = src.match(/<table\b[^>]*>/gi) || [];
        for (const tag of tableTags) {
          assert.match(
            tag,
            /data-grid-filter="true"/i,
            `Tabela v ${file} nima data-grid-filter="true" (obvezni filtri po vseh stolpcih): ${tag}`
          );
        }
        // Prepoved podvojenih lokalnih F2 modalov (vsi morajo uporabljati @ros/skupni sharedF2LookupModal)
        assert.equal(
          /id="(?:nivo3F2Modal|genericF2Modal)"|\blookupOpen\s*:|\bnivo4LookupOpen\s*:/.test(src),
          false,
          `Lokalni F2 modal v ${file} ni dovoljen — uporabi skupni window.rosOpenF2Lookup`
        );
      }
      count += 1;
    }
  }
  assert.ok(count >= 15, `Pričakovanih >= 15 EJS predlog, preverjenih ${count}`);
});

test('8. Levi meni (menuConfig.js) pravilno filtrira skupine glede na vlogo in prioritete uporabnika', () => {
  const { filterMenuForUser, getMenuDefinitionsForPrioritete } = require('../src/config/menuConfig');

  const adminMenu = filterMenuForUser({ isAdmin: true });
  assert.ok(adminMenu.some((g) => g.menuKey === 'mnuSetup'), 'Admin mora videti SetUp / Admin');
  assert.ok(adminMenu.some((g) => g.menuKey === 'mnuPregled' && g.items.some((i) => i.href === '/register')), 'Centralni register mora biti v levem meniju');

  const regularMenu = filterMenuForUser({ isAdmin: false, isXXL: false });
  assert.equal(regularMenu.some((g) => g.menuKey === 'mnuSetup'), false, 'Navaden uporabnik ne sme videti SetUp / Admin');

  const restrictedMenu = filterMenuForUser({ isAdmin: false, allowedMenus: ['mnuCenik'] });
  const keys = restrictedMenu.map((g) => g.menuKey);
  assert.deepEqual(keys, ['mnuPregled', 'mnuCenik']);
  assert.equal(restrictedMenu[0].items.length, 1, 'V Pregled ostane samo vedno vidna Naslovna stran');

  const defs = getMenuDefinitionsForPrioritete();
  assert.ok(defs.length >= 25, 'Seznam menuKey definicij za prioritete mora vsebovati vse skupine in postavke');
});
