'use strict';

const { dbManager, queryRunner, iniService, kronologijaService } = require('@ros/core');

// ---------------------------------------------------------------------------
// Splošni pretvorniki tipov in datumov
// ---------------------------------------------------------------------------

function toInt(val, def = 0) {
  if (val === undefined || val === null || val === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
}

function toNullableInt(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function toNum(val, def = 0) {
  if (val === undefined || val === null || val === '') return def;
  const n = Number(String(val).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : def;
}

function toNullableNum(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const n = Number(String(val).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function cleanStr(val, maxLen = 0) {
  const s = String(val ?? '').trim();
  if (!s) return null;
  return maxLen > 0 ? s.slice(0, maxLen) : s;
}

function cleanFlagChar(val, maxLen = 1, defaultVal = null) {
  const s = String(val ?? '').trim().toUpperCase();
  if (!s) return defaultVal;
  return s.slice(0, maxLen);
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

function formatIsoDate(d) {
  const dt = toDateOnly(d);
  if (!dt) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatSloDateTime(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return (
    `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ` +
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  );
}

async function logMobileKronologija(opis, user, tabela = 'MOBILE') {
  try {
    if (kronologijaService && typeof kronologijaService.logKronologija === 'function') {
      await kronologijaService.logKronologija({
        osebaId: toInt(user?.osebaId || user?.id, 0),
        opis: `[${tabela}] ${String(opis || '')}`.slice(0, 240),
        force: true
      });
    }
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// 1. ČISTE POMOŽNE FUNKCIJE: MOBINI JSON, DELPHI BARVE (ReturnColor), VERZIJE SQL
// ---------------------------------------------------------------------------

const MOBINI_MAX_CLOB_LEN = 500000;

/**
 * Lepo formatira poljuben JSON zapis iz CLOB polja MOBINI (2 presledka zamika).
 * Če je vrednost prazna, vrne prazen kanonični Delphi MOBINI objekt.
 * Če v bazi obstaja neveljaven JSON niz, ga vrne nespremenjenega za ročni popravek.
 */
function formatPrettyMobIniJson(rawText) {
  const txt = String(rawText ?? '').trim();
  if (!txt) {
    return JSON.stringify({ mobini: [] }, null, 2);
  }
  try {
    const parsed = JSON.parse(txt);
    return JSON.stringify(parsed, null, 2);
  } catch (_) {
    return txt;
  }
}

/**
 * Razčleni Delphi MOBINI JSON CLOB niz oblike:
 * {"mobini":[{"naziv":"...","vrednost":"...","opis":"..."}]}
 * (enakovredno FormMobIni.ReadIni / FormMobileSetup.ReadIni),
 * podpira pa tudi navaden JSON seznam [...] ali ključ-vrednost objekt {"KEY":"VAL"}.
 */
function parseMobIniJson(rawText) {
  const txt = String(rawText ?? '').trim();
  if (!txt) return [];

  try {
    const parsed = JSON.parse(txt);
    const arr = Array.isArray(parsed)
      ? parsed
      : (parsed && Array.isArray(parsed.mobini)
        ? parsed.mobini
        : (parsed && Array.isArray(parsed.MOBINI) ? parsed.MOBINI : null));

    if (Array.isArray(arr)) {
      return arr
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          naziv: String(item.naziv ?? item.NAZIV ?? '').trim().slice(0, 80),
          vrednost: String(item.vrednost ?? item.VREDNOST ?? '').slice(0, 4000),
          opis: String(item.opis ?? item.OPIS ?? '').slice(0, 2000)
        }))
        .filter((item) => item.naziv !== '' || item.vrednost !== '' || item.opis !== '');
    }

    if (parsed && typeof parsed === 'object') {
      return Object.entries(parsed)
        .map(([k, v]) => ({
          naziv: String(k || '').trim().slice(0, 80),
          vrednost: (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')).slice(0, 4000),
          opis: ''
        }))
        .filter((item) => item.naziv !== '');
    }

    return [];
  } catch (_) {
    return [];
  }
}

/**
 * Preveri, ali je surov MOBINI CLOB niz veljaven JSON objekt ali seznam.
 */
function validateMobIniJson(rawText) {
  const txt = String(rawText ?? '').trim();
  if (!txt) return { valid: true, items: [], pretty: JSON.stringify({ mobini: [] }, null, 2) };
  try {
    const parsed = JSON.parse(txt);
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'MOBINI mora biti JSON objekt {"mobini": [...]}.', items: [] };
    }
    return {
      valid: true,
      items: parseMobIniJson(txt),
      pretty: JSON.stringify(parsed, null, 2)
    };
  } catch (err) {
    return { valid: false, error: `Neveljaven JSON format MOBINI: ${err.message}`, items: [] };
  }
}

/**
 * Serializira seznam parametrov v identičen lepo formatiran (zamaknjen) Delphi JSON CLOB format
 * (FormMobIni.MobiniToJsonTextWithWriter):
 * {
 *   "mobini": [
 *     {
 *       "naziv": "...",
 *       "vrednost": "...",
 *       "opis": "..."
 *     }
 *   ]
 * }
 */
function serializeMobIniJson(items = []) {
  const list = Array.isArray(items) ? items : [];
  const normalized = list
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      naziv: String(item.naziv ?? item.NAZIV ?? '').trim().slice(0, 80),
      vrednost: String(item.vrednost ?? item.VREDNOST ?? '').slice(0, 4000),
      opis: String(item.opis ?? item.OPIS ?? '').slice(0, 2000)
    }))
    .filter((item) => item.naziv !== '');

  return JSON.stringify({ mobini: normalized }, null, 2);
}

/**
 * Odstrani ključ iz MOBINI JSON zapisa (enakovredno TfrmMobIni.BrisanjeKljuca / F7 v FormMobileSetup).
 */
function removeMobIniKey(rawText, keyName, { caseInsensitive = false } = {}) {
  const cleanKey = String(keyName ?? '').trim();
  const current = parseMobIniJson(rawText);
  if (!cleanKey) {
    return {
      removed: false,
      removedCount: 0,
      items: current,
      json: serializeMobIniJson(current)
    };
  }

  const targetCmp = caseInsensitive ? cleanKey.toUpperCase() : cleanKey;
  const remaining = [];
  let removedCount = 0;

  for (const item of current) {
    const itemCmp = caseInsensitive ? item.naziv.toUpperCase() : item.naziv;
    if (itemCmp === targetCmp) {
      removedCount += 1;
    } else {
      remaining.push(item);
    }
  }

  return {
    removed: removedCount > 0,
    removedCount,
    items: remaining,
    json: serializeMobIniJson(remaining)
  };
}

/**
 * Posodobi ali doda posamezen ključ v MOBINI JSON CLOB zapisu (ohrani vrstni red ostalih ključev).
 */
function upsertMobIniKey(rawText, { origNaziv = '', naziv = '', vrednost = '', opis = '' } = {}) {
  const cleanNaziv = String(naziv ?? '').trim().slice(0, 80);
  const cleanOrig = String(origNaziv ?? '').trim().slice(0, 80) || cleanNaziv;
  if (!cleanNaziv) {
    return { ok: false, errors: ['Naziv MOBINI ključa je obvezen.'] };
  }

  const current = parseMobIniJson(rawText);
  let found = false;
  const updated = current.map((item) => {
    if (!found && item.naziv === cleanOrig) {
      found = true;
      return {
        naziv: cleanNaziv,
        vrednost: String(vrednost ?? '').slice(0, 4000),
        opis: String(opis ?? '').slice(0, 2000)
      };
    }
    return item;
  });

  if (!found) {
    updated.push({
      naziv: cleanNaziv,
      vrednost: String(vrednost ?? '').slice(0, 4000),
      opis: String(opis ?? '').slice(0, 2000)
    });
  }

  return {
    ok: true,
    isNewKey: !found,
    items: updated,
    json: serializeMobIniJson(updated)
  };
}

/**
 * Natančen zemljevid Delphi barv iz TfrmMobileHT.ReturnColor(id: Integer): TColor
 * (FormMobileHT.pas vrstice 680–724).
 */
const HT_COLOR_MAP = {
  0: { hex: '#F1F5F9', name: 'Privzeta (clBtnFace)' },
  1: { hex: '#EEE8AA', name: '1 — PaleGoldenrod' },
  2: { hex: '#FFD700', name: '2 — Gold' },
  3: { hex: '#006400', name: '3 — DarkGreen' },
  4: { hex: '#3CB371', name: '4 — MediumSeaGreen' },
  5: { hex: '#FFFAFA', name: '5 — Snow' },
  6: { hex: '#000000', name: '6 — Black' },
  7: { hex: '#6A5ACD', name: '7 — SlateBlue' },
  8: { hex: '#4682B4', name: '8 — SteelBlue' },
  9: { hex: '#B8860B', name: '9 — DarkGoldenRod' },
  10: { hex: '#0000CD', name: '10 — MediumBlue' },
  11: { hex: '#0000CD', name: '11 — MediumBlue' },
  12: { hex: '#9932CC', name: '12 — DarkOrchid' },
  13: { hex: '#FFE4B5', name: '13 — Moccasin' },
  14: { hex: '#FAEBD7', name: '14 — AntiqueWhite' },
  15: { hex: '#4169E1', name: '15 — RoyalBlue' },
  16: { hex: '#FF7F50', name: '16 — Coral' },
  17: { hex: '#FFE4E1', name: '17 — MistyRose' },
  18: { hex: '#F1F5F9', name: '18 — Privzeta (null)' },
  19: { hex: '#A9A9A9', name: '19 — DarkGray' },
  20: { hex: '#FFC0CB', name: '20 — Pink' },
  21: { hex: '#FF0000', name: '21 — Red' },
  22: { hex: '#FA8072', name: '22 — Salmon' },
  23: { hex: '#FFEFD5', name: '23 — PapayaWhip' },
  24: { hex: '#87CEEB', name: '24 — SkyBlue' },
  25: { hex: '#FFA500', name: '25 — Orange' },
  26: { hex: '#9ACD32', name: '26 — YellowGreen' },
  27: { hex: '#2E8B57', name: '27 — SeaGreen' },
  28: { hex: '#FFFF00', name: '28 — Yellow' },
  29: { hex: '#A9A9A9', name: '29 — DarkGray' },
  30: { hex: '#FFFFFF', name: '30 — White' },
  31: { hex: '#C0C0C0', name: '31 — Silver' },
  32: { hex: '#00FF00', name: '32 — Lime' },
  33: { hex: '#FFEFD5', name: '33 — PapayaWhip' },
  34: { hex: '#6495ED', name: '34 — CornFlowerBlue' },
  35: { hex: '#87CEFA', name: '35 — LightSkyBlue' },
  36: { hex: '#6495ED', name: '36 — CornFlowerBlue' },
  37: { hex: '#A9A9A9', name: '37 — DarkGray' }
};

function isDarkHex(hexColor) {
  const h = String(hexColor || '').replace('#', '');
  if (h.length !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  // Relativna svetlost (ITU-R BT.709)
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.52;
}

/**
 * Pretvori Delphi kodo barve (1..37 iz ReturnColor ali VCL BGR TColor) v CSS #RRGGBB niz.
 */
function delphiColorToHex(id) {
  const code = toInt(id, 0);
  if (HT_COLOR_MAP[code]) {
    return HT_COLOR_MAP[code].hex;
  }
  // Če je v bazi zapisan surov 24-bitni VCL TColor (0x00BBGGRR)
  if (code > 37 && code <= 0xFFFFFF) {
    const r = code & 0xFF;
    const g = (code >> 8) & 0xFF;
    const b = (code >> 16) & 0xFF;
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
  }
  return '#F1F5F9';
}

function getHtColorMeta(id) {
  const code = toInt(id, 0);
  const hex = delphiColorToHex(code);
  const entry = HT_COLOR_MAP[code];
  return {
    id: code,
    hex,
    textHex: isDarkHex(hex) ? '#FFFFFF' : '#0F172A',
    name: entry ? entry.name : `${code} (${hex})`
  };
}

function getHtColorPalette() {
  return Object.keys(HT_COLOR_MAP)
    .map((k) => Number(k))
    .sort((a, b) => a - b)
    .map((code) => getHtColorMeta(code));
}

/**
 * Sestavi dialektno-varen SQL za pregled zadnjih nameščenih verzij APK / EXE
 * po obratih in napravah (MAID) iz KRONOLOGIJA + STR_MESTO
 * (natančen port sqlverzije / sqlverzijeMsSql iz FormMobileAktiviraj.dfm).
 */
function buildVerzijeQuery({ mode = 'apk', isOracle = true, datumOd = null } = {}) {
  const normMode = String(mode || 'apk').trim().toLowerCase() === 'exe' ? 'exe' : 'apk';
  const constapk = normMode === 'exe' ? 'EXE' : 'APK';
  const isciapk = normMode === 'exe' ? '%EXE%' : '%APK%';

  const defaultFrom = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const dtOd = toDateOnly(datumOd) || toDateOnly(defaultFrom);

  const maidExpr = isOracle
    ? `CASE WHEN INSTR(UPPER(kr.OPIS_OPERACIJE), :constapk, 1) > 2
            THEN SUBSTR(kr.OPIS_OPERACIJE, 1, INSTR(UPPER(kr.OPIS_OPERACIJE), :constapk, 1) - 2)
            ELSE kr.OPIS_OPERACIJE END`
    : `CASE WHEN CHARINDEX(:constapk, UPPER(kr.OPIS_OPERACIJE), 1) > 2
            THEN SUBSTRING(kr.OPIS_OPERACIJE, 1, CHARINDEX(:constapk, UPPER(kr.OPIS_OPERACIJE), 1) - 2)
            ELSE kr.OPIS_OPERACIJE END`;

  const sql = `
    WITH k AS (
      SELECT
        kr.KRONOLOG_AI,
        kr.OBRAT_ID,
        sm.NAZIV,
        kr.DATUM_URA,
        kr.OPIS_OPERACIJE,
        ${maidExpr} AS MAID
      FROM KRONOLOGIJA kr
      JOIN STR_MESTO sm ON kr.OBRAT_ID = sm.STR_MESTO_ID
      WHERE kr.DATUM_URA >= :datumOd
        AND UPPER(kr.OPIS_OPERACIJE) LIKE :isciapk
    ),
    k_zadnji AS (
      SELECT
        MAX(k.KRONOLOG_AI) AS MAX_KRONOLOG_AI
      FROM k
      GROUP BY k.OBRAT_ID, k.MAID
    )
    SELECT
      k.OBRAT_ID,
      k.NAZIV,
      k.DATUM_URA,
      k.OPIS_OPERACIJE,
      k.MAID
    FROM k_zadnji
    JOIN k ON k_zadnji.MAX_KRONOLOG_AI = k.KRONOLOG_AI
    ORDER BY k.OBRAT_ID ASC, k.MAID ASC
  `;

  return {
    mode: normMode,
    sql,
    params: {
      constapk,
      isciapk,
      datumOd: dtOd
    }
  };
}

// ---------------------------------------------------------------------------
// 2. MODUL 1: PRODAJNA MESTA (MOBILE_SETUP) + MIZE (MOBILE_SETUP_MIZE) + MOBINI
// ---------------------------------------------------------------------------

const MOBILE_SETUP_FIELDS = [
  'MOBILE_SETUP_ID',
  'NAZIV',
  'TOCILNICA_ID',
  'KUHINJA_ID',
  'TIPKE_POS_ID',
  'F_POS_ID',
  'F_POSLOVNI_PROSTOR_ID',
  'FISKALIZACIJA',
  'FIRMA',
  'DAVCNA_ZAFURS',
  'ZOI_LOKALNO',
  'HIS_DESTINACIJA',
  'HIS_OBRAT',
  'NAZIVPODJETJA',
  'NASLOVPODJETJA',
  'DDVPODJETJA',
  'NAZIVPRODAJNEGAMESTA',
  'NAZIVSTREGELVASJE',
  'NAZIVZAHVALA1',
  'NAZIVZAHVALA2',
  'NAZIVZAHVALA3',
  'NAZIVZAHVALA4',
  'CERTIFIKAT',
  'HTSTYLENAME',
  'HTCOLOR',
  'VNOSPOGRINJKOV',
  'OBRATPRODAJNEGAMESTA',
  'NASLOVPRODAJNEGA',
  'POPUST99',
  'POPUSTLOJALNOST',
  'KKARTICEVPLACILIH',
  'POPUSTIZPIS',
  'NFCPRIJAVA',
  'MOBINI'
];

function createDefaultMobileSetup(iniFirma = '') {
  return {
    MOBILE_SETUP_ID: '',
    NAZIV: '',
    TOCILNICA_ID: '',
    TOCILNICA_NAZIV: '',
    KUHINJA_ID: '',
    KUHINJA_NAZIV: '',
    TIPKE_POS_ID: '',
    TIPKE_POS_NAZIV: '',
    F_POS_ID: '',
    F_POSLOVNI_PROSTOR_ID: '',
    FISKALIZACIJA: 1,
    FIRMA: iniFirma || '',
    FIRMA_NAZIV: '',
    DAVCNA_ZAFURS: '',
    ZOI_LOKALNO: 'D',
    HIS_DESTINACIJA: '',
    HIS_OBRAT: '',
    NAZIVPODJETJA: '',
    NASLOVPODJETJA: '',
    DDVPODJETJA: '',
    NAZIVPRODAJNEGAMESTA: '',
    NAZIVSTREGELVASJE: '',
    NAZIVZAHVALA1: '',
    NAZIVZAHVALA2: '',
    NAZIVZAHVALA3: '',
    NAZIVZAHVALA4: '',
    CERTIFIKAT: '',
    HTSTYLENAME: '',
    HTCOLOR: '',
    VNOSPOGRINJKOV: 'N',
    OBRATPRODAJNEGAMESTA: '',
    NASLOVPRODAJNEGA: '',
    POPUST99: 'D',
    POPUSTLOJALNOST: 'N',
    KKARTICEVPLACILIH: 'D',
    POPUSTIZPIS: 'D',
    NFCPRIJAVA: 'N',
    MOBINI: JSON.stringify({ mobini: [] }, null, 2)
  };
}

function validateMobileSetup(payload = {}) {
  const errors = [];
  const parsedId = toNullableInt(payload.MOBILE_SETUP_ID);
  const naziv = String(payload.NAZIV || '').trim();
  const mobiniRaw = String(payload.MOBINI || '').trim();

  if (parsedId === null || parsedId < 0) {
    errors.push('Šifra prodajnega mesta (MOBILE_SETUP_ID) mora biti število >= 0.');
  }
  if (!naziv) errors.push('Naziv prodajnega mesta (NAZIV) je obvezen.');
  if (naziv.length > 80) errors.push('Naziv prodajnega mesta sme imeti največ 80 znakov.');

  if (mobiniRaw) {
    const chk = validateMobIniJson(mobiniRaw);
    if (!chk.valid) errors.push(chk.error);
    if (mobiniRaw.length > MOBINI_MAX_CLOB_LEN) {
      errors.push(`MOBINI JSON presega dovoljeno velikost CLOB polja (${MOBINI_MAX_CLOB_LEN} znakov).`);
    }
  }

  return { valid: errors.length === 0, errors };
}

async function listMobileSetups({ firma = '', q = '', mobiniQ = '', mobiniNotIn = false, limit = 500 } = {}) {
  const dialect = dbManager.getActiveDialect();
  const cv = (expr, len = 120) => dialect.castVarchar(expr, len);
  const params = {};
  const where = ['1=1'];

  const cleanFirma = String(firma || '').trim();
  if (cleanFirma) {
    params.firma = cleanFirma;
    where.push('MS.FIRMA = :firma');
  }

  const cleanQ = String(q || '').trim();
  if (cleanQ) {
    params.qLike = `%${cleanQ.toUpperCase()}%`;
    where.push(
      `(${cv('MS.MOBILE_SETUP_ID', 30)} LIKE :qLike` +
      ` OR UPPER(COALESCE(MS.NAZIV, '')) LIKE :qLike` +
      ` OR ${cv('MS.TOCILNICA_ID', 30)} LIKE :qLike` +
      ` OR UPPER(COALESCE(SM_TOC.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(MS.FIRMA, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(MS.NAZIVPRODAJNEGAMESTA, '')) LIKE :qLike)`
    );
  }

  const cleanMobQ = String(mobiniQ || '').trim();
  if (cleanMobQ) {
    params.mobLike = `%${cleanMobQ.toUpperCase()}%`;
    // CLOB-varno iskanje brez TO_CHAR(CLOB), ki na Oracle nad 4000 B sproži ORA-22835
    const mobUpperExpr = dialect.isOracle
      ? 'UPPER(MS.MOBINI)'
      : 'UPPER(CAST(MS.MOBINI AS NVARCHAR(MAX)))';
    if (mobiniNotIn) {
      where.push(`(MS.MOBINI IS NULL OR ${mobUpperExpr} NOT LIKE :mobLike)`);
    } else {
      where.push(`(MS.MOBINI IS NOT NULL AND ${mobUpperExpr} LIKE :mobLike)`);
    }
  }

  const baseSql = `
    SELECT
      MS.*,
      SM_TOC.NAZIV AS TOCILNICA_NAZIV,
      SM_KUH.NAZIV AS KUHINJA_NAZIV,
      SM_TIP.NAZIV AS TIPKE_POS_NAZIV,
      F.NAZIV AS FIRMA_NAZIV,
      (SELECT COUNT(*) FROM MOBILE_SETUP_MIZE M WHERE M.MOBILE_SETUP_ID = MS.MOBILE_SETUP_ID) AS MIZE_CNT
    FROM MOBILE_SETUP MS
    LEFT JOIN STR_MESTO SM_TOC ON SM_TOC.STR_MESTO_ID = MS.TOCILNICA_ID
    LEFT JOIN STR_MESTO SM_KUH ON SM_KUH.STR_MESTO_ID = MS.KUHINJA_ID
    LEFT JOIN STR_MESTO SM_TIP ON SM_TIP.STR_MESTO_ID = MS.TIPKE_POS_ID
    LEFT JOIN FIRME F ON F.FIRMA = MS.FIRMA
    WHERE ${where.join(' AND ')}
    ORDER BY MS.MOBILE_SETUP_ID ASC
  `;

  const sql = typeof dialect.limitQuery === 'function' ? dialect.limitQuery(baseSql, limit) : baseSql;
  const rows = await queryRunner.query(sql, params, { db: 'GASTRO' });
  return rows.map((r) => {
    const mobiniItems = parseMobIniJson(r.MOBINI);
    return {
      ...r,
      MIZE_CNT: toInt(r.MIZE_CNT, 0),
      MOBINI_CNT: mobiniItems.length
    };
  });
}

async function getNextMobileSetupId() {
  const row = await queryRunner.queryOne(
    'SELECT COALESCE(MAX(MOBILE_SETUP_ID), 0) AS MAXID FROM MOBILE_SETUP',
    {},
    { db: 'GASTRO' }
  );
  return toInt(row?.MAXID, 0) + 1;
}

async function getMobileSetupById(setupId) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return null;

  const row = await queryRunner.queryOne(
    `SELECT
       MS.*,
       SM_TOC.NAZIV AS TOCILNICA_NAZIV,
       SM_KUH.NAZIV AS KUHINJA_NAZIV,
       SM_TIP.NAZIV AS TIPKE_POS_NAZIV,
       F.NAZIV AS FIRMA_NAZIV
     FROM MOBILE_SETUP MS
     LEFT JOIN STR_MESTO SM_TOC ON SM_TOC.STR_MESTO_ID = MS.TOCILNICA_ID
     LEFT JOIN STR_MESTO SM_KUH ON SM_KUH.STR_MESTO_ID = MS.KUHINJA_ID
     LEFT JOIN STR_MESTO SM_TIP ON SM_TIP.STR_MESTO_ID = MS.TIPKE_POS_ID
     LEFT JOIN FIRME F ON F.FIRMA = MS.FIRMA
     WHERE MS.MOBILE_SETUP_ID = :id`,
    { id },
    { db: 'GASTRO' }
  );

  if (!row) return null;
  return {
    ...row,
    MOBINI_ITEMS: parseMobIniJson(row.MOBINI),
    MOBINI_PRETTY: formatPrettyMobIniJson(row.MOBINI)
  };
}

async function saveMobileSetup(payload = {}, user = null) {
  const check = validateMobileSetup(payload);
  if (!check.valid) return { ok: false, errors: check.errors };

  const parsedOrigId = toNullableInt(payload._origSetupId);
  const isEdit = parsedOrigId !== null && parsedOrigId >= 0;
  const origId = isEdit ? parsedOrigId : -1;
  const setupId = toInt(payload.MOBILE_SETUP_ID, 0);

  if (!isEdit || origId !== setupId) {
    const existing = await queryRunner.queryOne(
      'SELECT MOBILE_SETUP_ID FROM MOBILE_SETUP WHERE MOBILE_SETUP_ID = :setupId',
      { setupId },
      { db: 'GASTRO' }
    );
    if (existing) {
      return { ok: false, errors: [`Prodajno mesto [${setupId}] že obstaja.`] };
    }
  }

  let mobiniStr = cleanStr(payload.MOBINI, MOBINI_MAX_CLOB_LEN);
  if (mobiniStr) {
    // Kanonična lepo formatirana oblika JSON za CLOB
    mobiniStr = serializeMobIniJson(parseMobIniJson(mobiniStr)).slice(0, MOBINI_MAX_CLOB_LEN);
  }

  const values = {
    MOBILE_SETUP_ID: setupId,
    NAZIV: cleanStr(payload.NAZIV, 80),
    TOCILNICA_ID: toNullableInt(payload.TOCILNICA_ID),
    KUHINJA_ID: toNullableInt(payload.KUHINJA_ID),
    TIPKE_POS_ID: toNullableInt(payload.TIPKE_POS_ID),
    F_POS_ID: toNullableInt(payload.F_POS_ID),
    F_POSLOVNI_PROSTOR_ID: toNullableInt(payload.F_POSLOVNI_PROSTOR_ID),
    FISKALIZACIJA: toNullableInt(payload.FISKALIZACIJA),
    FIRMA: cleanStr(payload.FIRMA, 15),
    DAVCNA_ZAFURS: cleanStr(payload.DAVCNA_ZAFURS, 25),
    ZOI_LOKALNO: cleanFlagChar(payload.ZOI_LOKALNO, 1, null),
    HIS_DESTINACIJA: toNullableInt(payload.HIS_DESTINACIJA),
    HIS_OBRAT: toNullableInt(payload.HIS_OBRAT),
    NAZIVPODJETJA: cleanStr(payload.NAZIVPODJETJA, 30),
    NASLOVPODJETJA: cleanStr(payload.NASLOVPODJETJA, 30),
    DDVPODJETJA: cleanStr(payload.DDVPODJETJA, 25),
    NAZIVPRODAJNEGAMESTA: cleanStr(payload.NAZIVPRODAJNEGAMESTA, 30),
    NAZIVSTREGELVASJE: cleanStr(payload.NAZIVSTREGELVASJE, 30),
    NAZIVZAHVALA1: cleanStr(payload.NAZIVZAHVALA1, 30),
    NAZIVZAHVALA2: cleanStr(payload.NAZIVZAHVALA2, 30),
    NAZIVZAHVALA3: cleanStr(payload.NAZIVZAHVALA3, 30),
    NAZIVZAHVALA4: cleanStr(payload.NAZIVZAHVALA4, 30),
    CERTIFIKAT: cleanStr(payload.CERTIFIKAT, 25),
    HTSTYLENAME: cleanStr(payload.HTSTYLENAME, 10),
    HTCOLOR: cleanFlagChar(payload.HTCOLOR, 1, null),
    VNOSPOGRINJKOV: cleanFlagChar(payload.VNOSPOGRINJKOV, 1, null),
    OBRATPRODAJNEGAMESTA: cleanStr(payload.OBRATPRODAJNEGAMESTA, 30),
    NASLOVPRODAJNEGA: cleanStr(payload.NASLOVPRODAJNEGA, 30),
    POPUST99: cleanFlagChar(payload.POPUST99, 1, 'D'),
    POPUSTLOJALNOST: cleanFlagChar(payload.POPUSTLOJALNOST, 1, null),
    KKARTICEVPLACILIH: cleanFlagChar(payload.KKARTICEVPLACILIH, 1, null),
    POPUSTIZPIS: cleanFlagChar(payload.POPUSTIZPIS, 1, 'D'),
    NFCPRIJAVA: cleanFlagChar(payload.NFCPRIJAVA, 1, null)
  };

  if (isEdit) {
    const beforeRow = await queryRunner.queryOne(
      'SELECT * FROM MOBILE_SETUP WHERE MOBILE_SETUP_ID = :origId',
      { origId },
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => null);

    const setCols = Object.keys(values);
    const binds = { ...values, origId };
    let mobClause = '';
    if (payload._includeMobini === '1') {
      mobClause = ', MOBINI = :MOBINI';
      binds.MOBINI = mobiniStr;
    }

    await queryRunner.execute(
      `UPDATE MOBILE_SETUP
       SET ${setCols.map((c) => `${c} = :${c}`).join(', ')}${mobClause}
       WHERE MOBILE_SETUP_ID = :origId`,
      binds,
      { db: 'GASTRO' }
    );

    if (kronologijaService && typeof kronologijaService.logDetailedDiff === 'function') {
      await kronologijaService.logDetailedDiff({
        osebaId: toInt(user?.osebaId || user?.id, 0),
        prefix: `MOBILE_SETUP EDIT #${setupId} (${values.NAZIV})`,
        beforeRow,
        afterRow: values,
        priorityFields: ['NAZIV', 'TOCILNICA_ID', 'KUHINJA_ID', 'TIPKE_POS_ID', 'FIRMA', 'FISKALIZACIJA'],
        force: true
      }).catch(() => {});
    } else {
      await logMobileKronologija(`Posodobljeno prodajno mesto #${setupId} (${values.NAZIV})`, user, 'MOBILE_SETUP');
    }
  } else {
    const insertData = { ...values, MOBINI: mobiniStr || serializeMobIniJson([]) };
    const cols = MOBILE_SETUP_FIELDS;
    await queryRunner.execute(
      `INSERT INTO MOBILE_SETUP (${cols.join(', ')})
       VALUES (${cols.map((c) => `:${c}`).join(', ')})`,
      insertData,
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Novo prodajno mesto #${setupId} (${values.NAZIV})`, user, 'MOBILE_SETUP');
  }

  return { ok: true, setupId };
}

async function deleteMobileSetup(setupId, user = null) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return { ok: false, errors: ['Neveljavna šifra prodajnega mesta.'] };
  if (id === 0) return { ok: false, errors: ['Privzetega prodajnega mesta [0] ni dovoljeno izbrisati.'] };

  // Preveri vezane naprave v MOBILE
  const devCntRow = await queryRunner.queryOne(
    'SELECT COUNT(*) AS CNT FROM MOBILE WHERE MOBILE_SETUP_ID = :id',
    { id },
    { db: 'GASTRO' }
  ).catch(() => ({ CNT: 0 }));

  if (toInt(devCntRow?.CNT, 0) > 0) {
    return {
      ok: false,
      errors: [`Prodajnega mesta [${id}] ni mogoče izbrisati, ker je nanj vezanih ${toInt(devCntRow.CNT, 0)} mobilnih naprav.`]
    };
  }

  await queryRunner.execute('DELETE FROM MOBILE_SETUP_MIZE WHERE MOBILE_SETUP_ID = :id', { id }, { db: 'GASTRO' });
  await queryRunner.execute('DELETE FROM MOBILE_SETUP WHERE MOBILE_SETUP_ID = :id', { id }, { db: 'GASTRO' });
  await logMobileKronologija(`Izbrisano prodajno mesto #${id} (skupaj z mizami)`, user, 'MOBILE_SETUP');
  return { ok: true };
}

// --- Mize (GASTRO.MOBILE_SETUP_MIZE) ---

async function listSetupMize(setupId) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return [];
  return queryRunner.query(
    `SELECT MOBILE_SETUP_ID, ZAP, NAZIV, RAJON
     FROM MOBILE_SETUP_MIZE
     WHERE MOBILE_SETUP_ID = :id
     ORDER BY ZAP ASC, NAZIV ASC`,
    { id },
    { db: 'GASTRO' }
  );
}

async function saveSingleMiza(setupId, payload = {}, user = null) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return { ok: false, errors: ['Prodajno mesto ni izbrano.'] };

  const naziv = String(payload.NAZIV || '').trim().slice(0, 40);
  if (!naziv) return { ok: false, errors: ['Naziv mize je obvezen.'] };

  const rajon = toInt(payload.RAJON, 1) || 1;
  let zap = toInt(payload.ZAP, 0);
  if (zap <= 0) {
    const maxRow = await queryRunner.queryOne(
      'SELECT COALESCE(MAX(ZAP), 0) AS MAXZAP FROM MOBILE_SETUP_MIZE WHERE MOBILE_SETUP_ID = :id',
      { id },
      { db: 'GASTRO' }
    );
    zap = toInt(maxRow?.MAXZAP, 0) + 1;
  }

  const isEdit = String(payload._isEdit || '') === '1';
  if (isEdit) {
    const origZap = toInt(payload._origZap, 0);
    const origNaziv = String(payload._origNaziv || '').trim();
    await queryRunner.execute(
      `UPDATE MOBILE_SETUP_MIZE
       SET ZAP = :zap, NAZIV = :naziv, RAJON = :rajon
       WHERE MOBILE_SETUP_ID = :id
         AND ZAP = :origZap
         AND COALESCE(NAZIV, '') = :origNaziv`,
      { zap, naziv, rajon, id, origZap, origNaziv },
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Urejena miza "${naziv}" (ZAP=${zap}, Rajon=${rajon}) na PM #${id}`, user, 'MOBILE_SETUP_MIZE');
  } else {
    await queryRunner.execute(
      `INSERT INTO MOBILE_SETUP_MIZE (MOBILE_SETUP_ID, ZAP, NAZIV, RAJON)
       VALUES (:id, :zap, :naziv, :rajon)`,
      { id, zap, naziv, rajon },
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Dodana miza "${naziv}" (ZAP=${zap}, Rajon=${rajon}) na PM #${id}`, user, 'MOBILE_SETUP_MIZE');
  }

  return { ok: true };
}

async function deleteSingleMiza(setupId, payload = {}, user = null) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return { ok: false, errors: ['Prodajno mesto ni izbrano.'] };

  const zap = toInt(payload.ZAP, 0);
  const naziv = String(payload.NAZIV || '').trim();
  await queryRunner.execute(
    `DELETE FROM MOBILE_SETUP_MIZE
     WHERE MOBILE_SETUP_ID = :id
       AND ZAP = :zap
       AND COALESCE(NAZIV, '') = :naziv`,
    { id, zap, naziv },
    { db: 'GASTRO' }
  );
  await logMobileKronologija(`Izbrisana miza "${naziv}" (ZAP=${zap}) na PM #${id}`, user, 'MOBILE_SETUP_MIZE');
  return { ok: true };
}

/**
 * Paketno kreiranje miz (FormMobileMize.btnCreateMizeClick):
 * Predpona + števila Od .. Do, z opcijskim predhodnim brisanjem obstoječih miz.
 */
async function batchCreateMize(setupId, payload = {}, user = null) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return { ok: false, errors: ['Prodajno mesto ni izbrano.'] };

  const predpona = String(payload.predpona ?? 'Miza').trim().slice(0, 30);
  const od = toInt(payload.od, 0);
  const doSt = toInt(payload.do, 0);
  const rajon = toInt(payload.rajon, 1) || 1;
  const clearExisting = payload.clearExisting === '1' || payload.clearExisting === true;

  if (od <= 0 || doSt < od) {
    return { ok: false, errors: ['Neveljavno območje številčenja miz (Od mora biti >= 1 in Do >= Od).'] };
  }
  if (doSt - od + 1 > 500) {
    return { ok: false, errors: ['Naenkrat lahko ustvarite največ 500 miz.'] };
  }

  if (clearExisting) {
    await queryRunner.execute('DELETE FROM MOBILE_SETUP_MIZE WHERE MOBILE_SETUP_ID = :id', { id }, { db: 'GASTRO' });
  }

  const maxRow = await queryRunner.queryOne(
    'SELECT COALESCE(MAX(ZAP), 0) AS MAXZAP FROM MOBILE_SETUP_MIZE WHERE MOBILE_SETUP_ID = :id',
    { id },
    { db: 'GASTRO' }
  );
  let zadnji = toInt(maxRow?.MAXZAP, 0) + 1;
  let created = 0;

  for (let i = od; i <= doSt; i += 1) {
    const naziv = (predpona ? `${predpona} ${i}` : String(i)).slice(0, 40);
    await queryRunner.execute(
      `INSERT INTO MOBILE_SETUP_MIZE (MOBILE_SETUP_ID, ZAP, NAZIV, RAJON)
       VALUES (:id, :zap, :naziv, :rajon)`,
      { id, zap: zadnji, naziv, rajon },
      { db: 'GASTRO' }
    );
    zadnji += 1;
    created += 1;
  }

  await logMobileKronologija(
    `Paketno kreiranih ${created} miz (${predpona || '#'} ${od}..${doSt}${clearExisting ? ', obstoječe pobrisane' : ''}) na PM #${id}`,
    user,
    'MOBILE_SETUP_MIZE'
  );
  return { ok: true, created };
}

