'use strict';

const iconv = require('iconv-lite');
const { TextDecoder } = require('node:util');
const { dbManager, queryRunner, iniService, kronologijaService, cp1250Text } = require('@ros/core');
const rosSkupni = require('@ros/skupni');

// ---------------------------------------------------------------------------
// Konstante in ločila (iz FormUvoz4pot.dfm + UnitwpsCsvParser.pas)
// ---------------------------------------------------------------------------

const SEPARATOR_OPTIONS = [
  { code: 'semicolon', char: ';', label: "Podpičje ';'" },
  { code: 'comma', char: ',', label: "Vejica ','" },
  { code: 'pipe', char: '|', label: "Navpičnica '|'" },
  { code: 'colon', char: ':', label: "Dvopičje ':'" },
  { code: 'space', char: ' ', label: "Presledek ' '" },
  { code: 'quote', char: '"', label: 'Narekovaj \'"\'' },
  { code: 'tab', char: '\t', label: 'Tabulator (TAB)' }
];

const POSITIONAL_DEFAULT_HEADERS = ['MS', 'ID16ROS', 'PRIIMEK', 'IME', 'DAVCNA', 'AKTIVNOST'];

function toInt(val, def = 0) {
  if (val === undefined || val === null || String(val).trim() === '') return def;
  const n = parseInt(String(val).trim(), 10);
  return Number.isFinite(n) ? n : def;
}

function cleanCp1250(val, maxLen = 0) {
  const raw = String(val ?? '').trim();
  if (!raw) return '';
  if (cp1250Text && typeof cp1250Text.sanitizeForCp1250 === 'function') {
    return cp1250Text.sanitizeForCp1250(raw, { maxLen, trim: true });
  }
  return maxLen > 0 ? raw.slice(0, maxLen).trim() : raw;
}

function resolveSeparator(sep) {
  if (sep === '\t') return '\t';
  if (sep === ' ') return ' ';
  const raw = String(sep ?? ';');
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'tab' || trimmed === '\\t') return '\t';
  if (trimmed === 'space') return ' ';
  if (trimmed === 'comma' || raw === ',') return ',';
  if (trimmed === 'semicolon' || raw === ';') return ';';
  if (trimmed === 'pipe' || raw === '|') return '|';
  if (trimmed === 'colon' || raw === ':') return ':';
  if (trimmed === 'quote' || raw === '"' || raw === "'") return raw === "'" ? "'" : '"';
  return raw.length === 1 ? raw : ';';
}

function resolveSeparatorCode(sep) {
  const ch = resolveSeparator(sep);
  const found = SEPARATOR_OPTIONS.find((o) => o.char === ch);
  return found ? found.code : 'semicolon';
}

// ---------------------------------------------------------------------------
// Preverjanje pravic urejanja šifranta OSEBJE
// ---------------------------------------------------------------------------

function canEditKadrisOsebje(user) {
  if (!user || user.readOnly) return false;
  if (user.isAdmin || user.isXXL) return true;

  if (user.sifrantiPermissions) {
    const osebjeDef = rosSkupni.getSharedSifrantBySlug ? rosSkupni.getSharedSifrantBySlug('osebje') : null;
    if (osebjeDef && typeof rosSkupni.resolveSifrantPermissions === 'function') {
      const perms = rosSkupni.resolveSifrantPermissions({ ...osebjeDef, requiresXXL: false }, user);
      return Boolean(perms.canEditAny || perms.canEdit);
    }
    if (user.sifrantiPermissions.canEdit === false) return false;
    if (Array.isArray(user.sifrantiPermissions.deniedSlugs) && user.sifrantiPermissions.deniedSlugs.includes('osebje')) {
      return false;
    }
    const slugPerm = user.sifrantiPermissions.bySlug?.osebje;
    if (slugPerm && (slugPerm.canView === false || slugPerm.canEdit === false)) return false;
    return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Dekodiranje CP1250 (EE8MSWIN1250) / UTF-8 CSV vsebine
// ---------------------------------------------------------------------------

/**
 * Varno dekodira Buffer v JS niz:
 * - odstrani UTF-8 BOM (če obstaja),
 * - v načinu 'auto' preveri veljavnost večbajtnih UTF-8 zaporedij in ob napaki
 *   samodejno dekodira kot Windows-1250 (EE8MSWIN1250), tako da šumniki č, š, ž, Č, Š, Ž, ć, đ
 *   niso nikoli poškodovani.
 */
function decodeKadrisCsvBuffer(buf, encoding = 'auto') {
  if (!Buffer.isBuffer(buf)) {
    return String(buf ?? '').replace(/^\uFEFF/, '');
  }
  if (buf.length === 0) return '';

  // UTF-8 BOM (EF BB BF)
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }

  const mode = String(encoding || 'auto').trim().toLowerCase();
  if (mode === 'cp1250' || mode === 'win1250' || mode === 'windows-1250' || mode === 'ee8mswin1250') {
    return iconv.decode(buf, 'win1250');
  }
  if (mode === 'utf8' || mode === 'utf-8') {
    return buf.toString('utf8').replace(/^\uFEFF/, '');
  }

  // Samodejna detekcija UTF-8 vs Windows-1250
  let hasHighBytes = false;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] >= 0x80) {
      hasHighBytes = true;
      break;
    }
  }
  if (!hasHighBytes) {
    return buf.toString('utf8');
  }

  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
    return strictUtf8.decode(buf).replace(/^\uFEFF/, '');
  } catch (_) {
    return iconv.decode(buf, 'win1250');
  }
}

