'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { SIFRANTI_INI_CATALOG, mapSifrantiParams } = require('../src/config/sifrantiIniCatalog');
const {
  authorizeSifrantiTool,
  formatSifrantiScreenContext,
  getSifrantiAiTools
} = require('../src/services/aiSifrantiTools');
const { createApp } = require('../src/app');

test('SIFRANTIINI katalog in mapSifrantiParams vsebujeta vse AI in Gemini Live parametre', () => {
  const keys = SIFRANTI_INI_CATALOG.map((r) => `${r.sekcija}:${r.kljuc}`);
  for (const expected of [
    'WEB:CHATBOT_PANEL_ENABLED',
    'AI:SIFRANTI_AI_ENABLED',
    'AI:AI_GEMINI_MODEL',
    'AI:AI_LIVE_ENABLED',
    'AI:AI_GEMINI_LIVE_MODEL',
    'AI:AI_LIVE_AUDIO_MODE',
    'AI:AI_LIVE_AUDIO_OUTPUT',
    'AI:AI_LIVE_PROACTIVE_AUDIO',
    'AI:AI_VAD_SILENCE_MS'
  ]) {
    assert.ok(keys.includes(expected), `Manjka SIFRANTIINI ključ ${expected}`);
  }

  const mapped = mapSifrantiParams((_s, _k, def) => def, 0);
  assert.equal(mapped.sifrantiAiEnabled, true);
  assert.equal(mapped.chatbotPanelEnabled, true);
  assert.equal(mapped.aiLiveEnabled, true);
  assert.equal(mapped.aiLiveAudioOutput, false);
  assert.equal(mapped.aiVadSilenceMs, 0);
});

test('authorizeSifrantiTool blokira občutljive šifrante (osebje, prioritete) in readOnly uporabnike', () => {
  const tools = getSifrantiAiTools({ sifrantiService: {} });
  const writeTool = tools.find((t) => t.name === 'shrani_zapis_sifranta');
  assert.ok(writeTool && writeTool.mode === 'confirm');

  assert.equal(
    authorizeSifrantiTool({ tool: writeTool, args: { slug: 'osebje' }, context: { user: { id: 1 } } }).ok,
    false
  );
  assert.equal(
    authorizeSifrantiTool({ tool: writeTool, args: { slug: 'prioritete' }, context: { user: { id: 1 } } }).ok,
    false
  );
  assert.equal(
    authorizeSifrantiTool({ tool: writeTool, args: { slug: 'drzave' }, context: { user: { id: 1, readOnly: true } } }).ok,
    false
  );
  assert.equal(
    authorizeSifrantiTool({ tool: writeTool, args: { slug: 'drzave' }, context: { user: { id: 1, readOnly: false } } }).ok,
    true
  );

  const lines = formatSifrantiScreenContext({ path: '/moduli/nivo4' });
  assert.ok(lines.some((l) => l.includes('NIVO4')));
});

test('Sifranti app izpostavi attachAiLive in servira /vendor/ai/ros-ai-live.js', async () => {
  const app = createApp();
  assert.equal(typeof app.attachAiLive, 'function');

  const server = http.createServer(app);
  app.attachAiLive(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const jsRes = await fetch(`http://127.0.0.1:${port}/vendor/ai/ros-ai-live.js`);
    assert.equal(jsRes.status, 200);
    const body = await jsRes.text();
    assert.ok(body.includes('RosAiLiveClient'));
  } finally {
    server.close();
  }
});
