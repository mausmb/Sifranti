'use strict';

const { dbManager, queryRunner, seqService, iniService, kronologijaService } = require('@ros/core');

// ---------------------------------------------------------------------------
// Pomožne funkcije za tipe, zaokroževanje, datume in e-pošto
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

function computeDatumDokdaj(datum, dni) {
  const base = toDateOnly(datum);
  if (!base) return null;
  const addDays = toInt(dni, 0);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays);
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeEmailList(raw) {
  const cleaned = String(raw || '')
    .replace(/,/g, ';')
    .replace(/\s+/g, '')
    .replace(/;+$/g, '')
    .replace(/^;+/g, '');
  if (!cleaned) return '';
  return cleaned
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .join(';');
}

function isValidEmailList(raw) {
  const norm = normalizeEmailList(raw);
  if (!norm) return false;
  const emailRe = /^[^\s@;]+@[^\s@;]+\.[^\s@;]{2,}$/;
  return norm.split(';').every((addr) => emailRe.test(addr));
}

function getNarocilaIniRules() {
  const p = (iniService.getParams && iniService.getParams()) || {};
  return {
    narocilaStoritveNivo4Id: toInt(p.narocilaStoritveNivo4Id, 0),
    narocilaPodpisnikId: toInt(p.narocilaPodpisnikId, 0),
    replyToEmail: String(p.replyToEmail || '').trim(),
    ccEmail: String(p.ccEmail || '').trim(),
    mailPredmet: String(p.mailPredmet || 'Naročilo').trim() || 'Naročilo',
    defUrl: String(p.defUrl || 'https://web.ros.si/ora/r16s/ros/service1.asmx').trim(),
    firma: String(p.firma || '').trim(),
    tekociObrat: toInt(p.tekociObrat, 1)
  };
}

// ---------------------------------------------------------------------------
// Čiste funkcije (enotsko testirljive brez baze — port iz DialogNarocilaGl/Vr)
// ---------------------------------------------------------------------------

/**
 * Validacija glave naročila storitev (NAROC_GL).
 */
function validateNarociloGl(payload = {}) {
  const errors = [];
  const leto = toInt(payload.LETO, 0);
  const strmId = toInt(payload.STR_MESTO_ID, 0);
  const partnerId = toInt(payload.PARTNER_ID, 0);
  const datum = toDateOnly(payload.DATUM);
  const opomba = String(payload.OPOMBA || '').trim();
  const email = String(payload.EMAIL || '').trim();
  const status = String(payload.STATUS || '').trim();

  if (leto < 2000 || leto > 2100) errors.push('Leto naročila mora biti med 2000 in 2100.');
  if (strmId <= 0) errors.push('Stroškovno mesto (STRM) je obvezno.');
  if (partnerId <= 0) errors.push('Partner (dobavitelj) je obvezen.');
  if (!datum) errors.push('Datum naročila je obvezen.');
  if (opomba.length > 80) errors.push('Opomba sme imeti največ 80 znakov.');
  if (email.length > 50) errors.push('E-pošta sme imeti največ 50 znakov.');
  if (email && !isValidEmailList(email)) errors.push('E-poštni naslov prejemnika ni veljavne oblike.');
  if (status.length > 2) errors.push('Status sme imeti največ 2 znaka.');

  return { valid: errors.length === 0, errors };
}

/**
 * Natančen izračun zneskov vrstice naročila storitev (DialogNarocilaVr.sqlNarocVrKOLICINAChange):
 *  osnova = KOLICINA * VHODNA_CENA
 *  če RABAT_PROCENT <> 0 -> RABAT_ZNESEK = osnova * (RABAT_PROCENT / 100)
 *  IZHODNA_CENA = osnova - RABAT_ZNESEK
 *  če DAVEK_PROCENT <> 0 -> DAVEK_ZNESEK = IZHODNA_CENA * (DAVEK_PROCENT / 100)
 *  PRODAJNA_CENA = IZHODNA_CENA + DAVEK_ZNESEK
 */
function calculateNarociloVrAmounts(input = {}) {
  const kolicina = toNum(input.KOLICINA, 0);
  const vhodnaCena = toNum(input.VHODNA_CENA, 0);
  const rabatProcent = toNum(input.RABAT_PROCENT, 0);
  const davekProcent = toNum(input.DAVEK_PROCENT, 0);

  const osnova = round4(kolicina * vhodnaCena);
  const rabatZnesek = rabatProcent !== 0
    ? round4(osnova * (rabatProcent / 100))
    : round4(toNum(input.RABAT_ZNESEK, 0));
  const izhodnaCena = round4(osnova - rabatZnesek);
  const davekZnesek = davekProcent !== 0
    ? round4(izhodnaCena * (davekProcent / 100))
    : round4(toNum(input.DAVEK_ZNESEK, 0));
  const prodajnaCena = round4(izhodnaCena + davekZnesek);

  return {
    KOLICINA: kolicina,
    VHODNA_CENA: round4(vhodnaCena),
    RABAT_PROCENT: round2(rabatProcent),
    RABAT_ZNESEK: rabatZnesek,
    IZHODNA_CENA: izhodnaCena,
    DAVEK_PROCENT: round2(davekProcent),
    DAVEK_ZNESEK: davekZnesek,
    PRODAJNA_CENA: prodajnaCena
  };
}

/**
 * Validacija vrstice naročila storitev (NAROC_VR).
 */
function validateNarociloVr(payload = {}) {
  const errors = [];
  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const naziv = String(payload.NAZIV || '').trim();
  const opis = String(payload.OPIS || '').trim();
  const barCode = String(payload.BAR_CODE || '').trim();
  const kolicina = toNum(payload.KOLICINA, 0);

  if (nivo4Id <= 0) errors.push('Šifra artikla / storitve (NIVO4_ID) je obvezna.');
  if (!naziv) errors.push('Naziv storitve (NAZIV) je obvezen.');
  if (naziv.length > 50) errors.push('Naziv storitve sme imeti največ 50 znakov.');
  if (opis.length > 500) errors.push('Opis storitve sme imeti največ 500 znakov.');
  if (barCode.length > 14) errors.push('Črtna koda sme imeti največ 14 znakov.');
  if (kolicina === 0) errors.push('Količina ne sme biti 0.');

  return { valid: errors.length === 0, errors };
}

