'use strict';

const { queryRunner, kronologijaService } = require('@ros/core');

// ---------------------------------------------------------------------------
// Pomožne funkcije za številke in datume
// ---------------------------------------------------------------------------

function toInt(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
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

function round4(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function round6(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000000) / 1000000;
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

function addDays(dateVal, days) {
  const dt = toDateOnly(dateVal);
  if (!dt) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + Number(days || 0));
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
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function formatMoneySlo(val) {
  const n = round2(toNum(val, 0));
  return n.toFixed(2).replace('.', ',');
}

// ---------------------------------------------------------------------------
// Čiste funkcije (enotsko testirljive brez baze — port FormSlabitve.pas)
// ---------------------------------------------------------------------------

/**
 * Razčleni vneseni procent iz edprocent (npr. "90" ali "85,5") v faktor = procent / 100
 * (natančen port FormSlabitve.edprocentExit).
 */
function parseSlabitevFactor(procentInput) {
  if (procentInput === undefined || procentInput === null || String(procentInput).trim() === '') {
    return {
      valid: false,
      ok: false,
      procent: 0,
      faktor: 0,
      error: 'Procent slabitve je obvezen (npr. 90 za faktor 0,90).'
    };
  }
  const raw = String(procentInput).trim().replace(',', '.');
  const p = Number(raw);
  if (!Number.isFinite(p) || p <= 0) {
    return {
      valid: false,
      ok: false,
      procent: 0,
      faktor: 0,
      error: 'Procent slabitve mora biti število večje od 0.'
    };
  }
  if (p > 100) {
    return {
      valid: false,
      ok: false,
      procent: 0,
      faktor: 0,
      error: 'Procent slabitve ne sme presegati 100 %.'
    };
  }

  return {
    valid: true,
    ok: true,
    procent: round4(p),
    faktor: round6(p / 100)
  };
}

/**
 * Validacija vhodnih parametrov obdobja in procenta/faktorja.
 */
function validateSlabitevParams({ datumOd, datumDo, procent = '90' } = {}) {
  const errors = [];
  const dtOd = toDateOnly(datumOd);
  const dtDo = toDateOnly(datumDo);
  const factorInfo = parseSlabitevFactor(procent);

  if (!dtOd) errors.push('Datum Od je obvezen.');
  if (!dtDo) errors.push('Datum Do je obvezen.');
  if (dtOd && dtDo && dtDo.getTime() < dtOd.getTime()) {
    errors.push('Datum Do ne sme biti manjši od datuma Od.');
  }
  if (!factorInfo.valid) {
    errors.push(factorInfo.error);
  }

  return {
    valid: errors.length === 0,
    ok: errors.length === 0,
    errors,
    datumOd: dtOd,
    datumDo: dtDo,
    datumDoPlus1: dtDo ? addDays(dtDo, 1) : null,
    procent: factorInfo.procent,
    faktor: factorInfo.faktor
  };
}

/**
 * Čisti izračun pogleda 1 — Saldo (sqlBoniSaldo / btnSaldoClick).
 */
function calculateSlabitevSaldo({ saldo = 0, faktor = 0.9, stBonov = 0, stNeobdelanih = 0, saldoNeobdelanih = 0 } = {}) {
  const s = round4(toNum(saldo, 0));
  const f = toNum(faktor, 0);
  const sFaktor = round4(s * f);
  const razlika = round4(s - sFaktor);
  const sNeobd = round4(toNum(saldoNeobdelanih, 0));
  const sNeobdFaktor = round4(sNeobd * f);

  return {
    stBonov: toInt(stBonov, 0),
    saldo: round2(s),
    saldoFaktor: round2(sFaktor),
    razlika: round2(razlika),
    stNeobdelanih: toInt(stNeobdelanih, 0),
    saldoNeobdelanih: round2(sNeobd),
    saldoNeobdelanihFaktor: round2(sNeobdFaktor),
    razlikaNeobdelanih: round2(sNeobd - sNeobdFaktor)
  };
}

/**
 * Čisti izračun pogleda 4 — Simulacija (natančen port FormSlabitve.btnSimulacijaClick + Memo1).
 */
function calculateSlabitevSimulation(input = {}) {
  let effFaktor = toNum(input.faktor, 0);
  let effProcent = toNum(input.procent, 0);
  if (effFaktor <= 0 && input.procent !== undefined) {
    const parsed = parseSlabitevFactor(input.procent);
    effFaktor = parsed.faktor;
    effProcent = parsed.procent;
  } else if (effFaktor > 0 && effProcent <= 0) {
    effProcent = round4(effFaktor * 100);
  }

  const rawSaldoNovi = input.saldoNovi ?? input.saldonovi ?? input.SALDONOVI ?? 0;
  const rawSlabitevPrej = input.slabitevPrej ?? input.slabitevprej ?? input.SLABITEVPREJ ?? 0;
  const rawSaldoPrej = input.saldoPrej ?? input.saldoprej ?? input.SALDOPREJ;

  const saldonovi = round4(toNum(rawSaldoNovi, 0));
  const saldofaktornovi = round4(saldonovi * effFaktor);
  const razlikanovi = round4(saldonovi - saldofaktornovi);
  const slabitevprej = round4(toNum(rawSlabitevPrej, 0));
  const saldoprej = rawSaldoPrej !== undefined && rawSaldoPrej !== null
    ? round4(toNum(rawSaldoPrej, 0))
    : (effFaktor > 0 ? round4(slabitevprej / effFaktor) : 0);

  // tblSimRazlika := slabitevprej - saldofaktornovi (vrstica 119 v FormSlabitve.pas)
  const simNoviStari = round4(slabitevprej - saldofaktornovi);

  // Formule iz Memo1 (vrstice 104-110 v FormSlabitve.pas)
  const razlikaMedOsnovami = round4(saldoprej - saldonovi);
  const prejsnjaRazlikaSlabitve = round4(saldoprej - slabitevprej);
  const razlikaOsnovaZaDavek = round4(razlikaMedOsnovami - prejsnjaRazlikaSlabitve);

  const datumOdSlo = formatSloDate(input.datumOd) || String(input.datumOdSlo || '');
  const datumDoSlo = formatSloDate(input.datumDo) || String(input.datumDoSlo || '');

  const distinctSDatum = Array.isArray(input.distinctSDatum) ? input.distinctSDatum : [];
  const distinctSProcent = Array.isArray(input.distinctSProcent) ? input.distinctSProcent : [];
  const distinctSDatumTime = Array.isArray(input.distinctSDatumTime) ? input.distinctSDatumTime : [];

  const warnings = [];
  if (distinctSDatum.length > 1) {
    warnings.push('Opozorilo: v izbranem obdobju je več različnih datumov predhodnih slabitev (SDATUM)!');
  }
  if (distinctSProcent.length > 1) {
    warnings.push('Opozorilo: v izbranem obdobju je več različnih faktorjev predhodnih slabitev (SPROCENT)!');
  }

  const memoLines = [
    `V obdobju od ${datumOdSlo} do ${datumDoSlo} smo izvedli slabitev v višini: ${formatMoneySlo(slabitevprej)} za saldo: ${formatMoneySlo(saldoprej)}`,
    `Novi saldo za slabitev: ${formatMoneySlo(saldonovi)} in nova razlika: ${formatMoneySlo(razlikanovi)}`,
    `Razlika med osnovami za slabitev: ${formatMoneySlo(razlikaMedOsnovami)}`,
    `Prejšnja razlika slabitve: ${formatMoneySlo(prejsnjaRazlikaSlabitve)}`,
    `Razlika med slabitvami (nova osnova za davek): ${formatMoneySlo(razlikaOsnovaZaDavek)}`
  ];

  const firstSDatum = distinctSDatum[0] ?? null;
  const firstSProcent = distinctSProcent[0] ?? null;
  const firstSDatumTime = distinctSDatumTime[0] ?? null;

  return {
    datumSimulacijeSlo: formatSloDate(new Date()),
    datumOdSlo,
    datumDoSlo,
    procent: effProcent,
    faktor: effFaktor,
    stBonov: toInt(input.stBonov ?? input.ST_BONOV, 0),
    saldoprej: round2(saldoprej),
    slabitevprej: round2(slabitevprej),
    saldonovi: round2(saldonovi),
    saldofaktornovi: round2(saldofaktornovi),
    razlikanovi: round2(razlikanovi),
    simNoviStari: round2(simNoviStari),
    razlikaMedOsnovami: round2(razlikaMedOsnovami),
    prejsnjaRazlikaSlabitve: round2(prejsnjaRazlikaSlabitve),
    razlikaOsnovaZaDavek: round2(razlikaOsnovaZaDavek),
    sDatumSlo: firstSDatum ? formatSloDate(firstSDatum) : '',
    sProcent: firstSProcent !== null && firstSProcent !== undefined ? toNum(firstSProcent, 0) : null,
    sDatumIzvedbeSlo: firstSDatumTime ? formatSloDateTime(firstSDatumTime) : '',
    multipleSDatum: distinctSDatum.length > 1,
    multipleSProcent: distinctSProcent.length > 1,
    warnings,
    memoLines,
    memoText: memoLines.join('\n')
  };
}

// ---------------------------------------------------------------------------
// Poizvedbe in posodobitve nad DBRECEPC.BONI (STATUS = 'I')
// ---------------------------------------------------------------------------

async function logBoniKronologija(opis, user) {
  try {
    await kronologijaService.logKronologija({
      osebaId: toInt(user?.osebaId || user?.id, 0),
      opis,
      force: true
    });
  } catch (_) {}
}

/**
 * Privzeto obdobje ob odprtju zaslona (port FormSlabitve.FormCreate):
 * Če obstaja MAX(SDATUM) >= 1950-01-01 -> [MAX(SDATUM)+1, +365 dni], sicer [danes-7, danes].
 */
async function resolveDefaultDateRange() {
  const today = toDateOnly(new Date());
  try {
    const row = await queryRunner.queryOne(
      'SELECT MAX(SDATUM) AS MAX_SDATUM FROM BONI WHERE SDATUM IS NOT NULL',
      {},
      { db: 'DBRECEPC', skipAudit: true }
    );
    const maxSdatum = toDateOnly(row?.MAX_SDATUM);
    if (maxSdatum && maxSdatum.getFullYear() >= 1950) {
      const dtOd = addDays(maxSdatum, 1);
      const dtDo = addDays(dtOd, 365);
      return {
        datumOdIso: formatIsoDate(dtOd),
        datumDoIso: formatIsoDate(dtDo),
        lastSDatumSlo: formatSloDate(maxSdatum)
      };
    }
  } catch (_) {}

  return {
    datumOdIso: formatIsoDate(addDays(today, -7)),
    datumDoIso: formatIsoDate(today),
    lastSDatumSlo: ''
  };
}

/**
 * 1. Saldo (btnSaldoClick)
 */
async function getBoniSaldo(params) {
  const row = await queryRunner.queryOne(
    `SELECT
       COUNT(*) AS ST_BONOV,
       COALESCE(SUM(ZNESEK - ZNESEK_KORISCEN), 0) AS SALDO,
       SUM(CASE WHEN SDATUM IS NULL THEN 1 ELSE 0 END) AS ST_NEOBDELANIH,
       COALESCE(SUM(CASE WHEN SDATUM IS NULL THEN (ZNESEK - ZNESEK_KORISCEN) ELSE 0 END), 0) AS SALDO_NEOBDELANIH
     FROM BONI
     WHERE DATUM >= :datumOd
       AND DATUM < :datumDoPlus1
       AND STATUS = 'I'
       AND (ZNESEK - ZNESEK_KORISCEN) <> 0`,
    {
      datumOd: params.datumOd,
      datumDoPlus1: params.datumDoPlus1
    },
    { db: 'DBRECEPC' }
  );

  return calculateSlabitevSaldo({
    saldo: row?.SALDO || 0,
    faktor: params.faktor,
    stBonov: row?.ST_BONOV || 0,
    stNeobdelanih: row?.ST_NEOBDELANIH || 0,
    saldoNeobdelanih: row?.SALDO_NEOBDELANIH || 0
  });
}

/**
 * 2. Obdelani / Stanje (btnStanjeClick)
 */
async function getBoniStanje(params) {
  const row = await queryRunner.queryOne(
    `SELECT
       COUNT(*) AS ST_OBDELANIH,
       COALESCE(SUM(SSALDO), 0) AS SSALDO,
       COALESCE(SUM(ZNESEK - ZNESEK_KORISCEN), 0) AS SALDO_ORIGINAL
     FROM BONI
     WHERE DATUM >= :datumOd
       AND DATUM < :datumDoPlus1
       AND SDATUM IS NOT NULL
       AND STATUS = 'I'`,
    {
      datumOd: params.datumOd,
      datumDoPlus1: params.datumDoPlus1
    },
    { db: 'DBRECEPC' }
  );

  const ssaldo = round2(toNum(row?.SSALDO, 0));
  const saldoOriginal = round2(toNum(row?.SALDO_ORIGINAL, 0));

  return {
    stObdelanih: toInt(row?.ST_OBDELANIH, 0),
    ssaldo,
    saldoOriginal,
    razlikaObdelanih: round2(saldoOriginal - ssaldo)
  };
}

/**
 * 3. Zgodovina (btnZGClick — distinct SDATUM, SPROCENT, število bonov in vsote v obdobju)
 */
async function getBoniZgodovina(params) {
  const binds = {
    datumOd: params.datumOd,
    datumDoPlus1: params.datumDoPlus1
  };

  let rows;
  try {
    rows = await queryRunner.query(
      `SELECT
         SDATUM,
         SPROCENT,
         MAX(SDATUMTIME) AS SDATUMTIME,
         COUNT(*) AS ST_BONOV,
         COALESCE(SUM(ZNESEK - ZNESEK_KORISCEN), 0) AS SALDO_ORIGINAL,
         COALESCE(SUM(SSALDO), 0) AS SSALDO
       FROM BONI
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND SDATUM IS NOT NULL
         AND STATUS = 'I'
       GROUP BY SDATUM, SPROCENT
       ORDER BY SDATUM DESC`,
      binds,
      { db: 'DBRECEPC' }
    );
  } catch (_) {
    // Varnostni fallback za starejše baze brez stolpcev SPROCENT / SDATUMTIME
    rows = await queryRunner.query(
      `SELECT
         SDATUM,
         COUNT(*) AS ST_BONOV,
         COALESCE(SUM(ZNESEK - ZNESEK_KORISCEN), 0) AS SALDO_ORIGINAL,
         COALESCE(SUM(SSALDO), 0) AS SSALDO
       FROM BONI
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND SDATUM IS NOT NULL
         AND STATUS = 'I'
       GROUP BY SDATUM
       ORDER BY SDATUM DESC`,
      binds,
      { db: 'DBRECEPC' }
    );
  }

  return rows.map((r) => {
    const saldoOrig = round2(toNum(r.SALDO_ORIGINAL, 0));
    const ssaldo = round2(toNum(r.SSALDO, 0));
    const sproc = r.SPROCENT !== null && r.SPROCENT !== undefined ? toNum(r.SPROCENT, 0) : null;
    return {
      SDATUM: r.SDATUM,
      SDATUM_SLO: formatSloDate(r.SDATUM),
      SPROCENT: sproc,
      SPROCENT_PCT: sproc !== null ? round2(sproc * 100) : null,
      SDATUMTIME_SLO: formatSloDateTime(r.SDATUMTIME),
      ST_BONOV: toInt(r.ST_BONOV, 0),
      SALDO_ORIGINAL: saldoOrig,
      SSALDO: ssaldo,
      RAZLIKA: round2(saldoOrig - ssaldo)
    };
  });
}

/**
 * 4. Simulacija (btnSimulacijaClick) + zapis v KRONOLOGIJA
 */
async function runSlabitevSimulation(rawInput = {}, user = null) {
  const check = validateSlabitevParams(rawInput);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }

  const binds = {
    datumOd: check.datumOd,
    datumDoPlus1: check.datumDoPlus1
  };

  const [aggRow, sdatumRows, sprocentRows, sdatumTimeRows] = await Promise.all([
    queryRunner.queryOne(
      `SELECT
         COUNT(*) AS ST_BONOV,
         COALESCE(SUM(ZNESEK - ZNESEK_KORISCEN), 0) AS SALDONOVI,
         COALESCE(SUM(SSALDO / :faktorDiv), 0) AS SALDOPREJ,
         COALESCE(SUM(SSALDO), 0) AS SLABITEVPREJ
       FROM BONI
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND (((ZNESEK - ZNESEK_KORISCEN) <> 0) OR (COALESCE(SSALDO, 0) <> 0))
         AND STATUS = 'I'`,
      { ...binds, faktorDiv: check.faktor },
      { db: 'DBRECEPC' }
    ),
    queryRunner.query(
      `SELECT DISTINCT SDATUM
       FROM BONI
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND SDATUM IS NOT NULL
         AND STATUS = 'I'
       ORDER BY SDATUM ASC`,
      binds,
      { db: 'DBRECEPC', skipAudit: true }
    ).catch(() => []),
    queryRunner.query(
      `SELECT DISTINCT SPROCENT
       FROM BONI
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND SDATUM IS NOT NULL
         AND STATUS = 'I'`,
      binds,
      { db: 'DBRECEPC', skipAudit: true }
    ).catch(() => []),
    queryRunner.query(
      `SELECT DISTINCT SDATUMTIME
       FROM BONI
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND SDATUM IS NOT NULL
         AND STATUS = 'I'`,
      binds,
      { db: 'DBRECEPC', skipAudit: true }
    ).catch(() => [])
  ]);

  const distinctSDatum = sdatumRows.map((r) => r.SDATUM).filter(Boolean);
  const distinctSProcent = sprocentRows
    .map((r) => r.SPROCENT)
    .filter((v) => v !== null && v !== undefined);
  const distinctSDatumTime = sdatumTimeRows.map((r) => r.SDATUMTIME).filter(Boolean);

  const sim = calculateSlabitevSimulation({
    stBonov: aggRow?.ST_BONOV || 0,
    saldoNovi: aggRow?.SALDONOVI || 0,
    saldoPrej: aggRow?.SALDOPREJ ?? 0,
    slabitevPrej: aggRow?.SLABITEVPREJ || 0,
    faktor: check.faktor,
    procent: check.procent,
    datumOd: check.datumOd,
    datumDo: check.datumDo,
    distinctSDatum,
    distinctSProcent,
    distinctSDatumTime
  });

  if (sim.multipleSDatum) {
    await logBoniKronologija(
      `Slabitev SIM napaka v izbranem od: ${sim.datumOdSlo} do: ${sim.datumDoSlo} je več datumov slabitev !`,
      user
    );
  }
  if (sim.multipleSProcent) {
    await logBoniKronologija(
      `Slabitev SIM napaka v izbranem od: ${sim.datumOdSlo} do: ${sim.datumDoSlo} je več faktorjev slabitev !`,
      user
    );
  }

  await logBoniKronologija(
    `Slabitev SIM od: ${sim.datumOdSlo} do: ${sim.datumDoSlo} SaldoFaktor: ${sim.saldofaktornovi.toFixed(2)} Razlika: ${sim.simNoviStari.toFixed(2)} Slabitev prej: ${sim.slabitevprej.toFixed(2)}`,
    user
  );

  return { ok: true, simulation: sim };
}

/**
 * 5. Izvedi slabitev (port FormSlabitve.btnUpdateClick) + zapis v KRONOLOGIJA
 */
async function executeSlabitev(rawInput = {}, user = null) {
  const check = validateSlabitevParams(rawInput);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }

  const now = new Date();
  let updResult;

  try {
    updResult = await queryRunner.execute(
      `UPDATE BONI
       SET SDATUM = :sdatum,
           SSALDO = (ZNESEK - ZNESEK_KORISCEN) * :faktor,
           SPROCENT = :sprocent,
           SDATUMTIME = :sdatumTime
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND (ZNESEK - ZNESEK_KORISCEN) <> 0
         AND SDATUM IS NULL
         AND STATUS = 'I'`,
      {
        sdatum: check.datumDo,
        faktor: check.faktor,
        sprocent: check.faktor,
        sdatumTime: now,
        datumOd: check.datumOd,
        datumDoPlus1: check.datumDoPlus1
      },
      { db: 'DBRECEPC' }
    );
  } catch (_) {
    // Varnostni fallback, če baza še nima SPROCENT / SDATUMTIME
    updResult = await queryRunner.execute(
      `UPDATE BONI
       SET SDATUM = :sdatum,
           SSALDO = (ZNESEK - ZNESEK_KORISCEN) * :faktor
       WHERE DATUM >= :datumOd
         AND DATUM < :datumDoPlus1
         AND (ZNESEK - ZNESEK_KORISCEN) <> 0
         AND SDATUM IS NULL
         AND STATUS = 'I'`,
      {
        sdatum: check.datumDo,
        faktor: check.faktor,
        datumOd: check.datumOd,
        datumDoPlus1: check.datumDoPlus1
      },
      { db: 'DBRECEPC' }
    );
  }

  const rowsAffected = toInt(updResult?.rowsAffected, 0);
  const datumOdSlo = formatSloDate(check.datumOd);
  const datumDoSlo = formatSloDate(check.datumDo);

  await logBoniKronologija(
    `Slabitev UPDATE od: ${datumOdSlo} do: ${datumDoSlo} Faktor: ${check.faktor} (Število zapisov: ${rowsAffected})`,
    user
  );

  return {
    ok: true,
    rowsAffected,
    datumOdIso: formatIsoDate(check.datumOd),
    datumDoIso: formatIsoDate(check.datumDo),
    datumOdSlo,
    datumDoSlo,
    procent: check.procent,
    faktor: check.faktor
  };
}