function extractCsvTextFromInput(input, encoding = 'auto') {
  if (Buffer.isBuffer(input)) {
    return decodeKadrisCsvBuffer(input, encoding);
  }
  if (typeof input === 'string') {
    return input.replace(/^\uFEFF/, '');
  }
  if (input && typeof input === 'object') {
    const rawB64 = String(input.fileBase64 || '').trim();
    if (rawB64) {
      const m = /^data:[^;]*;base64,(.+)$/i.exec(rawB64);
      const b64 = m ? m[1] : rawB64;
      const buf = Buffer.from(b64, 'base64');
      return decodeKadrisCsvBuffer(buf, input.encoding || encoding);
    }
    if (input.csvText !== undefined && input.csvText !== null) {
      return String(input.csvText).replace(/^\uFEFF/, '');
    }
  }
  return '';
}

// ---------------------------------------------------------------------------
// Razčlenjevanje CSV (port UnitwpsCsvParser.ParseCSVLine + FormUvoz4pot.PripraviPodatke)
// ---------------------------------------------------------------------------

function parseKadrisCsvLine(line, separator = ';') {
  if (!line || line.length === 0) return [];
  const sep = resolveSeparator(separator);

  // Posebni primer, kadar je za ločilo izbran sam narekovaj '"'
  if (sep === '"') {
    return line.split('"').map((s) => s.trim());
  }

  const fields = [];
  const len = line.length;
  let state = 0;
  let field = '';

  for (let i = 0; i < len; i += 1) {
    const ch = line[i];
    if (state === 0) {
      field = '';
      if (ch === '"') {
        state = 2;
      } else if (ch === sep) {
        fields.push(field);
        if (i === len - 1) fields.push('');
      } else {
        field = ch;
        state = 1;
        if (i === len - 1) fields.push(field);
      }
    } else if (state === 1) {
      if (ch === sep) {
        fields.push(field);
        if (i === len - 1) {
          fields.push('');
        } else {
          state = 0;
        }
      } else {
        field += ch;
        if (i === len - 1) fields.push(field);
      }
    } else if (state === 2) {
      if (ch === '"') {
        if (i < len - 1) {
          if (line[i + 1] === sep) {
            state = 1;
          } else if (line[i + 1] === '"') {
            state = 3;
          } else {
            state = 1;
          }
        } else {
          fields.push(field);
        }
      } else {
        field += ch;
        if (i === len - 1) fields.push(field);
      }
    } else if (state === 3) {
      if (ch === '"') {
        field += '"';
        state = 2;
        if (i === len - 1) fields.push(field);
      }
    }
  }

  return fields;
}

function findHeaderKey(upperMap, candidates = []) {
  for (const cand of candidates) {
    const k = upperMap.get(cand.toUpperCase());
    if (k !== undefined) return k;
  }
  return null;
}

/**
 * Razčleni Kadris / 4. Pot CSV datoteko (iz niza, Bufferja ali `{ fileBase64, csvText }`).
 */
function parseKadrisCsv(input, options = {}) {
  const sep = resolveSeparator(options.separator ?? ';');
  const hasHeader = options.hasHeader !== undefined ? Boolean(options.hasHeader) : true;
  const encoding = options.encoding || 'auto';

  const text = extractCsvTextFromInput(input, encoding);
  const rawLines = text
    .split(/\r\n|\n|\r/)
    .filter((ln) => String(ln).trim() !== '');

  if (rawLines.length === 0) {
    return {
      headers: [],
      rows: [],
      separator: sep,
      hasHeader,
      decodedText: text
    };
  }

  let headers = [];
  let startIdx = 0;

  if (hasHeader) {
    const headerCells = parseKadrisCsvLine(rawLines[0], sep);
    const seen = new Set();
    headers = headerCells.map((cell, idx) => {
      const clean = String(cell || '').trim();
      let name = clean || `POLJE ${idx}`;
      if (seen.has(name.toUpperCase())) {
        name = `${name}_${idx}`;
      }
      seen.add(name.toUpperCase());
      return name;
    });
    startIdx = 1;
  } else {
    const firstCells = parseKadrisCsvLine(rawLines[0], sep);
    headers = firstCells.map((_, idx) => POSITIONAL_DEFAULT_HEADERS[idx] || `POLJE ${idx}`);
    startIdx = 0;
  }

  const upperToOrig = new Map();
  headers.forEach((h) => upperToOrig.set(h.trim().toUpperCase(), h));

  const msCol = findHeaderKey(upperToOrig, ['MS', 'KNJIG_SIFRA', 'MATICNA', 'MATICNA_ST']);
  const cardCol = findHeaderKey(upperToOrig, ['ID16ROS', 'ID16', 'KARTICA_ID', 'RFID']);
  const imeCol = findHeaderKey(upperToOrig, ['IME']);
  const priimekCol = findHeaderKey(upperToOrig, ['PRIIMEK']);
  const nazivCol = findHeaderKey(upperToOrig, ['NAZIV', 'IME_PRIIMEK']);
  const davcnaCol = findHeaderKey(upperToOrig, ['DAVCNA', 'DAVCNAST', 'DAVCNA_ST']);
  const aktCol = findHeaderKey(upperToOrig, ['AKTIVNOST', 'AKTIVEN', 'V_UPORABI', 'STATUS']);
  const userCol = findHeaderKey(upperToOrig, ['UPORABNISKO_IME', 'USERNAME', 'USER']);

  const rows = [];
  for (let lineIdx = startIdx; lineIdx < rawLines.length; lineIdx += 1) {
    const cells = parseKadrisCsvLine(rawLines[lineIdx], sep);
    const rawObj = {};
    const values = [];
    for (let c = 0; c < headers.length; c += 1) {
      const val = cells[c] !== undefined ? String(cells[c]).trim() : '';
      rawObj[headers[c]] = val;
      values.push(val);
    }

    const ms = msCol ? String(rawObj[msCol] || '').trim() : (values[0] || '');
    const id16ros = cardCol ? String(rawObj[cardCol] || '').trim() : (values[1] || '');
    const ime = imeCol ? String(rawObj[imeCol] || '').trim() : '';
    const priimek = priimekCol ? String(rawObj[priimekCol] || '').trim() : '';
    const explicitNaziv = nazivCol ? String(rawObj[nazivCol] || '').trim() : '';
    const naziv = explicitNaziv || [priimek, ime].filter(Boolean).join(' ').trim();
    const davcna = davcnaCol ? String(rawObj[davcnaCol] || '').trim() : '';
    const aktivnostRaw = aktCol ? String(rawObj[aktCol] || '').trim().toUpperCase() : '';
    const uporabniskoIme = userCol ? String(rawObj[userCol] || '').trim() : '';
    const isInactive = ['NE', 'N', '0', '2', 'FALSE'].includes(aktivnostRaw);

    rows.push({
      rowNumber: lineIdx + 1,
      ms,
      id16ros,
      ime,
      priimek,
      naziv,
      davcna,
      aktivnost: aktivnostRaw,
      isInactive,
      uporabniskoIme,
      raw: rawObj,
      values
    });
  }

  return {
    headers,
    columnMapping: { msCol, cardCol, imeCol, priimekCol, nazivCol, davcnaCol, aktCol, userCol },
    rows,
    separator: sep,
    hasHeader,
    decodedText: text
  };
}

