'use strict';

const path = require('path');
const explicitPort = process.env.PORT || process.env.APP_PORT;
require('dotenv').config();
const localPort = process.env.PORT || process.env.APP_PORT;
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', 'RosWebApps', '.env') });

if (!process.env.NLS_LANG) {
  process.env.NLS_LANG = 'SLOVENIAN_SLOVENIA.EE8MSWIN1250';
}

const { initSifrantiConfig } = require('./config/bootConfig');
const { localConfig, dbManager, iniService, readinessService } = require('@ros/core');
const rosAiAssistant = require('@ros/ai-assistant');
const { createApp } = require('./app');

async function start() {
  readinessService.beginBoot('ROS Šifranti');
  initSifrantiConfig();
  const cfg = localConfig.loadConfig(true);

  const app = createApp({ skipConfigInit: true });
  const port = Number(explicitPort || localPort || cfg.appPort || 3030);
  const host = cfg.appHost || '0.0.0.0';

  const server = app.listen(port, host, () => {
    console.log(`[SIFRANTI] Strežnik teče na http://localhost:${port}`);
  });
  if (typeof app.attachAiLive === 'function') {
    app.attachAiLive(server);
  }

  if (localConfig.isConfigured()) {
    (async () => {
      try {
        readinessService.setPhase('CONNECTING_DB', 'Povezovanje z bazo podatkov (GASTRO / DBRECEPC)...');
        await dbManager.initPools(true);
        const statuses = dbManager.getPoolStatus();
        console.log(
          `[SIFRANTI] DB povezave (${dbManager.getDbType()}): ` +
            statuses
              .map((s) => `${s.alias}=${s.ready ? 'OK' : 'ERR'}${s.sharedWith ? `(->${s.sharedWith})` : `(${s.user}@${s.target})`}`)
              .join(', ')
        );
        readinessService.setPhase('LOADING_INI', 'Nalaganje nastavitev SIFRANTIINI...');
        await iniService.loadIniFromDatabase().catch(() => {});
        await rosAiAssistant.aiRulesService.loadRulesForApp('SIFRANTI').catch(() => {});
        readinessService.markReady('ROS Šifranti so pripravljeni.');
      } catch (err) {
        readinessService.markDegraded(`Inicializacija baze ni uspela: ${err.message}`);
        console.warn('[SIFRANTI] Opozorilo: inicializacija DB povezav ni uspela (nastavite v /setup):', err.message);
      }
    })();
  } else {
    readinessService.markReady('Konfiguracija baze še ni nastavljena — odprite /setup.');
    console.log('[SIFRANTI] Konfiguracija baze še ni nastavljena — odprite /setup.');
  }

  const shutdown = async () => {
    console.log('[SIFRANTI] Zapiranje strežnika in DB povezav...');
    server.close(async () => {
      await dbManager.closePools().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[SIFRANTI] Kritična napaka zagona:', err);
    process.exit(1);
  });
}

module.exports = { start };