function summarizeNarociloVr(rows = []) {
  let sumNeto = 0;
  let sumRabat = 0;
  let sumDavek = 0;
  let sumBruto = 0;
  for (const r of rows) {
    sumNeto = round4(sumNeto + toNum(r.IZHODNA_CENA, 0));
    sumRabat = round4(sumRabat + toNum(r.RABAT_ZNESEK, 0));
    sumDavek = round4(sumDavek + toNum(r.DAVEK_ZNESEK, 0));
    sumBruto = round4(sumBruto + toNum(r.PRODAJNA_CENA, 0));
  }
  return {
    neto: round2(sumNeto),
    rabat: round2(sumRabat),
    davek: round2(sumDavek),
    bruto: round2(sumBruto)
  };
}

// ---------------------------------------------------------------------------
// Kronologija
// ---------------------------------------------------------------------------

async function logNarociloKronologija(opis, user) {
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

function decorateNarociloGlRow(r) {
  if (!r) return null;
  return {
    ...r,
    DATUM_ISO: formatIsoDate(r.DATUM),
    DATUM_SLO: formatSloDate(r.DATUM),
    DATUM_DOKDAJ_ISO: formatIsoDate(r.DATUM_DOKDAJ),
    DATUM_DOKDAJ_SLO: formatSloDate(r.DATUM_DOKDAJ)
  };
}

// ---------------------------------------------------------------------------
// Seznam naročil storitev (FormNarocila.sqlNarocGliskalnik)
// ---------------------------------------------------------------------------

async function listNarocila({
  leto = null,
  datumOd = null,
  datumDo = null,
  strmId = null,
  partnerId = null,
  q = '',
  limit = 1000
} = {}) {
  const dialect = dbManager.getActiveDialect();
  const binds = {};
  const where = ['1=1'];

  const yr = toInt(leto, 0);
  if (yr > 0) {
    binds.leto = yr;
    where.push('N.LETO = :leto');
  }

  const dtOd = toDateOnly(datumOd);
  if (dtOd) {
    binds.dtOd = dtOd;
    where.push('(N.DATUM >= :dtOd OR N.DATUM_DOKDAJ >= :dtOd)');
  }

  const dtDo = toDateOnly(datumDo);
  if (dtDo) {
    binds.dtDo = new Date(dtDo.getFullYear(), dtDo.getMonth(), dtDo.getDate(), 23, 59, 59);
    where.push('N.DATUM <= :dtDo');
  }

  const strm = toInt(strmId, 0);
  if (strm > 0) {
    binds.strmId = strm;
    where.push('N.STR_MESTO_ID = :strmId');
  }

  const partner = toInt(partnerId, 0);
  if (partner > 0) {
    binds.partnerId = partner;
    where.push('N.PARTNER_ID = :partnerId');
  }

  const cleanQ = String(q || '').trim();
  if (cleanQ) {
    binds.qLike = `%${cleanQ.toUpperCase()}%`;
    where.push(
      `(${dialect.castVarchar('N.NAROC_ID', 20)} LIKE :qLike` +
      ` OR UPPER(COALESCE(N.OPOMBA, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(P_PARTNER.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(SM.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(N.EMAIL, '')) LIKE :qLike)`
    );
  }

  const baseSql = `
    SELECT
      N.LETO,
      N.NAROC_ID,
      N.OZNAKA,
      N.STR_MESTO_ID,
      SM.NAZIV AS STR_MESTO_NAZIV,
      N.PARTNER_ID,
      P_PARTNER.NAZIV AS PARTNER_NAZIV,
      N.PREJEMNIK_ID,
      P_PREJEMNIK.NAZIV AS PREJEMNIK_NAZIV,
      N.DATUM,
      N.DNI,
      N.DATUM_DOKDAJ,
      N.OPOMBA,
      N.EMAIL,
      N.OPERATER_ID,
      O_OPERATER.NAZIV AS OPERATER_NAZIV,
      N.KONTAKT_ID,
      O_KONTAKT.NAZIV AS KONTAKT_NAZIV,
      N.PODPISNIK_ID,
      O_PODPISNIK.NAZIV AS PODPISNIK_NAZIV,
      N.KLAVZULA_ID,
      N.STATUS,
      N.FIRMA_ID,
      (SELECT COALESCE(SUM(NV.IZHODNA_CENA), 0) FROM NAROC_VR NV WHERE NV.LETO = N.LETO AND NV.NAROC_ID = N.NAROC_ID) AS SKUPAJ_NETO,
      (SELECT COALESCE(SUM(NV.PRODAJNA_CENA), 0) FROM NAROC_VR NV WHERE NV.LETO = N.LETO AND NV.NAROC_ID = N.NAROC_ID) AS SKUPAJ_BRUTO,
      (SELECT COUNT(*) FROM NAROC_VR NV WHERE NV.LETO = N.LETO AND NV.NAROC_ID = N.NAROC_ID) AS ST_VRSTIC
    FROM NAROC_GL N
    LEFT JOIN PARTNER P_PARTNER ON N.PARTNER_ID = P_PARTNER.PARTNER_ID
    LEFT JOIN STR_MESTO SM ON N.STR_MESTO_ID = SM.STR_MESTO_ID
    LEFT JOIN PARTNER P_PREJEMNIK ON N.PREJEMNIK_ID = P_PREJEMNIK.PARTNER_ID
    LEFT JOIN OSEBJE O_OPERATER ON N.OPERATER_ID = O_OPERATER.OSEBA_ID
    LEFT JOIN OSEBJE O_KONTAKT ON N.KONTAKT_ID = O_KONTAKT.OSEBA_ID
    LEFT JOIN OSEBJE O_PODPISNIK ON N.PODPISNIK_ID = O_PODPISNIK.OSEBA_ID
    WHERE ${where.join(' AND ')}
    ORDER BY N.LETO DESC, N.NAROC_ID DESC
  `;

  const sql = typeof dialect.limitQuery === 'function' ? dialect.limitQuery(baseSql, limit) : baseSql;
  const rows = await queryRunner.query(sql, binds, { db: 'GASTRO' });
  return rows.map(decorateNarociloGlRow);
}

// ---------------------------------------------------------------------------
// Podrobnosti naročila (NAROC_GL + NAROC_VR)
// ---------------------------------------------------------------------------

async function buildDefaultNewNarociloGl(user = null) {
  const rules = getNarocilaIniRules();
  const today = toDateOnly(new Date());
  const leto = today.getFullYear();
  const dni = 3;
  const datumDokdaj = computeDatumDokdaj(today, dni);
  const operaterId = toInt(user?.osebaId || user?.id, 0) || '';
  const podpisnikId = rules.narocilaPodpisnikId > 0 ? rules.narocilaPodpisnikId : operaterId;
  const kontaktId = rules.narocilaPodpisnikId > 0 ? rules.narocilaPodpisnikId : operaterId;

  let podpisnikNaziv = '';
  let kontaktNaziv = '';
  let klavzulaNaziv = '';
  let klavzulaVsebina = '';

  try {
    if (toInt(podpisnikId, 0) > 0) {
      const o = await queryRunner.queryOne(
        'SELECT NAZIV FROM OSEBJE WHERE OSEBA_ID = :id',
        { id: toInt(podpisnikId, 0) },
        { db: 'GASTRO' }
      ).catch(() => null);
      podpisnikNaziv = o?.NAZIV || '';
      if (kontaktId === podpisnikId) kontaktNaziv = podpisnikNaziv;
    }
    const kl = await queryRunner.queryOne(
      'SELECT KLAVZULA_ID, NAZIVISKANJE, NAZIV2 FROM KLAVZULA WHERE KLAVZULA_ID = 1',
      {},
      { db: 'GASTRO' }
    ).catch(() => null);
    if (kl) {
      klavzulaNaziv = kl.NAZIVISKANJE || '';
      klavzulaVsebina = kl.NAZIV2 || '';
    }
  } catch (_) {}

  const firmaInt = toInt(rules.firma, toInt(user?.activeFirma?.id, 1)) || 1;

  return {
    LETO: leto,
    NAROC_ID: '',
    OZNAKA: '',
    FIRMA_ID: firmaInt,
    STR_MESTO_ID: '',
    STR_MESTO_NAZIV: '',
    PARTNER_ID: '',
    PARTNER_NAZIV: '',
    PREJEMNIK_ID: '',
    PREJEMNIK_NAZIV: '',
    DATUM_ISO: formatIsoDate(today),
    DATUM_SLO: formatSloDate(today),
    DNI: dni,
    DATUM_DOKDAJ_ISO: formatIsoDate(datumDokdaj),
    DATUM_DOKDAJ_SLO: formatSloDate(datumDokdaj),
    OPERATER_ID: operaterId,
    OPERATER_NAZIV: user?.naziv || user?.name || '',
    KONTAKT_ID: kontaktId,
    KONTAKT_NAZIV: kontaktNaziv,
    PODPISNIK_ID: podpisnikId,
    PODPISNIK_NAZIV: podpisnikNaziv,
    KLAVZULA_ID: 1,
    KLAVZULA: klavzulaNaziv,
    KLAVZULAVSEBINA: klavzulaVsebina,
    STATUS: '',
    OPOMBA: '',
    EMAIL: ''
  };
}

async function loadNarociloDetail(leto, narocId) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  if (yr <= 0 || id <= 0) return null;

  const glava = await queryRunner.queryOne(
    `SELECT
       N.LETO,
       N.NAROC_ID,
       N.OZNAKA,
       N.FIRMA_ID,
       N.STR_MESTO_ID,
       SM.NAZIV AS STR_MESTO_NAZIV,
       SM.NASLOV AS STR_MESTO_NASLOV,
       SM.KRAJ AS STR_MESTO_KRAJ,
       N.PARTNER_ID,
       P_PARTNER.NAZIV AS PARTNER_NAZIV,
       P_PARTNER.NASLOV AS PARTNER_NASLOV,
       P_PARTNER.POSTA_ID AS PARTNER_POSTA_ID,
       P_PARTNER.KRAJ AS PARTNER_KRAJ,
       P_PARTNER.DAVCNAST AS PARTNER_DAVCNAST,
       P_PARTNER.EMAIL AS PARTNER_EMAIL,
       N.PREJEMNIK_ID,
       COALESCE(P_PREJEMNIK.NAZIV, SM_PREJ.NAZIV) AS PREJEMNIK_NAZIV,
       COALESCE(P_PREJEMNIK.NASLOV, SM_PREJ.NASLOV) AS PREJEMNIK_NASLOV,
       COALESCE(P_PREJEMNIK.KRAJ, SM_PREJ.KRAJ) AS PREJEMNIK_KRAJ,
       N.DATUM,
       N.DNI,
       N.DATUM_DOKDAJ,
       N.OPOMBA,
       N.EMAIL,
       N.OPERATER_ID,
       O_OPERATER.NAZIV AS OPERATER_NAZIV,
       N.STATUS,
       N.PODPISNIK_ID,
       O_PODPISNIK.NAZIV AS PODPISNIK_NAZIV,
       N.VRSTA_NAROCILA,
       N.STPOGODBE,
       N.KLAVZULA_ID,
       KL.NAZIVISKANJE AS KLAVZULA,
       KL.NAZIV2 AS KLAVZULAVSEBINA,
       N.ROK_PLACILA,
       N.KONTAKT_ID,
       O_KONTAKT.NAZIV AS KONTAKT_NAZIV
     FROM NAROC_GL N
     LEFT JOIN PARTNER P_PARTNER ON N.PARTNER_ID = P_PARTNER.PARTNER_ID
     LEFT JOIN STR_MESTO SM ON N.STR_MESTO_ID = SM.STR_MESTO_ID
     LEFT JOIN PARTNER P_PREJEMNIK ON N.PREJEMNIK_ID = P_PREJEMNIK.PARTNER_ID
     LEFT JOIN STR_MESTO SM_PREJ ON N.PREJEMNIK_ID = SM_PREJ.STR_MESTO_ID
     LEFT JOIN OSEBJE O_OPERATER ON N.OPERATER_ID = O_OPERATER.OSEBA_ID
     LEFT JOIN OSEBJE O_KONTAKT ON N.KONTAKT_ID = O_KONTAKT.OSEBA_ID
     LEFT JOIN OSEBJE O_PODPISNIK ON N.PODPISNIK_ID = O_PODPISNIK.OSEBA_ID
     LEFT JOIN KLAVZULA KL ON N.KLAVZULA_ID = KL.KLAVZULA_ID
     WHERE N.LETO = :yr AND N.NAROC_ID = :id`,
    { yr, id },
    { db: 'GASTRO' }
  );

  if (!glava) return null;

  const vrstice = await queryRunner.query(
    `SELECT
       NV.NAROCVR_AI,
       NV.LETO,
       NV.NAROC_ID,
       NV.ZAPST,
       NV.STR_MESTO_ID,
       NV.PARTNER_ID,
       NV.DATUM,
       NV.DATUM_DOKDAJ,
       NV.NIVO4_ID,
       N4.NAZIV AS NIVO4_NAZIV,
       N4.TARIFA_ID,
       T.DAVEK_PROC AS TARIFADAVEK_PROC,
       NV.NAZIV,
       NV.OPIS,
       NV.KOLICINA,
       NV.ENOTA_MERE_ID,
       COALESCE(EM.NAZIV, EM.ENOTA_NAZIV, '') AS ENOTA_MERE_NAZIV,
       NV.BAR_CODE,
       NV.VHODNA_CENA,
       NV.RABAT_PROCENT,
       NV.RABAT_ZNESEK,
       NV.IZHODNA_CENA,
       NV.DAVEK_PROCENT,
       NV.DAVEK_ZNESEK,
       NV.PRODAJNA_CENA,
       NV.STATUS,
       NV.FIRMA_ID
     FROM NAROC_VR NV
     LEFT JOIN NIVO4 N4 ON NV.NIVO4_ID = N4.NIVO4_ID
     LEFT JOIN TARIFA T ON N4.TARIFA_ID = T.TARIFA_ID
     LEFT JOIN EMEREDAT EM ON NV.ENOTA_MERE_ID = EM.EMERE_ID
     WHERE NV.LETO = :yr AND NV.NAROC_ID = :id
     ORDER BY COALESCE(NV.ZAPST, 0) ASC, NV.NAROCVR_AI ASC`,
    { yr, id },
    { db: 'GASTRO' }
  );

  return {
    glava: decorateNarociloGlRow(glava),
    vrstice,
    totals: summarizeNarociloVr(vrstice)
  };
}

