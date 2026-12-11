'use strict';

const express = require('express');
const kadrisService = require('./kadrisUvozService');

function readFormOptions(body = {}) {
  const separator = String(body.separator || 'semicolon');
  const hasHeader = body.hasHeader === undefined ? true : (body.hasHeader === '1' || body.hasHeader === 'on' || body.hasHeader === true);
  const prepisi = body.prepisi === undefined ? false : (body.prepisi === '1' || body.prepisi === 'on' || body.prepisi === true);
  const encoding = String(body.encoding || 'auto').trim();
  const fileName = String(body.fileName || '').trim();
  const fileBase64 = String(body.fileBase64 || '').trim();
  const csvText = String(body.csvText || '');

  return {
    separator,
    hasHeader,
    prepisi,
    encoding,
    fileName,
    fileBase64,
    csvText
  };
}

function createKadrisUvozRoutes() {
  const router = express.Router();

  // 1. Začetni zaslon Kadris / Uvoz 4. Pot
  router.get('/', async (req, res, next) => {
    try {
      const user = req.session?.user || null;
      const canEdit = kadrisService.canEditKadrisOsebje(user);
      let osebjeCount = 0;
      try {
        const osebje = await kadrisService.listOsebjeForKadris();
        osebjeCount = osebje.length;
      } catch (_) {}

      res.render('moduli/kadris/kadrisIndex', {
        title: 'Kadris — Uvoz osebja (4. Pot)',
        canEdit,
        osebjeCount,
        separatorOptions: kadrisService.SEPARATOR_OPTIONS,
        form: {
          separator: 'semicolon',
          hasHeader: true,
          prepisi: true,
          encoding: 'auto',
          fileName: '',
          fileBase64: '',
          csvText: ''
        },
        diff: null,
        msg: String(req.query.msg || ''),
        err: String(req.query.err || '')
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Predogled in primerjava (Diff + kolizije kartic)
  router.post('/preview', async (req, res, next) => {
    try {
      const user = req.session?.user || null;
      const canEdit = kadrisService.canEditKadrisOsebje(user);
      const form = readFormOptions(req.body);

      if (!form.fileBase64 && !form.csvText.trim()) {
        return res.render('moduli/kadris/kadrisIndex', {
          title: 'Kadris — Uvoz osebja (4. Pot)',
          canEdit,
          osebjeCount: 0,
          separatorOptions: kadrisService.SEPARATOR_OPTIONS,
          form,
          diff: null,
          msg: '',
          err: 'Izberite CSV/TXT datoteko ali prilepite CSV vsebino v polje.'
        });
      }

      const preview = await kadrisService.previewKadrisSync(form);
      // Po uspešnem dekodiranju prikažemo dekodirano besedilo tudi v urejevalniku
      const updatedForm = {
        ...form,
        csvText: preview.parsed.decodedText || form.csvText
      };

      res.render('moduli/kadris/kadrisIndex', {
        title: 'Kadris — Uvoz osebja (4. Pot) — Predogled primerjave',
        canEdit,
        osebjeCount: preview.osebjeCount,
        separatorOptions: kadrisService.SEPARATOR_OPTIONS,
        form: updatedForm,
        diff: preview.diff,
        msg: `Predogled pripravljen: razčlenjenih ${preview.diff.summary.total} vrstic (ujemanj: ${preview.diff.summary.matched}, kolizij kartic: ${preview.diff.summary.collisions}).`,
        err: ''
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Izvedba sinhronizacije v bazo DBRECEPC.OSEBJE (4pot_to_ros | aktivnost_davcna | ros_to_4pot)
  router.post('/apply', async (req, res, next) => {
    try {
      const user = req.session?.user || null;
      const mode = String(req.body.mode || '4pot_to_ros').trim().toLowerCase();
      const form = readFormOptions(req.body);

      // Če uporabnik prek /apply sproži ros_to_4pot, preusmerimo na prenos CP1250 CSV
      if (mode === 'ros_to_4pot') {
        const exported = await kadrisService.exportRosTo4PotCsv(form, user);
        if (!exported.ok) {
          return res.redirect(`/moduli/kadris-uvoz?err=${encodeURIComponent(exported.errors.join(' '))}`);
        }
        const today = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'text/csv; charset=windows-1250');
        res.setHeader('Content-Disposition', `attachment; filename="ros_v_4pot_${today}.csv"`);
        return res.send(exported.buffer);
      }

      if (!kadrisService.canEditKadrisOsebje(user)) {
        return res
          .status(403)
          .send('Dostop zavrnjen: sinhronizacija v šifrant OSEBJE je dovoljena samo skrbnikom (XXL) ali uporabnikom s pravico urejanja šifranta Osebje.');
      }

      const result = await kadrisService.applyKadrisSync({ ...form, mode }, user);
      if (!result.ok) {
        return res.render('moduli/kadris/kadrisIndex', {
          title: 'Kadris — Uvoz osebja (4. Pot)',
          canEdit: true,
          osebjeCount: 0,
          separatorOptions: kadrisService.SEPARATOR_OPTIONS,
          form,
          diff: null,
          msg: '',
          err: result.errors.join(' ')
        });
      }

      const st = result.stats;
      const msg =
        mode === '4pot_to_ros'
          ? `Prenos 4. Pot -> ROS zaključen: posodobljenih kartic ${st.updatedCards}, sproščenih podvojenih kartic ${st.clearedCollisions}.`
          : `Prenos Aktivnost + davčna zaključen: posodobljenih oseb ${st.updatedActivityTax} (deaktiviranih #4P: ${st.deactivatedCount}), dodanih novih oseb ${st.insertedCount}.`;

      res.render('moduli/kadris/kadrisIndex', {
        title: 'Kadris — Uvoz osebja (4. Pot)',
        canEdit: true,
        osebjeCount: result.osebjeCount,
        separatorOptions: kadrisService.SEPARATOR_OPTIONS,
        form: {
          ...form,
          csvText: result.parsed.decodedText || form.csvText
        },
        diff: result.diff,
        msg,
        err: ''
      });
    } catch (err) {
      if (err && err.statusCode === 403) {
        return res.status(403).send(err.message);
      }
      next(err);
    }
  });

  // 4. Izvoz ROS -> 4. Pot (napolni ID16ROS iz DBRECEPC.OSEBJE.KARTICA_ID in vrne CP1250 CSV)
  router.post('/export-4pot', async (req, res, next) => {
    try {
      const user = req.session?.user || null;
      const form = readFormOptions(req.body);
      const exported = await kadrisService.exportRosTo4PotCsv(form, user);
      if (!exported.ok) {
        return res.redirect(`/moduli/kadris-uvoz?err=${encodeURIComponent(exported.errors.join(' '))}`);
      }

      const today = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'text/csv; charset=windows-1250');
      res.setHeader('Content-Disposition', `attachment; filename="ros_v_4pot_${today}.csv"`);
      return res.send(exported.buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createKadrisUvozRoutes };
