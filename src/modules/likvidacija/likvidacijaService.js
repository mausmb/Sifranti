'use strict';

const { dbManager, queryRunner, seqService, kronologijaService } = require('@ros/core');

// ---------------------------------------------------------------------------
// Konstante in izbirni seznami (iz DataVzorci.pas, FormVzorci.pas, DialogVzorci.dfm)
// ---------------------------------------------------------------------------

const PROJEKT_OPTIONS = [
  { value: '1', label: '1 — Nabava (prejete fakture)' },
  { value: '2', label: '2 — Prodaja' }
];

const PREDZNAK_OPTIONS = [
  { value: '+', label: 'Plus (+)' },
  { value: '-', label: 'Minus (-)' }
];

const BRDO_OPTIONS = [
  { value: 'B', label: 'Breme (B)' },
  { value: 'D', label: 'Dobro (D)' }
];

// ---------------------------------------------------------------------------
// Pomožne funkcije za pretvorbo tipov in datumov
// ---------------------------------------------------------------------------

function toInt(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
}

function toNullableNum(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const n = Number(String(val).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function toNullableStr(val, maxLen = 240) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s) return null;
  return maxLen > 0 ? s.slice(0, maxLen) : s;
}

function toDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  const s = String(val).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const slo = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (slo) return new Date(Number(slo[3]), Number(slo[2]) - 1, Number(slo[1]));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatIsoDate(val) {
  const dt = toDateOnly(val);
  if (!dt) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatSloDate(val) {
  const dt = toDateOnly(val);
  if (!dt) return '';
  return `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()}`;
}

function formatSloDateTime(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Čiste validacijske in kontrolne funkcije (enotsko testirljive brez baze)
// ---------------------------------------------------------------------------

function normalizeVzorecPayload(payload = {}) {
  const rawProjekt = String(payload.PROJEKT_ID ?? '1').trim() || '1';
  const kontoPredznak = String(payload.KONTO_PREDZNAK || '+').trim() === '-' ? '-' : '+';
  const kontoBrdo = String(payload.KONTO_BRDO || 'D').trim().toUpperCase() === 'B' ? 'B' : 'D';
  const pkontoPredznak = String(payload.PKONTO_PREDZNAK || '-').trim() === '+' ? '+' : '-';
  const pkontoBrdo = String(payload.PKONTO_BRDO || 'B').trim().toUpperCase() === 'D' ? 'D' : 'B';

  return {
    VZOREC_AI: toNullableNum(payload.VZOREC_AI),
    VZOREC_ID: toNullableNum(payload.VZOREC_ID),
    PROJEKT_ID: rawProjekt.slice(0, 10),
    OPIS_VZORCA: toNullableStr(payload.OPIS_VZORCA, 240),
    BESEDILO1: toNullableStr(payload.BESEDILO1, 30),
    STATUS: payload.STATUS === undefined || payload.STATUS === null || String(payload.STATUS).trim() === ''
      ? 1
      : toInt(payload.STATUS, 1),
    KLJUC1_ID: toNullableNum(payload.KLJUC1_ID),
    KLJUC2_ID: toNullableNum(payload.KLJUC2_ID),
    KLJUC3_ID: toNullableNum(payload.KLJUC3_ID),
    KLJUC4_ID: toNullableNum(payload.KLJUC4_ID),
    KLJUC5_ID: toNullableStr(payload.KLJUC5_ID, 30),
    KLJUC6_ID: toNullableStr(payload.KLJUC6_ID, 30),
    KLJUC7_ID: toNullableStr(payload.KLJUC7_ID, 30),
    KLJUC8_ID: toNullableStr(payload.KLJUC8_ID, 30),
    DO_KLJUC1_ID: toNullableNum(payload.DO_KLJUC1_ID),
    DO_KLJUC2_ID: toNullableNum(payload.DO_KLJUC2_ID),
    DO_KLJUC3_ID: toNullableNum(payload.DO_KLJUC3_ID),
    DO_KLJUC4_ID: toNullableNum(payload.DO_KLJUC4_ID),
    DO_KLJUC5_ID: toNullableStr(payload.DO_KLJUC5_ID, 30),
    DO_KLJUC6_ID: toNullableStr(payload.DO_KLJUC6_ID, 30),
    DO_KLJUC7_ID: toNullableStr(payload.DO_KLJUC7_ID, 30),
    DO_KLJUC8_ID: toNullableStr(payload.DO_KLJUC8_ID, 30),
    KONTO_ID: toNullableStr(payload.KONTO_ID, 10),
    KONTO_PREDZNAK: kontoPredznak,
    KONTO_BRDO: kontoBrdo,
    PKONTO_ID: toNullableStr(payload.PKONTO_ID, 10),
    PKONTO_PREDZNAK: pkontoPredznak,
    PKONTO_BRDO: pkontoBrdo,
    DATUM: toDateOnly(payload.DATUM) || new Date()
  };
}

/**
 * Validacija vzorca likvidacije (DataVzorci.pas / DialogVzorci.dfm).
 */
function validateVzorec(payload = {}) {
  const errors = [];
  const rawProjekt = String(payload.PROJEKT_ID ?? '').trim();
  const opisRaw = String(payload.OPIS_VZORCA ?? '').trim();
  const besediloRaw = String(payload.BESEDILO1 ?? '').trim();
  const kontoRaw = String(payload.KONTO_ID ?? '').trim();
  const pkontoRaw = String(payload.PKONTO_ID ?? '').trim();
  const kontoPredznak = String(payload.KONTO_PREDZNAK || '+').trim();
  const pkontoPredznak = String(payload.PKONTO_PREDZNAK || '-').trim();
  const kontoBrdo = String(payload.KONTO_BRDO || 'D').trim().toUpperCase();
  const pkontoBrdo = String(payload.PKONTO_BRDO || 'B').trim().toUpperCase();

  if (!rawProjekt) {
    errors.push('Projekt ID (PROJEKT_ID) je obvezen.');
  } else if (!/^\d{1,4}$/.test(rawProjekt)) {
    errors.push('Projekt ID mora biti številka projekta (1–99).');
  }

  if (!kontoRaw && !pkontoRaw) {
    errors.push('Vnesti morate vsaj Konto ID ali Proti konto ID.');
  }
  if (kontoRaw.length > 10) {
    errors.push('Konto ID sme imeti največ 10 znakov.');
  }
  if (pkontoRaw.length > 10) {
    errors.push('Proti konto ID sme imeti največ 10 znakov.');
  }
  if (opisRaw.length > 240) {
    errors.push('Opis vzorca sme imeti največ 240 znakov.');
  }
  if (besediloRaw.length > 30) {
    errors.push('Komentar / besedilo knjižbe (BESEDILO1) sme imeti največ 30 znakov.');
  }
  if (!['+', '-'].includes(kontoPredznak)) {
    errors.push('Predznak konta mora biti + ali -.');
  }
  if (!['+', '-'].includes(pkontoPredznak)) {
    errors.push('Predznak protikonta mora biti + ali -.');
  }
  if (!['B', 'D'].includes(kontoBrdo)) {
    errors.push('Breme/Dobro konta mora biti B ali D.');
  }
  if (!['B', 'D'].includes(pkontoBrdo)) {
    errors.push('Breme/Dobro protikonta mora biti B ali D.');
  }

  // Kontrola intervalov OD..DO za numerične ključe 1..4
  for (let i = 1; i <= 4; i++) {
    const odVal = toNullableNum(payload[`KLJUC${i}_ID`]);
    const doVal = toNullableNum(payload[`DO_KLJUC${i}_ID`]);
    if (odVal !== null && doVal !== null && doVal < odVal) {
      errors.push(`Do Ključ ${i} (${doVal}) ne sme biti manjši od Ključ ${i} (${odVal}).`);
    }
  }

  return { valid: errors.length === 0, ok: errors.length === 0, errors };
}

/**
 * Čista funkcija za kontrolo prekrivanja ključev vzorcev znotraj istega projekta
 * (port SQL logike FormVzorci.btnKontrolaClick / sqlKontrola — varno tudi za znakovne KLJUC5..8).
 */
function findVzorciOverlaps(rows = []) {
  const normNum = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
  const normStr = (v) => (v === null || v === undefined || String(v).trim() === '' ? '0' : String(v).trim());

  const betweenNum = (val, low, high) => val >= low && val <= high;
  const betweenStr = (val, low, high) => val >= low && val <= high;

  const overlaps = [];
  const seen = new Set();

  for (const b of rows) {
    for (const j of rows) {
      if (Number(b.VZOREC_AI) === Number(j.VZOREC_AI)) continue;
      if (String(b.PROJEKT_ID || '1').trim() !== String(j.PROJEKT_ID || '1').trim()) continue;

      const jLowNum = (k) => normNum(j[`KLJUC${k}_ID`]);
      const jHighNum = (k) => (j[`DO_KLJUC${k}_ID`] !== null && j[`DO_KLJUC${k}_ID`] !== undefined && j[`DO_KLJUC${k}_ID`] !== ''
        ? normNum(j[`DO_KLJUC${k}_ID`])
        : jLowNum(k));
      const jLowStr = (k) => normStr(j[`KLJUC${k}_ID`]);
      const jHighStr = (k) => (j[`DO_KLJUC${k}_ID`] !== null && j[`DO_KLJUC${k}_ID`] !== undefined && String(j[`DO_KLJUC${k}_ID`]).trim() !== ''
        ? normStr(j[`DO_KLJUC${k}_ID`])
        : jLowStr(k));

      const startInside =
        [1, 2, 3, 4].every((k) => betweenNum(normNum(b[`KLJUC${k}_ID`]), jLowNum(k), jHighNum(k))) &&
        [5, 6, 7, 8].every((k) => betweenStr(normStr(b[`KLJUC${k}_ID`]), jLowStr(k), jHighStr(k)));

      const endInside =
        [1, 2, 3, 4].every((k) => betweenNum(normNum(b[`DO_KLJUC${k}_ID`]), jLowNum(k), jHighNum(k))) &&
        [5, 6, 7, 8].every((k) => betweenStr(normStr(b[`DO_KLJUC${k}_ID`]), jLowStr(k), jHighStr(k)));

      if (startInside || endInside) {
        const a1 = b.VZOREC_ID ?? b.VZOREC_AI;
        const a2 = j.VZOREC_ID ?? j.VZOREC_AI;
        const pairKey = `${a1}->${a2}`;
        if (!seen.has(pairKey)) {
          seen.add(pairKey);
          overlaps.push({ A1: a1, A2: a2, VZOREC_AI_1: b.VZOREC_AI, VZOREC_AI_2: j.VZOREC_AI });
        }
      }
    }
  }

  return overlaps;
}

// ---------------------------------------------------------------------------
// F2 Iskalniki in šifrantske mape (TIPPARTNER iz DBRECEPC, VRSTA_PROMETA sk. 10, NIVO2, KONTI iz DBGKSK)
// ---------------------------------------------------------------------------

async function loadVzorciLookupMaps() {
  const [tipRows, vpRows, nivo2Rows, kontiRows] = await Promise.all([
    queryRunner.query(
      'SELECT TIP_PARTNER, NAZIV FROM TIPPARTNER ORDER BY TIP_PARTNER ASC',
      {},
      { db: 'DBRECEPC', skipAudit: true }
    ).catch(() => []),
    queryRunner.query(
      'SELECT VRSTA_PROMETA_ID, NAZIV, KONTO FROM VRSTA_PROMETA WHERE SKUPINA_PROMETA_ID = 10 ORDER BY VRSTA_PROMETA_ID ASC',
      {},
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => []),
    queryRunner.query(
      'SELECT NIVO2_ID, NAZIV FROM NIVO2 ORDER BY NIVO2_ID ASC',
      {},
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => []),
    queryRunner.query(
      'SELECT KONTO_ID, NAZIV_KONTO FROM KONTI',
      {},
      { db: 'DBGKSK', skipAudit: true }
    ).catch(() => [])
  ]);

  const tipMap = new Map(tipRows.map((r) => [Number(r.TIP_PARTNER), String(r.NAZIV || '').trim()]));
  const vpMap = new Map(vpRows.map((r) => [Number(r.VRSTA_PROMETA_ID), String(r.NAZIV || '').trim()]));
  const nivo2Map = new Map(nivo2Rows.map((r) => [Number(r.NIVO2_ID), String(r.NAZIV || '').trim()]));
  const kontiMap = new Map(kontiRows.map((r) => [String(r.KONTO_ID || '').trim(), String(r.NAZIV_KONTO || '').trim()]));

  return { tipMap, vpMap, nivo2Map, kontiMap };
}

async function searchTipPartnerLookup(q = '', { vzorciOnly = true, limit = 60 } = {}) {
  const dialect = dbManager.getActiveDialect();
  const cv = (e, len = 80) => dialect.castVarchar(e, len);
  const cleanQ = String(q || '').trim();
  const where = [];
  const binds = {};

  if (vzorciOnly) {
    // DialogVzorci.FormShow -> dmTipPartner.PostaviTipZaVzorce: TIP_PARTNER >= 9
    where.push('TIP_PARTNER >= 9');
  }
  if (cleanQ) {
    binds.qLike = `%${cleanQ}%`;
    where.push(`(${cv('TIP_PARTNER', 30)} LIKE :qLike OR UPPER(${cv('NAZIV', 120)}) LIKE UPPER(:qLike))`);
  }

  const baseSql = `
    SELECT TIP_PARTNER AS ID, NAZIV, COALESCE(OPOMBA, '') AS EXTRA
    FROM TIPPARTNER
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY TIP_PARTNER ASC
  `;
  return queryRunner.query(dialect.limitQuery(baseSql, limit), binds, { db: 'DBRECEPC', skipAudit: true });
}

async function searchVrstaPrometaLookup(q = '', { skupinaId = 10, limit = 80 } = {}) {
  const dialect = dbManager.getActiveDialect();
  const cv = (e, len = 80) => dialect.castVarchar(e, len);
  const cleanQ = String(q || '').trim();
  const binds = { skupinaId: toInt(skupinaId, 10) };
  const where = ['SKUPINA_PROMETA_ID = :skupinaId'];

  if (cleanQ) {
    binds.qLike = `%${cleanQ}%`;
    where.push(
      `(${cv('VRSTA_PROMETA_ID', 30)} LIKE :qLike` +
      ` OR UPPER(${cv('NAZIV', 120)}) LIKE UPPER(:qLike)` +
      ` OR UPPER(${cv("COALESCE(KONTO, '')", 30)}) LIKE UPPER(:qLike))`
    );
  }

  const baseSql = `
    SELECT VRSTA_PROMETA_ID AS ID, NAZIV, COALESCE(KONTO, '') AS EXTRA
    FROM VRSTA_PROMETA
    WHERE ${where.join(' AND ')}
    ORDER BY VRSTA_PROMETA_ID ASC
  `;
  return queryRunner.query(dialect.limitQuery(baseSql, limit), binds, { db: 'GASTRO', skipAudit: true });
}

// ---------------------------------------------------------------------------
// Branje, shranjevanje, kopiranje in brisanje VZORCI (GASTRO)
// ---------------------------------------------------------------------------

function decorateVzorecRow(r, maps) {
  const kljuc1 = r.KLJUC1_ID !== null && r.KLJUC1_ID !== undefined ? Number(r.KLJUC1_ID) : null;
  const kljuc2 = r.KLJUC2_ID !== null && r.KLJUC2_ID !== undefined ? Number(r.KLJUC2_ID) : null;
  const kljuc3 = r.KLJUC3_ID !== null && r.KLJUC3_ID !== undefined ? Number(r.KLJUC3_ID) : null;
  const doKljuc3 = r.DO_KLJUC3_ID !== null && r.DO_KLJUC3_ID !== undefined ? Number(r.DO_KLJUC3_ID) : null;
  const kontoId = String(r.KONTO_ID ?? '').trim();
  const pkontoId = String(r.PKONTO_ID ?? '').trim();

  return {
    ...r,
    PROJEKT_ID: String(r.PROJEKT_ID ?? '1').trim() || '1',
    KONTO_ID: kontoId,
    PKONTO_ID: pkontoId,
    KONTO_PREDZNAK: String(r.KONTO_PREDZNAK || '+').trim() || '+',
    KONTO_BRDO: String(r.KONTO_BRDO || 'D').trim().toUpperCase() || 'D',
    PKONTO_PREDZNAK: String(r.PKONTO_PREDZNAK || '-').trim() || '-',
    PKONTO_BRDO: String(r.PKONTO_BRDO || 'B').trim().toUpperCase() || 'B',
    KLJUC1_NAZIV: kljuc1 !== null ? (maps.tipMap.get(kljuc1) || '') : '',
    KLJUC2_NAZIV: kljuc2 !== null ? (maps.vpMap.get(kljuc2) || '') : '',
    KLJUC3_NAZIV: kljuc3 !== null ? (maps.nivo2Map.get(kljuc3) || '') : '',
    DO_KLJUC3_NAZIV: doKljuc3 !== null ? (maps.nivo2Map.get(doKljuc3) || '') : '',
    KONTO_NAZIV: kontoId ? (maps.kontiMap.get(kontoId) || '') : '',
    PKONTO_NAZIV: pkontoId ? (maps.kontiMap.get(pkontoId) || '') : '',
    DATUM_ISO: formatIsoDate(r.DATUM),
    DATUM_SLO: formatSloDate(r.DATUM)
  };
}

async function listVzorci({ projektId = '1', q = '', limit = 2000 } = {}) {
  const dialect = dbManager.getActiveDialect();
  const cleanProjekt = String(projektId ?? '1').trim() || '1';
  const binds = {};
  const where = ['1=1'];

  if (cleanProjekt !== 'VSI' && cleanProjekt !== '*') {
    binds.projektId = cleanProjekt;
    where.push(`LTRIM(RTRIM(${dialect.castVarchar('V.PROJEKT_ID', 20)})) = :projektId`);
  }

  const baseSql = `
    SELECT
      V.VZOREC_AI, V.VZOREC_ID, V.PROJEKT_ID,
      V.KLJUC1_ID, V.KLJUC2_ID, V.KLJUC3_ID, V.KLJUC4_ID,
      V.KLJUC5_ID, V.KLJUC6_ID, V.KLJUC7_ID, V.KLJUC8_ID,
      V.DO_KLJUC1_ID, V.DO_KLJUC2_ID, V.DO_KLJUC3_ID, V.DO_KLJUC4_ID,
      V.DO_KLJUC5_ID, V.DO_KLJUC6_ID, V.DO_KLJUC7_ID, V.DO_KLJUC8_ID,
      V.KONTO_ID, V.KONTO_PREDZNAK, V.KONTO_BRDO,
      V.PKONTO_ID, V.PKONTO_PREDZNAK, V.PKONTO_BRDO,
      V.DATUM, V.STATUS, V.BESEDILO1, V.OPIS_VZORCA
    FROM VZORCI V
    WHERE ${where.join(' AND ')}
    ORDER BY V.VZOREC_AI ASC
  `;

  const [rawRows, maps] = await Promise.all([
    queryRunner.query(dialect.limitQuery(baseSql, limit), binds, { db: 'GASTRO' }),
    loadVzorciLookupMaps()
  ]);

  let decorated = rawRows.map((r) => decorateVzorecRow(r, maps));

  const cleanQ = String(q || '').trim().toUpperCase();
  if (cleanQ) {
    decorated = decorated.filter((r) => {
      const hay = [
        r.VZOREC_AI,
        r.VZOREC_ID,
        r.PROJEKT_ID,
        r.KLJUC1_ID,
        r.KLJUC1_NAZIV,
        r.KLJUC2_ID,
        r.KLJUC2_NAZIV,
        r.KLJUC3_ID,
        r.KLJUC3_NAZIV,
        r.DO_KLJUC3_ID,
        r.DO_KLJUC3_NAZIV,
        r.KONTO_ID,
        r.KONTO_NAZIV,
        r.PKONTO_ID,
        r.PKONTO_NAZIV,
        r.BESEDILO1,
        r.OPIS_VZORCA
      ]
        .map((v) => String(v ?? '').toUpperCase())
        .join(' | ');
      return hay.includes(cleanQ);
    });
  }

  return decorated;
}

async function getNextVzorecAi() {
  const maxRow = await queryRunner.queryOne(
    'SELECT COALESCE(MAX(VZOREC_AI), 0) AS MAX_AI FROM VZORCI',
    {},
    { db: 'GASTRO' }
  ).catch(() => ({ MAX_AI: 0 }));
  const maxExisting = toInt(maxRow?.MAX_AI, 0);

  try {
    let seqVal = toInt(await seqService.getNextVal('VZOREC_AI', { db: 'GASTRO', tableSeq: true }), 0);
    if (seqVal > maxExisting) {
      return seqVal;
    }
    // Če je števec VZOREC_AI v bazi zaostajal za dejanskim MAX(VZOREC_AI), poravnamo naprej
    const aligned = maxExisting + 1;
    await queryRunner.execute('UPDATE VZOREC_AI SET AI = :aligned', { aligned }, { db: 'GASTRO' }).catch(() => {});
    return aligned;
  } catch (_) {
    return maxExisting + 1;
  }
}

async function logVzorciKronologija(opis, user) {
  try {
    await kronologijaService.logKronologija({
      osebaId: toInt(user?.osebaId || user?.id, 0),
      opis: `[VZORCI] ${opis}`,
      force: true
    });
  } catch (_) {}
}

async function saveVzorec(payload = {}, user = null) {
  const check = validateVzorec(payload);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }

  const norm = normalizeVzorecPayload(payload);
  const origAi = toInt(payload._origVzorecAi, 0);
  const isEdit = origAi > 0;
  const osebaId = toInt(user?.osebaId || user?.id, 0);

  if (isEdit) {
    const beforeRow = await queryRunner.queryOne(
      'SELECT * FROM VZORCI WHERE VZOREC_AI = :origAi',
      { origAi },
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => null);

    if (!beforeRow) {
      return { ok: false, errors: [`Vzorec [${origAi}] ne obstaja.`] };
    }

    const vzorecId = norm.VZOREC_ID !== null ? norm.VZOREC_ID : (beforeRow.VZOREC_ID ?? origAi);

    await queryRunner.execute(
      `UPDATE VZORCI
       SET VZOREC_ID = :VZOREC_ID,
           PROJEKT_ID = :PROJEKT_ID,
           OPIS_VZORCA = :OPIS_VZORCA,
           BESEDILO1 = :BESEDILO1,
           STATUS = :STATUS,
           KLJUC1_ID = :KLJUC1_ID,
           KLJUC2_ID = :KLJUC2_ID,
           KLJUC3_ID = :KLJUC3_ID,
           KLJUC4_ID = :KLJUC4_ID,
           KLJUC5_ID = :KLJUC5_ID,
           KLJUC6_ID = :KLJUC6_ID,
           KLJUC7_ID = :KLJUC7_ID,
           KLJUC8_ID = :KLJUC8_ID,
           DO_KLJUC1_ID = :DO_KLJUC1_ID,
           DO_KLJUC2_ID = :DO_KLJUC2_ID,
           DO_KLJUC3_ID = :DO_KLJUC3_ID,
           DO_KLJUC4_ID = :DO_KLJUC4_ID,
           DO_KLJUC5_ID = :DO_KLJUC5_ID,
           DO_KLJUC6_ID = :DO_KLJUC6_ID,
           DO_KLJUC7_ID = :DO_KLJUC7_ID,
           DO_KLJUC8_ID = :DO_KLJUC8_ID,
           KONTO_ID = :KONTO_ID,
           KONTO_PREDZNAK = :KONTO_PREDZNAK,
           KONTO_BRDO = :KONTO_BRDO,
           PKONTO_ID = :PKONTO_ID,
           PKONTO_PREDZNAK = :PKONTO_PREDZNAK,
           PKONTO_BRDO = :PKONTO_BRDO,
           DATUM = :DATUM
       WHERE VZOREC_AI = :origAi`,
      {
        ...norm,
        VZOREC_ID: vzorecId,
        origAi
      },
      { db: 'GASTRO' }
    );

    await kronologijaService.logDetailedDiff({
      osebaId,
      prefix: `VZORCI EDIT #${origAi} (Projekt ${norm.PROJEKT_ID})`,
      beforeRow,
      afterRow: { ...norm, VZOREC_ID: vzorecId },
      priorityFields: ['KONTO_ID', 'PKONTO_ID', 'KLJUC1_ID', 'KLJUC2_ID', 'KLJUC3_ID', 'DO_KLJUC3_ID', 'BESEDILO1', 'OPIS_VZORCA'],
      force: true
    }).catch(() => {});

    return { ok: true, vzorecAi: origAi, projektId: norm.PROJEKT_ID };
  }

  const newAi = await getNextVzorecAi();
  const newId = norm.VZOREC_ID !== null ? norm.VZOREC_ID : newAi;

  await queryRunner.execute(
    `INSERT INTO VZORCI (
       VZOREC_AI, VZOREC_ID, PROJEKT_ID,
       KLJUC1_ID, KLJUC2_ID, KLJUC3_ID, KLJUC4_ID,
       KLJUC5_ID, KLJUC6_ID, KLJUC7_ID, KLJUC8_ID,
       DO_KLJUC1_ID, DO_KLJUC2_ID, DO_KLJUC3_ID, DO_KLJUC4_ID,
       DO_KLJUC5_ID, DO_KLJUC6_ID, DO_KLJUC7_ID, DO_KLJUC8_ID,
       KONTO_ID, KONTO_PREDZNAK, KONTO_BRDO,
       PKONTO_ID, PKONTO_PREDZNAK, PKONTO_BRDO,
       DATUM, STATUS, BESEDILO1, OPIS_VZORCA
     ) VALUES (
       :VZOREC_AI, :VZOREC_ID, :PROJEKT_ID,
       :KLJUC1_ID, :KLJUC2_ID, :KLJUC3_ID, :KLJUC4_ID,
       :KLJUC5_ID, :KLJUC6_ID, :KLJUC7_ID, :KLJUC8_ID,
       :DO_KLJUC1_ID, :DO_KLJUC2_ID, :DO_KLJUC3_ID, :DO_KLJUC4_ID,
       :DO_KLJUC5_ID, :DO_KLJUC6_ID, :DO_KLJUC7_ID, :DO_KLJUC8_ID,
       :KONTO_ID, :KONTO_PREDZNAK, :KONTO_BRDO,
       :PKONTO_ID, :PKONTO_PREDZNAK, :PKONTO_BRDO,
       :DATUM, :STATUS, :BESEDILO1, :OPIS_VZORCA
     )`,
    {
      ...norm,
      VZOREC_AI: newAi,
      VZOREC_ID: newId
    },
    { db: 'GASTRO' }
  );

  await logVzorciKronologija(
    `Nov vzorec #${newAi} (Projekt ${norm.PROJEKT_ID}, Konto=${norm.KONTO_ID || '-'}, PKonto=${norm.PKONTO_ID || '-'})`,
    user
  );

  return { ok: true, vzorecAi: newAi, projektId: norm.PROJEKT_ID };
}

/**
 * Kopiranje obstoječega vzorca v nov zapis z novim VZOREC_AI in VZOREC_ID = newAi
 * (natančen port DataVzorci.kopi_vorec).
 */
async function copyVzorec(sourceVzorecAi, user = null) {
  const srcAi = toInt(sourceVzorecAi, 0);
  if (srcAi <= 0) {
    return { ok: false, errors: ['Izvorni vzorec ni določen.'] };
  }

  const src = await queryRunner.queryOne(
    'SELECT * FROM VZORCI WHERE VZOREC_AI = :srcAi',
    { srcAi },
    { db: 'GASTRO' }
  );
  if (!src) {
    return { ok: false, errors: [`Vzorec [${srcAi}] ne obstaja.`] };
  }

  const newAi = await getNextVzorecAi();
  const norm = normalizeVzorecPayload(src);

  await queryRunner.execute(
    `INSERT INTO VZORCI (
       VZOREC_AI, VZOREC_ID, PROJEKT_ID,
       KLJUC1_ID, KLJUC2_ID, KLJUC3_ID, KLJUC4_ID,
       KLJUC5_ID, KLJUC6_ID, KLJUC7_ID, KLJUC8_ID,
       DO_KLJUC1_ID, DO_KLJUC2_ID, DO_KLJUC3_ID, DO_KLJUC4_ID,
       DO_KLJUC5_ID, DO_KLJUC6_ID, DO_KLJUC7_ID, DO_KLJUC8_ID,
       KONTO_ID, KONTO_PREDZNAK, KONTO_BRDO,
       PKONTO_ID, PKONTO_PREDZNAK, PKONTO_BRDO,
       DATUM, STATUS, BESEDILO1, OPIS_VZORCA
     ) VALUES (
       :VZOREC_AI, :VZOREC_ID, :PROJEKT_ID,
       :KLJUC1_ID, :KLJUC2_ID, :KLJUC3_ID, :KLJUC4_ID,
       :KLJUC5_ID, :KLJUC6_ID, :KLJUC7_ID, :KLJUC8_ID,
       :DO_KLJUC1_ID, :DO_KLJUC2_ID, :DO_KLJUC3_ID, :DO_KLJUC4_ID,
       :DO_KLJUC5_ID, :DO_KLJUC6_ID, :DO_KLJUC7_ID, :DO_KLJUC8_ID,
       :KONTO_ID, :KONTO_PREDZNAK, :KONTO_BRDO,
       :PKONTO_ID, :PKONTO_PREDZNAK, :PKONTO_BRDO,
       :DATUM, :STATUS, :BESEDILO1, :OPIS_VZORCA
     )`,
    {
      ...norm,
      VZOREC_AI: newAi,
      VZOREC_ID: newAi,
      DATUM: new Date()
    },
    { db: 'GASTRO' }
  );

  await logVzorciKronologija(`Kopiran vzorec #${srcAi} -> #${newAi} (Projekt ${norm.PROJEKT_ID})`, user);
  return { ok: true, vzorecAi: newAi, projektId: norm.PROJEKT_ID };
}

async function deleteVzorec(vzorecAi, user = null) {
  const ai = toInt(vzorecAi, 0);
  if (ai <= 0) {
    return { ok: false, errors: ['Šifra vzorca (VZOREC_AI) je obvezna za brisanje.'] };
  }

  const existing = await queryRunner.queryOne(
    'SELECT VZOREC_AI, VZOREC_ID, PROJEKT_ID, KONTO_ID, PKONTO_ID, BESEDILO1 FROM VZORCI WHERE VZOREC_AI = :ai',
    { ai },
    { db: 'GASTRO' }
  );
  if (!existing) {
    return { ok: false, errors: [`Vzorec [${ai}] ne obstaja.`] };
  }

  await queryRunner.execute('DELETE FROM VZORCI WHERE VZOREC_AI = :ai', { ai }, { db: 'GASTRO' });
  await logVzorciKronologija(
    `Izbrisan vzorec #${ai} (Projekt ${existing.PROJEKT_ID || '1'}, Konto=${existing.KONTO_ID || '-'}, PKonto=${existing.PKONTO_ID || '-'})`,
    user
  );

  return { ok: true, projektId: String(existing.PROJEKT_ID ?? '1').trim() || '1' };
}

async function checkVzorciOverlaps(projektId = '1') {
  const rows = await listVzorci({ projektId, limit: 5000 });
  const overlaps = findVzorciOverlaps(rows);
  return {
    ok: overlaps.length === 0,
    overlaps,
    message: overlaps.length === 0
      ? 'Brez prekrivanja ključev — vse OK!'
      : `Najdena prekrivanja vzorcev (${overlaps.length}): ${overlaps.map((o) => `${o.A1} → ${o.A2}`).join(', ')}`
  };
}

module.exports = {
  PROJEKT_OPTIONS,
  PREDZNAK_OPTIONS,
  BRDO_OPTIONS,
  formatIsoDate,
  formatSloDate,
  formatSloDateTime,
  normalizeVzorecPayload,
  validateVzorec,
  findVzorciOverlaps,
  searchTipPartnerLookup,
  searchVrstaPrometaLookup,
  listVzorci,
  getNextVzorecAi,
  saveVzorec,
  copyVzorec,
  deleteVzorec,
  checkVzorciOverlaps
};
