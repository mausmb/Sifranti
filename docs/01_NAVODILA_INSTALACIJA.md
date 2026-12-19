# Navodila za namestitev — ROS Web Šifranti (`C:\GeminiCli\Sifranti`)

Centralna spletna aplikacija za enotno urejanje vseh 58+ šifrantov ROS sistema (splošni šifranti, NIVO4, recepture, ceniki, bazen, mobile/POS, boni, Kadris uvoz, lojalnost, likvidacija, delovni nalogi, jedilni listi).

---

## 1. Sistemske zahteve
- **Node.js:** v20.x ali novejši (**64-bit**)
- **Skupna knjižnica:** `C:\GeminiCli\ros-node-shared` (`@ros/core`, `@ros/skupni`, `@ros/ui-assets`)
- **Oracle (Thick način za Oracle 11g / 12c / 19c):**
  - 64-bitni Oracle Instant Client: `C:\oracle\instantclient_19_24`
  - `TNS_ADMIN`: mapa s `tnsnames.ora` (npr. `C:\app\client\pc\product\12.1.0\client_1\network\admin`)
  - `NLS_LANG`: **`SLOVENIAN_SLOVENIA.EE8MSWIN1250`**
- **MS SQL Server:** podprt neposredno prek ODBC Driver 17/18 ali `mssql` (`"dbType": "MSSQL"`).
- **Omrežna vrata:** privzeto **`3030`** (`http://<streznik>:3030`).

---

## 2. Namestitev in konfiguracija

1. Klonirajte repozitorij in namestite pakete:
   ```powershell
   git clone https://github.com/ros-d-o-o/Sifranti.git C:\GeminiCli\Sifranti
   cd C:\GeminiCli\Sifranti
   npm install
   ```
2. Nastavite podatkovne povezave prek spletnega čarovnika `http://localhost:3030/setup` (ali uredite `config\config.json` po predlogi):
   - **`GASTRO`** — glavni šifranti (NIVO4, recepture, ceniki, STR_MESTO, PARTNER, TARIFA, Mobile/POS, boni, jedilni listi)
   - **`DBRECEPC`** — avtentikacija uporabnikov (`OSEBJE`, `PRIORITETE_*`, `KRONOLOGIJA`, Kadris uvoz)
   - **`DBFAKT`** — šifranti fakturiranja in klavzul
3. Nastavitev prioritet:
   - Delphi `PROJEKT_ID = 90` → Web **Opcija A: `PROJEKT_ID = 1090`** (`PODROCJE_NAZIV = 'WEB'`).
   - Podroben opis vseh INI parametrov je v [02_NAVODILA_NASTAVITVE_INI.md](./02_NAVODILA_NASTAVITVE_INI.md).

---

## 3. Zagon in požarni zid

### Ročni zagon
```powershell
cd C:\GeminiCli\Sifranti
$env:NLS_LANG = "SLOVENIAN_SLOVENIA.EE8MSWIN1250"
npm start
```
Ali z zagonskimi skriptami: `C:\GeminiCli\Sifranti\dev_sifranti.bat`, `C:\GeminiCli\RosWebApps\RosStarter.bat` (`:3099`) ali `C:\GeminiCli\RosWebApps\dev_all.bat`.

### Požarni zid (PowerShell kot Administrator)
```powershell
New-NetFirewallRule -DisplayName "ROS Web Sifranti (3030)" -Direction Inbound -Protocol TCP -LocalPort 3030 -Action Allow
```

---

## 4. Verifikacija in testiranje
- Zdravstveni pregled: `http://localhost:3030/health` in `http://localhost:3030/api/ready`
- Avtomatski testi: `npm test`
- SQL regresijski paket (`EE8MSWIN1250` brez BOM): `sql\regression_test_pack\`