// ---------------------------------------------------------------------------
// JSON API pomočniki (NIVO4, PARTNER, KLAVZULA)
// ---------------------------------------------------------------------------

async function resolveNivo4ForNarociloVr(nivo4Id) {
  const nId = toInt(nivo4Id, 0);
  if (nId <= 0) return { ok: false, error: 'NIVO4_ID mora biti pozitiven.' };

  const art = await queryRunner.queryOne(
    `SELECT
       A.NIVO4_ID,
       A.NAZIV,
       A.TARIFA_ID,
       A.ENOTA_MERE_ID,
       COALESCE(F.ENOTA_NAZIV, F.NAZIV, '') AS EM_NAZIV,
       COALESCE(T.DAVEK_PROC, 0) AS DAVEK_PROC,
       A.POLNJENJE
     FROM NIVO4 A
     LEFT JOIN TARIFA T ON A.TARIFA_ID = T.TARIFA_ID
     LEFT JOIN EMEREDAT F ON A.ENOTA_MERE_ID = F.EMERE_ID
     WHERE A.NIVO4_ID = :nId`,
    { nId },
    { db: 'GASTRO' }
  );

  if (!art) return { ok: false, error: `Artikel NIVO4 [${nId}] ne obstaja.` };

  const barRow = await queryRunner.queryOne(
    'SELECT MAX(BAR_CODE) AS BAR_CODE FROM NIVO4BAR WHERE NIVO4_ID = :nId',
    { nId },
    { db: 'GASTRO' }
  ).catch(() => null);

  return {
    ok: true,
    item: {
      NIVO4_ID: art.NIVO4_ID,
      NIVO4_NAZIV: String(art.NAZIV || '').trim(),
      NAZIV: String(art.NAZIV || '').trim().slice(0, 50),
      ENOTA_MERE_ID: art.ENOTA_MERE_ID ?? 1,
      ENOTA_MERE_NAZIV: String(art.EM_NAZIV || '').trim(),
      TARIFA_ID: art.TARIFA_ID ?? '',
      DAVEK_PROCENT: toNum(art.DAVEK_PROC, 0),
      BAR_CODE: String(barRow?.BAR_CODE || '').trim().slice(0, 14),
      POLNJENJE: toNum(art.POLNJENJE, 1) || 1
    }
  };
}

