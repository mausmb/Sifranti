'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const likvidacijaService = require('./likvidacijaService');

function sendCsvWin1250(res, { filename, columns, rows }) {
  if (rosSkupni.exportService && typeof rosSkupni.exportService.sendCsv === 'function') {
    return rosSkupni.exportService.sendCsv(res, { filename, columns, rows });
  }
  if (rosSkupni.exportService && typeof rosSkupni.exportService.buildCsvWin1250Buffer === 'function') {
    const arrayRows = rows.map((r) => columns.map((col) => r[col] ?? ''));
    const buf = rosSkupni.exportService.buildCsvWin1250Buffer({ headers: columns, rows: arrayRows, separator: ';' });
    res.setHeader('Content-Type', 'text/csv; charset=windows-1250');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buf);
  }
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [columns.join(';'), ...rows.map((r) => columns.map((c) => esc(r[c])).join(';'))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
}

function createLikvidacijaRoutes() {
  const router = express.Router();

  // Preusmeritev korena /moduli/likvidacija -> /moduli/likvidacija/vzorci
  router.get('/', (_req, res) => res.redirect('/moduli/likvidacija/vzorci'));

  // 1. Pregled in urejanje vzorcev likvidacije (GASTRO.VZORCI)
  router.get('/vzorci', async (req, res, next) => {
    try {
      const projektId = String(req.query.projektId ?? '1').trim() || '1';
      const q = String(req.query.q || '').trim();
      const rows = await likvidacijaService.listVzorci({ projektId, q, limit: 2000 });

      res.render('moduli/likvidacija/vzorciIndex', {
        title: 'Likvidacija — Vzorci knjiženja',
        projektId,
        q,
        rows,
        projektOptions: likvidacijaService.PROJEKT_OPTIONS,
        predznakOptions: likvidacijaService.PREDZNAK_OPTIONS,
        brdoOptions: likvidacijaService.BRDO_OPTIONS,
        todayIso: likvidacijaService.formatIsoDate(new Date()),
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Izvoz v CSV (EE8MSWIN1250)
  router.get('/vzorci/export.csv', async (req, res, next) => {
    try {
      const projektId = String(req.query.projektId ?? '1').trim() || '1';
      const q = String(req.query.q || '').trim();
      const rows = await likvidacijaService.listVzorci({ projektId, q, limit: 5000 });

      const columns = [
        'VZOREC_AI',
        'VZOREC_ID',
        'PROJEKT_ID',
        'KLJUC1_ID',
        'KLJUC1_NAZIV',
        'KLJUC2_ID',
        'KLJUC2_NAZIV',
        'KLJUC3_ID',
        'KLJUC3_NAZIV',
        'DO_KLJUC3_ID',
        'DO_KLJUC3_NAZIV',
        'BESEDILO1',
        'OPIS_VZORCA',
        'KONTO_ID',
        'KONTO_NAZIV',
        'KONTO_PREDZNAK',
        'KONTO_BRDO',
        'PKONTO_ID',
        'PKONTO_NAZIV',
        'PKONTO_PREDZNAK',
        'PKONTO_BRDO',
        'STATUS',
        'DATUM'
      ];

      const mapped = rows.map((r) => ({
        VZOREC_AI: r.VZOREC_AI ?? '',
        VZOREC_ID: r.VZOREC_ID ?? '',
        PROJEKT_ID: r.PROJEKT_ID ?? '',
        KLJUC1_ID: r.KLJUC1_ID ?? '',
        KLJUC1_NAZIV: r.KLJUC1_NAZIV || '',
        KLJUC2_ID: r.KLJUC2_ID ?? '',
        KLJUC2_NAZIV: r.KLJUC2_NAZIV || '',
        KLJUC3_ID: r.KLJUC3_ID ?? '',
        KLJUC3_NAZIV: r.KLJUC3_NAZIV || '',
        DO_KLJUC3_ID: r.DO_KLJUC3_ID ?? '',
        DO_KLJUC3_NAZIV: r.DO_KLJUC3_NAZIV || '',
        BESEDILO1: r.BESEDILO1 || '',
        OPIS_VZORCA: r.OPIS_VZORCA || '',
        KONTO_ID: r.KONTO_ID || '',
        KONTO_NAZIV: r.KONTO_NAZIV || '',
        KONTO_PREDZNAK: r.KONTO_PREDZNAK || '+',
        KONTO_BRDO: r.KONTO_BRDO || 'D',
        PKONTO_ID: r.PKONTO_ID || '',
        PKONTO_NAZIV: r.PKONTO_NAZIV || '',
        PKONTO_PREDZNAK: r.PKONTO_PREDZNAK || '-',
        PKONTO_BRDO: r.PKONTO_BRDO || 'B',
        STATUS: r.STATUS ?? 1,
        DATUM: r.DATUM_SLO || ''
      }));

      return sendCsvWin1250(res, {
        filename: `likvidacija_vzorci_p${projektId}.csv`,
        columns,
        rows: mapped
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Shrani vzorec (nov ali urejanje obstoječega)
  router.post('/vzorci/save', async (req, res, next) => {
    try {
      const projektBack = String(req.body.PROJEKT_ID ?? req.body._filterProjektId ?? '1').trim() || '1';
      const out = await likvidacijaService.saveVzorec(req.body, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(projektBack)}&err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(out.projektId)}&msg=${encodeURIComponent(`Vzorec [${out.vzorecAi}] je uspešno shranjen.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 4. Kopiraj vzorec (port DataVzorci.kopi_vorec)
  router.post('/vzorci/copy', async (req, res, next) => {
    try {
      const projektBack = String(req.body.projektId ?? '1').trim() || '1';
      const out = await likvidacijaService.copyVzorec(req.body.VZOREC_AI, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(projektBack)}&err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(out.projektId)}&msg=${encodeURIComponent(`Vzorec je kopiran v nov zapis [${out.vzorecAi}].`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 5. Izbriši vzorec
  router.post('/vzorci/delete', async (req, res, next) => {
    try {
      const projektBack = String(req.body.projektId ?? '1').trim() || '1';
      const out = await likvidacijaService.deleteVzorec(req.body.VZOREC_AI, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(projektBack)}&err=${encodeURIComponent(out.errors.join(' '))}`
        );
      }
      return res.redirect(
        `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(out.projektId)}&msg=${encodeURIComponent(`Vzorec [${req.body.VZOREC_AI}] je izbrisan.`)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 6. Kontrola prekrivanja ključev (port FormVzorci.btnKontrolaClick)
  router.post('/vzorci/kontrola', async (req, res, next) => {
    try {
      const projektId = String(req.body.projektId ?? req.query.projektId ?? '1').trim() || '1';
      const resCheck = await likvidacijaService.checkVzorciOverlaps(projektId);
      const paramKey = resCheck.ok ? 'msg' : 'err';
      return res.redirect(
        `/moduli/likvidacija/vzorci?projektId=${encodeURIComponent(projektId)}&${paramKey}=${encodeURIComponent(resCheck.message)}`
      );
    } catch (err) {
      next(err);
    }
  });

  // 7. F2 Lookup API za Ključ 1 (TIPPARTNER >= 9 iz DBRECEPC)
  router.get('/api/lookup/tip-partner', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const vzorciOnly = req.query.all !== '1';
      const items = await likvidacijaService.searchTipPartnerLookup(q, { vzorciOnly });
      res.json({ ok: true, items });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message, items: [] });
    }
  });

  // 8. F2 Lookup API za Ključ 2 (VRSTA_PROMETA za SKUPINA_PROMETA_ID = 10 iz GASTRO)
  router.get('/api/lookup/vrsta-prometa', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const items = await likvidacijaService.searchVrstaPrometaLookup(q, { skupinaId: 10 });
      res.json({ ok: true, items });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message, items: [] });
    }
  });

  return router;
}

module.exports = { createLikvidacijaRoutes };
