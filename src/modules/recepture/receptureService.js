'use strict';

const { queryRunner, iniService, kronologijaService } = require('@ros/core');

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

function toDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  const s = String(val).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const slo = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (slo) return new Date(Number(slo[3]), Number(slo[2]) - 1, Number(slo[1]));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatIsoDate(d) {
  if (!d) return '';
  const dt = toDateOnly(d);
  if (!dt) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d, days) {
  const dt = toDateOnly(d);
  if (!dt) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + days);
}

/**
 * Prebere aktivne parametre za Recepture iz SIFRANTIINI (Globals.pas ekvivalent).
 */
function getReceptureIniRules() {
  const g = (sec, key, def) => iniService.getIni(sec, key, def);
  return {
    recepturePoCasu: Boolean(g('PARAMETRI', 'Obdelujem recepture po FIRMAH in DATUMU', false)),
    projektIdMaterialno: toInt(g('PARAMETRI', 'ProjektIdMaterialno', 11), 11),
    firma: String(g('PARAMETRI', 'firma', '') || '').trim(),
    skladStrm: toInt(g('PARAMETRI', 'SKLADSTRM', 0), 0),
    tekociObrat: toInt(g('PARAMETRI', 'TEKOCIOBRAT', 1), 1),
    kalkulacijaCene: Boolean(g('PARAMETRI', 'KALKULACIJACENE', true)),
    nivo4Receptura: Boolean(g('PARAMETRI', 'Nivo4Receptura', true)),
    nivo1234ReadOnly: Boolean(g('PARAMETRI', 'Nivo1234ReadOnly', false)),
    iskanjeSteviloZnakov: toInt(g('PARAMETRI', 'IskanjeSteviloZnakov', 0), 0)
  };
}

/**
 * Ekvivalent TdmRecepture.PreveriZaklepanje / sqlZaklepanje:
 * vrne MAX(ZAKLENJENO_DO_DNE) iz ZAKLEPANJE za PROJEKT_ID = ProjektIdMaterialno.
 */
async function getZaklenjenoDoDne(projektIdMaterialno = null) {
  const projId = projektIdMaterialno || getReceptureIniRules().projektIdMaterialno || 11;
  try {
    const row = await queryRunner.queryOne(
      'SELECT MAX(ZAKLENJENO_DO_DNE) AS ZAKLENJENO FROM ZAKLEPANJE WHERE PROJEKT_ID = :projId',
      { projId },
      { db: 'GASTRO' }
    );
    return toDateOnly(row?.ZAKLENJENO || null);
  } catch (_) {
    return null;
  }
}

/**
 * Čista odločitvena logika za časovno verziranje pri RecepturePoCasu = True.
 * Uporablja se pri INSERT, UPDATE in DELETE (enotsko testirljiva brez baze).
 */
function decideTemporalAction({
  operation, // 'insert' | 'update' | 'delete'
  recepturePoCasu,
  veljaOd = null,
  veljaDo = null,
  maxPrevVeljaDo = null,
  zaklenjenoDo = null,
  changedCore = true, // ali sta se spremenila NIVO4_ID ali KOLICINA
  today = new Date()
}) {
  if (!recepturePoCasu) {
    return { mode: 'classic', action: operation };
  }

  const dtOd = toDateOnly(veljaOd);
  const dtDo = toDateOnly(veljaDo);
  const dtMaxPrev = toDateOnly(maxPrevVeljaDo);
  const dtZak = toDateOnly(zaklenjenoDo);
  const dtToday = toDateOnly(today) || new Date();

  if (operation === 'insert') {
    // Port TdmRecepture.KontrolaNivo4Vr + PostaviVeljaOd:
    // 1. če obstaja prejšnji MAX(VELJA_DO), vzemi MAX(VELJA_DO) + 1
    // 2. sicer če obstaja ZAKLENJENO, vzemi ZAKLENJENO + 1 (ali 1950-01-01 če ni zaklenjeno)
    let newVeljaOd;
    if (dtMaxPrev) {
      newVeljaOd = addDays(dtMaxPrev, 1);
    } else if (dtZak) {
      newVeljaOd = addDays(dtZak, 1);
    } else {
      newVeljaOd = addDays(dtToday, -365);
    }
    return { mode: 'temporal', action: 'insert', newVeljaOd };
  }

  if (operation === 'update') {
    if (dtDo) {
      return {
        mode: 'temporal',
        action: 'reject',
        error: 'Editiranje ni dovoljeno — zapisu je potekel čas veljavnosti (VELJA_DO je nastavljen).'
      };
    }
    const isLocked = Boolean(dtZak && dtOd && dtZak.getTime() >= dtOd.getTime());
    if (isLocked && changedCore) {
      // SCD Type 2: arhiviraj staro verzijo z VELJA_DO = ZAKLENJENO, novi nastavi VELJA_OD = ZAKLENJENO + 1
      return {
        mode: 'temporal',
        action: 'version_split',
        archiveVeljaDo: dtZak,
        newVeljaOd: addDays(dtZak, 1)
      };
    }
    return { mode: 'temporal', action: 'update_in_place' };
  }

  if (operation === 'delete') {
    if (dtDo) {
      return {
        mode: 'temporal',
        action: 'reject',
        error: 'Brisanje zgodovinskega zapisa (VELJA_DO je nastavljen) ni dovoljeno.'
      };
    }
    const isLocked = Boolean(dtZak && dtOd && dtZak.getTime() >= dtOd.getTime());
    if (isLocked) {
      return {
        mode: 'temporal',
        action: 'soft_close',
        closeVeljaDo: dtZak
      };
    }
    return { mode: 'temporal', action: 'hard_delete' };
  }

  return { mode: 'classic', action: operation };
}

