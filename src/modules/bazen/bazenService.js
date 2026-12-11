'use strict';

const { dbManager, queryRunner, iniService, kronologijaService, cp1250Text } = require('@ros/core');

// ---------------------------------------------------------------------------
// Pomožne funkcije za tipkanje, datume in BLOB
// ---------------------------------------------------------------------------

function toInt(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
}

function toNullableInt(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function toNum(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = Number(String(val).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : def;
}

function round2(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  const s = String(val).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const slo = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (slo) return new Date(Number(slo[3]), Number(slo[2]) - 1, Number(slo[1]));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function toDateTime(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  const s = String(val).trim();
  const sloDt = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (sloDt) {
    return new Date(
      Number(sloDt[3]),
      Number(sloDt[2]) - 1,
      Number(sloDt[1]),
      Number(sloDt[4] || 0),
      Number(sloDt[5] || 0),
      Number(sloDt[6] || 0)
    );
  }
  const isoDt = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (isoDt) {
    return new Date(
      Number(isoDt[1]),
      Number(isoDt[2]) - 1,
      Number(isoDt[3]),
      Number(isoDt[4]),
      Number(isoDt[5]),
      Number(isoDt[6] || 0)
    );
  }
  const dOnly = toDateOnly(s);
  if (dOnly) return dOnly;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function addDays(baseDate, days) {
  const dt = toDateOnly(baseDate) || toDateOnly(new Date());
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + toInt(days, 0));
}

function formatIsoDate(d) {
  const dt = toDateOnly(d);
  if (!dt) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatIsoDateTimeLocal(val) {
  if (!val) return '';
  const d = toDateTime(val);
  if (!d) return '';
  return (
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` +
    `T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  );
}

function formatSloDate(d) {
  const dt = toDateOnly(d);
  if (!dt) return '';
  return `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()}`;
}

function formatSloDateTime(val) {
  if (!val) return '';
  const d = toDateTime(val);
  if (!d) return String(val);
  return (
    `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ` +
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  );
}

function cleanCp1250Str(val, maxLen) {
  const raw = String(val ?? '').trim();
  if (!raw) return null;
  if (cp1250Text && typeof cp1250Text.sanitizeForCp1250 === 'function') {
    return cp1250Text.sanitizeForCp1250(raw, { maxLen, trim: true }) || null;
  }
  return raw.slice(0, maxLen) || null;
}

// ---------------------------------------------------------------------------
// Konstante VRSTAKARTE in AKTIVEN (iz FormBazenKarte.pas / FormBazenKarte.dfm)
// ---------------------------------------------------------------------------

const VRSTA_KARTE_CODES = {
  VSE: 0,
  CASOVNA: 1, // Letna / Časovna (btnLetnaKartaClick -> BKVrstaKarte := 1)
  ZAPOSLENI: 2, // Zaposleni (btnCasovnaZaposleniClick -> BKVrstaKarte := 2)
  SERIJSKA: 3, // Serijska (btnSerijskaClick -> BKVrstaKarte := 3)
  ENKRATNA: 4, // Enkratna (btnEnkratnaClick -> BKVrstaKarte := 4; v KasaSifranti se ne uporablja)
  ABONMA: 5, // Abonma (btnAbonmaClick -> BKVrstaKarte := 5)
  OSTALO: 6 // Ostalo (cbVrstaKarte item 6)
};

const VRSTA_KARTE_OPTIONS = [
  { value: 1, label: 'Letna / Časovna', shortLabel: 'Časovna' },
  { value: 2, label: 'Zaposleni', shortLabel: 'Zaposleni' },
  { value: 3, label: 'Serijska', shortLabel: 'Serijska' },
  { value: 4, label: 'Enkratna', shortLabel: 'Enkratna', deprecatedNote: 'Enkratna karta SE NE uporablja' },
  { value: 5, label: 'Abonma', shortLabel: 'Abonma' },
  { value: 6, label: 'Ostalo', shortLabel: 'Ostalo' }
];

const VRSTA_KARTE_FILTER_TABS = [
  { value: 0, label: 'Vse karte' },
  { value: 1, label: 'Časovna' },
  { value: 2, label: 'Zaposleni' },
  { value: 3, label: 'Serijska' },
  { value: 5, label: 'Abonma' },
  { value: 4, label: 'Enkratna' }
];

const AKTIVEN_OPTIONS = [
  { value: 1, label: '1 — Aktivna (koriščenje)' },
  { value: 2, label: '2 — Neaktivna (za prodajo)' }
];

const MAX_BATCH_CARDS = 5000;

function getVrstaKarteLabel(code) {
  const num = toInt(code, 0);
  const found = VRSTA_KARTE_OPTIONS.find((o) => o.value === num);
  return found ? found.shortLabel : (num > 0 ? `Vrsta ${num}` : 'Neznano');
}

function getAktivenLabel(code) {
  const num = toInt(code, 0);
  if (num === 1) return 'Aktivna (1)';
  if (num === 2) return 'Za prodajo (2)';
  return num ? String(num) : '—';
}

function getBazenIniRules() {
  const params = (iniService.getParams && iniService.getParams()) || {};
  const g = (sec, key, def) => (iniService.getIni ? iniService.getIni(sec, key, def) : def);
  return {
    bazenDefaultNivo4Id: toInt(params.bazenDefaultNivo4Id ?? g('PARAMETRI', 'BazenDefaultNivo4Id', 0), 0),
    bazenDefaultPlaciloIdLetna: toInt(params.bazenDefaultPlaciloIdLetna ?? g('PARAMETRI', 'BazenDefaultPlaciloIdLetna', 0), 0),
    bazenDefaultPlaciloIdZaposleni: toInt(
      params.bazenDefaultPlaciloIdZaposleni ?? g('PARAMETRI', 'BazenDefaultPlaciloIdZaposleni', 0),
      0
    )
  };
}

/**
 * Sestavi privzete vrednosti nove bazenske karte po zgledu TfrmBazenKarte.tblBazenKarteNewRecord.
 */
function buildDefaultBazenKarta({ vrstaKarte = 1, nextBkartaId = '', user = null, rules = null, now = new Date() } = {}) {
  const effRules = rules || getBazenIniRules();
  const vk = [1, 2, 3, 4, 5, 6].includes(toInt(vrstaKarte, 1)) ? toInt(vrstaKarte, 1) : 1;
  // V Delphi: if BKVrstaKarte in [1,3,5] then AKTIVEN := 2 else AKTIVEN := 1
  const aktiven = [1, 3, 5].includes(vk) ? 2 : 1;
  let placiloId = '';
  if (vk === 1 && effRules.bazenDefaultPlaciloIdLetna > 0) {
    placiloId = effRules.bazenDefaultPlaciloIdLetna;
  } else if (vk === 2 && effRules.bazenDefaultPlaciloIdZaposleni > 0) {
    placiloId = effRules.bazenDefaultPlaciloIdZaposleni;
  }

  const osebaId = toInt(user?.osebaId || user?.id, 0);
  const datumOd = addDays(now, 1);
  const datumDo = vk === 3 ? addDays(now, 365) : addDays(now, 7);

  return {
    BKARTA_ID: nextBkartaId || '',
    VRSTAKARTE: vk,
    RFID: '',
    AKTIVEN: aktiven,
    KORISCENO: 1,
    DATUM_OD_ISO: formatIsoDate(datumOd),
    DATUM_DO_ISO: formatIsoDate(datumDo),
    DATUM_OD_SLO: formatSloDate(datumOd),
    DATUM_DO_SLO: formatSloDate(datumDo),
    DATUM_AKTIVACIJE_SLO: formatSloDateTime(now),
    NIVO4_ID: effRules.bazenDefaultNivo4Id > 0 ? effRules.bazenDefaultNivo4Id : '',
    NIVO4_NAZIV: '',
    KOLICINA: 1,
    CENA: 0,
    PLACILO_ID: placiloId,
    PLACILO_NAZIV: '',
    STRM_ID: '',
    STRM_NAZIV: '',
    IME: '',
    PRIIMEK: '',
    NASLOV: '',
    REFERENCA_AKTIVACIJE: '',
    AKTIVIRAL_ID: osebaId > 0 ? osebaId : '',
    AKTIVIRAL_NAZIV: user?.naziv || user?.name || '',
    DATUM_AKTIVACIJE_ISO: formatIsoDateTimeLocal(now),
    STKORISCENJ: 1,
    STKORISCENJ_INI: 1,
    VELJAVNODNI: 365,
    OSEBA_ID_REVERZ: 0,
    REVERZ_NAZIV: '',
    RACUN_ID: '',
    PRODAJA_RACUN_ID: '',
    IMA_SLIKO: 0
  };
}

// ---------------------------------------------------------------------------
// Čiste validacijske in pomožne funkcije (enotsko testirljive brez baze)
// ---------------------------------------------------------------------------

/**
 * Validacija posamezne bazenske karte (BAZENKARTE).
 * Upošteva pravila polj in opozorila iz FormBazenKarte.btnASaveClick.
 */
function validateBazenKarta(payload = {}, options = {}) {
  const errors = [];
  const warnings = [];

  const bkartaId = toInt(payload.BKARTA_ID, 0);
  const vrstaKarte = toInt(payload.VRSTAKARTE, 0);
  const aktiven = toInt(payload.AKTIVEN, 0);
  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const placiloId = toInt(payload.PLACILO_ID, 0);
  const kolicina = toNum(payload.KOLICINA, 1);
  const rawCenaStr = String(payload.CENA ?? '0').trim().replace(',', '.');
  const cena = Number(rawCenaStr === '' ? '0' : rawCenaStr);
  const datumOd = toDateOnly(payload.DATUM_OD);
  const datumDo = toDateOnly(payload.DATUM_DO);

  if (!options.allowAutoId && bkartaId <= 0) {
    errors.push('Številka karte (BKARTA_ID) je obvezna in mora biti večja od 0.');
  }
  if (![1, 2, 3, 4, 5, 6].includes(vrstaKarte)) {
    errors.push('Vrsta karte (VRSTAKARTE) mora biti med 1 in 6.');
  }
  if (![1, 2].includes(aktiven)) {
    errors.push('Aktivnost (AKTIVEN) mora biti 1 (koriščenje) ali 2 (prodaja).');
  }
  if (nivo4Id <= 0) {
    errors.push('Artikel (NIVO4_ID) je obvezen.');
  }
  if (!datumOd) {
    errors.push('Datum veljavnosti OD (DATUM_OD) je obvezen.');
  }
  if (!datumDo) {
    errors.push('Datum veljavnosti DO (DATUM_DO) je obvezen.');
  }
  if (datumOd && datumDo && datumDo.getTime() < datumOd.getTime()) {
    errors.push('Datum DO ne sme biti manjši od datuma OD.');
  }
  if (!Number.isFinite(cena) || cena < 0) {
    errors.push('Cena mora biti veljavno nenegativno število.');
  }
  if (!Number.isFinite(kolicina) || kolicina <= 0) {
    errors.push('Količina mora biti večja od 0.');
  }

  const rfid = String(payload.RFID || '').trim();
  const ime = String(payload.IME || '').trim();
  const priimek = String(payload.PRIIMEK || '').trim();
  const naslov = String(payload.NASLOV || '').trim();
  const refAkt = String(payload.REFERENCA_AKTIVACIJE || '').trim();

  if (rfid.length > 25) errors.push('RFID sme imeti največ 25 znakov.');
  if (ime.length > 50) errors.push('Ime sme imeti največ 50 znakov.');
  if (priimek.length > 50) errors.push('Priimek sme imeti največ 50 znakov.');
  if (naslov.length > 300) errors.push('Naslov sme imeti največ 300 znakov.');
  if (refAkt.length > 100) errors.push('Referenca aktivacije sme imeti največ 100 znakov.');

  // Poslovna opozorila iz TfrmBazenKarte.btnASaveClick
  if (vrstaKarte === 1) {
    if (Number.isFinite(cena) && cena !== 0) {
      warnings.push('Cena za letne/časovne karte bi naj bila 0.');
    }
    if (placiloId <= 0) {
      warnings.push('Vrsta plačila za letne/časovne karte naj bo določena (koriščenje).');
    }
  } else if (vrstaKarte === 2) {
    if (Number.isFinite(cena) && cena === 0) {
      warnings.push('Cena za karte zaposleni naj bo določena.');
    }
  } else if (vrstaKarte === 3) {
    if (Number.isFinite(cena) && cena === 0) {
      warnings.push('Cena za serijske karte naj bo določena (prodaja).');
    }
    if (placiloId <= 0) {
      warnings.push('Vrsta plačila za serijske karte naj bo določena (koriščenje).');
    }
  } else if (vrstaKarte === 4) {
    warnings.push('Opozorilo: Enkratna karta (4) se v tej aplikaciji običajno ne uporablja.');
  }

  const isValid = errors.length === 0;
  return {
    ok: isValid,
    valid: isValid,
    errors,
    warnings
  };
}

/**
 * Izračuna seznam zaporednih ID-jev kart za paketno kreiranje (btnKreirajKuponeClick):
 * podpira razpon `odKarte..doKarte` ali `count` kart od `maxBkartaId + 1` (oz. `odKarte`).
 */
function buildBatchCardIds(opts = {}) {
  const errors = [];
  const rawOd = toNullableInt(opts.odKarte ?? opts.od);
  const rawDo = toNullableInt(opts.doKarte ?? opts.do);
  const rawCount = toNullableInt(opts.count ?? opts.steviloKart);
  const maxId = toInt(opts.maxBkartaId ?? opts.maxId, 0);

  let odKarte = 0;
  let doKarte = 0;

  if (rawCount !== null && rawCount > 0 && (rawDo === null || opts.preferCount)) {
    odKarte = rawOd !== null && rawOd > 0 ? rawOd : maxId + 1;
    doKarte = odKarte + rawCount - 1;
  } else if (rawOd !== null && rawDo !== null) {
    odKarte = rawOd;
    doKarte = rawDo;
  } else if (rawCount !== null) {
    if (rawCount <= 0) {
      errors.push('Število kart za paketno kreiranje mora biti večje od 0.');
    } else {
      odKarte = rawOd !== null && rawOd > 0 ? rawOd : maxId + 1;
      doKarte = odKarte + rawCount - 1;
    }
  } else {
    errors.push('Vnesite razpon kart (OD karte / DO karte) ali število kart za paketno kreiranje.');
  }

  if (errors.length === 0) {
    if (odKarte <= 0) {
      errors.push('Začetna številka karte (OD karte) mora biti večja od 0.');
    }
    if (doKarte < odKarte) {
      errors.push('Končna številka karte (DO karte) ne sme biti manjša od začetne (OD karte).');
    }
  }

  const count = errors.length === 0 ? doKarte - odKarte + 1 : 0;
  if (errors.length === 0 && count > MAX_BATCH_CARDS) {
    errors.push(`Paketno kreiranje je omejeno na največ ${MAX_BATCH_CARDS} kart naenkrat (zahtevano: ${count}).`);
  }

  if (errors.length > 0) {
    return { ok: false, valid: false, ids: [], odKarte: 0, doKarte: 0, count: 0, errors };
  }

  const ids = [];
  for (let id = odKarte; id <= doKarte; id += 1) {
    ids.push(id);
  }
  return {
    ok: true,
    valid: true,
    ids,
    odKarte,
    doKarte,
    count: ids.length,
    errors: []
  };
}

// ---------------------------------------------------------------------------
// Generator Code 128B črtne kode (inline SVG za tiskanje kart / kuponov)
// ---------------------------------------------------------------------------

const CODE128_PATTERNS = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100', '10001001100', '10011001000', '10011000100',
  '10001100100', '11001001000', '11001000100', '11000100100', '10110011100', '10011011100', '10011001110', '10111001100',
  '10011101100', '10011100110', '11001110010', '11001011100', '11001001110', '11011100100', '11001110100', '11101101110',
  '11101001100', '11100101100', '11100100110', '11101100100', '11100110100', '11100110010', '11011011000', '11011000110',
  '11000110110', '10100011000', '10001011000', '10001000110', '10110001000', '10001101000', '10001100010', '11010001000',
  '11000101000', '11000100010', '10110111000', '10110001110', '10001101110', '10111011000', '10111000110', '10001110110',
  '11101110110', '11010001110', '11000101110', '11011101000', '11011100010', '11011101110', '11101011000', '11101000110',
  '11100010110', '11101101000', '11101100010', '11100011010', '11101111010', '11001000010', '11110001010', '10100110000',
  '10100001100', '10010110000', '10010000110', '10000101100', '10000100110', '10110010000', '10110000100', '10011010000',
  '10011000010', '10000110100', '10000110010', '11000010010', '11001010000', '11110111010', '11000010100', '10001111010',
  '10100111100', '10010111100', '10010011110', '10111100100', '10011110100', '10011110010', '11110100100', '11110010100',
  '11110010010', '11011011110', '11011110110', '11110110110', '10101111000', '10100011110', '10001011110', '10111101000',
  '10111100010', '11110101000', '11110100010', '10111011110', '10111101110', '11101011110', '11110101110',
  '11010000100', // 103: START A
  '11010010000', // 104: START B
  '11010011100', // 105: START C
  '1100011101011' // 106: STOP
];

/**
 * Zgradi veljavno Code 128B SVG črtno kodo za tiskanje bazenske karte.
 */
function buildCode128Svg(value, { height = 46, barWidth = 1.6 } = {}) {
  const clean = String(value ?? '').trim().replace(/[^\x20-\x7E]/g, '');
  if (!clean) return '';

  const codes = [104]; // START B
  let checksum = 104;
  for (let i = 0; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // STOP

  const bits = codes.map((c) => CODE128_PATTERNS[c]).join('');
  const quietModules = 10;
  const totalModules = bits.length + quietModules * 2;
  const width = Math.ceil(totalModules * barWidth);

  const rects = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '1') {
      let run = 1;
      while (i + run < bits.length && bits[i + run] === '1') run += 1;
      const x = ((quietModules + i) * barWidth).toFixed(2);
      const w = (run * barWidth).toFixed(2);
      rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#0f172a"/>`);
      i += run;
    } else {
      i += 1;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Barcode ${clean}">${rects.join('')}</svg>`;
}

// ---------------------------------------------------------------------------
// Pomočniki za sliko (SLIKA BLOB) in kronologijo
// ---------------------------------------------------------------------------

function parseImageUploadBase64(rawBase64) {
  const s = String(rawBase64 || '').trim();
  if (!s) return null;
  const match = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/i.exec(s);
  const b64Payload = match ? match[1] : s;
  try {
    const buf = Buffer.from(b64Payload, 'base64');
    return buf.length > 0 ? buf : null;
  } catch (_) {
    return null;
  }
}

function detectImageMimeType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return 'application/octet-stream';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return 'image/jpeg';
}

async function extractBlobBuffer(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val)) return val.length > 0 ? val : null;
  if (val instanceof Uint8Array) return val.byteLength > 0 ? Buffer.from(val) : null;
  if (typeof val.getData === 'function') {
    const data = await val.getData();
    return data ? Buffer.from(data) : null;
  }
  if (typeof val.on === 'function') {
    const chunks = [];
    await new Promise((resolve, reject) => {
      val.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      val.on('end', resolve);
      val.on('error', reject);
    });
    const combined = Buffer.concat(chunks);
    return combined.length > 0 ? combined : null;
  }
  if (typeof val === 'string') {
    const buf = Buffer.from(val, 'base64');
    return buf.length > 0 ? buf : null;
  }
  return null;
}

function makeBlobBindValue(buf) {
  if (!Buffer.isBuffer(buf)) return null;
  const dialect = dbManager.getActiveDialect('GASTRO');
  const poolStatuses = typeof dbManager.getPoolStatus === 'function' ? dbManager.getPoolStatus() : [];
  const isMock = poolStatuses.length === 1 && poolStatuses[0]?.alias === 'MOCK';
  if (dialect.isOracle && !isMock) {
    try {
      const oracledb = require('oracledb');
      return { val: buf, type: oracledb.BLOB };
    } catch (_) {
      return buf;
    }
  }
  return buf;
}

async function logBazenKronologija(opis, user) {
  try {
    if (kronologijaService && typeof kronologijaService.logKronologija === 'function') {
      await kronologijaService.logKronologija({
        osebaId: toInt(user?.osebaId || user?.id, 0),
        opis: String(opis || '').slice(0, 240),
        force: true
      });
    }
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Dostop do baze (GASTRO.BAZENKARTE + DBRECEPC.OSEBJE)
// ---------------------------------------------------------------------------

async function fetchOsebjeNamesMap(osebaIds = []) {
  const uniqueIds = Array.from(new Set(osebaIds.map((x) => toInt(x, 0)).filter((x) => x > 0)));
  const map = new Map();
  if (!uniqueIds.length) return map;

  try {
    const placeholders = [];
    const binds = {};
    uniqueIds.slice(0, 200).forEach((id, idx) => {
      const k = `oid${idx}`;
      placeholders.push(`:${k}`);
      binds[k] = id;
    });
    const rows = await queryRunner.query(
      `SELECT OSEBA_ID, NAZIV FROM OSEBJE WHERE OSEBA_ID IN (${placeholders.join(', ')})`,
      binds,
      { db: 'DBRECEPC', skipAudit: true }
    );
    for (const r of rows) {
      map.set(toInt(r.OSEBA_ID, 0), String(r.NAZIV || '').trim());
    }
  } catch (_) {}
  return map;
}

function decorateBazenKartaRow(r, osebjeMap = new Map()) {
  const vk = toInt(r.VRSTAKARTE ?? r.VK, 0);
  const aktiven = toInt(r.AKTIVEN, 0);
  const aktiviralId = toInt(r.AKTIVIRAL_ID, 0);
  const reverzId = toInt(r.OSEBA_ID_REVERZ, 0);
  const bkartaId = toInt(r.BKARTA_ID, 0);

  return {
    ...r,
    BKARTA_ID: bkartaId || r.BKARTA_ID,
    VRSTAKARTE: vk,
    VRSTA_KARTE_LABEL: getVrstaKarteLabel(vk),
    AKTIVEN: aktiven,
    AKTIVEN_LABEL: getAktivenLabel(aktiven),
    DATUM_OD_ISO: formatIsoDate(r.DATUM_OD),
    DATUM_DO_ISO: formatIsoDate(r.DATUM_DO),
    DATUM_OD_SLO: formatSloDate(r.DATUM_OD),
    DATUM_DO_SLO: formatSloDate(r.DATUM_DO),
    DATUM_AKTIVACIJE_ISO: formatIsoDateTimeLocal(r.DATUM_AKTIVACIJE),
    DATUM_AKTIVACIJE_SLO: formatSloDateTime(r.DATUM_AKTIVACIJE),
    AKTIVIRAL_NAZIV: r.AKTIVIRAL_NAZIV || (aktiviralId > 0 ? osebjeMap.get(aktiviralId) || '' : ''),
    REVERZ_NAZIV: r.REVERZ_NAZIV || (reverzId > 0 ? osebjeMap.get(reverzId) || '' : ''),
    IMA_SLIKO: toInt(r.IMA_SLIKO, 0)
  };
}

async function getNextBkartaId({ vrstaKarte = null } = {}) {
  const vk = toInt(vrstaKarte, 0);
  try {
    const row = vk > 0
      ? await queryRunner.queryOne(
          'SELECT COALESCE(MAX(BKARTA_ID), 0) AS MAXKARTA FROM BAZENKARTE WHERE VRSTAKARTE = :vk',
          { vk },
          { db: 'GASTRO', skipAudit: true }
        )
      : null;
    const globalRow = await queryRunner.queryOne(
      'SELECT COALESCE(MAX(BKARTA_ID), 0) AS MAXKARTA FROM BAZENKARTE',
      {},
      { db: 'GASTRO', skipAudit: true }
    );
    const maxVal = Math.max(toInt(row?.MAXKARTA, 0), toInt(globalRow?.MAXKARTA, 0));
    return maxVal + 1;
  } catch (_) {
    return 1;
  }
}

/**
 * Privzeti opcijski datumski filter za pregled bazenskih kart:
 * DATUM_OD = danes - 1 dan, DATUM_DO = danes + 30 dni.
 */
function buildDefaultBazenDateFilter(now = new Date()) {
  const base = toDateOnly(now) || toDateOnly(new Date());
  const defaultOd = addDays(base, -1);
  const defaultDo = addDays(base, 30);
  return {
    datumOdIso: formatIsoDate(defaultOd),
    datumDoIso: formatIsoDate(defaultDo),
    datumOdSlo: formatSloDate(defaultOd),
    datumDoSlo: formatSloDate(defaultDo)
  };
}

/**
 * Seznam bazenskih kart s filtriranjem po VRSTAKARTE, AKTIVEN, opcijskem datumskem pogoju
 * (DATUM_OD / DATUM_DO) in iskalnem nizu `q`
 * (BKARTA_ID, RFID, IME, PRIIMEK, NASLOV, REFERENCA_AKTIVACIJE, NIVO4.NAZIV, NACPLAC.NAZIV).
 */
async function listBazenKarte({
  vrstaKarte = 0,
  aktiven = '',
  q = '',
  useDatum = false,
  datumOd = '',
  datumDo = '',
  limit = 500
} = {}) {
  const dialect = dbManager.getActiveDialect('GASTRO');
  const binds = {};
  const where = ['1=1'];

  const vk = toInt(vrstaKarte, 0);
  if (vk > 0) {
    binds.vrstaKarte = vk;
    where.push('A.VRSTAKARTE = :vrstaKarte');
  }

  const akt = toInt(aktiven, 0);
  if (akt === 1 || akt === 2) {
    binds.aktiven = akt;
    where.push('A.AKTIVEN = :aktiven');
  }

  if (useDatum) {
    const dtOd = toDateOnly(datumOd);
    const dtDo = toDateOnly(datumDo);
    if (dtOd) {
      binds.datumOd = dtOd;
      where.push('A.DATUM_OD >= :datumOd');
    }
    if (dtDo) {
      // Upošteva celoten končni dan (vključno z urami/minutami v Oracle DATE stolpcu DATUM_DO)
      binds.datumDoNext = addDays(dtDo, 1);
      where.push('A.DATUM_DO < :datumDoNext');
    }
  }

  const cleanQ = String(q || '').trim();
  if (cleanQ) {
    binds.qLike = `%${cleanQ.toUpperCase()}%`;
    where.push(
      `(${dialect.castVarchar('A.BKARTA_ID', 40)} LIKE :qLike` +
      ` OR UPPER(COALESCE(A.RFID, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(A.IME, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(A.PRIIMEK, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(A.NASLOV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(A.REFERENCA_AKTIVACIJE, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(E.NAZIV, '')) LIKE :qLike` +
      ` OR UPPER(COALESCE(B.NAZIV, '')) LIKE :qLike)`
    );
  }

  const selectColsWithOptional = `
    SELECT
      A.BKARTA_ID,
      A.VRSTAKARTE,
      A.RFID,
      A.AKTIVEN,
      A.KORISCENO,
      A.DATUM_OD,
      A.DATUM_DO,
      A.NIVO4_ID,
      E.NAZIV AS NIVO4_NAZIV,
      A.KOLICINA,
      A.CENA,
      A.PLACILO_ID,
      B.NAZIV AS PLACILO_NAZIV,
      A.STRM_ID,
      SM.NAZIV AS STRM_NAZIV,
      A.RACUN_ID,
      A.PRODAJA_RACUN_ID,
      A.IME,
      A.PRIIMEK,
      A.NASLOV,
      A.REFERENCA_AKTIVACIJE,
      A.AKTIVIRAL_ID,
      A.DATUM_AKTIVACIJE,
      A.STKORISCENJ,
      A.STKORISCENJ_INI,
      A.VELJAVNODNI,
      A.OSEBA_ID_REVERZ,
      CASE WHEN A.SLIKA IS NOT NULL THEN 1 ELSE 0 END AS IMA_SLIKO
    FROM BAZENKARTE A
    LEFT JOIN NIVO4 E ON E.NIVO4_ID = A.NIVO4_ID
    LEFT JOIN NACPLAC B ON B.PLACILO_ID = A.PLACILO_ID
    LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = A.STRM_ID
    WHERE ${where.join(' AND ')}
    ORDER BY A.BKARTA_ID DESC
  `;

  let rows;
  try {
    const sql = dialect.limitQuery(selectColsWithOptional, limit);
    rows = await queryRunner.query(sql, binds, { db: 'GASTRO' });
  } catch (_) {
    // Rezervna poizvedba za starejše sheme brez stolpca SLIKA ali STKORISCENJ_INI
    const fallbackSql = dialect.limitQuery(
      `SELECT
         A.BKARTA_ID, A.VRSTAKARTE, A.RFID, A.AKTIVEN, A.KORISCENO,
         A.DATUM_OD, A.DATUM_DO, A.NIVO4_ID, E.NAZIV AS NIVO4_NAZIV,
         A.KOLICINA, A.CENA, A.PLACILO_ID, B.NAZIV AS PLACILO_NAZIV,
         A.STRM_ID, SM.NAZIV AS STRM_NAZIV,
         A.RACUN_ID, A.PRODAJA_RACUN_ID, A.IME, A.PRIIMEK, A.NASLOV,
         A.REFERENCA_AKTIVACIJE, A.AKTIVIRAL_ID, A.DATUM_AKTIVACIJE,
         A.STKORISCENJ, A.VELJAVNODNI, A.OSEBA_ID_REVERZ,
         0 AS IMA_SLIKO
       FROM BAZENKARTE A
       LEFT JOIN NIVO4 E ON E.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN NACPLAC B ON B.PLACILO_ID = A.PLACILO_ID
       LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = A.STRM_ID
       WHERE ${where.join(' AND ')}
       ORDER BY A.BKARTA_ID DESC`,
      limit
    );
    rows = await queryRunner.query(fallbackSql, binds, { db: 'GASTRO' });
  }

  const osebjeIds = [];
  for (const r of rows) {
    if (toInt(r.AKTIVIRAL_ID, 0) > 0) osebjeIds.push(toInt(r.AKTIVIRAL_ID, 0));
    if (toInt(r.OSEBA_ID_REVERZ, 0) > 0) osebjeIds.push(toInt(r.OSEBA_ID_REVERZ, 0));
  }
  const osebjeMap = await fetchOsebjeNamesMap(osebjeIds);
  return rows.map((r) => decorateBazenKartaRow(r, osebjeMap));
}

async function getBazenKartaById(bkartaId) {
  const id = toInt(bkartaId, 0);
  if (id <= 0) return null;

  let row;
  try {
    row = await queryRunner.queryOne(
      `SELECT
         A.BKARTA_ID, A.VRSTAKARTE, A.RFID, A.AKTIVEN, A.KORISCENO,
         A.DATUM_OD, A.DATUM_DO, A.NIVO4_ID, E.NAZIV AS NIVO4_NAZIV,
         A.KOLICINA, A.CENA, A.PLACILO_ID, B.NAZIV AS PLACILO_NAZIV,
         A.STRM_ID, SM.NAZIV AS STRM_NAZIV,
         A.RACUN_ID, A.PRODAJA_RACUN_ID, A.IME, A.PRIIMEK, A.NASLOV,
         A.REFERENCA_AKTIVACIJE, A.AKTIVIRAL_ID, A.DATUM_AKTIVACIJE,
         A.STKORISCENJ, A.STKORISCENJ_INI, A.VELJAVNODNI, A.OSEBA_ID_REVERZ,
         CASE WHEN A.SLIKA IS NOT NULL THEN 1 ELSE 0 END AS IMA_SLIKO
       FROM BAZENKARTE A
       LEFT JOIN NIVO4 E ON E.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN NACPLAC B ON B.PLACILO_ID = A.PLACILO_ID
       LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = A.STRM_ID
       WHERE A.BKARTA_ID = :id`,
      { id },
      { db: 'GASTRO' }
    );
  } catch (_) {
    row = await queryRunner.queryOne(
      `SELECT
         A.BKARTA_ID, A.VRSTAKARTE, A.RFID, A.AKTIVEN, A.KORISCENO,
         A.DATUM_OD, A.DATUM_DO, A.NIVO4_ID, E.NAZIV AS NIVO4_NAZIV,
         A.KOLICINA, A.CENA, A.PLACILO_ID, B.NAZIV AS PLACILO_NAZIV,
         A.STRM_ID, SM.NAZIV AS STRM_NAZIV,
         A.RACUN_ID, A.PRODAJA_RACUN_ID, A.IME, A.PRIIMEK, A.NASLOV,
         A.REFERENCA_AKTIVACIJE, A.AKTIVIRAL_ID, A.DATUM_AKTIVACIJE,
         A.STKORISCENJ, A.VELJAVNODNI, A.OSEBA_ID_REVERZ,
         0 AS IMA_SLIKO
       FROM BAZENKARTE A
       LEFT JOIN NIVO4 E ON E.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN NACPLAC B ON B.PLACILO_ID = A.PLACILO_ID
       LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = A.STRM_ID
       WHERE A.BKARTA_ID = :id`,
      { id },
      { db: 'GASTRO' }
    );
  }

  if (!row) return null;
  const osebjeMap = await fetchOsebjeNamesMap([row.AKTIVIRAL_ID, row.OSEBA_ID_REVERZ]);
  return decorateBazenKartaRow(row, osebjeMap);
}

/**
 * Vrne binarno sliko (SLIKA BLOB) in zaznan MIME tip za `GET /moduli/bazen/:id/slika`.
 */
async function getBazenKartaSlika(bkartaId) {
  const id = toInt(bkartaId, 0);
  if (id <= 0) return null;

  try {
    const row = await queryRunner.queryOne(
      'SELECT SLIKA FROM BAZENKARTE WHERE BKARTA_ID = :id',
      { id },
      { db: 'GASTRO', skipAudit: true }
    );
    if (!row || !row.SLIKA) return null;
    const buffer = await extractBlobBuffer(row.SLIKA);
    if (!buffer || buffer.length === 0) return null;
    return {
      buffer,
      mimeType: detectImageMimeType(buffer)
    };
  } catch (_) {
    return null;
  }
}

/**
 * Ustvari ali posodobi zapis v BAZENKARTE (vsa polja + opcijska slika + kronologija).
 */
async function saveBazenKarta(payload = {}, user = null) {
  const origId = toInt(payload._origBkartaId, 0);
  const isEdit = origId > 0;

  let bkartaId = isEdit ? origId : toInt(payload.BKARTA_ID, 0);
  if (!isEdit && bkartaId <= 0) {
    bkartaId = await getNextBkartaId({ vrstaKarte: payload.VRSTAKARTE });
  }

  const check = validateBazenKarta({ ...payload, BKARTA_ID: bkartaId });
  if (!check.valid) {
    return { ok: false, errors: check.errors, warnings: check.warnings };
  }

  const vrstaKarte = toInt(payload.VRSTAKARTE, 1);
  const rfid = cleanCp1250Str(payload.RFID, 25);
  const aktiven = toInt(payload.AKTIVEN, [1, 3, 5].includes(vrstaKarte) ? 2 : 1);
  const korisceno = toInt(payload.KORISCENO, 1);
  const datumOd = toDateOnly(payload.DATUM_OD);
  const datumDo = toDateOnly(payload.DATUM_DO);
  const nivo4Id = toInt(payload.NIVO4_ID, 0);
  const kolicina = toNum(payload.KOLICINA, 1);
  const cena = round2(toNum(payload.CENA, 0));
  const placiloId = toNullableInt(payload.PLACILO_ID);
  const strmId = toNullableInt(payload.STRM_ID);
  const ime = cleanCp1250Str(payload.IME, 50);
  const priimek = cleanCp1250Str(payload.PRIIMEK, 50);
  const naslov = cleanCp1250Str(payload.NASLOV, 300);
  const referencaAktivacije = cleanCp1250Str(payload.REFERENCA_AKTIVACIJE, 100);
  const defaultOsebaId = toInt(user?.osebaId || user?.id, 0) || null;
  const aktiviralId = toNullableInt(payload.AKTIVIRAL_ID) ?? defaultOsebaId;
  const datumAktivacije = toDateTime(payload.DATUM_AKTIVACIJE) || new Date();
  const stKoriscenj = toInt(payload.STKORISCENJ, 1);
  // V Delphi tblBazenKarteBeforePost: STKORISCENJ_INI := STKORISCENJ (če ni izrecno drugače podan)
  const hasExplicitIni =
    payload.STKORISCENJ_INI !== undefined &&
    payload.STKORISCENJ_INI !== null &&
    String(payload.STKORISCENJ_INI).trim() !== '';
  const veljavnoDni = toInt(payload.VELJAVNODNI, 365);
  const osebaIdReverz = toNullableInt(payload.OSEBA_ID_REVERZ) ?? 0;

  const slikaBuf = parseImageUploadBase64(payload.slikaBase64);
  const clearSlika = payload.clearSlika === '1' || payload.clearSlika === true;

  const binds = {
    bkartaId,
    vrstaKarte,
    rfid,
    aktiven,
    korisceno,
    datumOd,
    datumDo,
    nivo4Id,
    kolicina,
    cena,
    placiloId,
    strmId,
    ime,
    priimek,
    naslov,
    referencaAktivacije,
    aktiviralId,
    datumAktivacije,
    stKoriscenj,
    stKoriscenjIni: stKoriscenj,
    veljavnoDni,
    osebaIdReverz
  };

  if (isEdit) {
    const beforeRow = await getBazenKartaById(bkartaId);
    if (!beforeRow) {
      return { ok: false, errors: [`Bazenska karta [${bkartaId}] ne obstaja.`] };
    }

    // Če uporabnik spremeni STKORISCENJ, uskladimo STKORISCENJ_INI po tblBazenKarteBeforePost, razen če je eksplicitno spremenil STKORISCENJ_INI
    const prevStKor = toInt(beforeRow.STKORISCENJ, 1);
    const prevIni = toInt(beforeRow.STKORISCENJ_INI, prevStKor);
    if (stKoriscenj !== prevStKor && (!hasExplicitIni || toInt(payload.STKORISCENJ_INI, prevIni) === prevIni)) {
      binds.stKoriscenjIni = stKoriscenj;
    } else if (hasExplicitIni) {
      binds.stKoriscenjIni = toInt(payload.STKORISCENJ_INI, stKoriscenj);
    }

    await queryRunner.execute(
      `UPDATE BAZENKARTE
       SET VRSTAKARTE = :vrstaKarte,
           RFID = :rfid,
           AKTIVEN = :aktiven,
           KORISCENO = :korisceno,
           DATUM_OD = :datumOd,
           DATUM_DO = :datumDo,
           NIVO4_ID = :nivo4Id,
           KOLICINA = :kolicina,
           CENA = :cena,
           PLACILO_ID = :placiloId,
           STRM_ID = :strmId,
           IME = :ime,
           PRIIMEK = :priimek,
           NASLOV = :naslov,
           REFERENCA_AKTIVACIJE = :referencaAktivacije,
           AKTIVIRAL_ID = :aktiviralId,
           DATUM_AKTIVACIJE = :datumAktivacije,
           STKORISCENJ = :stKoriscenj,
           STKORISCENJ_INI = :stKoriscenjIni,
           VELJAVNODNI = :veljavnoDni,
           OSEBA_ID_REVERZ = :osebaIdReverz
       WHERE BKARTA_ID = :bkartaId`,
      binds,
      { db: 'GASTRO', userContext: user }
    );

    if (slikaBuf) {
      await queryRunner.execute(
        'UPDATE BAZENKARTE SET SLIKA = :slika WHERE BKARTA_ID = :bkartaId',
        { slika: makeBlobBindValue(slikaBuf), bkartaId },
        { db: 'GASTRO', userContext: user }
      );
    } else if (clearSlika) {
      await queryRunner.execute(
        'UPDATE BAZENKARTE SET SLIKA = NULL WHERE BKARTA_ID = :bkartaId',
        { bkartaId },
        { db: 'GASTRO', userContext: user }
      );
    }

    await logBazenKronologija(
      `KASASIFRANTI [BAZENKARTE] Uredi #${bkartaId} (VK=${vrstaKarte}, Koriščenje INI ${prevIni} -> Koriščenje ${stKoriscenj})`,
      user
    );
  } else {
    if (hasExplicitIni) {
      binds.stKoriscenjIni = toInt(payload.STKORISCENJ_INI, stKoriscenj);
    }
    const existing = await queryRunner.queryOne(
      'SELECT BKARTA_ID FROM BAZENKARTE WHERE BKARTA_ID = :bkartaId',
      { bkartaId },
      { db: 'GASTRO', skipAudit: true }
    );
    if (existing) {
      return { ok: false, errors: [`Bazenska karta s številko [${bkartaId}] že obstaja.`] };
    }

    await queryRunner.execute(
      `INSERT INTO BAZENKARTE (
         BKARTA_ID, VRSTAKARTE, RFID, AKTIVEN, KORISCENO,
         DATUM_OD, DATUM_DO, NIVO4_ID, KOLICINA, CENA,
         PLACILO_ID, STRM_ID, IME, PRIIMEK, NASLOV,
         REFERENCA_AKTIVACIJE, AKTIVIRAL_ID, DATUM_AKTIVACIJE,
         STKORISCENJ, STKORISCENJ_INI, VELJAVNODNI, OSEBA_ID_REVERZ
       ) VALUES (
         :bkartaId, :vrstaKarte, :rfid, :aktiven, :korisceno,
         :datumOd, :datumDo, :nivo4Id, :kolicina, :cena,
         :placiloId, :strmId, :ime, :priimek, :naslov,
         :referencaAktivacije, :aktiviralId, :datumAktivacije,
         :stKoriscenj, :stKoriscenjIni, :veljavnoDni, :osebaIdReverz
       )`,
      binds,
      { db: 'GASTRO', userContext: user }
    );

    if (slikaBuf) {
      await queryRunner.execute(
        'UPDATE BAZENKARTE SET SLIKA = :slika WHERE BKARTA_ID = :bkartaId',
        { slika: makeBlobBindValue(slikaBuf), bkartaId },
        { db: 'GASTRO', userContext: user }
      );
    }

    await logBazenKronologija(
      `KASASIFRANTI [BAZENKARTE] Nova karta #${bkartaId} (VK=${vrstaKarte}, NIVO4=${nivo4Id}, Cena=${cena})`,
      user
    );
  }

  return {
    ok: true,
    bkartaId,
    warnings: check.warnings
  };
}

/**
 * Brisanje posamezne bazenske karte (BAZENKARTE).
 */
async function deleteBazenKarta(bkartaId, user = null) {
  const id = toInt(bkartaId, 0);
  if (id <= 0) {
    return { ok: false, errors: ['Številka karte za brisanje ni veljavna.'] };
  }

  const existing = await queryRunner.queryOne(
    'SELECT BKARTA_ID, VRSTAKARTE, RACUN_ID, PRODAJA_RACUN_ID, IME, PRIIMEK FROM BAZENKARTE WHERE BKARTA_ID = :id',
    { id },
    { db: 'GASTRO' }
  );
  if (!existing) {
    return { ok: false, errors: [`Bazenska karta [${id}] ne obstaja.`] };
  }

  await queryRunner.execute(
    'DELETE FROM BAZENKARTE WHERE BKARTA_ID = :id',
    { id },
    { db: 'GASTRO', userContext: user }
  );

  await logBazenKronologija(
    `KASASIFRANTI [BAZENKARTE] Izbrisana karta #${id} (VK=${existing.VRSTAKARTE || ''}, ${[existing.IME, existing.PRIIMEK].filter(Boolean).join(' ')})`,
    user
  );
  return { ok: true, bkartaId: id };
}

/**
 * Paketno kreiranje kart / serijskih kart v transakciji (port TfrmBazenKarte.btnKreirajKuponeClick).
 * Podpira razpon `odKarte..doKarte` ali `count` kart od `MAX(BKARTA_ID) + 1`.
 */
async function batchCreateBazenKarte(payload = {}, user = null) {
  const vrstaKarte = [1, 2, 3, 4, 5, 6].includes(toInt(payload.vrstaKarte ?? payload.VRSTAKARTE, 3))
    ? toInt(payload.vrstaKarte ?? payload.VRSTAKARTE, 3)
    : 3;
  const aktiven = toInt(payload.aktiven ?? payload.AKTIVEN, 2);
  const nivo4Id = toInt(payload.nivo4Id ?? payload.NIVO4_ID, 0);
  const datumOd = toDateOnly(payload.datumOd ?? payload.DATUM_OD);
  const datumDo = toDateOnly(payload.datumDo ?? payload.DATUM_DO);
  const rawCena = String(payload.cena ?? payload.CENA ?? '0').trim().replace(',', '.');
  const cena = Number(rawCena === '' ? '0' : rawCena);
  const placiloId = toNullableInt(payload.placiloId ?? payload.PLACILO_ID);
  const strmId = toNullableInt(payload.strmId ?? payload.STRM_ID);
  const osebaIdReverz = toInt(payload.osebaIdReverz ?? payload.OSEBA_ID_REVERZ, 0);
  const stKoriscenj = Math.max(1, toInt(payload.stKoriscenj ?? payload.STKORISCENJ, 1));
  const veljavnoDni = Math.max(1, toInt(payload.veljavnoDni ?? payload.VELJAVNODNI, 365));

  const errors = [];
  if (![1, 2].includes(aktiven)) {
    errors.push('Aktivnost mora biti 1 (koriščenje) ali 2 (prodaja).');
  }
  if (nivo4Id <= 0) {
    errors.push('Artikel (NIVO4 ID) je obvezen za paketno kreiranje kart.');
  }
  if (!datumOd) {
    errors.push('Datum OD je obvezen.');
  }
  if (!datumDo) {
    errors.push('Datum DO je obvezen.');
  }
  if (datumOd && datumDo && datumDo.getTime() < datumOd.getTime()) {
    errors.push('Datum DO ne sme biti manjši od datuma OD.');
  }
  if (!Number.isFinite(cena) || cena < 0) {
    errors.push('Cena ni pravilna — preverite decimalno vejico.');
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const aktiviralId = toInt(user?.osebaId || user?.id, 0) || null;
  const now = new Date();

  const txResult = await queryRunner.withTransaction(
    async (tx) => {
      const maxRow = await tx.queryOne('SELECT COALESCE(MAX(BKARTA_ID), 0) AS MAXKARTA FROM BAZENKARTE');
      const maxBkartaId = toInt(maxRow?.MAXKARTA, 0);

      const batchRange = buildBatchCardIds({
        odKarte: payload.odKarte ?? payload.ODKARTE,
        doKarte: payload.doKarte ?? payload.DOKARTE,
        count: payload.count ?? payload.steviloKart,
        preferCount: payload.batchMode === 'count',
        maxBkartaId
      });

      if (!batchRange.ok) {
        return { ok: false, errors: batchRange.errors };
      }

      const existingRows = await tx.query(
        'SELECT BKARTA_ID FROM BAZENKARTE WHERE BKARTA_ID >= :odKarte AND BKARTA_ID <= :doKarte',
        { odKarte: batchRange.odKarte, doKarte: batchRange.doKarte }
      );
      const existingSet = new Set(existingRows.map((r) => toInt(r.BKARTA_ID, 0)));

      let createdCount = 0;
      let skippedCount = 0;

      for (const cardId of batchRange.ids) {
        if (existingSet.has(cardId)) {
          skippedCount += 1;
          continue;
        }
        await tx.execute(
          `INSERT INTO BAZENKARTE (
             BKARTA_ID, VRSTAKARTE, AKTIVEN, KORISCENO,
             DATUM_OD, DATUM_DO, NIVO4_ID, KOLICINA, CENA,
             PLACILO_ID, STRM_ID, AKTIVIRAL_ID, DATUM_AKTIVACIJE,
             STKORISCENJ, STKORISCENJ_INI, VELJAVNODNI, OSEBA_ID_REVERZ
           ) VALUES (
             :cardId, :vrstaKarte, :aktiven, 1,
             :datumOd, :datumDo, :nivo4Id, 1, :cena,
             :placiloId, :strmId, :aktiviralId, :now,
             :stKoriscenj, :stKoriscenj, :veljavnoDni, :osebaIdReverz
           )`,
          {
            cardId,
            vrstaKarte,
            aktiven,
            datumOd,
            datumDo,
            nivo4Id,
            cena: round2(cena),
            placiloId,
            strmId,
            aktiviralId,
            now,
            stKoriscenj,
            veljavnoDni,
            osebaIdReverz
          }
        );
        createdCount += 1;
      }

      return {
        ok: true,
        odKarte: batchRange.odKarte,
        doKarte: batchRange.doKarte,
        createdCount,
        skippedCount
      };
    },
    'GASTRO',
    user
  );

  if (!txResult.ok) {
    return txResult;
  }

  await logBazenKronologija(
    `KASASIFRANTI [BAZENKARTE] Paketno kreiranje ${txResult.odKarte}..${txResult.doKarte} (VK=${vrstaKarte}, NIVO4=${nivo4Id}, kreirano=${txResult.createdCount}, preskočeno=${txResult.skippedCount})`,
    user
  );

  return txResult;
}

/**
 * Določi osebo za reverz na seriji kart (port TfrmBazenKarte.btnOsebaReverzUpdateClick):
 * UPDATE BAZENKARTE SET OSEBA_ID_REVERZ = :osebaId WHERE BKARTA_ID >= :odKarte AND BKARTA_ID <= :doKarte AND VRSTAKARTE = 3
 */
async function updateReverzRange({ odKarte, doKarte, osebaId } = {}, user = null) {
  const odk = toInt(odKarte, 0);
  const dok = toInt(doKarte, 0);
  const oid = toInt(osebaId, 0);

  const errors = [];
  if (odk <= 0) errors.push('Začetna številka karte (OD karte) mora biti večja od 0.');
  if (dok < odk) errors.push('Končna številka karte (DO karte) mora biti večja ali enaka začetni.');
  if (oid <= 0) errors.push('Oseba za reverz (OSEBA_ID) mora biti izbrana.');
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const res = await queryRunner.execute(
    `UPDATE BAZENKARTE
     SET OSEBA_ID_REVERZ = :osebaId
     WHERE BKARTA_ID >= :odKarte
       AND BKARTA_ID <= :doKarte
       AND VRSTAKARTE = 3`,
    { osebaId: oid, odKarte: odk, doKarte: dok },
    { db: 'GASTRO', userContext: user }
  );

  await logBazenKronologija(
    `KASASIFRANTI [BAZENKARTE] Določen reverz OSEBA_ID=${oid} za serijo ${odk}..${dok} (VRSTAKARTE=3, posodobljenih=${res.rowsAffected})`,
    user
  );

  return {
    ok: true,
    odKarte: odk,
    doKarte: dok,
    osebaId: oid,
    rowsAffected: res.rowsAffected
  };
}

/**
 * Naloži karte za tiskanje (posamezna karta `id` ali razpon `od..do`).
 */
async function loadCardsForPrint({ id = null, odKarte = null, doKarte = null, limit = 500 } = {}) {
  const dialect = dbManager.getActiveDialect('GASTRO');
  const singleId = toInt(id, 0);
  let rows = [];

  if (singleId > 0) {
    const one = await getBazenKartaById(singleId);
    rows = one ? [one] : [];
  } else {
    const odk = toInt(odKarte, 0);
    const dok = toInt(doKarte, odk);
    if (odk <= 0 || dok < odk) {
      return [];
    }
    const sql = dialect.limitQuery(
      `SELECT
         A.BKARTA_ID, A.VRSTAKARTE, A.RFID, A.AKTIVEN, A.KORISCENO,
         A.DATUM_OD, A.DATUM_DO, A.NIVO4_ID, E.NAZIV AS NIVO4_NAZIV,
         A.KOLICINA, A.CENA, A.PLACILO_ID, B.NAZIV AS PLACILO_NAZIV,
         A.STRM_ID, SM.NAZIV AS STRM_NAZIV,
         A.IME, A.PRIIMEK, A.NASLOV, A.REFERENCA_AKTIVACIJE,
         A.STKORISCENJ, A.VELJAVNODNI, A.OSEBA_ID_REVERZ
       FROM BAZENKARTE A
       LEFT JOIN NIVO4 E ON E.NIVO4_ID = A.NIVO4_ID
       LEFT JOIN NACPLAC B ON B.PLACILO_ID = A.PLACILO_ID
       LEFT JOIN STR_MESTO SM ON SM.STR_MESTO_ID = A.STRM_ID
       WHERE A.BKARTA_ID >= :odk AND A.BKARTA_ID <= :dok
       ORDER BY A.BKARTA_ID ASC`,
      Math.min(1000, Math.max(1, toInt(limit, 500)))
    );
    const rawRows = await queryRunner.query(sql, { odk, dok }, { db: 'GASTRO' });
    const osebjeMap = await fetchOsebjeNamesMap(rawRows.map((r) => r.OSEBA_ID_REVERZ));
    rows = rawRows.map((r) => decorateBazenKartaRow(r, osebjeMap));
  }

  return rows.map((r) => ({
    ...r,
    BARCODE_SVG: buildCode128Svg(String(r.BKARTA_ID))
  }));
}

module.exports = {
  VRSTA_KARTE_CODES,
  VRSTA_KARTE_OPTIONS,
  VRSTA_KARTE_FILTER_TABS,
  AKTIVEN_OPTIONS,
  MAX_BATCH_CARDS,
  toInt,
  toNullableInt,
  toNum,
  toDateOnly,
  addDays,
  formatIsoDate,
  formatSloDate,
  formatSloDateTime,
  getVrstaKarteLabel,
  getAktivenLabel,
  getBazenIniRules,
  buildDefaultBazenDateFilter,
  buildDefaultBazenKarta,
  validateBazenKarta,
  buildBatchCardIds,
  buildCode128Svg,
  parseImageUploadBase64,
  detectImageMimeType,
  listBazenKarte,
  getBazenKartaById,
  getBazenKartaSlika,
  getNextBkartaId,
  saveBazenKarta,
  deleteBazenKarta,
  batchCreateBazenKarte,
  updateReverzRange,
  loadCardsForPrint
};
