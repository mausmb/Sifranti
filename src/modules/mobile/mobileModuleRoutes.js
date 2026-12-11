'use strict';

const express = require('express');
const { iniService } = require('@ros/core');
const rosSkupni = require('@ros/skupni');
const mobileService = require('./mobileModuleService');

/**
 * Pošlje CSV datoteko v kodni tabeli Windows-1250 (EE8MSWIN1250) prek @ros/skupni exportService.
 * Podpira tako `exportService.sendCsv` kot `exportService.buildCsvWin1250Buffer`.
 */
function sendWin1250Csv(res, { filename, headers, rows }) {
  const safeName = String(filename || 'izvoz.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectRows = rows.map((r) => {
    if (Array.isArray(r)) {
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = r[idx] ?? ''; });
      return obj;
    }
    return r;
  });
  const arrayRows = rows.map((r) => (Array.isArray(r) ? r : headers.map((h) => r?.[h] ?? '')));

  if (rosSkupni.exportService && typeof rosSkupni.exportService.sendCsv === 'function') {
    return rosSkupni.exportService.sendCsv(res, {
      filename: safeName,
      columns: headers,
      headers,
      rows: objectRows
    });
  }

  if (rosSkupni.exportService && typeof rosSkupni.exportService.buildCsvWin1250Buffer === 'function') {
    const buf = rosSkupni.exportService.buildCsvWin1250Buffer({
      headers,
      rows: arrayRows,
      separator: ';'
    });
    res.setHeader('Content-Type', 'text/csv; charset=windows-1250');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    return res.send(buf);
  }

  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(';'), ...arrayRows.map((arr) => arr.map(esc).join(';'))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  return res.send(csv);
}

