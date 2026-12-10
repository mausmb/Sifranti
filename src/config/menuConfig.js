'use strict';

/**
 * Hierarhična definicija levega menija aplikacije ROS Web Šifranti
 * (po zgledu Delphi MainFormSifranti.MainMenu).
 *
 * Vsaka skupina in postavka ima stabilen `menuKey`, ki se povezuje na
 * sistem prioritet (PRIORITETE_PROJEKTOV / PRIORITETE_OSEBJA / PRIORITETE_SKUPINE).
 */
const SIDEBAR_MENU_GROUPS = [
  {
    menuKey: 'mnuPregled',
    label: 'Pregled',
    icon: '🏠',
    defaultOpen: true,
    items: [
      { menuKey: 'mnuDomov', label: 'Naslovna stran', href: '/', icon: '🏠', exact: true, alwaysVisible: true },
      { menuKey: 'mnuRegister', label: 'Centralni register', href: '/register', icon: '📚', badgeKey: 'totalSifrantiCount' }
    ]
  },
  {
    menuKey: 'mnuSplosni',
    label: 'Splošni',
    icon: '🗂️',
    items: [
      { menuKey: 'mnuSplosniPartnerji', label: 'Partnerji', href: '/sifranti/partnerji' },
      { menuKey: 'mnuSplosniStrm', label: 'Stroškovna mesta (STRM)', href: '/sifranti/strm' },
      { menuKey: 'mnuSplosniOsebje', label: 'Osebje', href: '/sifranti/osebje' },
      { menuKey: 'mnuSplosniTarife', label: 'Tarife (DDV)', href: '/sifranti/tarife' },
      { menuKey: 'mnuSplosniEnoteMere', label: 'Enote mere', href: '/sifranti/enote-mere' },
      { menuKey: 'mnuSplosniVrstePrometa', label: 'Vrste prometa', href: '/sifranti/vrste-prometa' },
      { menuKey: 'mnuSplosniValute', label: 'Valute / Tečajnica', href: '/sifranti/valute' },
      { menuKey: 'mnuSplosniDrzave', label: 'Države', href: '/sifranti/drzave' },
      { menuKey: 'mnuSplosniPoste', label: 'Pošte', href: '/sifranti/poste' },
      { menuKey: 'mnuSplosniRegije', label: 'Regije', href: '/sifranti/regije' },
      { menuKey: 'mnuSplosniKonti', label: 'Kontni plan', href: '/sifranti/konti' },
      { menuKey: 'mnuSplosniPakiranje', label: 'Pakiranje', href: '/sifranti/pakiranje' },
      { menuKey: 'mnuSplosniVezneSifre', label: 'Vezne šifre', href: '/sifranti/vezne-sifre' }
    ]
  },
  {
    menuKey: 'mnuMateriali',
    label: 'Materiali (NIVO)',
    icon: '📦',
    items: [
      { menuKey: 'mnuNivo1', label: 'Nivo 1', href: '/sifranti/nivo1' },
      { menuKey: 'mnuNivo2', label: 'Nivo 2', href: '/sifranti/nivo2' },
      { menuKey: 'mnuNivo3', label: 'Nivo 3', href: '/sifranti/nivo3' },
      { menuKey: 'mnuNivo4Pregled', label: 'Nivo 4 — Pregled', href: '/sifranti/nivo4' },
      { menuKey: 'mnuNivo4Vnos', label: 'Nivo 4 — Novi vnos', href: '/moduli/nivo4/vnos' },
      { menuKey: 'mnuNivo5', label: 'Nivo 5 (Črtne kode)', href: '/sifranti/nivo5' },
      { menuKey: 'mnuNivo4a', label: 'Nivo 4a', href: '/sifranti/nivo4a' }
    ]
  },
  {
    menuKey: 'mnuNormativi',
    label: 'Normativi',
    icon: '🍲',
    items: [
      { menuKey: 'mnuReceptureVnos', label: 'Vnos receptur', href: '/moduli/recepture' }
    ]
  },
  {
    menuKey: 'mnuCenik',
    label: 'Cenik',
    icon: '🏷️',
    items: [
      { menuKey: 'mnuCenikVnos', label: 'Vsi ceniki', href: '/moduli/ceniki', exact: true },
      { menuKey: 'mnuCenikAktivni', label: 'Aktivni ceniki', href: '/moduli/ceniki/aktivni' },
      { menuKey: 'mnuCenikNov', label: '+ Nov cenik', href: '/moduli/ceniki/nov' }
    ]
  },
  {
    menuKey: 'mnuOstaliRegistri',
    label: 'Področni šifranti',
    icon: '🧩',
    items: [
      { menuKey: 'mnuSifrantiNabava', label: 'Nabava / Naročila', href: '/register?kat=nabava' },
      { menuKey: 'mnuSifrantiFakture', label: 'Fakturiranje', href: '/register?kat=fakture' },
      { menuKey: 'mnuSifrantiCrm', label: 'CRM / Program zvestobe', href: '/register?kat=crm' }
    ]
  },
  {
    menuKey: 'mnuSetup',
    label: 'SetUp / Admin',
    icon: '⚙️',
    requiresAdmin: true,
    items: [
      { menuKey: 'mnuAdminIni', label: 'INI nastavitve', href: '/admin/ini', requiresAdmin: true },
      { menuKey: 'mnuAdminPrioritete', label: 'Prioritete', href: '/admin/prioritete', requiresAdmin: true },
      { menuKey: 'mnuAdminAiPravila', label: 'AI Pravila', href: '/admin/ai-pravila', requiresAdmin: true },
      { menuKey: 'mnuAdminSetup', label: 'Setup baz', href: '/setup', requiresAdmin: true }
    ]
  }
];

