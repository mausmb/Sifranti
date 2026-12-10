'use strict';

const express = require('express');
const {
  listRecepture,
  loadRecepturaDetail,
  saveRecepturaGlava,
  saveRecepturaVrstica,
  deleteRecepturaVrstica,
  deleteReceptura,
  copyRecepturaPoFirmah,
  recalculateRecepturaPrices
} = require('./receptureService');

function createReceptureRoutes() {
  const router = express.Router();

  function buildDetailQuery(req) {
    const parts = [];
    if (req.body.showHistory === '1' || req.query.showHistory === '1') parts.push('showHistory=1');
    const strm = req.body.strm || req.query.strm;
    if (strm) parts.push(`strm=${encodeURIComponent(strm)}`);
    return parts.length ? parts.join('&') + '&' : '';
  }

  // Pregled in iskanje receptur (GRECEPT)
  router.get('/', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const data = await listRecepture({ q });
      return res.render('moduli/receptureIndex', {
        title: 'Recepture — Pregled (FormReceptureNovo)',
        q,
        ...data,
        message: req.query.msg || null,
        error: req.query.err || null
      });
    } catch (err) {
      return res.status(500).send(`Napaka pri branju receptur: ${err.message}`);
    }
  });

  // Podrobnost in urejanje recepture (GRECEPT + ARECEPT)
  router.get('/:id', async (req, res) => {
    try {
      const u = req.session?.user;
      const isAdmin = Boolean(u?.isAdmin || u?.isXXL);
      const showHistory = req.query.showHistory === '1';
      const strmZaCene = Number(req.query.strm || 0);
      const vrSearch = String(req.query.vrq || '').trim();

      const data = await loadRecepturaDetail(req.params.id, { showHistory, strmZaCene, vrSearch });
      if (!data) {
        return res.redirect('/moduli/recepture?err=' + encodeURIComponent(`Receptura [${req.params.id}] ne obstaja.`));
      }

      return res.render('moduli/receptureDetail', {
        title: `Receptura [${data.glava.RECEPTURA_ID}] ${data.glava.NAZIV || ''}`,
        ...data,
        isAdmin,
        message: req.query.msg || null,
        error: req.query.err || null
      });
    } catch (err) {
      return res.status(500).send(`Napaka pri branju recepture [${req.params.id}]: ${err.message}`);
    }
  });

  // Shrani glavo recepture (GRECEPT)
  router.post('/:id/glava', async (req, res) => {
    const qs = buildDetailQuery(req);
    try {
      const result = await saveRecepturaGlava(req.params.id, req.body, req.session?.user);
      if (!result.ok) {
        return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(result.error)}`);
      }
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}msg=${encodeURIComponent('Glava recepture je shranjena.')}`);
    } catch (err) {
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(err.message)}`);
    }
  });

  // Dodaj ali uredi vrstico recepture (ARECEPT)
  router.post('/:id/vrstice/save', async (req, res) => {
    const qs = buildDetailQuery(req);
    try {
      const result = await saveRecepturaVrstica(req.params.id, req.body, req.session?.user);
      if (!result.ok) {
        return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(result.error)}`);
      }
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}msg=${encodeURIComponent('Vrstica recepture je uspešno shranjena.')}`);
    } catch (err) {
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(err.message)}`);
    }
  });

  // Briši ali zapri vrstico recepture (ARECEPT)
  router.post('/:id/vrstice/delete', async (req, res) => {
    const qs = buildDetailQuery(req);
    try {
      const result = await deleteRecepturaVrstica(
        req.params.id,
        { nivo4Id: req.body.NIVO4_ID, firma: req.body.FIRMA },
        req.session?.user
      );
      if (!result.ok) {
        return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(result.error)}`);
      }
      const msg =
        result.mode === 'soft_close'
          ? `Vrstica je bila zaklenjena v materialnem — zaprta z VELJA_DO = ${result.closeVeljaDo}.`
          : 'Vrstica recepture je bila izbrisana.';
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}msg=${encodeURIComponent(msg)}`);
    } catch (err) {
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(err.message)}`);
    }
  });

  // Briši celotno recepturo (GRECEPT + ARECEPT)
  router.post('/:id/delete', async (req, res) => {
    try {
      const result = await deleteReceptura(req.params.id, req.session?.user);
      if (!result.ok) {
        return res.redirect(`/moduli/recepture?err=${encodeURIComponent(result.error)}`);
      }
      return res.redirect(`/moduli/recepture?msg=${encodeURIComponent(`Receptura [${req.params.id}] je bila izbrisana.`)}`);
    } catch (err) {
      return res.redirect(`/moduli/recepture?err=${encodeURIComponent(err.message)}`);
    }
  });

  // Kopiranje po firmah / destinacijah (TfrmReceptureNovo.btnKopiVrClick)
  router.post('/:id/po-firmah', async (req, res) => {
    const qs = buildDetailQuery(req);
    const u = req.session?.user;
    if (!(u && (u.isAdmin || u.isXXL))) {
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent('Funkcija "Po firmah" je dovoljena samo skrbnikom (AdminSifrantov / XXL).')}`);
    }
    try {
      const result = await copyRecepturaPoFirmah(req.params.id, u);
      if (!result.ok) {
        return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(result.error)}`);
      }
      return res.redirect(
        `/moduli/recepture/${req.params.id}?${qs}msg=${encodeURIComponent(
          `Kopiranje po destinacijah zaključeno: vstavljenih za ${result.copiedFirms} destinacij, preskočenih (že obstajajo): ${result.skippedFirms}.`
        )}`
      );
    } catch (err) {
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(err.message)}`);
    }
  });

  // Preračun cen iz MATE_NCENE_GL (TfrmReceptureNovo.btnRekalkClick)
  router.post('/:id/preracun', async (req, res) => {
    const qs = buildDetailQuery(req);
    try {
      const result = await recalculateRecepturaPrices(req.params.id, req.body.strm, req.session?.user);
      if (!result.ok) {
        return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(result.error)}`);
      }
      return res.redirect(
        `/moduli/recepture/${req.params.id}?${qs}msg=${encodeURIComponent(
          `Preračun cen se je izvedel nad ${result.rowsAffected} vrsticami.`
        )}`
      );
    } catch (err) {
      return res.redirect(`/moduli/recepture/${req.params.id}?${qs}err=${encodeURIComponent(err.message)}`);
    }
  });

  return router;
}

module.exports = { createReceptureRoutes };
