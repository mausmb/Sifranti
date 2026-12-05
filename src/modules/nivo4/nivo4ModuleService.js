'use strict';

const { queryRunner, iniService, kronologijaService } = require('@ros/core');
const { partnerService } = require('@ros/skupni');

const sharedPartnerSvc = partnerService.createPartnerService({ queryRunner, defaultDb: 'GASTRO' });

function toInt(val, def = 0) {
  if (val === undefined || val === null || val === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
}

function toNum(val, def = 0) {
  if (val === undefined || val === null || val === '') return def;
  const n = Number(String(val).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : def;
}

function parseIntList(csv) {
  return String(csv || '')
    .split(/[,;\s]+/)
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * Prebere aktivna NIVO4 pravila iz SIFRANTIINI (Globals.pas ekvivalent).
 */
function getNivo4IniRules() {
  const g = (sec, key, def) => iniService.getIni(sec, key, def);
  const modelKrka = Boolean(g('PARAMETRI', 'MODELKRKA', false));
  const aiNivo4Central = Boolean(g('PARAMETRI', 'AiNivo4Central', false));
  let aiNivo4Single = Boolean(g('PARAMETRI', 'AiNivo4Single', false));

  // FormNivo4.FormShow: če ni nastavljen noben model, privzeto vklopi AiNivo4Single
  if (!modelKrka && !aiNivo4Central && !aiNivo4Single) {
    aiNivo4Single = true;
  }

  return {
    modelKrka,
    aiNivo4Central,
    aiNivo4CentralSql: String(g('PARAMETRI', 'AiNivo4CentralSql', 'AND STR_MESTO_ID=:Strm') || ''),
    aiNivo4Single,
    obratAiNivo4: toInt(g('PARAMETRI', 'OBRATAINIVO4', 0), 0),
    popraviAi: Boolean(g('PARAMETRI', 'PopraviAI', true)),
    nivo4izNivo3: Boolean(g('PARAMETRI', 'Nivo4izNivo3', false)),
    nivo4izNivo2: Boolean(g('PARAMETRI', 'Nivo4izNivo2', false)),
    nivo4izNivo1: Boolean(g('PARAMETRI', 'Nivo4izNivo1', false)),
    nivo4jeNivo3: Boolean(g('PARAMETRI', 'Nivo4jeNivo3', false)),
    nivo4Receptura: Boolean(g('PARAMETRI', 'Nivo4Receptura', true)),
    nivo4RecepturaNull: Boolean(g('PARAMETRI', 'Nivo4RecepturaNull', false)),
    nivo4Strm: toInt(g('PARAMETRI', 'Nivo4Strm', 0), 0),
    recepturePoCasu: Boolean(g('PARAMETRI', 'Obdelujem recepture po FIRMAH in DATUMU', false)),
    modelSendvic: !modelKrka ? true : Boolean(g('PARAMETRI', 'MODELSENDVIC', false)),
    nivo2Konsignacija: String(g('PARAMETRI', 'Nivo2Konsignacija', '') || '').trim(),
    nivo4KontoIdPolniIzNivo2KontoIdP: Boolean(g('PARAMETRI', 'Nivo4KontoId_polniiz_Nivo2KontoIdP', false)),
    nivo1234ReadOnly: Boolean(g('PARAMETRI', 'Nivo1234ReadOnly', false)),
    autoPlu: Boolean(g('PARAMETRI', 'AUTOPLU', false)),
    autoNivo5: Boolean(g('PARAMETRI', 'autonivo5', false)),
    brisanjeNivo4: Boolean(g('PARAMETRI', 'brisanjenivo4', false)),
    tekociObrat: toInt(g('PARAMETRI', 'TEKOCIOBRAT', 1), 1)
  };
}

/**
 * Ekvivalent TdmNivo4.VrniProstiNivo4Id(vo): 1=NIVO1, 2=NIVO2, 3=NIVO3.
 */
async function vrniProstiNivo4Id(vo, nivoVal) {
  const col = vo === 1 ? 'NIVO1_ID' : vo === 2 ? 'NIVO2_ID' : 'NIVO3_ID';
  const id = toInt(nivoVal, 0);
  if (id <= 0) return 0;
  const row = await queryRunner.queryOne(
    `SELECT MAX(NIVO4_ID) + 1 AS STEVILO
     FROM NIVO4
     WHERE ${col} = :id
       AND NIVO4_ID + 1 NOT IN (SELECT NIVO4_ID FROM NIVO4 WHERE ${col} = :id)`,
    { id },
    { db: 'GASTRO' }
  );
  return toInt(row?.STEVILO, 0);
}

/**
 * Predogled naslednje šifre iz AINIVO4 ali NIVO4 (brez mutacije AINIVO4 pred shranjevanjem).
 */
async function peekNextFromAiNivo4(obratAi, nivo1Id) {
  try {
    const row = await queryRunner.queryOne(
      'SELECT MAX(AI) AS AI FROM AINIVO4 WHERE OBRAT_ID = :obratAi AND NIVO1_ID = :nivo1Id',
      { obratAi, nivo1Id },
      { db: 'GASTRO' }
    );
    const ai = toInt(row?.AI, 0);
    if (ai > 0) return ai + 1;
  } catch (_) {}

  const fallback = nivo1Id > 0
    ? await queryRunner.queryOne('SELECT MAX(NIVO4_ID) AS MAXID FROM NIVO4 WHERE NIVO1_ID = :nivo1Id', { nivo1Id }, { db: 'GASTRO' }).catch(() => null)
    : await queryRunner.queryOne('SELECT MAX(NIVO4_ID) AS MAXID FROM NIVO4', {}, { db: 'GASTRO' }).catch(() => null);
  return toInt(fallback?.MAXID, 0) + 1;
}

/**
 * Ekvivalent TdmNivo4.DolociNivo4Id (prednostni vrstni red iz DataNivo4.pas).
 */
async function dolociNivo4Id({
  nivo1Id = 0,
  nivo2Id = 0,
  nivo3Id = 0,
  strMestoId = 0,
  currentNivo4Id = 0,
  isEdit = false,
  isAdmin = false,
  rules = null
} = {}) {
  const r = rules || getNivo4IniRules();

  if (isEdit && !isAdmin) {
    return {
      allowed: false,
      nivo4Id: toInt(currentNivo4Id, 0),
      strategy: 'LOCKED_EDIT',
      message: 'Sprememba šifre NIVO4_ID pri urejanju ni dovoljena.'
    };
  }

  const n1 = toInt(nivo1Id, 0);
  const n2 = toInt(nivo2Id, 0);
  const n3 = toInt(nivo3Id, 0);
  const strm = toInt(strMestoId, 0);

  // 1. ModelKrka (brez AiNivo4Single in brez Nivo4izNivo3/2/1)
  if (r.modelKrka && !r.aiNivo4Single && !r.nivo4izNivo3 && !r.nivo4izNivo2 && !r.nivo4izNivo1) {
    if (r.aiNivo4Central) {
      if (n1 <= 0) return { allowed: true, nivo4Id: 0, strategy: 'AiNivo4Central', message: 'Najprej izberite NIVO3/NIVO1.' };
      const extraSql = r.aiNivo4CentralSql;
      const usesStrm = /:strm/i.test(extraSql);
      const params = usesStrm ? { nivo1: n1, strm } : { nivo1: n1 };
      const sql = `SELECT MAX(NIVO4_ID) + 1 AS AI FROM NIVO4 WHERE NIVO1_ID = :nivo1 ${extraSql.replace(/:Strm/gi, ':strm')}`;
      const row = await queryRunner.queryOne(sql, params, { db: 'GASTRO' }).catch(() => null);
      const nextId = Math.max(1, toInt(row?.AI, 1));
      return { allowed: true, nivo4Id: nextId, strategy: 'ModelKrka + AiNivo4Central' };
    }
    if (n1 <= 0) return { allowed: true, nivo4Id: 0, strategy: 'ModelKrka (AINIVO4)', message: 'Najprej izberite NIVO3/NIVO1.' };
    const nextId = await peekNextFromAiNivo4(r.obratAiNivo4, n1);
    return { allowed: true, nivo4Id: nextId, strategy: `ModelKrka (AINIVO4 obrat=${r.obratAiNivo4}, nivo1=${n1})` };
  }

  // 2. AiNivo4Single (brez Nivo4izNivo3/2/1)
  if (r.aiNivo4Single && !r.nivo4izNivo3 && !r.nivo4izNivo2 && !r.nivo4izNivo1) {
    if (toInt(currentNivo4Id, 0) > 0) {
      return { allowed: true, nivo4Id: toInt(currentNivo4Id, 0), strategy: 'AiNivo4Single (ohranjeno)' };
    }
    const nextId = await peekNextFromAiNivo4(0, 0);
    return { allowed: true, nivo4Id: nextId, strategy: 'AiNivo4Single (AINIVO4 0,0)' };
  }

  // 3. Nivo4izNivo3
  if (r.nivo4izNivo3 && !r.nivo4izNivo2 && !r.nivo4izNivo1) {
    if (n3 <= 0) return { allowed: true, nivo4Id: 0, strategy: 'Nivo4izNivo3' };
    const row = await queryRunner.queryOne('SELECT MAX(NIVO4_ID) AS STEVILO FROM NIVO4 WHERE NIVO3_ID = :n3', { n3 }, { db: 'GASTRO' }).catch(() => null);
    return { allowed: true, nivo4Id: toInt(row?.STEVILO, 0) + 1, strategy: `Nivo4izNivo3 (NIVO3=${n3})` };
  }

  // 4. Nivo4izNivo2
  if (r.nivo4izNivo2 && !r.nivo4izNivo1) {
    if (n2 <= 0) return { allowed: true, nivo4Id: 0, strategy: 'Nivo4izNivo2' };
    const row = await queryRunner.queryOne('SELECT MAX(NIVO4_ID) AS STEVILO FROM NIVO4 WHERE NIVO2_ID = :n2', { n2 }, { db: 'GASTRO' }).catch(() => null);
    return { allowed: true, nivo4Id: toInt(row?.STEVILO, 0) + 1, strategy: `Nivo4izNivo2 (NIVO2=${n2})` };
  }

  // 5. Nivo4izNivo1
  let resultId = toInt(currentNivo4Id, 0);
  let strategy = 'Ročni vnos';
  if (r.nivo4izNivo1 && n1 > 0) {
    const row = await queryRunner.queryOne('SELECT MAX(NIVO4_ID) AS STEVILO FROM NIVO4 WHERE NIVO1_ID = :n1', { n1 }, { db: 'GASTRO' }).catch(() => null);
    resultId = toInt(row?.STEVILO, 0) + 1;
    strategy = `Nivo4izNivo1 (NIVO1=${n1})`;
  }

  // 6. Nivo4jeNivo3
  if (r.nivo4jeNivo3 && n3 > 0) {
    resultId = n3;
    strategy = 'Nivo4jeNivo3 (NIVO4_ID = NIVO3_ID)';
  }

  return { allowed: true, nivo4Id: resultId, strategy };
}

/**
 * Ekvivalent TdmNivo4.Nivo4transakcije(sifra): preveri obstoj v MATE_VR in RACPOZIC.
 */
async function hasNivo4Transactions(nivo4Id) {
  const id = toInt(nivo4Id, 0);
  if (id <= 0) return false;
  try {
    const m = await queryRunner.queryOne('SELECT COUNT(NIVO4_ID) AS ST FROM MATE_VR WHERE NIVO4_ID = :id', { id }, { db: 'GASTRO' });
    if (toInt(m?.ST, 0) > 0) return true;
  } catch (_) {}
  try {
    const r = await queryRunner.queryOne('SELECT COUNT(NIVO4_ID) AS ST FROM RACPOZIC WHERE NIVO4_ID = :id', { id }, { db: 'GASTRO' });
    if (toInt(r?.ST, 0) > 0) return true;
  } catch (_) {}
  return false;
}

/**
 * Univerzalni F2 iskalnik za polja na FormNivo4Novo: partner, strm, konto, tarifa.
 */
async function searchF2Lookup(type, q = '', limit = 80) {
  const t = String(type || '').trim().toLowerCase();
  const needle = String(q || '').trim().toUpperCase();
  const dialect = queryRunner.getActiveDialect();
  const cap = (sql) => (typeof dialect.limitQuery === 'function' ? dialect.limitQuery(sql, limit) : sql);
  const params = {};

  if (t === 'partner') {
    const rows = await sharedPartnerSvc.searchPartners({ q, activeOnly: true, limit, db: 'GASTRO' });
    return rows.map((r) => ({
      ID: r.PARTNER_ID,
      NAZIV: r.NAZIV || '',
      EXTRA: [r.KRAJ || '', r.DAVCNA_ST ? `DDV: ${r.DAVCNA_ST}` : ''].filter(Boolean).join(' · ')
    }));
  }

  if (t === 'strm') {
    let where = 'COALESCE(V_UPORABI, 1) = 1';
    if (needle) {
      where += ` AND (UPPER(NAZIV) LIKE :q OR ${dialect.castVarchar('STR_MESTO_ID', 30)} LIKE :q OR UPPER(COALESCE(NAS_KRAJ,'')) LIKE :q)`;
      params.q = `%${needle}%`;
    }
    const base = `SELECT STR_MESTO_ID AS ID, NAZIV, COALESCE(NAS_KRAJ, '') AS EXTRA FROM STR_MESTO WHERE ${where} ORDER BY STR_MESTO_ID ASC`;
    return queryRunner.query(cap(base), params, { db: 'GASTRO' });
  }

  if (t === 'konto') {
    let where = '1=1';
    if (needle) {
      where = `(UPPER(KONTO_ID) LIKE :q OR UPPER(COALESCE(NAZIV_KONTO,'')) LIKE :q)`;
      params.q = `%${needle}%`;
    }
    const base = `SELECT KONTO_ID AS ID, COALESCE(NAZIV_KONTO, '') AS NAZIV, '' AS EXTRA FROM KONTI WHERE ${where} ORDER BY KONTO_ID ASC`;
    return queryRunner.query(cap(base), params, { db: 'GASTRO' });
  }

  if (t === 'tarifa') {
    let where = '1=1';
    if (needle) {
      where = `(UPPER(COALESCE(NAZIV,'')) LIKE :q OR UPPER(COALESCE(OZNAKA,'')) LIKE :q OR ${dialect.castVarchar('TARIFA_ID', 30)} LIKE :q)`;
      params.q = `%${needle}%`;
    }
    const base = `SELECT TARIFA_ID AS ID, COALESCE(NAZIV, '') AS NAZIV, DAVEK_PROC FROM TARIFA WHERE ${where} ORDER BY TARIFA_ID ASC`;
    const rows = await queryRunner.query(cap(base), params, { db: 'GASTRO' });
    return rows.map((r) => ({ ID: r.ID, NAZIV: r.NAZIV, EXTRA: r.DAVEK_PROC !== null && r.DAVEK_PROC !== undefined ? `${r.DAVEK_PROC}%` : '' }));
  }

  return [];
}

/**
 * F2 iskalnik za NIVO3 (išče po šifri NIVO3_ID ali nazivu NAZIV, z NIVO2.NIVO1_ID).
 */
async function searchNivo3(q = '', limit = 100) {
  const needle = String(q || '').trim().toUpperCase();
  const dialect = queryRunner.getActiveDialect();
  const params = {};
  let where = '1=1';
  if (needle) {
    where = `(UPPER(N3.NAZIV) LIKE :q OR ${dialect.castVarchar('N3.NIVO3_ID', 30)} LIKE :q)`;
    params.q = `%${needle}%`;
  }
  const baseSql = `
    SELECT N3.NIVO3_ID, N3.NAZIV, N3.NIVO2_ID, N2.NAZIV AS NIVO2_NAZIV,
           N2.NIVO1_ID, N1.NAZIV AS NIVO1_NAZIV, N3.RECEPTURA_DANE
    FROM NIVO3 N3
    LEFT JOIN NIVO2 N2 ON N2.NIVO2_ID = N3.NIVO2_ID
    LEFT JOIN NIVO1 N1 ON N1.NIVO1_ID = N2.NIVO1_ID
    WHERE ${where}
    ORDER BY N3.NAZIV ASC, N3.NIVO3_ID ASC
  `;
  const sql = typeof dialect.limitQuery === 'function' ? dialect.limitQuery(baseSql, limit) : baseSql;
  return queryRunner.query(sql, params, { db: 'GASTRO' });
}

/**
 * Ekvivalent TdmNivo4.tblNivo4NIVO3_IDChange + tblNivo4NIVO2_IDChange:
 * ob izbiri NIVO3 napolni vse kaskadne podatke in izračuna predlog NIVO4_ID.
 */
async function resolveNivo3Cascade(nivo3Id, { isEdit = false, isAdmin = false, currentNivo4Id = 0 } = {}) {
  const id = toInt(nivo3Id, 0);
  if (id <= 0) return { ok: false, error: 'NIVO3_ID mora biti večji od 0.' };

  const n3 = await queryRunner.queryOne(
    `SELECT N3.NIVO3_ID, N3.NAZIV, N3.NIVO2_ID, N2.NIVO1_ID, N3.KNJIG_SIFRA, N3.KONTO_ID, N3.KONTO_ID_R,
            N3.ENOTA_MERE_ID, N3.TARIFA_ID, N3.NABAVNA_TARIFA_ID, N3.NACIN_PRODAJE, N3.PENZION_OBROK, N3.RECEPTURA_DANE,
            N2.KONTO_ID AS N2_KONTO_ID, N2.KONTO_ID_P AS N2_KONTO_ID_P, N2.KONTO_ID_R AS N2_KONTO_ID_R
     FROM NIVO3 N3
     LEFT JOIN NIVO2 N2 ON N2.NIVO2_ID = N3.NIVO2_ID
     WHERE N3.NIVO3_ID = :id`,
    { id },
    { db: 'GASTRO' }
  );
  if (!n3) return { ok: false, error: `Skupina NIVO3 [${id}] ne obstaja.` };

  const rules = getNivo4IniRules();
  const recFlag = String(n3.RECEPTURA_DANE || '').trim().toUpperCase();
  const aliJeReceptura = recFlag === 'DA' || recFlag === '2';
  const aliJePolIzdelek = recFlag === '3';

  // Kaskada kontov: najprej NIVO3, nato NIVO2 (kot tblNivo4NIVO2_IDChange)
  let kontoId = String(n3.KONTO_ID || '').trim();
  let kontoIdR = String(n3.KONTO_ID_R || '').trim();
  if (n3.N2_KONTO_ID) kontoId = String(n3.N2_KONTO_ID).trim();
  if (rules.nivo4KontoIdPolniIzNivo2KontoIdP && n3.N2_KONTO_ID_P) {
    kontoId = String(n3.N2_KONTO_ID_P).trim();
  }
  if (n3.N2_KONTO_ID_R) kontoIdR = String(n3.N2_KONTO_ID_R).trim();

  const tarifaId = toInt(n3.TARIFA_ID, 0);
  const nabavnaTarifaId = toInt(n3.NABAVNA_TARIFA_ID, 0) || tarifaId;
  const strMestoId =
    rules.nivo4Strm !== 0 && (aliJeReceptura || aliJePolIzdelek) && !rules.recepturePoCasu
      ? rules.nivo4Strm
      : 0;

  let proposed = { allowed: true, nivo4Id: toInt(currentNivo4Id, 0), strategy: 'Ohranjeno' };
  if (!isEdit) {
    proposed = await dolociNivo4Id({
      nivo1Id: toInt(n3.NIVO1_ID, 0),
      nivo2Id: toInt(n3.NIVO2_ID, 0),
      nivo3Id: id,
      strMestoId,
      currentNivo4Id,
      isEdit: false,
      isAdmin,
      rules
    });
  }

  const nextId = proposed.nivo4Id;
  let sifraRecepture = 0;
  let akciza = 0;
  if (rules.nivo4Receptura && aliJeReceptura && nextId > 0) {
    sifraRecepture = nextId;
    akciza = 0;
  } else if (rules.nivo4Receptura && aliJePolIzdelek && nextId > 0) {
    akciza = nextId;
    sifraRecepture = 0;
  }

  return {
    ok: true,
    nivo3: n3,
    flags: { aliJeReceptura, aliJePolIzdelek, recepturaDane: recFlag },
    numbering: proposed,
    fields: {
      NIVO3_ID: id,
      NIVO2_ID: toInt(n3.NIVO2_ID, 0) || '',
      NIVO1_ID: toInt(n3.NIVO1_ID, 0) || '',
      NIVO4_ID: nextId || '',
      NAZIV: String(n3.NAZIV || '').trim(),
      NAZIV_ZA_RAC: String(n3.NAZIV || '').trim(),
      KNJIG_SIFRA: String(n3.KNJIG_SIFRA || '').trim(),
      KONTO_ID: kontoId,
      KONTO_ID_R: kontoIdR,
      ENOTA_MERE_ID: toInt(n3.ENOTA_MERE_ID, 1),
      TARIFA_ID: tarifaId || '',
      NABAVNA_TARIFA_ID: nabavnaTarifaId || '',
      NACIN_PRODAJE: toInt(n3.NACIN_PRODAJE, 0),
      PENZION_OBROK: toInt(n3.PENZION_OBROK, 1),
      STR_MESTO_ID: strMestoId,
      SIFRA_RECEPTURE: sifraRecepture,
      AKCIZA: akciza
    }
  };
}

/**
 * Pravila zaklepanja hierarhičnih polj NIVO1..NIVO4:
 * - Edit: vedno zaklenjena NIVO1, NIVO2, NIVO3, NIVO4
 * - Insert + Nivo4izNivo3: zaklenjena NIVO1, NIVO2
 * - Insert + Nivo4izNivo2: zaklenjen NIVO1
 * - Insert + Nivo4izNivo1: odklenjena
 */
function getNivo4HierarchyLocks({ isEdit = false, rules = null } = {}) {
  const r = rules || getNivo4IniRules();
  if (isEdit) {
    return { lockNivo1: true, lockNivo2: true, lockNivo3: true, lockNivo4: true };
  }
  const lockNivo1 = Boolean(r.nivo4izNivo3 || r.nivo4izNivo2);
  const lockNivo2 = Boolean(r.nivo4izNivo3);
  return { lockNivo1, lockNivo2, lockNivo3: false, lockNivo4: false };
}

/**
 * Čista, sinhrona poslovna validacija NIVO4 (port DataNivo4 + FormNivo4Novo + DialogNivo4).
 */
function validateNivo4BusinessRules(payload = {}, ctx = {}) {
  const errors = [];
  const rules = ctx.rules || {
    nivo2Konsignacija: '',
    modelSendvic: true,
    nivo1234ReadOnly: false
  };
  const isEdit = Boolean(ctx.isEdit);
  const isAdmin = Boolean(ctx.isAdmin);
  const hasTransactions = Boolean(ctx.hasTransactions);
  const orig = ctx.original || null;

  if (isEdit && rules.nivo1234ReadOnly && !isAdmin) {
    errors.push('Urejanje NIVO4 je onemogočeno (Nivo1234ReadOnly = 1).');
  }

  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const nivo3Id = toInt(payload.NIVO3_ID, 0);
  const nivo2Id = toInt(payload.NIVO2_ID, 0);
  const naziv = String(payload.NAZIV || '').trim();
  const tarifaId = toInt(payload.TARIFA_ID, 0);
  const emId = toInt(payload.ENOTA_MERE_ID, 0);
  const sifraRecepture = toInt(payload.SIFRA_RECEPTURE, 0);
  const akciza = toInt(payload.AKCIZA, 0);
  const penzionObrok = toInt(payload.PENZION_OBROK, 1);
  const pretezniDob = toInt(payload.PRETEZNI_DOBAVITELJ, 0);

  if (nivo4Id <= 0) {
    errors.push('Šifra artikla (NIVO4_ID) mora biti pozitivno celo število.');
  }
  if (payload.NIVO3_ID !== undefined && nivo3Id <= 0) {
    errors.push('Skupina NIVO3 (NIVO3_ID) je obvezna — najprej izberite NIVO3.');
  }
  if (!naziv || naziv.length < 2) {
    errors.push('Naziv artikla (NAZIV) je obvezen (najmanj 2 znaka).');
  }
  if (payload.TARIFA_ID !== undefined && payload.TARIFA_ID !== '' && tarifaId < 0) {
    errors.push('Tarifa (TARIFA_ID) mora biti veljavna številka.');
  }
  if (payload.ENOTA_MERE_ID !== undefined && payload.ENOTA_MERE_ID !== '' && emId < 0) {
    errors.push('Enota mere (ENOTA_MERE_ID) mora biti veljavna številka.');
  }

  // Medsebojno izključevanje Receptura (SIFRA_RECEPTURE) vs. Polizdelek (AKCIZA)
  if (sifraRecepture > 0 && akciza > 0) {
    errors.push('Artikel ne more imeti hkrati vnesene Šifre recepture in Polizdelka/Akcize (izberite samo eno).');
  }

  // Penzionski obrok = 2 prepovedan za recepture/akcize (FormNivo4Novo.dbPenzionObrokExit)
  if (penzionObrok === 2 && (sifraRecepture > 0 || akciza > 0)) {
    errors.push('Penzionski obrok (2) ni dovoljen za artikle z recepturo ali polizdelkom/akcizo.');
  }

  // Konsignacija (FormNivo4Novo.dbPdobaviteljExit & DialogNivo4.FormCloseQuery)
  const konsList = parseIntList(rules.nivo2Konsignacija);
  if (konsList.length > 0 && nivo2Id > 0 && konsList.includes(nivo2Id) && pretezniDob <= 0) {
    errors.push(`Konsignacija (NIVO2=${nivo2Id}) — obvezen je vnos pretežnega dobavitelja (PRETEZNI_DOBAVITELJ).`);
  }

  // Pri urejanju (Edit) so NIVO1, NIVO2, NIVO3, NIVO4 zaklenjeni
  if (isEdit && orig) {
    if (orig.NIVO1_ID !== undefined && toInt(payload.NIVO1_ID, 0) !== toInt(orig.NIVO1_ID, 0)) {
      errors.push('Pri urejanju sprememba NIVO1_ID ni dovoljena (polje je zaklenjeno).');
    }
    if (orig.NIVO2_ID !== undefined && nivo2Id !== toInt(orig.NIVO2_ID, 0)) {
      errors.push('Pri urejanju sprememba NIVO2_ID ni dovoljena (polje je zaklenjeno).');
    }
    if (orig.NIVO3_ID !== undefined && nivo3Id !== toInt(orig.NIVO3_ID, 0)) {
      errors.push('Pri urejanju sprememba NIVO3_ID ni dovoljena (polje je zaklenjeno).');
    }
    if (orig.NIVO4_ID !== undefined && nivo4Id !== toInt(orig.NIVO4_ID, 0)) {
      errors.push('Pri urejanju sprememba NIVO4_ID ni dovoljena (polje je zaklenjeno).');
    }
  }

  // Zaklenjena polja pri obstoječih transakcijah (FormNivo4Novo.zaklenieditpolja)
  if (isEdit && hasTransactions && orig) {
    if (emId !== toInt(orig.ENOTA_MERE_ID, 0)) {
      errors.push('Enota mere (ENOTA_MERE_ID) je zaklenjena, ker ima artikel že knjižbe v MATE_VR ali RACPOZIC.');
    }
    if (sifraRecepture !== toInt(orig.SIFRA_RECEPTURE, 0)) {
      errors.push('Šifra recepture je zaklenjena, ker ima artikel že knjižbe v MATE_VR ali RACPOZIC.');
    }
    if (akciza !== toInt(orig.AKCIZA, 0)) {
      errors.push('Polizdelek/Akciza je zaklenjen, ker ima artikel že knjižbe v MATE_VR ali RACPOZIC.');
    }
    if (penzionObrok !== toInt(orig.PENZION_OBROK, 1)) {
      errors.push('Penzionski obrok je zaklenjen, ker ima artikel že knjižbe v MATE_VR ali RACPOZIC.');
    }
  }

  return { ok: errors.length === 0, errors };
}

async function loadNivo4FormData(nivo4Id = null, user = null) {
  const id = toInt(nivo4Id, 0);
  const rules = getNivo4IniRules();
  const isAdmin = Boolean(user?.isAdmin || user?.isXXL);

  const [article, tarife, enoteMere, nivo1List, nivo2List, nivo3List, barCodes, nivo4aList, hasTransactions] =
    await Promise.all([
      id > 0
        ? queryRunner
            .queryOne('SELECT * FROM NIVO4 WHERE NIVO4_ID = :id', { id }, { db: 'GASTRO' })
            .catch(() => null)
        : Promise.resolve(null),
      queryRunner.query('SELECT TARIFA_ID, NAZIV, DAVEK_PROC FROM TARIFA ORDER BY TARIFA_ID', {}, { db: 'GASTRO' }).catch(() => []),
      queryRunner.query('SELECT EMERE_ID, COALESCE(NAZIV, ENOTA_NAZIV) AS NAZIV FROM EMEREDAT ORDER BY EMERE_ID', {}, { db: 'GASTRO' }).catch(() => []),
      queryRunner.query('SELECT NIVO1_ID, NAZIV FROM NIVO1 ORDER BY NAZIV', {}, { db: 'GASTRO' }).catch(() => []),
      queryRunner.query('SELECT NIVO2_ID, NAZIV, NIVO1_ID FROM NIVO2 ORDER BY NAZIV', {}, { db: 'GASTRO' }).catch(() => []),
      queryRunner
        .query(
          `SELECT N3.NIVO3_ID, N3.NAZIV, N3.NIVO2_ID, N2.NIVO1_ID, N3.RECEPTURA_DANE
           FROM NIVO3 N3
           LEFT JOIN NIVO2 N2 ON N2.NIVO2_ID = N3.NIVO2_ID
           ORDER BY N3.NAZIV`,
          {},
          { db: 'GASTRO' }
        )
        .catch(() => []),
      id > 0
        ? queryRunner
            .query('SELECT BAR_CODE, NAZIV, PARTNER_ID, GTIN, CENA, V_UPORABI FROM NIVO4BAR WHERE NIVO4_ID = :id ORDER BY BAR_CODE', { id }, { db: 'GASTRO' })
            .catch(() => [])
        : Promise.resolve([]),
      id > 0
        ? queryRunner
            .query('SELECT NIVO4A_ID, NAZIV, ENOTA_MERE_ID, V_UPORABI FROM NIVO4A WHERE NIVO4_ID = :id ORDER BY NIVO4A_ID', { id }, { db: 'GASTRO' })
            .catch(() => [])
        : Promise.resolve([]),
      id > 0 ? hasNivo4Transactions(id) : Promise.resolve(false)
    ]);

  const isEdit = Boolean(article);
  let initialProposedId = '';
  let initialStrategy = '';
  if (!isEdit && rules.aiNivo4Single && !rules.nivo4izNivo3 && !rules.nivo4izNivo2 && !rules.nivo4izNivo1) {
    const p = await dolociNivo4Id({ isEdit: false, isAdmin, rules }).catch(() => ({ nivo4Id: 0, strategy: '' }));
    if (p.nivo4Id > 0) {
      initialProposedId = p.nivo4Id;
      initialStrategy = p.strategy;
    }
  }

  return {
    isEdit,
    isAdmin,
    rules,
    hierarchyLocks: getNivo4HierarchyLocks({ isEdit, rules }),
    hasTransactions,
    initialStrategy,
    article: article || {
      NIVO4_ID: id || initialProposedId || '',
      NAZIV: '',
      NAZIV_ZA_RAC: '',
      NIVO1_ID: '',
      NIVO2_ID: '',
      NIVO3_ID: '',
      TARIFA_ID: '',
      NABAVNA_TARIFA_ID: '',
      ENOTA_MERE_ID: 1,
      POLNJENJE: 1,
      SIFRA_RECEPTURE: 0,
      AKCIZA: 0,
      V_UPORABI: 1,
      NACIN_PRODAJE: 0,
      PENZION_OBROK: 1,
      DIM_TIP: '',
      PLU_CODE: 0,
      EP_HITRETIPKE: 1,
      TEZA: 0,
      PAKET: 0,
      IZPIS_NAROCILA: 0,
      KONTO_ID: '',
      KONTO_ID_R: '',
      PRETEZNI_DOBAVITELJ: 0,
      STRM_SKUPINA: '',
      ZA_INVENTURO: '',
      TIP_AKTIVNOSTI_ID: '',
      SM5: '',
      STR_MESTO_ID: 0,
      KNJIG_SIFRA: '',
      BAR_CODE: '',
      CENA: '',
      BAZENITEM: '',
      STANDARD: ''
    },
    tarife,
    enoteMere,
    nivo1List,
    nivo2List,
    nivo3List,
    barCodes,
    nivo4aList
  };
}

async function saveNivo4WithRules(payload, user) {
  const rules = getNivo4IniRules();
  const isAdmin = Boolean(user?.isAdmin || user?.isXXL);
  const isEditMode = payload._isEdit === '1' || payload._isEdit === 'true';

  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const existing = nivo4Id > 0
    ? await queryRunner
        .queryOne(
          'SELECT NIVO4_ID, NIVO1_ID, NIVO2_ID, NIVO3_ID, ENOTA_MERE_ID, SIFRA_RECEPTURE, AKCIZA, PENZION_OBROK, V_UPORABI FROM NIVO4 WHERE NIVO4_ID = :id',
          { id: nivo4Id },
          { db: 'GASTRO' }
        )
        .catch(() => null)
    : null;

  const isEdit = Boolean(existing) && isEditMode;
  const hasTransactions = isEdit ? await hasNivo4Transactions(nivo4Id) : false;

  // 1. Sinhrona poslovna pravila
  const check = validateNivo4BusinessRules(payload, { rules, isEdit, isAdmin, hasTransactions, original: existing });
  if (!check.ok) {
    return { ok: false, errors: check.errors };
  }

  const dbErrors = [];

  // 2. Pri INSERT ne sme že obstajati NIVO4_ID (AliNivo4obstaja)
  if (!isEditMode && existing) {
    dbErrors.push(`Šifra artikla NIVO4 [${nivo4Id}] že obstaja v bazi!`);
  }

  // 3. Edinstvenost BAR_CODE na aktivnih zapisih (FormNivo4Novo.dbBarkodaExit)
  const barCode = String(payload.BAR_CODE || '').trim();
  if (barCode) {
    const dupBar = await queryRunner
      .queryOne(
        'SELECT NIVO4_ID, NAZIV FROM NIVO4 WHERE NIVO4_ID <> :id AND V_UPORABI = 1 AND BAR_CODE = :bc',
        { id: nivo4Id, bc: barCode },
        { db: 'GASTRO' }
      )
      .catch(() => null);
    if (dupBar) {
      dbErrors.push(`Črtna koda "${barCode}" že obstaja pri aktivnem artiklu [${dupBar.NIVO4_ID}] ${dupBar.NAZIV}.`);
    }
  }

  // 4. Edinstvenost KNJIG_SIFRA na aktivnih zapisih (FormNivo4Novo.dbKnjigSifraExit)
  const knjigSifra = String(payload.KNJIG_SIFRA || '').trim();
  if (knjigSifra) {
    const dupKnj = await queryRunner
      .queryOne(
        'SELECT NIVO4_ID, NAZIV FROM NIVO4 WHERE NIVO4_ID <> :id AND V_UPORABI = 1 AND KNJIG_SIFRA = :ks',
        { id: nivo4Id, ks: knjigSifra },
        { db: 'GASTRO' }
      )
      .catch(() => null);
    if (dupKnj) {
      dbErrors.push(`Knjigovodska šifra "${knjigSifra}" že obstaja pri aktivnem artiklu [${dupKnj.NIVO4_ID}] ${dupKnj.NAZIV}.`);
    }
  }

  // 5. Krožna referenca v recepturi ARECEPT (FormNivo4Novo.dbReceptExit)
  const sifraRecepture = toInt(payload.SIFRA_RECEPTURE, 0);
  if (sifraRecepture > 0) {
    const recLoop = await queryRunner
      .queryOne(
        'SELECT COUNT(NIVO4_ID) AS ST FROM ARECEPT WHERE RECEPTURA_ID = :recId AND NIVO4_ID = :id',
        { recId: sifraRecepture, id: nivo4Id },
        { db: 'GASTRO' }
      )
      .catch(() => null);
    if (toInt(recLoop?.ST, 0) > 0) {
      dbErrors.push(`Artikel NIVO4 [${nivo4Id}] je že sestavina recepture [${sifraRecepture}] — krožna referenca ni dovoljena.`);
    }
  }

  // 6. Kontrola obstoja kontov v tabeli KONTI (dbKontoExit / dbKontorealizacijeExit)
  const kontoId = String(payload.KONTO_ID || '').trim();
  const kontoIdR = String(payload.KONTO_ID_R || '').trim();
  if (kontoId) {
    const k1 = await queryRunner.queryOne('SELECT KONTO_ID FROM KONTI WHERE KONTO_ID = :k', { k: kontoId }, { db: 'GASTRO' }).catch(() => ({ KONTO_ID: kontoId }));
    if (!k1) dbErrors.push(`Konto "${kontoId}" ne obstaja v šifrantu KONTI.`);
  }
  if (kontoIdR) {
    const k2 = await queryRunner.queryOne('SELECT KONTO_ID FROM KONTI WHERE KONTO_ID = :k', { k: kontoIdR }, { db: 'GASTRO' }).catch(() => ({ KONTO_ID: kontoIdR }));
    if (!k2) dbErrors.push(`Konto realizacije "${kontoIdR}" ne obstaja v šifrantu KONTI.`);
  }

  // 7. Kontrola PLU duplikata (KontrolaPlu)
  const pluCode = toInt(payload.PLU_CODE, 0);
  if (rules.autoPlu && pluCode > 0) {
    const dupPlu = await queryRunner
      .queryOne('SELECT NIVO4_ID, NAZIV_ZA_RAC FROM NIVO4 WHERE PLU_CODE = :plu AND NIVO4_ID <> :id', { plu: pluCode, id: nivo4Id }, { db: 'GASTRO' })
      .catch(() => null);
    if (dupPlu) {
      dbErrors.push(`PLU koda ${pluCode} že obstaja za artikel [${dupPlu.NIVO4_ID}] ${dupPlu.NAZIV_ZA_RAC || ''}.`);
    }
  }

  // 8. Konsignacija — obstoj partnerja v PARTNER
  const pretezniDob = toInt(payload.PRETEZNI_DOBAVITELJ, 0);
  const konsList = parseIntList(rules.nivo2Konsignacija);
  const nivo2Id = toInt(payload.NIVO2_ID, 0);
  if (konsList.length > 0 && konsList.includes(nivo2Id) && pretezniDob > 0) {
    const part = await queryRunner
      .queryOne('SELECT PARTNER_ID FROM PARTNER WHERE PARTNER_ID = :pid', { pid: pretezniDob }, { db: 'GASTRO' })
      .catch(() => ({ PARTNER_ID: pretezniDob }));
    if (!part) dbErrors.push(`Pretežni dobavitelj [${pretezniDob}] ne obstaja v šifrantu PARTNER.`);
  }

  if (dbErrors.length > 0) {
    return { ok: false, errors: dbErrors };
  }

  // Normalizacije pred shranjevanjem (tblNivo4BeforePost)
  const naziv = String(payload.NAZIV || '').trim();
  const nazivZaRac = String(payload.NAZIV_ZA_RAC || '').trim() || naziv;
  const nivo1Id = toInt(payload.NIVO1_ID, 0) || null;
  const nivo3Id = toInt(payload.NIVO3_ID, 0) || null;
  const tarifaId = toInt(payload.TARIFA_ID, 0) || null;
  const nabavnaTarifaId = toInt(payload.NABAVNA_TARIFA_ID, 0) || tarifaId;
  const enotaMereId = toInt(payload.ENOTA_MERE_ID, 1) || 1;
  const polnjenje = toNum(payload.POLNJENJE, 1) || 1;
  const akciza = toInt(payload.AKCIZA, 0);
  const vUporabi = payload.V_UPORABI !== '' && payload.V_UPORABI !== undefined ? toInt(payload.V_UPORABI, 1) : 1;
  const nacinProdaje = toInt(payload.NACIN_PRODAJE, 0);
  const penzionObrok = toInt(payload.PENZION_OBROK, 1);
  const dimTip = penzionObrok === 2 ? String(payload.DIM_TIP || '').trim() : '';
  const epHitreTipke = toNum(payload.EP_HITRETIPKE, 1) || 1;
  const teza = toInt(payload.TEZA, 0);
  const paket = toInt(payload.PAKET, 0);
  const izpisNarocila = toInt(payload.IZPIS_NAROCILA, 0);
  const strmSkupina = String(payload.STRM_SKUPINA || '').trim() || null;
  const zaInventuro = String(payload.ZA_INVENTURO || '').trim() || null;
  const tipAktivnostiId = String(payload.TIP_AKTIVNOSTI_ID || '').trim() || null;
  const sm5 = payload.SM5 !== '' && payload.SM5 !== undefined ? toNum(payload.SM5, 0) : null;
  const strMestoId = toInt(payload.STR_MESTO_ID, 0);
  const cena = payload.CENA !== '' && payload.CENA !== undefined ? toNum(payload.CENA, 0) : null;
  const bazenItem = String(payload.BAZENITEM || '').trim() || null;
  const standard = String(payload.STANDARD || '').trim() || null;
  const izvor = `${user?.osebaId || user?.id || 0},${rules.tekociObrat}`;
  const nowSql = queryRunner.getActiveDialect().isOracle ? 'SYSDATE' : 'GETDATE()';

  const bindParams = {
    nivo4Id,
    naziv,
    nazivZaRac,
    nivo1Id,
    nivo2Id: nivo2Id || null,
    nivo3Id,
    tarifaId,
    nabavnaTarifaId,
    enotaMereId,
    polnjenje,
    sifraRecepture,
    akciza,
    vUporabi,
    nacinProdaje,
    penzionObrok,
    dimTip,
    pluCode,
    epHitreTipke,
    teza,
    paket,
    izpisNarocila,
    kontoId: kontoId || null,
    kontoIdR: kontoIdR || null,
    pretezniDob: pretezniDob || null,
    strmSkupina,
    zaInventuro,
    tipAktivnostiId,
    sm5,
    strMestoId,
    knjigSifra: knjigSifra || null,
    barCode: barCode || null,
    cena,
    bazenItem,
    standard,
    izvor
  };

  if (existing) {
    await queryRunner.execute(
      `UPDATE NIVO4
       SET NAZIV = :naziv,
           NAZIV_ZA_RAC = :nazivZaRac,
           NIVO1_ID = :nivo1Id,
           NIVO2_ID = :nivo2Id,
           NIVO3_ID = :nivo3Id,
           TARIFA_ID = :tarifaId,
           NABAVNA_TARIFA_ID = :nabavnaTarifaId,
           ENOTA_MERE_ID = :enotaMereId,
           POLNJENJE = :polnjenje,
           SIFRA_RECEPTURE = :sifraRecepture,
           AKCIZA = :akciza,
           V_UPORABI = :vUporabi,
           NACIN_PRODAJE = :nacinProdaje,
           PENZION_OBROK = :penzionObrok,
           DIM_TIP = :dimTip,
           PLU_CODE = :pluCode,
           EP_HITRETIPKE = :epHitreTipke,
           TEZA = :teza,
           PAKET = :paket,
           IZPIS_NAROCILA = :izpisNarocila,
           KONTO_ID = :kontoId,
           KONTO_ID_R = :kontoIdR,
           PRETEZNI_DOBAVITELJ = :pretezniDob,
           STRM_SKUPINA = :strmSkupina,
           ZA_INVENTURO = :zaInventuro,
           TIP_AKTIVNOSTI_ID = :tipAktivnostiId,
           SM5 = :sm5,
           STR_MESTO_ID = :strMestoId,
           KNJIG_SIFRA = :knjigSifra,
           BAR_CODE = :barCode,
           CENA = :cena,
           BAZENITEM = :bazenItem,
           STANDARD = :standard,
           IZVOR = :izvor,
           DATUM = ${nowSql}
       WHERE NIVO4_ID = :nivo4Id`,
      bindParams,
      { db: 'GASTRO' }
    );
  } else {
    await queryRunner.execute(
      `INSERT INTO NIVO4 (
         NIVO4_ID, NAZIV, NAZIV_ZA_RAC, NIVO1_ID, NIVO2_ID, NIVO3_ID,
         TARIFA_ID, NABAVNA_TARIFA_ID, ENOTA_MERE_ID, POLNJENJE,
         SIFRA_RECEPTURE, AKCIZA, V_UPORABI, NACIN_PRODAJE, PENZION_OBROK,
         DIM_TIP, PLU_CODE, EP_HITRETIPKE, TEZA, PAKET, IZPIS_NAROCILA,
         KONTO_ID, KONTO_ID_R, PRETEZNI_DOBAVITELJ, STRM_SKUPINA, ZA_INVENTURO,
         TIP_AKTIVNOSTI_ID, SM5, STR_MESTO_ID, KNJIG_SIFRA, BAR_CODE,
         CENA, BAZENITEM, STANDARD, IZVOR, DATUM
       ) VALUES (
         :nivo4Id, :naziv, :nazivZaRac, :nivo1Id, :nivo2Id, :nivo3Id,
         :tarifaId, :nabavnaTarifaId, :enotaMereId, :polnjenje,
         :sifraRecepture, :akciza, :vUporabi, :nacinProdaje, :penzionObrok,
         :dimTip, :pluCode, :epHitreTipke, :teza, :paket, :izpisNarocila,
         :kontoId, :kontoIdR, :pretezniDob, :strmSkupina, :zaInventuro,
         :tipAktivnostiId, :sm5, :strMestoId, :knjigSifra, :barCode,
         :cena, :bazenItem, :standard, :izvor, ${nowSql}
       )`,
      bindParams,
      { db: 'GASTRO' }
    );
  }

  // AfterPost: podroben zapis v KRONOLOGIJA (vsi spremenjeni podatki za NIVO4)
  try {
    const afterNivo4 = {
      NAZIV: bindParams.naziv,
      NAZIV_ZA_RAC: bindParams.nazivZaRac,
      NIVO1_ID: bindParams.nivo1Id,
      NIVO2_ID: bindParams.nivo2Id,
      NIVO3_ID: bindParams.nivo3Id,
      TARIFA_ID: bindParams.tarifaId,
      NABAVNA_TARIFA_ID: bindParams.nabavnaTarifaId,
      ENOTA_MERE_ID: bindParams.enotaMereId,
      POLNJENJE: bindParams.polnjenje,
      SIFRA_RECEPTURE: bindParams.sifraRecepture,
      AKCIZA: bindParams.akciza,
      V_UPORABI: bindParams.vUporabi,
      NACIN_PRODAJE: bindParams.nacinProdaje,
      PENZION_OBROK: bindParams.penzionObrok,
      DIM_TIP: bindParams.dimTip,
      PLU_CODE: bindParams.pluCode,
      EP_HITRETIPKE: bindParams.epHitreTipke,
      TEZA: bindParams.teza,
      PAKET: bindParams.paket,
      IZPIS_NAROCILA: bindParams.izpisNarocila,
      KONTO_ID: bindParams.kontoId,
      KONTO_ID_R: bindParams.kontoIdR,
      PRETEZNI_DOBAVITELJ: bindParams.pretezniDob,
      STRM_SKUPINA: bindParams.strmSkupina,
      ZA_INVENTURO: bindParams.zaInventuro,
      TIP_AKTIVNOSTI_ID: bindParams.tipAktivnostiId,
      SM5: bindParams.sm5,
      STR_MESTO_ID: bindParams.strMestoId,
      KNJIG_SIFRA: bindParams.knjigSifra,
      BAR_CODE: bindParams.barCode,
      CENA: bindParams.cena,
      BAZENITEM: bindParams.bazenItem,
      STANDARD: bindParams.standard,
      IZVOR: bindParams.izvor
    };
    if (existing) {
      await kronologijaService.logDetailedDiff({
        osebaId: user?.osebaId || user?.id || 0,
        prefix: `NIVO4 EDIT ${nivo4Id} (${naziv})`,
        beforeRow: existing,
        afterRow: afterNivo4,
        priorityFields: ['CENA', 'NAZIV', 'NAZIV_ZA_RAC', 'TARIFA_ID', 'V_UPORABI', 'NIVO3_ID', 'ENOTA_MERE_ID', 'KONTO_ID', 'KONTO_ID_R', 'BAR_CODE'],
        force: true
      });
    } else {
      await kronologijaService.logKronologija({
        osebaId: user?.osebaId || user?.id || 0,
        opis: `NIVO4 INSERT ${nivo4Id} (${naziv}, CENA=${bindParams.cena ?? 0}, TARIFA=${bindParams.tarifaId}, NIVO3=${bindParams.nivo3Id}, EM=${bindParams.enotaMereId})`,
        force: true
      });
    }
  } catch (_) {}

  // AfterPost: autonivo5 (13-mestni NIVO4BAR)
  if (rules.autoNivo5) {
    try {
      const paddedBar = String(nivo4Id).padStart(13, '0');
      const exBar = await queryRunner.queryOne(
        'SELECT BAR_CODE FROM NIVO4BAR WHERE NIVO4_ID = :id AND BAR_CODE = :bc',
        { id: nivo4Id, bc: paddedBar },
        { db: 'GASTRO' }
      );
      if (exBar) {
        await queryRunner.execute(
          'UPDATE NIVO4BAR SET NAZIV = :naziv, PLU_CODE = :plu, CENA = :cena WHERE NIVO4_ID = :id AND BAR_CODE = :bc',
          { id: nivo4Id, bc: paddedBar, naziv, plu: pluCode, cena },
          { db: 'GASTRO' }
        );
      } else {
        await queryRunner.execute(
          'INSERT INTO NIVO4BAR (BAR_CODE, NIVO4_ID, NAZIV, PLU_CODE, CENA, PARTNER_ID, ENOTA_MERE_ID, POLNJENJE) VALUES (:bc, :id, :naziv, :plu, :cena, :pid, :em, :pol)',
          { bc: paddedBar, id: nivo4Id, naziv, plu: pluCode, cena, pid: pretezniDob || 0, em: enotaMereId, pol: polnjenje },
          { db: 'GASTRO' }
        );
      }
    } catch (_) {}
  }

  return { ok: true, nivo4Id, mode: existing ? 'update' : 'insert' };
}

module.exports = {
  getNivo4IniRules,
  getNivo4HierarchyLocks,
  vrniProstiNivo4Id,
  dolociNivo4Id,
  hasNivo4Transactions,
  searchF2Lookup,
  searchNivo3,
  resolveNivo3Cascade,
  validateNivo4BusinessRules,
  loadNivo4FormData,
  saveNivo4WithRules
};
