'use strict';

const { dbManager, queryRunner, kronologijaService } = require('@ros/core');

// ---------------------------------------------------------------------------
// Konstante (iz DataLojalnost.pas & FormLoyalnostBrowse.dfm)
// ---------------------------------------------------------------------------

const NIVO_ROS_OPTIONS = [
  { value: 1, label: '1 — Nivo 1 (Glavna skupina)' },
  { value: 2, label: '2 — Nivo 2 (Podskupina)' },
  { value: 3, label: '3 — Nivo 3 (Skupina artiklov)' },
  { value: 4, label: '4 — Nivo 4 (Artikel)' }
];

// ---------------------------------------------------------------------------
// Pomožne funkcije za pretvorbo tipov in datumov
// ---------------------------------------------------------------------------

function toInt(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
}

function toNullableInt(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function toNum(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = Number(String(val).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : def;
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

// ---------------------------------------------------------------------------
// Čiste funkcije (enotsko testirljive brez baze)
// ---------------------------------------------------------------------------

function normalizeLojalnostPayload(payload = {}, user = null) {
  const tipLojalnosti = String(payload.TIP_LOJALNOSTI ?? '').trim().slice(0, 3);
  const nivoRos = toInt(payload.NIVOROS, 0);
  const sifraRos = toInt(payload.SIFRAROS, 0);
  const bonitetniRazred = toInt(payload.BONITETNI_RAZRED, 0);
  const datumVeljaOd = toDateOnly(payload.DATUM_VELJA_OD);
  const datumVeljaDo = toDateOnly(payload.DATUM_VELJA_DO);
  const znesekOd = round2(toNum(payload.ZNESEK_ELEMENTA_OD, 0));
  const znesekDo = round2(toNum(payload.ZNESEK_ELEMENTA_DO, 0));
  const procentPopusta = round2(toNum(payload.PROCENT_POPUSTA, 0));
  const procentBonitete = round2(toNum(payload.PROCENT_BONITETE_EDENAR, 0));
  const naziv = String(payload.NAZIV ?? '').trim().slice(0, 50) || null;
  const podjetje = toNullableInt(payload.PODJETJE);
  const odgovornaOseba = toNullableInt(payload.ODGOVORNA_OSEBA) ?? (toInt(user?.osebaId || user?.id, 0) || null);

  return {
    TIP_LOJALNOSTI: tipLojalnosti,
    NIVOROS: nivoRos,
    SIFRAROS: sifraRos,
    BONITETNI_RAZRED: bonitetniRazred,
    DATUM_VELJA_OD: datumVeljaOd,
    DATUM_VELJA_DO: datumVeljaDo,
    ZNESEK_ELEMENTA_OD: znesekOd,
    ZNESEK_ELEMENTA_DO: znesekDo,
    PROCENT_POPUSTA: procentPopusta,
    PROCENT_BONITETE_EDENAR: procentBonitete,
    NAZIV: naziv,
    PODJETJE: podjetje,
    ODGOVORNA_OSEBA: odgovornaOseba
  };
}

/**
 * Validacija vrstice LOJALNOSTNA_SHEMA.
 */
function validateLojalnostRow(payload = {}) {
  const errors = [];
  const tip = String(payload.TIP_LOJALNOSTI ?? '').trim();
  const nivo = toInt(payload.NIVOROS, 0);
  const sifra = toInt(payload.SIFRAROS, 0);
  const br = toInt(payload.BONITETNI_RAZRED, 0);
  const datOd = toDateOnly(payload.DATUM_VELJA_OD);
  const datDo = toDateOnly(payload.DATUM_VELJA_DO);
  const naziv = String(payload.NAZIV ?? '').trim();
  const znesekOd = toNum(payload.ZNESEK_ELEMENTA_OD, 0);
  const znesekDo = toNum(payload.ZNESEK_ELEMENTA_DO, 0);
  const popust = toNum(payload.PROCENT_POPUSTA, 0);
  const boniteta = toNum(payload.PROCENT_BONITETE_EDENAR, 0);

  if (!tip) {
    errors.push('Tip lojalnosti (TIP_LOJALNOSTI) je obvezen.');
  } else if (tip.length > 3) {
    errors.push('Tip lojalnosti sme imeti največ 3 znake.');
  }
  if (![1, 2, 3, 4].includes(nivo)) {
    errors.push('Nivo (NIVOROS) mora biti 1, 2, 3 ali 4.');
  }
  if (sifra <= 0) {
    errors.push('Šifra ROS (SIFRAROS) je obvezna in mora biti večja od 0.');
  }
  if (br <= 0) {
    errors.push('Bonitetni razred (BONITETNI_RAZRED) je obvezen in mora biti večji od 0.');
  }
  if (!datOd) {
    errors.push('Datum veljavnosti Od (DATUM_VELJA_OD) je obvezen.');
  }
  if (!datDo) {
    errors.push('Datum veljavnosti Do (DATUM_VELJA_DO) je obvezen.');
  }
  if (datOd && datDo && datDo.getTime() < datOd.getTime()) {
    errors.push('Datum Velja Do ne sme biti manjši od datuma Velja Od.');
  }
  if (naziv.length > 50) {
    errors.push('Naziv za račun (NAZIV) sme imeti največ 50 znakov.');
  }
  if (znesekDo > 0 && znesekDo < znesekOd) {
    errors.push('Znesek Do ne sme biti manjši od Zneska Od.');
  }
  if (popust < -100 || popust > 100) {
    errors.push('Procent popusta mora biti med -100 in 100 %.');
  }
  if (boniteta < -100 || boniteta > 100) {
    errors.push('Procent bonitete e-denar mora biti med -100 in 100 %.');
  }

  return { valid: errors.length === 0, ok: errors.length === 0, errors };
}

function extractRowDates(obj) {
  if (!obj || typeof obj !== 'object') return { od: null, do: null };
  return {
    od: toDateOnly(obj.DATUM_VELJA_OD ?? obj.datumOd ?? obj.od),
    do: toDateOnly(obj.DATUM_VELJA_DO ?? obj.datumDo ?? obj.do)
  };
}

function hasIdentityFields(obj) {
  return Boolean(
    obj &&
    typeof obj === 'object' &&
    (obj.TIP_LOJALNOSTI !== undefined || obj.NIVOROS !== undefined || obj.SIFRAROS !== undefined || obj.BONITETNI_RAZRED !== undefined)
  );
}

function isSameCoreScope(a, b) {
  return (
    String(a.TIP_LOJALNOSTI ?? '').trim() === String(b.TIP_LOJALNOSTI ?? '').trim() &&
    toInt(a.NIVOROS, 0) === toInt(b.NIVOROS, 0) &&
    toInt(a.SIFRAROS, 0) === toInt(b.SIFRAROS, 0) &&
    toInt(a.BONITETNI_RAZRED, 0) === toInt(b.BONITETNI_RAZRED, 0)
  );
}

/**
 * Primerja celoten 6-delni naravni ključ vrstice LOJALNOSTNA_SHEMA.
 */
function isSameLojalnostKey(a, b) {
  if (!a || !b) return false;
  if (!isSameCoreScope(a, b)) return false;
  const da = extractRowDates(a);
  const db = extractRowDates(b);
  if (!da.od || !da.do || !db.od || !db.do) return false;
  return da.od.getTime() === db.od.getTime() && da.do.getTime() === db.do.getTime();
}

/**
 * Preveri prekrivanje datumskih obdobij (port FormLoyalnostBrowse.PreveriDatume / sqlKontrolaDatumi:
 * DATUM_VELJA_DO >= :datOd AND DATUM_VELJA_OD <= :datDo).
 *
 * Podpira 3 načine klica:
 * 1) hasDateOverlap(od1, do1, od2, do2) — štirje datumi
 * 2) hasDateOverlap(candidateRow, existingRowsArray, excludeOriginalKey) — vrstica proti seznamu vrstic
 * 3) hasDateOverlap(rowA, rowB) — dve vrstici ali dva intervalna objekta
 */
function hasDateOverlap(arg1, arg2, arg3 = null, arg4 = null) {
  // 1) Klic s 4 datumi: (od1, do1, od2, do2)
  if (arg3 !== null && arg4 !== null && !(Array.isArray(arg2))) {
    const od1 = toDateOnly(arg1);
    const do1 = toDateOnly(arg2);
    const od2 = toDateOnly(arg3);
    const do2 = toDateOnly(arg4);
    if (!od1 || !do1 || !od2 || !do2) return false;
    return do2.getTime() >= od1.getTime() && od2.getTime() <= do1.getTime();
  }

  // 2) Klic s kandidatom in seznamom obstoječih vrstic: (candidate, existingRows, excludeOriginal)
  if (Array.isArray(arg2)) {
    const cand = extractRowDates(arg1);
    if (!cand.od || !cand.do) return false;
    const checkScope = hasIdentityFields(arg1);

    return arg2.some((row) => {
      if (!row) return false;
      if (arg3 && isSameLojalnostKey(row, arg3)) return false;
      if (checkScope && hasIdentityFields(row) && !isSameCoreScope(arg1, row)) return false;
      const rd = extractRowDates(row);
      if (!rd.od || !rd.do) return false;
      return rd.do.getTime() >= cand.od.getTime() && rd.od.getTime() <= cand.do.getTime();
    });
  }

  // 3) Klic z dvema objektoma: (rowA, rowB)
  if (arg1 && typeof arg1 === 'object' && arg2 && typeof arg2 === 'object') {
    if (hasIdentityFields(arg1) && hasIdentityFields(arg2) && !isSameCoreScope(arg1, arg2)) {
      return false;
    }
    const da = extractRowDates(arg1);
    const db = extractRowDates(arg2);
    if (!da.od || !da.do || !db.od || !db.do) return false;
    return db.do.getTime() >= da.od.getTime() && db.od.getTime() <= da.do.getTime();
  }

  return false;
}

// ---------------------------------------------------------------------------
// Branje, kontrole in shranjevanje v GASTRO.LOJALNOSTNA_SHEMA
// ---------------------------------------------------------------------------

function parseOriginalKeyFromBody(body = {}) {
  const origTip = String(body._orig_TIP_LOJALNOSTI ?? '').trim();
  const origNivo = toInt(body._orig_NIVOROS, 0);
  const origSifra = toInt(body._orig_SIFRAROS, 0);
  const origBr = toInt(body._orig_BONITETNI_RAZRED, 0);
  const origDatOd = toDateOnly(body._orig_DATUM_VELJA_OD);
  const origDatDo = toDateOnly(body._orig_DATUM_VELJA_DO);

  if (!origTip || origNivo <= 0 || origSifra <= 0 || origBr <= 0 || !origDatOd || !origDatDo) {
    return null;
  }

  return {
    TIP_LOJALNOSTI: origTip,
    NIVOROS: origNivo,
    SIFRAROS: origSifra,
    BONITETNI_RAZRED: origBr,
    DATUM_VELJA_OD: origDatOd,
    DATUM_VELJA_DO: origDatDo
  };
}

function decorateLojalnostRow(r) {
  const nivoObj = NIVO_ROS_OPTIONS.find((o) => Number(o.value) === Number(r.NIVOROS));
  return {
    ...r,
    TIP_LOJALNOSTI: String(r.TIP_LOJALNOSTI ?? '').trim(),
    NIVOROS: toInt(r.NIVOROS, 0),
    NIVOROS_LABEL: nivoObj ? `Nivo ${nivoObj.value}` : String(r.NIVOROS ?? ''),
    SIFRAROS: toInt(r.SIFRAROS, 0),
    NAZIV_ROS: String(r.NAZIV_ROS || '').trim(),
    BONITETNI_RAZRED: toInt(r.BONITETNI_RAZRED, 0),
    DATUM_VELJA_OD_ISO: formatIsoDate(r.DATUM_VELJA_OD),
    DATUM_VELJA_OD_SLO: formatSloDate(r.DATUM_VELJA_OD),
    DATUM_VELJA_DO_ISO: formatIsoDate(r.DATUM_VELJA_DO),
    DATUM_VELJA_DO_SLO: formatSloDate(r.DATUM_VELJA_DO),
    DATUM_VNOSA_SLO: formatSloDate(r.DATUM_VNOSA),
    DATUM_ZADNJE_SPREMEMBE_SLO: formatSloDate(r.DATUM_ZADNJE_SPREMEMBE),
    PROCENT_POPUSTA: round2(toNum(r.PROCENT_POPUSTA, 0)),
    PROCENT_BONITETE_EDENAR: round2(toNum(r.PROCENT_BONITETE_EDENAR, 0)),
    ZNESEK_ELEMENTA_OD: round2(toNum(r.ZNESEK_ELEMENTA_OD, 0)),
    ZNESEK_ELEMENTA_DO: round2(toNum(r.ZNESEK_ELEMENTA_DO, 0))
  };
}

async function loadLojalnostDropdowns() {
  const [tipi, razredi] = await Promise.all([
    queryRunner.query(
      'SELECT TIP_LOJALNOSTI, NAZIV FROM LOJALNOST_TIP ORDER BY TIP_LOJALNOSTI ASC',
      {},
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => []),
    queryRunner.query(
      'SELECT BONITETNI_RAZRED, NAZIV FROM LOJALNOST_BR ORDER BY BONITETNI_RAZRED ASC',
      {},
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => [])
  ]);

  return { tipi, razredi, nivoOptions: NIVO_ROS_OPTIONS };
}

async function listLojalnostShema({
  datumOd = '',
  tipLojalnosti = '',
  bonitetniRazred = '',
  nivoRos = '',
  q = '',
  limit = 2000
} = {}) {
  const dialect = dbManager.getActiveDialect();
  const cv = (e, len = 100) => dialect.castVarchar(e, len);
  const binds = {};
  const where = ['1=1'];

  const dtOd = toDateOnly(datumOd);
  if (dtOd) {
    binds.datumOd = dtOd;
    where.push(`${dialect.truncDateExpr('L.DATUM_VELJA_OD')} >= ${dialect.truncDateExpr(':datumOd')}`);
  }

  const cleanTip = String(tipLojalnosti || '').trim();
  if (cleanTip) {
    binds.tipLojalnosti = cleanTip;
    where.push('L.TIP_LOJALNOSTI = :tipLojalnosti');
  }

  const cleanBr = toNullableInt(bonitetniRazred);
  if (cleanBr !== null && cleanBr > 0) {
    binds.bonitetniRazred = cleanBr;
    where.push('L.BONITETNI_RAZRED = :bonitetniRazred');
  }

  const cleanNivo = toNullableInt(nivoRos);
  if (cleanNivo !== null && [1, 2, 3, 4].includes(cleanNivo)) {
    binds.nivoRos = cleanNivo;
    where.push('L.NIVOROS = :nivoRos');
  }

  const cleanQ = String(q || '').trim();
  if (cleanQ) {
    binds.qLike = `%${cleanQ.toUpperCase()}%`;
    where.push(
      `(${cv('L.SIFRAROS', 30)} LIKE :qLike` +
      ` OR UPPER(COALESCE(L.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(LT.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(LB.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(P.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(O.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(CASE WHEN L.NIVOROS = 1 THEN N1.NAZIV WHEN L.NIVOROS = 2 THEN N2.NAZIV WHEN L.NIVOROS = 3 THEN N3.NAZIV WHEN L.NIVOROS = 4 THEN N4.NAZIV ELSE '' END, '')) LIKE :qLike)`
    );
  }

  const baseSql = `
    SELECT
      L.TIP_LOJALNOSTI,
      COALESCE(LT.NAZIV, '') AS TIP_LOJALNOSTI_NAZIV,
      L.NIVOROS,
      L.SIFRAROS,
      CASE
        WHEN L.NIVOROS = 1 THEN COALESCE(N1.NAZIV, '')
        WHEN L.NIVOROS = 2 THEN COALESCE(N2.NAZIV, '')
        WHEN L.NIVOROS = 3 THEN COALESCE(N3.NAZIV, '')
        WHEN L.NIVOROS = 4 THEN COALESCE(N4.NAZIV, '')
        ELSE ''
      END AS NAZIV_ROS,
      L.BONITETNI_RAZRED,
      COALESCE(LB.NAZIV, '') AS BONITETNI_RAZRED_NAZIV,
      L.ZNESEK_ELEMENTA_OD,
      L.ZNESEK_ELEMENTA_DO,
      L.DATUM_VELJA_OD,
      L.DATUM_VELJA_DO,
      L.PROCENT_POPUSTA,
      L.PROCENT_BONITETE_EDENAR,
      L.NAZIV,
      L.PODJETJE,
      COALESCE(P.NAZIV, '') AS PARTNER_NAZIV,
      L.DATUM_VNOSA,
      L.DATUM_ZADNJE_SPREMEMBE,
      L.ODGOVORNA_OSEBA,
      COALESCE(O.NAZIV, '') AS OSEBA_NAZIV
    FROM LOJALNOSTNA_SHEMA L
    LEFT JOIN LOJALNOST_TIP LT ON LT.TIP_LOJALNOSTI = L.TIP_LOJALNOSTI
    LEFT JOIN LOJALNOST_BR LB ON LB.BONITETNI_RAZRED = L.BONITETNI_RAZRED
    LEFT JOIN PARTNER P ON P.PARTNER_ID = L.PODJETJE
    LEFT JOIN OSEBJE O ON O.OSEBA_ID = L.ODGOVORNA_OSEBA
    LEFT JOIN NIVO1 N1 ON L.NIVOROS = 1 AND N1.NIVO1_ID = L.SIFRAROS
    LEFT JOIN NIVO2 N2 ON L.NIVOROS = 2 AND N2.NIVO2_ID = L.SIFRAROS
    LEFT JOIN NIVO3 N3 ON L.NIVOROS = 3 AND N3.NIVO3_ID = L.SIFRAROS
    LEFT JOIN NIVO4 N4 ON L.NIVOROS = 4 AND N4.NIVO4_ID = L.SIFRAROS
    WHERE ${where.join(' AND ')}
    ORDER BY L.DATUM_VELJA_OD DESC, L.TIP_LOJALNOSTI ASC, L.NIVOROS ASC, L.SIFRAROS ASC, L.BONITETNI_RAZRED ASC
  `;

  const rows = await queryRunner.query(dialect.limitQuery(baseSql, limit), binds, { db: 'GASTRO' });
  return rows.map(decorateLojalnostRow);
}

/**
 * Strežniška kontrola dvojnika (sqlKontrola) in prekrivanja datumov (sqlKontrolaDatumi),
 * z izključitvijo izvornega zapisa pri urejanju.
 */
async function checkDuplicateAndOverlap(normRow, origKey = null) {
  const dialect = dbManager.getActiveDialect();
  const binds = {
    tip: normRow.TIP_LOJALNOSTI,
    nivo: normRow.NIVOROS,
    sifra: normRow.SIFRAROS,
    br: normRow.BONITETNI_RAZRED,
    datOd: normRow.DATUM_VELJA_OD,
    datDo: normRow.DATUM_VELJA_DO
  };

  let excludeClause = '';
  if (origKey) {
    binds.origTip = origKey.TIP_LOJALNOSTI;
    binds.origNivo = origKey.NIVOROS;
    binds.origSifra = origKey.SIFRAROS;
    binds.origBr = origKey.BONITETNI_RAZRED;
    binds.origDatOd = origKey.DATUM_VELJA_OD;
    binds.origDatDo = origKey.DATUM_VELJA_DO;
    excludeClause = `
      AND NOT (
        TIP_LOJALNOSTI = :origTip
        AND NIVOROS = :origNivo
        AND SIFRAROS = :origSifra
        AND BONITETNI_RAZRED = :origBr
        AND ${dialect.truncDateExpr('DATUM_VELJA_OD')} = ${dialect.truncDateExpr(':origDatOd')}
        AND ${dialect.truncDateExpr('DATUM_VELJA_DO')} = ${dialect.truncDateExpr(':origDatDo')}
      )`;
  }

  // 1) sqlKontrola — popoln dvojnik
  const dupRow = await queryRunner.queryOne(
    `SELECT COUNT(NIVOROS) AS ST
     FROM LOJALNOSTNA_SHEMA
     WHERE TIP_LOJALNOSTI = :tip
       AND NIVOROS = :nivo
       AND SIFRAROS = :sifra
       AND BONITETNI_RAZRED = :br
       AND ${dialect.truncDateExpr('DATUM_VELJA_OD')} = ${dialect.truncDateExpr(':datOd')}
       AND ${dialect.truncDateExpr('DATUM_VELJA_DO')} = ${dialect.truncDateExpr(':datDo')}
       ${excludeClause}`,
    binds,
    { db: 'GASTRO', skipAudit: true }
  );

  if (toInt(dupRow?.ST, 0) > 0) {
    return {
      ok: false,
      error: 'Takšen zapis v lojalnostni shemi že obstaja! Vnos oziroma popravek ni možen.'
    };
  }

  // 2) sqlKontrolaDatumi — prekrivanje datumov (DATUM_VELJA_DO >= :datOd AND DATUM_VELJA_OD <= :datDo)
  const overlapRows = await queryRunner.query(
    `SELECT DATUM_VELJA_OD, DATUM_VELJA_DO
     FROM LOJALNOSTNA_SHEMA
     WHERE TIP_LOJALNOSTI = :tip
       AND NIVOROS = :nivo
       AND SIFRAROS = :sifra
       AND BONITETNI_RAZRED = :br
       AND ${dialect.truncDateExpr('DATUM_VELJA_DO')} >= ${dialect.truncDateExpr(':datOd')}
       AND ${dialect.truncDateExpr('DATUM_VELJA_OD')} <= ${dialect.truncDateExpr(':datDo')}
       ${excludeClause}`,
    binds,
    { db: 'GASTRO', skipAudit: true }
  );

  if (overlapRows.length > 0) {
    const first = overlapRows[0];
    return {
      ok: false,
      error: `Datum veljavnosti OD..DO se prekriva z obstoječim zapisom (${formatSloDate(first.DATUM_VELJA_OD)} – ${formatSloDate(first.DATUM_VELJA_DO)})!`
    };
  }

  return { ok: true };
}

async function logLojalnostKronologija(opis, user) {
  try {
    await kronologijaService.logKronologija({
      osebaId: toInt(user?.osebaId || user?.id, 0),
      opis: `[LOJALNOSTNA_SHEMA] ${opis}`,
      force: true
    });
  } catch (_) {}
}

async function saveLojalnostRow(payload = {}, user = null) {
  const check = validateLojalnostRow(payload);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }

  const isEdit = payload._isEdit === '1' || payload._isEdit === 'true';
  const origKey = isEdit ? parseOriginalKeyFromBody(payload) : null;
  if (isEdit && !origKey) {
    return { ok: false, errors: ['Manjkajo izvorni ključi zapisa za urejanje.'] };
  }

  const norm = normalizeLojalnostPayload(payload, user);

  // Če NAZIV ni vnesen, ga po vzoru DataLojalnost.tblLojalnostBONITETNI_RAZREDChange napolnimo iz LOJALNOST_BR
  if (!norm.NAZIV && norm.BONITETNI_RAZRED > 0) {
    const brRow = await queryRunner.queryOne(
      'SELECT NAZIV FROM LOJALNOST_BR WHERE BONITETNI_RAZRED = :br',
      { br: norm.BONITETNI_RAZRED },
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => null);
    if (brRow?.NAZIV) {
      norm.NAZIV = String(brRow.NAZIV).trim().slice(0, 50);
    }
  }

  const dupOverlap = await checkDuplicateAndOverlap(norm, origKey);
  if (!dupOverlap.ok) {
    return { ok: false, errors: [dupOverlap.error] };
  }

  const dialect = dbManager.getActiveDialect();
  const today = toDateOnly(new Date());
  const osebaId = toInt(user?.osebaId || user?.id, 0);

  if (isEdit && origKey) {
    const origWhere = `
      TIP_LOJALNOSTI = :origTip
      AND NIVOROS = :origNivo
      AND SIFRAROS = :origSifra
      AND BONITETNI_RAZRED = :origBr
      AND ${dialect.truncDateExpr('DATUM_VELJA_OD')} = ${dialect.truncDateExpr(':origDatOd')}
      AND ${dialect.truncDateExpr('DATUM_VELJA_DO')} = ${dialect.truncDateExpr(':origDatDo')}
    `;
    const origBinds = {
      origTip: origKey.TIP_LOJALNOSTI,
      origNivo: origKey.NIVOROS,
      origSifra: origKey.SIFRAROS,
      origBr: origKey.BONITETNI_RAZRED,
      origDatOd: origKey.DATUM_VELJA_OD,
      origDatDo: origKey.DATUM_VELJA_DO
    };

    const beforeRow = await queryRunner.queryOne(
      `SELECT * FROM LOJALNOSTNA_SHEMA WHERE ${origWhere}`,
      origBinds,
      { db: 'GASTRO', skipAudit: true }
    ).catch(() => null);

    const upd = await queryRunner.execute(
      `UPDATE LOJALNOSTNA_SHEMA
       SET TIP_LOJALNOSTI = :TIP_LOJALNOSTI,
           NIVOROS = :NIVOROS,
           SIFRAROS = :SIFRAROS,
           BONITETNI_RAZRED = :BONITETNI_RAZRED,
           DATUM_VELJA_OD = :DATUM_VELJA_OD,
           DATUM_VELJA_DO = :DATUM_VELJA_DO,
           ZNESEK_ELEMENTA_OD = :ZNESEK_ELEMENTA_OD,
           ZNESEK_ELEMENTA_DO = :ZNESEK_ELEMENTA_DO,
           PROCENT_POPUSTA = :PROCENT_POPUSTA,
           PROCENT_BONITETE_EDENAR = :PROCENT_BONITETE_EDENAR,
           NAZIV = :NAZIV,
           PODJETJE = :PODJETJE,
           ODGOVORNA_OSEBA = :ODGOVORNA_OSEBA,
           DATUM_ZADNJE_SPREMEMBE = :datumSpremembe
       WHERE ${origWhere}`,
      {
        ...norm,
        datumSpremembe: today,
        ...origBinds
      },
      { db: 'GASTRO' }
    );

    if (toInt(upd?.rowsAffected, 0) === 0) {
      return { ok: false, errors: ['Izvorni zapis v lojalnostni shemi ni bil najden (morda je bil že spremenjen).'] };
    }

    await kronologijaService.logDetailedDiff({
      osebaId,
      prefix: `LOJALNOSTNA_SHEMA EDIT (Tip=${norm.TIP_LOJALNOSTI}, Nivo=${norm.NIVOROS}, Šifra=${norm.SIFRAROS}, BR=${norm.BONITETNI_RAZRED})`,
      beforeRow,
      afterRow: norm,
      priorityFields: ['PROCENT_POPUSTA', 'PROCENT_BONITETE_EDENAR', 'DATUM_VELJA_OD', 'DATUM_VELJA_DO', 'ZNESEK_ELEMENTA_OD', 'ZNESEK_ELEMENTA_DO'],
      force: true
    }).catch(() => {});

    return { ok: true };
  }

  await queryRunner.execute(
    `INSERT INTO LOJALNOSTNA_SHEMA (
       TIP_LOJALNOSTI, NIVOROS, SIFRAROS, BONITETNI_RAZRED,
       ZNESEK_ELEMENTA_OD, ZNESEK_ELEMENTA_DO,
       DATUM_VELJA_OD, DATUM_VELJA_DO,
       PROCENT_POPUSTA, PROCENT_BONITETE_EDENAR,
       NAZIV, PODJETJE,
       DATUM_VNOSA, DATUM_ZADNJE_SPREMEMBE, ODGOVORNA_OSEBA
     ) VALUES (
       :TIP_LOJALNOSTI, :NIVOROS, :SIFRAROS, :BONITETNI_RAZRED,
       :ZNESEK_ELEMENTA_OD, :ZNESEK_ELEMENTA_DO,
       :DATUM_VELJA_OD, :DATUM_VELJA_DO,
       :PROCENT_POPUSTA, :PROCENT_BONITETE_EDENAR,
       :NAZIV, :PODJETJE,
       :datumVnosa, :datumSpremembe, :ODGOVORNA_OSEBA
     )`,
    {
      ...norm,
      datumVnosa: today,
      datumSpremembe: today
    },
    { db: 'GASTRO' }
  );

  await logLojalnostKronologija(
    `Nov zapis (Tip=${norm.TIP_LOJALNOSTI}, Nivo${norm.NIVOROS}=${norm.SIFRAROS}, BR=${norm.BONITETNI_RAZRED}, ${formatSloDate(norm.DATUM_VELJA_OD)}..${formatSloDate(norm.DATUM_VELJA_DO)}, Popust=${norm.PROCENT_POPUSTA}%)`,
    user
  );

  return { ok: true };
}

async function deleteLojalnostRow(body = {}, user = null) {
  const key = {
    TIP_LOJALNOSTI: String(body.TIP_LOJALNOSTI ?? '').trim(),
    NIVOROS: toInt(body.NIVOROS, 0),
    SIFRAROS: toInt(body.SIFRAROS, 0),
    BONITETNI_RAZRED: toInt(body.BONITETNI_RAZRED, 0),
    DATUM_VELJA_OD: toDateOnly(body.DATUM_VELJA_OD),
    DATUM_VELJA_DO: toDateOnly(body.DATUM_VELJA_DO)
  };

  if (!key.TIP_LOJALNOSTI || key.NIVOROS <= 0 || key.SIFRAROS <= 0 || key.BONITETNI_RAZRED <= 0 || !key.DATUM_VELJA_OD || !key.DATUM_VELJA_DO) {
    return { ok: false, errors: ['Manjkajo ključi zapisa lojalnostne sheme za brisanje.'] };
  }

  const dialect = dbManager.getActiveDialect();
  const del = await queryRunner.execute(
    `DELETE FROM LOJALNOSTNA_SHEMA
     WHERE TIP_LOJALNOSTI = :TIP_LOJALNOSTI
       AND NIVOROS = :NIVOROS
       AND SIFRAROS = :SIFRAROS
       AND BONITETNI_RAZRED = :BONITETNI_RAZRED
       AND ${dialect.truncDateExpr('DATUM_VELJA_OD')} = ${dialect.truncDateExpr(':DATUM_VELJA_OD')}
       AND ${dialect.truncDateExpr('DATUM_VELJA_DO')} = ${dialect.truncDateExpr(':DATUM_VELJA_DO')}`,
    key,
    { db: 'GASTRO' }
  );

  if (toInt(del?.rowsAffected, 0) === 0) {
    return { ok: false, errors: ['Zapis za brisanje ni bil najden v bazi.'] };
  }

  await logLojalnostKronologija(
    `Izbrisan zapis (Tip=${key.TIP_LOJALNOSTI}, Nivo${key.NIVOROS}=${key.SIFRAROS}, BR=${key.BONITETNI_RAZRED}, ${formatSloDate(key.DATUM_VELJA_OD)}..${formatSloDate(key.DATUM_VELJA_DO)})`,
    user
  );

  return { ok: true };
}

module.exports = {
  NIVO_ROS_OPTIONS,
  formatIsoDate,
  formatSloDate,
  normalizeLojalnostPayload,
  validateLojalnostRow,
  isSameLojalnostKey,
  hasDateOverlap,
  loadLojalnostDropdowns,
  listLojalnostShema,
  checkDuplicateAndOverlap,
  saveLojalnostRow,
  deleteLojalnostRow
};
