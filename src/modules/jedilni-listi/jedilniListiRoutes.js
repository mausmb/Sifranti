'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const jedilniService = require('./jedilniListiService');

function createJedilniListiRoutes() {
  const router = express.Router();

  // 1. Vnos in pregled jedilnih listov po STRM in datumu (GET /)
  router.get('/', async (req, res, next) => {
    try {
      const rules = jedilniService.getJedilniIniRules();
      const todayIso = jedilniService.formatIsoDate(new Date());
      const defaultStrm = String(rules.skladStrm || rules.tekociObrat || '');

      const strmId = req.query.strmId !== undefined ? String(req.query.strmId).trim() : defaultStrm;
      const datum = req.query.datum !== undefined ? String(req.query.datum).trim() : todayIso;
      const datumVecji = req.query.datumVecji === '1';
      const q = String(req.query.q || '').trim();

      const nextDay = new Date();
      const baseDt = jedilniService.toDateOnly(datum) || new Date();
      nextDay.setTime(new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() + (rules.stDniJedilni || 1)).getTime());
      const targetKopiDatumIso = jedilniService.formatIsoDate(nextDay);

      const [rows, strmNaziv] = await Promise.all([
        jedilniService.listJedilniListi({
          strmId,
          datum,
          datumVecji,
          q,
          limit: 1000,
          user: req.session?.user
        }),
        jedilniService.getStrmNaziv(strmId)
      ]);

      res.render('moduli/jedilni-listi/jedilniIndex', {
        title: 'Jedilni listi — Vnos in pregled',
        filters: { strmId, strmNaziv, datum, datumVecji, q, targetKopiDatumIso },
        rules,
        rows,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Polnjenje Od — Do (GET /polnjenje, POST /polnjenje)
  router.get('/polnjenje', async (req, res, next) => {
    try {
      const rules = jedilniService.getJedilniIniRules();
      const today = new Date();
      const in7 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
      const strmId = String(req.query.strmId || rules.skladStrm || rules.tekociObrat || '');
      const strmNaziv = await jedilniService.getStrmNaziv(strmId);

      res.render('moduli/jedilni-listi/jedilniPolnjenje', {
        title: 'Jedilni listi — Polnjenje Od — Do',
        defaults: {
          strmId,
          strmNaziv,
          izvorOd: jedilniService.formatIsoDate(today),
          izvorDo: jedilniService.formatIsoDate(today),
          datumOd: jedilniService.formatIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)),
          datumDo: jedilniService.formatIsoDate(in7)
        },
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/polnjenje', async (req, res, next) => {
    try {
      const out = await jedilniService.polnjenjeJedilnikovOdDo(req.body, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/jedilni-listi/polnjenje?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(
        `/moduli/jedilni-listi?strmId=${encodeURIComponent(out.targetStrmId)}&datum=${encodeURIComponent(out.datumOdIso)}&msg=${encodeURIComponent(`Polnjenje Od-Do zaključeno: ustvarjenih ${out.created} jedilnih listov (preskočenih obstoječih: ${out.skipped}).`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 3. Izpisi & Naročilo po datumu in sestavi (GET /izpisi, GET /izpisi/export.csv)
  router.get('/izpisi', async (req, res, next) => {
    try {
      const rules = jedilniService.getJedilniIniRules();
      const today = new Date();
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
      const mode = String(req.query.mode || 'seznam').trim().toLowerCase();
      const strmId = req.query.strmId !== undefined ? String(req.query.strmId).trim() : String(rules.skladStrm || '');
      const datumOd = String(req.query.datumOd || jedilniService.formatIsoDate(today)).trim();
      const datumDo = String(req.query.datumDo || jedilniService.formatIsoDate(tomorrow)).trim();
      const nivo4Od = String(req.query.nivo4Od || '').trim();
      const nivo4Do = String(req.query.nivo4Do || '').trim();
      const prikaz = String(req.query.prikaz || 'analiticno').trim();

      const [report, strmNaziv] = await Promise.all([
        jedilniService.buildJedilniIzpisi({ mode, strmId, datumOd, datumDo, nivo4Od, nivo4Do, prikaz }),
        jedilniService.getStrmNaziv(strmId)
      ]);

      res.render('moduli/jedilni-listi/jedilniIzpisi', {
        title: 'Jedilni listi — Izpisi in naročilo po sestavi',
        filters: { mode: report.mode, strmId, strmNaziv, datumOd, datumDo, nivo4Od, nivo4Do, prikaz },
        report,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/izpisi/export.csv', async (req, res, next) => {
    try {
      const mode = String(req.query.mode || 'sestava').trim().toLowerCase();
      const report = await jedilniService.buildJedilniIzpisi({
        mode,
        strmId: req.query.strmId,
        datumOd: req.query.datumOd,
        datumDo: req.query.datumDo,
        nivo4Od: req.query.nivo4Od,
        nivo4Do: req.query.nivo4Do,
        prikaz: req.query.prikaz || 'sinteticno'
      });

      let columns;
      let mapped;
      if (report.mode === 'seznam') {
        columns = ['JEDILNI_ID', 'DATUM', 'STR_MESTO_ID', 'STRM_NAZIV', 'VEZA_NIVO4_ID', 'NAZIV', 'STATUS', 'ST_OBROKOV', 'ZNESEK_JL'];
        mapped = report.rows.map((r) => ({
          JEDILNI_ID: r.JEDILNI_ID,
          DATUM: r.DATUM_SLO || '',
          STR_MESTO_ID: r.STR_MESTO_ID ?? '',
          STRM_NAZIV: r.STRM_NAZIV || '',
          VEZA_NIVO4_ID: r.VEZA_NIVO4_ID ?? '',
          NAZIV: r.NAZIV || '',
          STATUS: r.STATUS || '',
          ST_OBROKOV: r.ST_OBROKOV ?? 0,
          ZNESEK_JL: Number(r.ZNESEK_JL || 0).toFixed(2)
        }));
      } else {
        columns = ['NIVO4_ID', 'NAZIV', 'ENOTA_NAZIV', 'SKUPAJ_KOLICINA', 'SKUPAJ_PLAN', 'ST_POSTAVK'];
        mapped = report.rows.map((r) => ({
          NIVO4_ID: r.NIVO4_ID,
          NAZIV: r.NAZIV || '',
          ENOTA_NAZIV: r.ENOTA_NAZIV || '',
          SKUPAJ_KOLICINA: Number(r.SKUPAJ_KOLICINA || 0).toFixed(4),
          SKUPAJ_PLAN: Number(r.SKUPAJ_PLAN || 0).toFixed(4),
          ST_POSTAVK: r.ST_POSTAVK ?? 1
        }));
      }

      const filename = `jedilni_${report.mode}_${req.query.datumOd || 'izvoz'}.csv`;
      if (rosSkupni.exportService && typeof rosSkupni.exportService.sendCsv === 'function') {
        return rosSkupni.exportService.sendCsv(res, { filename, columns, rows: mapped });
      }
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = [columns.join(';'), ...mapped.map((m) => columns.map((h) => esc(m[h])).join(';'))].join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  // 4. Kopiraj jedilnike dneva ali posamezen jedilnik na datum / STRM (POST /kopiraj-dan)
  router.post('/kopiraj-dan', async (req, res, next) => {
    try {
      const out = await jedilniService.copyJedilnikiDan(req.body, req.session?.user);
      if (!out.ok) {
        const backStrm = encodeURIComponent(req.body.sourceStrmId || '');
        const backDat = encodeURIComponent(req.body.sourceDatum || '');
        return res.redirect(`/moduli/jedilni-listi?strmId=${backStrm}&datum=${backDat}&err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      if (out.createdIds.length === 1 && req.body.openCreated === '1') {
        return res.redirect(
          `/moduli/jedilni-listi/${out.createdIds[0]}?msg=${encodeURIComponent(`Jedilni list je kopiran na datum ${out.targetDatumIso}.`)}`
        );
      }
      return res.redirect(
        `/moduli/jedilni-listi?strmId=${encodeURIComponent(out.targetStrmId)}&datum=${encodeURIComponent(out.targetDatumIso)}&msg=${encodeURIComponent(`Kopiranih jedilnih listov: ${out.count}.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 5. Nov jedilni list (GET /nov)
  router.get('/nov', async (req, res, next) => {
    try {
      const glava = await jedilniService.buildDefaultNewJedilniGl({
        strmId: req.query.strmId,
        datum: req.query.datum
      });
      res.render('moduli/jedilni-listi/jedilniDetail', {
        title: 'Nov jedilni list',
        isNew: true,
        glava,
        vrstice: [],
        totals: { znesek: 0, vredO: 0, vredPlan: 0, kalorije: 0, holesterol: 0 },
        rules: jedilniService.getJedilniIniRules(),
        obrokOptions: jedilniService.OBROK_STATUS_OPTIONS,
        cenaModes: jedilniService.CENA_REFRESH_MODES,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 6. Shrani glavo jedilnega lista (POST /glava/save)
  router.post('/glava/save', async (req, res, next) => {
    try {
      const out = await jedilniService.saveJedilniGl(req.body, req.session?.user);
      if (!out.ok) {
        const origId = Number(req.body._origJedilniId || 0);
        const errQs = encodeURIComponent(out.errors.join(' '));
        return res.redirect(
          origId > 0
            ? `/moduli/jedilni-listi/${origId}?err=${errQs}`
            : `/moduli/jedilni-listi/nov?strmId=${encodeURIComponent(req.body.STR_MESTO_ID || '')}&datum=${encodeURIComponent(req.body.DATUM || '')}&err=${errQs}`
        );
      }
      return res.redirect(
        `/moduli/jedilni-listi/${out.jedilniId}?msg=${encodeURIComponent('Glava jedilnega lista je shranjena.')}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 7. JSON API za NIVO4 informacije (cena, EM, kalorije, receptura)
  router.get('/api/nivo4-info/:nivo4Id', async (req, res) => {
    try {
      const out = await jedilniService.resolveNivo4ForJedilni(req.params.nivo4Id, req.query.strmId);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 8. Podrobnosti jedilnega lista (GET /:jedilniId)
  router.get('/:jedilniId', async (req, res, next) => {
    try {
      const detail = await jedilniService.loadJedilnikDetail(req.params.jedilniId, req.session?.user);
      if (!detail) {
        return res.status(404).send(`Jedilni list [${req.params.jedilniId}] ne obstaja.`);
      }
      res.render('moduli/jedilni-listi/jedilniDetail', {
        title: `Jedilni list ${detail.glava.JEDILNI_ID} — ${detail.glava.NAZIV || ''}`,
        isNew: false,
        glava: detail.glava,
        vrstice: detail.vrstice,
        totals: detail.totals,
        rules: detail.rules,
        obrokOptions: jedilniService.OBROK_STATUS_OPTIONS,
        cenaModes: jedilniService.CENA_REFRESH_MODES,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 9. Brisanje jedilnega lista (POST /:jedilniId/delete)
  router.post('/:jedilniId/delete', async (req, res, next) => {
    try {
      const detail = await jedilniService.loadJedilnikDetail(req.params.jedilniId, req.session?.user);
      const out = await jedilniService.deleteJedilniGl(req.params.jedilniId, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      const qs = detail
        ? `strmId=${encodeURIComponent(detail.glava.STR_MESTO_ID || '')}&datum=${encodeURIComponent(detail.glava.DATUM_ISO || '')}&`
        : '';
      return res.redirect(
        `/moduli/jedilni-listi?${qs}msg=${encodeURIComponent(`Jedilni list [${req.params.jedilniId}] je izbrisan.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 10. Shrani vrstico JEDILNI_VR (POST /:jedilniId/vrstica/save)
  router.post('/:jedilniId/vrstica/save', async (req, res, next) => {
    try {
      const out = await jedilniService.saveJedilniVr(req.params.jedilniId, req.body, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?msg=${encodeURIComponent('Vrstica jedilnega lista je shranjena.')}`);
    } catch (err) {
      next(err);
    }
  });

  // 11. Briši vrstico JEDILNI_VR (POST /:jedilniId/vrstica/delete)
  router.post('/:jedilniId/vrstica/delete', async (req, res, next) => {
    try {
      const out = await jedilniService.deleteJedilniVr(
        req.params.jedilniId,
        req.body.NIVO4_ID,
        req.body.ZAP_MESTO,
        req.session?.user
      );
      if (!out.ok) {
        return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?msg=${encodeURIComponent('Vrstica jedilnega lista je izbrisana.')}`);
    } catch (err) {
      next(err);
    }
  });

  // 12. Napolni iz recepture ARECEPT (POST /:jedilniId/napolni-recepturo)
  router.post('/:jedilniId/napolni-recepturo', async (req, res, next) => {
    try {
      const out = await jedilniService.fillJedilnikFromReceptura(
        req.params.jedilniId,
        req.body.RECEPTURA_ID,
        req.session?.user
      );
      if (!out.ok) {
        return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(
        `/moduli/jedilni-listi/${req.params.jedilniId}?msg=${encodeURIComponent(`Prenesenih ${out.added} sestavin iz recepture [${out.recepturaId}].`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 13. Osveži cene (POST /:jedilniId/osvezi-cene — strm, nivo4, min, avg, max)
  router.post('/:jedilniId/osvezi-cene', async (req, res, next) => {
    try {
      const out = await jedilniService.refreshJedilnikPrices(
        req.params.jedilniId,
        req.body.mode,
        req.session?.user
      );
      if (!out.ok) {
        return res.redirect(`/moduli/jedilni-listi/${req.params.jedilniId}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(
        `/moduli/jedilni-listi/${req.params.jedilniId}?msg=${encodeURIComponent(`Cene so osvežene (način: ${out.mode.toUpperCase()}, posodobljenih vrstic: ${out.updated}).`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createJedilniListiRoutes };
