'use strict';

const { SHARED_SIFRANTI_DEFINITIONS } = require('@ros/skupni');

const V_UPORABI_OPTIONS = [
  { value: 1, label: '1 — V uporabi' },
  { value: 2, label: '2 — Ni v uporabi' },
  { value: 0, label: '0 — Neaktiven' }
];

const SIFRANTI_CATEGORIES = [
  { id: 'splosni', title: 'Splošni šifranti (@ros/skupni)', icon: '🌐', description: 'Skupni matični podatki vseh ROS aplikacij (PARTNER, STR_MESTO, OSEBJE, POŠTE, TARIFE, ...)' },
  { id: 'artikli', title: 'Artikli in NIVO (GASTRO)', icon: '📦', description: 'NIVO4 (pregled/izbor + ločeni kompleksni vnos), NIVO4A, NIVO4BAR (Nivo5), VEZANIVO4, PAKIRANJE' },
  { id: 'nabava', title: 'Naročila in nabava (GASTRO)', icon: '🛒', description: 'Klavzule, vrste naročil, kvaliteta, prazniki, embalaža, paritete, plačila, skladišča, dostavna mesta' },
  { id: 'fakture', title: 'Fakturiranje (DBFAKT)', icon: '🧾', description: 'Skupine faktur, INIFAKT, klavzule faktur, popusti, provizije, vrste prometa, vzorci, cenik' },
  { id: 'crm', title: 'CRM / Program zvestobe (DBRECEPC)', icon: '⭐', description: 'Nivo članstva, vrste opomb, ponudbe (Zanima me), PZ popusti, vrednost točk in storitev' }
];

// 1. Splošni šifranti direktno iz @ros/skupni (brez podvajanja definicij!)
const SHARED_ENHANCED = SHARED_SIFRANTI_DEFINITIONS.map((def) => {
  if (def.slug === 'nivo4') {
    return {
      ...def,
      category: 'artikli',
      subtitle: 'Pregled, dodajanje in urejanje artiklov NIVO4 (prek kompleksnega modula FormNivo4Novo)',
      allowCreate: false,
      allowEdit: false,
      createUrl: '/moduli/nivo4/vnos',
      rowActions: [
        {
          label: '✏️ Uredi',
          hrefTemplate: '/moduli/nivo4/vnos/{NIVO4_ID}',
          title: 'Odpri kompleksni vnos/urejanje NIVO4 s posebnimi pravili'
        }
      ]
    };
  }
  return {
    ...def,
    category: 'splosni'
  };
});