// ---------------------------------------------------------------------------
// Primerjava (Diff) in detekcija kolizij kartic (čista funkcija)
// ---------------------------------------------------------------------------

function append4PSuffix(username) {
  const clean = String(username || '').trim();
  if (!clean) return '#4P';
  if (clean.toUpperCase().endsWith('#4P')) return clean;
  return `${clean}#4P`.slice(0, 60);
}

function prepend4PPrefix(naziv) {
  const clean = String(naziv || '').trim();
  if (!clean) return '#4P';
  if (clean.toUpperCase().startsWith('#4P')) return clean;
  return `#4P ${clean}`.slice(0, 50);
}

/**
 * Čista funkcija za primerjavo vrstic CSV (`MS` <-> `OSEBJE.KNJIG_SIFRA`) in detekcijo kolizij kartic
 * (`KARTICA_ID = :id16 AND KNJIG_SIFRA <> :ms` — ekvivalent `TfrmUvoz4Pot.ZeObstaja`).
 */
function computeKadrisDiff(parsedOrRows, osebjeRows = [], options = {}) {
  const prepisi = options.prepisi !== undefined ? Boolean(options.prepisi) : true;
  const csvRows = Array.isArray(parsedOrRows) ? parsedOrRows : (parsedOrRows?.rows || []);
  const headers = Array.isArray(parsedOrRows) ? [] : (parsedOrRows?.headers || []);

  // Indeks OSEBJE po KNJIG_SIFRA in po KARTICA_ID
  const byKnjigSifra = new Map();
  const byKarticaId = new Map();

  for (const o of osebjeRows || []) {
    const ks = String(o.KNJIG_SIFRA ?? '').trim();
    const kid = String(o.KARTICA_ID ?? '').trim();
    const osebaId = toInt(o.OSEBA_ID, 0);

    if (ks) {
      const prev = byKnjigSifra.get(ks);
      // Če obstaja več oseb z isto matično št., damo prednost aktivni (V_UPORABI = 1)
      if (!prev || (toInt(prev.V_UPORABI, 1) === 2 && toInt(o.V_UPORABI, 1) !== 2)) {
        byKnjigSifra.set(ks, o);
      }
    }
    if (kid) {
      if (!byKarticaId.has(kid)) byKarticaId.set(kid, []);
      byKarticaId.get(kid).push({
        osebaId,
        knjigSifra: ks,
        naziv: String(o.NAZIV || '').trim(),
        karticaId: kid
      });
    }
  }

  // Zaznaj tudi podvojene kartice znotraj samega CSV
  const csvCardOwners = new Map();
  for (const r of csvRows) {
    const ms = String(r.ms ?? r.MS ?? '').trim();
    const id16 = String(r.id16ros ?? r.ID16ROS ?? r.ID16 ?? '').trim();
    if (ms && id16) {
      if (!csvCardOwners.has(id16)) csvCardOwners.set(id16, new Set());
      csvCardOwners.get(id16).add(ms);
    }
  }

  let matched = 0;
  let unmatched = 0;
  let toInsert = 0;
  let cardChanges = 0;
  let collisions = 0;
  let activityTaxChanges = 0;
  let rosTo4PotChanges = 0;
  let invalid = 0;

  const diffRows = csvRows.map((r, idx) => {
    const ms = String(r.ms ?? r.MS ?? '').trim();
    const id16ros = String(r.id16ros ?? r.ID16ROS ?? r.ID16 ?? '').trim();
    const ime = String(r.ime ?? r.IME ?? '').trim();
    const priimek = String(r.priimek ?? r.PRIIMEK ?? '').trim();
    const csvNaziv = String(r.naziv ?? r.NAZIV ?? ([priimek, ime].filter(Boolean).join(' '))).trim();
    const davcna = String(r.davcna ?? r.DAVCNA ?? '').trim();
    const aktivnost = String(r.aktivnost ?? r.AKTIVNOST ?? '').trim().toUpperCase();
    const isInactive = r.isInactive !== undefined ? Boolean(r.isInactive) : ['NE', 'N', '0', '2', 'FALSE'].includes(aktivnost);

    if (!ms) {
      invalid += 1;
      return {
        rowNumber: r.rowNumber || idx + 1,
        ms: '',
        id16ros,
        ime,
        priimek,
        csvNaziv,
        davcna,
        aktivnost,
        isInactive,
        status: 'NEVELJAVNO',
        statusLabel: 'Manjka MS',
        matched: false,
        osebaId: null,
        dbNaziv: '',
        dbUporabniskoIme: '',
        dbKarticaId: '',
        dbDavcna: '',
        dbVUporabi: null,
        collisionHolders: [],
        csvDuplicateCardMs: [],
        hasCollision: false,
        willUpdateCard: false,
        willUpdateActivityTax: false,
        willInsert: false,
        willExportRosCard: false,
        proposedNaziv: '',
        proposedUporabniskoIme: '',
        proposedDavcna: '',
        proposedVUporabi: null,
        changeSummary: ['Vrstica nima matične številke (MS).'],
        raw: r.raw || {},
        values: r.values || []
      };
    }

    const existing = byKnjigSifra.get(ms) || null;
    const dbHolders = id16ros
      ? (byKarticaId.get(id16ros) || []).filter((h) => h.knjigSifra !== ms)
      : [];
    const csvDupSet = id16ros && csvCardOwners.has(id16ros)
      ? Array.from(csvCardOwners.get(id16ros)).filter((otherMs) => otherMs !== ms)
      : [];
    const hasCollision = dbHolders.length > 0 || csvDupSet.length > 0;
    if (hasCollision) collisions += 1;

    const changes = [];

    if (existing) {
      matched += 1;
      const osebaId = toInt(existing.OSEBA_ID, 0);
      const dbNaziv = String(existing.NAZIV || '').trim();
      const dbUser = String(existing.UPORABNISKO_IME || '').trim();
      const dbKartica = String(existing.KARTICA_ID || '').trim();
      const dbDavcna = String(existing.DAVCNAST || '').trim();
      const dbVUporabi = toInt(existing.V_UPORABI, 1);

      // 1) 4Pot -> ROS (btnPrenosClick: posodobi KARTICA_ID, če se razlikuje)
      const willUpdateCard = dbKartica !== id16ros;
      if (willUpdateCard) {
        cardChanges += 1;
        changes.push(`Kartica: "${dbKartica || '—'}" -> "${id16ros || '—'}"`);
      }
      if (dbHolders.length > 0) {
        const holderDesc = dbHolders.map((h) => `#${h.osebaId} (${h.naziv || h.knjigSifra || 'brez MS'})`).join(', ');
        changes.push(`Kolizija kartice [${id16ros}]: brisanje KARTICA_ID pri ${holderDesc}`);
      }
      if (csvDupSet.length > 0) {
        changes.push(`Opozorilo: ista kartica [${id16ros}] v CSV tudi pri MS ${csvDupSet.join(', ')}`);
      }

      // 2) ROS -> 4Pot (izpolnitev ID16ROS iz OSEBJE.KARTICA_ID)
      const willExportRosCard = dbKartica !== id16ros;
      if (willExportRosCard) {
        rosTo4PotChanges += 1;
      }

      // 3) Aktivnost + davčna (btnVuporabiClick)
      let proposedDavcna = dbDavcna;
      let proposedUser = dbUser;
      let proposedNaziv = dbNaziv;
      let proposedVUporabi = dbVUporabi;
      let willUpdateActivityTax = false;

      if (isInactive) {
        // Vinko navodila (08.05.2018 v FormUvoz4pot.pas):
        // DAVCNAST := '', UPORABNISKO_IME := UPORABNISKO_IME + '#4P', če V_UPORABI < 2 -> NAZIV := '#4P ' + NAZIV, V_UPORABI := 2
        proposedDavcna = '';
        proposedUser = append4PSuffix(dbUser);
        if (dbVUporabi < 2) {
          proposedNaziv = prepend4PPrefix(dbNaziv);
          proposedVUporabi = 2;
        }
        if (
          proposedDavcna !== dbDavcna ||
          proposedUser !== dbUser ||
          proposedNaziv !== dbNaziv ||
          proposedVUporabi !== dbVUporabi
        ) {
          willUpdateActivityTax = true;
          changes.push(`Deaktivacija (#4P): V_UPORABI=${proposedVUporabi}, izbris davčne`);
        }
      } else {
        if (davcna !== '' && davcna !== dbDavcna) {
          proposedDavcna = davcna;
          willUpdateActivityTax = true;
          changes.push(`Davčna št.: "${dbDavcna || '—'}" -> "${davcna}"`);
        }
      }

      if (willUpdateActivityTax) {
        activityTaxChanges += 1;
      }

      const status = hasCollision
        ? 'KOLIZIJA'
        : (willUpdateCard || willUpdateActivityTax ? 'SPREMEMBA' : 'UJEMANJE');
      const statusLabel = hasCollision
        ? 'Kolizija kartice'
        : (willUpdateCard || willUpdateActivityTax ? 'Sprememba' : 'Brez sprememb');

      return {
        rowNumber: r.rowNumber || idx + 1,
        ms,
        id16ros,
        ime,
        priimek,
        csvNaziv,
        davcna,
        aktivnost,
        isInactive,
        status,
        statusLabel,
        matched: true,
        osebaId,
        dbNaziv,
        dbUporabniskoIme: dbUser,
        dbKarticaId: dbKartica,
        dbDavcna,
        dbVUporabi,
        collisionHolders: dbHolders,
        csvDuplicateCardMs: csvDupSet,
        hasCollision,
        willUpdateCard,
        willUpdateActivityTax,
        willInsert: false,
        willExportRosCard,
        proposedNaziv,
        proposedUporabniskoIme: proposedUser,
        proposedDavcna,
        proposedVUporabi,
        changeSummary: changes.length ? changes : ['Podatki so že usklajeni.'],
        raw: r.raw || {},
        values: r.values || []
      };
    }

    // Ni najdenega zapisa v OSEBJE po KNJIG_SIFRA = MS
    unmatched += 1;
    const willInsert = Boolean(prepisi);
    if (willInsert) {
      toInsert += 1;
      changes.push(`Dodajanje nove osebe v OSEBJE (MS=${ms}, Naziv="${csvNaziv || ms}")`);
    } else {
      changes.push('Ni ujemanja po KNJIG_SIFRA (prepis / dodajanje izklopljeno).');
    }
    if (dbHolders.length > 0) {
      const holderDesc = dbHolders.map((h) => `#${h.osebaId} (${h.naziv || h.knjigSifra || 'brez MS'})`).join(', ');
      changes.push(`Kolizija kartice [${id16ros}] z ${holderDesc}`);
    }

    return {
      rowNumber: r.rowNumber || idx + 1,
      ms,
      id16ros,
      ime,
      priimek,
      csvNaziv,
      davcna,
      aktivnost,
      isInactive,
      status: hasCollision ? 'KOLIZIJA' : (willInsert ? 'NOVO' : 'NI_NAJDENO'),
      statusLabel: hasCollision ? 'Kolizija (nova oseba)' : (willInsert ? 'Nov zapis' : 'Ni v ROS'),
      matched: false,
      osebaId: null,
      dbNaziv: '',
      dbUporabniskoIme: '',
      dbKarticaId: '',
      dbDavcna: '',
      dbVUporabi: null,
      collisionHolders: dbHolders,
      csvDuplicateCardMs: csvDupSet,
      hasCollision,
      willUpdateCard: false,
      willUpdateActivityTax: false,
      willInsert,
      willExportRosCard: false,
      proposedNaziv: (isInactive ? prepend4PPrefix(csvNaziv || ms) : (csvNaziv || ms)).slice(0, 50),
      proposedUporabniskoIme: isInactive
        ? append4PSuffix(r.uporabniskoIme || ms)
        : String(r.uporabniskoIme || ms).slice(0, 60),
      proposedDavcna: isInactive ? '' : davcna.slice(0, 20),
      proposedVUporabi: isInactive ? 2 : 1,
      changeSummary: changes,
      raw: r.raw || {},
      values: r.values || []
    };
  });

  return {
    headers,
    prepisi,
    rows: diffRows,
    summary: {
      total: diffRows.length,
      matched,
      unmatched,
      toInsert,
      cardChanges,
      collisions,
      activityTaxChanges,
      rosTo4PotChanges,
      invalid
    }
  };
}

