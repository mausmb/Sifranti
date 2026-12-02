'use strict';

const express = require('express');
const { loadNivo4FormData, saveNivo4WithRules } = require('./nivo4ModuleService');

function createNivo4ModuleRoutes() {
  const router = express.Router();

  router.get('/', (_req, res) => res.redirect('/moduli/nivo4/vnos'));

  router.get('/vnos', async (req, res) => {
    try {
      const data = await loadNivo4FormData(null);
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
      const data = await loadNivo4FormData(req.params.id);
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
        const data = await loadNivo4FormData(req.body.NIVO4_ID || null);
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
        `/moduli/nivo4/vnos${req.body.NIVO4_ID ? '/' + encodeURIComponent(req.body.NIVO4_ID) : ''}?err=${encodeURIComponent(err.message)}`
      );
    }
  });

  return router;
}

module.exports = { createNivo4ModuleRoutes };
