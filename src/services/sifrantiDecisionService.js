'use strict';

/**
 * Poslovni servis za Google Gemini Decisions API v aplikaciji ROS Web Šifranti.
 *
 * Scenariji (human-in-the-loop):
 *  - Detekcija potencialnih duplikatov pri vnosu novega partnerja ali artikla (`noul`).
 *  - Semantični predlog razvrstitve novega artikla v skupino `NIVO1..NIVO3` (`choice` + `NONE`).
 *
 * Nikoli ne nadomešča SQL/INI kontekstnih filtrov (`nivo4FilterService`) ali davčnih checksumov.
 */

const { localConfig, iniService } = require('@ros/core');
const {
  noulQuestion,
  choiceQuestion,
  classifyByConfidence,
  resolveDecisionSettings,
  safeCreateDecision
} = require('@ros/ai-assistant');

function getSifrantiDecisionSettings(override = null) {
  const base = resolveDecisionSettings({
    getConfig: localConfig.loadConfig,
    getIniParams: () => iniService.getParams()
  });
  if (!override || typeof override !== 'object') return base;
  return {
    ...base,
    ...override,
    available: Boolean((override.enabled ?? base.enabled) && (override.apiKey ?? base.apiKey))
  };
}

/**
 * Primerja predlagan nov zapis (partner ali artikel NIVO4) z SQL/FTS vrnjenimi kandidati
 * in oceni verjetnost podvojitve (`noul` za vsakega kandidata v enem batch klicu).
 */
async function detectPotentialDuplicates({ entityType = 'PARTNER', candidate = {}, existing = [], settingsOverride = null, fetchImpl = null } = {}) {
  const settings = getSifrantiDecisionSettings(settingsOverride);
  const validExisting = (Array.isArray(existing) ? existing : [])
    .map((ex) => ({
      id: String(ex.id ?? ex.sifra ?? '').trim(),
      naziv: String(ex.naziv ?? '').trim(),
      extra: String(ex.extra ?? ex.davcna ?? ex.em ?? '').trim()
    }))
    .filter((ex) => ex.id && ex.naziv)
    .slice(0, 30);

  if (!candidate?.naziv || validExisting.length === 0) {
    return { ok: true, skipped: false, duplicates: [], meta: { comparedCount: 0, latencyMs: 0, model: settings.model } };
  }

  if (!settings.available) {
    return {
      ok: false,
      skipped: true,
      reason: !settings.enabled ? 'AI_DECISIONS_DISABLED' : 'API_KEY_MISSING',
      duplicates: [],
      meta: { comparedCount: 0, latencyMs: 0, model: settings.model }
    };
  }

  const questions = {};
  for (const ex of validExisting) {
    questions[`dup_${ex.id}`] = noulQuestion(
      `Ali novi zapis ${entityType} ("${candidate.naziv}") predstavlja ISTO poslovno entiteto (duplikat) kot obstoječi zapis id="${ex.id}" ("${ex.naziv}")?`,
      {
        true_description: 'Gre za isti artikel ali istega partnerja (razlika le v kraticah, vrstnem redu besed, šumnikih ali obliki podjetja d.o.o.).',
        false_description: 'Gre za različen artikel (druga velikost/okus/pakiranje) ali drugega partnerja.'
      }
    );
  }

  const dec = await safeCreateDecision({
    enabled: settings.enabled,
    apiKey: settings.apiKey,
    model: settings.model,
    input: JSON.stringify({
      context: `ROS Šifranti: zaznava potencialnih duplikatov za tip entitete ${entityType}.`,
      newRecord: candidate,
      existingCandidates: validExisting
    }),
    questions,
    timeoutMs: settings.timeoutMs,
    fetchImpl
  });

  if (!dec.ok) {
    return {
      ok: false,
      skipped: dec.skipped,
      reason: dec.reason,
      duplicates: [],
      meta: { comparedCount: 0, latencyMs: dec.latencyMs || 0, model: settings.model }
    };
  }

  const duplicates = validExisting
    .map((ex) => {
      const ans = dec.answers[`dup_${ex.id}`] || null;
      const isDuplicate = Boolean(ans?.noul ?? ans?.value);
      const confidence = Number(ans?.confidence ?? 0);
      return {
        id: ex.id,
        naziv: ex.naziv,
        isDuplicate,
        confidence,
        tier: classifyByConfidence(ans, {
          autoThreshold: settings.minConfidenceAuto,
          warnThreshold: settings.minConfidenceWarn
        })
      };
    })
    .filter((d) => d.isDuplicate && d.tier !== 'low')
    .sort((a, b) => b.confidence - a.confidence);

  return {
    ok: true,
    skipped: false,
    duplicates,
    meta: {
      comparedCount: validExisting.length,
      latencyMs: dec.latencyMs || 0,
      model: dec.model || settings.model,
      cost: dec.cost || null
    }
  };
}

/**
 * Predlaga skupino (NIVO1 / NIVO2 / NIVO3) za nov artikel na podlagi zaprtega seznama skupin.
 */
async function suggestArticleCategory({ article = {}, categories = [], settingsOverride = null, fetchImpl = null } = {}) {
  const settings = getSifrantiDecisionSettings(settingsOverride);
  const validCategories = (Array.isArray(categories) ? categories : [])
    .map((c) => ({
      id: String(c.id ?? c.sifra ?? '').trim(),
      naziv: String(c.naziv ?? '').trim()
    }))
    .filter((c) => c.id && c.naziv)
    .slice(0, 200);

  if (!article?.naziv || validCategories.length === 0) {
    return { ok: true, skipped: false, result: null, meta: { latencyMs: 0, model: settings.model } };
  }

  if (!settings.available) {
    return {
      ok: false,
      skipped: true,
      reason: !settings.enabled ? 'AI_DECISIONS_DISABLED' : 'API_KEY_MISSING',
      result: null,
      meta: { latencyMs: 0, model: settings.model }
    };
  }

  const criteria = {};
  for (const c of validCategories) {
    criteria[c.id] = `${c.id} - ${c.naziv}`;
  }
  criteria.NONE = 'Nobena od ponujenih skupin ni primerna za ta artikel.';

  const dec = await safeCreateDecision({
    enabled: settings.enabled,
    apiKey: settings.apiKey,
    model: settings.model,
    input: JSON.stringify({
      context: 'ROS Šifranti: semantična razvrstitev novega artikla v skupino NIVO1-NIVO3.',
      article
    }),
    questions: {
      category: choiceQuestion(
        `V katero skupino najbolj sodi artikel "${article.naziv}" (EM="${article.em || ''}")?`,
        criteria
      )
    },
    timeoutMs: settings.timeoutMs,
    fetchImpl
  });

  if (!dec.ok) {
    return {
      ok: false,
      skipped: dec.skipped,
      reason: dec.reason,
      result: null,
      meta: { latencyMs: dec.latencyMs || 0, model: settings.model }
    };
  }

  const ans = dec.answers.category || null;
  const suggestedId = ans?.choice || ans?.value || 'NONE';

  return {
    ok: true,
    skipped: false,
    result: {
      suggestedId,
      matched: suggestedId !== 'NONE',
      confidence: Number(ans?.confidence ?? 0),
      tier: classifyByConfidence(ans, {
        autoThreshold: settings.minConfidenceAuto,
        warnThreshold: settings.minConfidenceWarn
      })
    },
    meta: {
      latencyMs: dec.latencyMs || 0,
      model: dec.model || settings.model,
      cost: dec.cost || null
    }
  };
}

module.exports = {
  getSifrantiDecisionSettings,
  detectPotentialDuplicates,
  suggestArticleCategory
};