/**
 * Čista validacija vrstice recepture (rekurzija, količina, NIVO4_ID).
 */
function validateRecepturaVrstica({ recepturaId, nivo4Id, kolicina }) {
  const errors = [];
  const recId = toInt(recepturaId, 0);
  const n4Id = toInt(nivo4Id, 0);
  const kol = toNum(kolicina, 0);

  if (recId <= 0) errors.push('Manjka šifra recepture (RECEPTURA_ID).');
  if (n4Id <= 0) errors.push('Izberite sestavino (NIVO4_ID).');
  if (recId > 0 && n4Id === recId) errors.push('Napaka — Rekurzija! Artikel ne more biti sestavina samega sebe.');
  if (!Number.isFinite(kol) || kol === 0) errors.push('Količina mora biti različna od 0.');

  return { ok: errors.length === 0, errors };
}

/**
 * Seznam glav receptur (GRECEPT + NIVO4 + NIVO1..3).
 */
async function listRecepture({ q = '', limit = 250 } = {}) {
  const rules = getReceptureIniRules();
  const needle = String(q || '').trim().toUpperCase();
  const params = {};
  let where = '1=1';
  if (needle) {
    const dialect = queryRunner.getActiveDialect();
    where = `(UPPER(G.NAZIV) LIKE :q OR UPPER(COALESCE(G.OPOMBA,'')) LIKE :q OR ${dialect.castVarchar('G.RECEPTURA_ID', 30)} LIKE :q)`;
    params.q = `%${needle}%`;
  }

  const dialect = queryRunner.getActiveDialect();
  const baseSql = `
    SELECT G.RECEPTURA_ID, G.NAZIV, G.OPOMBA, G.DATUM, G.V_UPORABI,
           N4.NIVO1_ID, N1.NAZIV AS NNIVO1,
           N4.NIVO2_ID, N2.NAZIV AS NNIVO2,
           N4.NIVO3_ID, N3.NAZIV AS NNIVO3
    FROM GRECEPT G
    LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = G.RECEPTURA_ID
    LEFT JOIN NIVO1 N1 ON N1.NIVO1_ID = N4.NIVO1_ID
    LEFT JOIN NIVO2 N2 ON N2.NIVO2_ID = N4.NIVO2_ID
    LEFT JOIN NIVO3 N3 ON N3.NIVO3_ID = N4.NIVO3_ID
    WHERE ${where}
    ORDER BY G.RECEPTURA_ID ASC
  `;
  const sql = dialect.limitRows ? dialect.limitRows(baseSql, limit) : baseSql;
  const rows = await queryRunner.query(sql, params, { db: 'GASTRO' }).catch(() => []);

  let firmaNaziv = '';
  if (rules.firma) {
    const fRow = await queryRunner
      .queryOne('SELECT NAZIV FROM STR_MESTO WHERE STR_MESTO_ID = :id', { id: toInt(rules.firma, 0) }, { db: 'GASTRO' })
      .catch(() => null);
    firmaNaziv = fRow?.NAZIV || '';
  }

  return { rows, rules, firmaNaziv };
}