/**
 * Preštevilčenje zaporedja miz od 1 naprej (FormMobileMize.btnNoviSortClick).
 */
async function renumberSetupMize(setupId, user = null) {
  const id = toNullableInt(setupId);
  if (id === null || id < 0) return { ok: false, errors: ['Prodajno mesto ni izbrano.'] };

  const rows = await listSetupMize(id);
  if (!rows.length) return { ok: true, count: 0 };

  await queryRunner.execute('DELETE FROM MOBILE_SETUP_MIZE WHERE MOBILE_SETUP_ID = :id', { id }, { db: 'GASTRO' });
  let zap = 1;
  for (const r of rows) {
    await queryRunner.execute(
      `INSERT INTO MOBILE_SETUP_MIZE (MOBILE_SETUP_ID, ZAP, NAZIV, RAJON)
       VALUES (:id, :zap, :naziv, :rajon)`,
      {
        id,
        zap,
        naziv: String(r.NAZIV || '').slice(0, 40),
        rajon: toInt(r.RAJON, 1) || 1
      },
      { db: 'GASTRO' }
    );
    zap += 1;
  }

  await logMobileKronologija(`Preštevilčeno zaporedje ${rows.length} miz (1..${rows.length}) na PM #${id}`, user, 'MOBILE_SETUP_MIZE');
  return { ok: true, count: rows.length };
}

