'use strict';

const { iniService, gdprService, queryRunner, dbManager } = require('@ros/core');
const { createKronologijaAiTool, createAiWizardEngine } = require('@ros/ai-assistant');
const {
  ALL_SIFRANTI_DEFINITIONS,
  getSifrantBySlug
} = require('./sifrantiCatalog');
const { sifrantiWizardConfig } = require('../ai/sifrantiWizardConfig');
const receptureService = require('../modules/recepture/receptureService');
const cenikiService = require('../modules/ceniki/cenikiService');

const sifrantiWizard = createAiWizardEngine(sifrantiWizardConfig);

const BLOCKED_WRITE_SLUGS = new Set(['osebje', 'prioritete', 'uporabniki', 'firme']);
const NIVO1234_SLUGS = new Set(['nivo1', 'nivo2', 'nivo3', 'nivo4', 'nivo4a']);

const SIFRANTI_AI_SYSTEM_PROMPT = `Si ROS AI Pomočnik v spletni aplikaciji ROS Web Šifranti (centralno upravljanje šifrantov, artiklov NIVO1–NIVO4, receptur, cenikov, partnerjev, stroškovnih mest).

Tvoje zmogljivosti in stroga pravila:
1. Vedno odgovarjaj v jasni, jedrnati slovenščini. Cene navajaj v EUR z dvema decimalkama.
2. Za pregled registra šifrantov, iskanje zapisov, artiklov NIVO4, receptur in cenikov uporabi bralna orodja.
3. UPRAVLJANJE ZASLONA IN FILTROV (STROGA PREDNOST!):
   - Če je na zaslonu odprta tabela (npr. vrstice odprtega cenika, sestavine recepture, seznam šifranta) in uporabnik napiše "prikaži ...", "filtriraj ...", "poišči ..." brez zahteve po drugem modulu/ceniku, VEDNO uporabi \`filtriraj_trenutno_tabelo\` (ostani na trenutni strani!) oz. \`pocisti_filtre_tabele\` za počistitev filtrov.
   - Orodje \`odpri_ali_filtriraj_sifrant\` uporabi IZKLJUČNO takrat, ko uporabnik izrecno želi odpreti DRUG šifrant ali DRUG modul.
4. Pisalne akcije (shranjevanje zapisa šifranta, posodobitev cene v ceniku, kopiranje cenika) delujejo IZKLJUČNO prek potrditvene kartice (preview -> uporabnik klikne Potrdi). Nikoli ne trdi, da je bila akcija že izvedena pred klikom na Potrdi.
5. STROGE OMEJITVE:
   - Brisanje šifrantnih zapisov, posegi v uporabnike/gesla (OSEBJE) ali pravice (PRIORITETE) preko AI niso dovoljeni.
   - Če je v SIFRANTIINI vklopljen parameter Nivo1234ReadOnly = 1, urejanje NIVO1–NIVO4 ni dovoljeno.
   - Vse spremembe gredo skozi obstoječe poslovne kontrole aplikacije ROS Šifranti.`;

const SIFRANTI_TRANSCRIBE_PROMPT =
  'Si natančen prepisovalec slovenskega govora za poslovno aplikacijo ROS Web Šifranti (šifranti, artikli, NIVO1, NIVO2, NIVO3, NIVO4, recepture, normativi, ceniki, cene, tarife DDV, enote mere kg kos liter, partnerji, stroškovna mesta). Vrni IZKLJUČNO čisto prepisano slovensko besedilo brez narekovajev, brez uvoda in brez dodatnih komentarjev.';

const SIFRANTI_QUICK_PROMPTS = [
  'Kateri šifranti so na voljo za artikle in cene?',
  'Poišči artikle NIVO4 z besedo "kava"',
  'Prikaži aktivne cenike',
  'Poišči recepture z besedo "juha"'
];

function formatSifrantiScreenContext(screenContext = {}, req = null) {
  return sifrantiWizard.formatScreenContext(screenContext, req);
}