/**
 * Naloži glavo recepture (GRECEPT) in njene vrstice (ARECEPT) po vzoru FormReceptureNovo.
 */
async function loadRecepturaDetail(recepturaId, { showHistory = false, strmZaCene = 0, vrSearch = '' } = {}) {
  const id = toInt(recepturaId, 0);
  const rules = getReceptureIniRules();
  const strm = toInt(strmZaCene, 0) || rules.skladStrm || 0;

  const [glava, zaklenjenoDo, strmList, firmaRow] = await Promise.all([
    queryRunner
      .queryOne(
        `SELECT G.RECEPTURA_ID, G.NAZIV, G.OPOMBA, G.DATUM, G.V_UPORABI,
                N4.NIVO1_ID, N1.NAZIV AS NNIVO1,
                N4.NIVO2_ID, N2.NAZIV AS NNIVO2,
                N4.NIVO3_ID, N3.NAZIV AS NNIVO3
         FROM GRECEPT G
         LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = G.RECEPTURA_ID
         LEFT JOIN NIVO1 N1 ON N1.NIVO1_ID = N4.NIVO1_ID
         LEFT JOIN NIVO2 N2 ON N2.NIVO2_ID = N4.NIVO2_ID
         LEFT JOIN NIVO3 N3 ON N3.NIVO3_ID = N4.NIVO3_ID
         WHERE G.RECEPTURA_ID = :id`,
        { id },
        { db: 'GASTRO' }
      )
      .catch(() => null),
    rules.recepturePoCasu ? getZaklenjenoDoDne(rules.projektIdMaterialno) : Promise.resolve(null),
    queryRunner
      .query('SELECT STR_MESTO_ID, NAZIV FROM STR_MESTO WHERE COALESCE(V_UPORABI,1) = 1 ORDER BY STR_MESTO_ID', {}, { db: 'GASTRO' })
      .catch(() => []),
    rules.firma
      ? queryRunner
          .queryOne('SELECT NAZIV FROM STR_MESTO WHERE STR_MESTO_ID = :fid', { fid: toInt(rules.firma, 0) }, { db: 'GASTRO' })
          .catch(() => null)
      : Promise.resolve(null)
  ]);

  if (!glava) return null;

  const params = { id, strm };
  const filters = ['A.RECEPTURA_ID = :id'];
  if (rules.recepturePoCasu) {
    if (rules.firma) {
      filters.push('A.FIRMA = :firma');
      params.firma = rules.firma;
    }
    if (!showHistory) {
      filters.push('A.VELJA_DO IS NULL');
    }
  }
  const vrNeedle = String(vrSearch || '').trim().toUpperCase();
  if (vrNeedle) {
    const dialect = queryRunner.getActiveDialect();
    filters.push(`(UPPER(COALESCE(N4.NAZIV,'')) LIKE :vrq OR ${dialect.castVarchar('A.NIVO4_ID', 30)} LIKE :vrq)`);
    params.vrq = `%${vrNeedle}%`;
  }

  const vrstice = await queryRunner
    .query(
      `SELECT A.RECEPTURA_ID, A.NIVO4_ID, N4.NAZIV AS NAZIVNIVO4, A.KOLICINA,
              COALESCE(EM.ENOTA_NAZIV, EM.NAZIV) AS ENOTA_NAZIV,
              A.OPOMBA, A.FIRMA, A.VELJA_OD, A.VELJA_DO,
              COALESCE(C.NABAVNA_CENA, A.CENA, 0) AS CENA,
              COALESCE(C.NABAVNA_CENA, A.CENA, 0) * ABS(COALESCE(A.KOLICINA, 0)) AS ZNESEK,
              N4.SIFRA_RECEPTURE AS RECEPTURA,
              N1.NAZIV AS NNIVO1, N2.NAZIV AS NNIVO2, N3.NAZIV AS NNIVO3
       FROM ARECEPT A
       LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN NIVO1 N1 ON N1.NIVO1_ID = N4.NIVO1_ID
       LEFT JOIN NIVO2 N2 ON N2.NIVO2_ID = N4.NIVO2_ID
       LEFT JOIN NIVO3 N3 ON N3.NIVO3_ID = N4.NIVO3_ID
       LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = N4.ENOTA_MERE_ID
       LEFT JOIN MATE_NCENE_GL C ON C.NIVO4_ID = A.NIVO4_ID AND C.STR_MESTO_ID = :strm
       WHERE ${filters.join(' AND ')}
       ORDER BY CASE WHEN A.VELJA_DO IS NULL THEN 0 ELSE 1 END, A.NIVO4_ID ASC, A.VELJA_OD DESC`,
      params,
      { db: 'GASTRO' }
    )
    .catch(() => []);

  const skupajZnesek = vrstice.reduce((acc, r) => acc + (r.VELJA_DO ? 0 : toNum(r.ZNESEK, 0)), 0);

  return {
    glava,
    vrstice,
    skupajZnesek,
    rules,
    firmaNaziv: firmaRow?.NAZIV || '',
    zaklenjenoDo,
    strmZaCene: strm,
    strmList,
    showHistory: Boolean(showHistory),
    vrSearch
  };
}

