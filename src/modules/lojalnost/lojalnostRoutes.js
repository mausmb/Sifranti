'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const lojalnostService = require('./lojalnostService');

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

function buildFilterQuery(source = {}) {
  const params = new URLSearchParams();
  for (const key of ['datumOd', 'tipLojalnosti', 'bonitetniRazred', 'nivoRos', 'q']) {
    const val = String(source[key] ?? source[`_f_${key}`] ?? '').trim();
    if (val) params.set(key, val);
  }
  return params;
}

function createLojalnostRoutes() {
  const router = express.Router();

  // 1. Pregled in urejanje lojalnostne sheme (GASTRO.LOJALNOSTNA_SHEMA)
  router.get('/', async (req, res, next) => {
    try {
      const filters = {
        datumOd: String(req.query.datumOd || '').trim(),
        tipLojalnosti: String(req.query.tipLojalnosti || '').trim(),
        bonitetniRazred: String(req.query.bonitetniRazred || '').trim(),
        nivoRos: String(req.query.nivoRos || '').trim(),
        q: String(req.query.q || '').trim()
      };

      const [rows, dropdowns] = await Promise.all([
        lojalnostService.listLojalnostShema({ ...filters, limit: 2000 }),
        lojalnostService.loadLojalnostDropdowns()
      ]);

      const today = new Date();
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

      res.render('moduli/lojalnost/shemaIndex', {
        title: 'Lojalnost — Lojalnostna shema',
        filters,
        rows,
        dropdowns,
        todayIso: lojalnostService.formatIsoDate(today),
        tomorrowIso: lojalnostService.formatIsoDate(tomorrow),
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Izvoz v CSV (EE8MSWIN1250)
  router.get('/export.csv', async (req, res, next) => {
    try {
      const filters = {
        datumOd: String(req.query.datumOd || '').trim(),
        tipLojalnosti: String(req.query.tipLojalnosti || '').trim(),
        bonitetniRazred: String(req.query.bonitetniRazred || '').trim(),
        nivoRos: String(req.query.nivoRos || '').trim(),
        q: String(req.query.q || '').trim()
      };
      const rows = await lojalnostService.listLojalnostShema({ ...filters, limit: 5000 });

      const columns = [
        'TIP_LOJALNOSTI',
        'TIP_LOJALNOSTI_NAZIV',
        'NIVOROS',
        'SIFRAROS',
        'NAZIV_ROS',
        'BONITETNI_RAZRED',
        'BONITETNI_RAZRED_NAZIV',
        'DATUM_VELJA_OD',
        'DATUM_VELJA_DO',
        'PROCENT_POPUSTA',
        'PROCENT_BONITETE_EDENAR',
        'ZNESEK_ELEMENTA_OD',
        'ZNESEK_ELEMENTA_DO',
        'NAZIV',
        'PODJETJE',
        'PARTNER_NAZIV',
        'DATUM_VNOSA',
        'DATUM_ZADNJE_SPREMEMBE',
        'ODGOVORNA_OSEBA',
        'OSEBA_NAZIV'
      ];

      const mapped = rows.map((r) => ({
        TIP_LOJALNOSTI: r.TIP_LOJALNOSTI,
        TIP_LOJALNOSTI_NAZIV: r.TIP_LOJALNOSTI_NAZIV || '',
        NIVOROS: r.NIVOROS,
        SIFRAROS: r.SIFRAROS,
        NAZIV_ROS: r.NAZIV_ROS || '',
        BONITETNI_RAZRED: r.BONITETNI_RAZRED,
        BONITETNI_RAZRED_NAZIV: r.BONITETNI_RAZRED_NAZIV || '',
        DATUM_VELJA_OD: r.DATUM_VELJA_OD_SLO,
        DATUM_VELJA_DO: r.DATUM_VELJA_DO_SLO,
        PROCENT_POPUSTA: r.PROCENT_POPUSTA.toFixed(2),
        PROCENT_BONITETE_EDENAR: r.PROCENT_BONITETE_EDENAR.toFixed(2),
        ZNESEK_ELEMENTA_OD: r.ZNESEK_ELEMENTA_OD.toFixed(2),
        ZNESEK_ELEMENTA_DO: r.ZNESEK_ELEMENTA_DO.toFixed(2),
        NAZIV: r.NAZIV || '',
        PODJETJE: r.PODJETJE ?? '',
        PARTNER_NAZIV: r.PARTNER_NAZIV || '',
        DATUM_VNOSA: r.DATUM_VNOSA_SLO,
        DATUM_ZADNJE_SPREMEMBE: r.DATUM_ZADNJE_SPREMEMBE_SLO,
        ODGOVORNA_OSEBA: r.ODGOVORNA_OSEBA ?? '',
        OSEBA_NAZIV: r.OSEBA_NAZIV || ''
      }));

      return sendCsvWin1250(res, {
        filename: 'lojalnostna_shema.csv',
        columns,
        rows: mapped
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Shrani vrstico (nov zapis ali urejanje obstoječega)
  router.post('/save', async (req, res, next) => {
    try {
      const qs = buildFilterQuery(req.body);
      const out = await lojalnostService.saveLojalnostRow(req.body, req.session?.user);
      if (!out.ok) {
        qs.set('err', out.errors.join(' '));
        return res.redirect(`/moduli/lojalnost?${qs.toString()}`);
      }
      qs.set('msg', 'Zapis v lojalnostni shemi je uspešno shranjen.');
      return res.redirect(`/moduli/lojalnost?${qs.toString()}`);
    } catch (err) {
      next(err);
    }
  });

  // 4. Izbriši vrstico lojalnostne sheme
  router.post('/delete', async (req, res, next) => {
    try {
      const qs = buildFilterQuery(req.body);
      const out = await lojalnostService.deleteLojalnostRow(req.body, req.session?.user);
      if (!out.ok) {
        qs.set('err', out.errors.join(' '));
        return res.redirect(`/moduli/lojalnost?${qs.toString()}`);
      }
      qs.set('msg', 'Zapis lojalnostne sheme je izbrisan.');
      return res.redirect(`/moduli/lojalnost?${qs.toString()}`);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createLojalnostRoutes };