// 2. Artikli in NIVO (GASTRO)
const ARTIKLI_SIFRANTI = [
  {
    slug: 'nivo4a',
    category: 'artikli',
    title: 'NIVO4A (Razširjeni artikli)',
    subtitle: 'Razširjeni šifrant artiklov (NIVO4A)',
    icon: '🏷️',
    table: 'NIVO4A',
    db: 'GASTRO',
    alias: 'T',
    pk: ['NIVO4A_ID'],
    activeOnly: true,
    defaultOrderBy: 'T.NIVO4A_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [
      { sql: 'LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = T.NIVO4_ID', searchExpr: 'N4.NAZIV', selectAs: 'NIVO4_NAZIV', label: 'Osnovni artikel (NIVO4)' },
      { sql: 'LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = T.ENOTA_MERE_ID', searchExpr: 'COALESCE(EM.NAZIV, EM.ENOTA_NAZIV)', selectAs: 'EM_NAZIV', label: 'EM' }
    ],
    columns: [
      { name: 'NIVO4A_ID', label: 'NIVO4A ID', type: 'number', required: true },
      { name: 'NIVO4_ID', label: 'NIVO4 ID', type: 'number', required: true, lookup: 'nivo4', joinLabelField: 'NIVO4_NAZIV' },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 120, primaryName: true },
      { name: 'ENOTA_MERE_ID', label: 'Enota mere', type: 'number', lookup: 'em', joinLabelField: 'EM_NAZIV' },
      { name: 'CENA_RAZLIKA', label: 'Odstopanje cene (%)', type: 'number' },
      { name: 'V_UPORABI', label: 'V uporabi', type: 'number', options: V_UPORABI_OPTIONS }
    ]
  },
  {
    slug: 'nivo5',
    category: 'artikli',
    title: 'NIVO5 (Črtne kode / Dobaviteljski artikli)',
    subtitle: 'Dobaviteljski artikli, GTIN in črtne kode (NIVO4BAR)',
    icon: '🔢',
    table: 'NIVO4BAR',
    db: 'GASTRO',
    alias: 'T',
    pk: ['NIVO4_ID', 'BAR_CODE', 'PARTNER_ID'],
    activeOnly: true,
    allowEditPk: true,
    defaultOrderBy: 'T.NAZIV ASC, T.NIVO4_ID ASC, T.PARTNER_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [
      { sql: 'LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = T.NIVO4_ID', searchExpr: 'N4.NAZIV', selectAs: 'NIVO4_NAZIV', label: 'Naziv NIVO4' },
      { sql: 'LEFT JOIN PARTNER P ON P.PARTNER_ID = T.PARTNER_ID', searchExpr: 'P.NAZIV', selectAs: 'PARTNER_NAZIV', label: 'Dobavitelj' },
      { sql: 'LEFT JOIN EMEREDAT EM ON EM.EMERE_ID = T.ENOTA_MERE_ID', searchExpr: 'COALESCE(EM.NAZIV, EM.ENOTA_NAZIV)', selectAs: 'EM_NAZIV', label: 'EM' }
    ],
    columns: [
      { name: 'BAR_CODE', label: 'Črtna koda', type: 'text', required: true, maxLength: 50 },
      { name: 'NAZIV', label: 'Naziv (NIVO4BAR.NAZIV)', type: 'text', maxLength: 120, primaryName: true },
      { name: 'NIVO4_ID', label: 'NIVO4 ID', type: 'number', required: true, lookup: 'nivo4', joinLabelField: 'NIVO4_NAZIV' },
      { name: 'NIVO4A_ID', label: 'NIVO4A ID', type: 'number' },
      { name: 'PARTNER_ID', label: 'Partner ID', type: 'number', required: true, lookup: 'partner', joinLabelField: 'PARTNER_NAZIV' },
      { name: 'CENA', label: 'Cena', type: 'number' },
      { name: 'POLNJENJE', label: 'Polnjenje', type: 'number' },
      { name: 'ENOTA_MERE_ID', label: 'Enota mere', type: 'number', lookup: 'em', joinLabelField: 'EM_NAZIV' },
      { name: 'TRANSPORTPACK', label: 'Pakiranje', type: 'number' },
      { name: 'KVALITETA', label: 'Kvaliteta', type: 'number' },
      { name: 'GTIN', label: 'GTIN', type: 'text', maxLength: 14 },
      { name: 'V_UPORABI', label: 'V uporabi', type: 'number', options: V_UPORABI_OPTIONS }
    ]
  },
  {
    slug: 'vezne-sifre',
    category: 'artikli',
    title: 'Vezne šifre (VEZANIVO4)',
    subtitle: 'Povezava šifer artiklov po partnerjih (VEZANIVO4)',
    icon: '🔀',
    table: 'VEZANIVO4',
    db: 'GASTRO',
    alias: 'T',
    pk: ['PARTNER_ID', 'NIVO4_ID', 'VEZA_NIVO4_ID'],
    defaultOrderBy: 'T.PARTNER_ID ASC, T.NIVO4_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [
      { sql: 'LEFT JOIN PARTNER P ON P.PARTNER_ID = T.PARTNER_ID', searchExpr: 'P.NAZIV', selectAs: 'PARTNER_NAZIV', label: 'Partner' },
      { sql: 'LEFT JOIN NIVO4 N4 ON N4.NIVO4_ID = T.NIVO4_ID', searchExpr: 'N4.NAZIV', selectAs: 'NIVO4_NAZIV', label: 'NIVO4' }
    ],
    columns: [
      { name: 'PARTNER_ID', label: 'Partner ID', type: 'number', required: true, lookup: 'partner', joinLabelField: 'PARTNER_NAZIV' },
      { name: 'NIVO4_ID', label: 'NIVO4 ID', type: 'number', required: true, lookup: 'nivo4', joinLabelField: 'NIVO4_NAZIV' },
      { name: 'VEZA_NIVO4_ID', label: 'Vezna šifra', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', maxLength: 120 },
      { name: 'ENOTA_MERE_ID', label: 'Enota mere', type: 'number' }
    ]
  },
  {
    slug: 'pakiranje',
    category: 'artikli',
    title: 'Pakiranje (PAKIRANJE)',
    subtitle: 'Šifrant vrst transportnega pakiranja (PAKIRANJE)',
    icon: '📦',
    table: 'PAKIRANJE',
    db: 'GASTRO',
    alias: 'T',
    pk: ['TRANSPORTPACK'],
    defaultOrderBy: 'T.TRANSPORTPACK ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'TRANSPORTPACK', label: 'Šifra pakiranja', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 80, primaryName: true }
    ]
  }
];