/**
 * Posodobi glavo recepture (GRECEPT: NAZIV, OPOMBA).
 */
async function saveRecepturaGlava(recepturaId, payload, user) {
  const id = toInt(recepturaId, 0);
  const naziv = String(payload.NAZIV || '').trim();
  const opomba = String(payload.OPOMBA || '').trim();
  if (id <= 0 || !naziv) {
    return { ok: false, error: 'Šifra in naziv recepture sta obvezna.' };
  }
  await queryRunner.execute(
    'UPDATE GRECEPT SET NAZIV = :naziv, OPOMBA = :opomba WHERE RECEPTURA_ID = :id',
    { id, naziv, opomba },
    { db: 'GASTRO' }
  );
  try {
    await kronologijaService.logKronologija({
      osebaId: user?.osebaId || user?.id || 0,
      opis: `UPDATE GRECEPT ${id} - ${naziv}`.slice(0, 240)
    });
  } catch (_) {}
  return { ok: true };
}

/**
 * Shrani (INSERT ali UPDATE) vrstico recepture v ARECEPT z upoštevanjem RecepturePoCasu + ZAKLEPANJE.
 */
async function saveRecepturaVrstica(recepturaId, payload, user) {
  const id = toInt(recepturaId, 0);
  const rules = getReceptureIniRules();
  const isEdit = payload._isEdit === '1' || payload._isEdit === 'true';
  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const origNivo4Id = toInt(payload._origNivo4Id, nivo4Id);
  const origVeljaOd = payload._origVeljaOd || null;
  const kolicina = toNum(payload.KOLICINA, 0);
  const cena = toNum(payload.CENA, 0);
  const znesek = cena * Math.abs(kolicina);
  const opomba = String(payload.OPOMBA || '').trim();
  const firma = rules.recepturePoCasu ? (String(payload.FIRMA || rules.firma || '').trim()) : '';

  const check = validateRecepturaVrstica({ recepturaId: id, nivo4Id, kolicina });
  if (!check.ok) return { ok: false, error: check.errors.join(' ') };

  // Preveri obstoj NIVO4 in križno rekurzijo (Krizanje)
  const n4 = await queryRunner
    .queryOne('SELECT NIVO4_ID, NAZIV, SIFRA_RECEPTURE FROM NIVO4 WHERE NIVO4_ID = :n4Id', { n4Id: nivo4Id }, { db: 'GASTRO' })
    .catch(() => null);
  if (!n4) return { ok: false, error: `Artikel NIVO4 [${nivo4Id}] ne obstaja.` };
  if (toInt(n4.SIFRA_RECEPTURE, 0) > 0) {
    const cross = await queryRunner
      .queryOne(
        'SELECT COUNT(NIVO4_ID) AS ST FROM ARECEPT WHERE RECEPTURA_ID = :subRec AND NIVO4_ID = :id',
        { subRec: toInt(n4.SIFRA_RECEPTURE, 0), id },
        { db: 'GASTRO' }
      )
      .catch(() => null);
    if (toInt(cross?.ST, 0) > 0) {
      return { ok: false, error: `Križna rekurzija! Receptura [${n4.SIFRA_RECEPTURE}] že vsebuje artikel [${id}].` };
    }
  }

  // Preveri duplikat (ob INSERT ali spremembi NIVO4_ID)
  if (!isEdit || origNivo4Id !== nivo4Id) {
    const dupSql = rules.recepturePoCasu
      ? 'SELECT COUNT(NIVO4_ID) AS ST FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id AND FIRMA = :firma AND VELJA_DO IS NULL'
      : 'SELECT COUNT(NIVO4_ID) AS ST FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id';
    const dupParams = rules.recepturePoCasu ? { id, n4Id: nivo4Id, firma } : { id, n4Id: nivo4Id };
    const dup = await queryRunner.queryOne(dupSql, dupParams, { db: 'GASTRO' }).catch(() => null);
    if (toInt(dup?.ST, 0) > 0) {
      return { ok: false, error: `Sestavina NIVO4 [${nivo4Id}] že obstaja v tej recepturi.` };
    }
  }

  const zaklenjenoDo = rules.recepturePoCasu ? await getZaklenjenoDoDne(rules.projektIdMaterialno) : null;

  if (!isEdit) {
    let maxPrevVeljaDo = null;
    if (rules.recepturePoCasu) {
      const prevRow = await queryRunner
        .queryOne(
          'SELECT MAX(VELJA_DO) AS VELJA_DO FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id AND FIRMA = :firma',
          { id, n4Id: nivo4Id, firma },
          { db: 'GASTRO' }
        )
        .catch(() => null);
      maxPrevVeljaDo = prevRow?.VELJA_DO || null;
    }
    const dec = decideTemporalAction({
      operation: 'insert',
      recepturePoCasu: rules.recepturePoCasu,
      maxPrevVeljaDo,
      zaklenjenoDo
    });

    if (dec.mode === 'temporal') {
      await queryRunner.execute(
        `INSERT INTO ARECEPT (RECEPTURA_ID, NIVO4_ID, KOLICINA, CENA, ZNESEK, OPOMBA, FIRMA, VELJA_OD, VELJA_DO)
         VALUES (:id, :n4Id, :kol, :cena, :znesek, :opomba, :firma, :veljaOd, NULL)`,
        { id, n4Id: nivo4Id, kol: kolicina, cena, znesek, opomba, firma, veljaOd: dec.newVeljaOd },
        { db: 'GASTRO' }
      );
    } else {
      await queryRunner.execute(
        `INSERT INTO ARECEPT (RECEPTURA_ID, NIVO4_ID, KOLICINA, CENA, ZNESEK, OPOMBA)
         VALUES (:id, :n4Id, :kol, :cena, :znesek, :opomba)`,
        { id, n4Id: nivo4Id, kol: kolicina, cena, znesek, opomba },
        { db: 'GASTRO' }
      );
    }
  } else {
    // Naloži obstoječo vrstico za primerjavo
    const origRow = rules.recepturePoCasu
      ? await queryRunner.queryOne(
          'SELECT NIVO4_ID, KOLICINA, VELJA_OD, VELJA_DO, FIRMA FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :origN4 AND FIRMA = :firma AND VELJA_DO IS NULL',
          { id, origN4: origNivo4Id, firma },
          { db: 'GASTRO' }
        )
      : await queryRunner.queryOne(
          'SELECT NIVO4_ID, KOLICINA FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :origN4',
          { id, origN4: origNivo4Id },
          { db: 'GASTRO' }
        );
    if (!origRow) return { ok: false, error: 'Vrstica recepture ni bila najdena (morda je že zaprta).' };

    const changedCore = origNivo4Id !== nivo4Id || toNum(origRow.KOLICINA, 0) !== kolicina;
    const dec = decideTemporalAction({
      operation: 'update',
      recepturePoCasu: rules.recepturePoCasu,
      veljaOd: origRow.VELJA_OD || origVeljaOd,
      veljaDo: origRow.VELJA_DO || null,
      zaklenjenoDo,
      changedCore
    });
    if (dec.action === 'reject') return { ok: false, error: dec.error };

    if (dec.action === 'version_split') {
      // 1. Vstavi zgodovinsko kopijo starega zapisa z VELJA_DO = ZAKLENJENO
      await queryRunner.execute(
        `INSERT INTO ARECEPT (RECEPTURA_ID, NIVO4_ID, KOLICINA, NACIN_PRODAJE, STATUS, ZAP_MESTO, FIRMA, VELJA_OD, VELJA_DO)
         SELECT RECEPTURA_ID, NIVO4_ID, KOLICINA, NACIN_PRODAJE, STATUS, ZAP_MESTO, FIRMA, VELJA_OD, :archiveVeljaDo
         FROM ARECEPT
         WHERE RECEPTURA_ID = :id AND NIVO4_ID = :origN4 AND FIRMA = :firma AND VELJA_DO IS NULL`,
        { id, origN4: origNivo4Id, firma, archiveVeljaDo: dec.archiveVeljaDo },
        { db: 'GASTRO' }
      );
      // 2. Posodobi aktivni zapis z novimi vrednostmi in VELJA_OD = ZAKLENJENO + 1
      await queryRunner.execute(
        `UPDATE ARECEPT
         SET NIVO4_ID = :n4Id, KOLICINA = :kol, CENA = :cena, ZNESEK = :znesek, OPOMBA = :opomba, VELJA_OD = :newVeljaOd
         WHERE RECEPTURA_ID = :id AND NIVO4_ID = :origN4 AND FIRMA = :firma AND VELJA_DO IS NULL`,
        { id, origN4: origNivo4Id, n4Id: nivo4Id, kol: kolicina, cena, znesek, opomba, firma, newVeljaOd: dec.newVeljaOd },
        { db: 'GASTRO' }
      );
    } else if (rules.recepturePoCasu) {
      await queryRunner.execute(
        `UPDATE ARECEPT
         SET NIVO4_ID = :n4Id, KOLICINA = :kol, CENA = :cena, ZNESEK = :znesek, OPOMBA = :opomba
         WHERE RECEPTURA_ID = :id AND NIVO4_ID = :origN4 AND FIRMA = :firma AND VELJA_DO IS NULL`,
        { id, origN4: origNivo4Id, n4Id: nivo4Id, kol: kolicina, cena, znesek, opomba, firma },
        { db: 'GASTRO' }
      );
    } else {
      await queryRunner.execute(
        `UPDATE ARECEPT
         SET NIVO4_ID = :n4Id, KOLICINA = :kol, CENA = :cena, ZNESEK = :znesek, OPOMBA = :opomba
         WHERE RECEPTURA_ID = :id AND NIVO4_ID = :origN4`,
        { id, origN4: origNivo4Id, n4Id: nivo4Id, kol: kolicina, cena, znesek, opomba },
        { db: 'GASTRO' }
      );
    }
  }

  try {
    await kronologijaService.logKronologija({
      osebaId: user?.osebaId || user?.id || 0,
      opis: `POST VRSTICE RECEPTURE ${id} NIVO4 ${nivo4Id} (${n4.NAZIV || ''}) KOL:${kolicina} FIRMA:${firma}`.slice(0, 240)
    });
  } catch (_) {}

  return { ok: true };
}

