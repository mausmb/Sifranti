'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const narocilaService = require('./narocilaStoritveService');

function createNarocilaStoritveRoutes() {
  const router = express.Router();

  // 1. Seznam naročil storitev (GET /)
  router.get('/', async (req, res, next) => {
    try {
      const now = new Date();
      const defaultLeto = now.getFullYear();
      const defaultOd = narocilaService.formatIsoDate(new Date(now.getFullYear(), 0, 1));
      const leto = req.query.leto !== undefined ? String(req.query.leto).trim() : String(defaultLeto);
      const datumOd = req.query.datumOd !== undefined ? String(req.query.datumOd).trim() : defaultOd;
      const datumDo = String(req.query.datumDo || '').trim();
      const strmId = String(req.query.strmId || '').trim();
      const strmNaziv = String(req.query.strmNaziv || '').trim();
      const partnerId = String(req.query.partnerId || '').trim();
      const partnerNaziv = String(req.query.partnerNaziv || '').trim();
      const q = String(req.query.q || '').trim();

      const rows = await narocilaService.listNarocila({
        leto,
        datumOd,
        datumDo,
        strmId,
        partnerId,
        q,
        limit: 1000
      });

      res.render('moduli/narocila-storitve/narocilaList', {
        title: 'Naročila storitve — Seznam naročil',
        filters: { leto, datumOd, datumDo, strmId, strmNaziv, partnerId, partnerNaziv, q },
        rows,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Izvoz seznama v CSV (CP1250 preko @ros/skupni exportService.sendCsv)
  router.get('/export.csv', async (req, res, next) => {
    try {
      const rows = await narocilaService.listNarocila({
        leto: req.query.leto,
        datumOd: req.query.datumOd,
        datumDo: req.query.datumDo,
        strmId: req.query.strmId,
        partnerId: req.query.partnerId,
        q: req.query.q,
        limit: 5000
      });

      const columns = [
        'LETO', 'NAROC_ID', 'DATUM', 'DATUM_DOKDAJ', 'STR_MESTO_ID', 'STR_MESTO_NAZIV',
        'PARTNER_ID', 'PARTNER_NAZIV', 'STATUS', 'SKUPAJ_NETO', 'SKUPAJ_BRUTO', 'EMAIL', 'OPOMBA'
      ];
      const mapped = rows.map((r) => ({
        LETO: r.LETO,
        NAROC_ID: r.NAROC_ID,
        DATUM: r.DATUM_SLO || '',
        DATUM_DOKDAJ: r.DATUM_DOKDAJ_SLO || '',
        STR_MESTO_ID: r.STR_MESTO_ID ?? '',
        STR_MESTO_NAZIV: r.STR_MESTO_NAZIV || '',
        PARTNER_ID: r.PARTNER_ID ?? '',
        PARTNER_NAZIV: r.PARTNER_NAZIV || '',
        STATUS: r.STATUS || '',
        SKUPAJ_NETO: Number(r.SKUPAJ_NETO || 0).toFixed(2),
        SKUPAJ_BRUTO: Number(r.SKUPAJ_BRUTO || 0).toFixed(2),
        EMAIL: r.EMAIL || '',
        OPOMBA: r.OPOMBA || ''
      }));

      const filename = `narocila_storitve_${req.query.leto || 'vsa'}.csv`;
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

  // 3. Novo naročilo storitev (GET /novo)
  router.get('/novo', async (req, res, next) => {
    try {
      const glava = await narocilaService.buildDefaultNewNarociloGl(req.session?.user);
      const rules = narocilaService.getNarocilaIniRules();
      res.render('moduli/narocila-storitve/narociloDetail', {
        title: 'Novo naročilo storitev',
        isNew: true,
        glava,
        vrstice: [],
        totals: { neto: 0, rabat: 0, davek: 0, bruto: 0 },
        rules,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Shrani glavo naročila (POST /glava/save)
  router.post('/glava/save', async (req, res, next) => {
    try {
      const out = await narocilaService.saveNarociloGl(req.body, req.session?.user);
      if (!out.ok) {
        const origLeto = Number(req.body._origLeto || 0);
        const origId = Number(req.body._origNarocId || 0);
        const errQs = encodeURIComponent(out.errors.join(' '));
        return res.redirect(
          origLeto > 0 && origId > 0
            ? `/moduli/narocila-storitve/${origLeto}/${origId}?err=${errQs}`
            : `/moduli/narocila-storitve/novo?err=${errQs}`
        );
      }
      return res.redirect(
        `/moduli/narocila-storitve/${out.leto}/${out.narocId}?msg=${encodeURIComponent('Glava naročila je shranjena.')}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 5. JSON API za samodejno polnjenje iz NIVO4 / PARTNER / KLAVZULA
  router.get('/api/nivo4-info/:nivo4Id', async (req, res) => {
    try {
      const out = await narocilaService.resolveNivo4ForNarociloVr(req.params.nivo4Id);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/api/partner-info/:partnerId', async (req, res) => {
    try {
      const out = await narocilaService.resolvePartnerForNarociloGl(req.params.partnerId);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/api/klavzula-info/:klavzulaId', async (req, res) => {
    try {
      const out = await narocilaService.resolveKlavzulaForNarociloGl(req.params.klavzulaId);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 6. Podrobnosti naročila (GET /:leto/:narocId)
  router.get('/:leto/:narocId', async (req, res, next) => {
    try {
      const detail = await narocilaService.loadNarociloDetail(req.params.leto, req.params.narocId);
      if (!detail) {
        return res.status(404).send(`Naročilo [${req.params.leto}/${req.params.narocId}] ne obstaja.`);
      }
      const rules = narocilaService.getNarocilaIniRules();
      res.render('moduli/narocila-storitve/narociloDetail', {
        title: `Naročilo ${detail.glava.LETO}/${detail.glava.NAROC_ID} — ${detail.glava.PARTNER_NAZIV || ''}`,
        isNew: false,
        glava: detail.glava,
        vrstice: detail.vrstice,
        totals: detail.totals,
        rules,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 7. Kaskadno brisanje naročila (POST /:leto/:narocId/delete)
  router.post('/:leto/:narocId/delete', async (req, res, next) => {
    try {
      const out = await narocilaService.deleteNarocilo(req.params.leto, req.params.narocId, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/narocila-storitve?leto=${encodeURIComponent(req.params.leto)}&msg=${encodeURIComponent(`Naročilo [${req.params.leto}/${req.params.narocId}] je bilo izbrisano.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 8. Shrani vrstico naročila (POST /:leto/:narocId/vrstica/save)
  router.post('/:leto/:narocId/vrstica/save', async (req, res, next) => {
    try {
      const out = await narocilaService.saveNarociloVr(req.params.leto, req.params.narocId, req.body, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?msg=${encodeURIComponent('Vrstica naročila je shranjena.')}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 9. Kopiraj vrstico naročila (POST /:leto/:narocId/vrstica/copy)
  router.post('/:leto/:narocId/vrstica/copy', async (req, res, next) => {
    try {
      const out = await narocilaService.copyNarociloVr(req.params.leto, req.params.narocId, req.body.NAROCVR_AI, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?msg=${encodeURIComponent('Vrstica naročila je podvojena.')}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 10. Briši vrstico naročila (POST /:leto/:narocId/vrstica/delete)
  router.post('/:leto/:narocId/vrstica/delete', async (req, res, next) => {
    try {
      const out = await narocilaService.deleteNarociloVr(req.params.leto, req.params.narocId, req.body.NAROCVR_AI, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?msg=${encodeURIComponent('Vrstica naročila je izbrisana.')}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 11. Vgrajen tiskalniški HTML izpis (GET /:leto/:narocId/print, layout: false)
  router.get('/:leto/:narocId/print', async (req, res, next) => {
    try {
      const detail = await narocilaService.loadNarociloDetail(req.params.leto, req.params.narocId);
      if (!detail) {
        return res.status(404).send(`Naročilo [${req.params.leto}/${req.params.narocId}] ne obstaja.`);
      }
      res.render('moduli/narocila-storitve/narociloPrint', {
        layout: false,
        title: `Naročilo ${detail.glava.LETO}/${detail.glava.NAROC_ID}`,
        glava: detail.glava,
        vrstice: detail.vrstice,
        totals: detail.totals
      });
    } catch (err) {
      next(err);
    }
  });

  // 12. Opcijski prenos PDF prek SOAP NarocGetPdf_2 (GET /:leto/:narocId/pdf)
  router.get('/:leto/:narocId/pdf', async (req, res, next) => {
    try {
      const out = await narocilaService.fetchNarociloPdfSoap(req.params.leto, req.params.narocId);
      if (!out.ok) {
        return res.redirect(
          `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?err=${encodeURIComponent(`SOAP PDF ni na voljo (${out.error}). Uporabite gumb »Natisni HTML«.`)}`
        );
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${out.filename}"`);
      return res.send(out.buffer);
    } catch (err) {
      next(err);
    }
  });

  // 13. Pošiljanje naročila po e-pošti prek SOAP NarocSendMail (POST /:leto/:narocId/email)
  router.post('/:leto/:narocId/email', async (req, res, next) => {
    try {
      const out = await narocilaService.sendNarociloEmailSoap(
        req.params.leto,
        req.params.narocId,
        {
          senderEmail: req.body.senderEmail,
          recipientEmail: req.body.recipientEmail,
          subject: req.body.subject
        },
        req.session?.user
      );
      if (!out.ok) {
        return res.redirect(
          `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/narocila-storitve/${req.params.leto}/${req.params.narocId}?msg=${encodeURIComponent(`Naročilo je bilo uspešno poslano po e-pošti na ${out.recipientEmail}.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createNarocilaStoritveRoutes };