// 3. Naročila in Nabava (GASTRO)
const NABAVA_SIFRANTI = [
  {
    slug: 'klavzule-narocila',
    category: 'nabava',
    title: 'Klavzule naročil (KLAVZULA)',
    subtitle: 'Besedila klavzul na naročilnicah (GASTRO.KLAVZULA)',
    icon: '📝',
    table: 'KLAVZULA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['KLAVZULA_ID'],
    defaultOrderBy: 'T.KLAVZULA_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'KLAVZULA_ID', label: 'Šifra', type: 'number', required: true },
      { name: 'NAZIV', label: 'Besedilo klavzule', type: 'textarea', required: true, maxLength: 500 },
      { name: 'NAZIVISKANJE', label: 'Kratek naziv', type: 'text', maxLength: 100, primaryName: true },
      { name: 'NAZIV2', label: 'Naziv 2', type: 'text', maxLength: 100 }
    ]
  },
  {
    slug: 'vrsta-narocila',
    category: 'nabava',
    title: 'Vrsta naročila (VRSTA_NAROCILA)',
    subtitle: 'Šifrant vrst naročil in zahtevkov',
    icon: '🏷️',
    table: 'VRSTA_NAROCILA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['VRSTA_NAROCILA'],
    defaultOrderBy: 'T.VRSTA_NAROCILA ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'VRSTA_NAROCILA', label: 'Šifra', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 80, primaryName: true }
    ]
  },
  {
    slug: 'predloge-obdelave',
    category: 'nabava',
    title: 'Predloge obdelave zahtevkov',
    subtitle: 'Predloge za obdelavo zahtevkov (NAROCZTEMPLATEGL)',
    icon: '📋',
    table: 'NAROCZTEMPLATEGL',
    db: 'GASTRO',
    alias: 'T',
    pk: ['TEMPLATE_ID'],
    defaultOrderBy: 'T.TEMPLATE_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'TEMPLATE_ID', label: 'ID predloge', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv predloge', type: 'text', required: true, maxLength: 120, primaryName: true }
    ]
  },
  {
    slug: 'partner-sifre-strm',
    category: 'nabava',
    title: 'Partner šifre za STRM',
    subtitle: 'Šifre partnerjev po stroškovnih mestih (PARTNERSIFRASTRMESTO)',
    icon: '🔗',
    table: 'PARTNERSIFRASTRMESTO',
    db: 'GASTRO',
    alias: 'T',
    pk: ['PARTNER_ID', 'STR_MESTO_ID'],
    defaultOrderBy: 'T.PARTNER_ID ASC, T.STR_MESTO_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [
      { sql: 'LEFT JOIN PARTNER P ON P.PARTNER_ID = T.PARTNER_ID', searchExpr: 'P.NAZIV', selectAs: 'PARTNER_NAZIV', label: 'Partner' },
      { sql: 'LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = T.STR_MESTO_ID', searchExpr: 'SM.NAZIV', selectAs: 'STRM_NAZIV', label: 'STRM' }
    ],
    columns: [
      { name: 'PARTNER_ID', label: 'Partner ID', type: 'number', required: true, lookup: 'partner', joinLabelField: 'PARTNER_NAZIV' },
      { name: 'STR_MESTO_ID', label: 'STRM ID', type: 'number', required: true, joinLabelField: 'STRM_NAZIV' },
      { name: 'SIFRA', label: 'Zunanja šifra', type: 'text', maxLength: 50 }
    ]
  },
  {
    slug: 'kvaliteta',
    category: 'nabava',
    title: 'Kvaliteta (NAROC_KVALITETA)',
    subtitle: 'Šifrant kvalitet materiala',
    icon: '✅',
    table: 'NAROC_KVALITETA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['ID'],
    defaultOrderBy: 'T.ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'ID', label: 'Šifra', type: 'number', required: true },
      { name: 'OPIS', label: 'Opis kvalitete', type: 'text', required: true, maxLength: 100, primaryName: true }
    ]
  },
  {
    slug: 'prazniki',
    category: 'nabava',
    title: 'Prazniki (PRAZNIKI)',
    subtitle: 'Koledar praznikov in dela prostih dni',
    icon: '📅',
    table: 'PRAZNIKI',
    db: 'GASTRO',
    alias: 'T',
    pk: ['DATUM'],
    defaultOrderBy: 'T.DATUM DESC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'DATUM', label: 'Datum', type: 'date', required: true },
      { name: 'NAZIV', label: 'Naziv praznika', type: 'text', maxLength: 100, primaryName: true }
    ]
  },
  {
    slug: 'embalaza',
    category: 'nabava',
    title: 'Embalaža (NAROC_EMBALAZA)',
    subtitle: 'Šifrant povratne in transportne embalaže',
    icon: '♻️',
    table: 'NAROC_EMBALAZA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['ID'],
    defaultOrderBy: 'T.ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv embalaže', type: 'text', maxLength: 120, primaryName: true },
      { name: 'NIVO4_ID', label: 'NIVO4 ID', type: 'number', lookup: 'nivo4' }
    ]
  },
  {
    slug: 'paritete',
    category: 'nabava',
    title: 'Paritete (PARITETA)',
    subtitle: 'Šifrant dobavnih paritet',
    icon: '🚚',
    table: 'PARITETA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['PARITETA_ID'],
    defaultOrderBy: 'T.PARITETA_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'PARITETA_ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv paritete', type: 'text', required: true, maxLength: 120, primaryName: true }
    ]
  },
  {
    slug: 'placila',
    category: 'nabava',
    title: 'Plačilni pogoji (NAROC_POGODBA_PLACILA)',
    subtitle: 'Šifrant plačilnih pogojev pogodb',
    icon: '💳',
    table: 'NAROC_POGODBA_PLACILA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['ID'],
    defaultOrderBy: 'T.ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Opis plačila', type: 'text', required: true, maxLength: 120, primaryName: true }
    ]
  },
  {
    slug: 'dostavna-mesta',
    category: 'nabava',
    title: 'Alternativna dostavna mesta (NAROC_ALT_DOSTAVA)',
    subtitle: 'Alternativna dostavna mesta po STRM',
    icon: '📍',
    table: 'NAROC_ALT_DOSTAVA',
    db: 'GASTRO',
    alias: 'T',
    pk: ['ID'],
    defaultOrderBy: 'T.ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'ID', label: 'ID', type: 'number', required: true },
      { name: 'STR_MESTO_ID', label: 'STRM ID', type: 'number' },
      { name: 'NAZIV', label: 'Naziv dostavnega mesta', type: 'text', maxLength: 120, primaryName: true },
      { name: 'NASLOV', label: 'Naslov', type: 'text', maxLength: 150 }
    ]
  },
  {
    slug: 'skladisca',
    category: 'nabava',
    title: 'Skladišča po podjetjih (NAROC_FIRMASKLADISCE)',
    subtitle: 'Povezava skladišč po podjetjih',
    icon: '🏭',
    table: 'NAROC_FIRMASKLADISCE',
    db: 'GASTRO',
    alias: 'T',
    pk: ['FIRMA', 'SKLADISCE_ID'],
    defaultOrderBy: 'T.FIRMA ASC, T.SKLADISCE_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
    joins: [],
    columns: [
      { name: 'FIRMA', label: 'Firma', type: 'text', required: true, maxLength: 20 },
      { name: 'SKLADISCE_ID', label: 'Skladišče ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', maxLength: 100 }
    ]
  }
];