/**
 * Briše ali zapre (VELJA_DO = ZAKLENJENO) vrstico recepture (port tblReceptVrBeforeDelete).
 */
async function deleteRecepturaVrstica(recepturaId, { nivo4Id, firma: rowFirma } = {}, user) {
  const id = toInt(recepturaId, 0);
  const n4Id = toInt(nivo4Id, 0);
  const rules = getReceptureIniRules();
  const effFirma = String(rowFirma !== undefined && rowFirma !== null ? rowFirma : (rules.recepturePoCasu ? rules.firma : '') || '').trim();

  if (rules.recepturePoCasu) {
    const firmaClause = effFirma ? 'AND FIRMA = :firma' : "AND (FIRMA IS NULL OR TRIM(FIRMA) = '')";
    const baseParams = effFirma ? { id, n4Id, firma: effFirma } : { id, n4Id };

    const row = await queryRunner.queryOne(
      `SELECT VELJA_OD, VELJA_DO FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id ${firmaClause} AND VELJA_DO IS NULL`,
      baseParams,
      { db: 'GASTRO' }
    );
    if (!row) return { ok: false, error: 'Aktivna vrstica ni bila najdena.' };
    const zaklenjenoDo = await getZaklenjenoDoDne(rules.projektIdMaterialno);
    const dec = decideTemporalAction({
      operation: 'delete',
      recepturePoCasu: true,
      veljaOd: row.VELJA_OD,
      veljaDo: row.VELJA_DO,
      zaklenjenoDo
    });
    if (dec.action === 'reject') return { ok: false, error: dec.error };

    if (dec.action === 'soft_close') {
      await queryRunner.execute(
        `UPDATE ARECEPT SET VELJA_DO = :closeDo WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id ${firmaClause} AND VELJA_DO IS NULL`,
        { ...baseParams, closeDo: dec.closeVeljaDo },
        { db: 'GASTRO' }
      );
      try {
        await kronologijaService.logKronologija({
          osebaId: user?.osebaId || user?.id || 0,
          opis: `ZAPRTJE VRSTICE RECEPTURE ${id} NIVO4-${n4Id} FIRMA:${effFirma} VELJA_DO:${formatIsoDate(dec.closeVeljaDo)}`.slice(0, 240)
        });
      } catch (_) {}
      return { ok: true, mode: 'soft_close', closeVeljaDo: formatIsoDate(dec.closeVeljaDo) };
    }

    await queryRunner.execute(
      `DELETE FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id ${firmaClause} AND VELJA_DO IS NULL`,
      baseParams,
      { db: 'GASTRO' }
    );
  } else {
    await queryRunner.execute(
      'DELETE FROM ARECEPT WHERE RECEPTURA_ID = :id AND NIVO4_ID = :n4Id',
      { id, n4Id },
      { db: 'GASTRO' }
    );
  }

  try {
    await kronologijaService.logKronologija({
      osebaId: user?.osebaId || user?.id || 0,
      opis: `BRISANJE VRSTICE RECEPTURE ${id} NIVO4-${n4Id}`.slice(0, 240)
    });
  } catch (_) {}

  return { ok: true, mode: 'hard_delete' };
}