async function resolvePartnerForNarociloGl(partnerId) {
  const pId = toInt(partnerId, 0);
  if (pId <= 0) return { ok: false, error: 'PARTNER_ID mora biti pozitiven.' };
  const row = await queryRunner.queryOne(
    'SELECT PARTNER_ID, NAZIV, EMAIL, ROK_PLACILA FROM PARTNER WHERE PARTNER_ID = :pId',
    { pId },
    { db: 'GASTRO' }
  ).catch(() => null);
  if (!row) return { ok: false, error: `Partner [${pId}] ne obstaja.` };
  return {
    ok: true,
    item: {
      PARTNER_ID: row.PARTNER_ID,
      NAZIV: String(row.NAZIV || '').trim(),
      EMAIL: normalizeEmailList(row.EMAIL || '').slice(0, 50),
      ROK_PLACILA: toInt(row.ROK_PLACILA, 0)
    }
  };
}

async function resolveKlavzulaForNarociloGl(klavzulaId) {
  const kId = toInt(klavzulaId, 0);
  if (kId <= 0) return { ok: false, error: 'KLAVZULA_ID mora biti pozitiven.' };
  const row = await queryRunner.queryOne(
    'SELECT KLAVZULA_ID, NAZIVISKANJE, NAZIV2 FROM KLAVZULA WHERE KLAVZULA_ID = :kId',
    { kId },
    { db: 'GASTRO' }
  ).catch(() => null);
  if (!row) return { ok: false, error: `Klavzula [${kId}] ne obstaja.` };
  return {
    ok: true,
    item: {
      KLAVZULA_ID: row.KLAVZULA_ID,
      KLAVZULA: String(row.NAZIVISKANJE || '').trim(),
      KLAVZULAVSEBINA: String(row.NAZIV2 || '').trim()
    }
  };
}