// 4. Fakturiranje (DBFAKT)
const FAKTURE_SIFRANTI = [
  {
    slug: 'faktskupine',
    category: 'fakture',
    title: 'Skupine faktur (FAKTSKUPINE)',
    subtitle: 'Številčenje faktur po letih in skupinah',
    icon: '🔢',
    table: 'FAKTSKUPINE',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['LETO', 'SKUPINAFAK_ID'],
    defaultOrderBy: 'T.LETO DESC, T.SKUPINAFAK_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'LETO', label: 'Leto', type: 'number', required: true },
      { name: 'SKUPINAFAK_ID', label: 'Skupina ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv skupine', type: 'text', maxLength: 30, primaryName: true },
      { name: 'STEVEC', label: 'Števec', type: 'number' },
      { name: 'PREDPONA', label: 'Predpona', type: 'text', maxLength: 4 },
      { name: 'VRSTA_PROMETA_ID', label: 'Vrsta prometa ID', type: 'number' }
    ]
  },
  {
    slug: 'inifakt',
    category: 'fakture',
    title: 'Nastavitve obratov (INIFAKT)',
    subtitle: 'Nastavitve fakturiranja po obratih in firmah',
    icon: '⚙️',
    table: 'INIFAKT',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['OBRAT_ID'],
    defaultOrderBy: 'T.OBRAT_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'OBRAT_ID', label: 'Obrat ID', type: 'number', required: true },
      { name: 'FIRMA', label: 'Firma', type: 'text', maxLength: 15 },
      { name: 'NAZIVFIRMA', label: 'Naziv firme', type: 'text', maxLength: 70, primaryName: true },
      { name: 'LETO', label: 'Leto', type: 'number' },
      { name: 'DAVCNASTEVILKA', label: 'Davčna št.', type: 'text', maxLength: 50 },
      { name: 'ZIRO', label: 'TRR (Žiro)', type: 'text', maxLength: 50 }
    ]
  },
  {
    slug: 'klavzule-fakture',
    category: 'fakture',
    title: 'Klavzule faktur (DBFAKT.KLAVZULA)',
    subtitle: 'Zakonske klavzule na fakturah',
    icon: '📜',
    table: 'KLAVZULA',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['KLAVZULA_ID'],
    defaultOrderBy: 'T.KLAVZULA_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'KLAVZULA_ID', label: 'Klavzula ID', type: 'number', required: true },
      { name: 'NAZIVISKANJE', label: 'Kratki naziv', type: 'text', required: true, maxLength: 40, primaryName: true },
      { name: 'NAZIV', label: 'Besedilo klavzule', type: 'textarea', maxLength: 1000 },
      { name: 'FIRMA', label: 'Firma', type: 'text', maxLength: 15 },
      { name: 'V_UPORABI', label: 'V uporabi', type: 'number', options: V_UPORABI_OPTIONS }
    ]
  },
  {
    slug: 'popusti-fakture',
    category: 'fakture',
    title: 'Popusti (POPUST)',
    subtitle: 'Šifrant popustov pri fakturiranju',
    icon: '🏷️',
    table: 'POPUST',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['POPUST_ID'],
    defaultOrderBy: 'T.POPUST_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'POPUST_ID', label: 'Popust ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 30, primaryName: true },
      { name: 'ODSTOTEK', label: 'Odstotek (%)', type: 'number' },
      { name: 'ZNESEK', label: 'Znesek', type: 'number' }
    ]
  },
  {
    slug: 'provizije',
    category: 'fakture',
    title: 'Provizije (PROVIZIJA)',
    subtitle: 'Šifrant provizij',
    icon: '💼',
    table: 'PROVIZIJA',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['PROVIZIJA_ID'],
    defaultOrderBy: 'T.PROVIZIJA_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'PROVIZIJA_ID', label: 'Provizija ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 30, primaryName: true },
      { name: 'ODSTOTEK', label: 'Odstotek (%)', type: 'number' },
      { name: 'ZNESEK', label: 'Znesek', type: 'number' }
    ]
  },
  {
    slug: 'vrste-prometa',
    category: 'fakture',
    title: 'Vrste prometa (VRSTA_PROMETA)',
    subtitle: 'Šifrant vrst prometa za knjiženje',
    icon: '🔀',
    table: 'VRSTA_PROMETA',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['SKUPINA_PROMETA_ID', 'VRSTA_PROMETA_ID'],
    defaultOrderBy: 'T.SKUPINA_PROMETA_ID ASC, T.VRSTA_PROMETA_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'SKUPINA_PROMETA_ID', label: 'Skupina prometa', type: 'number', required: true },
      { name: 'VRSTA_PROMETA_ID', label: 'Vrsta prometa ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 50, primaryName: true },
      { name: 'KONTO', label: 'Konto', type: 'text', maxLength: 10 },
      { name: 'KNJ_SIFRA', label: 'Knjižna šifra', type: 'text', maxLength: 10 }
    ]
  },
  {
    slug: 'vzorci',
    category: 'fakture',
    title: 'Vzorci faktur (FAKTVZOREC)',
    subtitle: 'Šifrant vzorcev fakturiranja',
    icon: '📄',
    table: 'FAKTVZOREC',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['VZOREC_ID'],
    defaultOrderBy: 'T.VZOREC_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'VZOREC_ID', label: 'Vzorec ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv vzorca', type: 'text', maxLength: 60, primaryName: true }
    ]
  },
  {
    slug: 'devizna-faktura',
    category: 'fakture',
    title: 'Tuji nazivi (DEVIZNAFAKTURA)',
    subtitle: 'Prevodi oznak na tujejezičnih fakturah',
    icon: '🌍',
    table: 'DEVIZNAFAKTURA',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['JEZIK_ID'],
    defaultOrderBy: 'T.JEZIK_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'JEZIK_ID', label: 'Jezik ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', maxLength: 50, primaryName: true }
    ]
  },
  {
    slug: 'cenik-gl',
    category: 'fakture',
    title: 'Cenik fakturiranja (FAKTCENGL)',
    subtitle: 'Lokalni cenik storitev in postavk za fakturiranje',
    icon: '💰',
    table: 'FAKTCENGL',
    db: 'DBFAKT',
    alias: 'T',
    pk: ['CENIK_ID'],
    defaultOrderBy: 'T.CENIK_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'CENIK_ID', label: 'Cenik ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv cenika', type: 'text', maxLength: 60, primaryName: true }
    ]
  }
];

