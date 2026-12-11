'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const dnService = require('./delovniNalogiService');

function createDelovniNalogiRoutes() {
  const router = express.Router();

  // 1. Seznam delovnih nalogov (GET /)
  router.get('/', async (req, res, next) => {
    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const defaultDatOd = dnService.formatIsoDate(yesterday);

      const datOd = req.query.datOd !== undefined ? String(req.query.datOd).trim() : (req.query.datumOd ? '' : defaultDatOd);
      const datumOd = String(req.query.datumOd || '').trim();
      const datumDo = String(req.query.datumDo || '').trim();
      const status = String(req.query.status || '').trim();
      const vrstaDn = String(req.query.vrstaDn || '').trim();
      const strmId = String(req.query.strmId || '').trim();
      const q = String(req.query.q || '').trim();

      const [rows, lookups] = await Promise.all([
        dnService.listDelovniNalogi({ datOd, datumOd, datumDo, status, vrstaDn, strmId, q, limit: 1000 }),
        dnService.loadDnLookups()
      ]);

      res.render('moduli/delovni-nalogi/dnList', {
        title: 'Delovni nalogi — Seznam',
        filters: { datOd, datumOd, datumDo, status, vrstaDn, strmId, q },
        lookups,
        rows,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Izvoz seznama DN v CSV (CP1250 preko @ros/skupni exportService.sendCsv)
  router.get('/export.csv', async (req, res, next) => {
    try {
      const rows = await dnService.listDelovniNalogi({
        datOd: req.query.datOd,
        datumOd: req.query.datumOd,
        datumDo: req.query.datumDo,
        status: req.query.status,
        vrstaDn: req.query.vrstaDn,
        strmId: req.query.strmId,
        q: req.query.q,
        limit: 5000
      });

      const columns = [
        'DN_AI', 'DN_ID', 'NAZIV', 'VRSTA_DN_NAZIV', 'STATUS_NAZIV',
        'STRM_ID', 'STRM_NAZIV', 'PARTNER_ID', 'PARTNER_NAZIV',
        'DATUM', 'DATUM_DO', 'NAROCILO_ID', 'OPOMBA'
      ];
      const mapped = rows.map((r) => ({
        DN_AI: r.DN_AI,
        DN_ID: r.DN_ID || '',
        NAZIV: r.NAZIV || '',
        VRSTA_DN_NAZIV: r.VRSTA_DN_NAZIV || r.VRSTA_DN || '',
        STATUS_NAZIV: r.STATUS_NAZIV || r.STATUS || '',
        STRM_ID: r.STRM_ID ?? '',
        STRM_NAZIV: r.STRM_NAZIV || '',
        PARTNER_ID: r.PARTNER_ID ?? '',
        PARTNER_NAZIV: r.PARTNER_NAZIV || '',
        DATUM: r.DATUM_SLO || '',
        DATUM_DO: r.DATUM_DO_SLO || '',
        NAROCILO_ID: r.NAROCILO_ID || '',
        OPOMBA: r.OPOMBA || ''
      }));

      const filename = 'delovni_nalogi.csv';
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

  // 3. Nov delovni nalog (GET /nov)
  router.get('/nov', async (req, res, next) => {
    try {
      const [glava, lookups] = await Promise.all([
        dnService.buildDefaultNewDnGl(req.session?.user),
        dnService.loadDnLookups()
      ]);
      res.render('moduli/delovni-nalogi/dnDetail', {
        title: 'Nov delovni nalog',
        isNew: true,
        glava,
        vrstice: [],
        summary: { skupajD: 0, skupajB: 0, skupajP: 0, razlikaDB: 0, skupajNeto: 0, skupajDavek: 0, skupajBruto: 0 },
        rules: dnService.getDnIniRules(),
        lookups,
        bdpFilter: '',
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Shrani glavo DN (POST /glava/save)
  router.post('/glava/save', async (req, res, next) => {
    try {
      const out = await dnService.saveDnGl(req.body, req.session?.user);
      if (!out.ok) {
        const origAi = Number(req.body._origDnAi || 0);
        const errQs = encodeURIComponent(out.errors.join(' '));
        return res.redirect(
          origAi > 0
            ? `/moduli/delovni-nalogi/${origAi}?err=${errQs}`
            : `/moduli/delovni-nalogi/nov?err=${errQs}`
        );
      }
      return res.redirect(
        `/moduli/delovni-nalogi/${out.dnAi}?msg=${encodeURIComponent(`Delovni nalog [${out.dnId}] je shranjen.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 5. JSON API za polnjenje iz NIVO4 pri vnosu DN_VR
  router.get('/api/nivo4-info/:nivo4Id', async (req, res) => {
    try {
      const out = await dnService.resolveNivo4ForDnVr(req.params.nivo4Id);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 6. Podrobnosti delovnega naloga (GET /:dnAi)
  router.get('/:dnAi', async (req, res, next) => {
    try {
      const bdpFilter = String(req.query.bdp || '').trim().toUpperCase();
      const [detail, lookups] = await Promise.all([
        dnService.loadDnDetail(req.params.dnAi, { bdpFilter }),
        dnService.loadDnLookups()
      ]);
      if (!detail) {
        return res.status(404).send(`Delovni nalog [${req.params.dnAi}] ne obstaja.`);
      }
      res.render('moduli/delovni-nalogi/dnDetail', {
        title: `Delovni nalog ${detail.glava.DN_ID || detail.glava.DN_AI} — ${detail.glava.NAZIV || ''}`,
        isNew: false,
        glava: detail.glava,
        vrstice: detail.vrstice,
        summary: detail.summary,
        rules: detail.rules,
        lookups,
        bdpFilter,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 7. Kopiraj delovni nalog (POST /:dnAi/kopiraj)
  router.post('/:dnAi/kopiraj', async (req, res, next) => {
    try {
      const out = await dnService.copyDnGl(req.params.dnAi, req.body, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/delovni-nalogi/${req.params.dnAi}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(
        `/moduli/delovni-nalogi/${out.dnAi}?msg=${encodeURIComponent(`Delovni nalog je kopiran v [${out.dnId}] (kopiranih vrstic: ${out.copiedVr}).`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 8. Kaskadno brisanje delovnega naloga (POST /:dnAi/delete)
  router.post('/:dnAi/delete', async (req, res, next) => {
    try {
      const out = await dnService.deleteDnGl(req.params.dnAi, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/delovni-nalogi/${req.params.dnAi}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(`/moduli/delovni-nalogi?msg=${encodeURIComponent(`Delovni nalog [#${req.params.dnAi}] je izbrisan.`)}`);
    } catch (err) {
      next(err);
    }
  });

  // 9. Shrani vrstico DN_VR (POST /:dnAi/vrstica/save)
  router.post('/:dnAi/vrstica/save', async (req, res, next) => {
    try {
      const out = await dnService.saveDnVr(req.params.dnAi, req.body, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/delovni-nalogi/${req.params.dnAi}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(`/moduli/delovni-nalogi/${req.params.dnAi}?msg=${encodeURIComponent('Vrstica delovnega naloga je shranjena.')}`);
    } catch (err) {
      next(err);
    }
  });

  // 10. Briši vrstico DN_VR (POST /:dnAi/vrstica/delete)
  router.post('/:dnAi/vrstica/delete', async (req, res, next) => {
    try {
      const out = await dnService.deleteDnVr(req.params.dnAi, req.body.DNVR_AI, req.session?.user);
      if (!out.ok) {
        return res.redirect(`/moduli/delovni-nalogi/${req.params.dnAi}?err=${encodeURIComponent(out.errors.join(' '))}`);
      }
      return res.redirect(`/moduli/delovni-nalogi/${req.params.dnAi}?msg=${encodeURIComponent('Vrstica delovnega naloga je izbrisana.')}`);
    } catch (err) {
      next(err);
    }
  });

  // 11. Tiskalniški HTML izpis (GET /:dnAi/print, layout: false)
  router.get('/:dnAi/print', async (req, res, next) => {
    try {
      const detail = await dnService.loadDnDetail(req.params.dnAi);
      if (!detail) {
        return res.status(404).send(`Delovni nalog [${req.params.dnAi}] ne obstaja.`);
      }
      res.render('moduli/delovni-nalogi/dnPrint', {
        layout: false,
        title: `Delovni nalog ${detail.glava.DN_ID || detail.glava.DN_AI}`,
        glava: detail.glava,
        vrstice: detail.vrstice,
        summary: detail.summary,
        rules: detail.rules
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createDelovniNalogiRoutes };
