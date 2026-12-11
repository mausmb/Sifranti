'use strict';

const { dbManager, queryRunner, seqService, iniService, kronologijaService } = require('@ros/core');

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

function formatSloDateTime(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const BDP_OPTIONS = [
  { value: 'D', label: 'Dobro (D)' },
  { value: 'B', label: 'Breme (B)' },
  { value: 'P', label: 'Plan (P)' }
];

function getDnIniRules() {
  const p = (iniService.getParams && iniService.getParams()) || {};
  return {
    vrstaStevilcenjaDn: toInt(p.vrstaStevilcenjaDn, 1),
    dnGlOnly: Boolean(p.dnGlOnly),
    tekociObrat: toInt(p.tekociObrat, 1),
    delovniNalogi: p.delovniNalogi !== false
  };
}

// ---------------------------------------------------------------------------
// Čiste funkcije (port iz DataDNGL.pas in DataDNVR.pas)
// ---------------------------------------------------------------------------

/**
 * Oblikuje oznako delovnega naloga DN_ID po pravilu DataDNGL.tblDnGlVRSTA_DNChange:
 *  mode 1: PREDPONA + '00' + DN_AI
 *  mode 2: String(DN_AI)
 *  mode 3: če je trenutni DN_ID prazen -> PREDPONA + '00' + DN_AI, sicer ohrani
 *  mode 4: če je trenutni DN_ID prazen -> String(DN_AI), sicer ohrani
 *  sicer:  PREDPONA + DN_AI
 *
 * Podpira klic z objektom `{ dnAi, predpona, vrstaStevilcenjaDn, currentDnId }`
 * ali pozicijsko `(dnAi, predpona, vrstaStevilcenjaDn, currentDnId)`.
 */
function formatDnId(arg1, predponaArg = '', modeArg = 1, currentDnIdArg = '') {
  let dnAi;
  let predpona;
  let mode;
  let currentDnId;

  if (arg1 && typeof arg1 === 'object') {
    dnAi = arg1.dnAi ?? arg1.DN_AI ?? '';
    predpona = arg1.predpona ?? arg1.PREDPONA ?? '';
    mode = toInt(arg1.vrstaStevilcenjaDn ?? arg1.mode, 1);
    currentDnId = arg1.currentDnId ?? arg1.DN_ID ?? '';
  } else {
    dnAi = arg1;
    predpona = predponaArg;
    mode = toInt(modeArg, 1);
    currentDnId = currentDnIdArg;
  }

  const aiStr = String(dnAi ?? '').trim();
  const pref = String(predpona ?? '').trim();
  const cur = String(currentDnId ?? '').trim();

  let out;
  switch (mode) {
    case 1:
      out = `${pref}00${aiStr}`;
      break;
    case 2:
      out = aiStr;
      break;
    case 3:
      out = cur || `${pref}00${aiStr}`;
      break;
    case 4:
      out = cur || aiStr;
      break;
    default:
      out = `${pref}${aiStr}`;
      break;
  }
  return out.slice(0, 20);
}

/**
 * Validacija glave delovnega naloga (DN_GL).
 */
function validateDnGl(payload = {}) {
  const errors = [];
  const naziv = String(payload.NAZIV || '').trim();
  const strmId = toInt(payload.STRM_ID, 0);
  const vrstaDn = toInt(payload.VRSTA_DN, 0);
  const status = toInt(payload.STATUS, 0);
  const datum = toDateOnly(payload.DATUM);
  const datumDo = toDateOnly(payload.DATUM_DO);
  const dnId = String(payload.DN_ID || '').trim();
  const narociloId = String(payload.NAROCILO_ID || '').trim();
  const opomba = String(payload.OPOMBA || '').trim();

  if (!naziv) errors.push('Naziv delovnega naloga je obvezen.');
  if (naziv.length > 80) errors.push('Naziv delovnega naloga sme imeti največ 80 znakov.');
  if (vrstaDn <= 0) errors.push('Vrsta delovnega naloga (VRSTA_DN) je obvezna.');
  if (status <= 0) errors.push('Status delovnega naloga je obvezen.');
  if (strmId <= 0) errors.push('Stroškovno mesto (STRM_ID) je obvezno.');
  if (!datum) errors.push('Začetni datum (DATUM) je obvezen.');
  if (datum && datumDo && datumDo < datum) {
    errors.push('Končni datum (DATUM_DO) ne more biti manjši od začetnega datuma.');
  }
  if (dnId.length > 20) errors.push('Oznaka DN_ID sme imeti največ 20 znakov.');
  if (narociloId.length > 15) errors.push('Št. naročila (NAROCILO_ID) sme imeti največ 15 znakov.');
  if (opomba.length > 240) errors.push('Opomba sme imeti največ 240 znakov.');

  return { valid: errors.length === 0, errors };
}

/**
 * Natančen izračun cene, popusta in davka vrstice DN_VR (port iz DataDNVR.pas):
 *  POPUST = (KOLICINA * NETOCENA) * POPUST_PROC / 100 (oz. ročni POPUST, če je POPUST_PROC = 0)
 *  OsnovaZaDavek = abs(KOLICINA * NETOCENA) - abs(POPUST) (z ohranitvijo predznaka)
 *  NETOZNESEK = (KOLICINA * NETOCENA) - POPUST
 *  DAVEK = bruto metoda ? Osnova - Osnova * 100 / (DAVEK_PROC + 100) : Osnova * DAVEK_PROC / 100
 *  BRUTOZNESEK = bruto metoda ? NETOZNESEK : NETOZNESEK + DAVEK
 */
function calculateDnVrAmounts(input = {}, opts = {}) {
  const metodaBruto = Boolean(opts.metodaObracunaDavkaJeBruto ?? input.metodaObracunaDavkaJeBruto);
  const kolicina = toNum(input.KOLICINA, 0);
  const netoCena = toNum(input.NETOCENA, 0);
  const popustProc = toNum(input.POPUST_PROC, 0);
  const davekProc = toNum(input.DAVEK_PROC, 0);

  const suroviZnesek = kolicina * netoCena;
  const popust = popustProc !== 0
    ? round4((suroviZnesek * popustProc) / 100)
    : round4(toNum(input.POPUST, 0));

  const podNic = suroviZnesek < 0;
  let osnovaZaDavek = Math.abs(suroviZnesek) - Math.abs(popust);
  if (podNic && osnovaZaDavek > 0) {
    osnovaZaDavek = -osnovaZaDavek;
  }

  const netoZnesek = round4(suroviZnesek - popust);

  let davek;
  if (davekProc !== 0) {
    davek = metodaBruto
      ? round4(osnovaZaDavek - (osnovaZaDavek * 100) / (davekProc + 100))
      : round4((osnovaZaDavek * davekProc) / 100);
  } else {
    davek = round4(toNum(input.DAVEK, 0));
  }

  const brutoZnesek = metodaBruto
    ? round2(netoZnesek)
    : round2(netoZnesek + davek);

  return {
    KOLICINA: round4(kolicina),
    NETOCENA: round4(netoCena),
    POPUST_PROC: round2(popustProc),
    POPUST: popust,
    NETOZNESEK: netoZnesek,
    DAVEK_PROC: round2(davekProc),
    DAVEK: davek,
    BRUTOZNESEK: brutoZnesek
  };
}

/**
 * Validacija vrstice delovnega naloga (DN_VR).
 */
function validateDnVr(payload = {}) {
  const errors = [];
  const naziv = String(payload.NAZIV || '').trim();
  const bdp = String(payload.BDP || 'B').trim().toUpperCase();
  const kontoId = String(payload.KONTO_ID || '').trim();
  const opomba = String(payload.OPOMBA || '').trim();
  const kolicina = toNum(payload.KOLICINA, 0);

  if (!naziv && toInt(payload.SIFRA_ID, 0) <= 0) {
    errors.push('Vpišite šifro artikla (SIFRA_ID) ali naziv storitve (NAZIV).');
  }
  if (naziv.length > 80) errors.push('Naziv postavke sme imeti največ 80 znakov.');
  if (bdp && !['B', 'D', 'P'].includes(bdp)) errors.push('Oznaka BDP mora biti B (Breme), D (Dobro) ali P (Plan).');
  if (kontoId.length > 10) errors.push('Konto sme imeti največ 10 znakov.');
  if (opomba.length > 240) errors.push('Opomba vrstice sme imeti največ 240 znakov.');
  if (kolicina === 0) errors.push('Količina v vrstici ne sme biti 0.');

  return { valid: errors.length === 0, errors };
}

/**
 * Izračuna rekapitulacijo Dobro / Breme / Plan (DialogDnGl.btnIzracunClick).
 */
function summarizeDnVrBdp(rows = []) {
  let skupajD = 0;
  let skupajB = 0;
  let skupajP = 0;
  let skupajNeto = 0;
  let skupajDavek = 0;
  let skupajBruto = 0;

  for (const r of rows) {
    const neto = toNum(r.NETOZNESEK, 0);
    const davek = toNum(r.DAVEK, 0);
    const bruto = toNum(r.BRUTOZNESEK, 0);
    const bdp = String(r.BDP || '').trim().toUpperCase();
    if (bdp === 'D') skupajD = round4(skupajD + neto);
    else if (bdp === 'B') skupajB = round4(skupajB + neto);
    else if (bdp === 'P') skupajP = round4(skupajP + neto);
    skupajNeto = round4(skupajNeto + neto);
    skupajDavek = round4(skupajDavek + davek);
    skupajBruto = round2(skupajBruto + bruto);
  }

  return {
    skupajD: round2(skupajD),
    skupajB: round2(skupajB),
    skupajP: round2(skupajP),
    razlikaDB: round2(skupajD - skupajB),
    skupajNeto: round2(skupajNeto),
    skupajDavek: round2(skupajDavek),
    skupajBruto: round2(skupajBruto)
  };
}

// ---------------------------------------------------------------------------
// Šifranti in kronologija za DN
// ---------------------------------------------------------------------------

async function logDnKronologija(opis, user) {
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

async function loadDnLookups() {
  const [vrste, statusi] = await Promise.all([
    queryRunner.query(
      'SELECT VRSTA_DN, NAZIV, PREDPONA FROM DN_VRSTA_DN ORDER BY VRSTA_DN ASC',
      {},
      { db: 'GASTRO' }
    ).catch(() => []),
    queryRunner.query(
      'SELECT STATUS, NAZIV FROM DN_STATUS ORDER BY STATUS ASC',
      {},
      { db: 'GASTRO' }
    ).catch(() => [])
  ]);

  return {
    vrste: vrste.length ? vrste : [{ VRSTA_DN: 1, NAZIV: 'Redni delovni nalog', PREDPONA: 'DN' }],
    statusi: statusi.length ? statusi : [{ STATUS: 1, NAZIV: 'Odprt' }, { STATUS: 2, NAZIV: 'Zaprt' }],
    bdpOptions: BDP_OPTIONS
  };
}

async function getPredponaForVrstaDn(vrstaDn) {
  const vId = toInt(vrstaDn, 0);
  if (vId <= 0) return '';
  const row = await queryRunner.queryOne(
    'SELECT PREDPONA, NAZIV FROM DN_VRSTA_DN WHERE VRSTA_DN = :vId',
    { vId },
    { db: 'GASTRO' }
  ).catch(() => null);
  return String(row?.PREDPONA || '').trim();
}

function decorateDnGlRow(r) {
  if (!r) return null;
  return {
    ...r,
    DATUM_ISO: formatIsoDate(r.DATUM),
    DATUM_SLO: formatSloDate(r.DATUM),
    DATUM_DO_ISO: formatIsoDate(r.DATUM_DO),
    DATUM_DO_SLO: formatSloDate(r.DATUM_DO),
    DAT_ZS_SLO: formatSloDateTime(r.DAT_ZS)
  };
}

// ---------------------------------------------------------------------------
// Seznam delovnih nalogov (DataDNGL.sqlDnGl)
// ---------------------------------------------------------------------------

async function listDelovniNalogi({
  datOd = null,
  datumOd = null,
  datumDo = null,
  status = null,
  vrstaDn = null,
  strmId = null,
  partnerId = null,
  q = '',
  limit = 1000
} = {}) {
  const dialect = dbManager.getActiveDialect();
  const binds = {};
  const where = ['1=1'];

  // Delphi privzeti aktivni filter: :DatOd BETWEEN DATUM - 1 AND DATUM_DO + 1
  const dtActive = toDateOnly(datOd);
  const dtRangeOd = toDateOnly(datumOd);
  const dtRangeDo = toDateOnly(datumDo);

  if (dtRangeOd || dtRangeDo) {
    if (dtRangeOd) {
      binds.dtRangeOd = dtRangeOd;
      where.push('(G.DATUM >= :dtRangeOd OR G.DATUM_DO >= :dtRangeOd)');
    }
    if (dtRangeDo) {
      binds.dtRangeDo = new Date(dtRangeDo.getFullYear(), dtRangeDo.getMonth(), dtRangeDo.getDate(), 23, 59, 59);
      where.push('G.DATUM <= :dtRangeDo');
    }
  } else if (dtActive) {
    binds.datOd = dtActive;
    where.push(
      `:datOd >= ${dialect.dateAddDaysExpr('G.DATUM', -1)}` +
      ` AND :datOd <= ${dialect.dateAddDaysExpr('COALESCE(G.DATUM_DO, G.DATUM)', 1)}`
    );
  }

  const st = toInt(status, 0);
  if (st > 0) {
    binds.status = st;
    where.push('G.STATUS = :status');
  }

  const vr = toInt(vrstaDn, 0);
  if (vr > 0) {
    binds.vrstaDn = vr;
    where.push('G.VRSTA_DN = :vrstaDn');
  }

  const strm = toInt(strmId, 0);
  if (strm > 0) {
    binds.strmId = strm;
    where.push('G.STRM_ID = :strmId');
  }

  const partner = toInt(partnerId, 0);
  if (partner > 0) {
    binds.partnerId = partner;
    where.push('G.PARTNER_ID = :partnerId');
  }

  const cleanQ = String(q || '').trim();
  if (cleanQ) {
    binds.qLike = `%${cleanQ.toUpperCase()}%`;
    where.push(
      `(${dialect.castVarchar('G.DN_AI', 20)} LIKE :qLike` +
      ` OR UPPER(COALESCE(G.DN_ID, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(G.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(G.NAROCILO_ID, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(P.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(SM.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(G.OPOMBA, '')) LIKE :qLike)`
    );
  }

  const baseSql = `
    SELECT
      G.DN_AI,
      G.DN_ID,
      G.NAZIV,
      G.VRSTA_DN,
      V.NAZIV AS VRSTA_DN_NAZIV,
      V.PREDPONA AS VRSTA_DN_PREDPONA,
      G.STATUS,
      S.NAZIV AS STATUS_NAZIV,
      G.STRM_ID,
      SM.NAZIV AS STRM_NAZIV,
      G.DELOVNO_MESTO,
      DM.NAZIV AS DM_NAZIV,
      G.PARTNER_ID,
      P.NAZIV AS PARTNER_NAZIV,
      G.OSEBA_ID,
      O.NAZIV AS OSEBA_NAZIV,
      G.NAROCILO_ID,
      G.DATUM,
      G.DATUM_DO,
      G.LETO,
      G.OPOMBA,
      G.DAT_ZS,
      G.SPREMENIL_ID
    FROM DN_GL G
    LEFT JOIN DN_VRSTA_DN V ON V.VRSTA_DN = G.VRSTA_DN
    LEFT JOIN DN_STATUS S ON S.STATUS = G.STATUS
    LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = G.STRM_ID
    LEFT JOIN DELOVNO_MESTO DM ON DM.DELOVNO_MESTO = G.DELOVNO_MESTO
    LEFT JOIN PARTNER P ON P.PARTNER_ID = G.PARTNER_ID
    LEFT JOIN OSEBJE O ON O.OSEBA_ID = G.OSEBA_ID
    WHERE ${where.join(' AND ')}
    ORDER BY G.DN_AI DESC
  `;

  const sql = typeof dialect.limitQuery === 'function' ? dialect.limitQuery(baseSql, limit) : baseSql;
  const rows = await queryRunner.query(sql, binds, { db: 'GASTRO' });
  return rows.map(decorateDnGlRow);
}

// ---------------------------------------------------------------------------
// Podrobnosti delovnega naloga (DN_GL + DN_VR)
// ---------------------------------------------------------------------------

async function buildDefaultNewDnGl(user = null) {
  const rules = getDnIniRules();
  const today = toDateOnly(new Date());
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const osebaId = toInt(user?.osebaId || user?.id, 0) || '';

  let strmNaziv = '';
  if (rules.tekociObrat > 0) {
    const sm = await queryRunner.queryOne(
      'SELECT NAZIV FROM STR_MESTO WHERE STR_MESTO_ID = :id',
      { id: rules.tekociObrat },
      { db: 'GASTRO' }
    ).catch(() => null);
    strmNaziv = sm?.NAZIV || '';
  }

  return {
    DN_AI: '',
    DN_ID: '',
    NAZIV: '',
    VRSTA_DN: 1,
    STATUS: 1,
    STRM_ID: rules.tekociObrat || '',
    STRM_NAZIV: strmNaziv,
    DELOVNO_MESTO: '',
    DM_NAZIV: '',
    PARTNER_ID: '',
    PARTNER_NAZIV: '',
    OSEBA_ID: osebaId,
    OSEBA_NAZIV: user?.naziv || user?.name || '',
    NAROCILO_ID: '',
    DATUM_ISO: formatIsoDate(today),
    DATUM_SLO: formatSloDate(today),
    DATUM_DO_ISO: formatIsoDate(tomorrow),
    DATUM_DO_SLO: formatSloDate(tomorrow),
    LETO: today.getFullYear(),
    OPOMBA: '',
    DAT_ZS_SLO: ''
  };
}

async function loadDnDetail(dnAi, { bdpFilter = '' } = {}) {
  const id = toInt(dnAi, 0);
  if (id <= 0) return null;

  const glava = await queryRunner.queryOne(
    `SELECT
       G.DN_AI,
       G.DN_ID,
       G.NAZIV,
       G.VRSTA_DN,
       V.NAZIV AS VRSTA_DN_NAZIV,
       V.PREDPONA AS VRSTA_DN_PREDPONA,
       G.STATUS,
       S.NAZIV AS STATUS_NAZIV,
       G.STRM_ID,
       SM.NAZIV AS STRM_NAZIV,
       G.DELOVNO_MESTO,
       DM.NAZIV AS DM_NAZIV,
       G.PARTNER_ID,
       P.NAZIV AS PARTNER_NAZIV,
       G.OSEBA_ID,
       O.NAZIV AS OSEBA_NAZIV,
       G.NAROCILO_ID,
       G.DATUM,
       G.DATUM_DO,
       G.LETO,
       G.OPOMBA,
       G.IZVOR,
       G.DAT_ZS,
       G.SPREMENIL_ID
     FROM DN_GL G
     LEFT JOIN DN_VRSTA_DN V ON V.VRSTA_DN = G.VRSTA_DN
     LEFT JOIN DN_STATUS S ON S.STATUS = G.STATUS
     LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = G.STRM_ID
     LEFT JOIN DELOVNO_MESTO DM ON DM.DELOVNO_MESTO = G.DELOVNO_MESTO
     LEFT JOIN PARTNER P ON P.PARTNER_ID = G.PARTNER_ID
     LEFT JOIN OSEBJE O ON O.OSEBA_ID = G.OSEBA_ID
     WHERE G.DN_AI = :id`,
    { id },
    { db: 'GASTRO' }
  );

  if (!glava) return null;

  const rules = getDnIniRules();
  let allVrstice = [];
  if (!rules.dnGlOnly) {
    allVrstice = await queryRunner.query(
      `SELECT
         V.DN_AI,
         V.DNVR_AI,
         V.LETO,
         V.STRM_ID,
         V.BDP,
         V.STATUS,
         V.VRSTA_PROMETA_ID,
         V.VEZA_ID,
         V.KONTO_ID,
         V.DATUM,
         V.DATUM_KNJIZENJA,
         V.DATUM_SPREMEBE,
         V.OSEBA_ID,
         V.SPREMENIL_ID,
         V.LINK_ID,
         V.VRSTA_STORITVE,
         V.SIFRA_ID,
         V.NAZIV,
         V.ENOTA_MERE_ID,
         COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS EM_NAZIV,
         V.KOLICINA,
         V.NETOCENA,
         V.POPUST_PROC,
         V.POPUST,
         V.NETOZNESEK,
         V.DAVEK_PROC,
         V.DAVEK,
         V.BRUTOZNESEK,
         V.OPOMBA
       FROM DN_VR V
       LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = V.ENOTA_MERE_ID
       WHERE V.DN_AI = :id
       ORDER BY V.DNVR_AI ASC`,
      { id },
      { db: 'GASTRO' }
    );
  }

  const cleanBdp = String(bdpFilter || '').trim().toUpperCase();
  const decoratedAll = allVrstice.map((v) => ({
    ...v,
    DATUM_ISO: formatIsoDate(v.DATUM),
    DATUM_SLO: formatSloDate(v.DATUM)
  }));
  const vrstice = cleanBdp
    ? decoratedAll.filter((v) => String(v.BDP || '').trim().toUpperCase() === cleanBdp)
    : decoratedAll;

  return {
    glava: decorateDnGlRow(glava),
    vrstice,
    summary: summarizeDnVrBdp(decoratedAll),
    rules
  };
}

async function resolveNivo4ForDnVr(nivo4Id) {
  const nId = toInt(nivo4Id, 0);
  if (nId <= 0) return { ok: false, error: 'SIFRA_ID mora biti pozitiven.' };
  const art = await queryRunner.queryOne(
    `SELECT
       N.NIVO4_ID,
       N.NAZIV,
       N.ENOTA_MERE_ID,
       COALESCE(EM.ENOTA_NAZIV, EM.NAZIV, '') AS EM_NAZIV,
       N.TARIFA_ID,
       COALESCE(T.DAVEK_PROC, 0) AS DAVEK_PROC,
       N.KONTO_ID
     FROM NIVO4 N
     LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N.ENOTA_MERE_ID
     LEFT JOIN TARIFA T ON T.TARIFA_ID = N.TARIFA_ID
     WHERE N.NIVO4_ID = :nId`,
    { nId },
    { db: 'GASTRO' }
  );
  if (!art) return { ok: false, error: `Artikel [${nId}] ne obstaja.` };
  return {
    ok: true,
    item: {
      SIFRA_ID: art.NIVO4_ID,
      NAZIV: String(art.NAZIV || '').trim().slice(0, 80),
      ENOTA_MERE_ID: art.ENOTA_MERE_ID ?? 1,
      EM_NAZIV: String(art.EM_NAZIV || '').trim(),
      DAVEK_PROC: toNum(art.DAVEK_PROC, 0),
      KONTO_ID: String(art.KONTO_ID || '').trim().slice(0, 10)
    }
  };
}

// ---------------------------------------------------------------------------
// Shranjevanje, kopiranje in brisanje DN_GL
// ---------------------------------------------------------------------------

async function saveDnGl(payload = {}, user = null) {
  const rules = getDnIniRules();
  const datum = toDateOnly(payload.DATUM) || toDateOnly(new Date());
  const datumDo = toDateOnly(payload.DATUM_DO) || new Date(datum.getFullYear(), datum.getMonth(), datum.getDate() + 1);
  const leto = toInt(payload.LETO, datum.getFullYear());
  const vrstaDn = toInt(payload.VRSTA_DN, 1);
  const status = toInt(payload.STATUS, 1);
  let strmId = toInt(payload.STRM_ID, 0);
  const delovnoMesto = toNullableInt(payload.DELOVNO_MESTO);

  // DataDNGL.tblDnGlDELOVNO_MESTOChange: če je izbrano DM in ima STR_MESTO_ID, ga prenesi, če STRM_ID ni izpolnjen
  if (strmId <= 0 && delovnoMesto) {
    const dmRow = await queryRunner.queryOne(
      'SELECT STR_MESTO_ID FROM DELOVNO_MESTO WHERE DELOVNO_MESTO = :dm',
      { dm: delovnoMesto },
      { db: 'GASTRO' }
    ).catch(() => null);
    if (toInt(dmRow?.STR_MESTO_ID, 0) > 0) strmId = toInt(dmRow.STR_MESTO_ID, 0);
  }

  let naziv = String(payload.NAZIV || '').trim();
  if (!naziv && vrstaDn > 0) {
    const vRow = await queryRunner.queryOne(
      'SELECT NAZIV FROM DN_VRSTA_DN WHERE VRSTA_DN = :vrstaDn',
      { vrstaDn },
      { db: 'GASTRO' }
    ).catch(() => null);
    naziv = String(vRow?.NAZIV || '').trim();
  }

  const check = validateDnGl({
    ...payload,
    NAZIV: naziv,
    STRM_ID: strmId,
    VRSTA_DN: vrstaDn,
    STATUS: status,
    DATUM: datum,
    DATUM_DO: datumDo
  });
  if (!check.valid) return { ok: false, errors: check.errors };

  const origDnAi = toInt(payload._origDnAi, 0);
  const isEdit = origDnAi > 0;
  const predpona = await getPredponaForVrstaDn(vrstaDn);
  const partnerId = toNullableInt(payload.PARTNER_ID);
  const osebaId = toNullableInt(payload.OSEBA_ID) ?? (toInt(user?.osebaId || user?.id, 0) || null);
  const narociloId = String(payload.NAROCILO_ID || '').trim().slice(0, 15) || null;
  const opomba = String(payload.OPOMBA || '').trim().slice(0, 240) || null;
  const spremenilId = toInt(user?.osebaId || user?.id, 0) || null;
  const now = new Date();

  if (isEdit) {
    const dnId = formatDnId({
      dnAi: origDnAi,
      predpona,
      vrstaStevilcenjaDn: rules.vrstaStevilcenjaDn,
      currentDnId: payload.DN_ID
    });

    await queryRunner.execute(
      `UPDATE DN_GL
       SET DN_ID = :dnId,
           NAZIV = :naziv,
           VRSTA_DN = :vrstaDn,
           STATUS = :status,
           STRM_ID = :strmId,
           DELOVNO_MESTO = :delovnoMesto,
           PARTNER_ID = :partnerId,
           OSEBA_ID = :osebaId,
           NAROCILO_ID = :narociloId,
           DATUM = :datum,
           DATUM_DO = :datumDo,
           LETO = :leto,
           OPOMBA = :opomba,
           DAT_ZS = :now,
           SPREMENIL_ID = :spremenilId
       WHERE DN_AI = :origDnAi`,
      {
        dnId,
        naziv: naziv.slice(0, 80),
        vrstaDn,
        status,
        strmId,
        delovnoMesto,
        partnerId,
        osebaId,
        narociloId,
        datum,
        datumDo,
        leto,
        opomba,
        now,
        spremenilId,
        origDnAi
      },
      { db: 'GASTRO' }
    );

    // DataDNVR.PoazurirajPodatkeIzGlave
    await queryRunner.execute(
      `UPDATE DN_VR
       SET STRM_ID = :strmId,
           DATUM = :datum,
           OSEBA_ID = COALESCE(:osebaId, OSEBA_ID)
       WHERE DN_AI = :origDnAi`,
      { strmId, datum, osebaId, origDnAi },
      { db: 'GASTRO' }
    ).catch(() => {});

    await logDnKronologija(`[DN_GL] Urejena glava DN #${origDnAi} (${dnId} — ${naziv})`, user);
    return { ok: true, dnAi: origDnAi, dnId };
  }

  const newDnAi = await seqService.getNextVal('DN_AI', { db: 'GASTRO' });
  const dnId = formatDnId({
    dnAi: newDnAi,
    predpona,
    vrstaStevilcenjaDn: rules.vrstaStevilcenjaDn,
    currentDnId: payload.DN_ID
  });

  await queryRunner.execute(
    `INSERT INTO DN_GL (
       DN_AI, DN_ID, NAZIV, VRSTA_DN, STATUS, STRM_ID, DELOVNO_MESTO,
       PARTNER_ID, OSEBA_ID, NAROCILO_ID, DATUM, DATUM_DO, LETO,
       OPOMBA, IZVOR, DAT_ZS, SPREMENIL_ID
     ) VALUES (
       :newDnAi, :dnId, :naziv, :vrstaDn, :status, :strmId, :delovnoMesto,
       :partnerId, :osebaId, :narociloId, :datum, :datumDo, :leto,
       :opomba, :izvor, :now, :spremenilId
     )`,
    {
      newDnAi,
      dnId,
      naziv: naziv.slice(0, 80),
      vrstaDn,
      status,
      strmId,
      delovnoMesto,
      partnerId,
      osebaId,
      narociloId,
      datum,
      datumDo,
      leto,
      opomba,
      izvor: 'WEB',
      now,
      spremenilId
    },
    { db: 'GASTRO' }
  );

  await logDnKronologija(`[DN_GL] Nov delovni nalog #${newDnAi} (${dnId} — ${naziv})`, user);
  return { ok: true, dnAi: newDnAi, dnId };
}

/**
 * Kopiranje delovnega naloga (port iz DataDNGL.Kopi_DnGl + opcijsko kopiranje vrstic DN_VR).
 */
async function copyDnGl(sourceDnAi, opts = {}, user = null) {
  const srcAi = toInt(sourceDnAi, 0);
  if (srcAi <= 0) return { ok: false, errors: ['Izvorni delovni nalog ni veljaven.'] };

  const srcGl = await queryRunner.queryOne(
    'SELECT * FROM DN_GL WHERE DN_AI = :srcAi',
    { srcAi },
    { db: 'GASTRO' }
  );
  if (!srcGl) return { ok: false, errors: [`Delovni nalog [${srcAi}] ne obstaja.`] };

  const rules = getDnIniRules();
  const newDnAi = await seqService.getNextVal('DN_AI', { db: 'GASTRO' });
  const vrstaDn = toInt(srcGl.VRSTA_DN, 1);
  const predpona = await getPredponaForVrstaDn(vrstaDn);
  const newDnId = formatDnId({
    dnAi: newDnAi,
    predpona,
    vrstaStevilcenjaDn: rules.vrstaStevilcenjaDn,
    currentDnId: ''
  });

  const targetDatum = toDateOnly(opts.targetDatum) || toDateOnly(srcGl.DATUM) || toDateOnly(new Date());
  const targetDatumDo = toDateOnly(opts.targetDatumDo) || toDateOnly(srcGl.DATUM_DO) || targetDatum;
  const targetNaziv = String(opts.targetNaziv || srcGl.NAZIV || '').trim().slice(0, 80);
  const spremenilId = toInt(user?.osebaId || user?.id, 0) || null;
  const now = new Date();

  await queryRunner.execute(
    `INSERT INTO DN_GL (
       DN_AI, DN_ID, NAZIV, VRSTA_DN, STATUS, STRM_ID, DELOVNO_MESTO,
       PARTNER_ID, OSEBA_ID, NAROCILO_ID, DATUM, DATUM_DO, LETO,
       OPOMBA, IZVOR, DAT_ZS, SPREMENIL_ID
     ) VALUES (
       :newDnAi, :newDnId, :targetNaziv, :vrstaDn, :status, :strmId, :delovnoMesto,
       :partnerId, :osebaId, :narociloId, :targetDatum, :targetDatumDo, :leto,
       :opomba, :izvor, :now, :spremenilId
     )`,
    {
      newDnAi,
      newDnId,
      targetNaziv,
      vrstaDn,
      status: 1,
      strmId: toNullableInt(srcGl.STRM_ID),
      delovnoMesto: toNullableInt(srcGl.DELOVNO_MESTO),
      partnerId: toNullableInt(srcGl.PARTNER_ID),
      osebaId: toNullableInt(srcGl.OSEBA_ID) ?? spremenilId,
      narociloId: srcGl.NAROCILO_ID || null,
      targetDatum,
      targetDatumDo,
      leto: targetDatum.getFullYear(),
      opomba: srcGl.OPOMBA || null,
      izvor: 'WEB',
      now,
      spremenilId
    },
    { db: 'GASTRO' }
  );

  let copiedVr = 0;
  if (opts.copyLines !== '0' && !rules.dnGlOnly) {
    const srcVr = await queryRunner.query(
      'SELECT * FROM DN_VR WHERE DN_AI = :srcAi ORDER BY DNVR_AI ASC',
      { srcAi },
      { db: 'GASTRO' }
    );
    for (const v of srcVr) {
      const newVrAi = await seqService.getNextVal('DNVR_AI', { db: 'GASTRO' });
      await queryRunner.execute(
        `INSERT INTO DN_VR (
           DN_AI, DNVR_AI, LETO, STRM_ID, BDP, STATUS,
           VRSTA_PROMETA_ID, VEZA_ID, KONTO_ID,
           DATUM, DATUM_KNJIZENJA, DATUM_SPREMEBE,
           OSEBA_ID, SPREMENIL_ID, LINK_ID,
           VRSTA_STORITVE, SIFRA_ID, NAZIV,
           ENOTA_MERE_ID, KOLICINA, NETOCENA,
           POPUST_PROC, POPUST, NETOZNESEK,
           DAVEK_PROC, DAVEK, BRUTOZNESEK, OPOMBA
         ) VALUES (
           :newDnAi, :newVrAi, :leto, :strmId, :bdp, :status,
           :vpId, :vezaId, :kontoId,
           :targetDatum, :now, :now,
           :osebaId, :spremenilId, :linkId,
           :vrstaStoritve, :sifraId, :naziv,
           :emId, :kolicina, :netoCena,
           :popustProc, :popust, :netoZnesek,
           :davekProc, :davek, :brutoZnesek, :opomba
         )`,
        {
          newDnAi,
          newVrAi,
          leto: targetDatum.getFullYear(),
          strmId: toNullableInt(srcGl.STRM_ID),
          bdp: v.BDP || 'B',
          status: 1,
          vpId: toNullableInt(v.VRSTA_PROMETA_ID),
          vezaId: v.VEZA_ID || null,
          kontoId: v.KONTO_ID || null,
          targetDatum,
          now,
          osebaId: toNullableInt(v.OSEBA_ID) ?? spremenilId,
          spremenilId,
          linkId: toNullableInt(v.LINK_ID),
          vrstaStoritve: toNullableInt(v.VRSTA_STORITVE),
          sifraId: toNullableInt(v.SIFRA_ID),
          naziv: v.NAZIV || null,
          emId: toNullableInt(v.ENOTA_MERE_ID),
          kolicina: toNum(v.KOLICINA, 1),
          netoCena: toNum(v.NETOCENA, 0),
          popustProc: toNum(v.POPUST_PROC, 0),
          popust: toNum(v.POPUST, 0),
          netoZnesek: toNum(v.NETOZNESEK, 0),
          davekProc: toNum(v.DAVEK_PROC, 0),
          davek: toNum(v.DAVEK, 0),
          brutoZnesek: toNum(v.BRUTOZNESEK, 0),
          opomba: v.OPOMBA || null
        },
        { db: 'GASTRO' }
      );
      copiedVr += 1;
    }
  }

  await logDnKronologija(`[DN_GL] Kopiran DN #${srcAi} -> #${newDnAi} (${newDnId}, vrstic: ${copiedVr})`, user);
  return { ok: true, dnAi: newDnAi, dnId: newDnId, copiedVr };
}

async function deleteDnGl(dnAi, user = null) {
  const id = toInt(dnAi, 0);
  if (id <= 0) return { ok: false, errors: ['Neveljavna številka delovnega naloga.'] };

  const gl = await queryRunner.queryOne(
    'SELECT DN_AI, DN_ID, STATUS FROM DN_GL WHERE DN_AI = :id',
    { id },
    { db: 'GASTRO' }
  );
  if (!gl) return { ok: false, errors: [`Delovni nalog [${id}] ne obstaja.`] };

  // FormDnGl.btnDeleteClick: if STATUS > 1 -> Zaprt D.N.!
  if (toInt(gl.STATUS, 1) > 1 && !(user?.isAdmin || user?.isXXL)) {
    return { ok: false, errors: ['Zaprt delovni nalog (STATUS > 1) ni dovoljen za brisanje!'] };
  }

  await queryRunner.withTransaction(async (tx) => {
    await tx.execute('DELETE FROM DN_VR WHERE DN_AI = :id', { id });
    await tx.execute('DELETE FROM DN_GL WHERE DN_AI = :id', { id });
  }, 'GASTRO');

  await logDnKronologija(`[DN_GL] Izbrisan DN #${id} (${gl.DN_ID || ''})`, user);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Vrstice delovnega naloga (DN_VR)
// ---------------------------------------------------------------------------

async function saveDnVr(dnAi, payload = {}, user = null) {
  const parentAi = toInt(dnAi, 0);
  const glava = await queryRunner.queryOne(
    'SELECT DN_AI, DN_ID, LETO, STRM_ID, OSEBA_ID, DATUM, STATUS FROM DN_GL WHERE DN_AI = :parentAi',
    { parentAi },
    { db: 'GASTRO' }
  );
  if (!glava) return { ok: false, errors: [`Delovni nalog [${parentAi}] ne obstaja.`] };

  const check = validateDnVr(payload);
  if (!check.valid) return { ok: false, errors: check.errors };

  const amounts = calculateDnVrAmounts(payload);
  const origVrAi = toInt(payload.DNVR_AI, 0);
  const bdp = String(payload.BDP || 'B').trim().toUpperCase().slice(0, 1) || 'B';
  const vpId = toNullableInt(payload.VRSTA_PROMETA_ID);
  const kontoId = String(payload.KONTO_ID || '').trim().slice(0, 10) || null;
  const vrstaStoritve = toNullableInt(payload.VRSTA_STORITVE);
  const sifraId = toNullableInt(payload.SIFRA_ID);
  const naziv = String(payload.NAZIV || '').trim().slice(0, 80) || null;
  const emId = toNullableInt(payload.ENOTA_MERE_ID) ?? 1;
  const opomba = String(payload.OPOMBA || '').trim().slice(0, 240) || null;
  const spremenilId = toInt(user?.osebaId || user?.id, 0) || null;
  const now = new Date();
  const vrDatum = toDateOnly(payload.DATUM) || toDateOnly(glava.DATUM) || toDateOnly(now);

  if (origVrAi > 0) {
    await queryRunner.execute(
      `UPDATE DN_VR
       SET BDP = :bdp,
           VRSTA_PROMETA_ID = :vpId,
           KONTO_ID = :kontoId,
           VRSTA_STORITVE = :vrstaStoritve,
           SIFRA_ID = :sifraId,
           NAZIV = :naziv,
           ENOTA_MERE_ID = :emId,
           KOLICINA = :kolicina,
           NETOCENA = :netoCena,
           POPUST_PROC = :popustProc,
           POPUST = :popust,
           NETOZNESEK = :netoZnesek,
           DAVEK_PROC = :davekProc,
           DAVEK = :davek,
           BRUTOZNESEK = :brutoZnesek,
           OPOMBA = :opomba,
           DATUM_SPREMEBE = :now,
           SPREMENIL_ID = :spremenilId
       WHERE DNVR_AI = :origVrAi AND DN_AI = :parentAi`,
      {
        bdp,
        vpId,
        kontoId,
        vrstaStoritve,
        sifraId,
        naziv,
        emId,
        kolicina: amounts.KOLICINA,
        netoCena: amounts.NETOCENA,
        popustProc: amounts.POPUST_PROC,
        popust: amounts.POPUST,
        netoZnesek: amounts.NETOZNESEK,
        davekProc: amounts.DAVEK_PROC,
        davek: amounts.DAVEK,
        brutoZnesek: amounts.BRUTOZNESEK,
        opomba,
        now,
        spremenilId,
        origVrAi,
        parentAi
      },
      { db: 'GASTRO' }
    );
    await logDnKronologija(`[DN_VR] Urejena vrstica #${origVrAi} na DN #${parentAi}`, user);
    return { ok: true, dnVrAi: origVrAi };
  }

  const newVrAi = await seqService.getNextVal('DNVR_AI', { db: 'GASTRO' });
  const leto = toInt(glava.LETO, vrDatum.getFullYear());

  await queryRunner.execute(
    `INSERT INTO DN_VR (
       DN_AI, DNVR_AI, LETO, STRM_ID, BDP, STATUS,
       VRSTA_PROMETA_ID, KONTO_ID, DATUM, DATUM_KNJIZENJA, DATUM_SPREMEBE,
       OSEBA_ID, SPREMENIL_ID, VRSTA_STORITVE, SIFRA_ID, NAZIV,
       ENOTA_MERE_ID, KOLICINA, NETOCENA, POPUST_PROC, POPUST,
       NETOZNESEK, DAVEK_PROC, DAVEK, BRUTOZNESEK, OPOMBA
     ) VALUES (
       :parentAi, :newVrAi, :leto, :strmId, :bdp, :status,
       :vpId, :kontoId, :vrDatum, :now, :now,
       :osebaId, :spremenilId, :vrstaStoritve, :sifraId, :naziv,
       :emId, :kolicina, :netoCena, :popustProc, :popust,
       :netoZnesek, :davekProc, :davek, :brutoZnesek, :opomba
     )`,
    {
      parentAi,
      newVrAi,
      leto,
      strmId: toNullableInt(glava.STRM_ID),
      bdp,
      status: toInt(glava.STATUS, 1),
      vpId,
      kontoId,
      vrDatum,
      now,
      osebaId: toNullableInt(glava.OSEBA_ID) ?? spremenilId,
      spremenilId,
      vrstaStoritve,
      sifraId,
      naziv,
      emId,
      kolicina: amounts.KOLICINA,
      netoCena: amounts.NETOCENA,
      popustProc: amounts.POPUST_PROC,
      popust: amounts.POPUST,
      netoZnesek: amounts.NETOZNESEK,
      davekProc: amounts.DAVEK_PROC,
      davek: amounts.DAVEK,
      brutoZnesek: amounts.BRUTOZNESEK,
      opomba
    },
    { db: 'GASTRO' }
  );

  await logDnKronologija(`[DN_VR] Dodana vrstica #${newVrAi} na DN #${parentAi}`, user);
  return { ok: true, dnVrAi: newVrAi };
}

async function deleteDnVr(dnAi, dnVrAi, user = null) {
  const parentAi = toInt(dnAi, 0);
  const vrAi = toInt(dnVrAi, 0);
  if (vrAi <= 0) return { ok: false, errors: ['Neveljavna vrstica delovnega naloga.'] };

  await queryRunner.execute(
    'DELETE FROM DN_VR WHERE DNVR_AI = :vrAi AND DN_AI = :parentAi',
    { vrAi, parentAi },
    { db: 'GASTRO' }
  );
  await logDnKronologija(`[DN_VR] Izbrisana vrstica #${vrAi} na DN #${parentAi}`, user);
  return { ok: true };
}

module.exports = {
  toInt,
  toNum,
  round4,
  round2,
  toDateOnly,
  formatIsoDate,
  formatSloDate,
  BDP_OPTIONS,
  getDnIniRules,
  formatDnId,
  validateDnGl,
  validateDnVr,
  calculateDnVrAmounts,
  summarizeDnVrBdp,
  loadDnLookups,
  listDelovniNalogi,
  buildDefaultNewDnGl,
  loadDnDetail,
  resolveNivo4ForDnVr,
  saveDnGl,
  copyDnGl,
  deleteDnGl,
  saveDnVr,
  deleteDnVr
};