// ---------------------------------------------------------------------------
// Shranjevanje in brisanje glave (NAROC_GL)
// ---------------------------------------------------------------------------

async function saveNarociloGl(payload = {}, user = null) {
  const rules = getNarocilaIniRules();
  const datum = toDateOnly(payload.DATUM) || toDateOnly(new Date());
  const leto = toInt(payload.LETO, datum ? datum.getFullYear() : new Date().getFullYear());
  const dni = toInt(payload.DNI, 3);
  const datumDokdaj = toDateOnly(payload.DATUM_DOKDAJ) || computeDatumDokdaj(datum, dni);

  let email = normalizeEmailList(payload.EMAIL || '').slice(0, 50);
  const partnerId = toInt(payload.PARTNER_ID, 0);
  if (!email && partnerId > 0) {
    const pRow = await queryRunner.queryOne(
      'SELECT EMAIL FROM PARTNER WHERE PARTNER_ID = :partnerId',
      { partnerId },
      { db: 'GASTRO' }
    ).catch(() => null);
    email = normalizeEmailList(pRow?.EMAIL || '').slice(0, 50);
  }

  const normalizedPayload = { ...payload, LETO: leto, DATUM: datum, EMAIL: email };
  const check = validateNarociloGl(normalizedPayload);
  if (!check.valid) return { ok: false, errors: check.errors };

  const origLeto = toInt(payload._origLeto, 0);
  const origNarocId = toInt(payload._origNarocId, 0);
  const isEdit = origLeto > 0 && origNarocId > 0;

  const strmId = toInt(payload.STR_MESTO_ID, 0);
  const prejemnikId = toNullableInt(payload.PREJEMNIK_ID) ?? strmId;
  const operaterId = toInt(user?.osebaId || user?.id, 0) || null;
  const kontaktId = toNullableInt(payload.KONTAKT_ID) ?? (rules.narocilaPodpisnikId || operaterId);
  const podpisnikId = toNullableInt(payload.PODPISNIK_ID) ?? (rules.narocilaPodpisnikId || operaterId);
  const klavzulaId = toNullableInt(payload.KLAVZULA_ID) ?? 1;
  const status = String(payload.STATUS || '').trim().slice(0, 2) || null;
  const opomba = String(payload.OPOMBA || '').trim().slice(0, 80) || null;
  const firmaId = toInt(payload.FIRMA_ID, toInt(rules.firma, toInt(user?.activeFirma?.id, 1))) || 1;

  if (isEdit) {
    await queryRunner.execute(
      `UPDATE NAROC_GL
       SET STR_MESTO_ID = :strmId,
           PARTNER_ID = :partnerId,
           PREJEMNIK_ID = :prejemnikId,
           DATUM = :datum,
           DNI = :dni,
           DATUM_DOKDAJ = :datumDokdaj,
           KONTAKT_ID = :kontaktId,
           PODPISNIK_ID = :podpisnikId,
           KLAVZULA_ID = :klavzulaId,
           STATUS = :status,
           OPOMBA = :opomba,
           EMAIL = :email
       WHERE LETO = :origLeto AND NAROC_ID = :origNarocId`,
      {
        strmId,
        partnerId,
        prejemnikId,
        datum,
        dni,
        datumDokdaj,
        kontaktId,
        podpisnikId,
        klavzulaId,
        status,
        opomba,
        email: email || null,
        origLeto,
        origNarocId
      },
      { db: 'GASTRO' }
    );

    // Uskladitev skupnih polj na NAROC_VR
    await queryRunner.execute(
      `UPDATE NAROC_VR
       SET STR_MESTO_ID = :strmId,
           PARTNER_ID = :partnerId,
           DATUM = :datum,
           DATUM_DOKDAJ = :datumDokdaj
       WHERE LETO = :origLeto AND NAROC_ID = :origNarocId`,
      { strmId, partnerId, datum, datumDokdaj, origLeto, origNarocId },
      { db: 'GASTRO' }
    ).catch(() => {});

    await logNarociloKronologija(`NAROCILA post N:${origNarocId} L:${origLeto}`, user);
    return { ok: true, leto: origLeto, narocId: origNarocId };
  }

  const narocId = await seqService.getNextYearlyVal('NAROC_ID', leto, { db: 'GASTRO' });
  const oznaka = String(payload.OZNAKA || narocId).trim().slice(0, 15);

  await queryRunner.execute(
    `INSERT INTO NAROC_GL (
       LETO, NAROC_ID, OZNAKA, FIRMA_ID, STR_MESTO_ID, PARTNER_ID, PREJEMNIK_ID,
       DATUM, DNI, DATUM_DOKDAJ, OPERATER_ID, KONTAKT_ID, PODPISNIK_ID,
       KLAVZULA_ID, STATUS, OPOMBA, EMAIL
     ) VALUES (
       :leto, :narocId, :oznaka, :firmaId, :strmId, :partnerId, :prejemnikId,
       :datum, :dni, :datumDokdaj, :operaterId, :kontaktId, :podpisnikId,
       :klavzulaId, :status, :opomba, :email
     )`,
    {
      leto,
      narocId,
      oznaka,
      firmaId,
      strmId,
      partnerId,
      prejemnikId,
      datum,
      dni,
      datumDokdaj,
      operaterId,
      kontaktId,
      podpisnikId,
      klavzulaId,
      status,
      opomba,
      email: email || null
    },
    { db: 'GASTRO' }
  );

  await logNarociloKronologija(`NAROCILA post N:${narocId} L:${leto}`, user);
  return { ok: true, leto, narocId };
}

