'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const bazenService = require('./bazenService');

function sendCp1250Csv(res, { filename, headers, rows }) {
  if (rosSkupni.exportService && typeof rosSkupni.exportService.sendCsv === 'function') {
    return rosSkupni.exportService.sendCsv(res, { filename, columns: headers, rows });
  }
  const arrayRows = rows.map((r) => headers.map((h) => r[h] ?? ''));
  if (rosSkupni.exportService && typeof rosSkupni.exportService.buildCsvWin1250Buffer === 'function') {
    const buf = rosSkupni.exportService.buildCsvWin1250Buffer({ headers, rows: arrayRows, separator: ';' });
    res.setHeader('Content-Type', 'text/csv; charset=windows-1250');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buf);
  }
  const iconv = require('iconv-lite');
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csvText = [headers.join(';'), ...arrayRows.map((arr) => arr.map(esc).join(';'))].join('\r\n');
  const buf = iconv.encode(csvText, 'win1250');
  res.setHeader('Content-Type', 'text/csv; charset=windows-1250');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(buf);
}

function buildFilterQuery({
  vrstaKarte = 0,
  aktiven = '',
  q = '',
  useDatum = false,
  datumOd = '',
  datumDo = '',
  editId = '',
  isNew = false,
  panel = ''
} = {}) {
  const params = new URLSearchParams();
  if (Number(vrstaKarte) > 0) params.set('vrstaKarte', String(vrstaKarte));
  if (aktiven !== '' && aktiven !== null && aktiven !== undefined) params.set('aktiven', String(aktiven));
  if (q) params.set('q', String(q));
  if (useDatum) {
    params.set('useDatum', '1');
    if (datumOd) params.set('datumOd', String(datumOd));
    if (datumDo) params.set('datumDo', String(datumDo));
  }
  if (editId) params.set('editId', String(editId));
  if (isNew) params.set('new', '1');
  if (panel) params.set('panel', String(panel));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function resolveBazenDateFilterFromQuery(query = {}, now = new Date()) {
  const defaults = bazenService.buildDefaultBazenDateFilter(now);
  const useDatum = query.useDatum === '1' || query.useDatum === 'true' || query.useDatum === true;
  const rawOd = query.datumOd !== undefined ? String(query.datumOd).trim() : defaults.datumOdIso;
  const rawDo = query.datumDo !== undefined ? String(query.datumDo).trim() : defaults.datumDoIso;
  const parsedOd = bazenService.toDateOnly(rawOd);
  const parsedDo = bazenService.toDateOnly(rawDo);
  return {
    useDatum,
    datumOd: rawOd === '' ? '' : (parsedOd ? bazenService.formatIsoDate(parsedOd) : defaults.datumOdIso),
    datumDo: rawDo === '' ? '' : (parsedDo ? bazenService.formatIsoDate(parsedDo) : defaults.datumDoIso),
    defaultDatumOd: defaults.datumOdIso,
    defaultDatumDo: defaults.datumDoIso
  };
}

function createBazenRoutes() {
  const router = express.Router();

  // 1. Seznam in urejanje bazenskih kart (FormBazenKarte)
  router.get('/', async (req, res, next) => {
    try {
      const now = new Date();
      const vrstaKarte = bazenService.toInt(req.query.vrstaKarte, 0);
      const aktiven = String(req.query.aktiven || '').trim();
      const q = String(req.query.q || '').trim();
      const dateFilter = resolveBazenDateFilterFromQuery(req.query, now);
      const editId = bazenService.toInt(req.query.editId, 0);
      const isNew = req.query.new === '1';
      const activePanel = String(req.query.panel || '').trim();

      const [rows, nextBkartaId, nextSerijskaId] = await Promise.all([
        bazenService.listBazenKarte({
          vrstaKarte,
          aktiven,
          q,
          useDatum: dateFilter.useDatum,
          datumOd: dateFilter.datumOd,
          datumDo: dateFilter.datumDo,
          limit: 500
        }),
        bazenService.getNextBkartaId({ vrstaKarte: vrstaKarte > 0 ? vrstaKarte : 1 }),
        bazenService.getNextBkartaId({ vrstaKarte: 3 })
      ]);

      const iniRules = bazenService.getBazenIniRules();
      const defaultVk = vrstaKarte > 0 ? vrstaKarte : 1;
      let currentCard = null;
      let formMode = 'closed';

      if (editId > 0) {
        currentCard = await bazenService.getBazenKartaById(editId);
        if (currentCard) {
          formMode = 'edit';
        }
      } else if (isNew) {
        currentCard = bazenService.buildDefaultBazenKarta({
          vrstaKarte: defaultVk,
          nextBkartaId,
          user: req.session?.user,
          rules: iniRules
        });
        formMode = 'new';
      }

      if (!currentCard) {
        currentCard = bazenService.buildDefaultBazenKarta({
          vrstaKarte: defaultVk,
          nextBkartaId,
          user: req.session?.user,
          rules: iniRules
        });
      }

      const todayIso = bazenService.formatIsoDate(new Date());
      const batchDoIso = bazenService.formatIsoDate(bazenService.addDays(new Date(), 60));

      res.render('moduli/bazen/bazenIndex', {
        title: 'Bazenske karte (BAZENKARTE)',
        rows,
        filters: {
          vrstaKarte,
          aktiven,
          q,
          useDatum: dateFilter.useDatum,
          datumOd: dateFilter.datumOd,
          datumDo: dateFilter.datumDo,
          defaultDatumOd: dateFilter.defaultDatumOd,
          defaultDatumDo: dateFilter.defaultDatumDo
        },
        formMode,
        activePanel,
        card: currentCard,
        iniRules,
        vrstaKarteOptions: bazenService.VRSTA_KARTE_OPTIONS,
        vrstaKarteTabs: bazenService.VRSTA_KARTE_FILTER_TABS,
        aktivenOptions: bazenService.AKTIVEN_OPTIONS,
        batchDefaults: {
          odKarte: nextSerijskaId,
          doKarte: nextSerijskaId + 1,
          count: 10,
          vrstaKarte: vrstaKarte > 0 ? vrstaKarte : 3,
          aktiven: 2,
          datumOd: todayIso,
          datumDo: batchDoIso,
          nivo4Id: iniRules.bazenDefaultNivo4Id > 0 ? iniRules.bazenDefaultNivo4Id : '',
          cena: '0',
          placiloId:
            (vrstaKarte === 1 && iniRules.bazenDefaultPlaciloIdLetna > 0)
              ? iniRules.bazenDefaultPlaciloIdLetna
              : '',
          osebaIdReverz: 0
        },
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Izvoz seznama v CP1250 CSV (EE8MSWIN1250)
  router.get('/export.csv', async (req, res, next) => {
    try {
      const vrstaKarte = bazenService.toInt(req.query.vrstaKarte, 0);
      const aktiven = String(req.query.aktiven || '').trim();
      const q = String(req.query.q || '').trim();
      const dateFilter = resolveBazenDateFilterFromQuery(req.query, new Date());

      const rows = await bazenService.listBazenKarte({
        vrstaKarte,
        aktiven,
        q,
        useDatum: dateFilter.useDatum,
        datumOd: dateFilter.datumOd,
        datumDo: dateFilter.datumDo,
        limit: 5000
      });
      const headers = [
        'BKARTA_ID',
        'VRSTAKARTE',
        'VRSTA_NAZIV',
        'RFID',
        'AKTIVEN',
        'KORISCENO',
        'DATUM_OD',
        'DATUM_DO',
        'NIVO4_ID',
        'NIVO4_NAZIV',
        'KOLICINA',
        'CENA',
        'PLACILO_ID',
        'PLACILO_NAZIV',
        'STRM_ID',
        'IME',
        'PRIIMEK',
        'NASLOV',
        'REFERENCA_AKTIVACIJE',
        'STKORISCENJ',
        'VELJAVNODNI',
        'OSEBA_ID_REVERZ',
        'RACUN_ID',
        'PRODAJA_RACUN_ID'
      ];

      const mapped = rows.map((r) => ({
        BKARTA_ID: r.BKARTA_ID ?? '',
        VRSTAKARTE: r.VRSTAKARTE ?? '',
        VRSTA_NAZIV: r.VRSTA_KARTE_LABEL || '',
        RFID: r.RFID || '',
        AKTIVEN: r.AKTIVEN ?? '',
        KORISCENO: r.KORISCENO ?? '',
        DATUM_OD: r.DATUM_OD_SLO || '',
        DATUM_DO: r.DATUM_DO_SLO || '',
        NIVO4_ID: r.NIVO4_ID ?? '',
        NIVO4_NAZIV: r.NIVO4_NAZIV || '',
        KOLICINA: r.KOLICINA ?? '',
        CENA: r.CENA !== null && r.CENA !== undefined ? Number(r.CENA).toFixed(2) : '',
        PLACILO_ID: r.PLACILO_ID ?? '',
        PLACILO_NAZIV: r.PLACILO_NAZIV || '',
        STRM_ID: r.STRM_ID ?? '',
        IME: r.IME || '',
        PRIIMEK: r.PRIIMEK || '',
        NASLOV: r.NASLOV || '',
        REFERENCA_AKTIVACIJE: r.REFERENCA_AKTIVACIJE || '',
        STKORISCENJ: r.STKORISCENJ ?? '',
        VELJAVNODNI: r.VELJAVNODNI ?? '',
        OSEBA_ID_REVERZ: r.OSEBA_ID_REVERZ ?? '',
        RACUN_ID: r.RACUN_ID ?? '',
        PRODAJA_RACUN_ID: r.PRODAJA_RACUN_ID ?? ''
      }));

      const todayIso = bazenService.formatIsoDate(new Date());
      return sendCp1250Csv(res, {
        filename: `bazen_karte_${todayIso}.csv`,
        headers,
        rows: mapped
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Tiskanje razpona kart / kuponov (GET /moduli/bazen/print?od=...&do=...)
  router.get('/print', async (req, res, next) => {
    try {
      const singleId = bazenService.toInt(req.query.id, 0);
      const odKarte = bazenService.toInt(req.query.od, 0);
      const doKarte = bazenService.toInt(req.query.do, odKarte);
      const cards = await bazenService.loadCardsForPrint({
        id: singleId > 0 ? singleId : null,
        odKarte,
        doKarte
      });

      res.render('moduli/bazen/bazenPrint', {
        layout: false,
        title: singleId > 0 ? `Tisk bazenske karte #${singleId}` : `Tisk bazenskih kart ${odKarte}–${doKarte}`,
        cards,
        odKarte: singleId > 0 ? singleId : odKarte,
        doKarte: singleId > 0 ? singleId : doKarte
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Tiskanje posamezne karte (GET /moduli/bazen/:id/print)
  router.get('/:id/print', async (req, res, next) => {
    try {
      const id = bazenService.toInt(req.params.id, 0);
      const cards = await bazenService.loadCardsForPrint({ id });
      res.render('moduli/bazen/bazenPrint', {
        layout: false,
        title: `Tisk bazenske karte #${id}`,
        cards,
        odKarte: id,
        doKarte: id
      });
    } catch (err) {
      next(err);
    }
  });

  // 5. Prikaz slike (SLIKA BLOB) za posamezno karto
  router.get('/:id/slika', async (req, res, next) => {
    try {
      const img = await bazenService.getBazenKartaSlika(req.params.id);
      if (!img) {
        return res.status(404).end();
      }
      res.setHeader('Content-Type', img.mimeType);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(img.buffer);
    } catch (err) {
      next(err);
    }
  });

  // 6. Shrani posamezno karto (INSERT / UPDATE)
  router.post('/save', async (req, res, next) => {
    try {
      const out = await bazenService.saveBazenKarta(req.body, req.session?.user);
      const filterVk = bazenService.toInt(req.body._filterVrstaKarte, 0);
      const filterAkt = String(req.body._filterAktiven || '').trim();
      const filterQ = String(req.body._filterQ || '').trim();
      const filterUseDatum = req.body._filterUseDatum === '1';
      const filterDatumOd = String(req.body._filterDatumOd || '').trim();
      const filterDatumDo = String(req.body._filterDatumDo || '').trim();

      if (!out.ok) {
        const origId = bazenService.toInt(req.body._origBkartaId, 0);
        const qs = buildFilterQuery({
          vrstaKarte: filterVk,
          aktiven: filterAkt,
          q: filterQ,
          useDatum: filterUseDatum,
          datumOd: filterDatumOd,
          datumDo: filterDatumDo,
          editId: origId > 0 ? origId : '',
          isNew: origId <= 0
        });
        const sep = qs ? '&' : '?';
        return res.redirect(`/moduli/bazen${qs}${sep}err=${encodeURIComponent(out.errors.join(' '))}`);
      }

      const warnSuffix = out.warnings && out.warnings.length ? ` (${out.warnings.join(' ')})` : '';
      const qs = buildFilterQuery({
        vrstaKarte: filterVk,
        aktiven: filterAkt,
        q: filterQ,
        useDatum: filterUseDatum,
        datumOd: filterDatumOd,
        datumDo: filterDatumDo,
        editId: out.bkartaId
      });
      const sep = qs ? '&' : '?';
      return res.redirect(
        `/moduli/bazen${qs}${sep}msg=${encodeURIComponent(`Bazenska karta [${out.bkartaId}] je shranjena.${warnSuffix}`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 7. Izbriši posamezno karto
  router.post('/delete', async (req, res, next) => {
    try {
      const id = bazenService.toInt(req.body.BKARTA_ID, 0);
      const out = await bazenService.deleteBazenKarta(id, req.session?.user);
      const qs = buildFilterQuery({
        vrstaKarte: req.body._filterVrstaKarte,
        aktiven: req.body._filterAktiven,
        q: req.body._filterQ,
        useDatum: req.body._filterUseDatum === '1',
        datumOd: req.body._filterDatumOd,
        datumDo: req.body._filterDatumDo
      });
      const sep = qs ? '&' : '?';
      if (!out.ok) {
        return res.redirect(`/moduli/bazen${qs}${sep}err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(`/moduli/bazen${qs}${sep}msg=${encodeURIComponent(`Bazenska karta [${id}] je izbrisana.`)}`);
    } catch (err) {
      next(err);
    }
  });

  // 8. Paketno kreiranje kart / serijskih kart (btnKreirajKuponeClick)
  router.post('/batch-create', async (req, res, next) => {
    try {
      const out = await bazenService.batchCreateBazenKarte(req.body, req.session?.user);
      const qs = buildFilterQuery({
        vrstaKarte: req.body.vrstaKarte || 3,
        panel: out.ok ? '' : 'batch'
      });
      const sep = qs ? '&' : '?';
      if (!out.ok) {
        return res.redirect(`/moduli/bazen${qs}${sep}err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      const msg =
        `Paketno kreiranje kart ${out.odKarte}–${out.doKarte} zaključeno: ` +
        `ustvarjenih ${out.createdCount}` +
        (out.skippedCount > 0 ? `, že obstoječih preskočenih ${out.skippedCount}.` : '.');
      return res.redirect(`/moduli/bazen${qs}${sep}msg=${encodeURIComponent(msg)}`);
    } catch (err) {
      next(err);
    }
  });

  // 9. Določi reverz za osebo na seriji kart (btnOsebaReverzUpdateClick)
  router.post('/reverz-update', async (req, res, next) => {
    try {
      const out = await bazenService.updateReverzRange(
        {
          odKarte: req.body.odKarte,
          doKarte: req.body.doKarte,
          osebaId: req.body.osebaId
        },
        req.session?.user
      );
      const qs = buildFilterQuery({
        vrstaKarte: 3,
        panel: out.ok ? '' : 'reverz'
      });
      const sep = qs ? '&' : '?';
      if (!out.ok) {
        return res.redirect(`/moduli/bazen${qs}${sep}err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(
        `/moduli/bazen${qs}${sep}msg=${encodeURIComponent(
          `Reverz (oseba [${out.osebaId}]) za serijo ${out.odKarte}–${out.doKarte} (VRSTAKARTE = 3) je posodobljen za ${out.rowsAffected} zapisov.`
        )}`
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createBazenRoutes };