// --- MOBINI JSON za MOBILE_SETUP in za napravo MOBILE (?napravaMobini=ID) ---

async function getMobileDeviceForMobini(mobileId) {
  const id = toNullableInt(mobileId);
  if (id === null || id < 0) return null;

  const row = await queryRunner.queryOne(
    `SELECT
       M.MOBILE_ID, M.NAZIV, M.MOBILE_SETUP_ID, M.POSPRINTER_ID, M.AKTIVNOST, M.OPOMBA, M.MOBINI,
       MS.NAZIV AS SETUP_NAZIV
     FROM MOBILE M
     LEFT JOIN MOBILE_SETUP MS ON MS.MOBILE_SETUP_ID = M.MOBILE_SETUP_ID
     WHERE M.MOBILE_ID = :id`,
    { id },
    { db: 'GASTRO' }
  );
  if (!row) return null;
  return {
    ...row,
    MOBINI_ITEMS: parseMobIniJson(row.MOBINI),
    MOBINI_PRETTY: formatPrettyMobIniJson(row.MOBINI)
  };
}

function extractMobiniItemsFromPayload(payload = {}) {
  const hasRawJsonField = payload.MOBINI_JSON !== undefined && String(payload.MOBINI_JSON).trim() !== '';

  // Če je uporabnik neposredno urejal JSON polje in poslal neveljaven JSON, vrni napako
  if (hasRawJsonField) {
    const rawChk = validateMobIniJson(payload.MOBINI_JSON);
    if (!rawChk.valid) {
      return { ok: false, errors: [rawChk.error] };
    }
    if (payload._mobiniEditSource === 'json' || payload.mobini_naziv === undefined) {
      const parsed = JSON.parse(String(payload.MOBINI_JSON).trim());
      const hasStandardMobiniArr = Array.isArray(parsed) || Array.isArray(parsed?.mobini) || Array.isArray(parsed?.MOBINI);
      const formattedJson = hasStandardMobiniArr
        ? serializeMobIniJson(rawChk.items)
        : JSON.stringify(parsed, null, 2);
      return { ok: true, json: formattedJson, items: rawChk.items };
    }
  }

  // Če je poslan strukturiran seznam naziv[] / vrednost[] / opis[]
  if (payload.mobini_naziv !== undefined) {
    const nazivi = Array.isArray(payload.mobini_naziv) ? payload.mobini_naziv : [payload.mobini_naziv];
    const vrednosti = Array.isArray(payload.mobini_vrednost) ? payload.mobini_vrednost : [payload.mobini_vrednost ?? ''];
    const opisi = Array.isArray(payload.mobini_opis) ? payload.mobini_opis : [payload.mobini_opis ?? ''];
    const items = [];
    for (let i = 0; i < nazivi.length; i += 1) {
      const naziv = String(nazivi[i] ?? '').trim();
      if (!naziv) continue;
      items.push({
        naziv,
        vrednost: String(vrednosti[i] ?? ''),
        opis: String(opisi[i] ?? '')
      });
    }
    return { ok: true, json: serializeMobIniJson(items), items };
  }

  // Če je poslan surov JSON v polju MOBINI_JSON ali MOBINI (ali 0 vrstic v tabeli)
  const raw = String(payload.MOBINI_JSON ?? payload.MOBINI ?? '').trim();
  if (!raw) {
    return { ok: true, json: serializeMobIniJson([]), items: [] };
  }
  const chk = validateMobIniJson(raw);
  if (!chk.valid) {
    return { ok: false, errors: [chk.error] };
  }
  return { ok: true, json: serializeMobIniJson(chk.items), items: chk.items };
}

