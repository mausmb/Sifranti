# ROS Web Šifranti (`C:\GeminiCli\Sifranti`)

Centralna spletna aplikacija za enotno urejanje vseh šifrantov ROS aplikacij (Naročila, Fakture, CRM, Splošni šifranti) ter kompleksnih šifrantnih modulov na enem mestu.

- **Privzeta vrata:** `3030` (`http://localhost:3030`, v Dockerju `ros-sifranti` / `sifranti.*`)
- **Git repozitorij:** `https://github.com/mausmb/Sifranti`
- **Skupne knjižnice:** `@ros/core`, `@ros/skupni`, `@ros/ui-assets` (`C:\GeminiCli\ros-node-shared`)

## Funkcionalnosti

1. **Centralni register vseh 42 znanih šifrantov** (razvrščenih po 5 kategorijah: Splošni `@ros/skupni`, Artikli & NIVO, Naročila & Nabava, Fakturiranje, CRM).
2. **Ločeni kompleksni moduli (`src/modules/`):**
   - **NIVO4 — Pregled in izbor** (`/sifranti/nivo4`): hiter pregled, stolpčni filtri in izvoz Excel/CSV.
   - **NIVO4 — Kompleksni vnos (posebna pravila)** (`/moduli/nivo4/vnos` in `/moduli/nivo4/vnos/:id`): ločen obrazec in validacijska plast (`nivo4ModuleService.js`) za posebna poslovna pravila, povezana `NIVO4A` in `NIVO4BAR`.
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
- `git_commit.bat` — commit & push na `https://github.com/mausmb/Sifranti.git` (izključi `node_modules`, `config/config.json`, `sessions`, `.env`).
- `git_pull.bat` — prenos zadnjih sprememb z GitHuba.