function authorizeSifrantiTool({ tool, args, context }) {
  const user = context?.user;
  if (!user) {
    return { ok: false, error: 'Zahtevana je prijava.' };
  }
  const params = iniService.getParams() || {};
  if (params.sifrantiAiEnabled === false) {
    return { ok: false, error: 'AI pomočnik v Šifrantih je izklopljen v SIFRANTIINI.' };
  }
  if (tool.mode === 'confirm') {
    if (user.readOnly) {
      return { ok: false, error: 'Vaš račun ima samo pravico vpogleda (brez pisalnih akcij).' };
    }
    const slug = String(args?.slug || '').trim().toLowerCase();
    if (tool.name === 'shrani_zapis_sifranta') {
      if (BLOCKED_WRITE_SLUGS.has(slug)) {
        return { ok: false, error: `Urejanje občutljivega šifranta "${slug}" preko AI ni dovoljeno.` };
      }
      if (params.nivo1234ReadOnly && NIVO1234_SLUGS.has(slug)) {
        return { ok: false, error: 'Parameter SIFRANTIINI Nivo1234ReadOnly = 1 prepoveduje urejanje NIVO1–NIVO4.' };
      }
    }
  }
  return { ok: true };
}

function getSifrantiAiTools({ sifrantiService }) {
  return [
    ...sifrantiWizard.createStandardGridWizardTools(),
    {
      name: 'pregled_vrstic_odprtega_cenika',
      label: 'Pregled vrstic cenika',
      mode: 'read',
      description:
        'Prebere in analizira vrstice (CENIKVR) konkretnega cenika (privzeto trenutno odprtega na zaslonu). Uporabi za vprašanja kot "kateri artikli imajo ceno 0", "kateri so paketi", "poišči artikel v tem ceniku".',
      parameters: {
        type: 'object',
        properties: {
          cenikId: { type: 'integer', description: 'CENIK_ID (opcijsko — če ni podan, se vzame iz trenutno odprtega zaslona)' },
          q: { type: 'string', description: 'Opcijski filter po nazivu, šifri NIVO4 ali PLU' },
          samoCeneNic: { type: 'boolean', description: 'Če true, vrne samo vrstice s Cena 1 = 0' },
          samoPaketi: { type: 'boolean', description: 'Če true, vrne samo vrstice s PAKET > 0' }
        }
      },
      execute: async (args, context) => {
        const matched = sifrantiWizard.matchScreen(context?.screenContext || {});
        const cenikId = Number(args.cenikId || (matched.screenId.startsWith('cenik') ? matched.entityId : 0) || 0);
        if (!cenikId) {
          return { ok: false, summary: 'Navedite CENIK_ID ali najprej odprite cenik.' };
        }
        const detail = await cenikiService.loadCenikDetail(cenikId, { hideZero: false });
        if (!detail) {
          return { ok: false, summary: `Cenik #${cenikId} ne obstaja.` };
        }
        const q = String(args.q || '').trim().toLowerCase();
        let rows = detail.vrstice || [];
        if (q) {
          rows = rows.filter(
            (v) =>
              String(v.NIVO4_ID || '').includes(q) ||
              String(v.PLU || '').includes(q) ||
              String(v.NAZIV || '').toLowerCase().includes(q) ||
              String(v.BAZENITEM || '').toLowerCase().includes(q)
          );
        }
        if (args.samoCeneNic) {
          rows = rows.filter((v) => Number(v.CENA1 || 0) === 0);
        }
        if (args.samoPaketi) {
          rows = rows.filter((v) => Number(v.PAKET || 0) > 0);
        }
        return {
          ok: true,
          cenikId,
          cenikNaziv: detail.glava?.NAZIV || '',
          totalInCenik: (detail.vrstice || []).length,
          matchedCount: rows.length,
          summary: `V ceniku #${cenikId} (${detail.glava?.NAZIV || ''}) najdenih ${rows.length} od ${(detail.vrstice || []).length} vrstic.`,
          items: rows.slice(0, 40).map((v) => ({
            nivo4Id: v.NIVO4_ID,
            plu: v.PLU ?? '',
            naziv: v.NAZIV || '',
            cena1: Number(v.CENA1 || 0),
            cena2: Number(v.CENA2 || 0),
            paket: v.PAKET_LABEL || 'Normal',
            recept: v.RECEPT_LABEL || 'Ne',
            sestavaCnt: Number(v.SESTAVA_CNT || 0)
          }))
        };
      }
    },
    {
      name: 'seznam_sifrantov',
      label: 'Register šifrantov',
      mode: 'read',
      description: 'Poišče razpoložljive šifrante v aplikaciji ROS Šifranti po nazivu, kategoriji ali imenu tabele.',
      parameters: {
        type: 'object',
        properties: {
          q: { type: 'string', description: 'Iskalni niz po nazivu, slugu ali tabeli (opcijsko)' },
          kategorija: { type: 'string', description: 'Filter po kategoriji (opcijsko)' }
        }
      },
      execute: async (args) => {
        const q = String(args.q || '').trim().toLowerCase();
        const kat = String(args.kategorija || '').trim().toLowerCase();
        const list = ALL_SIFRANTI_DEFINITIONS.filter((d) => {
          if (kat && String(d.category || '').toLowerCase() !== kat) return false;
          if (!q) return true;
          return (
            String(d.slug || '').toLowerCase().includes(q) ||
            String(d.title || '').toLowerCase().includes(q) ||
            String(d.table || '').toLowerCase().includes(q) ||
            String(d.description || '').toLowerCase().includes(q)
          );
        });
        return {
          count: list.length,
          summary: `Najdenih ${list.length} šifrantov.`,
          items: list.slice(0, 40).map((d) => ({
            slug: d.slug,
            naziv: d.title,
            tabela: d.table,
            kategorija: d.category || '',
            url: `/sifranti/${d.slug}`
          }))
        };
      }
    },
    {
      name: 'isci_v_sifrantu',
      label: 'Iskanje v šifrantu',
      mode: 'read',
      description: 'Preišče zapise v izbranem šifrantu (po slugu, npr. partnerji, str-mesto, tarife, drzave, nivo1, nivo2, nivo3, nivo4).',
      parameters: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'Slug šifranta (npr. partnerji, str-mesto, tarife, nivo4)' },
          q: { type: 'string', description: 'Iskalni niz (opcijsko)' },
          limit: { type: 'integer', description: 'Največ vrstic (privzeto 20, največ 50)' }
        },
        required: ['slug']
      },
      execute: async (args, context) => {
        const slug = String(args.slug || '').trim().toLowerCase();
        const def = getSifrantBySlug(slug);
        if (!def) throw new Error(`Šifrant "${slug}" ne obstaja. Uporabite orodje seznam_sifrantov za točen slug.`);
        const limit = Math.min(50, Math.max(1, Number(args.limit || 20)));
        const rows = await sifrantiService.listSifrantRows(
          slug,
          { q: String(args.q || '').trim(), limit },
          context?.user || null
        );
        const list = Array.isArray(rows) ? rows : rows?.rows || [];
        if (slug === 'partnerji' && list.length > 0) {
          const params = iniService.getParams() || {};
          if (params.gdprPartner !== false && gdprService && typeof gdprService.logPartnerView === 'function') {
            await gdprService.logPartnerView({
              osebaId: context?.user?.osebaId || context?.user?.id || 0,
              partnerId: list[0].PARTNER_ID || 0,
              izvor: 'SIFRANTI_AI'
            }).catch(() => {});
          }
        }
        return {
          slug,
          naziv: def.title,
          count: list.length,
          summary: `Šifrant ${def.title}: najdenih ${list.length} zapisov.`,
          items: list.slice(0, limit)
        };
      }
    },
    {
      name: 'isci_artikel_nivo4',
      label: 'Iskanje artiklov NIVO4',
      mode: 'read',
      description: 'Poišče artikle v šifrantu NIVO4 po šifri ali nazivu.',
      parameters: {
        type: 'object',
        properties: {
          q: { type: 'string', description: 'Del naziva ali šifre artikla NIVO4' },
          limit: { type: 'integer', description: 'Največ zadetkov (privzeto 20)' }
        },
        required: ['q']
      },
      execute: async (args, context) => {
        const limit = Math.min(50, Math.max(1, Number(args.limit || 20)));
        const rows = await sifrantiService.listSifrantRows(
          'nivo4',
          { q: String(args.q || '').trim(), limit },
          context?.user || null
        );
        const list = Array.isArray(rows) ? rows : rows?.rows || [];
        return {
          count: list.length,
          summary: `Najdenih ${list.length} artiklov NIVO4 za "${args.q}".`,
          items: list.slice(0, limit).map((r) => ({
            nivo4Id: r.NIVO4_ID,
            naziv: r.NAZIV,
            nivo3Id: r.NIVO3_ID,
            emId: r.ENOTAMERE_ID || r.EM_ID,
            tarifaId: r.TARIFA_ID,
            receptura: r.RECEPTURA
          }))
        };
      }
    },
    {
      name: 'pregled_recepture',
      label: 'Pregled receptur',
      mode: 'read',
      description: 'Poišče recepture po nazivu/šifri ali prikaže podrobno sestavo (sestavine, količine, cene) za izbran recepturaId.',
      parameters: {
        type: 'object',
        properties: {
          recepturaId: { type: 'integer', description: 'NIVO4_ID recepture za podroben pregled sestavin (opcijsko)' },
          q: { type: 'string', description: 'Iskalni niz za seznam receptur (opcijsko)' },
          limit: { type: 'integer', description: 'Največ receptur na seznamu (privzeto 20)' }
        }
      },
      execute: async (args) => {
        if (args.recepturaId && Number(args.recepturaId) > 0) {
          const detail = await receptureService.loadRecepturaDetail(Number(args.recepturaId));
          if (!detail || !detail.header) throw new Error(`Receptura ID=${args.recepturaId} ne obstaja.`);
          const vrstice = (detail.vrstice || detail.rows || []).slice(0, 40);
          return {
            summary: `Receptura [${detail.header.NIVO4_ID}] ${detail.header.NAZIV} (${vrstice.length} sestavin).`,
            header: detail.header,
            sestavine: vrstice
          };
        }
        const limit = Math.min(40, Math.max(1, Number(args.limit || 20)));
        const list = await receptureService.listRecepture({ q: String(args.q || '').trim(), limit });
        const rows = Array.isArray(list) ? list : list?.rows || [];
        return {
          count: rows.length,
          summary: `Najdenih ${rows.length} receptur.`,
          items: rows.slice(0, limit)
        };
      }
    },
    {
      name: 'pregled_cenika',
      label: 'Pregled cenikov',
      mode: 'read',
      description: 'Prikaže aktivne cenike ali postavke in cene izbranega cenika (po cenikId).',
      parameters: {
        type: 'object',
        properties: {
          cenikId: { type: 'integer', description: 'CENIK_ID za podroben pregled postavk cenika (opcijsko)' },
          q: { type: 'string', description: 'Iskalni niz po nazivu cenika ali artikla (opcijsko)' },
          limit: { type: 'integer', description: 'Največ zapisov (privzeto 25)' }
        }
      },
      execute: async (args, context) => {
        const limit = Math.min(50, Math.max(1, Number(args.limit || 25)));
        if (args.cenikId && Number(args.cenikId) > 0) {
          const detail = await cenikiService.loadCenikDetail(Number(args.cenikId));
          if (!detail || !detail.header) throw new Error(`Cenik ID=${args.cenikId} ne obstaja.`);
          const q = String(args.q || '').trim().toLowerCase();
          let items = detail.vrstice || detail.items || [];
          if (q) {
            items = items.filter(
              (r) =>
                String(r.NAZIV || r.ARTIKEL_NAZIV || '').toLowerCase().includes(q) ||
                String(r.NIVO4_ID || '').includes(q)
            );
          }
          return {
            summary: `Cenik [${detail.header.CENIK_ID}] ${detail.header.NAZIV || ''}: ${items.length} postavk.`,
            header: detail.header,
            postavke: items.slice(0, limit)
          };
        }
        const rows = await cenikiService.listActiveCeniki({
          q: String(args.q || '').trim(),
          limit,
          user: context?.user || null
        });
        const list = Array.isArray(rows) ? rows : rows?.rows || [];
        return {
          count: list.length,
          summary: `Najdenih ${list.length} aktivnih cenikov.`,
          items: list.slice(0, limit)
        };
      }
    },
    {
      name: 'odpri_ali_filtriraj_sifrant',
      label: 'Odpri ali filtriraj šifrant na zaslonu',
      mode: 'read',
      description: 'Odpre izbran šifrant (/sifranti/:slug) ali modul (nivo4, recepture, ceniki) v brskalniku in po potrebi nastavi iskalni filter q.',
      parameters: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'Slug šifranta (npr. partnerji, str-mesto, tarife, nivo4) ali modul (recepture, ceniki, register)' },
          q: { type: 'string', description: 'Iskalni filter na zaslonu (opcijsko)' }
        },
        required: ['slug']
      },
      execute: async (args) => {
        const slug = String(args.slug || '').trim().toLowerCase();
        const q = String(args.q || '').trim();
        const qs = q ? `?q=${encodeURIComponent(q)}` : '';
        let url = '';
        if (slug === 'register') url = `/register${qs}`;
        else if (slug === 'recepture') url = `/moduli/recepture${qs}`;
        else if (slug === 'ceniki') url = `/moduli/ceniki${qs}`;
        else {
          const def = getSifrantBySlug(slug);
          if (!def) throw new Error(`Šifrant "${slug}" ne obstaja.`);
          url = `/sifranti/${def.slug}${qs}`;
        }
        return {
          ok: true,
          url,
          summary: `Odpiram ${url}.`,
          uiEffect: { type: 'navigate', url }
        };
      }
    },
    createKronologijaAiTool({
      db: 'GASTRO',
      authDb: 'DBRECEPC',
      tableName: 'KRONOLOGIJA',
      projektId: () => Number(iniService.getParams()?.projektNo || 90),
      kronologijaPath: '/kronologija',
      queryRunner,
      dbManager
    }),
    {
      name: 'shrani_zapis_sifranta',
      label: 'Shrani zapis v šifrant',
      mode: 'confirm',
      description: 'Pripravi dodajanje ali posodobitev zapisa v standardnem šifrantu. Vedno prikaže predogled in zahteva potrditev uporabnika.',
      parameters: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'Slug šifranta (npr. drzave, poste, tarife, enote-mere)' },
          isEdit: { type: 'boolean', description: 'true za posodobitev obstoječega zapisa, false za nov zapis' },
          poljaJson: { type: 'string', description: 'JSON niz s pari polje:vrednost zapisa (npr. {"NAZIV":"Slovenija"})' }
        },
        required: ['slug', 'poljaJson']
      },
      preview: async (args) => {
        const slug = String(args.slug || '').trim().toLowerCase();
        const def = getSifrantBySlug(slug);
        if (!def) throw new Error(`Šifrant "${slug}" ne obstaja.`);
        if (BLOCKED_WRITE_SLUGS.has(slug)) {
          throw new Error(`Urejanje občutljivega šifranta "${slug}" preko AI ni dovoljeno.`);
        }
        const params = iniService.getParams() || {};
        if (params.nivo1234ReadOnly && NIVO1234_SLUGS.has(slug)) {
          throw new Error('Parameter Nivo1234ReadOnly = 1 prepoveduje urejanje NIVO1–NIVO4.');
        }
        let polja = args.polja && typeof args.polja === 'object' ? args.polja : {};
        if (typeof args.poljaJson === 'string' && args.poljaJson.trim()) {
          try {
            polja = JSON.parse(args.poljaJson);
          } catch (_) {
            throw new Error('Neveljaven JSON v poljaJson.');
          }
        }
        const isEdit = Boolean(args.isEdit);
        return {
          title: `${isEdit ? 'Posodobitev' : 'Nov zapis'} v šifrantu ${def.title}`,
          summary: `${isEdit ? 'Posodobi' : 'Dodaj'} zapis v ${def.title} (${def.table}).`,
          details: { slug, tabela: def.table, isEdit, ...polja }
        };
      },
      execute: async (args, context) => {
        const slug = String(args.slug || '').trim().toLowerCase();
        const def = getSifrantBySlug(slug);
        if (!def) throw new Error(`Šifrant "${slug}" ne obstaja.`);
        let polja = args.polja && typeof args.polja === 'object' ? args.polja : {};
        if (typeof args.poljaJson === 'string' && args.poljaJson.trim()) {
          polja = JSON.parse(args.poljaJson);
        }
        const res = await sifrantiService.saveSifrantRow(
          slug,
          polja,
          Boolean(args.isEdit),
          context?.user || null
        );
        return {
          ok: true,
          message: `Zapis v šifrantu ${def.title} je bil uspešno shranjen.`,
          reloadPage: true,
          result: res
        };
      }
    },
    {
      name: 'posodobi_ceno_v_ceniku',
      label: 'Posodobi ceno v ceniku',
      mode: 'confirm',
      description: 'Pripravi spremembo prodajne cene obstoječega artikla (NIVO4_ID) v izbranem ceniku (CENIK_ID). Zahteva potrditev uporabnika.',
      parameters: {
        type: 'object',
        properties: {
          cenikId: { type: 'integer', description: 'CENIK_ID cenika' },
          nivo4Id: { type: 'integer', description: 'NIVO4_ID artikla v ceniku' },
          novaCena: { type: 'number', description: 'Nova prodajna cena v EUR' }
        },
        required: ['cenikId', 'nivo4Id', 'novaCena']
      },
      preview: async (args, context) => {
        const matched = sifrantiWizard.matchScreen(context?.screenContext || {});
        const cenikId = Number(args.cenikId || (matched.screenId.startsWith('cenik') ? matched.entityId : 0) || 0);
        const nivo4Id = Number(args.nivo4Id || 0);
        const novaCena = Number(args.novaCena);
        if (!cenikId || !nivo4Id || !Number.isFinite(novaCena) || novaCena < 0) {
          throw new Error('Navedite veljaven cenikId, nivo4Id in nenegativno novaCena.');
        }
        const vr = await cenikiService.loadCenikVrDetail(cenikId, nivo4Id);
        if (!vr || !vr.vrstica) {
          throw new Error(`Artikel NIVO4_ID=${nivo4Id} ne obstaja v ceniku CENIK_ID=${cenikId}.`);
        }
        const staraCena = Number(vr.vrstica.CENA1 || 0);
        return {
          title: `Sprememba cene v ceniku #${cenikId}`,
          summary: `Artikel [${nivo4Id}] ${vr.vrstica.NAZIV || ''}: ${staraCena.toFixed(2)} EUR → ${novaCena.toFixed(2)} EUR.`,
          rows: [
            { label: 'Cenik', value: `#${cenikId} ${vr.glava?.NAZIV || ''}` },
            { label: 'Artikel', value: `[${nivo4Id}] ${vr.vrstica.NAZIV || ''}` },
            { label: 'Stara Cena 1', value: `${staraCena.toFixed(2)} EUR` },
            { label: 'Nova Cena 1', value: `${novaCena.toFixed(2)} EUR` }
          ]
        };
      },
      execute: async (args, context) => {
        const matched = sifrantiWizard.matchScreen(context?.screenContext || {});
        const cenikId = Number(args.cenikId || (matched.screenId.startsWith('cenik') ? matched.entityId : 0) || 0);
        const nivo4Id = Number(args.nivo4Id || 0);
        const novaCena = Number(args.novaCena);
        const vr = await cenikiService.loadCenikVrDetail(cenikId, nivo4Id);
        if (!vr || !vr.vrstica) {
          throw new Error(`Artikel NIVO4_ID=${nivo4Id} ne obstaja v ceniku CENIK_ID=${cenikId}.`);
        }
        const payload = {
          ...vr.vrstica,
          _origNivo4Id: nivo4Id,
          NIVO4_ID: nivo4Id,
          CENA1: novaCena
        };
        const out = await cenikiService.saveCenikVr(cenikId, payload, context?.user || null);
        if (!out.ok) {
          throw new Error((out.errors || ['Napaka pri shranjevanju cene.']).join(' '));
        }
        return {
          ok: true,
          message: `Cena 1 artikla [${nivo4Id}] v ceniku #${cenikId} je posodobljena na ${novaCena.toFixed(2)} EUR.`,
          refreshPage: true
        };
      }
    },
    {
      name: 'kopiraj_cenik_carovnik',
      label: 'Čarovnik: Kopiraj cenik',
      mode: 'confirm',
      description:
        'Kopira celoten cenik (glavo CENIKGL, vse vrstice CENIKVR in paketne sestave CENIKVR_VR) na izbrano ciljno stroškovno mesto, datum in naziv z opcijskim faktorjem za cene (npr. 1.05 za +5 %). Zahteva potrditev uporabnika.',
      parameters: {
        type: 'object',
        properties: {
          sourceCenikId: { type: 'integer', description: 'Izvorni CENIK_ID (če ni podan, se vzame trenutno odprti cenik)' },
          targetStrmId: { type: 'integer', description: 'Ciljno stroškovno mesto (STR_MESTO_ID)' },
          targetDatum: { type: 'string', description: 'Datum veljavnosti novega cenika (YYYY-MM-DD ali DD.MM.YYYY)' },
          targetNaziv: { type: 'string', description: 'Naziv novega cenika (največ 20 znakov)' },
          faktor1: { type: 'number', description: 'Faktor za Cena 1 (privzeto 1, npr. 1.05 za +5 %)' },
          faktor2: { type: 'number', description: 'Faktor za Cena 2 (privzeto 1)' }
        },
        required: ['targetStrmId', 'targetDatum', 'targetNaziv']
      },
      preview: async (args, context) => {
        const matched = sifrantiWizard.matchScreen(context?.screenContext || {});
        const srcId = Number(args.sourceCenikId || (matched.screenId.startsWith('cenik') ? matched.entityId : 0) || 0);
        if (!srcId) throw new Error('Navedite izvorni sourceCenikId ali najprej odprite cenik.');
        const detail = await cenikiService.loadCenikDetail(srcId, { hideZero: false });
        if (!detail) throw new Error(`Izvorni cenik #${srcId} ne obstaja.`);
        const f1 = Number(args.faktor1 || 1) || 1;
        const f2 = Number(args.faktor2 || 1) || 1;
        return {
          title: `Kopiranje cenika #${srcId} → ${String(args.targetNaziv || '').slice(0, 20)}`,
          summary: `Kopiral bom ${(detail.vrstice || []).length} vrstic iz cenika #${srcId} na STRM ${args.targetStrmId} (datum ${args.targetDatum}, faktor C1=${f1}, C2=${f2}).`,
          rows: [
            { label: 'Izvorni cenik', value: `#${srcId} ${detail.glava?.NAZIV || ''}` },
            { label: 'Ciljni STRM', value: String(args.targetStrmId) },
            { label: 'Nov datum', value: String(args.targetDatum) },
            { label: 'Nov naziv', value: String(args.targetNaziv || '').slice(0, 20) },
            { label: 'Faktor Cena 1 / 2', value: `${f1} / ${f2}` },
            { label: 'Št. vrstic za kopiranje', value: String((detail.vrstice || []).length) }
          ]
        };
      },
      execute: async (args, context) => {
        const matched = sifrantiWizard.matchScreen(context?.screenContext || {});
        const srcId = Number(args.sourceCenikId || (matched.screenId.startsWith('cenik') ? matched.entityId : 0) || 0);
        const out = await cenikiService.copyCenik(srcId, args, context?.user || null);
        if (!out.ok) {
          throw new Error((out.errors || ['Kopiranje cenika ni uspelo.']).join(' '));
        }
        return {
          ok: true,
          cenikId: out.cenikId,
          message: `Nov cenik #${out.cenikId} je ustvarjen (kopiranih vrstic: ${out.copiedVr}, sestav: ${out.copiedVrVr}).`,
          uiEffect: { type: 'navigate', url: `/moduli/ceniki/${out.cenikId}` }
        };
      }
    }
  ];
}

module.exports = {
  SIFRANTI_AI_SYSTEM_PROMPT,
  SIFRANTI_TRANSCRIBE_PROMPT,
  SIFRANTI_QUICK_PROMPTS,
  formatSifrantiScreenContext,
  authorizeSifrantiTool,
  getSifrantiAiTools
};