// 5. CRM / Program zvestobe (DBRECEPC)
const CRM_SIFRANTI = [
  {
    slug: 'crm-nivo-clanstva',
    category: 'crm',
    title: 'Nivo članstva (CRMRAZRED)',
    subtitle: 'Šifrant nivojev članstva programa zvestobe',
    icon: '🏅',
    table: 'CRMRAZRED',
    db: 'DBRECEPC',
    alias: 'T',
    pk: ['RAZRED_ID'],
    defaultOrderBy: 'T.RAZRED_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'RAZRED_ID', label: 'Razred ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv nivoja', type: 'text', required: true, maxLength: 60, primaryName: true }
    ]
  },
  {
    slug: 'crm-vrsta-opombe',
    category: 'crm',
    title: 'Vrsta opombe (CRM_VRSTA_OPOMBE)',
    subtitle: 'Šifrant vrst opomb gostov',
    icon: '🗒️',
    table: 'CRM_VRSTA_OPOMBE',
    db: 'DBRECEPC',
    alias: 'T',
    pk: ['VRSTA_OPOMBE_ID'],
    defaultOrderBy: 'T.VRSTA_OPOMBE_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'VRSTA_OPOMBE_ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv', type: 'text', required: true, maxLength: 80, primaryName: true }
    ]
  },
  {
    slug: 'crm-zanima-me',
    category: 'crm',
    title: 'Zanima me / Ponudbe (CRM_PONUDBE)',
    subtitle: 'Šifrant interesnih področij gostov',
    icon: '✨',
    table: 'CRM_PONUDBE',
    db: 'DBRECEPC',
    alias: 'T',
    pk: ['PONUDBA_ID'],
    defaultOrderBy: 'T.PONUDBA_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'PONUDBA_ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv ponudbe', type: 'text', required: true, maxLength: 100, primaryName: true }
    ]
  },
  {
    slug: 'crm-popusti',
    category: 'crm',
    title: 'PZ popusti (CRM_POPUSTI)',
    subtitle: 'Šifrant popustov programa zvestobe',
    icon: '🎁',
    table: 'CRM_POPUSTI',
    db: 'DBRECEPC',
    alias: 'T',
    pk: ['POPUST_ID'],
    defaultOrderBy: 'T.POPUST_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'POPUST_ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv popusta', type: 'text', required: true, maxLength: 100, primaryName: true }
    ]
  },
  {
    slug: 'crm-vrednost-tock',
    category: 'crm',
    title: 'Vrednost točk (CRM_VREDNOST_TOCK)',
    subtitle: 'Šifrant vrednosti točk programa zvestobe',
    icon: '🪙',
    table: 'CRM_VREDNOST_TOCK',
    db: 'DBRECEPC',
    alias: 'T',
    pk: ['ID'],
    defaultOrderBy: 'T.ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Opis', type: 'text', maxLength: 100, primaryName: true }
    ]
  },
  {
    slug: 'crm-vrednost-storitev',
    category: 'crm',
    title: 'Vrednost storitev (CRM_STORITVE)',
    subtitle: 'Šifrant vrednosti storitev v točkah',
    icon: '🛎️',
    table: 'CRM_STORITVE',
    db: 'DBRECEPC',
    alias: 'T',
    pk: ['STORITEV_ID'],
    defaultOrderBy: 'T.STORITEV_ID ASC',
    allowCreate: true,
    allowEdit: true,
    allowDelete: false,
    joins: [],
    columns: [
      { name: 'STORITEV_ID', label: 'ID', type: 'number', required: true },
      { name: 'NAZIV', label: 'Naziv storitve', type: 'text', required: true, maxLength: 100, primaryName: true }
    ]
  }
];

const ALL_SIFRANTI_DEFINITIONS = [
  ...SHARED_ENHANCED,
  ...ARTIKLI_SIFRANTI,
  ...NABAVA_SIFRANTI,
  ...FAKTURE_SIFRANTI,
  ...CRM_SIFRANTI
];

function getSifrantBySlug(slug) {
  const target = String(slug || '').trim().toLowerCase();
  if (!target) return null;
  return ALL_SIFRANTI_DEFINITIONS.find((d) => String(d.slug || '').trim().toLowerCase() === target) || null;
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
