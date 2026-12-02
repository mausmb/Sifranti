'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { initSifrantiConfig } = require('../src/config/bootConfig');
const {
  SIFRANTI_CATEGORIES,
  ALL_SIFRANTI_DEFINITIONS,
  findSifrantByTable
} = require('../src/services/sifrantiCatalog');
const { validateNivo4BusinessRules } = require('../src/modules/nivo4/nivo4ModuleService');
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
});

test('2. Kompleksni modul NIVO4 validira obvezna pravila vnosa', () => {
  const bad = validateNivo4BusinessRules({ NIVO4_ID: 0, NAZIV: 'A' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 2);

  const ok = validateNivo4BusinessRules({ NIVO4_ID: 1001, NAZIV: 'Testni artikel ČŠŽ', TARIFA_ID: 1, ENOTA_MERE_ID: 1 });
  assert.equal(ok.ok, true);
  assert.equal(ok.errors.length, 0);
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
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
