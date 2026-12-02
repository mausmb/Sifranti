'use strict';

const { queryRunner, kronologijaService } = require('@ros/core');

/**
 * Ločena poslovna pravila za kompleksni vnos in urejanje artiklov NIVO4.
 * Namenoma ločeno od standardnega pregleda/izbora NIVO4 (/sifranti/nivo4),
 * da se lahko postopno dodajajo specifične validacije (hierarhija NIVO1..3,
 * DDV/tarife, enote mere, NIVO4A, NIVO4BAR/GTIN, kontrola duplikatov ipd.).
 */
function validateNivo4BusinessRules(payload = {}) {
  const errors = [];
  const nivo4Id = Number(payload.NIVO4_ID || 0);
  const naziv = String(payload.NAZIV || '').trim();
  const tarifaId = Number(payload.TARIFA_ID || 0);
  const emId = Number(payload.ENOTA_MERE_ID || 0);

  if (!Number.isFinite(nivo4Id) || nivo4Id <= 0) {
    errors.push('Šifra artikla (NIVO4_ID) mora biti pozitivno celo število.');
  }
  if (!naziv || naziv.length < 2) {
    errors.push('Naziv artikla (NAZIV) je obvezen (najmanj 2 znaka).');
  }
  if (payload.TARIFA_ID !== undefined && payload.TARIFA_ID !== '' && (!Number.isFinite(tarifaId) || tarifaId < 0)) {
    errors.push('Tarifa (TARIFA_ID) mora biti veljavna številka.');
  }
  if (payload.ENOTA_MERE_ID !== undefined && payload.ENOTA_MERE_ID !== '' && (!Number.isFinite(emId) || emId < 0)) {
    errors.push('Enota mere (ENOTA_MERE_ID) mora biti veljavna številka.');
  }

  return { ok: errors.length === 0, errors };
}

async function loadNivo4FormData(nivo4Id = null) {
  const id = nivo4Id ? Number(nivo4Id) : 0;
  const [article, tarife, enoteMere, nivo3List, barCodes, nivo4aList] = await Promise.all([
    id > 0
      ? queryRunner
          .queryOne(
            `SELECT N4.NIVO4_ID, N4.NAZIV, N4.NIVO3_ID, N4.TARIFA_ID, N4.ENOTA_MERE_ID,
                    N4.PRODAJNA_CENA, N4.V_UPORABI
             FROM NIVO4 N4
             WHERE N4.NIVO4_ID = :id`,
            { id },
            { db: 'GASTRO' }
          )
          .catch(() => null)
      : Promise.resolve(null),
    queryRunner
      .query('SELECT TARIFA_ID, NAZIV, DAVEK_PROC FROM TARIFA ORDER BY TARIFA_ID', {}, { db: 'GASTRO' })
      .catch(() => []),
    queryRunner
      .query('SELECT EMERE_ID, COALESCE(NAZIV, ENOTA_NAZIV) AS NAZIV FROM EMEREDAT ORDER BY EMERE_ID', {}, { db: 'GASTRO' })
      .catch(() => []),
    queryRunner
      .query('SELECT NIVO3_ID, NAZIV FROM NIVO3 ORDER BY NIVO3_ID', {}, { db: 'GASTRO' })
      .catch(() => []),
    id > 0
      ? queryRunner
          .query(
            `SELECT B.BAR_CODE, B.NAZIV, B.PARTNER_ID, B.GTIN, B.CENA, B.V_UPORABI
             FROM NIVO4BAR B
             WHERE B.NIVO4_ID = :id
             ORDER BY B.BAR_CODE`,
            { id },
            { db: 'GASTRO' }
          )
          .catch(() => [])
      : Promise.resolve([]),
    id > 0
      ? queryRunner
          .query(
            `SELECT A.NIVO4A_ID, A.NAZIV, A.ENOTA_MERE_ID, A.V_UPORABI
             FROM NIVO4A A
             WHERE A.NIVO4_ID = :id
             ORDER BY A.NIVO4A_ID`,
            { id },
            { db: 'GASTRO' }
          )
          .catch(() => [])
      : Promise.resolve([])
  ]);

  return {
    isEdit: Boolean(article),
    article: article || {
      NIVO4_ID: id || '',
      NAZIV: '',
      NIVO3_ID: '',
      TARIFA_ID: '',
      ENOTA_MERE_ID: '',
      PRODAJNA_CENA: '',
      V_UPORABI: 1
    },
    tarife,
    enoteMere,
    nivo3List,
    barCodes,
    nivo4aList
  };
}

async function saveNivo4WithRules(payload, user) {
  const check = validateNivo4BusinessRules(payload);
  if (!check.ok) {
    return { ok: false, errors: check.errors };
  }

  const nivo4Id = Number(payload.NIVO4_ID);
  const naziv = String(payload.NAZIV || '').trim();
  const nivo3Id = payload.NIVO3_ID ? Number(payload.NIVO3_ID) : null;
  const tarifaId = payload.TARIFA_ID ? Number(payload.TARIFA_ID) : null;
  const enotaMereId = payload.ENOTA_MERE_ID ? Number(payload.ENOTA_MERE_ID) : null;
  const prodajnaCena = payload.PRODAJNA_CENA !== '' && payload.PRODAJNA_CENA !== undefined ? Number(payload.PRODAJNA_CENA) : null;
  const vUporabi = payload.V_UPORABI !== '' && payload.V_UPORABI !== undefined ? Number(payload.V_UPORABI) : 1;

  const existing = await queryRunner.queryOne(
    'SELECT NIVO4_ID FROM NIVO4 WHERE NIVO4_ID = :id',
    { id: nivo4Id },
    { db: 'GASTRO' }
  );

  if (existing) {
    await queryRunner.execute(
      `UPDATE NIVO4
       SET NAZIV = :naziv,
           NIVO3_ID = :nivo3Id,
           TARIFA_ID = :tarifaId,
           ENOTA_MERE_ID = :enotaMereId,
           PRODAJNA_CENA = :prodajnaCena,
           V_UPORABI = :vUporabi
       WHERE NIVO4_ID = :nivo4Id`,
      { nivo4Id, naziv, nivo3Id, tarifaId, enotaMereId, prodajnaCena, vUporabi },
      { db: 'GASTRO' }
    );
  } else {
    await queryRunner.execute(
      `INSERT INTO NIVO4 (NIVO4_ID, NAZIV, NIVO3_ID, TARIFA_ID, ENOTA_MERE_ID, PRODAJNA_CENA, V_UPORABI)
       VALUES (:nivo4Id, :naziv, :nivo3Id, :tarifaId, :enotaMereId, :prodajnaCena, :vUporabi)`,
      { nivo4Id, naziv, nivo3Id, tarifaId, enotaMereId, prodajnaCena, vUporabi },
      { db: 'GASTRO' }
    );
  }

  try {
    await kronologijaService.logKronologija({
      osebaId: user?.osebaId || user?.id || 0,
      opis: `NIVO4 modul (${existing ? 'UPDATE' : 'INSERT'}): [${nivo4Id}] ${naziv}`.slice(0, 240)
    });
  } catch (_) {}

  return { ok: true, nivo4Id, mode: existing ? 'update' : 'insert' };
}

module.exports = {
  validateNivo4BusinessRules,
  loadNivo4FormData,
  saveNivo4WithRules
};
