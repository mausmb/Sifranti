# ROS Web Šifranti (`C:\GeminiCli\Sifranti`)

Centralna spletna aplikacija za enotno urejanje vseh šifrantov ROS aplikacij (Naročila, Fakture, CRM, Splošni šifranti) ter kompleksnih šifrantnih modulov na enem mestu.

- **Privzeta vrata:** `3030` (`http://localhost:3030`, v Dockerju `ros-sifranti` / `sifranti.*`)
- **Git repozitorij:** `https://github.com/ros-d-o-o/Sifranti`
- **Skupne knjižnice:** `@ros/core`, `@ros/skupni`, `@ros/ui-assets` (`C:\GeminiCli\ros-node-shared`)
- **Tehnični povzetek za nadaljevanje in nadgradnje:** [`TEHNICNI_POVZETEK_IN_NADALJEVANJE.md`](./TEHNICNI_POVZETEK_IN_NADALJEVANJE.md)

## Funkcionalnosti

1. **Centralni register vseh 58+ znanih šifrantov** (razvrščenih po 10 kategorijah: Splošni `@ros/skupni`, Artikli & NIVO, Naročila & Nabava, Fakturiranje, CRM, Mobile & POS Tiskalniki, Lojalnost, Likvidacija, Delovni nalogi, Boni).
2. **Ločeni kompleksni moduli (`src/modules/`):**
   - **NIVO4 — Pregled in kompleksni vnos** (`/sifranti/nivo4`, `/moduli/nivo4/vnos`).
   - **Recepture (Normativi)** (`/moduli/recepture`).
   - **Ceniki (`CENIKGL` / `CENIKVR` / `CENIKVR_VR`)** (`/moduli/ceniki`).
   - **Bazen (`FormBazenKarte`)** (`/moduli/bazen` — bazenske karte, serijske karte, reverz, slika, izpis s črtno kodo).
   - **Mobile (`FormMobileSetup`, `FormMobileMize`, `FormMobIni`, `FormMobileHT`, `FormMobileWebPrinter`, `FormMobileAktiviraj`)** (`/moduli/mobile/*` + 5 šifrantov v `@ros/skupni`).
   - **Naročila storitve & Klavzule (`FormNarocila`)** (`/moduli/narocila-storitve` + `/sifranti/klavzule`).
   - **Boni & Boni slabitev (`FormSlabitve`, `DataBoni`)** (`/moduli/boni-slabitev` + `/sifranti/boni`).
   - **Kadris uvoz osebja — 4. pot (`FormUvoz4pot`)** (`/moduli/kadris-uvoz` — `EE8MSWIN1250` CSV diff in sinhronizacija z `DBRECEPC.OSEBJE`).
   - **Lojalnost (`FormLoyalnostBrowse`, `DataLojalnost*`)** (`/moduli/lojalnost` + `/sifranti/lojalnost-*`).
   - **Likvidacija (`Likv.`)** (`/moduli/likvidacija/vzorci` + `/sifranti/likv-tip-faktur`, `/sifranti/likv-besedila`, `/sifranti/konti`, `/sifranti/likv-vrste-prometa`).
   - **Delovni nalogi (`FormDnGl`, `DataDN*`, `dataDM`)** (`/moduli/delovni-nalogi` + `/sifranti/delovna-mesta`, `/sifranti/dn-vrste`, `/sifranti/dn-statusi`).
   - **Jedilni listi (`FormJedilniGl`, `FormJedilniNarocilo`)** (`/moduli/jedilni-listi` — vnos po STRM/datumu, polnjenje Od–Do, izpisi in rekurzivna granulacija receptur).
3. **Regresijski SQL paket (`EE8MSWIN1250` brez UTF-8 BOM):** `sql/regression_test_pack/` (`01_seed_*`, `02_snapshot_and_compare.sql`, `03_reset_for_rerun.sql`, `04_cleanup_all_test_data.sql`).
3. **Enotna prijava, prioritete in DB setup:**
   - Prijava prek skupnega `createSharedAuthRoutes` (`@ros/skupni`, BCrypt NFKC + Keep-Alive).
   - Upravljanje prioritet (`/admin/prioritete`, `PROJEKT_ID = 90`, tabele `PRIORITETE_PROJEKTOV`, `PRIORITETE_OSEBJA`, `PRIORITETE_SKUPINE`; zapis menijev v `PRIORITETE_PROJEKTOV` je trenutno na pavzi).
   - Začetna nastavitev DB povezav `GASTRO`, `DBRECEPC`, `DBFAKT` prek `/setup`.

## Lokalni zagon in testi

```bat
C:\GeminiCli\Sifranti\dev_sifranti.bat
```

Testi:
```bat
npm test
```

## Git skripte
- `git_commit.bat` — commit & push na `https://github.com/ros-d-o-o/Sifranti.git` (izključi `node_modules`, `config/config.json`, `sessions`, `.env`).
- `git_pull.bat` — prenos zadnjih sprememb z GitHuba.