// ---------------------------------------------------------------------------
// Izvoz ROS -> 4. Pot v kodni tabeli EE8MSWIN1250 (Windows-1250)
// ---------------------------------------------------------------------------

function escapeCsvCell(val, sep) {
  const str = String(val ?? '');
  if (sep === '"') {
    return str.replace(/"/g, '');
  }
  if (str.includes('"') || str.includes(sep) || str.includes('\r') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Napolni stolpec `ID16ROS` (oz. `ID16`) iz `OSEBJE.KARTICA_ID` po ujemanju `MS <-> KNJIG_SIFRA`
 * in vrne CSV datoteko zakodirano v `EE8MSWIN1250` (Windows-1250 Buffer brez BOM).
 */
function serializeKadrisCsvCp1250(parsedInput, osebjeRows = [], options = {}) {
  const parsed = Array.isArray(parsedInput)
    ? { headers: options.headers || ['MS', 'ID16ROS'], rows: parsedInput, separator: options.separator || ';', hasHeader: options.hasHeader !== false }
    : parsedInput;

  const sep = resolveSeparator(options.separator ?? parsed.separator ?? ';');
  const includeHeader = options.hasHeader !== undefined ? Boolean(options.hasHeader) : (parsed.hasHeader !== false);
  const outHeaders = parsed.headers && parsed.headers.length ? [...parsed.headers] : ['MS', 'ID16ROS'];

  let cardColIdx = outHeaders.findIndex((h) => ['ID16ROS', 'ID16', 'KARTICA_ID'].includes(h.trim().toUpperCase()));
  if (cardColIdx < 0) {
    outHeaders.push('ID16ROS');
    cardColIdx = outHeaders.length - 1;
  }
  const cardColName = outHeaders[cardColIdx];

  const byKnjigSifra = new Map();
  for (const o of osebjeRows || []) {
    const ks = String(o.KNJIG_SIFRA ?? '').trim();
    if (ks) {
      const prev = byKnjigSifra.get(ks);
      if (!prev || (toInt(prev.V_UPORABI, 1) === 2 && toInt(o.V_UPORABI, 1) !== 2)) {
        byKnjigSifra.set(ks, o);
      }
    }
  }

  const lines = [];
  if (includeHeader) {
    lines.push(outHeaders.map((h) => escapeCsvCell(cleanCp1250(h), sep)).join(sep));
  }

  let updatedCount = 0;
  let matchedCount = 0;

  for (const r of parsed.rows || []) {
    const ms = String(r.ms ?? r.MS ?? '').trim();
    const osebjeMatch = ms ? byKnjigSifra.get(ms) : null;
    const oldVal = String(r.id16ros ?? r.raw?.[cardColName] ?? '').trim();
    let newCardVal = oldVal;

    if (osebjeMatch) {
      matchedCount += 1;
      const rosCard = String(osebjeMatch.KARTICA_ID ?? '').trim();
      newCardVal = rosCard;
      if (rosCard !== oldVal) {
        updatedCount += 1;
      }
    }

    const rowCells = outHeaders.map((h, idx) => {
      if (idx === cardColIdx) return escapeCsvCell(cleanCp1250(newCardVal), sep);
      const orig = r.raw && Object.prototype.hasOwnProperty.call(r.raw, h)
        ? r.raw[h]
        : (Array.isArray(r.values) && r.values[idx] !== undefined ? r.values[idx] : '');
      return escapeCsvCell(cleanCp1250(orig), sep);
    });
    lines.push(rowCells.join(sep));
  }

  const csvString = lines.join('\r\n');
  const buffer = iconv.encode(csvString, 'win1250');

  return {
    buffer,
    csvString,
    updatedCount,
    matchedCount,
    totalRows: (parsed.rows || []).length
  };
}

// ---------------------------------------------------------------------------
// Baza podatkov (DBRECEPC.OSEBJE) — branje, predogled in sinhronizacija
// ---------------------------------------------------------------------------

async function logKadrisKronologija(opis, user) {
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

async function listOsebjeForKadris() {
  return queryRunner.query(
    `SELECT
       OSEBA_ID,
       NAZIV,
       UPORABNISKO_IME,
       KNJIG_SIFRA,
       KARTICA_ID,
       DAVCNAST,
       COALESCE(V_UPORABI, 1) AS V_UPORABI,
       FUNKCIJA,
       FIRMA
     FROM OSEBJE
     ORDER BY OSEBA_ID ASC`,
    {},
    { db: 'DBRECEPC', skipAudit: true }
  );
}

/**
 * Preveri, ali KARTICA_ID že obstaja pri drugi osebi (`KNJIG_SIFRA <> :ms` — port `TfrmUvoz4Pot.ZeObstaja`).
 */
async function checkCardCollisionInDb(txOrQr, karticaId, knjigSifra) {
  const kid = String(karticaId || '').trim();
  const ms = String(knjigSifra || '').trim();
  if (!kid) return [];

  const runner = txOrQr || queryRunner;
  const opts = txOrQr && txOrQr.txConn !== undefined ? {} : { db: 'DBRECEPC' };
  return runner.query(
    `SELECT OSEBA_ID, KNJIG_SIFRA, KARTICA_ID, NAZIV
     FROM OSEBJE
     WHERE KARTICA_ID = :id16
       AND (KNJIG_SIFRA IS NULL OR KNJIG_SIFRA <> :ms)`,
    { id16: kid, ms },
    opts
  );
}

async function previewKadrisSync(inputPayload = {}) {
  const parsed = parseKadrisCsv(inputPayload, {
    separator: inputPayload.separator ?? ';',
    hasHeader: inputPayload.hasHeader !== undefined ? Boolean(inputPayload.hasHeader) : true,
    encoding: inputPayload.encoding || 'auto'
  });
  const osebjeRows = await listOsebjeForKadris();
  const prepisi = inputPayload.prepisi !== undefined ? Boolean(inputPayload.prepisi) : true;
  const diff = computeKadrisDiff(parsed, osebjeRows, { prepisi });

  return {
    parsed,
    diff,
    osebjeCount: osebjeRows.length
  };
}

/**
 * Izvede izbrani način sinhronizacije Kadris (4. Pot) -> DBRECEPC.OSEBJE v transakciji:
 * - `4pot_to_ros` (`btnPrenosClick`): posodobi `KARTICA_ID` po `KNJIG_SIFRA`, predhodnim imetnikom iste kartice pobriše `KARTICA_ID = NULL`.
 * - `aktivnost_davcna` (`btnVuporabiClick`): posodobi `DAVCNAST` in `V_UPORABI` (`#4P` za neaktivne) ter vstavi nove osebe, če je `prepisi = true`.
 */
async function applyKadrisSync(inputPayload = {}, user = null) {
  if (!canEditKadrisOsebje(user)) {
    const err = new Error('Urejanje in uvoz osebja (Kadris / 4. Pot) je dovoljeno samo skrbnikom (XXL) ali uporabnikom s pravico urejanja šifranta Osebje.');
    err.statusCode = 403;
    throw err;
  }

  const mode = String(inputPayload.mode || '4pot_to_ros').trim().toLowerCase();
  if (!['4pot_to_ros', 'aktivnost_davcna'].includes(mode)) {
    return { ok: false, errors: [`Neznan način sinhronizacije: "${mode}".`] };
  }

  const prepisi = inputPayload.prepisi !== undefined ? Boolean(inputPayload.prepisi) : true;
  const parsed = parseKadrisCsv(inputPayload, {
    separator: inputPayload.separator ?? ';',
    hasHeader: inputPayload.hasHeader !== undefined ? Boolean(inputPayload.hasHeader) : true,
    encoding: inputPayload.encoding || 'auto'
  });

  if (!parsed.rows.length) {
    return { ok: false, errors: ['CSV vsebina je prazna ali ne vsebuje nobene podatkovne vrstice.'] };
  }

  const iniParams = (iniService.getParams && iniService.getParams()) || {};
  const g = (sec, key, def) => (iniService.getIni ? iniService.getIni(sec, key, def) : def);
  const defVeljGesla = toInt(g('PARAMETRI', 'DefaultVeljavnostGesla', 42), 42);
  const defVeljPin = toInt(g('PARAMETRI', 'DefaultVeljavnostPIN', 60), 60);
  const defFirma = cleanCp1250(iniParams.firma ?? g('PARAMETRI', 'firma', '0'), 15) || '0';
  const actorId = toInt(user?.osebaId || user?.id, 0) || null;
  const now = new Date();

  const stats = await queryRunner.withTransaction(
    async (tx) => {
      const osebjeRows = await tx.query(
        `SELECT OSEBA_ID, NAZIV, UPORABNISKO_IME, KNJIG_SIFRA, KARTICA_ID, DAVCNAST, COALESCE(V_UPORABI, 1) AS V_UPORABI
         FROM OSEBJE
         ORDER BY OSEBA_ID ASC`
      );

      const byKnjigSifra = new Map();
      let maxOsebaId = 0;
      for (const o of osebjeRows) {
        const oid = toInt(o.OSEBA_ID, 0);
        if (oid > maxOsebaId) maxOsebaId = oid;
        const ks = String(o.KNJIG_SIFRA ?? '').trim();
        if (ks) {
          const prev = byKnjigSifra.get(ks);
          if (!prev || (toInt(prev.V_UPORABI, 1) === 2 && toInt(o.V_UPORABI, 1) !== 2)) {
            byKnjigSifra.set(ks, o);
          }
        }
      }

      let updatedCards = 0;
      let clearedCollisions = 0;
      let updatedActivityTax = 0;
      let deactivatedCount = 0;
      let insertedCount = 0;

      if (mode === '4pot_to_ros') {
        for (const row of parsed.rows) {
          const ms = cleanCp1250(row.ms, 15);
          if (!ms) continue;
          const existing = byKnjigSifra.get(ms);
          if (!existing) continue;

          const newCard = cleanCp1250(row.id16ros, 25);
          const curCard = String(existing.KARTICA_ID ?? '').trim();
          if (curCard === newCard) continue;

          const osebaId = toInt(existing.OSEBA_ID, 0);

          // Če kartica že obstaja pri drugi osebi (ZeObstaja), najprej sprosti KARTICA_ID = NULL na predhodnem imetniku
          if (newCard) {
            const collisions = await checkCardCollisionInDb(tx, newCard, ms);
            for (const col of collisions) {
              const otherId = toInt(col.OSEBA_ID, 0);
              if (otherId > 0 && otherId !== osebaId) {
                await tx.execute(
                  'UPDATE OSEBJE SET KARTICA_ID = NULL WHERE OSEBA_ID = :otherId',
                  { otherId }
                );
                clearedCollisions += 1;
              }
            }
          }

          await tx.execute(
            'UPDATE OSEBJE SET KARTICA_ID = :karticaId WHERE OSEBA_ID = :osebaId',
            { karticaId: newCard || null, osebaId }
          );
          existing.KARTICA_ID = newCard;
          updatedCards += 1;
        }
      } else if (mode === 'aktivnost_davcna') {
        for (const row of parsed.rows) {
          const ms = cleanCp1250(row.ms, 15);
          if (!ms) continue;

          const existing = byKnjigSifra.get(ms);
          const davcna = cleanCp1250(row.davcna, 20);
          const isInactive = Boolean(row.isInactive);

          if (existing) {
            const osebaId = toInt(existing.OSEBA_ID, 0);
            const curNaziv = String(existing.NAZIV || '').trim();
            const curUser = String(existing.UPORABNISKO_IME || '').trim();
            const curDavcna = String(existing.DAVCNAST || '').trim();
            const curVUporabi = toInt(existing.V_UPORABI, 1);

            let nextNaziv = curNaziv;
            let nextUser = curUser;
            let nextDavcna = curDavcna;
            let nextVUporabi = curVUporabi;

            if (davcna !== '') {
              nextDavcna = davcna;
            }
            if (isInactive) {
              nextDavcna = '';
              nextUser = append4PSuffix(curUser);
              if (curVUporabi < 2) {
                nextNaziv = prepend4PPrefix(curNaziv);
                nextVUporabi = 2;
              }
            }

            if (
              nextNaziv !== curNaziv ||
              nextUser !== curUser ||
              nextDavcna !== curDavcna ||
              nextVUporabi !== curVUporabi
            ) {
              await tx.execute(
                `UPDATE OSEBJE
                 SET NAZIV = :naziv,
                     UPORABNISKO_IME = :uporabniskoIme,
                     DAVCNAST = :davcna,
                     V_UPORABI = :vUporabi
                 WHERE OSEBA_ID = :osebaId`,
                {
                  naziv: cleanCp1250(nextNaziv, 50) || curNaziv,
                  uporabniskoIme: cleanCp1250(nextUser, 60) || null,
                  davcna: cleanCp1250(nextDavcna, 20) || null,
                  vUporabi: nextVUporabi,
                  osebaId
                }
              );
              existing.NAZIV = nextNaziv;
              existing.UPORABNISKO_IME = nextUser;
              existing.DAVCNAST = nextDavcna;
              existing.V_UPORABI = nextVUporabi;
              updatedActivityTax += 1;
              if (isInactive && curVUporabi < 2) deactivatedCount += 1;
            }
          } else if (prepisi) {
            maxOsebaId += 1;
            const newOsebaId = maxOsebaId;
            const rawNaziv = cleanCp1250(row.naziv || ms, 50) || ms;
            const finalNaziv = isInactive ? prepend4PPrefix(rawNaziv) : rawNaziv;
            const rawUser = cleanCp1250(row.uporabniskoIme || ms, 60) || ms;
            const finalUser = isInactive ? append4PSuffix(rawUser) : rawUser;
            const finalDavcna = isInactive ? null : (davcna || null);
            const finalVUporabi = isInactive ? 2 : 1;
            const newCard = cleanCp1250(row.id16ros, 25) || null;

            if (newCard) {
              const collisions = await checkCardCollisionInDb(tx, newCard, ms);
              for (const col of collisions) {
                const otherId = toInt(col.OSEBA_ID, 0);
                if (otherId > 0) {
                  await tx.execute('UPDATE OSEBJE SET KARTICA_ID = NULL WHERE OSEBA_ID = :otherId', { otherId });
                  clearedCollisions += 1;
                }
              }
            }

            try {
              await tx.execute(
                `INSERT INTO OSEBJE (
                   OSEBA_ID, NAZIV, UPORABNISKO_IME, KNJIG_SIFRA, KARTICA_ID,
                   DAVCNAST, V_UPORABI, VELJAVNOST, DATUM_SPREMEMBE,
                   VELJAVNOSTPIN, DATUM_SPREMEMBEPIN, FIRMA, UPDATE_OSEBA, UPDATE_DATUM
                 ) VALUES (
                   :osebaId, :naziv, :uporabniskoIme, :knjigSifra, :karticaId,
                   :davcna, :vUporabi, :veljavnost, :now,
                   :veljavnostPin, :now, :firma, :actorId, :now
                 )`,
                {
                  osebaId: newOsebaId,
                  naziv: finalNaziv,
                  uporabniskoIme: finalUser,
                  knjigSifra: ms,
                  karticaId: newCard,
                  davcna: finalDavcna,
                  vUporabi: finalVUporabi,
                  veljavnost: defVeljGesla,
                  veljavnostPin: defVeljPin,
                  firma: defFirma,
                  actorId,
                  now
                }
              );
            } catch (_) {
              // Rezervni INSERT za starejše sheme OSEBJE brez UPDATE_OSEBA / UPDATE_DATUM / FIRMA
              await tx.execute(
                `INSERT INTO OSEBJE (
                   OSEBA_ID, NAZIV, UPORABNISKO_IME, KNJIG_SIFRA, KARTICA_ID, DAVCNAST, V_UPORABI
                 ) VALUES (
                   :osebaId, :naziv, :uporabniskoIme, :knjigSifra, :karticaId, :davcna, :vUporabi
                 )`,
                {
                  osebaId: newOsebaId,
                  naziv: finalNaziv,
                  uporabniskoIme: finalUser,
                  knjigSifra: ms,
                  karticaId: newCard,
                  davcna: finalDavcna,
                  vUporabi: finalVUporabi
                }
              );
            }

            byKnjigSifra.set(ms, {
              OSEBA_ID: newOsebaId,
              NAZIV: finalNaziv,
              UPORABNISKO_IME: finalUser,
              KNJIG_SIFRA: ms,
              KARTICA_ID: newCard || '',
              DAVCNAST: finalDavcna || '',
              V_UPORABI: finalVUporabi
            });
            insertedCount += 1;
          }
        }
      }

      return {
        mode,
        updatedCards,
        clearedCollisions,
        updatedActivityTax,
        deactivatedCount,
        insertedCount
      };
    },
    'DBRECEPC',
    user
  );

  await logKadrisKronologija(
    `KADRIS 4.POT [${mode}] Kartice=${stats.updatedCards}, Kolizije=${stats.clearedCollisions}, Akt/Davčna=${stats.updatedActivityTax} (#4P=${stats.deactivatedCount}), Novih=${stats.insertedCount}`,
    user
  );

  const refreshedOsebje = await listOsebjeForKadris();
  const refreshedDiff = computeKadrisDiff(parsed, refreshedOsebje, { prepisi });

  return {
    ok: true,
    stats,
    parsed,
    diff: refreshedDiff,
    osebjeCount: refreshedOsebje.length
  };
}

/**
 * Pripravi posodobljeno 4. Pot CSV datoteko (ROS -> 4. Pot) v kodni tabeli EE8MSWIN1250
 * in dogodek zapiše v KRONOLOGIJA.
 */
async function exportRosTo4PotCsv(inputPayload = {}, user = null) {
  const parsed = parseKadrisCsv(inputPayload, {
    separator: inputPayload.separator ?? ';',
    hasHeader: inputPayload.hasHeader !== undefined ? Boolean(inputPayload.hasHeader) : true,
    encoding: inputPayload.encoding || 'auto'
  });

  if (!parsed.rows.length) {
    return { ok: false, errors: ['Za izvoz ROS -> 4. Pot najprej naložite ali prilepite izvorno CSV vsebino.'] };
  }

  const osebjeRows = await listOsebjeForKadris();
  const exported = serializeKadrisCsvCp1250(parsed, osebjeRows, {
    separator: parsed.separator,
    hasHeader: parsed.hasHeader
  });

  await logKadrisKronologija(
    `KADRIS ROS->4.POT Izvoz CSV (vrstic=${exported.totalRows}, ujemanj=${exported.matchedCount}, spremenjenih ID16ROS=${exported.updatedCount})`,
    user
  );

  return {
    ok: true,
    ...exported
  };
}

module.exports = {
  SEPARATOR_OPTIONS,
  POSITIONAL_DEFAULT_HEADERS,
  resolveSeparator,
  resolveSeparatorCode,
  canEditKadrisOsebje,
  decodeKadrisCsvBuffer,
  parseKadrisCsvLine,
  parseKadrisCsv,
  computeKadrisDiff,
  serializeKadrisCsvCp1250,
  listOsebjeForKadris,
  checkCardCollisionInDb,
  previewKadrisSync,
  applyKadrisSync,
  exportRosTo4PotCsv
};
