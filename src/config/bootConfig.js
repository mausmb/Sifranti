'use strict';

const path = require('path');
const { localConfig, initCore } = require('@ros/core');

const { SIFRANTI_INI_CATALOG, mapSifrantiParams } = require('./sifrantiIniCatalog');

const SIFRANTI_CONFIG_DIR = path.resolve(__dirname, '..', '..', 'config');

function initSifrantiConfig() {
  const paths = localConfig.configureAppConfig({
    configDir: SIFRANTI_CONFIG_DIR,
    configPath: path.join(SIFRANTI_CONFIG_DIR, 'config.json'),
    templatePath: path.join(SIFRANTI_CONFIG_DIR, 'config.template.json'),
    defaultPort: 3030
  });

  initCore({
    authDb: 'DBRECEPC',
    dataDb: 'GASTRO',
    iniTable: 'SIFRANTIINI',
    iniSeq: 'SEQ_SIFRANTIINI_ID',
    setupIdKey: 'sifrantiSetupId',
    kronologijaTable: 'KRONOLOGIJA',
    kronologijaSeq: 'KRONOLOG_AI',
    defaultProjektId: 90,
    defaultObratId: 1,
    defaultIniCatalog: SIFRANTI_INI_CATALOG,
    paramsMapper: mapSifrantiParams,
    allowedSequences: [
      'SEQ_SIFRANTIINI_ID',
      'KRONOLOG_AI',
      'NAROCVR_AI',
      'DN_AI',
      'DNVR_AI',
      'VZOREC_AI',
      'BESEDILA_AI',
      'BON_AI',
      'OSEBA_ID'
    ]
  });

  return paths;
}

module.exports = {
  SIFRANTI_CONFIG_DIR,
  SIFRANTI_INI_CATALOG,
  mapSifrantiParams,
  initSifrantiConfig
};
