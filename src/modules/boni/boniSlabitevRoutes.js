'use strict';

const express = require('express');
const rosSkupni = require('@ros/skupni');
const boniSlabitevService = require('./boniSlabitevService');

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

function normalizeTab(tab) {
  const t = String(tab || 'saldo').trim().toLowerCase();
  return ['saldo', 'stanje', 'zgodovina', 'simulacija'].includes(t) ? t : 'saldo';
}

function createBoniSlabitevRoutes() {
  const router = express.Router();

  // 1. Analitični pregled (Saldo, Obdelani/Stanje, Zgodovina, Simulacija)
  router.get('/', async (req, res, next) => {
    try {
      const activeTab = normalizeTab(req.query.tab);
      const datumOd = String(req.query.datumOd || '').trim();
      const datumDo = String(req.query.datumDo || '').trim();
      const procent = String(req.query.procent || '90').trim() || '90';

      const overview = await boniSlabitevService.loadSlabitevOverview({ datumOd, datumDo, procent });
      let simulation = null;
      if (activeTab === 'simulacija' && overview.ok) {
        const simRes = await boniSlabitevService.runSlabitevSimulation(
          {
            datumOd: overview.filters.datumOd,
            datumDo: overview.filters.datumDo,
            procent: overview.filters.procent
          },
          req.session?.user
        );
        if (simRes.ok) simulation = simRes.simulation;
      }

      const combinedErr = [String(req.query.err || ''), ...overview.errors].filter(Boolean).join(' ');

      res.render('moduli/boni/slabitevIndex', {
        title: 'Boni — Slabitev darilnih in vrednostnih bonov',
        activeTab,
        ...overview,
        simulation,
        msg: String(req.query.msg || ''),
        err: combinedErr
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Zagon simulacije slabitve (btnSimulacijaClick + revizijski izpis + KRONOLOGIJA)
  router.post('/simulacija', async (req, res, next) => {
    try {
      const datumOd = String(req.body.datumOd || '').trim();
      const datumDo = String(req.body.datumDo || '').trim();
      const procent = String(req.body.procent || '90').trim() || '90';

      const overview = await boniSlabitevService.loadSlabitevOverview({ datumOd, datumDo, procent });
      if (!overview.ok) {
        return res.render('moduli/boni/slabitevIndex', {
          title: 'Boni — Slabitev darilnih in vrednostnih bonov',
          activeTab: 'simulacija',
          ...overview,
          simulation: null,
          msg: '',
          err: overview.errors.join(' ')
        });
      }

      const simRes = await boniSlabitevService.runSlabitevSimulation(
        {
          datumOd: overview.filters.datumOd,
          datumDo: overview.filters.datumDo,
          procent: overview.filters.procent
        },
        req.session?.user
      );

      res.render('moduli/boni/slabitevIndex', {
        title: 'Boni — Slabitev darilnih in vrednostnih bonov',
        activeTab: 'simulacija',
        ...overview,
        simulation: simRes.ok ? simRes.simulation : null,
        msg: simRes.ok ? 'Simulacija slabitve je izračunana in zabeležena v kronologijo.' : '',
        err: simRes.ok ? '' : simRes.errors.join(' ')
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Dejanska izvedba slabitve (btnUpdateClick: UPDATE BONI ... WHERE SDATUM IS NULL AND STATUS = 'I')
  router.post('/izvedi', async (req, res, next) => {
    try {
      const datumOd = String(req.body.datumOd || '').trim();
      const datumDo = String(req.body.datumDo || '').trim();
      const procent = String(req.body.procent || '90').trim() || '90';

      const out = await boniSlabitevService.executeSlabitev({ datumOd, datumDo, procent }, req.session?.user);
      const qs = new URLSearchParams({
        datumOd: out.datumOdIso || datumOd,
        datumDo: out.datumDoIso || datumDo,
        procent: String(out.procent || procent),
        tab: 'stanje'
      });

      if (!out.ok) {
        qs.set('err', out.errors.join(' '));
        return res.redirect(`/moduli/boni-slabitev?${qs.toString()}`);
      }

      qs.set(
        'msg',
        `Slabitev bonov (${out.datumOdSlo} – ${out.datumDoSlo}, faktor ${out.faktor}) je izvedena. Število posodobljenih zapisov: ${out.rowsAffected}.`
      );
      return res.redirect(`/moduli/boni-slabitev?${qs.toString()}`);
    } catch (err) {
      next(err);
    }
  });

  // 4. Izvoz analitike / zgodovine / simulacije v CSV (EE8MSWIN1250)
  router.get('/export.csv', async (req, res, next) => {
    try {
      const activeTab = normalizeTab(req.query.tab || 'zgodovina');
      const datumOd = String(req.query.datumOd || '').trim();
      const datumDo = String(req.query.datumDo || '').trim();
      const procent = String(req.query.procent || '90').trim() || '90';

      const overview = await boniSlabitevService.loadSlabitevOverview({ datumOd, datumDo, procent });
      const odStr = overview.filters.datumOd || 'od';
      const doStr = overview.filters.datumDo || 'do';

      if (activeTab === 'saldo') {
        const columns = ['OBDOBJE_OD', 'OBDOBJE_DO', 'PROCENT', 'FAKTOR', 'ST_BONOV', 'SALDO', 'SALDO_FAKTOR', 'RAZLIKA', 'ST_NEOBDELANIH', 'SALDO_NEOBDELANIH'];
        const rows = [{
          OBDOBJE_OD: overview.filters.datumOdSlo || odStr,
          OBDOBJE_DO: overview.filters.datumDoSlo || doStr,
          PROCENT: overview.filters.procent,
          FAKTOR: overview.filters.faktor,
          ST_BONOV: overview.saldo.stBonov,
          SALDO: overview.saldo.saldo.toFixed(2),
          SALDO_FAKTOR: overview.saldo.saldoFaktor.toFixed(2),
          RAZLIKA: overview.saldo.razlika.toFixed(2),
          ST_NEOBDELANIH: overview.saldo.stNeobdelanih,
          SALDO_NEOBDELANIH: overview.saldo.saldoNeobdelanih.toFixed(2)
        }];
        return sendCsvWin1250(res, { filename: `boni_slabitev_saldo_${odStr}_${doStr}.csv`, columns, rows });
      }

      if (activeTab === 'stanje') {
        const columns = ['OBDOBJE_OD', 'OBDOBJE_DO', 'ST_OBDELANIH', 'SALDO_ORIGINAL', 'SSALDO', 'RAZLIKA_OBDELANIH'];
        const rows = [{
          OBDOBJE_OD: overview.filters.datumOdSlo || odStr,
          OBDOBJE_DO: overview.filters.datumDoSlo || doStr,
          ST_OBDELANIH: overview.stanje.stObdelanih,
          SALDO_ORIGINAL: overview.stanje.saldoOriginal.toFixed(2),
          SSALDO: overview.stanje.ssaldo.toFixed(2),
          RAZLIKA_OBDELANIH: overview.stanje.razlikaObdelanih.toFixed(2)
        }];
        return sendCsvWin1250(res, { filename: `boni_slabitev_obdelani_${odStr}_${doStr}.csv`, columns, rows });
      }

      if (activeTab === 'simulacija' && overview.ok) {
        const simRes = await boniSlabitevService.runSlabitevSimulation(
          {
            datumOd: overview.filters.datumOd,
            datumDo: overview.filters.datumDo,
            procent: overview.filters.procent
          },
          req.session?.user
        );
        const s = simRes.simulation || {};
        const columns = [
          'DATUM_SIMULACIJE',
          'OBDOBJE_OD',
          'OBDOBJE_DO',
          'PROCENT',
          'FAKTOR',
          'SALDO_PREJ',
          'SLABITEV_PREJ',
          'SALDO_NOVI',
          'SALDO_FAKTOR_NOVI',
          'RAZLIKA_NOVI',
          'SIM_RAZLIKA_PREJ_NOVI',
          'OSNOVA_ZA_DAVEK',
          'SDATUM',
          'SPROCENT'
        ];
        const rows = [{
          DATUM_SIMULACIJE: s.datumSimulacijeSlo || '',
          OBDOBJE_OD: s.datumOdSlo || '',
          OBDOBJE_DO: s.datumDoSlo || '',
          PROCENT: s.procent ?? '',
          FAKTOR: s.faktor ?? '',
          SALDO_PREJ: Number(s.saldoprej || 0).toFixed(2),
          SLABITEV_PREJ: Number(s.slabitevprej || 0).toFixed(2),
          SALDO_NOVI: Number(s.saldonovi || 0).toFixed(2),
          SALDO_FAKTOR_NOVI: Number(s.saldofaktornovi || 0).toFixed(2),
          RAZLIKA_NOVI: Number(s.razlikanovi || 0).toFixed(2),
          SIM_RAZLIKA_PREJ_NOVI: Number(s.simNoviStari || 0).toFixed(2),
          OSNOVA_ZA_DAVEK: Number(s.razlikaOsnovaZaDavek || 0).toFixed(2),
          SDATUM: s.sDatumSlo || '',
          SPROCENT: s.sProcent ?? ''
        }];
        return sendCsvWin1250(res, { filename: `boni_slabitev_simulacija_${odStr}_${doStr}.csv`, columns, rows });
      }

      // Privzeto: Zgodovina slabitev
      const columns = ['SDATUM', 'SPROCENT', 'SPROCENT_PCT', 'SDATUMTIME', 'ST_BONOV', 'SALDO_ORIGINAL', 'SSALDO', 'RAZLIKA'];
      const rows = (overview.zgodovina || []).map((z) => ({
        SDATUM: z.SDATUM_SLO || '',
        SPROCENT: z.SPROCENT ?? '',
        SPROCENT_PCT: z.SPROCENT_PCT !== null ? `${z.SPROCENT_PCT.toFixed(2)}%` : '',
        SDATUMTIME: z.SDATUMTIME_SLO || '',
        ST_BONOV: z.ST_BONOV,
        SALDO_ORIGINAL: z.SALDO_ORIGINAL.toFixed(2),
        SSALDO: z.SSALDO.toFixed(2),
        RAZLIKA: z.RAZLIKA.toFixed(2)
      }));
      return sendCsvWin1250(res, { filename: `boni_slabitev_zgodovina_${odStr}_${doStr}.csv`, columns, rows });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createBoniSlabitevRoutes };