/**
 * Port TfrmReceptureNovo.btnKopiVrClick ("Po firmah"):
 * Kopira vrstice recepture iz tekoče firme v vse destinacije iz tabele DESTINACIJE,
 * kjer za to recepturo in firmo še ni nobenega zapisa (COUNT = 0).
 */
async function copyRecepturaPoFirmah(recepturaId, user) {
  const id = toInt(recepturaId, 0);
  const rules = getReceptureIniRules();
  if (!rules.recepturePoCasu) {
    return { ok: false, error: 'Funkcija "Po firmah" je na voljo samo pri vklopljenem RecepturePoCasu.' };
  }
  if (!rules.firma) {
    return { ok: false, error: 'Parameter FIRMA v SIFRANTIINI ni nastavljen.' };
  }

  const destinacije = await queryRunner.query('SELECT FIRMA FROM DESTINACIJE ORDER BY FIRMA', {}, { db: 'GASTRO' });
  let copiedFirms = 0;
  let skippedFirms = 0;

  for (const dest of destinacije) {
    const targetFirma = String(dest.FIRMA || '').trim();
    if (!targetFirma) continue;
    const check = await queryRunner.queryOne(
      'SELECT COUNT(NIVO4_ID) AS ST FROM ARECEPT WHERE RECEPTURA_ID = :id AND FIRMA = :targetFirma',
      { id, targetFirma },
      { db: 'GASTRO' }
    );
    if (toInt(check?.ST, 0) === 0) {
      await queryRunner.execute(
        `INSERT INTO ARECEPT (
           RECEPTURA_ID, NIVO4_ID, KOLICINA, STATUS, NIVO2_ID, ZAP_MESTO, NACIN_PRODAJE,
           KALORIJE, HOLESTEROL, BELJAKOVINE, OGLJIK_HIDRATI, MASCOBE, VLAKNINE,
           CENA, ZNESEK, OPOMBA, VELJA_OD, VELJA_DO, FIRMA
         )
         SELECT
           A.RECEPTURA_ID, A.NIVO4_ID, A.KOLICINA, A.STATUS, A.NIVO2_ID, A.ZAP_MESTO, A.NACIN_PRODAJE,
           A.KALORIJE, A.HOLESTEROL, A.BELJAKOVINE, A.OGLJIK_HIDRATI, A.MASCOBE, A.VLAKNINE,
           A.CENA, A.ZNESEK, A.OPOMBA, A.VELJA_OD, A.VELJA_DO, :targetFirma
         FROM ARECEPT A
         WHERE A.RECEPTURA_ID = :id AND A.FIRMA = :sourceFirma`,
        { id, sourceFirma: rules.firma, targetFirma },
        { db: 'GASTRO' }
      );
      copiedFirms++;
      try {
        await kronologijaService.logKronologija({
          osebaId: user?.osebaId || user?.id || 0,
          opis: `INSERT RECEPTURE ZA FIRMO ${id} FIRMA ${targetFirma}`.slice(0, 240)
        });
      } catch (_) {}
    } else {
      skippedFirms++;
    }
  }

  return { ok: true, copiedFirms, skippedFirms, totalDestinations: destinacije.length };
}

