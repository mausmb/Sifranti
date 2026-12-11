# Tehnični povzetek za nadaljevanje in nadgradnje (`ROS Web Šifranti`)

> **Navodilo za naslednjo sejo (AI agent ali razvijalec):** Ta dokument je osrednja vstopna točka za nadaljevanje razvoja aplikacije **ROS Web Šifranti** (`C:\GeminiCli\Sifranti`). Pred kakršnimkoli načrtovanjem ali spreminjanjem kode najprej preberi ta dokument ter preveri obstoječe rešitve v `C:\GeminiCli\ros-node-shared`.

---

## 1. Zemljevid repozitorijev in izvornih kod

| Vloga | Lokacija na disku | Opis |
|---|---|---|
| **Spletna aplikacija Šifranti** | `C:\GeminiCli\Sifranti` | Express + EJS + Alpine.js + Tailwind spletna aplikacija (privzeta vrata `3030`) |
| **Skupna Node.js knjižnica** | `C:\GeminiCli\ros-node-shared` | Monorepo s paketi `@ros/core`, `@ros/skupni`, `@ros/ui-assets`, `@ros/ai-assistant` |
| **Izvorni Delphi Šifranti** | `C:\GeminiCli\Delphi\SkupninewArecept` | Originalni projekt `Sifranti.dpr`, `MainSifranti.pas/.dfm`, `Globals.pas`, `BazeROS.pas` |
| **Delphi KasaŠifranti (Bazen, Akcije)** | `C:\GeminiCli\Delphi\KasaSifranti` | `FormBazenKarte.pas/.dfm`, `FormAkcija*.pas/.dfm` |
| **Delphi Lojalnost** | `C:\GeminiCli\Delphi\Lojalnost` | `FormLoyalnostBrowse.pas/.dfm`, `DataLojalnost*.pas`, `FormLojalnost*.pas` |
| **Delphi Kadris / Navision** | `C:\GeminiCli\Delphi\Navision` | `FormUvoz4pot.pas/.dfm` (uvoz/izvoz osebja 4. pot) |
| **Delphi NewLib (jedro)** | `C:\GeminiCli\Delphi\Newlib` | `DataAIOsnovaSeq.pas`, `DataAIOsnovaLeto.pas`, `bcrypt.pas` |
| **Referenca INI parametrov** | `C:\GeminiCli\Sifranti\sifrantiini.md` in `AnaliazNivo4Recepture.md` | Popis vseh `Globals.pas` spremenljivk in `SIFRANTIINI` ključev |

### Kako brati Delphi izvorne datoteke (`.pas`, `.dfm`, `.dpr`)
Vse Delphi datoteke so v izvorni kodni tabeli **Windows-1250 (`CP1250` / ANSI) brez UTF-8 BOM** (nikoli jih ne spreminjaj v UTF-8!). V PowerShellu jih vedno beri z:
```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$enc = [System.Text.Encoding]::GetEncoding(1250)
[System.IO.File]::ReadAllText("C:\GeminiCli\Delphi\SkupninewArecept\MainSifranti.pas", $enc)
```

---

## 2. Stroga arhitekturna pravila in invariante (preverjane s testi)

1. **Pravilo `ros-node-shared` najprej (Brez podvajanja kode!):**
   - Vsak **enotabelni šifrant** spada v `@ros/skupni` (`packages/skupni/src/sifranti/*.js`), kjer avtomatsko dobi CRUD pogon (`sharedSifrantiService.js`), pravice `PRIORITETE_*`, revizijsko sled v `KRONOLOGIJA`, F2 iskalnike, stolpčne filtre in izvoz v `.xlsx` ter `EE8MSWIN1250` `.csv` (`exportService`).
   - V `C:\GeminiCli\Sifranti\src\modules/<modul>/` spadajo **izključno večtabelni (*master-detail*), procesni ali paketni moduli**.
2. **Kodna tabela `EE8MSWIN1250` (Windows-1250):**
   - Vse baze (Oracle in MS SQL) tečejo v `EE8MSWIN1250` (`NLS_LANG=SLOVENIAN_SLOVENIA.EE8MSWIN1250`).
   - Polje `SPOL` (`CHAR(1)`): vedno `'Z'` (ženski) ali `'M'` (moški) — znak `'Ž'` ni dovoljen.
   - Vse `.sql` regresijske skripte in `.csv` izvozi morajo biti zapisani v čistem **1-bajtnem `CP1250` brez UTF-8 BOM** (`iconv.encode(..., 'win1250')` oz. `exportService.sendCsv`).
