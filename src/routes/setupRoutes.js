'use strict';

const express = require('express');
const { localConfig, dbManager } = require('@ros/core');

const router = express.Router();

router.get('/', (req, res) => {
  const cfg = localConfig.loadConfig();
  res.render('setup/index', {
    layout: false,
    title: 'Začetna nastavitev baze — ROS Šifranti',
    cfg,
    statuses: dbManager.getPoolStatus(),
    message: req.query.msg || null,
    error: req.query.err || null
  });
});

router.post('/save', async (req, res) => {
  try {
    const existing = localConfig.loadConfig();
    const b = req.body || {};

    const buildConn = (alias) => {
      const cur = existing.connections?.[alias] || {};
      const sameAs = String(b[`${alias}_sameAs`] || '').trim();
      const user = String(b[`${alias}_user`] || '').trim();
      const passInput = String(b[`${alias}_password`] ?? '');
      const password = passInput !== '' ? passInput : (cur.password || '');
      const connectString = String(b[`${alias}_connectString`] || cur.connectString || 'ROS').trim();
      const host = String(b[`${alias}_host`] || cur.host || 'localhost').trim();
      const port = Number(b[`${alias}_port`] || cur.port || 1433);
      const database = String(b[`${alias}_database`] || cur.database || alias).trim();
      return {
        ...cur,
        sameAs,
        user,
        password,
        connectString,
        host,
        port,
        database
      };
    };

    localConfig.saveConfig({
      ...existing,
      appPort: Number(b.appPort || existing.appPort || 3030),
      dbType: String(b.dbType || existing.dbType || 'ORACLE').toUpperCase(),
      oracle: {
        ...(existing.oracle || {}),
        clientMode: '64bit',
        clientPath64: String(b.clientPath64 || existing.oracle?.clientPath64 || 'C:\\oracle\\instantclient_19_24').trim(),
        tnsAdmin: String(b.tnsAdmin || existing.oracle?.tnsAdmin || '').trim()
      },
      connections: {
        GASTRO: buildConn('GASTRO'),
        DBRECEPC: buildConn('DBRECEPC'),
        DBFAKT: buildConn('DBFAKT')
      }
    });

    await dbManager.initPools(true);
    return res.redirect('/setup?msg=' + encodeURIComponent('Nastavitve baze so shranjene in povezave osvežene.'));
  } catch (err) {
    return res.redirect('/setup?err=' + encodeURIComponent(err.message));
  }
});

module.exports = router;