async function deleteNarocilo(leto, narocId, user = null) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  if (yr <= 0 || id <= 0) return { ok: false, errors: ['Neveljavna številka naročila.'] };

  await queryRunner.withTransaction(async (tx) => {
    await tx.execute('DELETE FROM NAROC_VR WHERE LETO = :yr AND NAROC_ID = :id', { yr, id });
    await tx.execute('DELETE FROM NAROC_GL WHERE LETO = :yr AND NAROC_ID = :id', { yr, id });
  }, 'GASTRO');

  await logNarociloKronologija(`NAROCILA delete N:${id} L:${yr}`, user);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Vrstice naročila (NAROC_VR — add / edit / copy / delete)
// ---------------------------------------------------------------------------

async function saveNarociloVr(leto, narocId, payload = {}, user = null) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  const glava = await queryRunner.queryOne(
    'SELECT LETO, NAROC_ID, FIRMA_ID, STR_MESTO_ID, PARTNER_ID, DATUM, DATUM_DOKDAJ FROM NAROC_GL WHERE LETO = :yr AND NAROC_ID = :id',
    { yr, id },
    { db: 'GASTRO' }
  );
  if (!glava) return { ok: false, errors: [`Naročilo [${yr}/${id}] ne obstaja.`] };

  const check = validateNarociloVr(payload);
  if (!check.valid) return { ok: false, errors: check.errors };

  const amounts = calculateNarociloVrAmounts(payload);
  const origVrAi = toInt(payload.NAROCVR_AI, 0);
  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const naziv = String(payload.NAZIV || '').trim().slice(0, 50);
  const opis = String(payload.OPIS || '').trim().slice(0, 500) || null;
  const emId = toInt(payload.ENOTA_MERE_ID, 1) || 1;
  const barCode = String(payload.BAR_CODE || '').trim().slice(0, 14) || null;
  const status = String(payload.STATUS || '').trim().slice(0, 2) || null;

  if (origVrAi > 0) {
    await queryRunner.execute(
      `UPDATE NAROC_VR
       SET NIVO4_ID = :nivo4Id,
           NAZIV = :naziv,
           OPIS = :opis,
           KOLICINA = :kolicina,
           ENOTA_MERE_ID = :emId,
           BAR_CODE = :barCode,
           VHODNA_CENA = :vhodnaCena,
           RABAT_PROCENT = :rabatProcent,
           RABAT_ZNESEK = :rabatZnesek,
           IZHODNA_CENA = :izhodnaCena,
           DAVEK_PROCENT = :davekProcent,
           DAVEK_ZNESEK = :davekZnesek,
           PRODAJNA_CENA = :prodajnaCena,
           STATUS = :status
       WHERE NAROCVR_AI = :origVrAi AND LETO = :yr AND NAROC_ID = :id`,
      {
        nivo4Id,
        naziv,
        opis,
        kolicina: amounts.KOLICINA,
        emId,
        barCode,
        vhodnaCena: amounts.VHODNA_CENA,
        rabatProcent: amounts.RABAT_PROCENT,
        rabatZnesek: amounts.RABAT_ZNESEK,
        izhodnaCena: amounts.IZHODNA_CENA,
        davekProcent: amounts.DAVEK_PROCENT,
        davekZnesek: amounts.DAVEK_ZNESEK,
        prodajnaCena: amounts.PRODAJNA_CENA,
        status,
        origVrAi,
        yr,
        id
      },
      { db: 'GASTRO' }
    );
    await logNarociloKronologija(`NAROC_VR edit AI:${origVrAi} N:${id} L:${yr}`, user);
    return { ok: true, narocVrAi: origVrAi };
  }

  const newVrAi = await seqService.getNextVal('NAROCVR_AI', { db: 'GASTRO' });
  const maxZap = await queryRunner.queryOne(
    'SELECT COALESCE(MAX(ZAPST), 0) AS MAXZAP FROM NAROC_VR WHERE LETO = :yr AND NAROC_ID = :id',
    { yr, id },
    { db: 'GASTRO' }
  );
  const zapSt = toInt(payload.ZAPST, 0) > 0 ? toInt(payload.ZAPST, 0) : (toInt(maxZap?.MAXZAP, 0) + 1);
  const firmaId = toInt(glava.FIRMA_ID, 1) || 1;

  await queryRunner.execute(
    `INSERT INTO NAROC_VR (
       NAROCVR_AI, LETO, NAROC_ID, FIRMA_ID, STR_MESTO_ID, PARTNER_ID,
       DATUM, DATUM_DOKDAJ, ZAPST, NIVO4_ID, NAZIV, OPIS, KOLICINA,
       ENOTA_MERE_ID, BAR_CODE, VHODNA_CENA, RABAT_PROCENT, RABAT_ZNESEK,
       IZHODNA_CENA, DAVEK_PROCENT, DAVEK_ZNESEK, PRODAJNA_CENA, STATUS
     ) VALUES (
       :newVrAi, :yr, :id, :firmaId, :strmId, :partnerId,
       :datum, :datumDokdaj, :zapSt, :nivo4Id, :naziv, :opis, :kolicina,
       :emId, :barCode, :vhodnaCena, :rabatProcent, :rabatZnesek,
       :izhodnaCena, :davekProcent, :davekZnesek, :prodajnaCena, :status
     )`,
    {
      newVrAi,
      yr,
      id,
      firmaId,
      strmId: toNullableInt(glava.STR_MESTO_ID),
      partnerId: toNullableInt(glava.PARTNER_ID),
      datum: glava.DATUM,
      datumDokdaj: glava.DATUM_DOKDAJ,
      zapSt,
      nivo4Id,
      naziv,
      opis,
      kolicina: amounts.KOLICINA,
      emId,
      barCode,
      vhodnaCena: amounts.VHODNA_CENA,
      rabatProcent: amounts.RABAT_PROCENT,
      rabatZnesek: amounts.RABAT_ZNESEK,
      izhodnaCena: amounts.IZHODNA_CENA,
      davekProcent: amounts.DAVEK_PROCENT,
      davekZnesek: amounts.DAVEK_ZNESEK,
      prodajnaCena: amounts.PRODAJNA_CENA,
      status
    },
    { db: 'GASTRO' }
  );

  await logNarociloKronologija(`NAROC_VR insert AI:${newVrAi} N:${id} L:${yr}`, user);
  return { ok: true, narocVrAi: newVrAi };
}

