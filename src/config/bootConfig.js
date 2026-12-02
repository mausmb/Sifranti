'use strict';

const path = require('path');
const { localConfig, initCore } = require('@ros/core');

const SIFRANTI_CONFIG_DIR = path.resolve(__dirname, '..', '..', 'config');

const SIFRANTI_INI_CATALOG = [
  { sekcija: 'PRIORITETE', kljuc: 'ŠTEVILKA PROJEKTA', vrednost: '90', tip: 'INT', opis: 'Šifra projekta ROS Šifranti v tabelah PRIORITETE_*' },
  { sekcija: 'PRIORITETE', kljuc: 'UPORABIM PRIORITETE', vrednost: '0', tip: 'BOOL', opis: 'Uporaba projektnih pravic iz PRIORITETE_OSEBJA / SKUPINE' },
  { sekcija: 'PARAMETRI', kljuc: 'Nivo4aAktiven', vrednost: '1', tip: 'BOOL', opis: 'Vklop razširjenega šifranta NIVO4A' },
  { sekcija: 'PARAMETRI', kljuc: 'PISIDNEVNIK', vrednost: '1', tip: 'BOOL', opis: 'Zapisovanje sprememb v tabelo KRONOLOGIJA' },
  { sekcija: 'WEB', kljuc: 'SESSION_TIMEOUT_MIN', vrednost: '480', tip: 'INT', opis: 'Potek neaktivne seje v minutah' }
];

function mapSifrantiParams(g, setupId) {
  return {
    setupId: Number(setupId || 0),
    projektNo: Number(g('PRIORITETE', 'ŠTEVILKA PROJEKTA', 90)),
    uporabimPrioritete: Boolean(g('PRIORITETE', 'UPORABIM PRIORITETE', false)),
    nivo4aAktiven: Boolean(g('PARAMETRI', 'Nivo4aAktiven', true)),
    pisiDnevnik: Boolean(g('PARAMETRI', 'PISIDNEVNIK', true)),
    sessionTimeoutMin: Number(g('WEB', 'SESSION_TIMEOUT_MIN', 480)),
    gesloMix: true,
    minDolzinaGesla: 5
  };
}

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
    allowedSequences: ['SEQ_SIFRANTIINI_ID', 'KRONOLOG_AI']
  });

  return paths;
}

module.exports = {
  SIFRANTI_CONFIG_DIR,
  SIFRANTI_INI_CATALOG,
  mapSifrantiParams,
  initSifrantiConfig
};
