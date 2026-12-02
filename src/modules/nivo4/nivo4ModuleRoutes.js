'use strict';

const express = require('express');
const {
  loadNivo4FormData,
  saveNivo4WithRules,
  searchF2Lookup,
  searchNivo3,
  resolveNivo3Cascade,
  dolociNivo4Id,
  vrniProstiNivo4Id
} = require('./nivo4ModuleService');

function createNivo4ModuleRoutes() {
  const router = express.Router();

  router.get('/', (_req, res) => res.redirect('/moduli/nivo4/vnos'));

  // API: Univerzalni F2 iskalnik (partner, strm, konto)
  router.get('/api/f2-lookup', async (req, res) => {
    try {
      const type = String(req.query.type || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim();
      const items = await searchF2Lookup(type, q, 80);
      return res.json({ ok: true, items });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message, items: [] });
    }
  });

  // API: F2 iskalnik NIVO3
  router.get('/api/nivo3-search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const items = await searchNivo3(q, 100);
      return res.json({ ok: true, items });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message, items: [] });
    }
  });

  // API: Kaskadno polnjenje ob izbiri NIVO3 (ekvivalent tblNivo4NIVO3_IDChange)
  router.get('/api/nivo3/:nivo3Id', async (req, res) => {
    try {
      const u = req.session?.user;
      const isAdmin = Boolean(u?.isAdmin || u?.isXXL);
      const isEdit = req.query.isEdit === '1';
      const currentNivo4Id = Number(req.query.currentNivo4Id || 0);
      const result = await resolveNivo3Cascade(req.params.nivo3Id, { isEdit, isAdmin, currentNivo4Id });
      return res.json(result);
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  // API: Predlog naslednje proste šifre (DolociNivo4Id ali VrniProstiNivo4Id po nivoju 1/2/3)
  router.get('/api/next-id', async (req, res) => {
    try {
      const u = req.session?.user;
      const isAdmin = Boolean(u?.isAdmin || u?.isXXL);
      const mode = String(req.query.mode || 'auto').toLowerCase();
      if (mode === 'prosti') {
        const vo = Number(req.query.vo || 3);
        const id = Number(req.query.id || 0);
        const nextId = await vrniProstiNivo4Id(vo, id);
        return res.json({ ok: true, nivo4Id: nextId, strategy: `VrniProstiNivo4Id(NIVO${vo}=${id})` });
      }
      const resId = await dolociNivo4Id({
        nivo1Id: Number(req.query.nivo1Id || 0),
        nivo2Id: Number(req.query.nivo2Id || 0),
        nivo3Id: Number(req.query.nivo3Id || 0),
        strMestoId: Number(req.query.strMestoId || 0),
        currentNivo4Id: Number(req.query.currentNivo4Id || 0),
        isEdit: req.query.isEdit === '1',
        isAdmin
      });
      return res.json({ ok: true, ...resId });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/vnos', async (req, res) => {
    try {
      const data = await loadNivo4FormData(null, req.session?.user);
      return res.render('moduli/nivo4Vnos', {
        title: 'NIVO4 — Kompleksni vnos (nov artikel)',
        ...data,
        message: req.query.msg || null,
        errors: req.query.err ? [req.query.err] : []
      });
    } catch (err) {
      return res.status(500).send(`Napaka pri odpiranju NIVO4 vnosa: ${err.message}`);
    }
  });

  router.get('/vnos/:id', async (req, res) => {
    try {
      const data = await loadNivo4FormData(req.params.id, req.session?.user);
      return res.render('moduli/nivo4Vnos', {
        title: `NIVO4 — Urejanje [${req.params.id}]`,
        ...data,
        message: req.query.msg || null,
        errors: req.query.err ? [req.query.err] : []
      });
    } catch (err) {
      return res.status(500).send(`Napaka pri branju NIVO4 [${req.params.id}]: ${err.message}`);
    }
  });

  router.post('/vnos/save', async (req, res) => {
    try {
      const result = await saveNivo4WithRules(req.body, req.session?.user);
      if (!result.ok) {
        const data = await loadNivo4FormData(req.body._isEdit === '1' ? req.body.NIVO4_ID : null, req.session?.user);
        return res.status(400).render('moduli/nivo4Vnos', {
          title: 'NIVO4 — Kompleksni vnos',
          ...data,
          article: { ...data.article, ...req.body },
          message: null,
          errors: result.errors
        });
      }
      return res.redirect(
        `/moduli/nivo4/vnos/${result.nivo4Id}?msg=${encodeURIComponent(
          `Artikel NIVO4 [${result.nivo4Id}] je uspešno shranjen.`
        )}`
      );
    } catch (err) {
      return res.redirect(
        `/moduli/nivo4/vnos${req.body.NIVO4_ID && req.body._isEdit === '1' ? '/' + encodeURIComponent(req.body.NIVO4_ID) : ''}?err=${encodeURIComponent(err.message)}`
      );
    }
  });

  return router;
}

module.exports = { createNivo4ModuleRoutes };