async function copyNarociloVr(leto, narocId, narocVrAi, user = null) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  const vrAi = toInt(narocVrAi, 0);
  const src = await queryRunner.queryOne(
    'SELECT * FROM NAROC_VR WHERE NAROCVR_AI = :vrAi AND LETO = :yr AND NAROC_ID = :id',
    { vrAi, yr, id },
    { db: 'GASTRO' }
  );
  if (!src) return { ok: false, errors: ['Izvorna vrstica naročila ne obstaja.'] };

  return saveNarociloVr(
    yr,
    id,
    {
      NIVO4_ID: src.NIVO4_ID,
      NAZIV: src.NAZIV,
      OPIS: src.OPIS,
      KOLICINA: src.KOLICINA,
      ENOTA_MERE_ID: src.ENOTA_MERE_ID,
      BAR_CODE: src.BAR_CODE,
      VHODNA_CENA: src.VHODNA_CENA,
      RABAT_PROCENT: src.RABAT_PROCENT,
      RABAT_ZNESEK: src.RABAT_ZNESEK,
      DAVEK_PROCENT: src.DAVEK_PROCENT,
      DAVEK_ZNESEK: src.DAVEK_ZNESEK,
      STATUS: src.STATUS
    },
    user
  );
}

async function deleteNarociloVr(leto, narocId, narocVrAi, user = null) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  const vrAi = toInt(narocVrAi, 0);
  if (vrAi <= 0) return { ok: false, errors: ['Neveljavna vrstica naročila.'] };

  await queryRunner.execute(
    'DELETE FROM NAROC_VR WHERE NAROCVR_AI = :vrAi AND LETO = :yr AND NAROC_ID = :id',
    { vrAi, yr, id },
    { db: 'GASTRO' }
  );
  await logNarociloKronologija(`NAROC_VR delete AI:${vrAi} N:${id} L:${yr}`, user);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// SOAP integracija: NarocGetPdf_2 in NarocSendMail / NarocSendMail_2 (Service1)
// ---------------------------------------------------------------------------