function buildQuerySuffix(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function createMobileModuleRoutes() {
  const router = express.Router();

  router.get('/', (_req, res) => res.redirect('/moduli/mobile/prodajna-mesta'));

  // =========================================================================
  // 1. PRODAJNA MESTA + MIZE + MOBINI JSON (/moduli/mobile/prodajna-mesta)
  // =========================================================================

  router.get('/prodajna-mesta', async (req, res, next) => {
    try {
      const iniFirma = String(iniService.getParams()?.firma || '').trim();
      const firma = req.query.firma !== undefined ? String(req.query.firma).trim() : '';
      const q = String(req.query.q || '').trim();
      const mobiniQ = String(req.query.mobiniQ || '').trim();
      const mobiniNotIn = req.query.mobiniNotIn === '1';
      const viewMode = req.query.view === 'matrika' ? 'matrika' : 'seznam';
      const isNew = req.query.isNew === '1';
      const hasDeviceParam = req.query.napravaMobini !== undefined && String(req.query.napravaMobini).trim() !== '';
      const napravaMobiniId = hasDeviceParam ? Number(req.query.napravaMobini) : null;
      const hasSetupParam = req.query.setupId !== undefined && String(req.query.setupId).trim() !== '';
      const requestedSetupId = hasSetupParam ? Number(req.query.setupId) : null;

      const setups = await mobileService.listMobileSetups({
        firma,
        q,
        mobiniQ,
        mobiniNotIn,
        limit: 500
      });

      let deviceMobini = null;
      if (hasDeviceParam && Number.isFinite(napravaMobiniId) && napravaMobiniId >= 0) {
        deviceMobini = await mobileService.getMobileDeviceForMobini(napravaMobiniId);
      }

      let activeSetup = null;
      let mize = [];
      let nextMizaOd = 1;
      let nextMizaDo = 10;

      if (isNew) {
        const nextId = await mobileService.getNextMobileSetupId();
        activeSetup = {
          ...mobileService.createDefaultMobileSetup(firma || iniFirma),
          MOBILE_SETUP_ID: nextId,
          MOBINI_ITEMS: []
        };
      } else if (!deviceMobini) {
        const targetId = (hasSetupParam && Number.isFinite(requestedSetupId) && requestedSetupId >= 0)
          ? requestedSetupId
          : (setups.length > 0 ? Number(setups[0].MOBILE_SETUP_ID) : null);
        if (targetId !== null && Number.isFinite(targetId) && targetId >= 0) {
          activeSetup = await mobileService.getMobileSetupById(targetId);
          // Če zahtevan setupId ne obstaja, prikaži prvega iz seznama, da spodnji panel nikoli ne ostane prazen
          if (!activeSetup && setups.length > 0) {
            activeSetup = await mobileService.getMobileSetupById(Number(setups[0].MOBILE_SETUP_ID));
          }
          if (activeSetup) {
            mize = await mobileService.listSetupMize(activeSetup.MOBILE_SETUP_ID);
            const maxZap = mize.reduce((acc, m) => Math.max(acc, Number(m.ZAP || 0)), 0);
            nextMizaOd = maxZap + 1;
            nextMizaDo = maxZap + 10;
          }
        }
      }

      const activeTab = ['setup', 'mize', 'mobini'].includes(String(req.query.tab || ''))
        ? String(req.query.tab)
        : (deviceMobini ? 'mobini' : 'setup');

      const matrixRows = viewMode === 'matrika'
        ? await mobileService.buildMobiniMatrix({ firma })
        : [];

      res.render('moduli/mobile/prodajnaMesta', {
        title: deviceMobini
          ? `Mobile — MOBINI naprave [${deviceMobini.MOBILE_ID}] ${deviceMobini.NAZIV || ''}`
          : 'Mobile — Prodajna mesta, Mize & MOBINI',
        viewMode,
        activeTab,
        isNew,
        filters: { firma, q, mobiniQ, mobiniNotIn },
        setups,
        activeSetup,
        mize,
        nextMizaOd,
        nextMizaDo,
        deviceMobini,
        matrixRows,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/prodajna-mesta/export.csv', async (req, res, next) => {
    try {
      const firma = String(req.query.firma || '').trim();
      const q = String(req.query.q || '').trim();
      const mobiniQ = String(req.query.mobiniQ || '').trim();
      const mobiniNotIn = req.query.mobiniNotIn === '1';

      const setups = await mobileService.listMobileSetups({ firma, q, mobiniQ, mobiniNotIn, limit: 5000 });
      const headers = [
        'MOBILE_SETUP_ID',
        'NAZIV',
        'FIRMA',
        'TOCILNICA_ID',
        'TOCILNICA_NAZIV',
        'KUHINJA_ID',
        'TIPKE_POS_ID',
        'FISKALIZACIJA',
        'F_POS_ID',
        'F_POSLOVNI_PROSTOR_ID',
        'DAVCNA_ZAFURS',
        'NAZIVPRODAJNEGAMESTA',
        'MIZE_CNT',
        'MOBINI_CNT'
      ];
      return sendWin1250Csv(res, {
        filename: `mobile_prodajna_mesta_${mobileService.formatIsoDate(new Date())}.csv`,
        headers,
        rows: setups
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/prodajna-mesta/mobini-matrix.csv', async (req, res, next) => {
    try {
      const firma = String(req.query.firma || '').trim();
      const matrixRows = await mobileService.buildMobiniMatrix({ firma });
      const headers = [
        'MOBILE_SETUP_ID',
        'NAZIV',
        'TOCILNICA_ID',
        'FIRMA',
        'MOBINI_NAZIV',
        'MOBINI_VREDNOST',
        'MOBINI_OPIS'
      ];
      return sendWin1250Csv(res, {
        filename: `Mobile_MobIni_ProdajnaMesta_${mobileService.formatIsoDate(new Date())}.csv`,
        headers,
        rows: matrixRows
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/save', async (req, res, next) => {
    try {
      const out = await mobileService.saveMobileSetup(req.body, req.session?.user);
      const firma = String(req.body._filterFirma || '').trim();
      if (!out.ok) {
        const hasOrig = req.body._origSetupId !== undefined && String(req.body._origSetupId).trim() !== '';
        const origId = hasOrig ? Number(req.body._origSetupId) : null;
        return res.redirect(
          '/moduli/mobile/prodajna-mesta' +
          buildQuerySuffix({
            firma,
            setupId: origId !== null && origId >= 0 ? origId : undefined,
            isNew: origId !== null && origId >= 0 ? undefined : '1',
            tab: 'setup',
            err: out.errors.join(' ')
          })
        );
      }
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          firma,
          setupId: out.setupId,
          tab: 'setup',
          msg: `Prodajno mesto [${out.setupId}] je shranjeno.`
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/:setupId/delete', async (req, res, next) => {
    try {
      const out = await mobileService.deleteMobileSetup(req.params.setupId, req.session?.user);
      if (!out.ok) {
        return res.redirect(
          '/moduli/mobile/prodajna-mesta' +
          buildQuerySuffix({ setupId: req.params.setupId, err: out.errors.join(' ') })
        );
      }
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({ msg: `Prodajno mesto [${req.params.setupId}] je izbrisano.` })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/:setupId/mize/save', async (req, res, next) => {
    try {
      const out = await mobileService.saveSingleMiza(req.params.setupId, req.body, req.session?.user);
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          setupId: req.params.setupId,
          tab: 'mize',
          msg: out.ok ? 'Miza je shranjena.' : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/:setupId/mize/delete', async (req, res, next) => {
    try {
      const out = await mobileService.deleteSingleMiza(req.params.setupId, req.body, req.session?.user);
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          setupId: req.params.setupId,
          tab: 'mize',
          msg: out.ok ? 'Miza je izbrisana.' : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/:setupId/mize/batch-create', async (req, res, next) => {
    try {
      const out = await mobileService.batchCreateMize(req.params.setupId, req.body, req.session?.user);
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          setupId: req.params.setupId,
          tab: 'mize',
          msg: out.ok ? `Uspešno kreiranih ${out.created} miz.` : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/:setupId/mize/renumber', async (req, res, next) => {
    try {
      const out = await mobileService.renumberSetupMize(req.params.setupId, req.session?.user);
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          setupId: req.params.setupId,
          tab: 'mize',
          msg: out.ok ? `Zaporedje miz je preštevilčeno (1..${out.count}).` : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // JSON API za takojšnje modalno odpiranje Mobile Ini (brez utripanja / reloada strani)
  router.get('/api/mobini/:targetType/:targetId', async (req, res, next) => {
    try {
      const targetType = req.params.targetType === 'device' ? 'device' : 'setup';
      const targetId = Number(req.params.targetId);
      if (!Number.isFinite(targetId) || targetId < 0) {
        return res.status(400).json({ ok: false, errors: ['Neveljaven ID zapisa.'] });
      }
      if (targetType === 'device') {
        const dev = await mobileService.getMobileDeviceForMobini(targetId);
        if (!dev) return res.status(404).json({ ok: false, errors: [`Naprava [${targetId}] ne obstaja.`] });
        return res.json({
          ok: true,
          targetType: 'device',
          targetId: dev.MOBILE_ID,
          naziv: dev.NAZIV || '',
          subtitle: dev.MOBILE_SETUP_ID !== null && dev.MOBILE_SETUP_ID !== undefined
            ? `Prodajno mesto #${dev.MOBILE_SETUP_ID} ${dev.SETUP_NAZIV || ''}`
            : 'Mobilna naprava (GASTRO.MOBILE)',
          items: dev.MOBINI_ITEMS || [],
          prettyJson: dev.MOBINI_PRETTY || mobileService.formatPrettyMobIniJson(dev.MOBINI)
        });
      }
      const pm = await mobileService.getMobileSetupById(targetId);
      if (!pm) return res.status(404).json({ ok: false, errors: [`Prodajno mesto [${targetId}] ne obstaja.`] });
      return res.json({
        ok: true,
        targetType: 'setup',
        targetId: pm.MOBILE_SETUP_ID,
        naziv: pm.NAZIV || '',
        subtitle: `Točilnica: ${pm.TOCILNICA_ID ?? '—'} · Firma: ${pm.FIRMA || '—'}`,
        items: pm.MOBINI_ITEMS || [],
        prettyJson: pm.MOBINI_PRETTY || mobileService.formatPrettyMobIniJson(pm.MOBINI)
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/:setupId/mobini/save', async (req, res, next) => {
    try {
      const out = await mobileService.saveMobiniForTarget({
        targetType: 'setup',
        targetId: req.params.setupId,
        payload: req.body,
        user: req.session?.user
      });
      if (String(req.headers.accept || '').includes('application/json') || req.body._ajax === '1') {
        return res.status(out.ok ? 200 : 400).json(out);
      }
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          setupId: req.params.setupId,
          tab: 'mobini',
          msg: out.ok ? `MOBINI parametri prodajnega mesta [${req.params.setupId}] so shranjeni (${out.count} ključev).` : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/naprava/:mobileId/mobini/save', async (req, res, next) => {
    try {
      const out = await mobileService.saveMobiniForTarget({
        targetType: 'device',
        targetId: req.params.mobileId,
        payload: req.body,
        user: req.session?.user
      });
      if (String(req.headers.accept || '').includes('application/json') || req.body._ajax === '1') {
        return res.status(out.ok ? 200 : 400).json(out);
      }
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          napravaMobini: req.params.mobileId,
          msg: out.ok ? `MOBINI parametri naprave [${req.params.mobileId}] so shranjeni (${out.count} ključev).` : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/mobini-upsert-key', async (req, res, next) => {
    try {
      const targetType = req.body.targetType === 'device' ? 'device' : 'setup';
      const targetId = Number(req.body.targetId || 0);
      const firma = String(req.body.firma || '').trim();
      const out = await mobileService.saveSingleMobiniKeyForTarget({
        targetType,
        targetId,
        origNaziv: req.body.origNaziv,
        naziv: req.body.naziv,
        vrednost: req.body.vrednost,
        opis: req.body.opis,
        user: req.session?.user
      });

      const wantsJson =
        String(req.headers.accept || '').includes('application/json') ||
        req.body._ajax === '1';
      if (wantsJson) {
        return res.status(out.ok ? 200 : 400).json(out);
      }

      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          view: 'matrika',
          firma,
          msg: out.ok ? `Shranjen MOBINI ključ "${req.body.naziv}" v JSON na PM [${targetId}].` : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/prodajna-mesta/mobini-delete-key', async (req, res, next) => {
    try {
      const firma = String(req.body.firma || '').trim();
      const out = await mobileService.batchDeleteMobiniKey({
        keyName: req.body.keyName,
        firma,
        user: req.session?.user
      });
      return res.redirect(
        '/moduli/mobile/prodajna-mesta' +
        buildQuerySuffix({
          view: 'matrika',
          firma,
          msg: out.ok
            ? `Ključ "${out.keyName}" je bil odstranjen (${out.removedEntries} vnosov na ${out.updatedSetups} prodajnih mestih).`
            : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // 2. HITRE TIPKE (/moduli/mobile/hitre-tipke)
  // =========================================================================

  router.get('/hitre-tipke', async (req, res, next) => {
    try {
      const state = await mobileService.loadHitreTipkeState({
        strmId: req.query.strmId,
        skupinaId: req.query.skupinaId || 1,
        grid: req.query.grid || '',
        onlyMobile: req.query.onlyMobile === '1'
      });

      res.render('moduli/mobile/hitreTipke', {
        title: `Mobile — Hitre tipke${state.strmId ? ` (STRM ${state.strmId})` : ''}`,
        ...state,
        selectedTipkaId: Number(req.query.tipkaId || 0),
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/hitre-tipke/export.csv', async (req, res, next) => {
    try {
      const state = await mobileService.loadHitreTipkeState({
        strmId: req.query.strmId,
        skupinaId: 1,
        onlyMobile: req.query.onlyMobile === '1'
      });
      const headers = [
        'STRM_ID',
        'SKUPINA_ID',
        'TIPKA_ID',
        'NAZIV',
        'NIVO4_ID',
        'NIVO4_NAZIV',
        'ENOTA_PRODAJE',
        'BARVA',
        'COLOR_HEX',
        'MOBILE',
        'DODATEK_ID'
      ];
      return sendWin1250Csv(res, {
        filename: `hitre_tipke_strm_${state.strmId || 0}.csv`,
        headers,
        rows: state.allRows
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/hitre-tipke/save', async (req, res, next) => {
    try {
      const out = await mobileService.saveHitraTipka(req.body, req.session?.user);
      const grid = String(req.body._grid || '').trim();
      const onlyMobile = req.body._onlyMobile === '1' ? '1' : undefined;
      if (!out.ok) {
        return res.redirect(
          '/moduli/mobile/hitre-tipke' +
          buildQuerySuffix({
            strmId: req.body.STRM_ID,
            skupinaId: req.body.SKUPINA_ID || 1,
            grid,
            onlyMobile,
            err: out.errors.join(' ')
          })
        );
      }
      return res.redirect(
        '/moduli/mobile/hitre-tipke' +
        buildQuerySuffix({
          strmId: out.strmId,
          skupinaId: out.skupinaId,
          tipkaId: out.tipkaId,
          grid,
          onlyMobile,
          msg: `Hitra tipka [${out.tipkaId}] v skupini [${out.skupinaId}] je shranjena.`
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/hitre-tipke/delete', async (req, res, next) => {
    try {
      const strmId = Number(req.body.STRM_ID || 0);
      const tipkaId = Number(req.body.TIPKA_ID || 0);
      const skupinaId = Number(req.body.SKUPINA_ID || 1);
      const grid = String(req.body._grid || '').trim();
      const onlyMobile = req.body._onlyMobile === '1' ? '1' : undefined;

      const out = await mobileService.deleteHitraTipka({
        strmId,
        tipkaId,
        user: req.session?.user
      });

      return res.redirect(
        '/moduli/mobile/hitre-tipke' +
        buildQuerySuffix({
          strmId,
          skupinaId,
          grid,
          onlyMobile,
          msg: out.ok ? `Hitra tipka [${tipkaId}] je izbrisana.` : undefined,
          err: out.ok ? undefined : out.errors.join(' ')
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // 3. WEB PRINT TEST (/moduli/mobile/web-print)
  // =========================================================================

  router.get('/web-print', async (req, res, next) => {
    try {
      const printers = await mobileService.listPosPrinters();
      const soapUrl = String(req.query.soapUrl || mobileService.getDefaultWebPrinterUrl()).trim();

      res.render('moduli/mobile/webPrint', {
        title: 'Mobile — WEB Print Test (SOAP PosPrinterTestPrint)',
        printers,
        soapUrl,
        defaultSoapUrl: mobileService.getDefaultWebPrinterUrl(),
        testResult: null,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/web-print/test', async (req, res, next) => {
    try {
      const soapUrl = String(req.body.soapUrl || mobileService.getDefaultWebPrinterUrl()).trim();
      const posPrinterId = Number(req.body.POSPRINTER_ID || req.body.posPrinterId || 0);

      const testResult = await mobileService.executeWebPrinterTest({
        posPrinterId,
        soapUrl,
        timeoutMs: 8000,
        user: req.session?.user
      });

      if (req.headers.accept && req.headers.accept.includes('application/json')) {
        return res.json(testResult);
      }

      const printers = await mobileService.listPosPrinters();
      res.render('moduli/mobile/webPrint', {
        title: 'Mobile — WEB Print Test (SOAP PosPrinterTestPrint)',
        printers,
        soapUrl,
        defaultSoapUrl: mobileService.getDefaultWebPrinterUrl(),
        testResult,
        msg: testResult.ok ? `Testni izpis za tiskalnik #${posPrinterId} je bil poslan.` : '',
        err: testResult.ok ? '' : (testResult.error || testResult.message || 'Napaka pri klicu SOAP servisa.')
      });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // 4. (DE)AKTIVIRAJ NAPRAVO & VERZIJE APK / EXE (/moduli/mobile/aktivacija)
  // =========================================================================

  router.get('/aktivacija', async (req, res, next) => {
    try {
      const rawMode = String(req.query.mode || 'naprave').trim().toLowerCase();
      const mode = ['naprave', 'apk', 'exe'].includes(rawMode) ? rawMode : 'naprave';
      const defaultFrom = mobileService.formatIsoDate(new Date(Date.now() - 7 * 24 * 3600 * 1000));
      const datumOd = String(req.query.datumOd || defaultFrom).trim() || defaultFrom;

      let devices = [];
      let versionRows = [];

      if (mode === 'naprave') {
        devices = await mobileService.listMobileDevicesForActivation();
      } else {
        const verData = await mobileService.listInstalledVersions({ mode, datumOd });
        versionRows = verData.rows;
      }

      res.render('moduli/mobile/aktivacija', {
        title: mode === 'apk'
          ? 'Mobile — Verzije APK (Android)'
          : (mode === 'exe' ? 'Mobile — Verzije EXE (Windows)' : 'Mobile — (De)aktiviraj napravo'),
        mode,
        datumOd,
        devices,
        versionRows,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/aktivacija/toggle', async (req, res, next) => {
    try {
      const mobileId = Number(req.body.MOBILE_ID || 0);
      const targetState = req.body.targetState ? String(req.body.targetState).trim().toUpperCase() : null;
      const out = await mobileService.toggleMobileDeviceActivity(mobileId, targetState, req.session?.user);

      if (!out.ok) {
        return res.redirect('/moduli/mobile/aktivacija' + buildQuerySuffix({ mode: 'naprave', err: out.errors.join(' ') }));
      }

      const statusLabel = out.newAktivnost === 'A' ? 'AKTIVNA (A)' : 'NEAKTIVNA (N)';
      return res.redirect(
        '/moduli/mobile/aktivacija' +
        buildQuerySuffix({
          mode: 'naprave',
          msg: `Naprava [${out.mobileId}] ${out.naziv} je zdaj ${statusLabel}.`
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/aktivacija/export.csv', async (req, res, next) => {
    try {
      const rawMode = String(req.query.mode || 'naprave').trim().toLowerCase();
      const mode = ['naprave', 'apk', 'exe'].includes(rawMode) ? rawMode : 'naprave';
      const defaultFrom = mobileService.formatIsoDate(new Date(Date.now() - 7 * 24 * 3600 * 1000));
      const datumOd = String(req.query.datumOd || defaultFrom).trim() || defaultFrom;

      if (mode === 'naprave') {
        const devices = await mobileService.listMobileDevicesForActivation();
        const headers = [
          'MOBILE_ID',
          'NAZIV',
          'AKTIVNOST',
          'MOBILE_SETUP_ID',
          'SETUP_NAZIV',
          'POSPRINTER_ID',
          'PRINTER_NAZIV',
          'OPOMBA'
        ];
        return sendWin1250Csv(res, {
          filename: `mobile_naprave_aktivnost_${mobileService.formatIsoDate(new Date())}.csv`,
          headers,
          rows: devices
        });
      }

      const verData = await mobileService.listInstalledVersions({ mode, datumOd });
      const headers = ['OBRAT_ID', 'NAZIV', 'MAID', 'DATUM_URA_SLO', 'OPIS_OPERACIJE'];
      return sendWin1250Csv(res, {
        filename: `mobile_verzije_${mode}_${datumOd}.csv`,
        headers,
        rows: verData.rows
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = {
  createMobileModuleRoutes,
  sendWin1250Csv
};
