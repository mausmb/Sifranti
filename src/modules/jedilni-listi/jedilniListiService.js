'use strict';

const { dbManager, queryRunner, iniService, kronologijaService } = require('@ros/core');

// ---------------------------------------------------------------------------
// Pomožne funkcije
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

function round5(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100000) / 100000;
}

function round4(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function round2(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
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

function formatSloDate(d) {
  const dt = toDateOnly(d);
  if (!dt) return '';
  return `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()}`;
}

const OBROK_STATUS_OPTIONS = [
  { value: 'Z', label: 'Z — Zajtrk' },
  { value: 'M', label: 'M — Malica' },
  { value: 'K', label: 'K — Kosilo' },
  { value: 'V', label: 'V — Večerja' },
  { value: 'D', label: 'D — Dodatni obrok' },
  { value: 'O', label: 'O — Ostalo' }
];

const CENA_REFRESH_MODES = [
  { value: 'strm', label: 'Nabavna cena po STRM (MATE_NCENE_GL)' },
  { value: 'nivo4', label: 'Zadnja cena artikla (NIVO4CENE.CENA)' },
  { value: 'min', label: 'Minimalna cena (NIVO4CENE.MIN_CENA)' },
  { value: 'avg', label: 'Povprečna cena (NIVO4CENE.AVG_CENA)' },
  { value: 'max', label: 'Maksimalna cena (NIVO4CENE.MAX_CENA)' }
];

function getJedilniIniRules() {
  const p = (iniService.getParams && iniService.getParams()) || {};
  return {
    zakleniJedilneListe: Boolean(p.zakleniJedilneListe),
    stDniNazaj: toInt(p.stDniNazaj, 7),
    stDniJedilni: toInt(p.stDniJedilni, 1),
    jedilniStoDefault: toInt(p.jedilniStoDefault, 0),
    jedilniObrokiNicJeEna: Boolean(p.jedilniObrokiNicJeEna),
    jedilniPalace: Boolean(p.jedilniPalace),
    dietetika: Boolean(p.dietetika),
    kalkulacijaCene: p.kalkulacijaCene !== false,
    skladStrm: toInt(p.skladStrm, toInt(p.tekociObrat, 1)) || 1,
    tekociObrat: toInt(p.tekociObrat, 1) || 1,
    vrstaCene: String(p.vrstaCene || 'N').trim() || 'N',
    recepturePoCasu: Boolean(p.recepturePoCasu),
    firma: String(p.firma || '').trim()
  };
}

// ---------------------------------------------------------------------------
// Čiste funkcije (port iz FormJedilniGl, DataJedilniGl/Vr, FormJedilniNarocilo)
// ---------------------------------------------------------------------------

/**
 * Pravilo zaklepanja jedilnega lista (FormJedilniGl.PoazurirajGumbe):
 * - Admin / XXL uporabnik lahko vedno ureja in odklepa
 * - Zaklenjeno, če je ZAKLENJENO === 2
 * - Zaklenjeno, če je zakleniJedilneListe = true in DATUM < (today - stDniNazaj)
 */
function isJedilnikLocked(jedilnik = {}, rulesOrOpts = {}, maybeUser = null) {
  const row = jedilnik || {};
  const opts = rulesOrOpts || {};
  const user = maybeUser || opts.user || row.user || null;

  const isAdmin = Boolean(
    user?.isAdmin ||
    user?.isXXL ||
    opts.isAdmin ||
    opts.isXXL ||
    row.isAdmin ||
    row.isXXL
  );
  if (isAdmin) return false;

  const zaklenjenoFlag = toInt(row.ZAKLENJENO ?? row.zaklenjeno, 1);
  if (zaklenjenoFlag === 2) return true;

  const zakleniByDate = Boolean(
    opts.zakleniJedilneListe ?? row.zakleniJedilneListe ?? false
  );
  if (!zakleniByDate) return false;

  const stDniNazaj = toInt(opts.stDniNazaj ?? row.stDniNazaj, 7);
  const datum = toDateOnly(row.DATUM ?? row.datum);
  if (!datum) return false;

  const refToday = toDateOnly(opts.today ?? row.today) || toDateOnly(new Date());
  const minEditableDate = new Date(
    refToday.getFullYear(),
    refToday.getMonth(),
    refToday.getDate() - stDniNazaj
  );

  return datum < minEditableDate;
}

function getJedilnikLockInfo(jedilnik = {}, rules = {}, user = null) {
  const locked = isJedilnikLocked(jedilnik, rules, user);
  if (!locked) return { locked: false, reason: '' };
  if (toInt(jedilnik?.ZAKLENJENO, 1) === 2) {
    return { locked: true, reason: 'Jedilni list ima status ZAKLENJENO = 2.' };
  }
  return {
    locked: true,
    reason: `Jedilni list je starejši od dovoljenih ${toInt(rules?.stDniNazaj, 7)} dni za urejanje.`
  };
}

/**
 * Validacija glave jedilnega lista (JEDILNI_GL).
 */
function validateJedilniGl(payload = {}) {
  const errors = [];
  const strmId = toInt(payload.STR_MESTO_ID, 0);
  const datum = toDateOnly(payload.DATUM);
  const vezaNivo4Id = toInt(payload.VEZA_NIVO4_ID, 0);
  const naziv = String(payload.NAZIV || '').trim();
  const status = String(payload.STATUS || '').trim();
  const rOpomba = String(payload.R_OPOMBA || '').trim();
  const opomba = String(payload.OPOMBA || '').trim();
  const dnId = String(payload.DN_ID || '').trim();
  const strNosilec = String(payload.STROSKOVNI_NOSILEC || '').trim();

  if (strmId <= 0) errors.push('Stroškovno mesto (STR_MESTO_ID) je obvezno.');
  if (!datum) errors.push('Datum jedilnega lista je obvezen.');
  if (vezaNivo4Id <= 0) errors.push('Vezna šifra artikla / obroka (VEZA_NIVO4_ID) je obvezna.');
  if (!naziv) errors.push('Naziv jedilnega lista je obvezen.');
  if (naziv.length > 50) errors.push('Naziv jedilnega lista sme imeti največ 50 znakov.');
  if (status.length > 2) errors.push('Status (obrok) sme imeti največ 2 znaka.');
  if (rOpomba.length > 15) errors.push('R_OPOMBA sme imeti največ 15 znakov.');
  if (opomba.length > 50) errors.push('Opomba sme imeti največ 50 znakov.');
  if (dnId.length > 15) errors.push('DN_ID sme imeti največ 15 znakov.');
  if (strNosilec.length > 15) errors.push('Stroškovni nosilec sme imeti največ 15 znakov.');

  return { valid: errors.length === 0, errors };
}

/**
 * Validacija vrstice jedilnega lista (JEDILNI_VR — DialogJedilniVr.edNivo4Exit).
 */
function validateJedilniVr(payload = {}, ctx = {}) {
  const errors = [];
  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const vezaNivo4Id = toInt(ctx.vezaNivo4Id ?? payload.VEZA_NIVO4_ID, 0);
  const opomba = String(payload.OPOMBA || '').trim();
  const dnId = String(payload.DN_ID || '').trim();

  if (nivo4Id <= 0) errors.push('Šifra artikla (NIVO4_ID) v vrstici je obvezna.');
  if (vezaNivo4Id > 0 && nivo4Id > 0 && nivo4Id === vezaNivo4Id) {
    errors.push('Artikel v vrstici ne sme biti enak šifri jedilnika v glavi (VEZA_NIVO4_ID — rekurzija ni dovoljena).');
  }
  if (ctx.duplicateExists) {
    errors.push(`Zapis za artikel [${nivo4Id}] na zaporednem mestu [${toInt(payload.ZAP_MESTO, 1)}] že obstaja.`);
  }
  if (opomba.length > 15) errors.push('Opomba vrstice sme imeti največ 15 znakov.');
  if (dnId.length > 15) errors.push('DN_ID vrstice sme imeti največ 15 znakov.');

  return { valid: errors.length === 0, errors };
}

/**
 * Izračuna vrstične kazalnike in skupne vsote jedilnega lista (DataJedilniVr.tblJedilniVrCalcFields).
 */
function calcJedilniVrTotals(rows = []) {
  let sumZnesek = 0;
  let sumVredO = 0;
  let sumVredPlan = 0;
  let sumKalorije = 0;
  let sumHolesterol = 0;

  const enriched = rows.map((r) => {
    const kolicina = toNum(r.KOLICINA, 0);
    const kolPlan = r.KOL_PLAN !== undefined && r.KOL_PLAN !== null && r.KOL_PLAN !== ''
      ? toNum(r.KOL_PLAN, kolicina)
      : kolicina;
    const stObrokov = toNum(r.ST_OBROKOV, 0);
    const cena = toNum(r.CENA, 0);
    const znesek = r.ZNESEK !== undefined && r.ZNESEK !== null && r.ZNESEK !== ''
      ? round4(toNum(r.ZNESEK, kolicina * cena))
      : round4(kolicina * cena);

    const kolO = round5(kolicina * stObrokov);
    const vredO = round2(stObrokov * znesek);
    const vredPlan = round2(round2(kolPlan * cena) * stObrokov);
    const kalorije = toNum(r.KALORIJE, 0);
    const holesterol = toNum(r.HOLESTEROL, 0);

    sumZnesek = round4(sumZnesek + znesek);
    sumVredO = round2(sumVredO + vredO);
    sumVredPlan = round2(sumVredPlan + vredPlan);
    sumKalorije = round4(sumKalorije + kalorije);
    sumHolesterol = round4(sumHolesterol + holesterol);

    return {
      ...r,
      KOLICINA: kolicina,
      KOL_PLAN: kolPlan,
      ST_OBROKOV: stObrokov,
      CENA: cena,
      ZNESEK: znesek,
      KOL_O: kolO,
      VRED_O: vredO,
      VRED_PLAN: vredPlan
    };
  });

  return {
    rows: enriched,
    totals: {
      znesek: round4(sumZnesek),
      vredO: round2(sumVredO),
      vredPlan: round2(sumVredPlan),
      kalorije: round2(sumKalorije),
      holesterol: round2(sumHolesterol)
    }
  };
}

/**
 * Rekurzivna granulacija receptur za Naročilo po datumu in sestavi
 * (natančen port FormJedilniNarocilo.ReplaceRecepture z zaščito pred cikli!).
 *
 * @param {Array<Object>} menuLines Vrstice jedilnikov [{ JEDILNI_ID, NIVO4_ID, KOLICINA, KOL_PLAN, ST_OBROKOV, SIFRA_RECEPTURE, AKCIZA, NAZIV, ENOTA_NAZIV }]
 * @param {Map|Object|Function} recipeSource Map/objekt/funkcija `recepturaId -> [{ NIVO4_ID, KOLICINA, SIFRA_RECEPTURE, AKCIZA, NAZIV, ENOTA_NAZIV }]`
 * @param {Object} [options] `{ maxDepth = 20 }`
 * @returns {{ items: Array<Object>, expandedLeaves: Array<Object>, cyclesDetected: Array<number> }}
 */
function granulateMenuRecipes(menuLines = [], recipeSource = {}, options = {}) {
  const maxDepth = Math.max(1, toInt(options.maxDepth, 20));
  const cyclesSet = new Set();
  const expandedLeaves = [];

  const getComponents = (recId) => {
    const id = toInt(recId, 0);
    if (id <= 0) return [];
    if (typeof recipeSource === 'function') return recipeSource(id) || [];
    if (recipeSource instanceof Map) return recipeSource.get(id) || recipeSource.get(String(id)) || [];
    if (recipeSource && typeof recipeSource === 'object') {
      return recipeSource[id] || recipeSource[String(id)] || [];
    }
    return [];
  };

  const expandItem = (item, multKol, multPlan, stObrokov, jedilniId, visited, depth) => {
    const n4Id = toInt(item.NIVO4_ID, 0);
    const sifraRec = toInt(item.SIFRA_RECEPTURE, 0);
    const akcizaRec = toInt(item.AKCIZA, 0);

    // Zberi recepture na tem artiklu (FormJedilniNarocilo UNION po SIFRA_RECEPTURE in AKCIZA)
    const recipeIds = [];
    if (sifraRec > 0) recipeIds.push(sifraRec);
    if (akcizaRec > 0 && akcizaRec !== sifraRec) recipeIds.push(akcizaRec);

    if (recipeIds.length === 0) {
      if (n4Id > 0) {
        expandedLeaves.push({
          JEDILNI_ID: jedilniId,
          NIVO4_ID: n4Id,
          NAZIV: String(item.NAZIV || '').trim(),
          ENOTA_NAZIV: String(item.ENOTA_NAZIV || item.EM_NAZIV || '').trim(),
          KOLICINA: round5(multKol),
          KOL_PLAN: round5(multPlan),
          ST_OBROKOV: stObrokov,
          SKUPAJ: round5(multKol * stObrokov),
          SKUPAJ_PLAN: round5(multPlan * stObrokov)
        });
      }
      return;
    }

    for (const recId of recipeIds) {
      if (visited.has(recId) || depth >= maxDepth) {
        cyclesSet.add(recId);
        if (n4Id > 0) {
          expandedLeaves.push({
            JEDILNI_ID: jedilniId,
            NIVO4_ID: n4Id,
            NAZIV: String(item.NAZIV || '').trim(),
            ENOTA_NAZIV: String(item.ENOTA_NAZIV || item.EM_NAZIV || '').trim(),
            KOLICINA: round5(multKol),
            KOL_PLAN: round5(multPlan),
            ST_OBROKOV: stObrokov,
            SKUPAJ: round5(multKol * stObrokov),
            SKUPAJ_PLAN: round5(multPlan * stObrokov),
            CYCLE_GUARD: true
          });
        }
        continue;
      }

      const comps = getComponents(recId);
      if (!Array.isArray(comps) || comps.length === 0) {
        if (n4Id > 0) {
          expandedLeaves.push({
            JEDILNI_ID: jedilniId,
            NIVO4_ID: n4Id,
            NAZIV: String(item.NAZIV || '').trim(),
            ENOTA_NAZIV: String(item.ENOTA_NAZIV || item.EM_NAZIV || '').trim(),
            KOLICINA: round5(multKol),
            KOL_PLAN: round5(multPlan),
            ST_OBROKOV: stObrokov,
            SKUPAJ: round5(multKol * stObrokov),
            SKUPAJ_PLAN: round5(multPlan * stObrokov)
          });
        }
        continue;
      }

      const nextVisited = new Set(visited);
      nextVisited.add(recId);

      for (const comp of comps) {
        const compKol = toNum(comp.KOLICINA, 0);
        expandItem(
          comp,
          multKol * compKol,
          multPlan * compKol,
          stObrokov,
          jedilniId,
          nextVisited,
          depth + 1
        );
      }
    }
  };

  for (const line of menuLines) {
    const kol = toNum(line.KOLICINA, 0);
    const kolPlan = line.KOL_PLAN !== undefined && line.KOL_PLAN !== null && line.KOL_PLAN !== ''
      ? toNum(line.KOL_PLAN, kol)
      : kol;
    const sto = toNum(line.ST_OBROKOV, 1);
    const jedId = toInt(line.JEDILNI_ID, 0);
    expandItem(line, kol, kolPlan, sto, jedId, new Set(), 0);
  }

  // Agregacija surovin po NIVO4_ID
  const byNivo4 = new Map();
  for (const leaf of expandedLeaves) {
    const key = leaf.NIVO4_ID;
    const existing = byNivo4.get(key);
    if (!existing) {
      byNivo4.set(key, {
        NIVO4_ID: key,
        NAZIV: leaf.NAZIV || '',
        ENOTA_NAZIV: leaf.ENOTA_NAZIV || '',
        SKUPAJ_KOLICINA: leaf.SKUPAJ,
        SKUPAJ_PLAN: leaf.SKUPAJ_PLAN,
        ST_POSTAVK: 1
      });
    } else {
      existing.SKUPAJ_KOLICINA = round5(existing.SKUPAJ_KOLICINA + leaf.SKUPAJ);
      existing.SKUPAJ_PLAN = round5(existing.SKUPAJ_PLAN + leaf.SKUPAJ_PLAN);
      existing.ST_POSTAVK += 1;
      if (!existing.NAZIV && leaf.NAZIV) existing.NAZIV = leaf.NAZIV;
      if (!existing.ENOTA_NAZIV && leaf.ENOTA_NAZIV) existing.ENOTA_NAZIV = leaf.ENOTA_NAZIV;
    }
  }

  const items = Array.from(byNivo4.values()).sort((a, b) => a.NIVO4_ID - b.NIVO4_ID);
  return {
    items,
    expandedLeaves,
    cyclesDetected: Array.from(cyclesSet)
  };
}

// ---------------------------------------------------------------------------
// Kronologija in pomožne DB poizvedbe
// ---------------------------------------------------------------------------

async function logJedilniKronologija(opis, user) {
  try {
    if (kronologijaService && typeof kronologijaService.logKronologija === 'function') {
      await kronologijaService.logKronologija({
        osebaId: toInt(user?.osebaId || user?.id, 0),
        opis: String(opis || '').slice(0, 240),
        force: true
      });
    }
  } catch (_) {}
}

async function getNextJedilniId(tx = null) {
  const runner = tx || queryRunner;
  const opts = tx ? undefined : { db: 'GASTRO' };
  const row = await runner.queryOne(
    'SELECT COALESCE(MAX(JEDILNI_ID), 0) AS MAXID FROM JEDILNI_GL',
    {},
    opts
  );
  return toInt(row?.MAXID, 0) + 1;
}

async function getStrmNaziv(strmId) {
  const id = toInt(strmId, 0);
  if (id <= 0) return '';
  const row = await queryRunner.queryOne(
    'SELECT NAZIV FROM STR_MESTO WHERE STR_MESTO_ID = :id',
    { id },
    { db: 'GASTRO' }
  ).catch(() => null);
  return String(row?.NAZIV || '').trim();
}

function decorateJedilniGlRow(r, rules = {}, user = null) {
  if (!r) return null;
  const lockInfo = getJedilnikLockInfo(r, rules, user);
  return {
    ...r,
    DATUM_ISO: formatIsoDate(r.DATUM),
    DATUM_SLO: formatSloDate(r.DATUM),
    IS_LOCKED: lockInfo.locked,
    LOCK_REASON: lockInfo.reason
  };
}

// ---------------------------------------------------------------------------
// 1. Seznam in vnos jedilnih listov (JEDILNI_GL + JEDILNI_VR)
// ---------------------------------------------------------------------------

async function listJedilniListi({
  strmId = null,
  datum = null,
  datumVecji = false,
  q = '',
  limit = 1000,
  user = null
} = {}) {
  const dialect = dbManager.getActiveDialect();
  const rules = getJedilniIniRules();
  const binds = {};
  const where = ['1=1'];

  const strm = toInt(strmId, 0);
  if (strm > 0) {
    binds.strm = strm;
    where.push('G.STR_MESTO_ID = :strm');
  }

  const dt = toDateOnly(datum);
  if (dt) {
    if (datumVecji) {
      binds.dtOd = dt;
      where.push('G.DATUM >= :dtOd');
    } else {
      binds.dtOd = dt;
      binds.dtDo = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 23, 59, 59);
      where.push('G.DATUM >= :dtOd AND G.DATUM <= :dtDo');
    }
  }

  const cleanQ = String(q || '').trim();
  if (cleanQ) {
    binds.qLike = `%${cleanQ.toUpperCase()}%`;
    where.push(
      `(${dialect.castVarchar('G.JEDILNI_ID', 20)} LIKE :qLike` +
      ` OR ${dialect.castVarchar('G.VEZA_NIVO4_ID', 20)} LIKE :qLike` +
      ` OR UPPER(COALESCE(G.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(G.OPOMBA, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(G.R_OPOMBA, '')) LIKE :qLike)`
    );
  }

  const baseSql = `
    SELECT
      G.JEDILNI_ID,
      G.STR_MESTO_ID,
      SM.NAZIV AS STRM_NAZIV,
      G.DATUM,
      G.VEZA_NIVO4_ID,
      N4.NAZIV AS VEZA_NIVO4_NAZIV,
      G.NAZIV,
      G.STATUS,
      G.ST_OBROKOV,
      G.VEZNA_RECEPTURA,
      G.DN_ID,
      G.STROSKOVNI_NOSILEC,
      G.P_CENA,
      G.R_OPOMBA,
      G.OPOMBA,
      G.ZAKLENJENO,
      G.KALORIJE,
      G.HOLESTEROL,
      (SELECT COALESCE(SUM(V.ZNESEK), 0) FROM JEDILNI_VR V WHERE V.JEDILNI_ID = G.JEDILNI_ID) AS NABAVNA_CENA,
      (SELECT COUNT(*) FROM JEDILNI_VR V WHERE V.JEDILNI_ID = G.JEDILNI_ID) AS ST_VRSTIC
    FROM JEDILNI_GL G
    LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = G.STR_MESTO_ID
    LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = G.VEZA_NIVO4_ID
    WHERE ${where.join(' AND ')}
    ORDER BY G.DATUM DESC, G.VEZA_NIVO4_ID ASC, G.JEDILNI_ID DESC
  `;

  const sql = typeof dialect.limitQuery === 'function' ? dialect.limitQuery(baseSql, limit) : baseSql;
  const rows = await queryRunner.query(sql, binds, { db: 'GASTRO' });
  return rows.map((r) => decorateJedilniGlRow(r, rules, user));
}

async function buildDefaultNewJedilniGl({ strmId = null, datum = null } = {}) {
  const rules = getJedilniIniRules();
  const effStrm = toInt(strmId, rules.skladStrm || rules.tekociObrat) || 1;
  const effDatum = toDateOnly(datum) || toDateOnly(new Date());
  const strmNaziv = await getStrmNaziv(effStrm);

  return {
    JEDILNI_ID: '',
    STR_MESTO_ID: effStrm,
    STRM_NAZIV: strmNaziv,
    DATUM_ISO: formatIsoDate(effDatum),
    DATUM_SLO: formatSloDate(effDatum),
    VEZA_NIVO4_ID: '',
    VEZA_NIVO4_NAZIV: '',
    NAZIV: '',
    STATUS: 'K',
    ST_OBROKOV: 1,
    VEZNA_RECEPTURA: 0,
    DN_ID: '',
    STROSKOVNI_NOSILEC: '',
    P_CENA: 0,
    R_OPOMBA: '',
    OPOMBA: '',
    ZAKLENJENO: 1,
    KALORIJE: 0,
    HOLESTEROL: 0,
    IS_LOCKED: false,
    LOCK_REASON: ''
  };
}

async function loadJedilnikDetail(jedilniId, user = null) {
  const id = toInt(jedilniId, 0);
  if (id <= 0) return null;

  const rules = getJedilniIniRules();
  const glava = await queryRunner.queryOne(
    `SELECT
       G.JEDILNI_ID,
       G.STR_MESTO_ID,
       SM.NAZIV AS STRM_NAZIV,
       G.DATUM,
       G.VEZA_NIVO4_ID,
       N4.NAZIV AS VEZA_NIVO4_NAZIV,
       N4.SIFRA_RECEPTURE AS VEZA_NIVO4_RECEPTURA,
       G.NAZIV,
       G.STATUS,
       G.ST_OBROKOV,
       G.VEZNA_RECEPTURA,
       G.DN_ID,
       G.STROSKOVNI_NOSILEC,
       G.P_CENA,
       G.R_OPOMBA,
       G.OPOMBA,
       G.ZAKLENJENO,
       G.KALORIJE,
       G.HOLESTEROL
     FROM JEDILNI_GL G
     LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = G.STR_MESTO_ID
     LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = G.VEZA_NIVO4_ID
     WHERE G.JEDILNI_ID = :id`,
    { id },
    { db: 'GASTRO' }
  );

  if (!glava) return null;

  const rawVrstice = await queryRunner.query(
    `SELECT
       V.JEDILNI_ID,
       V.ZAP_MESTO,
       V.NIVO4_ID,
       N4.NAZIV AS NAZIVNIVO4,
       COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS ENOTA_NAZIV,
       N4.SIFRA_RECEPTURE AS RECEPTURA,
       V.KOLICINA,
       V.KOL_PLAN,
       V.ST_OBROKOV,
       V.CENA,
       V.ZNESEK,
       V.KALORIJE,
       V.HOLESTEROL,
       V.OPOMBA,
       V.DN_ID,
       V.N_CENA,
       V.VEZA_NIVO4_ID,
       V.STR_MESTO_ID,
       V.DATUM,
       V.STATUS
     FROM JEDILNI_VR V
     LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = V.NIVO4_ID
     LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID
     WHERE V.JEDILNI_ID = :id
     ORDER BY COALESCE(V.ZAP_MESTO, 0) ASC, V.NIVO4_ID ASC`,
    { id },
    { db: 'GASTRO' }
  );

  const calc = calcJedilniVrTotals(rawVrstice);
  return {
    glava: decorateJedilniGlRow(glava, rules, user),
    vrstice: calc.rows,
    totals: calc.totals,
    rules
  };
}

async function resolveNivo4ForJedilni(nivo4Id, strmId = 0) {
  const nId = toInt(nivo4Id, 0);
  if (nId <= 0) return { ok: false, error: 'NIVO4_ID mora biti pozitiven.' };

  const art = await queryRunner.queryOne(
    `SELECT
       N.NIVO4_ID,
       N.NAZIV,
       N.NIVO1_ID,
       N.NIVO2_ID,
       N.NACIN_PRODAJE,
       N.SIFRA_RECEPTURE,
       N.PENZION_OBROK,
       COALESCE(N.KALORIJE, 0) AS KALORIJE,
       COALESCE(N.HOLESTEROL, 0) AS HOLESTEROL,
       COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS ENOTA_NAZIV
     FROM NIVO4 N
     LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N.ENOTA_MERE_ID
     WHERE N.NIVO4_ID = :nId`,
    { nId },
    { db: 'GASTRO' }
  );
  if (!art) return { ok: false, error: `Artikel [${nId}] ne obstaja.` };

  const effStrm = toInt(strmId, getJedilniIniRules().skladStrm);
  let cena = 0;

  if (effStrm > 0) {
    const mRow = await queryRunner.queryOne(
      'SELECT MAX(NABAVNA_CENA) AS CENA FROM MATE_NCENE_GL WHERE NIVO4_ID = :nId AND STR_MESTO_ID = :effStrm AND COALESCE(NABAVNA_CENA, 0) <> 0',
      { nId, effStrm },
      { db: 'GASTRO' }
    ).catch(() => null);
    cena = toNum(mRow?.CENA, 0);
  }
  if (cena === 0) {
    const cRow = await queryRunner.queryOne(
      'SELECT MAX(CENA) AS CENA FROM NIVO4CENE WHERE NIVO4_ID = :nId AND COALESCE(CENA, 0) <> 0',
      { nId },
      { db: 'GASTRO' }
    ).catch(() => null);
    cena = toNum(cRow?.CENA, 0);
  }

  return {
    ok: true,
    item: {
      NIVO4_ID: art.NIVO4_ID,
      NAZIV: String(art.NAZIV || '').trim().slice(0, 50),
      NIVO1_ID: toInt(art.NIVO1_ID, 0),
      NIVO2_ID: toInt(art.NIVO2_ID, 0),
      NACIN_PRODAJE: toInt(art.NACIN_PRODAJE, 0),
      SIFRA_RECEPTURE: toInt(art.SIFRA_RECEPTURE, 0),
      PENZION_OBROK: toInt(art.PENZION_OBROK, 0),
      KALORIJE: toNum(art.KALORIJE, 0),
      HOLESTEROL: toNum(art.HOLESTEROL, 0),
      ENOTA_NAZIV: String(art.ENOTA_NAZIV || '').trim(),
      CENA: round4(cena)
    }
  };
}

// ---------------------------------------------------------------------------
// Shranjevanje in brisanje JEDILNI_GL
// ---------------------------------------------------------------------------

async function saveJedilniGl(payload = {}, user = null) {
  const rules = getJedilniIniRules();
  const origId = toInt(payload._origJedilniId, 0);
  const isEdit = origId > 0;

  let naziv = String(payload.NAZIV || '').trim();
  const vezaNivo4Id = toInt(payload.VEZA_NIVO4_ID, 0);
  if (!naziv && vezaNivo4Id > 0) {
    const n4 = await queryRunner.queryOne(
      'SELECT NAZIV FROM NIVO4 WHERE NIVO4_ID = :vezaNivo4Id',
      { vezaNivo4Id },
      { db: 'GASTRO' }
    ).catch(() => null);
    naziv = String(n4?.NAZIV || '').trim();
  }

  const check = validateJedilniGl({ ...payload, NAZIV: naziv });
  if (!check.valid) return { ok: false, errors: check.errors };

  const strmId = toInt(payload.STR_MESTO_ID, 0);
  const datum = toDateOnly(payload.DATUM);
  const status = String(payload.STATUS || 'K').trim().slice(0, 2) || 'K';
  const stObrokov = toNum(payload.ST_OBROKOV, 1);
  const veznaReceptura = toInt(payload.VEZNA_RECEPTURA, 0);
  const dnId = String(payload.DN_ID || '').trim().slice(0, 15) || null;
  const strNosilec = String(payload.STROSKOVNI_NOSILEC || '').trim().slice(0, 15) || null;
  const pCena = toNum(payload.P_CENA, 0);
  const rOpomba = String(payload.R_OPOMBA || '').trim().slice(0, 15) || null;
  const opomba = String(payload.OPOMBA || '').trim().slice(0, 50) || null;
  const zaklenjeno = toInt(payload.ZAKLENJENO, 1) === 2 ? 2 : 1;
  const kalorije = toNum(payload.KALORIJE, 0);
  const holesterol = toNum(payload.HOLESTEROL, 0);
  const now = new Date();

  if (isEdit) {
    const before = await queryRunner.queryOne(
      'SELECT * FROM JEDILNI_GL WHERE JEDILNI_ID = :origId',
      { origId },
      { db: 'GASTRO' }
    );
    if (!before) return { ok: false, errors: [`Jedilni list [${origId}] ne obstaja.`] };
    if (isJedilnikLocked(before, rules, user)) {
      return { ok: false, errors: ['Jedilni list je zaklenjen za urejanje.'] };
    }

    await queryRunner.execute(
      `UPDATE JEDILNI_GL
       SET STR_MESTO_ID = :strmId,
           DATUM = :datum,
           VEZA_NIVO4_ID = :vezaNivo4Id,
           NAZIV = :naziv,
           STATUS = :status,
           ST_OBROKOV = :stObrokov,
           VEZNA_RECEPTURA = :veznaReceptura,
           DN_ID = :dnId,
           STROSKOVNI_NOSILEC = :strNosilec,
           P_CENA = :pCena,
           R_OPOMBA = :rOpomba,
           OPOMBA = :opomba,
           ZAKLENJENO = :zaklenjeno,
           KALORIJE = :kalorije,
           HOLESTEROL = :holesterol,
           DATUM_KNJIZENJA = :now
       WHERE JEDILNI_ID = :origId`,
      {
        strmId,
        datum,
        vezaNivo4Id,
        naziv: naziv.slice(0, 50),
        status,
        stObrokov,
        veznaReceptura,
        dnId,
        strNosilec,
        pCena,
        rOpomba,
        opomba,
        zaklenjeno,
        kalorije,
        holesterol,
        now,
        origId
      },
      { db: 'GASTRO' }
    );

    // DataJedilniGl.tblJedilniGlVEZA_NIVO4_IDChange & tblJedilniGlR_OPOMBAChange sinhronizacija na JEDILNI_VR
    if (toInt(before.VEZA_NIVO4_ID, 0) !== vezaNivo4Id) {
      await queryRunner.execute(
        'UPDATE JEDILNI_VR SET VEZA_NIVO4_ID = :vezaNivo4Id WHERE JEDILNI_ID = :origId',
        { vezaNivo4Id, origId },
        { db: 'GASTRO' }
      ).catch(() => {});
    }
    if (String(before.R_OPOMBA || '') !== String(rOpomba || '')) {
      await queryRunner.execute(
        'UPDATE JEDILNI_VR SET OPOMBA = :rOpomba WHERE JEDILNI_ID = :origId',
        { rOpomba, origId },
        { db: 'GASTRO' }
      ).catch(() => {});
    }

    // Sinhronizacija STRM in DATUM na JEDILNI_VR
    await queryRunner.execute(
      'UPDATE JEDILNI_VR SET STR_MESTO_ID = :strmId, DATUM = :datum, STATUS = :status WHERE JEDILNI_ID = :origId',
      { strmId, datum, status, origId },
      { db: 'GASTRO' }
    ).catch(() => {});

    await logJedilniKronologija(`[JEDILNI_GL] Urejen jedilnik ${origId} (${naziv}, STRM ${strmId})`, user);
    return { ok: true, jedilniId: origId };
  }

  // Kontrola podvojene VEZA_NIVO4_ID na isti dan in STRM (DialogJedilniGl.edNivo4Exit)
  const dtEnd = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), 23, 59, 59);
  const dupRow = await queryRunner.queryOne(
    `SELECT COUNT(JEDILNI_ID) AS ST
     FROM JEDILNI_GL
     WHERE STR_MESTO_ID = :strmId
       AND DATUM >= :dtStart AND DATUM <= :dtEnd
       AND VEZA_NIVO4_ID = :vezaNivo4Id`,
    { strmId, dtStart: datum, dtEnd, vezaNivo4Id },
    { db: 'GASTRO' }
  ).catch(() => null);

  if (toInt(dupRow?.ST, 0) > 0) {
    await logJedilniKronologija(`Error Nivo4 - already included strm: ${strmId} nivo4: ${vezaNivo4Id}`, user);
    return {
      ok: false,
      errors: [`Jedilni list za artikel [${vezaNivo4Id}] na datum ${formatSloDate(datum)} in STRM [${strmId}] že obstaja.`]
    };
  }

  const newId = await getNextJedilniId();
  await queryRunner.execute(
    `INSERT INTO JEDILNI_GL (
       JEDILNI_ID, STR_MESTO_ID, DATUM, VEZA_NIVO4_ID, NAZIV,
       STATUS, ST_OBROKOV, VEZNA_RECEPTURA, DN_ID, STROSKOVNI_NOSILEC,
       P_CENA, R_OPOMBA, OPOMBA, ZAKLENJENO, KALORIJE, HOLESTEROL, DATUM_KNJIZENJA
     ) VALUES (
       :newId, :strmId, :datum, :vezaNivo4Id, :naziv,
       :status, :stObrokov, :veznaReceptura, :dnId, :strNosilec,
       :pCena, :rOpomba, :opomba, :zaklenjeno, :kalorije, :holesterol, :now
     )`,
    {
      newId,
      strmId,
      datum,
      vezaNivo4Id,
      naziv: naziv.slice(0, 50),
      status,
      stObrokov,
      veznaReceptura,
      dnId,
      strNosilec,
      pCena,
      rOpomba,
      opomba,
      zaklenjeno,
      kalorije,
      holesterol,
      now
    },
    { db: 'GASTRO' }
  );

  await logJedilniKronologija(`[JEDILNI_GL] Nov jedilnik ${newId} (${naziv}, STRM ${strmId}, ${formatSloDate(datum)})`, user);
  return { ok: true, jedilniId: newId };
}

