'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  detectPotentialDuplicates,
  suggestArticleCategory
} = require('../src/services/sifrantiDecisionService');

test('sifrantiDecisionService.detectPotentialDuplicates najde duplikate nad pragom in filtrira nizke', async () => {
  let captured = null;
  const res = await detectPotentialDuplicates({
    entityType: 'PARTNER',
    candidate: { naziv: 'Mercator d.o.o.' },
    existing: [
      { id: '101', naziv: 'Mercator, d.o.o., Ljubljana' },
      { id: '102', naziv: 'Spar Slovenija d.o.o.' }
    ],
    settingsOverride: { enabled: true, apiKey: 'sk-test' },
    fetchImpl: async (url, opts) => {
      captured = { url, headers: opts.headers, body: JSON.parse(opts.body) };
      return {
        ok: true,
        json: async () => ({
          answers: {
            dup_101: { noul: true, confidence: 0.95 },
            dup_102: { noul: false, confidence: 0.98 }
          },
          usage: { total_input_tokens: 150, total_output_tokens: 0 }
        })
      };
    }
  });

  assert.equal(res.ok, true);
  assert.match(captured.url, /\/v1beta\/decisions/);
  assert.equal(captured.headers['x-goog-api-key'], 'sk-test');
  assert.equal(res.duplicates.length, 1);
  assert.equal(res.duplicates[0].id, '101');
  assert.equal(res.duplicates[0].tier, 'auto');
});

test('sifrantiDecisionService.suggestArticleCategory upošteva NONE in graceful fallback', async () => {
  const skipped = await suggestArticleCategory({
    article: { naziv: 'Kava Espresso 1kg', em: 'kg' },
    categories: [{ id: '1', naziv: 'Hrana' }, { id: '2', naziv: 'Pijača' }],
    settingsOverride: { enabled: false, apiKey: 'sk-test' }
  });
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.reason, 'AI_DECISIONS_DISABLED');

  const ok = await suggestArticleCategory({
    article: { naziv: 'Kava Espresso 1kg', em: 'kg' },
    categories: [{ id: '1', naziv: 'Hrana' }, { id: '2', naziv: 'Pijača' }],
    settingsOverride: { enabled: true, apiKey: 'sk-test' },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        answers: { category: { choice: '2', confidence: 0.89 } },
        usage: { total_input_tokens: 120, total_output_tokens: 0 }
      })
    })
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.result.suggestedId, '2');
  assert.equal(ok.result.matched, true);
  assert.equal(ok.result.tier, 'auto');
});