/**
 * Naloži vse analitične poglede (Saldo, Obdelani/Stanje, Zgodovina) za glavno stran.
 */
async function loadSlabitevOverview({ datumOd, datumDo, procent = '90' } = {}) {
  let effOd = datumOd;
  let effDo = datumDo;
  let lastSDatumSlo = '';

  if (!effOd || !effDo) {
    const defRange = await resolveDefaultDateRange();
    effOd = effOd || defRange.datumOdIso;
    effDo = effDo || defRange.datumDoIso;
    lastSDatumSlo = defRange.lastSDatumSlo;
  }

  const check = validateSlabitevParams({ datumOd: effOd, datumDo: effDo, procent });
  if (!check.valid) {
    return {
      ok: false,
      errors: check.errors,
      filters: {
        datumOd: formatIsoDate(effOd) || String(effOd || ''),
        datumDo: formatIsoDate(effDo) || String(effDo || ''),
        procent: String(procent || '90'),
        faktor: 0.9
      },
      lastSDatumSlo,
      saldo: calculateSlabitevSaldo({ saldo: 0, faktor: 0.9 }),
      stanje: { stObdelanih: 0, ssaldo: 0, saldoOriginal: 0, razlikaObdelanih: 0 },
      zgodovina: []
    };
  }

  const [saldo, stanje, zgodovina] = await Promise.all([
    getBoniSaldo(check),
    getBoniStanje(check),
    getBoniZgodovina(check)
  ]);

  return {
    ok: true,
    errors: [],
    filters: {
      datumOd: formatIsoDate(check.datumOd),
      datumDo: formatIsoDate(check.datumDo),
      datumOdSlo: formatSloDate(check.datumOd),
      datumDoSlo: formatSloDate(check.datumDo),
      procent: String(check.procent),
      faktor: check.faktor
    },
    lastSDatumSlo,
    saldo,
    stanje,
    zgodovina
  };
}

module.exports = {
  formatIsoDate,
  formatSloDate,
  formatSloDateTime,
  formatMoneySlo,
  parseSlabitevFactor,
  validateSlabitevParams,
  calculateSlabitevSaldo,
  calculateSlabitevSimulation,
  resolveDefaultDateRange,
  getBoniSaldo,
  getBoniStanje,
  getBoniZgodovina,
  runSlabitevSimulation,
  executeSlabitev,
  loadSlabitevOverview
};
