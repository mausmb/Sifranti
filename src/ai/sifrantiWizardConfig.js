'use strict';

const { getSifrantBySlug } = require('../services/sifrantiCatalog');

/**
 * Deklarativna konfiguracija Kontekstnega AI Wizarda za ROS Web Šifranti.
 * Opisuje vse zaslone, privzete stolpce za lokalno filtriranje in logične poslovne poteke.
 */
const sifrantiWizardConfig = {
  appCode: 'SIFRANTI',
  appName: 'ROS Web Šifranti',
  screens: [
    {
      id: 'cenik_vr_edit',
      match: /^\/moduli\/ceniki\/(\d+)\/vrstica\/(\d+|nova)$/i,
      entityGroup: 1,
      subEntityGroup: 2,
      title: (m) => `Urejanje vrstice cenika #${m[1]} (artikel ${m[2]})`,
      hint: 'Uporabnik ureja vrstico cenika (CENIKVR) in spodaj njeno paketno sestavo (CENIKVR_VR). Če reče "filtriraj / prikaži ...", filtriraj tabelo sestave (CENIKVR_VR) z `filtriraj_trenutno_tabelo`.',
      defaultFilterColumn: 'Naziv'
    },
    {
      id: 'cenik_detail',
      match: /^\/moduli\/ceniki\/(\d+)$/i,
      entityGroup: 1,
      title: (m) => `Cenik #${m[1]} — vrstice cenika (CENIKVR)`,
      hint: (m) =>
        `Uporabnik gleda vrstice cenika CENIK_ID=${m[1]}. Če vpiše "prikaži ...", "filtriraj ..." ali "poišči ..." (npr. "bazen", "kava", "pivo"), VEDNO uporabi \`filtriraj_trenutno_tabelo\` na trenutni tabeli vrstic (NE skači na seznam cenikov!). Za analizo (npr. cene 0, število paketov) uporabi \`pregled_vrstic_odprtega_cenika\` s cenikId=${m[1]}.`,
      defaultFilterColumn: 'Naziv',
      quickPrompts: [
        'Filtriraj vrstice po "kava"',
        'Prikaži artikle v tem ceniku s ceno 0',
        'Počisti filter tabele',
        'Kopiraj ta cenik na drugo stroškovno mesto'
      ]
    },
    {
      id: 'ceniki_aktivni',
      match: /^\/moduli\/ceniki\/aktivni$/i,
      title: 'Seznam aktivnih cenikov',
      hint: 'Uporabnik gleda seznam aktivnih cenikov (CENIKGL). Za filtriranje po nazivu, STRM ali opisu uporabi `filtriraj_trenutno_tabelo`.',
      defaultFilterColumn: 'Naziv STRM'
    },
    {
      id: 'ceniki_list',
      match: /^\/moduli\/ceniki$/i,
      title: 'Seznam vseh cenikov',
      hint: 'Uporabnik gleda seznam vseh cenikov (CENIKGL). Za filtriranje po nazivu, STRM ali šifri uporabi `filtriraj_trenutno_tabelo`.',
      defaultFilterColumn: 'Naziv'
    },
    {
      id: 'receptura_detail',
      match: /^\/moduli\/recepture\/(\d+)$/i,
      entityGroup: 1,
      title: (m) => `Receptura #${m[1]} — sestavine (ARECEPT)`,
      hint: (m) =>
        `Uporabnik gleda sestavine recepture RECEPTURA_ID=${m[1]}. Če reče "filtriraj / prikaži ...", uporabi \`filtriraj_trenutno_tabelo\` na tabeli sestavin.`,
      defaultFilterColumn: 'NAZIVNIVO4'
    },
    {
      id: 'recepture_list',
      match: /^\/moduli\/recepture$/i,
      title: 'Seznam receptur (GLRECEPT)',
      hint: 'Uporabnik gleda seznam receptur. Za filtriranje uporabi `filtriraj_trenutno_tabelo`.',
      defaultFilterColumn: 'NAZIV'
    },
    {
      id: 'nivo4_vnos',
      match: /^\/moduli\/nivo4(?:\/vnos)?(?:\/(\d+))?$/i,
      entityGroup: 1,
      title: (m) => (m[1] ? `NIVO4 Vnos — artikel #${m[1]}` : 'NIVO4 — Artikli / Nov vnos'),
      hint: 'Uporabnik je na obrazcu kompleksnega vnosa NIVO4. Za iskanje črtnih kod ali NIVO4A v podtabelah uporabi `filtriraj_trenutno_tabelo`.',
      defaultFilterColumn: 'Naziv'
    },
    {
      id: 'sifrant_grid',
      match: /^\/sifranti\/([^/?#]+)$/i,
      entityGroup: 1,
      title: (m) => {
        const def = getSifrantBySlug(m[1]);
        return def ? `Šifrant: ${def.title} (${def.table})` : `Šifrant: ${m[1]}`;
      },
      hint: (m) =>
        `Uporabnik gleda tabelo šifranta "${m[1]}". Če reče "filtriraj / prikaži ...", uporabi \`filtriraj_trenutno_tabelo\` na trenutni tabeli (brez ponovnega nalaganja strani).`,
      defaultFilterColumn: 'Naziv'
    },
    {
      id: 'register',
      match: /^\/register$/i,
      title: 'Centralni register vseh šifrantov',
      hint: 'Uporabnik gleda tabelo vseh šifrantov. Za filtriranje registra uporabi `filtriraj_trenutno_tabelo`.',
      defaultFilterColumn: 'Šifrant'
    },
    {
      id: 'home',
      match: /^\/$/,
      title: 'Naslovna stran ROS Web Šifranti',
      hint: 'Uporabnik je na naslovni strani. Lahko odpreš želeni šifrant, cenik ali recepturo.'
    }
  ],
  flows: [
    {
      name: 'Lokalno filtriranje tabele',
      screens: ['cenik_detail', 'cenik_vr_edit', 'ceniki_list', 'ceniki_aktivni', 'receptura_detail', 'recepture_list', 'sifrant_grid', 'register'],
      instruction: 'Uporabi `filtriraj_trenutno_tabelo` za takojšnji filter brez zapuščanja zaslona in `pocisti_filtre_tabele` za izbris filtra.'
    },
    {
      name: 'Analiza odprtega cenika',
      screens: ['cenik_detail'],
      instruction: 'Za vprašanja o cenah 0, paketih, povprečni ceni ali seznamu artiklov v odprtem ceniku uporabi `pregled_vrstic_odprtega_cenika`.'
    },
    {
      name: 'Čarovnik za kopiranje cenika',
      screens: ['cenik_detail', 'ceniki_list', 'ceniki_aktivni'],
      instruction: 'Če uporabnik želi kopirati cenik (npr. na drug STRM ali s faktorjem/odstotkom), zberi izvorni cenikId (privzeto odprti cenik), ciljni STRM, datum, naziv in faktor ter uporabi `kopiraj_cenik_carovnik` (vedno s potrditveno kartico).'
    },
    {
      name: 'Čarovnik za spremembo cene vrstice',
      screens: ['cenik_detail', 'cenik_vr_edit'],
      instruction: 'Če uporabnik želi spremeniti Ceno 1 artikla v odprtem ceniku, uporabi `posodobi_ceno_v_ceniku` (s potrditveno kartico).'
    }
  ]
};

module.exports = {
  sifrantiWizardConfig
};