3. **Dvojni SQL dialekt (Oracle + MS SQL):**
   - Vse poizvedbe tečejo prek `@ros/core` `queryRunner` (`query`, `queryOne`, `execute`, `withTransaction`) z vezanimi parametri `:paramName` in pomočniki `dbManager.getActiveDialect()` (`dialect.limitQuery(...)`, `dialect.castVarchar(...)`, `dialect.isOracle`).
   - Logične povezave (`Pooli`): `GASTRO` (privzeta podatkovna baza `dataDb`), `DBRECEPC` (avtentikacija `OSEBJE`, `PRIORITETE_*`, `POSTA`, `REGIJA`, `CRM*`, `BONI`), `DBFAKT` (fakturiranje), `DBGKSK` (glavna knjiga `KONTI` — če v `config.json` ni ločenega poola `DBGKSK`, `dbManager.getPool('DBGKSK')` samodejno pade nazaj na `GASTRO`).
4. **Števci in sekvence (`@ros/core` `seqService.js`):**
   - Standardna sekvenca (`Oracle SEQUENCE` / `MS SQL tabela AI`): `seqService.getNextVal('IME_SEQ', { db: 'GASTRO' })` (vsaka nova sekvenca mora biti dodana v `ALLOWED_SEQUENCES` v `seqService.js` in `allowedSequences` v `src/config/bootConfig.js`).
   - Tabelarični števec na obeh bazah (`SekvenceVTabeli := True` v Delphiju, npr. `VZOREC_AI`): `seqService.getNextVal('VZOREC_AI', { db: 'GASTRO', tableSeq: true })` (`ALLOWED_TABLE_SEQUENCES`).
   - Letni tabelarični števec (`TdmAIOsnovaLeto`, npr. `NAROC_ID (AI, LETO)`): `seqService.getNextYearlyVal('NAROC_ID', leto, { db: 'GASTRO' })`.