/**
 * Port TfrmReceptureNovo.btnRekalkClick (sqlNcena2021):
 * Preračuna CENA in ZNESEK v ARECEPT iz MATE_NCENE_GL za izbrani STRM.
 */
async function recalculateRecepturaPrices(recepturaId, strmId, user) {
  const id = toInt(recepturaId, 0);
  const strm = toInt(strmId, 0);
  if (strm <= 0) return { ok: false, error: 'Izberite STRM za cene!' };

  const rules = getReceptureIniRules();
  const firmaClause = rules.recepturePoCasu && rules.firma ? ' AND ARECEPT.FIRMA = :firma AND ARECEPT.VELJA_DO IS NULL' : '';
  const params = rules.recepturePoCasu && rules.firma ? { id, strm, firma: rules.firma } : { id, strm };

  const res = await queryRunner.execute(
    `UPDATE ARECEPT
     SET CENA = (
           SELECT M.NABAVNA_CENA FROM MATE_NCENE_GL M
           WHERE M.NIVO4_ID = ARECEPT.NIVO4_ID AND COALESCE(M.NABAVNA_CENA, 0) <> 0 AND M.STR_MESTO_ID = :strm
         ),
         ZNESEK = ABS(ARECEPT.KOLICINA) * (
           SELECT M.NABAVNA_CENA FROM MATE_NCENE_GL M
           WHERE M.NIVO4_ID = ARECEPT.NIVO4_ID AND COALESCE(M.NABAVNA_CENA, 0) <> 0 AND M.STR_MESTO_ID = :strm
         )
     WHERE ARECEPT.RECEPTURA_ID = :id${firmaClause}
       AND EXISTS (
         SELECT 1 FROM MATE_NCENE_GL M
         WHERE M.NIVO4_ID = ARECEPT.NIVO4_ID AND COALESCE(M.NABAVNA_CENA, 0) <> 0 AND M.STR_MESTO_ID = :strm
       )`,
    params,
    { db: 'GASTRO' }
  );

  try {
    await kronologijaService.logKronologija({
      osebaId: user?.osebaId || user?.id || 0,
      opis: `REKALKULACIJA CEN RECEPTURE ${id} STRM=${strm}`.slice(0, 240)
    });
  } catch (_) {}

  return { ok: true, rowsAffected: res?.rowsAffected ?? 0 };
}