/**
 * Brisanje jedilnega lista (DataJedilniGl.tblJedilniGlBeforeDelete):
 * - zapiše `BRISANJE JEDILNIKA <id> strm: <strm> za dan :<datum>` v KRONOLOGIJA
 * - izbriše vrstice JEDILNI_VR in glavo JEDILNI_GL
 */
async function deleteJedilniGl(jedilniId, user = null) {
  const id = toInt(jedilniId, 0);
  if (id <= 0) return { ok: false, errors: ['Neveljavna šifra jedilnega lista.'] };

  const rules = getJedilniIniRules();
  const gl = await queryRunner.queryOne(
    'SELECT JEDILNI_ID, STR_MESTO_ID, DATUM, ZAKLENJENO FROM JEDILNI_GL WHERE JEDILNI_ID = :id',
    { id },
    { db: 'GASTRO' }
  );
  if (!gl) return { ok: false, errors: [`Jedilni list [${id}] ne obstaja.`] };
  if (isJedilnikLocked(gl, rules, user)) {
    return { ok: false, errors: ['Jedilni list je zaklenjen in ga ni dovoljeno brisati.'] };
  }

  await logJedilniKronologija(
    `BRISANJE JEDILNIKA ${id} strm: ${toInt(gl.STR_MESTO_ID, 0)} za dan :${formatSloDate(gl.DATUM)}`,
    user
  );

  await queryRunner.withTransaction(async (tx) => {
    await tx.execute('DELETE FROM JEDILNI_VR WHERE JEDILNI_ID = :id', { id });
    await tx.execute('DELETE FROM JEDILNI_GL WHERE JEDILNI_ID = :id', { id });
  }, 'GASTRO');

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Vrstice jedilnega lista (JEDILNI_VR) + Napolni iz recepture + Osveži cene
// ---------------------------------------------------------------------------

async function recalculateJedilniGlNutrition(jedilniId) {
  const id = toInt(jedilniId, 0);
  const sumRow = await queryRunner.queryOne(
    `SELECT
       COALESCE(SUM(KALORIJE), 0) AS SUM_KAL,
       COALESCE(SUM(HOLESTEROL), 0) AS SUM_HOL
     FROM JEDILNI_VR
     WHERE JEDILNI_ID = :id`,
    { id },
    { db: 'GASTRO' }
  ).catch(() => null);

  if (sumRow) {
    await queryRunner.execute(
      'UPDATE JEDILNI_GL SET KALORIJE = :kal, HOLESTEROL = :hol WHERE JEDILNI_ID = :id',
      { kal: round4(sumRow.SUM_KAL), hol: round4(sumRow.SUM_HOL), id },
      { db: 'GASTRO' }
    ).catch(() => {});
  }
}

async function saveJedilniVr(jedilniId, payload = {}, user = null) {
  const jId = toInt(jedilniId, 0);
  const rules = getJedilniIniRules();
  const glava = await queryRunner.queryOne(
    'SELECT * FROM JEDILNI_GL WHERE JEDILNI_ID = :jId',
    { jId },
    { db: 'GASTRO' }
  );
  if (!glava) return { ok: false, errors: [`Jedilni list [${jId}] ne obstaja.`] };
  if (isJedilnikLocked(glava, rules, user)) {
    return { ok: false, errors: ['Jedilni list je zaklenjen za urejanje vrstic.'] };
  }

  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const origNivo4Id = toInt(payload._origNivo4Id, 0);
  const origZapMesto = toInt(payload._origZapMesto, 0);
  const isEdit = origNivo4Id > 0 && origZapMesto > 0;

  let zapMesto = toInt(payload.ZAP_MESTO, 0);
  if (zapMesto <= 0) {
    const maxRow = await queryRunner.queryOne(
      'SELECT COALESCE(MAX(ZAP_MESTO), 0) AS MAXZAP FROM JEDILNI_VR WHERE JEDILNI_ID = :jId',
      { jId },
      { db: 'GASTRO' }
    );
    zapMesto = toInt(maxRow?.MAXZAP, 0) + 1;
  }

  // Preveri unikatnost (JEDILNI_ID, NIVO4_ID, ZAP_MESTO)
  let duplicateExists = false;
  if (!isEdit || origNivo4Id !== nivo4Id || origZapMesto !== zapMesto) {
    const cntRow = await queryRunner.queryOne(
      'SELECT COUNT(*) AS CNT FROM JEDILNI_VR WHERE JEDILNI_ID = :jId AND NIVO4_ID = :nivo4Id AND ZAP_MESTO = :zapMesto',
      { jId, nivo4Id, zapMesto },
      { db: 'GASTRO' }
    );
    duplicateExists = toInt(cntRow?.CNT, 0) > 0;
  }

  const check = validateJedilniVr(
    { ...payload, ZAP_MESTO: zapMesto },
    { vezaNivo4Id: glava.VEZA_NIVO4_ID, duplicateExists }
  );
  if (!check.valid) return { ok: false, errors: check.errors };

  const n4Info = await resolveNivo4ForJedilni(nivo4Id, glava.STR_MESTO_ID);
  if (!n4Info.ok) return { ok: false, errors: [n4Info.error] };
  const art = n4Info.item;

  const kolicina = round5(toNum(payload.KOLICINA, 0));
  const kolPlan = payload.KOL_PLAN !== undefined && String(payload.KOL_PLAN).trim() !== ''
    ? round5(toNum(payload.KOL_PLAN, kolicina))
    : kolicina;

  let defaultSto = rules.jedilniStoDefault === 0 ? toNum(glava.ST_OBROKOV, 1) : 1;
  if (rules.jedilniObrokiNicJeEna && toNum(glava.ST_OBROKOV, 0) === 0) defaultSto = 1;
  const stObrokov = payload.ST_OBROKOV !== undefined && String(payload.ST_OBROKOV).trim() !== ''
    ? toNum(payload.ST_OBROKOV, defaultSto)
    : defaultSto;

  const cena = payload.CENA !== undefined && String(payload.CENA).trim() !== ''
    ? round4(toNum(payload.CENA, art.CENA))
    : round4(art.CENA);
  const znesek = round4(kolicina * cena);
  const kalorije = payload.KALORIJE !== undefined && String(payload.KALORIJE).trim() !== ''
    ? round4(toNum(payload.KALORIJE, 0))
    : round4(kolicina * art.KALORIJE);
  const holesterol = payload.HOLESTEROL !== undefined && String(payload.HOLESTEROL).trim() !== ''
    ? round4(toNum(payload.HOLESTEROL, 0))
    : round4(kolicina * art.HOLESTEROL);
  const opomba = String(payload.OPOMBA ?? glava.R_OPOMBA ?? '').trim().slice(0, 15) || null;
  const dnId = String(payload.DN_ID ?? glava.DN_ID ?? '').trim().slice(0, 15) || null;
  const now = new Date();

  if (isEdit) {
    await queryRunner.execute(
      `UPDATE JEDILNI_VR
       SET NIVO4_ID = :nivo4Id,
           ZAP_MESTO = :zapMesto,
           KOLICINA = :kolicina,
           KOL_PLAN = :kolPlan,
           ST_OBROKOV = :stObrokov,
           CENA = :cena,
           ZNESEK = :znesek,
           KALORIJE = :kalorije,
           HOLESTEROL = :holesterol,
           OPOMBA = :opomba,
           DN_ID = :dnId,
           NIVO1_ID = :nivo1Id,
           NIVO2_ID = :nivo2Id,
           NACIN_PRODAJE = :nacinProdaje,
           DATUM_KNJIZENJA = :now
       WHERE JEDILNI_ID = :jId AND NIVO4_ID = :origNivo4Id AND ZAP_MESTO = :origZapMesto`,
      {
        nivo4Id,
        zapMesto,
        kolicina,
        kolPlan,
        stObrokov,
        cena,
        znesek,
        kalorije,
        holesterol,
        opomba,
        dnId,
        nivo1Id: art.NIVO1_ID,
        nivo2Id: art.NIVO2_ID,
        nacinProdaje: art.NACIN_PRODAJE,
        now,
        jId,
        origNivo4Id,
        origZapMesto
      },
      { db: 'GASTRO' }
    );
  } else {
    await queryRunner.execute(
      `INSERT INTO JEDILNI_VR (
         JEDILNI_ID, NIVO4_ID, KOLICINA, KOL_PLAN, ST_OBROKOV,
         VEZA_NIVO4_ID, STR_MESTO_ID, DATUM, STATUS,
         NIVO1_ID, NIVO2_ID, NACIN_PRODAJE, ZAP_MESTO,
         CENA, ZNESEK, KALORIJE, HOLESTEROL, OPOMBA, DN_ID, DATUM_KNJIZENJA
       ) VALUES (
         :jId, :nivo4Id, :kolicina, :kolPlan, :stObrokov,
         :vezaNivo4Id, :strmId, :datum, :status,
         :nivo1Id, :nivo2Id, :nacinProdaje, :zapMesto,
         :cena, :znesek, :kalorije, :holesterol, :opomba, :dnId, :now
       )`,
      {
        jId,
        nivo4Id,
        kolicina,
        kolPlan,
        stObrokov,
        vezaNivo4Id: toNullableInt(glava.VEZA_NIVO4_ID),
        strmId: toNullableInt(glava.STR_MESTO_ID),
        datum: glava.DATUM,
        status: glava.STATUS || 'K',
        nivo1Id: art.NIVO1_ID,
        nivo2Id: art.NIVO2_ID,
        nacinProdaje: art.NACIN_PRODAJE,
        zapMesto,
        cena,
        znesek,
        kalorije,
        holesterol,
        opomba,
        dnId,
        now
      },
      { db: 'GASTRO' }
    );
  }

  // Če ima izbrani artikel SIFRA_RECEPTURE in glava še nima VEZNA_RECEPTURA -> nastavi (DialogJedilniVr.edNivo4Exit)
  if (art.SIFRA_RECEPTURE > 0 && toInt(glava.VEZNA_RECEPTURA, 0) === 0) {
    await queryRunner.execute(
      'UPDATE JEDILNI_GL SET VEZNA_RECEPTURA = :recId WHERE JEDILNI_ID = :jId',
      { recId: art.SIFRA_RECEPTURE, jId },
      { db: 'GASTRO' }
    ).catch(() => {});
  }

  await recalculateJedilniGlNutrition(jId);
  return { ok: true };
}

async function deleteJedilniVr(jedilniId, nivo4Id, zapMesto, user = null) {
  const jId = toInt(jedilniId, 0);
  const nId = toInt(nivo4Id, 0);
  const zap = toInt(zapMesto, 0);
  const rules = getJedilniIniRules();

  const glava = await queryRunner.queryOne(
    'SELECT JEDILNI_ID, DATUM, ZAKLENJENO FROM JEDILNI_GL WHERE JEDILNI_ID = :jId',
    { jId },
    { db: 'GASTRO' }
  );
  if (!glava) return { ok: false, errors: [`Jedilni list [${jId}] ne obstaja.`] };
  if (isJedilnikLocked(glava, rules, user)) {
    return { ok: false, errors: ['Jedilni list je zaklenjen za brisanje vrstic.'] };
  }

  await queryRunner.execute(
    'DELETE FROM JEDILNI_VR WHERE JEDILNI_ID = :jId AND NIVO4_ID = :nId AND COALESCE(ZAP_MESTO, 0) = :zap',
    { jId, nId, zap },
    { db: 'GASTRO' }
  );
  await recalculateJedilniGlNutrition(jId);
  return { ok: true };
}

/**
 * Napolni vrstice jedilnika iz recepture ARECEPT (DataJedilniVr.KopiNormativ).
 */
async function fillJedilnikFromReceptura(jedilniId, recepturaIdInput = null, user = null) {
  const jId = toInt(jedilniId, 0);
  const rules = getJedilniIniRules();
  const glava = await queryRunner.queryOne(
    `SELECT G.*, N4.SIFRA_RECEPTURE AS N4_REC
     FROM JEDILNI_GL G
     LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = G.VEZA_NIVO4_ID
     WHERE G.JEDILNI_ID = :jId`,
    { jId },
    { db: 'GASTRO' }
  );
  if (!glava) return { ok: false, errors: [`Jedilni list [${jId}] ne obstaja.`] };
  if (isJedilnikLocked(glava, rules, user)) {
    return { ok: false, errors: ['Jedilni list je zaklenjen.'] };
  }

  const recId = toInt(recepturaIdInput, 0) || toInt(glava.VEZNA_RECEPTURA, 0) || toInt(glava.N4_REC, 0);
  if (recId <= 0) {
    return { ok: false, errors: ['Vpišite šifro recepture (VEZNA_RECEPTURA) za prenos sestavin.'] };
  }

  let recRows = [];
  if (rules.recepturePoCasu) {
    const dt = toDateOnly(glava.DATUM) || toDateOnly(new Date());
    recRows = await queryRunner.query(
      `SELECT RECEPTURA_ID, NIVO4_ID, KOLICINA, OPOMBA, ZAP_MESTO
       FROM ARECEPT
       WHERE RECEPTURA_ID = :recId
         AND (VELJA_DO IS NULL OR VELJA_DO >= :dt)
       ORDER BY COALESCE(ZAP_MESTO, 0) ASC, NIVO4_ID ASC`,
      { recId, dt },
      { db: 'GASTRO' }
    ).catch(() => []);
  }
  if (!recRows.length) {
    recRows = await queryRunner.query(
      `SELECT RECEPTURA_ID, NIVO4_ID, KOLICINA, OPOMBA, ZAP_MESTO
       FROM ARECEPT
       WHERE RECEPTURA_ID = :recId
       ORDER BY COALESCE(ZAP_MESTO, 0) ASC, NIVO4_ID ASC`,
      { recId },
      { db: 'GASTRO' }
    );
  }

  if (!recRows.length) {
    return { ok: false, errors: [`Receptura [${recId}] nima sestavin v tabeli ARECEPT.`] };
  }

  let added = 0;
  for (const r of recRows) {
    if (toInt(r.NIVO4_ID, 0) === toInt(glava.VEZA_NIVO4_ID, 0)) continue;
    const res = await saveJedilniVr(
      jId,
      {
        NIVO4_ID: r.NIVO4_ID,
        KOLICINA: r.KOLICINA,
        KOL_PLAN: r.KOLICINA,
        OPOMBA: r.OPOMBA || glava.R_OPOMBA || ''
      },
      user
    );
    if (res.ok) added += 1;
  }

  if (toInt(glava.VEZNA_RECEPTURA, 0) === 0) {
    await queryRunner.execute(
      'UPDATE JEDILNI_GL SET VEZNA_RECEPTURA = :recId WHERE JEDILNI_ID = :jId',
      { recId, jId },
      { db: 'GASTRO' }
    ).catch(() => {});
  }

  await logJedilniKronologija(`[JEDILNI_VR] Napolnjeno iz recepture ${recId} -> JL ${jId} (dodanih: ${added})`, user);
  return { ok: true, added, recepturaId: recId };
}

/**
 * Osvežitev cen vrstic jedilnega lista (DataJedilniVr.dfm: strm, nivo4, min, avg, max).
 */
async function refreshJedilnikPrices(jedilniId, mode = 'strm', user = null) {
  const jId = toInt(jedilniId, 0);
  const rules = getJedilniIniRules();
  const glava = await queryRunner.queryOne(
    'SELECT JEDILNI_ID, STR_MESTO_ID, DATUM, ZAKLENJENO FROM JEDILNI_GL WHERE JEDILNI_ID = :jId',
    { jId },
    { db: 'GASTRO' }
  );
  if (!glava) return { ok: false, errors: [`Jedilni list [${jId}] ne obstaja.`] };
  if (isJedilnikLocked(glava, rules, user)) {
    return { ok: false, errors: ['Jedilni list je zaklenjen za osveževanje cen.'] };
  }

  const cleanMode = String(mode || 'strm').trim().toLowerCase();
  let updated = 0;

  if (cleanMode === 'strm') {
    const strmForPrice = toInt(glava.STR_MESTO_ID, 0) || rules.skladStrm;
    const res = await queryRunner.execute(
      `UPDATE JEDILNI_VR
       SET CENA = (
             SELECT MAX(M.NABAVNA_CENA)
             FROM MATE_NCENE_GL M
             WHERE M.NIVO4_ID = JEDILNI_VR.NIVO4_ID
               AND M.STR_MESTO_ID = :strmForPrice
               AND COALESCE(M.NABAVNA_CENA, 0) <> 0
           ),
           ZNESEK = KOLICINA * (
             SELECT MAX(M.NABAVNA_CENA)
             FROM MATE_NCENE_GL M
             WHERE M.NIVO4_ID = JEDILNI_VR.NIVO4_ID
               AND M.STR_MESTO_ID = :strmForPrice
               AND COALESCE(M.NABAVNA_CENA, 0) <> 0
           )
       WHERE JEDILNI_ID = :jId
         AND EXISTS (
           SELECT 1
           FROM MATE_NCENE_GL M
           WHERE M.NIVO4_ID = JEDILNI_VR.NIVO4_ID
             AND M.STR_MESTO_ID = :strmForPrice
             AND COALESCE(M.NABAVNA_CENA, 0) <> 0
         )`,
      { jId, strmForPrice },
      { db: 'GASTRO' }
    );
    updated = res.rowsAffected || 0;
  } else {
    const colMap = {
      nivo4: 'CENA',
      min: 'MIN_CENA',
      avg: 'AVG_CENA',
      max: 'MAX_CENA'
    };
    const col = colMap[cleanMode];
    if (!col) {
      return { ok: false, errors: [`Neznan način osvežitve cen: ${cleanMode}`] };
    }
    const res = await queryRunner.execute(
      `UPDATE JEDILNI_VR
       SET CENA = (
             SELECT MAX(NC.${col})
             FROM NIVO4CENE NC
             WHERE NC.NIVO4_ID = JEDILNI_VR.NIVO4_ID
               AND COALESCE(NC.${col}, 0) <> 0
           ),
           ZNESEK = KOLICINA * (
             SELECT MAX(NC.${col})
             FROM NIVO4CENE NC
             WHERE NC.NIVO4_ID = JEDILNI_VR.NIVO4_ID
               AND COALESCE(NC.${col}, 0) <> 0
           )
       WHERE JEDILNI_ID = :jId
         AND EXISTS (
           SELECT 1
           FROM NIVO4CENE NC
           WHERE NC.NIVO4_ID = JEDILNI_VR.NIVO4_ID
             AND COALESCE(NC.${col}, 0) <> 0
         )`,
      { jId },
      { db: 'GASTRO' }
    );
    updated = res.rowsAffected || 0;
  }

  await logJedilniKronologija(`[JEDILNI_VR] Osvežene cene (${cleanMode.toUpperCase()}) za JL ${jId} (posodobljenih: ${updated})`, user);
  return { ok: true, mode: cleanMode, updated };
}

// ---------------------------------------------------------------------------
// Kopiranje jedilnika na datum / STRM (DataJedilniGl.Kopi) in Polnjenje Od-Do
// ---------------------------------------------------------------------------

async function copySingleJedilnikToTarget(srcGl, targetStrmId, targetDatum) {
  const newId = await getNextJedilniId();
  const now = new Date();

  await queryRunner.execute(
    `INSERT INTO JEDILNI_GL (
       JEDILNI_ID, STR_MESTO_ID, DATUM, VEZA_NIVO4_ID, NAZIV,
       OPOMBA, R_OPOMBA, STATUS, ST_OBROKOV, KALORIJE, HOLESTEROL,
       VEZNA_RECEPTURA, STROSKOVNI_NOSILEC, DN_ID, P_CENA, ZAKLENJENO, DATUM_KNJIZENJA
     ) VALUES (
       :newId, :targetStrmId, :targetDatum, :vezaNivo4Id, :naziv,
       :opomba, :rOpomba, :status, :stObrokov, :kalorije, :holesterol,
       :veznaReceptura, :strNosilec, :dnId, :pCena, 1, :now
     )`,
    {
      newId,
      targetStrmId,
      targetDatum,
      vezaNivo4Id: toNullableInt(srcGl.VEZA_NIVO4_ID),
      naziv: srcGl.NAZIV || null,
      opomba: srcGl.OPOMBA || null,
      rOpomba: srcGl.R_OPOMBA || null,
      status: srcGl.STATUS || 'K',
      stObrokov: toNum(srcGl.ST_OBROKOV, 1),
      kalorije: toNum(srcGl.KALORIJE, 0),
      holesterol: toNum(srcGl.HOLESTEROL, 0),
      veznaReceptura: toInt(srcGl.VEZNA_RECEPTURA, 0),
      strNosilec: srcGl.STROSKOVNI_NOSILEC || null,
      dnId: srcGl.DN_ID || null,
      pCena: toNum(srcGl.P_CENA, 0),
      now
    },
    { db: 'GASTRO' }
  );

  // DataJedilniVr.KopiDetailSql
  await queryRunner.execute(
    `INSERT INTO JEDILNI_VR (
       JEDILNI_ID, NIVO4_ID, KOLICINA, VEZA_NIVO4_ID, STR_MESTO_ID, DATUM,
       STATUS, NIVO1_ID, NIVO2_ID, CENA, ZNESEK, ZAP_MESTO,
       NACIN_PRODAJE, OPOMBA, ST_OBROKOV, KOL_PLAN, DN_ID, N_CENA,
       KALORIJE, HOLESTEROL, DATUM_KNJIZENJA
     )
     SELECT
       :newId, NIVO4_ID, KOLICINA, VEZA_NIVO4_ID, :targetStrmId, :targetDatum,
       STATUS, NIVO1_ID, NIVO2_ID, CENA, ZNESEK, ZAP_MESTO,
       NACIN_PRODAJE, OPOMBA, ST_OBROKOV, KOL_PLAN, DN_ID, N_CENA,
       KALORIJE, HOLESTEROL, :now
     FROM JEDILNI_VR
     WHERE JEDILNI_ID = :oldId`,
    { newId, targetStrmId, targetDatum, now, oldId: toInt(srcGl.JEDILNI_ID, 0) },
    { db: 'GASTRO' }
  );

  return newId;
}

/**
 * Kopira izbrani jedilnik ali vse jedilnike dneva na ciljni datum / STRM (DataJedilniGl.Kopi).
 */
async function copyJedilnikiDan(opts = {}, user = null) {
  const sourceJedilniId = toInt(opts.jedilniId, 0);
  const sourceStrmId = toInt(opts.sourceStrmId, 0);
  const sourceDatum = toDateOnly(opts.sourceDatum);
  const targetStrmId = toInt(opts.targetStrmId, sourceStrmId);
  const targetDatum = toDateOnly(opts.targetDatum);

  if (targetStrmId <= 0) return { ok: false, errors: ['Ciljno stroškovno mesto je obvezno.'] };
  if (!targetDatum) return { ok: false, errors: ['Ciljni datum kopiranja je obvezen.'] };

  let sources = [];
  if (sourceJedilniId > 0) {
    const one = await queryRunner.queryOne(
      'SELECT * FROM JEDILNI_GL WHERE JEDILNI_ID = :sourceJedilniId',
      { sourceJedilniId },
      { db: 'GASTRO' }
    );
    if (one) sources = [one];
  } else if (sourceStrmId > 0 && sourceDatum) {
    const dtEnd = new Date(sourceDatum.getFullYear(), sourceDatum.getMonth(), sourceDatum.getDate(), 23, 59, 59);
    sources = await queryRunner.query(
      'SELECT * FROM JEDILNI_GL WHERE STR_MESTO_ID = :sourceStrmId AND DATUM >= :dtStart AND DATUM <= :dtEnd ORDER BY JEDILNI_ID ASC',
      { sourceStrmId, dtStart: sourceDatum, dtEnd },
      { db: 'GASTRO' }
    );
  }

  if (!sources.length) {
    return { ok: false, errors: ['Za izbrani izvor ni najdenih jedilnih listov za kopiranje.'] };
  }

  const createdIds = [];
  for (const src of sources) {
    const newId = await copySingleJedilnikToTarget(src, targetStrmId, targetDatum);
    createdIds.push(newId);
  }

  await logJedilniKronologija(
    `[JEDILNI_GL] Kopirani jedilniki (${createdIds.length}) na STRM ${targetStrmId} za datum ${formatSloDate(targetDatum)}`,
    user
  );
  return { ok: true, count: createdIds.length, createdIds, targetStrmId, targetDatumIso: formatIsoDate(targetDatum) };
}

/**
 * Polnjenje Od — Do (PolnjenjeOdDo1Click / DataJedilniGl.Kopi_mesec + kopiranje vzorčnega intervala):
 * - mode === 'vzorec': kopira jedilnike iz izvornega dneva/intervala (izvorOd..izvorDo, izvorStrmId)
 *   ciklično čez ciljno obdobje (datumOd..datumDo) za targetStrmId (brez podvajanja obstoječih VEZA_NIVO4_ID)
 * - mode === 'dim_tip': klasični Kopi_mesec — za vsak dan v datumOd..datumDo ustvari glave iz
 *   `NIVO4 WHERE PENZION_OBROK = 2 AND DIM_TIP = 'DA'`, če na tisti dan še ne obstajajo.
 */
async function polnjenjeJedilnikovOdDo(opts = {}, user = null) {
  const mode = String(opts.mode || 'vzorec').trim().toLowerCase();
  const targetStrmId = toInt(opts.targetStrmId, 0);
  const datumOd = toDateOnly(opts.datumOd);
  const datumDo = toDateOnly(opts.datumDo);

  if (targetStrmId <= 0) return { ok: false, errors: ['Stroškovno mesto (STRM) je obvezno.'] };
  if (!datumOd || !datumDo) return { ok: false, errors: ['Ciljno obdobje (Datum od — Datum do) je obvezno.'] };
  if (datumDo < datumOd) return { ok: false, errors: ['Datum do ne sme biti manjši od Datuma od.'] };

  const diffDays = Math.round((datumDo.getTime() - datumOd.getTime()) / 86400000);
  if (diffDays > 100) {
    return { ok: false, errors: ['Obdobje polnjenja je omejeno na največ 100 dni naenkrat (varovalka Kopi_mesec).'] };
  }

  let created = 0;
  let skipped = 0;

  if (mode === 'dim_tip') {
    const templates = await queryRunner.query(
      "SELECT NIVO4_ID, NAZIV FROM NIVO4 WHERE PENZION_OBROK = 2 AND UPPER(TRIM(COALESCE(DIM_TIP, ''))) = 'DA' ORDER BY NIVO4_ID ASC",
      {},
      { db: 'GASTRO' }
    );
    if (!templates.length) {
      return { ok: false, errors: ["V šifrantu NIVO4 ni artiklov s PENZION_OBROK = 2 in DIM_TIP = 'DA'."] };
    }

    for (let d = 0; d <= diffDays; d++) {
      const curDate = new Date(datumOd.getFullYear(), datumOd.getMonth(), datumOd.getDate() + d);
      const curEnd = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate(), 23, 59, 59);
      const existing = await queryRunner.query(
        'SELECT VEZA_NIVO4_ID FROM JEDILNI_GL WHERE STR_MESTO_ID = :targetStrmId AND DATUM >= :curDate AND DATUM <= :curEnd',
        { targetStrmId, curDate, curEnd },
        { db: 'GASTRO' }
      );
      const existingSet = new Set(existing.map((e) => toInt(e.VEZA_NIVO4_ID, 0)));

      for (const tpl of templates) {
        const n4Id = toInt(tpl.NIVO4_ID, 0);
        if (existingSet.has(n4Id)) {
          skipped += 1;
          continue;
        }
        const res = await saveJedilniGl(
          {
            STR_MESTO_ID: targetStrmId,
            DATUM: curDate,
            VEZA_NIVO4_ID: n4Id,
            NAZIV: String(tpl.NAZIV || '').slice(0, 50),
            STATUS: 'K',
            ST_OBROKOV: 1,
            VEZNA_RECEPTURA: 0,
            ZAKLENJENO: 1
          },
          user
        );
        if (res.ok) created += 1;
      }
    }
  } else {
    // Kopiranje iz izvornega intervala / datuma čez ciljno obdobje
    const sourceStrmId = toInt(opts.sourceStrmId, targetStrmId) || targetStrmId;
    const izvorOd = toDateOnly(opts.izvorOd);
    const izvorDo = toDateOnly(opts.izvorDo) || izvorOd;
    if (!izvorOd) {
      return { ok: false, errors: ['Izvorni datum (Izvor od) je obvezen pri kopiranju iz vzorca.'] };
    }
    if (izvorDo < izvorOd) {
      return { ok: false, errors: ['Izvor do ne sme biti manjši od Izvora od.'] };
    }

    const srcSpanDays = Math.max(1, Math.round((izvorDo.getTime() - izvorOd.getTime()) / 86400000) + 1);
    const izvorEnd = new Date(izvorDo.getFullYear(), izvorDo.getMonth(), izvorDo.getDate(), 23, 59, 59);
    const allSrcMenus = await queryRunner.query(
      'SELECT * FROM JEDILNI_GL WHERE STR_MESTO_ID = :sourceStrmId AND DATUM >= :izvorOd AND DATUM <= :izvorEnd ORDER BY DATUM ASC, JEDILNI_ID ASC',
      { sourceStrmId, izvorOd, izvorEnd },
      { db: 'GASTRO' }
    );
    if (!allSrcMenus.length) {
      return { ok: false, errors: ['V izbranem izvornem obdobju ni nobenega jedilnega lista za kopiranje.'] };
    }

    const srcByOffset = new Map();
    for (const m of allSrcMenus) {
      const mDt = toDateOnly(m.DATUM);
      const off = Math.round((mDt.getTime() - izvorOd.getTime()) / 86400000);
      if (!srcByOffset.has(off)) srcByOffset.set(off, []);
      srcByOffset.get(off).push(m);
    }

    for (let d = 0; d <= diffDays; d++) {
      const curDate = new Date(datumOd.getFullYear(), datumOd.getMonth(), datumOd.getDate() + d);
      const srcOffset = d % srcSpanDays;
      const dayMenus = srcByOffset.get(srcOffset) || [];
      if (!dayMenus.length) continue;

      const curEnd = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate(), 23, 59, 59);
      const existing = await queryRunner.query(
        'SELECT VEZA_NIVO4_ID FROM JEDILNI_GL WHERE STR_MESTO_ID = :targetStrmId AND DATUM >= :curDate AND DATUM <= :curEnd',
        { targetStrmId, curDate, curEnd },
        { db: 'GASTRO' }
      );
      const existingSet = new Set(existing.map((e) => toInt(e.VEZA_NIVO4_ID, 0)));

      for (const srcMenu of dayMenus) {
        if (existingSet.has(toInt(srcMenu.VEZA_NIVO4_ID, 0))) {
          skipped += 1;
          continue;
        }
        await copySingleJedilnikToTarget(srcMenu, targetStrmId, curDate);
        created += 1;
      }
    }
  }

  await logJedilniKronologija(
    `[JEDILNI_GL] Polnjenje Od-Do (${mode}) STRM ${targetStrmId}: ${formatSloDate(datumOd)}..${formatSloDate(datumDo)} (ustvarjenih: ${created}, preskočenih: ${skipped})`,
    user
  );
  return { ok: true, created, skipped, targetStrmId, datumOdIso: formatIsoDate(datumOd) };
}