async function saveMobiniForTarget({ targetType = 'setup', targetId = 0, payload = {}, user = null } = {}) {
  const id = toNullableInt(targetId);
  if (id === null || id < 0) return { ok: false, errors: ['Manjka šifra zapisa za shranjevanje MOBINI.'] };

  const extracted = extractMobiniItemsFromPayload(payload);
  if (!extracted.ok) return extracted;
  if (extracted.json.length > MOBINI_MAX_CLOB_LEN) {
    return { ok: false, errors: [`MOBINI JSON je predolg (${extracted.json.length} / max ${MOBINI_MAX_CLOB_LEN} znakov).`] };
  }

  if (targetType === 'device') {
    await queryRunner.execute(
      'UPDATE MOBILE SET MOBINI = :json WHERE MOBILE_ID = :id',
      { json: extracted.json, id },
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Posodobljen MOBINI JSON za napravo #${id} (parametrov: ${extracted.items.length})`, user, 'MOBILE');
  } else {
    await queryRunner.execute(
      'UPDATE MOBILE_SETUP SET MOBINI = :json WHERE MOBILE_SETUP_ID = :id',
      { json: extracted.json, id },
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Posodobljen MOBINI JSON za prodajno mesto #${id} (parametrov: ${extracted.items.length})`, user, 'MOBILE_SETUP');
  }

  return { ok: true, count: extracted.items.length, json: extracted.json };
}

/**
 * Neposredno urejanje posamezne vrstice v MOBINI gridu / matriki z zapisom formatiranega JSON v CLOB polje MOBINI.
 */
async function saveSingleMobiniKeyForTarget({
  targetType = 'setup',
  targetId = 0,
  origNaziv = '',
  naziv = '',
  vrednost = '',
  opis = '',
  user = null
} = {}) {
  const id = toNullableInt(targetId);
  if (id === null || id < 0) return { ok: false, errors: ['Manjka šifra zapisa za posodobitev MOBINI ključa.'] };

  const currentRow = targetType === 'device'
    ? await queryRunner.queryOne('SELECT MOBINI FROM MOBILE WHERE MOBILE_ID = :id', { id }, { db: 'GASTRO' })
    : await queryRunner.queryOne('SELECT MOBINI FROM MOBILE_SETUP WHERE MOBILE_SETUP_ID = :id', { id }, { db: 'GASTRO' });

  if (!currentRow) {
    return { ok: false, errors: [`Zapis [${id}] ne obstaja.`] };
  }

  const upserted = upsertMobIniKey(currentRow.MOBINI, { origNaziv, naziv, vrednost, opis });
  if (!upserted.ok) return upserted;
  if (upserted.json.length > MOBINI_MAX_CLOB_LEN) {
    return { ok: false, errors: [`MOBINI JSON presega dovoljeno velikost (${MOBINI_MAX_CLOB_LEN} znakov).`] };
  }

  if (targetType === 'device') {
    await queryRunner.execute(
      'UPDATE MOBILE SET MOBINI = :json WHERE MOBILE_ID = :id',
      { json: upserted.json, id },
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Urejen MOBINI ključ "${naziv}"="${vrednost}" na napravi #${id}`, user, 'MOBILE');
  } else {
    await queryRunner.execute(
      'UPDATE MOBILE_SETUP SET MOBINI = :json WHERE MOBILE_SETUP_ID = :id',
      { json: upserted.json, id },
      { db: 'GASTRO' }
    );
    await logMobileKronologija(`Urejen MOBINI ključ "${naziv}"="${vrednost}" na prodajnem mestu #${id}`, user, 'MOBILE_SETUP');
  }

  return { ok: true, count: upserted.items.length, json: upserted.json };
}

/**
 * Matrični pregled vseh MOBINI parametrov čez vsa prodajna mesta
 * (FormMobileSetup.btnCreateMobiniClick + TabMobini).
 */
async function buildMobiniMatrix({ firma = '' } = {}) {
  const setups = await listMobileSetups({ firma, limit: 2000 });
  const rows = [];

  for (const s of setups) {
    const items = parseMobIniJson(s.MOBINI);
    if (!items.length) {
      rows.push({
        MOBILE_SETUP_ID: s.MOBILE_SETUP_ID,
        NAZIV: s.NAZIV || '',
        TOCILNICA_ID: s.TOCILNICA_ID ?? '',
        FIRMA: s.FIRMA || '',
        MOBINI_NAZIV: '',
        MOBINI_VREDNOST: '',
        MOBINI_OPIS: ''
      });
    } else {
      for (const it of items) {
        rows.push({
          MOBILE_SETUP_ID: s.MOBILE_SETUP_ID,
          NAZIV: s.NAZIV || '',
          TOCILNICA_ID: s.TOCILNICA_ID ?? '',
          FIRMA: s.FIRMA || '',
          MOBINI_NAZIV: it.naziv,
          MOBINI_VREDNOST: it.vrednost,
          MOBINI_OPIS: it.opis
        });
      }
    }
  }

  return rows;
}

/**
 * Paketno brisanje ključa MOBINI čez vsa prodajna mesta (ali filtrirano firmo)
 * — ekvivalent tipke F7 v FormMobileSetup.FormKeyDown.
 */
async function batchDeleteMobiniKey({ keyName = '', firma = '', user = null } = {}) {
  const cleanKey = String(keyName || '').trim();
  if (!cleanKey) return { ok: false, errors: ['Vpišite naziv ključa MOBINI za paketno brisanje.'] };

  const setups = await listMobileSetups({ firma, limit: 2000 });
  let updatedSetups = 0;
  let removedEntries = 0;

  for (const s of setups) {
    const res = removeMobIniKey(s.MOBINI, cleanKey, { caseInsensitive: false });
    if (res.removed) {
      await queryRunner.execute(
        'UPDATE MOBILE_SETUP SET MOBINI = :json WHERE MOBILE_SETUP_ID = :id',
        { json: res.json, id: s.MOBILE_SETUP_ID },
        { db: 'GASTRO' }
      );
      updatedSetups += 1;
      removedEntries += res.removedCount;
    }
  }

  await logMobileKronologija(
    `Paketno brisanje MOBINI ključa "${cleanKey}"${firma ? ` (Firma=${firma})` : ''}: posodobljenih ${updatedSetups} prodajnih mest`,
    user,
    'MOBILE_SETUP'
  );

  return { ok: true, keyName: cleanKey, updatedSetups, removedEntries };
}

// ---------------------------------------------------------------------------
// 3. MODUL 2: HITRE TIPKE (GASTRO.HITRETIPKE — FormMobileHT)
// ---------------------------------------------------------------------------

const HT_GRID_MODES = {
  '6x6': { key: '6x6', cols: 6, rows: 6, total: 36, label: 'Tipke 6×6 (36)' },
  '7x5': { key: '7x5', cols: 7, rows: 5, total: 35, label: 'Tipke 7×5 (35)' },
  '5x5': { key: '5x5', cols: 5, rows: 5, total: 25, label: 'Tipke 5×5 (25)' }
};

function resolveHtGridMode(gridParam) {
  const raw = String(gridParam || '').trim().toLowerCase();
  if (HT_GRID_MODES[raw]) return HT_GRID_MODES[raw];
  if (raw === '36') return HT_GRID_MODES['6x6'];
  if (raw === '35') return HT_GRID_MODES['7x5'];
  if (raw === '25') return HT_GRID_MODES['5x5'];

  const iniHt = toInt(iniService.getParams()?.mobileHt, 36);
  if (iniHt === 25) return HT_GRID_MODES['5x5'];
  if (iniHt === 35) return HT_GRID_MODES['7x5'];
  return HT_GRID_MODES['6x6'];
}

async function resolveDefaultHtStrmId() {
  const fromSetup = await queryRunner.queryOne(
    `SELECT TIPKE_POS_ID, TOCILNICA_ID
     FROM MOBILE_SETUP
     WHERE TIPKE_POS_ID IS NOT NULL AND TIPKE_POS_ID > 0
     ORDER BY MOBILE_SETUP_ID ASC`,
    {},
    { db: 'GASTRO' }
  ).catch(() => null);
  if (toInt(fromSetup?.TIPKE_POS_ID, 0) > 0) {
    return toInt(fromSetup.TIPKE_POS_ID, 0);
  }

  const fromHt = await queryRunner.queryOne(
    'SELECT MIN(STRM_ID) AS STRM_ID FROM HITRETIPKE WHERE STRM_ID > 0',
    {},
    { db: 'GASTRO' }
  ).catch(() => null);
  return toInt(fromHt?.STRM_ID, 0);
}

async function loadHitreTipkeState({ strmId = 0, skupinaId = 1, grid = '', onlyMobile = false } = {}) {
  const gridMode = resolveHtGridMode(grid);
  let activeStrmId = toInt(strmId, 0);
  if (activeStrmId <= 0) {
    activeStrmId = await resolveDefaultHtStrmId();
  }

  const activeSkupina = Math.max(1, toInt(skupinaId, 1));
  let strmNaziv = '';
  let allRows = [];

  if (activeStrmId > 0) {
    const strmRow = await queryRunner.queryOne(
      'SELECT STR_MESTO_ID, NAZIV FROM STR_MESTO WHERE STR_MESTO_ID = :activeStrmId',
      { activeStrmId },
      { db: 'GASTRO' }
    ).catch(() => null);
    strmNaziv = strmRow?.NAZIV || '';

    allRows = await queryRunner.query(
      `SELECT
         HT.STRM_ID, HT.SKUPINA_ID, HT.TIPKA_ID, HT.NIVO4_ID,
         HT.ENOTA_PRODAJE, HT.BARVA, HT.NAZIV, HT.MOBILE, HT.DODATEK_ID,
         N.NAZIV AS NIVO4_NAZIV
       FROM HITRETIPKE HT
       LEFT JOIN NIVO4 N ON N.NIVO4_ID = HT.NIVO4_ID
       WHERE HT.STRM_ID = :activeStrmId
       ORDER BY HT.SKUPINA_ID ASC, HT.TIPKA_ID ASC`,
      { activeStrmId },
      { db: 'GASTRO' }
    );
  }

  const decoratedRows = allRows.map((r) => {
    const colorMeta = getHtColorMeta(r.BARVA);
    const n4 = toInt(r.NIVO4_ID, 0);
    return {
      ...r,
      SKUPINA_ID: toInt(r.SKUPINA_ID, 1),
      TIPKA_ID: toInt(r.TIPKA_ID, 0),
      NIVO4_ID: n4,
      ENOTA_PRODAJE: toNum(r.ENOTA_PRODAJE, 1),
      BARVA: toInt(r.BARVA, 0),
      MOBILE: toInt(r.MOBILE, 0),
      DODATEK_ID: r.DODATEK_ID ?? '',
      COLOR_HEX: colorMeta.hex,
      COLOR_TEXT_HEX: colorMeta.textHex,
      COLOR_NAME: colorMeta.name,
      IS_GROUP_JUMP: n4 < -1,
      TARGET_GROUP: n4 < -1 ? Math.abs(n4) : null,
      IS_BACK_KEY: n4 === -1 && String(r.NAZIV || '').includes('<'),
      IS_EMPTY_KEY: n4 === -1 && !String(r.NAZIV || '').trim()
    };
  });

  // Izlušči vse obstoječe skupine (tako SKUPINA_ID kot ciljne skupine NIVO4_ID < 0)
  const groupMap = new Map();
  groupMap.set(1, { id: 1, label: 'Skupina 1 (Osnovna)', count: 0 });
  for (const r of decoratedRows) {
    if (!groupMap.has(r.SKUPINA_ID)) {
      groupMap.set(r.SKUPINA_ID, { id: r.SKUPINA_ID, label: `Skupina ${r.SKUPINA_ID}`, count: 0 });
    }
    groupMap.get(r.SKUPINA_ID).count += 1;

    if (r.NIVO4_ID < -1) {
      const targetGrp = Math.abs(r.NIVO4_ID);
      if (!groupMap.has(targetGrp)) {
        groupMap.set(targetGrp, { id: targetGrp, label: r.NAZIV || `Skupina ${targetGrp}`, count: 0 });
      } else if (r.NAZIV && groupMap.get(targetGrp).label === `Skupina ${targetGrp}`) {
        groupMap.get(targetGrp).label = `${targetGrp} — ${r.NAZIV}`;
      }
    }
  }
  if (!groupMap.has(activeSkupina)) {
    groupMap.set(activeSkupina, { id: activeSkupina, label: `Skupina ${activeSkupina}`, count: 0 });
  }
  const groups = Array.from(groupMap.values()).sort((a, b) => a.id - b.id);

  // Filtrirane vrstice za aktivno skupino (NapolniGumbe logika iz FormMobileHT.pas)
  const filteredRows = onlyMobile
    ? decoratedRows.filter((r) => r.MOBILE === 1)
    : decoratedRows;

  const groupRows = filteredRows
    .filter((r) => r.SKUPINA_ID === activeSkupina)
    .sort((a, b) => a.TIPKA_ID - b.TIPKA_ID);

  // Izračun predlaganih TIPKA_ID za prazna mesta (NapolniGumbe vrstice 513–521)
  const maxInGroup = groupRows.reduce((acc, r) => Math.max(acc, r.TIPKA_ID), 0);
  const usedTipkeSet = new Set(decoratedRows.map((r) => r.TIPKA_ID));
  let nextCandidate = maxInGroup > 0 ? maxInGroup + 1 : activeSkupina * 100;

  const allocNextFreeTipka = () => {
    while (usedTipkeSet.has(nextCandidate) || nextCandidate <= 0) {
      nextCandidate += 1;
    }
    const picked = nextCandidate;
    usedTipkeSet.add(picked);
    nextCandidate += 1;
    return picked;
  };

  const tiles = [];
  const totalSlots = gridMode.total;
  const reservePaymentSlots = groupRows.length <= totalSlots - 2;
  const usableSlots = reservePaymentSlots ? totalSlots - 2 : totalSlots;

  for (let idx = 0; idx < totalSlots; idx += 1) {
    if (reservePaymentSlots && idx === totalSlots - 2) {
      tiles.push({
        slotIndex: idx,
        isSystemShortcut: true,
        shortcutType: 'GOTOVINA',
        NAZIV: 'Gotovina',
        TIPKA_ID: 0,
        NIVO4_ID: 98989897,
        COLOR_HEX: '#CBD5E1',
        COLOR_TEXT_HEX: '#0F172A'
      });
      continue;
    }
    if (reservePaymentSlots && idx === totalSlots - 1) {
      tiles.push({
        slotIndex: idx,
        isSystemShortcut: true,
        shortcutType: 'PLACILA',
        NAZIV: 'Plačila',
        TIPKA_ID: 0,
        NIVO4_ID: 98989898,
        COLOR_HEX: '#CBD5E1',
        COLOR_TEXT_HEX: '#0F172A'
      });
      continue;
    }

    if (idx < groupRows.length && idx < usableSlots) {
      tiles.push({
        slotIndex: idx,
        isOccupied: true,
        isSystemShortcut: false,
        ...groupRows[idx]
      });
    } else {
      tiles.push({
        slotIndex: idx,
        isOccupied: false,
        isSystemShortcut: false,
        STRM_ID: activeStrmId,
        SKUPINA_ID: activeSkupina,
        TIPKA_ID: allocNextFreeTipka(),
        NIVO4_ID: '',
        NIVO4_NAZIV: '',
        NAZIV: '',
        ENOTA_PRODAJE: 1,
        BARVA: 0,
        MOBILE: 1,
        DODATEK_ID: '',
        COLOR_HEX: '#F8FAFC',
        COLOR_TEXT_HEX: '#64748B'
      });
    }
  }

  return {
    strmId: activeStrmId,
    strmNaziv,
    skupinaId: activeSkupina,
    onlyMobile: Boolean(onlyMobile),
    gridMode,
    gridModes: Object.values(HT_GRID_MODES),
    groups,
    tiles,
    groupRows,
    allRows: filteredRows,
    totalCount: decoratedRows.length,
    palette: getHtColorPalette()
  };
}

async function saveHitraTipka(payload = {}, user = null) {
  const strmId = toInt(payload.STRM_ID, 0);
  const skupinaId = toInt(payload.SKUPINA_ID, 1);
  const tipkaId = toInt(payload.TIPKA_ID, 0);
  const origTipkaId = toInt(payload._origTipkaId, 0);
  const isEdit = origTipkaId > 0;

  if (strmId <= 0) return { ok: false, errors: ['Stroškovno mesto (STRM_ID) je obvezno.'] };
  if (skupinaId <= 0) return { ok: false, errors: ['Številka skupine (SKUPINA_ID) mora biti >= 1.'] };
  if (tipkaId <= 0) return { ok: false, errors: ['Številka tipke (TIPKA_ID) mora biti > 0.'] };

  const keyType = String(payload.keyType || 'article').trim();
  let nivo4Id = toInt(payload.NIVO4_ID, 0);
  let naziv = String(payload.NAZIV ?? '').trim().slice(0, 40);

  if (keyType === 'group') {
    const targetGrp = Math.abs(toInt(payload.targetGroupId, 0) || nivo4Id);
    if (targetGrp <= 1) {
      return { ok: false, errors: ['Ciljna podskupina za skok mora biti >= 2.'] };
    }
    nivo4Id = -targetGrp;
    if (!naziv) naziv = `SKUPINA ${targetGrp}`;
  } else if (keyType === 'back') {
    nivo4Id = -1;
    if (!naziv) naziv = '<<<';
  } else if (keyType === 'empty') {
    nivo4Id = -1;
    naziv = '';
  } else {
    if (nivo4Id === 0) {
      return { ok: false, errors: ['Izberite artikel (NIVO4_ID) ali vrsto posebne tipke (Skupina / Nazaj / Prazna).'] };
    }
    if (nivo4Id > 0 && !naziv) {
      const art = await queryRunner.queryOne(
        'SELECT NAZIV_ZA_RAC, NAZIV FROM NIVO4 WHERE NIVO4_ID = :nivo4Id',
        { nivo4Id },
        { db: 'GASTRO' }
      ).catch(() => null);
      naziv = String(art?.NAZIV_ZA_RAC || art?.NAZIV || '').trim().slice(0, 40);
    }
  }

  const enotaProdaje = toNum(payload.ENOTA_PRODAJE, 1) || 1;
  const barva = toInt(payload.BARVA, 0);
  const mobile = toInt(payload.MOBILE, 1) ? 1 : 0;
  const dodatekId = toNullableNum(payload.DODATEK_ID);

  // PreveriTipko (PK = STRM_ID + TIPKA_ID)
  const conflict = await queryRunner.queryOne(
    'SELECT STRM_ID, SKUPINA_ID, TIPKA_ID, NAZIV FROM HITRETIPKE WHERE STRM_ID = :strmId AND TIPKA_ID = :tipkaId',
    { strmId, tipkaId },
    { db: 'GASTRO' }
  );

  if (conflict && (!isEdit || origTipkaId !== tipkaId)) {
    if (payload.allowOverwriteTipka !== '1') {
      return {
        ok: false,
        errors: [
          `Tipka [${tipkaId}] na STRM [${strmId}] že obstaja v skupini [${conflict.SKUPINA_ID}] (${conflict.NAZIV || 'brez naziva'}). ` +
          'Izberite prosto številko tipke ali jo uredite neposredno.'
        ]
      };
    }
  }

  if (isEdit) {
    await queryRunner.execute(
      `UPDATE HITRETIPKE
       SET SKUPINA_ID = :skupinaId,
           TIPKA_ID = :tipkaId,
           NIVO4_ID = :nivo4Id,
           ENOTA_PRODAJE = :enotaProdaje,
           BARVA = :barva,
           NAZIV = :naziv,
           MOBILE = :mobile,
           DODATEK_ID = :dodatekId
       WHERE STRM_ID = :strmId AND TIPKA_ID = :origTipkaId`,
      { skupinaId, tipkaId, nivo4Id, enotaProdaje, barva, naziv, mobile, dodatekId, strmId, origTipkaId },
      { db: 'GASTRO' }
    );
  } else if (conflict && payload.allowOverwriteTipka === '1') {
    await queryRunner.execute(
      `UPDATE HITRETIPKE
       SET SKUPINA_ID = :skupinaId,
           NIVO4_ID = :nivo4Id,
           ENOTA_PRODAJE = :enotaProdaje,
           BARVA = :barva,
           NAZIV = :naziv,
           MOBILE = :mobile,
           DODATEK_ID = :dodatekId
       WHERE STRM_ID = :strmId AND TIPKA_ID = :tipkaId`,
      { skupinaId, nivo4Id, enotaProdaje, barva, naziv, mobile, dodatekId, strmId, tipkaId },
      { db: 'GASTRO' }
    );
  } else {
    await queryRunner.execute(
      `INSERT INTO HITRETIPKE (
         STRM_ID, SKUPINA_ID, TIPKA_ID, NIVO4_ID, ENOTA_PRODAJE, BARVA, NAZIV, MOBILE, DODATEK_ID
       ) VALUES (
         :strmId, :skupinaId, :tipkaId, :nivo4Id, :enotaProdaje, :barva, :naziv, :mobile, :dodatekId
       )`,
      { strmId, skupinaId, tipkaId, nivo4Id, enotaProdaje, barva, naziv, mobile, dodatekId },
      { db: 'GASTRO' }
    );
  }

  // Če je tipka skok na skupino in je vklopljena samodejna kreacija povratne tipke "<<<" (FormMobileHT vrstice 604–614)
  if (keyType === 'group' && payload.autoCreateBackKey === '1' && nivo4Id < -1) {
    const targetGrp = Math.abs(nivo4Id);
    const existingBack = await queryRunner.queryOne(
      'SELECT TIPKA_ID FROM HITRETIPKE WHERE STRM_ID = :strmId AND SKUPINA_ID = :targetGrp AND NIVO4_ID = -1',
      { strmId, targetGrp },
      { db: 'GASTRO' }
    );
    if (!existingBack) {
      let backTipkaId = targetGrp * 100;
      // Poišči prosto številko, če je targetGrp*100 že zasedena
      for (let step = 0; step < 50; step += 1) {
        const taken = await queryRunner.queryOne(
          'SELECT TIPKA_ID FROM HITRETIPKE WHERE STRM_ID = :strmId AND TIPKA_ID = :backTipkaId',
          { strmId, backTipkaId },
          { db: 'GASTRO' }
        );
        if (!taken) break;
        backTipkaId += 1;
      }
      await queryRunner.execute(
        `INSERT INTO HITRETIPKE (
           STRM_ID, SKUPINA_ID, TIPKA_ID, NIVO4_ID, ENOTA_PRODAJE, BARVA, NAZIV, MOBILE, DODATEK_ID
         ) VALUES (
           :strmId, :targetGrp, :backTipkaId, -1, 1, 21, '<<<', :mobile, NULL
         )`,
        { strmId, targetGrp, backTipkaId, mobile },
        { db: 'GASTRO' }
      ).catch(() => {});
    }
  }

  await logMobileKronologija(
    `Shranjena hitra tipka STRM=${strmId}, Skupina=${skupinaId}, Tipka=${tipkaId} (${naziv || 'prazna'}, NIVO4=${nivo4Id})`,
    user,
    'HITRETIPKE'
  );

  return { ok: true, strmId, skupinaId, tipkaId };
}

async function deleteHitraTipka({ strmId, tipkaId, user = null } = {}) {
  const sId = toInt(strmId, 0);
  const tId = toInt(tipkaId, 0);
  if (sId <= 0 || tId <= 0) return { ok: false, errors: ['Neveljavna šifra STRM ali tipke za brisanje.'] };

  await queryRunner.execute(
    'DELETE FROM HITRETIPKE WHERE STRM_ID = :sId AND TIPKA_ID = :tId',
    { sId, tId },
    { db: 'GASTRO' }
  );
  await logMobileKronologija(`Izbrisana hitra tipka STRM=${sId}, Tipka=${tId}`, user, 'HITRETIPKE');
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 4. MODUL 3: WEB PRINT TEST (GASTRO.POSPRINTER + SOAP PosPrinterTestPrint)
// ---------------------------------------------------------------------------

function getDefaultWebPrinterUrl() {
  const params = iniService.getParams() || {};
  return String(params.defUrl || 'https://web.ros.si/ora/r16s/ros/service1.asmx').trim();
}

async function listPosPrinters() {
  return queryRunner.query(
    `SELECT
       P.POSPRINTER_ID,
       P.POSPRINTER_TIP_ID,
       P.LOKACIJA,
       P.FIRMA,
       P.LABELA_NAROCILA,
       P.OPOMBA,
       PT.NAZIV AS TIP_NAZIV,
       PT.STEVILOZNAKOV,
       F.NAZIV AS FIRMA_NAZIV
     FROM POSPRINTER P
     LEFT JOIN POSPRINTER_TIP PT ON PT.POSPRINTER_TIP_ID = P.POSPRINTER_TIP_ID
     LEFT JOIN FIRME F ON F.FIRMA = P.FIRMA
     ORDER BY P.POSPRINTER_ID ASC`,
    {},
    { db: 'GASTRO' }
  );
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function buildPosPrinterSoapEnvelope(posPrinterId) {
  const id = toInt(posPrinterId, 0);
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
    'xmlns:xsd="http://www.w3.org/2001/XMLSchema" ' +
    'xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
    '<soap:Body>' +
    '<PosPrinterTestPrint xmlns="http://ros.si/mh">' +
    `<posPrinterId>${id}</posPrinterId>` +
    '</PosPrinterTestPrint>' +
    '</soap:Body>' +
    '</soap:Envelope>'
  );
}

function parsePosPrinterSoapResponse(xmlText = '') {
  const xml = String(xmlText || '');
  const resMatch = /<PosPrinterTestPrintResult[^>]*>([\s\S]*?)<\/PosPrinterTestPrintResult>/i.exec(xml);
  if (resMatch) {
    return {
      hasResultTag: true,
      isFault: false,
      resultText: decodeXmlEntities(resMatch[1]).trim()
    };
  }
  const faultMatch = /<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i.exec(xml) ||
                     /<soap:Text[^>]*>([\s\S]*?)<\/soap:Text>/i.exec(xml);
  if (faultMatch) {
    return {
      hasResultTag: false,
      isFault: true,
      resultText: decodeXmlEntities(faultMatch[1]).trim()
    };
  }
  return {
    hasResultTag: false,
    isFault: false,
    resultText: xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)
  };
}

async function executeWebPrinterTest({ posPrinterId, soapUrl = '', timeoutMs = 8000, user = null } = {}) {
  const id = toInt(posPrinterId, 0);
  if (id <= 0) {
    return { ok: false, error: 'Izberite veljaven POS tiskalnik (POSPRINTER_ID).' };
  }

  const targetUrl = String(soapUrl || getDefaultWebPrinterUrl()).trim();
  if (!/^https?:\/\/.+/i.test(targetUrl)) {
    return { ok: false, error: 'URL spletnega servisa (SOAP) se mora začeti s http:// ali https://.' };
  }

  const printer = await queryRunner.queryOne(
    `SELECT P.POSPRINTER_ID, P.LOKACIJA, P.LABELA_NAROCILA, PT.NAZIV AS TIP_NAZIV
     FROM POSPRINTER P
     LEFT JOIN POSPRINTER_TIP PT ON PT.POSPRINTER_TIP_ID = P.POSPRINTER_TIP_ID
     WHERE P.POSPRINTER_ID = :id`,
    { id },
    { db: 'GASTRO' }
  ).catch(() => null);

  const envelope = buildPosPrinterSoapEnvelope(id);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, toInt(timeoutMs, 8000)));

  try {
    const resp = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"http://ros.si/mh/PosPrinterTestPrint"'
      },
      body: envelope,
      signal: controller.signal
    });
    const durationMs = Date.now() - startedAt;
    const rawXml = await resp.text();
    const parsed = parsePosPrinterSoapResponse(rawXml);
    const ok = resp.ok && !parsed.isFault;
    const message = parsed.resultText || (ok ? 'Testni izpis uspešno poslan (prazen odgovor SOAP servisa).' : `HTTP ${resp.status}`);

    await logMobileKronologija(
      `WEB Print Test POSPRINTER #${id} (${printer?.LOKACIJA || ''}) -> ${ok ? 'OK' : 'ERR'} (${resp.status}, ${durationMs}ms): ${message}`,
      user,
      'POSPRINTER'
    );

    return {
      ok,
      posPrinterId: id,
      printerLokacija: printer?.LOKACIJA || '',
      printerTip: printer?.TIP_NAZIV || '',
      soapUrl: targetUrl,
      httpStatus: resp.status,
      durationMs,
      message,
      rawPreview: rawXml.slice(0, 1200)
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const isTimeout = err && (err.name === 'AbortError' || /abort/i.test(String(err.message)));
    const errMsg = isTimeout
      ? `Časovna omejitev povezave (${Math.round(timeoutMs / 1000)} s) pri klicu SOAP servisa ${targetUrl}.`
      : `Povezava na SOAP servis ni uspela: ${err.message}`;

    await logMobileKronologija(
      `WEB Print Test POSPRINTER #${id} (${printer?.LOKACIJA || ''}) -> NAPAKA (${durationMs}ms): ${errMsg}`,
      user,
      'POSPRINTER'
    );

    return {
      ok: false,
      posPrinterId: id,
      printerLokacija: printer?.LOKACIJA || '',
      printerTip: printer?.TIP_NAZIV || '',
      soapUrl: targetUrl,
      httpStatus: 0,
      durationMs,
      message: errMsg,
      rawPreview: ''
    };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// 5. MODUL 4: (DE)AKTIVIRAJ NAPRAVO & VERZIJE APK / EXE (FormMobileAktiviraj)
// ---------------------------------------------------------------------------

async function listMobileDevicesForActivation() {
  const rows = await queryRunner.query(
    `SELECT
       M.MOBILE_ID,
       M.NAZIV,
       M.MOBILE_SETUP_ID,
       M.POSPRINTER_ID,
       M.OPOMBA,
       M.AKTIVNOST,
       M.MOBINI,
       MS.NAZIV AS SETUP_NAZIV,
       MS.FIRMA AS SETUP_FIRMA,
       PP.LOKACIJA AS PRINTER_NAZIV
     FROM MOBILE M
     LEFT JOIN MOBILE_SETUP MS ON MS.MOBILE_SETUP_ID = M.MOBILE_SETUP_ID
     LEFT JOIN POSPRINTER PP ON PP.POSPRINTER_ID = M.POSPRINTER_ID
     ORDER BY M.MOBILE_ID ASC`,
    {},
    { db: 'GASTRO' }
  );

  return rows.map((r) => {
    const akt = String(r.AKTIVNOST || '').trim().toUpperCase() === 'A' ? 'A' : 'N';
    return {
      ...r,
      AKTIVNOST: akt,
      IS_ACTIVE: akt === 'A',
      MOBINI_CNT: parseMobIniJson(r.MOBINI).length
    };
  });
}

async function toggleMobileDeviceActivity(mobileId, targetState = null, user = null) {
  const id = toNullableInt(mobileId);
  if (id === null || id < 0) return { ok: false, errors: ['Neveljavna šifra naprave (MOBILE_ID).'] };

  const current = await queryRunner.queryOne(
    'SELECT MOBILE_ID, NAZIV, AKTIVNOST, MOBILE_SETUP_ID FROM MOBILE WHERE MOBILE_ID = :id',
    { id },
    { db: 'GASTRO' }
  );
  if (!current) return { ok: false, errors: [`Naprava [${id}] ne obstaja.`] };

  const oldAkt = String(current.AKTIVNOST || '').trim().toUpperCase() === 'A' ? 'A' : 'N';
  let newAkt;
  if (targetState === 'A' || targetState === 'N') {
    newAkt = targetState;
  } else {
    newAkt = oldAkt === 'A' ? 'N' : 'A';
  }

  await queryRunner.execute(
    'UPDATE MOBILE SET AKTIVNOST = :newAkt WHERE MOBILE_ID = :id',
    { newAkt, id },
    { db: 'GASTRO' }
  );

  if (kronologijaService && typeof kronologijaService.logDetailedDiff === 'function') {
    await kronologijaService.logDetailedDiff({
      osebaId: toInt(user?.osebaId || user?.id, 0),
      prefix: `MOBILE AKTIVNOST #${id} (${current.NAZIV || ''})`,
      beforeRow: { AKTIVNOST: oldAkt },
      afterRow: { AKTIVNOST: newAkt },
      priorityFields: ['AKTIVNOST'],
      force: true
    }).catch(() => {});
  } else {
    await logMobileKronologija(
      `Naprava #${id} (${current.NAZIV || ''}): AKTIVNOST ${oldAkt} -> ${newAkt}`,
      user,
      'MOBILE'
    );
  }

  return {
    ok: true,
    mobileId: id,
    naziv: current.NAZIV || '',
    oldAktivnost: oldAkt,
    newAktivnost: newAkt
  };
}

async function listInstalledVersions({ mode = 'apk', datumOd = null } = {}) {
  const dialect = dbManager.getActiveDialect();
  const isOracle = Boolean(dialect && dialect.isOracle);
  const built = buildVerzijeQuery({ mode, isOracle, datumOd });
  const rows = await queryRunner.query(built.sql, built.params, { db: 'GASTRO' });
  return {
    mode: built.mode,
    datumOdIso: formatIsoDate(built.params.datumOd),
    rows: rows.map((r) => ({
      OBRAT_ID: r.OBRAT_ID,
      NAZIV: r.NAZIV || '',
      MAID: String(r.MAID || '').trim(),
      DATUM_URA: r.DATUM_URA,
      DATUM_URA_SLO: formatSloDateTime(r.DATUM_URA),
      OPIS_OPERACIJE: r.OPIS_OPERACIJE || ''
    }))
  };
}

module.exports = {
  // Čiste pomožne funkcije
  formatPrettyMobIniJson,
  parseMobIniJson,
  validateMobIniJson,
  serializeMobIniJson,
  removeMobIniKey,
  upsertMobIniKey,
  delphiColorToHex,
  getHtColorMeta,
  getHtColorPalette,
  buildVerzijeQuery,
  buildPosPrinterSoapEnvelope,
  parsePosPrinterSoapResponse,
  formatIsoDate,
  formatSloDateTime,

  // 1. Prodajna mesta + Mize + MOBINI
  createDefaultMobileSetup,
  validateMobileSetup,
  listMobileSetups,
  getNextMobileSetupId,
  getMobileSetupById,
  saveMobileSetup,
  deleteMobileSetup,
  listSetupMize,
  saveSingleMiza,
  deleteSingleMiza,
  batchCreateMize,
  renumberSetupMize,
  getMobileDeviceForMobini,
  saveMobiniForTarget,
  saveSingleMobiniKeyForTarget,
  buildMobiniMatrix,
  batchDeleteMobiniKey,

  // 2. Hitre tipke
  resolveHtGridMode,
  loadHitreTipkeState,
  saveHitraTipka,
  deleteHitraTipka,

  // 3. WEB print
  getDefaultWebPrinterUrl,
  listPosPrinters,
  executeWebPrinterTest,

  // 4. (De)aktiviraj napravo & Verzije APK/EXE
  listMobileDevicesForActivation,
  toggleMobileDeviceActivity,
  listInstalledVersions
};