async function invokeSoapOperation(defUrl, actionName, innerXml, timeoutMs = 15000) {
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
               xmlns:xsd="http://www.w3.org/2001/XMLSchema"
               xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <${actionName} xmlns="http://ros.si/mh">
      ${innerXml}
    </${actionName}>
  </soap:Body>
</soap:Envelope>`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(defUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: `"http://ros.si/mh/${actionName}"`
      },
      body: envelope,
      signal: ctrl.signal
    });
    const xmlText = await res.text();
    const faultMatch =
      /<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i.exec(xmlText) ||
      /<fault[^>]*>([\s\S]*?)<\/fault>/i.exec(xmlText);
    const fault = faultMatch ? String(faultMatch[1] || '').trim() : '';
    return {
      httpOk: res.ok,
      status: res.status,
      xmlText,
      fault
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNarociloPdfSoap(leto, narocId) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  const rules = getNarocilaIniRules();
  if (!rules.defUrl) {
    return { ok: false, error: 'SOAP naslov (DefUrl) v INI nastavitvah ni določen.' };
  }

  try {
    const resp = await invokeSoapOperation(
      rules.defUrl,
      'NarocGetPdf_2',
      `<leto>${yr}</leto><narocId>${id}</narocId>`
    );
    if (!resp.httpOk || resp.fault) {
      return { ok: false, error: resp.fault || `SOAP HTTP ${resp.status}` };
    }
    const fileMatch = /<File[^>]*>([\s\S]*?)<\/File>/i.exec(resp.xmlText);
    if (!fileMatch || !fileMatch[1].trim()) {
      return { ok: false, error: 'SOAP odgovor ne vsebuje PDF datoteke.' };
    }
    const pdfBuffer = Buffer.from(fileMatch[1].replace(/\s+/g, ''), 'base64');
    return {
      ok: true,
      filename: `Narocilo_${yr}_${id}.pdf`,
      buffer: pdfBuffer
    };
  } catch (err) {
    return { ok: false, error: `SOAP povezava ni uspela: ${err.message}` };
  }
}

/**
 * Pošiljanje naročila po e-pošti prek SOAP (FormNarocila.PosljiWS):
 * - preveri e-pošto pošiljatelja (OSEBJE.EMAIL ali ročno podan senderEmail)
 * - preveri e-pošto prejemnika (ročno podan recipientEmail, NAROC_GL.EMAIL ali PARTNER.EMAIL)
 * - kliče SOAP NarocSendMail_2 (z rezervno operacijo NarocSendMail) na iniParams.defUrl
 * - vsako napako ali uspeh zapiše v KRONOLOGIJA
 */
async function sendNarociloEmailSoap(leto, narocId, overrides = {}, user = null) {
  const yr = toInt(leto, 0);
  const id = toInt(narocId, 0);
  const rules = getNarocilaIniRules();

  const detail = await loadNarociloDetail(yr, id);
  if (!detail) return { ok: false, errors: [`Naročilo [${yr}/${id}] ne obstaja.`] };
  const glava = detail.glava;

  // 1. E-pošta pošiljatelja (OSEBJE.EMAIL prijavljenega uporabnika ali override)
  let senderEmail = normalizeEmailList(overrides.senderEmail || '');
  if (!senderEmail) {
    const osebaId = toInt(user?.osebaId || user?.id, 0);
    if (osebaId > 0) {
      const oRow = await queryRunner.queryOne(
        'SELECT EMAIL FROM OSEBJE WHERE OSEBA_ID = :osebaId',
        { osebaId },
        { db: 'GASTRO' }
      ).catch(() => null);
      senderEmail = normalizeEmailList(oRow?.EMAIL || '');
    }
  }

  if (!isValidEmailList(senderEmail)) {
    await logNarociloKronologija(`Napaka EMAIL pošiljatelj za N:${id} L:${yr}`, user);
    return {
      ok: false,
      errors: [`Neveljaven e-poštni naslov pošiljatelja (${senderEmail || 'prazen'}). Vpišite e-pošto v Osebje ali v obrazec za pošiljanje.`]
    };
  }

  // 2. E-pošta prejemnika (override -> NAROC_GL.EMAIL -> PARTNER.EMAIL)
  let recipientEmail = normalizeEmailList(overrides.recipientEmail || glava.EMAIL || '');
  if (!recipientEmail && toInt(glava.PARTNER_ID, 0) > 0) {
    const pRow = await queryRunner.queryOne(
      'SELECT EMAIL FROM PARTNER WHERE PARTNER_ID = :pId',
      { pId: toInt(glava.PARTNER_ID, 0) },
      { db: 'GASTRO' }
    ).catch(() => null);
    recipientEmail = normalizeEmailList(pRow?.EMAIL || '');
  }

  if (!isValidEmailList(recipientEmail)) {
    await logNarociloKronologija(`Napaka EMAIL prejemnik za N:${id} L:${yr}`, user);
    return {
      ok: false,
      errors: [`Neveljaven e-poštni naslov prejemnika (${recipientEmail || 'prazen'}).`]
    };
  }

  await logNarociloKronologija(`NAROCILA email N:${id} L:${yr}`, user);

  if (!rules.defUrl) {
    await logNarociloKronologija(`Napaka EMAIL pošiljanja za N:${id} L:${yr} (manjka DefUrl)`, user);
    return { ok: false, errors: ['SOAP naslov (DefUrl) v INI nastavitvah ni določen.'] };
  }

  const filenameNarocila = `${yr}_${id}`;
  const replyTo = normalizeEmailList(rules.replyToEmail) || senderEmail;
  const ccBcc = normalizeEmailList(rules.ccEmail) || senderEmail;
  const firmaLabel = rules.firma ? `${rules.firma} ` : '';
  const subject = String(overrides.subject || `${firmaLabel}${rules.mailPredmet} ${filenameNarocila}`).trim();

  const innerXml = [
    `<leto>${yr}</leto>`,
    `<narocId>${id}</narocId>`,
    `<emailTo>${escapeXml(recipientEmail)}</emailTo>`,
    `<emailBcc>${escapeXml(ccBcc)}</emailBcc>`,
    `<subject>${escapeXml(subject)}</subject>`,
    `<filename>${escapeXml(filenameNarocila)}</filename>`,
    `<replyTo>${escapeXml(replyTo)}</replyTo>`
  ].join('');

  try {
    let resp = await invokeSoapOperation(rules.defUrl, 'NarocSendMail_2', innerXml);
    if (!resp.httpOk && resp.status === 500 && /SOAPAction|NarocSendMail_2/i.test(resp.xmlText)) {
      resp = await invokeSoapOperation(rules.defUrl, 'NarocSendMail', innerXml);
    }

    if (!resp.httpOk || resp.fault) {
      const errDetail = resp.fault || `HTTP ${resp.status}`;
      await logNarociloKronologija(`Napaka EMAIL pošiljanja za N:${id} L:${yr}: ${errDetail}`, user);
      return { ok: false, errors: [`Napaka pošiljanja za NAROČILO ${id}: ${errDetail}`] };
    }

    await logNarociloKronologija(`NAROCILA email USPEŠNO poslano N:${id} L:${yr} -> ${recipientEmail}`, user);
    return { ok: true, recipientEmail, senderEmail, subject };
  } catch (err) {
    await logNarociloKronologija(`Napaka EMAIL pošiljanja za N:${id} L:${yr}: ${err.message}`, user);
    return { ok: false, errors: [`Napaka povezave s SOAP strežnikom: ${err.message}`] };
  }
}

module.exports = {
  toInt,
  toNum,
  round4,
  round2,
  toDateOnly,
  formatIsoDate,
  formatSloDate,
  computeDatumDokdaj,
  normalizeEmailList,
  isValidEmailList,
  getNarocilaIniRules,
  validateNarociloGl,
  validateNarociloVr,
  calculateNarociloVrAmounts,
  summarizeNarociloVr,
  listNarocila,
  buildDefaultNewNarociloGl,
  loadNarociloDetail,
  resolveNivo4ForNarociloVr,
  resolvePartnerForNarociloGl,
  resolveKlavzulaForNarociloGl,
  saveNarociloGl,
  deleteNarocilo,
  saveNarociloVr,
  copyNarociloVr,
  deleteNarociloVr,
  fetchNarociloPdfSoap,
  sendNarociloEmailSoap
};