// ---------------------------------------------------------------------------
// 3. Izpisi & Naročilo po datumu in sestavi (seznam | narocilo | sestava)
// ---------------------------------------------------------------------------

async function buildJedilniIzpisi({
  mode = 'seznam',
  strmId = null,
  datumOd = null,
  datumDo = null,
  nivo4Od = null,
  nivo4Do = null,
  prikaz = 'analiticno'
} = {}) {
  const cleanMode = ['seznam', 'narocilo', 'sestava'].includes(String(mode).toLowerCase())
    ? String(mode).toLowerCase()
    : 'seznam';

  const dtOd = toDateOnly(datumOd) || toDateOnly(new Date());
  const dtDoOrig = toDateOnly(datumDo) || dtOd;
  const dtDo = new Date(dtDoOrig.getFullYear(), dtDoOrig.getMonth(), dtDoOrig.getDate(), 23, 59, 59);
  const strm = toInt(strmId, 0);
  const n4Od = toInt(nivo4Od, 0);
  const n4Do = toInt(nivo4Do, 0);

  if (cleanMode === 'seznam') {
    const binds = { dtOd, dtDo };
    const where = ['G.DATUM >= :dtOd', 'G.DATUM <= :dtDo'];
    if (strm > 0) {
      binds.strm = strm;
      where.push('G.STR_MESTO_ID = :strm');
    }
    if (n4Od > 0) {
      binds.n4Od = n4Od;
      where.push('G.VEZA_NIVO4_ID >= :n4Od');
    }
    if (n4Do > 0) {
      binds.n4Do = n4Do;
      where.push('G.VEZA_NIVO4_ID <= :n4Do');
    }

    const glave = await queryRunner.query(
      `SELECT
         G.JEDILNI_ID,
         G.DATUM,
         G.STR_MESTO_ID,
         SM.NAZIV AS STRM_NAZIV,
         G.VEZA_NIVO4_ID,
         G.NAZIV,
         G.STATUS,
         G.ST_OBROKOV,
         G.OPOMBA,
         G.KALORIJE,
         G.HOLESTEROL,
         (SELECT COALESCE(SUM(V.ZNESEK), 0) FROM JEDILNI_VR V WHERE V.JEDILNI_ID = G.JEDILNI_ID) AS ZNESEK_JL
       FROM JEDILNI_GL G
       LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = G.STR_MESTO_ID
       WHERE ${where.join(' AND ')}
       ORDER BY G.DATUM ASC, G.STR_MESTO_ID ASC, G.VEZA_NIVO4_ID ASC, G.JEDILNI_ID ASC`,
      binds,
      { db: 'GASTRO' }
    );

    const vrByJedilni = new Map();
    if (prikaz === 'analiticno' && glave.length > 0) {
      const vrRows = await queryRunner.query(
        `SELECT
           V.JEDILNI_ID,
           V.ZAP_MESTO,
           V.NIVO4_ID,
           N4.NAZIV AS NAZIVNIVO4,
           COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS ENOTA_NAZIV,
           V.KOLICINA,
           V.KOL_PLAN,
           V.ST_OBROKOV,
           V.CENA,
           V.ZNESEK
         FROM JEDILNI_VR V
         JOIN JEDILNI_GL G ON G.JEDILNI_ID = V.JEDILNI_ID
         LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = V.NIVO4_ID
         LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID
         WHERE ${where.join(' AND ')}
         ORDER BY V.JEDILNI_ID ASC, COALESCE(V.ZAP_MESTO, 0) ASC, V.NIVO4_ID ASC`,
        binds,
        { db: 'GASTRO' }
      );
      for (const vr of vrRows) {
        const key = toInt(vr.JEDILNI_ID, 0);
        if (!vrByJedilni.has(key)) vrByJedilni.set(key, []);
        vrByJedilni.get(key).push(vr);
      }
    }

    let skupajZnesek = 0;
    const rows = glave.map((g) => {
      const z = round2(toNum(g.ZNESEK_JL, 0));
      skupajZnesek = round2(skupajZnesek + z);
      return {
        ...g,
        DATUM_SLO: formatSloDate(g.DATUM),
        ZNESEK_JL: z,
        VRSTICE: vrByJedilni.get(toInt(g.JEDILNI_ID, 0)) || []
      };
    });

    return { mode: 'seznam', rows, skupajZnesek };
  }

  if (cleanMode === 'narocilo') {
    const binds = { dtOd, dtDo };
    const where = ['V.DATUM >= :dtOd', 'V.DATUM <= :dtDo'];
    if (strm > 0) {
      binds.strm = strm;
      where.push('V.STR_MESTO_ID = :strm');
    }

    const rows = await queryRunner.query(
      `SELECT
         V.NIVO4_ID,
         MAX(N4.NAZIV) AS NAZIV,
         MAX(COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '')) AS ENOTA_NAZIV,
         MAX(COALESCE(N4.SIFRA_RECEPTURE, 0)) AS SIFRA_RECEPTURE,
         SUM(COALESCE(V.KOLICINA, 0) * COALESCE(V.ST_OBROKOV, 0)) AS SKUPAJ_KOLICINA,
         SUM(COALESCE(V.KOL_PLAN, V.KOLICINA, 0) * COALESCE(V.ST_OBROKOV, 0)) AS SKUPAJ_PLAN,
         COUNT(*) AS ST_POSTAVK
       FROM JEDILNI_VR V
       LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = V.NIVO4_ID
       LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID
       WHERE ${where.join(' AND ')}
       GROUP BY V.NIVO4_ID
       ORDER BY V.NIVO4_ID ASC`,
      binds,
      { db: 'GASTRO' }
    );

    return {
      mode: 'narocilo',
      rows: rows.map((r) => ({
        ...r,
        SKUPAJ_KOLICINA: round5(r.SKUPAJ_KOLICINA),
        SKUPAJ_PLAN: round5(r.SKUPAJ_PLAN)
      }))
    };
  }

  // cleanMode === 'sestava' — Granulacija receptur (FormJedilniNarocilo.ReplaceRecepture)
  const binds = { dtOd, dtDo };
  const where = ['V.DATUM >= :dtOd', 'V.DATUM <= :dtDo'];
  if (strm > 0) {
    binds.strm = strm;
    where.push('V.STR_MESTO_ID = :strm');
  }

  const menuLines = await queryRunner.query(
    `SELECT
       V.JEDILNI_ID,
       V.NIVO4_ID,
       N4.NAZIV,
       COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS ENOTA_NAZIV,
       COALESCE(V.ST_OBROKOV, 0) AS ST_OBROKOV,
       COALESCE(V.KOLICINA, 0) AS KOLICINA,
       COALESCE(V.KOL_PLAN, V.KOLICINA, 0) AS KOL_PLAN,
       COALESCE(N4.SIFRA_RECEPTURE, 0) AS SIFRA_RECEPTURE,
       COALESCE(N4.AKCIZA, 0) AS AKCIZA
     FROM JEDILNI_VR V
     JOIN NIVO4 N4 ON N4.NIVO4_ID = V.NIVO4_ID
     LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID
     WHERE ${where.join(' AND ')}`,
    binds,
    { db: 'GASTRO' }
  );

  const rules = getJedilniIniRules();
  let areceptRows = [];
  if (rules.recepturePoCasu) {
    areceptRows = await queryRunner.query(
      `SELECT
         A.RECEPTURA_ID,
         A.NIVO4_ID,
         A.KOLICINA,
         N4.NAZIV,
         COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS ENOTA_NAZIV,
         COALESCE(N4.SIFRA_RECEPTURE, 0) AS SIFRA_RECEPTURE,
         COALESCE(N4.AKCIZA, 0) AS AKCIZA
       FROM ARECEPT A
       JOIN NIVO4 N4 ON N4.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID
       WHERE (A.VELJA_DO IS NULL OR A.VELJA_DO >= :dtOd)`,
      { dtOd },
      { db: 'GASTRO' }
    ).catch(() => []);
  }
  if (!areceptRows.length) {
    areceptRows = await queryRunner.query(
      `SELECT
         A.RECEPTURA_ID,
         A.NIVO4_ID,
         A.KOLICINA,
         N4.NAZIV,
         COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS ENOTA_NAZIV,
         COALESCE(N4.SIFRA_RECEPTURE, 0) AS SIFRA_RECEPTURE,
         COALESCE(N4.AKCIZA, 0) AS AKCIZA
       FROM ARECEPT A
       JOIN NIVO4 N4 ON N4.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID`,
      {},
      { db: 'GASTRO' }
    );
  }

  const recipeMap = new Map();
  for (const ar of areceptRows) {
    const rId = toInt(ar.RECEPTURA_ID, 0);
    if (!recipeMap.has(rId)) recipeMap.set(rId, []);
    recipeMap.get(rId).push(ar);
  }

  const granulated = granulateMenuRecipes(menuLines, recipeMap);
  return {
    mode: 'sestava',
    rows: granulated.items,
    cyclesDetected: granulated.cyclesDetected
  };
}

module.exports = {
  toInt,
  toNum,
  round5,
  round4,
  round2,
  toDateOnly,
  formatIsoDate,
  formatSloDate,
  OBROK_STATUS_OPTIONS,
  CENA_REFRESH_MODES,
  getJedilniIniRules,
  isJedilnikLocked,
  getJedilnikLockInfo,
  validateJedilniGl,
  validateJedilniVr,
  calcJedilniVrTotals,
  granulateMenuRecipes,
  getStrmNaziv,
  listJedilniListi,
  buildDefaultNewJedilniGl,
  loadJedilnikDetail,
  resolveNivo4ForJedilni,
  saveJedilniGl,
  deleteJedilniGl,
  saveJedilniVr,
  deleteJedilniVr,
  fillJedilnikFromReceptura,
  refreshJedilnikPrices,
  copyJedilnikiDan,
  polnjenjeJedilnikovOdDo,
  buildJedilniIzpisi
};
