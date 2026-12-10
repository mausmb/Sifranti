'use strict';

const {
  SHARED_SIFRANTI_DEFINITIONS,
  ARTIKLI_SIFRANTI_DEFINITIONS,
  NABAVA_SIFRANTI_DEFINITIONS,
  FAKTURE_SHARED_SIFRANTI_DEFINITIONS,
  CRM_SIFRANTI_DEFINITIONS,
  findInListBySlugOrAlias
} = require('@ros/skupni');

const SIFRANTI_CATEGORIES = [
  { id: 'splosni', title: 'Splošni šifranti (@ros/skupni)', icon: '🌐', description: 'Skupni matični podatki vseh ROS aplikacij (PARTNER, STR_MESTO, OSEBJE, POŠTE, TARIFE, ...)' },
  { id: 'artikli', title: 'Artikli in NIVO (GASTRO)', icon: '📦', description: 'NIVO1, NIVO2, NIVO3, NIVO4 (pregled + kompleksni vnos), NIVO4A, NIVO4BAR (Nivo5), VEZANIVO4, PAKIRANJE' },
  { id: 'nabava', title: 'Naročila in nabava (GASTRO)', icon: '🛒', description: 'Klavzule (GASTRO), vrste naročil, kvaliteta, prazniki, embalaža, paritete, plačila, skladišča, dostavna mesta' },
  { id: 'fakture', title: 'Fakturiranje (DBFAKT)', icon: '🧾', description: 'Skupine faktur, INIFAKT, popusti, provizije, vrste prometa, vzorci, tuji nazivi, cenik' },
  { id: 'crm', title: 'CRM / Program zvestobe (DBRECEPC)', icon: '⭐', description: 'Nivo članstva, vrste opomb, ponudbe (Zanima me), PZ popusti, vrednost točk in storitev' }
];

// Vse definicije prihajajo iz 1 same izvorne kode v @ros/skupni (brez podvajanja in brez DBFAKT klavzul/tujeklavzul, ki so lastne Fakturam)
const ALL_SIFRANTI_DEFINITIONS = [
  ...SHARED_SIFRANTI_DEFINITIONS.map((def) => ({
    ...def,
    category: def.slug === 'nivo4' ? 'artikli' : 'splosni'
  })),
  ...ARTIKLI_SIFRANTI_DEFINITIONS.map((def) => ({ ...def, category: 'artikli' })),
  ...NABAVA_SIFRANTI_DEFINITIONS.map((def) => ({ ...def, category: 'nabava' })),
  ...FAKTURE_SHARED_SIFRANTI_DEFINITIONS.map((def) => ({ ...def, category: 'fakture' })),
  ...CRM_SIFRANTI_DEFINITIONS.map((def) => ({ ...def, category: 'crm' }))
];

function getSifrantBySlug(slug) {
  return findInListBySlugOrAlias(ALL_SIFRANTI_DEFINITIONS, slug);
}

function getSifrantiByCategory(filterCategoryId = '') {
  const target = String(filterCategoryId || '').trim().toLowerCase();
  return SIFRANTI_CATEGORIES
    .filter((cat) => !target || cat.id === target)
    .map((cat) => ({
      ...cat,
      items: ALL_SIFRANTI_DEFINITIONS.filter((d) => d.category === cat.id)
    }));
}

function findSifrantByTable(tableName) {
  const needle = String(tableName || '').trim().toUpperCase();
  return ALL_SIFRANTI_DEFINITIONS.filter((d) => String(d.table || '').trim().toUpperCase() === needle);
}

module.exports = {
  SIFRANTI_CATEGORIES,
  ALL_SIFRANTI_DEFINITIONS,
  getSifrantBySlug,
  getSifrantiByCategory,
  findSifrantByTable
};