5. **UI / EJS invariante (strogo preverjane v `tests/verify-sifranti-app.test.js` Test #7):**
   - **Vsaka `<table>`** v `C:\GeminiCli\Sifranti\views/**/*.ejs` **MORA** vsebovati atribut `data-grid-filter="true"` (tudi na tiskalniških predlogah, kjer vrstico filtra skrijemo z `@media print`).
   - **Prepovedani klici `alert(`, `confirm(`, `prompt(`** v EJS predlogah — za potrditve uporabi `data-confirm="Ali res želite ..."` na `<form>` ali `<button>` (`partials/uiDialogs.ejs`) ali `window.uiAlert(...)`.
   - **Prepovedani lokalni F2 modali** — vedno kliči globalni `window.rosOpenF2Lookup({ type, context, title, returnFocusEl, onSelect })` (`partials/sharedF2LookupModal.ejs`).
   - **Zaščita neshranjenega vnosa:** vsak vnosni/urejevalni `<form>` mora imeti `data-dirty-guard="true"`, dokumentni *master-detail* zasloni pa ob nalaganju pokličejo `window.RosMultiTabGuard.watchDocument('<tip>:<id>')`.
   - **Seja in pripravljenost:** `FileSessionStore` s Keep-Alive (`POST /session/keepalive` + `sessionStorage` ključ `sifranti_tab_active`) in `readinessService` (`/api/ready`, `/health`).

---

## 3. Pregled trenutno zaključenega stanja

### 3.1 Katalog 1-tabelnih šifrantov v `@ros/skupni` (10 kategorij, 58 šifrantov)
- **Datoteke v `C:\GeminiCli\ros-node-shared\packages\skupni\src\sifranti\`:**
  - `splosniSifrantiDefs.js` (`nivo4` pregled, `partnerji`, `strm`, `osebje`, `naroc-osebe`, `poste`, `drzave`, `regije`, `tarife`, `enote-mere`, `konti` z vsemi polji iz `DataKonti.pas`, `jezikovne-skupine`, `valute`)
  - `artikliInNabavaSifrantiDefs.js` (`nivo1`, `nivo2`, `nivo3`, `nivo4a`, `nivo5`, `vezne-sifre`, `pakiranje`, `klavzule`, `vrsta-narocila`, `predloge-obdelave`, `partner-sifre-strm`, `kvaliteta`, `prazniki`, `embalaza`, `paritete`, `placila`, `dostavna-mesta`, `skladisca`)
  - `faktureSifrantiDefs.js` (`faktskupine`, `inifakt`, `popusti`, `provizije`, `vrste-prometa`, `vzorci`, `devizna-faktura`, `cenik-gl`)
  - `crmSifrantiDefs.js` (CRM in Program zvestobe šifranti na `DBRECEPC`)
  - `operativniSifrantiDefs.js`:
    - **Mobile & POS:** `mobile-naprave` (`MOBILE`), `mobile-placila` (`MOBILE_SETUP_PLACILA` + join `NACPLAC`), `mobile-printer-naroc` (`MOBILE_SETUP_PRINTER_NAROC`), `pos-tiskalniki` (`POSPRINTER`), `pos-vrste-tiskalnikov` (`POSPRINTER_TIP`)
    - **Lojalnost:** `lojalnost-br` (`LOJALNOST_BR`), `lojalnost-tip` (`LOJALNOST_TIP`), `lojalnost-natakar` (`LOJALNOST_NATAKAR`)
    - **Likvidacija:** `likv-tip-faktur` (`TIP_FAKTURE`), `likv-besedila` (`BESEDILA`), `likv-vrste-prometa` (`VRSTA_PROMETA` z `fixedWhere: { SKUPINA_PROMETA_ID: 10 }` in `autoMaxCol: 'VRSTA_PROMETA_ID'`)
    - **Delovni nalogi:** `delovna-mesta` (`DELOVNO_MESTO`), `dn-vrste` (`DN_VRSTA_DN`), `dn-statusi` (`DN_STATUS`)
    - **Boni:** `boni` (`DBRECEPC.BONI`, sekvenca `BON_AI`)
- **Podprti F2 iskalniki (`/sifranti/api/lookup/:type` v `sharedSifrantiService.js` + `sharedF2LookupModal.ejs`):**
  `nivo1`, `nivo2`, `nivo3`, `nivo4`, `nivo4a`, `nivo5`, `nivo4-bazen`, `partner`, `em`, `kvaliteta`, `pakiranje`, `strm`, `firma`, `osebje`, `klavzula`, `drzava`, `regija`, `tarifa`, `konto`, `posta`, `mobile-setup`, `pos-printer`, `pos-printer-tip`, `vrsta-placila`, `lojalnost-br`, `lojalnost-tip`, `delovno-mesto`, `dn-vrsta`, `dn-status`.

### 3.2 Vseh 12 kompleksnih modulov v `C:\GeminiCli\Sifranti\src\modules\`

| Modul | URL pot (`src/app.js`) | Datoteke (`src/modules/...` & `views/moduli/...`) | Baza & Tabele | Ključne posebnosti |
|---|---|---|---|---|
| **NIVO4 Vnos** | `/moduli/nivo4` | `nivo4/nivo4ModuleRoutes.js`, `nivo4ModuleService.js` | `GASTRO`: `NIVO4`, `NIVO4A`, `NIVO4BAR` | Pravila konsignacije, `ModelKrka`, zaklep ob prometu (`MATE_VR`/`RACPOZIC`) |
| **Recepture** | `/moduli/recepture` | `recepture/receptureRoutes.js`, `receptureService.js`, `recepture*.ejs` | `GASTRO`: `GRECEPT`, `ARECEPT` | Klasični način + časovno verziranje `RecepturePoCasu` (SCD Type 2, `ZAKLENJENO`) |
| **Ceniki** | `/moduli/ceniki` | `ceniki/cenikiRoutes.js`, `cenikiService.js`, `cenik*.ejs` | `GASTRO`: `CENIKGL`, `CENIKVR`, `CENIKVR_VR` | Aktivni ceniki, kopiranje cenika, paketna sestava `CENIKVR_VR` (brez rekurzije, retrogradni DDV) |
| **Bazen** | `/moduli/bazen` | `bazen/bazenRoutes.js`, `bazenService.js`, `bazen/bazen*.ejs` | `GASTRO`: `BAZENKARTE` | Vrste kart `1..6`, BLOB `SLIKA`, serijsko generiranje `Od..Do`, paketni reverz, Code128B SVG tisk |
| **Mobile** | `/moduli/mobile` | `mobile/mobileModuleRoutes.js`, `mobileModuleService.js`, `mobile/*.ejs` | `GASTRO`: `MOBILE_SETUP`, `MOBILE_SETUP_MIZE`, `MOBILE`, `HITRETIPKE`, `POSPRINTER`, `KRONOLOGIJA` | 4 podmoduli: Prodajna mesta + Mize + `MOBINI` JSON (matrika + F7 izbris ključa), Hitre tipke (`5x5`/`6x6`/`7x5` + 38 barv), WEB print SOAP test, Aktivacija + Oracle/MSSQL verzije APK/EXE |
| **Naročila storitve** | `/moduli/narocila-storitve` | `narocila-storitve/narocilaStoritve*.js`, `narocila-storitve/*.ejs` | `GASTRO`: `NAROC_GL`, `NAROC_VR`, `KLAVZULA` | Letni števec `NAROC_ID`, sekvenca `NAROCVR_AI`, izračun rabata/DDV, vgrajen HTML tisk + SOAP `NarocGetPdf_2` / `NarocSendMail` |
| **Boni slabitev** | `/moduli/boni-slabitev` | `boni/boniSlabitev*.js`, `boni/slabitevIndex.ejs` | `DBRECEPC`: `BONI` | 4 pogledi (*Saldo*, *Stanje*, *Zgodovina*, *Simulacija* z `Memo` poročilom) + potrjena oslabitev `SDATUM`/`SSALDO` |
| **Kadris uvoz** | `/moduli/kadris-uvoz` | `kadris/kadrisUvoz*.js`, `kadris/kadrisIndex.ejs` | `DBRECEPC`: `OSEBJE` | Samodejna detekcija `CP1250`/`UTF-8` CSV, diff tabela, razrešitev konfliktov `KARTICA_ID` (`ZeObstaja`), `#4P` deaktivacija, izvoz *ROS → 4Pot* v `CP1250` |
| **Lojalnost** | `/moduli/lojalnost` | `lojalnost/lojalnost*.js`, `lojalnost/shemaIndex.ejs` | `GASTRO`: `LOJALNOSTNA_SHEMA` | Dinamični F2 za `NIVOROS` (`NIVO1..4`), kontrola duplikatov (`sqlKontrola`) in prekrivanja obdobij (`sqlKontrolaDatumi`) |
| **Likvidacija Vzorci** | `/moduli/likvidacija` | `likvidacija/likvidacija*.js`, `likvidacija/vzorciIndex.ejs` | `GASTRO`: `VZORCI` (+ lookup `TIPPARTNER >= 9`, `VRSTA_PROMETA` sk. 10) | Tabelarični števec `VZOREC_AI`, ključi `KLJUC1..8` / `DO_KLJUC1..8`, kopiranje vzorca (`kopi_vorec`) in kontrola prekrivanj |
| **Delovni nalogi** | `/moduli/delovni-nalogi` | `delovni-nalogi/delovniNalogi*.js`, `delovni-nalogi/dn*.ejs` | `GASTRO`: `DN_GL`, `DN_VR` | Sekvenci `DN_AI` in `DNVR_AI`, 4 načini tvorjenja `DN_ID` s predpono, podpora `DNGL=1`, kalkulacija vrstic, kopiranje in tisk |
| **Jedilni listi** | `/moduli/jedilni-listi` | `jedilni-listi/jedilniListi*.js`, `jedilni-listi/jedilni*.ejs` | `GASTRO`: `JEDILNI_GL`, `JEDILNI_VR`, `MATE_NCENE_GL`, `NIVO4CENE`, `ARECEPT` | Zaklepanje (`ZAKLENJENO=2` / `stdninazaj`), polnjenje iz recepture, 5 načinov osveževanja cen, kopiranje dneva, *Polnjenje Od–Do* in rekurzivna granulacija receptur |

---

## 4. Seznam možnih naslednjih nadgradenj (preostali meniji iz Delphi `MainSifranti.dfm`)

Če uporabnik naroči nadaljnji prenos preostalih funkcij iz starega Delphi `Sifranti.exe`, so v `C:\GeminiCli\Delphi\SkupninewArecept\MainSifranti.dfm` še naslednji neizdelani sklopi:

1. **Dietetika (`Dietetika1` v `MainSifranti.dfm`):**
   - *Živila*, *Podskupine*, *Skupine*, *Template vrstic* (`DataKalorijeZivilo.*`, `DataDiet*.*`, `FormDiet*.*`) ter izpis hranilnih sestavnic (`ReportDietSestava.*`).
2. **Kasa — preostale blagajniške tabele (`Kasa` v `MainSifranti.dfm`):**
   - *Vrste plačil* (`DataVrstePlacil.*` — tabela `GASTRO.NACPLAC`, dodati v `@ros/skupni` + levi meni `Kasa`),
   - *Klasične Hitre tipke POS* (`Hitretipke1Click`), *NP Makro* (`NPMakro1Click`), *Sankomat Nivo4* in *Sankomat osebe*,
   - *Plačila - Slip* (`FormSlipEma.*` — parametri `SlipAcqSubString`, `PlaciloIdKK` so že v `sifrantiIniCatalog.js`),
   - *Akcije in kuponi iz `KasaSifranti`* (`FormAkcija.*`, `FormAkcijaArtikli.*`, `FormAkcijaAvtomat.*`, `FormAkcijaKuponi.*`, `FormAkcijaStrm.*`).
3. **Cenik — napredna masovna orodja (`PostaviObrat1` v `MainSifranti.dfm`):**
   - *Cenik Quick Edit* (`FormCenikEdit.*`), *Pregled cenikov po Nivo4 za vsa STRM* (`FormCenikPoNivo4.*` / `FormCenikZaNivo4.*`),
   - *Kalkulacije ceniki / Kalkulacija zaloge / Nabavne cene* (`FormKalkulacije.*`, `DataNivo4Cene.*`),
   - *Obnova PLU šifer iz NIVO4 v CENIK*, *Čiščenje neaktivnih NIVO4 iz cenikov*, *Čiščenje pretečenih cenikov*,
   - *Prenos GIS-HIS* (`FormCenikGisHis.*` — parametri `KopiGisCenikStrm`, `KopiGisCenikID`, `KopiHisCenikStrm` so že v `sifrantiIniCatalog.js`).
4. **Gastro & Recepcija (`Gastro` in `Recepcija1` v `MainSifranti.dfm`):**
   - *Opombe POS*, *Dodatki za prodajo na POS* (`DataDodatki.*`, `FormDodatki.*`), *Kontrola sestave jedilnih listov* (`FormKontrolaSestave.*`),
   - *Prenos Nivo4 ==> Storitve recepcije* (`FormPrenosNivo4.*`) in *Storitve Nazivi*.
5. **Splošni — manjši podšifranti (`Splosni` v `MainSifranti.dfm`):**
   - *Partnerji → Žiro računi* (`DataPartnerZiro.*`) in *Lasten žiro*,
   - *Osebje funkcije*, *Osebje DM* (`DataOsebjeDM.*`), *Šifre URS* (`DataSifreURS.*`), *Department (USALI)* (`DataDepartment.*`), *Odbitni deleži*, *Tipi Aktivnosti*, *Tip DZ* (`DataTipDZ.*`), *Tip Partner* (`DataTipPartner.*`), *Destinacije* (`DataDestinacije.*`), *Poslovni prostor (FURS)*, *Strm povezave / Strm POS ID*, *Micros prepovedi*.
6. **Servisni pripomočki (`Liste1 / Servis` v `MainSifranti.dfm`) in AI pomočnik:**
   - Servisne akcije (*Osveži Nivo4*, *Osveži Nivo5*, *Osveži Nivo4 iz Nivo3 — davki*, *Osveži Cenik*, *Kontrola receptur*, *Auto Create Recepture*, *Trenutne zaloge*),
   - Dodatna domenska bralna/potrditvena AI orodja v `src/services/aiSifrantiTools.js` za nove module (npr. AI pregled bazenskih kart, AI analiza jedilnikov in simulacija slabitve bonov).

---

## 5. Recept za dodajanje novega šifranta ali modula

### A) Dodajanje novega 1-tabelnega šifranta
1. Preveri Delphi `Data*.dfm` in `Data*.pas` (točno ime tabele, `Connection` → `GASTRO` / `DBRECEPC` / `DBFAKT` / `DBGKSK`, PK, sekvenca, obvezna polja in relacije).
2. Dodaj definicijo `*_DEF` v ustrezno datoteko v `C:\GeminiCli\ros-node-shared\packages\skupni\src\sifranti\` (vedno `allowDelete: true`, ustrezni `joins`, `lookup`, `defaultValue`, po potrebi `fixedWhere` / `autoMaxCol` / `seq`).
3. Če uporablja nov F2 lookup ali novo sekvenco:
   - Dodaj lookup v `sharedSifrantiService.js` (`searchSifrantLookup` + po potrebi `SMALL_DROPDOWN_TYPES`) in preset v `views/partials/sharedF2LookupModal.ejs`.
   - Dodaj sekvenco v `@ros/core` `seqService.js` (`ALLOWED_SEQUENCES`) in `Sifranti/src/config/bootConfig.js`.
4. Vključi seznam oz. slug v `C:\GeminiCli\Sifranti\src\services\sifrantiCatalog.js` in dodaj menijsko postavko s stabilnim `menuKey` v `C:\GeminiCli\Sifranti\src\config\menuConfig.js`.

### B) Dodajanje novega kompleksnega modula
1. Ustvari `src/modules/<modul>/<modul>Service.js` (izvozi tudi čiste validacijske/izračunske funkcije za enotne teste!) in `<modul>Routes.js` (`create<Modul>Routes()`).
2. Ustvari EJS predloge v `views/moduli/<modul>/` — obvezno upoštevaj `data-grid-filter="true"` na vsaki `<table>`, `data-dirty-guard="true"` na vnosnih formah, `data-confirm` za brisanje/paketne akcije in `window.rosOpenF2Lookup` za F2.
3. Priključi router v `src/app.js` pod `/moduli/<modul>`, dodaj menijsko postavko v `src/config/menuConfig.js` in zaslon v `src/ai/sifrantiWizardConfig.js`.
4. Dodaj regresijske testne podatke (`998100..998999`) v `sql/regression_test_pack/*.sql` (izključno v `CP1250` brez UTF-8 BOM!) ter enotne/E2E teste v `tests/`.

---

## 6. Zagon aplikacije in verifikacija

```powershell
# 1. Avtomatski testi v skupni knjižnici (23 testov: @ros/core, @ros/skupni, @ros/ai-assistant)
Set-Location "C:\GeminiCli\ros-node-shared"; npm test

# 2. Avtomatski testi v aplikaciji Šifranti (25 testov: katalog, moduli, EJS kompilacija, E2E, CP1250 SQL paket)
Set-Location "C:\GeminiCli\Sifranti"; npm test

# 3. Lokalni razvojni zagon (http://localhost:3030)
C:\GeminiCli\Sifranti\dev_sifranti.bat
```


## 7. Obvezno pravilo za datumske maske (`dd.mm.yyyy` — posodobitev 11.12.2026)
* V celotni aplikaciji **ROS Šifranti** (vseh 17 modulskih pogledov + skupni `@ros/skupni` `sharedIndex.ejs`) so vsa datumska vnosna polja poenotena na EU masko **`dd.mm.yyyy`** z vključenim skupnim koledarčkom **`/vendor/ros-date-input.js`** (`<input type="text" data-ros-date="true" placeholder="dd.mm.yyyy" maxlength="10">`).
* Uporaba `<input type="date">` in `<input type="datetime-local">` je trajno prepovedana in samodejno blokirana s testom #7 v `tests/verify-sifranti-app.test.js`.
* Pravilo je trajno zapisano tudi v `C:\GeminiCli\RosWebApps\SKILLS.md` in `C:\GeminiCli\ros-node-shared\UI_STANDARDI.md`.