/**
 * Brisanje celotne recepture (ARECEPT + GRECEPT) s kontrolo pravic in beleženjem v KRONOLOGIJA.
 */
async function deleteReceptura(recepturaId, user) {
  const id = toInt(recepturaId, 0);
  if (id <= 0) return { ok: false, error: 'Neveljavna šifra recepture.' };

  const rules = getReceptureIniRules();
  const isAdmin = Boolean(user?.isAdmin || user?.isXXL);
  if (rules.nivo1234ReadOnly && !isAdmin) {
    return { ok: false, error: 'Brisanje receptur ni dovoljeno (Nivo1234ReadOnly = 1).' };
  }

  const glava = await queryRunner
    .queryOne('SELECT RECEPTURA_ID, NAZIV FROM GRECEPT WHERE RECEPTURA_ID = :id', { id }, { db: 'GASTRO' })
    .catch(() => null);
  if (!glava) return { ok: false, error: `Receptura [${id}] ne obstaja.` };

  await queryRunner.execute('DELETE FROM ARECEPT WHERE RECEPTURA_ID = :id', { id }, { db: 'GASTRO' });
  await queryRunner.execute('DELETE FROM GRECEPT WHERE RECEPTURA_ID = :id', { id }, { db: 'GASTRO' });

  try {
    await kronologijaService.logKronologija({
      osebaId: user?.osebaId || user?.id || 0,
      opis: `RECEPTURA DELETE ${id} (${glava.NAZIV || ''})`.slice(0, 240),
      force: true
    });
  } catch (_) {}

  return { ok: true, recepturaId: id };
}

module.exports = {
  getReceptureIniRules,
  getZaklenjenoDoDne,
  decideTemporalAction,
  validateRecepturaVrstica,
  listRecepture,
  loadRecepturaDetail,
  saveRecepturaGlava,
  saveRecepturaVrstica,
  deleteRecepturaVrstica,
  deleteReceptura,
  copyRecepturaPoFirmah,
  recalculateRecepturaPrices,
  formatIsoDate
};