function extractAllowedMenuSet(user) {
  const raw = user?.allowedMenus || user?.privileges?.menus || null;
  if (!raw) return null;
  if (raw instanceof Set) return raw.size > 0 ? raw : null;
  if (Array.isArray(raw)) return raw.length > 0 ? new Set(raw.map(String)) : null;
  if (typeof raw === 'object') {
    const keys = Object.keys(raw).filter((k) => Boolean(raw[k]));
    return keys.length > 0 ? new Set(keys) : null;
  }
  return null;
}

/**
 * Filtrira levi meni glede na prijavljenega uporabnika in njegove prioritete.
 * - Admin / XXL vidi vse skupine in postavke.
 * - Navaden uporabnik ne vidi `requiresAdmin` postavk.
 * - Če ima uporabnik naložene prioritete (`user.allowedMenus` / `user.privileges.menus`),
 *   vidi samo dovoljene `menuKey` postavke (ter `alwaysVisible` domačo stran).
 */
function filterMenuForUser(user) {
  const isAdmin = Boolean(user && (user.isAdmin || user.isXXL));
  const allowedSet = isAdmin ? null : extractAllowedMenuSet(user);

  const out = [];
  for (const grp of SIDEBAR_MENU_GROUPS) {
    if (grp.requiresAdmin && !isAdmin) continue;
    const items = (grp.items || []).filter((item) => {
      if (item.requiresAdmin && !isAdmin) return false;
      if (!allowedSet) return true;
      if (item.alwaysVisible) return true;
      return allowedSet.has(item.menuKey) || allowedSet.has(grp.menuKey);
    });
    if (items.length > 0) {
      out.push({ ...grp, items });
    }
  }
  return out;
}

const { SIFRANTI_PRIVILEGE_KEYS } = require('@ros/skupni');

/**
 * Ploski seznam vseh menuKey definicij za @ros/skupni createSharedPrioriteteRoutes.
 */
function getMenuDefinitionsForPrioritete() {
  const defs = [
    { name: SIFRANTI_PRIVILEGE_KEYS.EDIT_ALL, caption: 'Šifranti — Dodajanje in urejanje zapisov' },
    { name: SIFRANTI_PRIVILEGE_KEYS.DELETE_ALL, caption: 'Šifranti — Brisanje zapisov' }
  ];
  for (const grp of SIDEBAR_MENU_GROUPS) {
    defs.push({ name: grp.menuKey, caption: `[Skupina] ${grp.label}` });
    for (const item of grp.items || []) {
      defs.push({ name: item.menuKey, caption: `${grp.label} — ${item.label}` });
    }
  }
  return defs;
}

module.exports = {
  SIDEBAR_MENU_GROUPS,
  filterMenuForUser,
  getMenuDefinitionsForPrioritete
};
