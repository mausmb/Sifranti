# Analiza `Globals.pas` in INI parametrov za `Sifranti.dpr` (`SIFRANTIINI`)

Izvorni projekt: `C:\GeminiCli\Delphi\SkupninewArecept\Sifranti.dpr` (396 enot) in `Globals.pas` (288 globalnih `var` spremenljivk).

## Povzetek analize

| Kategorija | Število `var` | Opis |
|---|---:|---|
| **Skupaj `var` v `Globals.pas`** | **288** | Vse globalne spremenljivke (vrstice 20–332) |
| Uporabljene v `Sifranti.dpr` — **INI (priporočene za `SIFRANTIINI`)** | **127** | Aktivne poslovne in sistemske INI nastavitve |
| Uporabljene v `Sifranti.dpr` — **INI (VCL / legacy / EUR prehod)** | **31** | Namizni izgled, barve, EUR/SIT prehod, prevodi |
| Uporabljene v `Sifranti.dpr` — **Privilegiji (`PRIORITETE`)** | **8** | Berejo se iz `UNITPRIVILEGIJI.privilegiji.dovoljeno`, NE iz INI |
| Uporabljene v `Sifranti.dpr` — **Runtime / seja / DB setup** | **42** | Tekoča oseba, datumi, žetoni, `SETUP_STRM` — NE iz INI |
| **Neuporabljene v `Sifranti.dpr`** | **80** | Od tega 21 ima mrtvo INI branje v `Globals.pas`, 59 brez INI |

> Posebna podrobna analiza spremenljivk za **NIVO4** in **Recepture** je v datoteki [`AnaliazNivo4Recepture.md`](./AnaliazNivo4Recepture.md).

## 1. Aktivne INI spremenljivke v `Sifranti.dpr` — kandidati za `SIFRANTIINI` (127)

### 1.1 Prijava / Varnost / Prioritete / Kronologija (11)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `geslodolzina` | `INT` | `[PARAMETRI] geslodolzina` (privzeto: `5`) | — | `FormSpremeniGeslo.pas` (10) |  |
| `geslomix` | `BOOL` | `[PARAMETRI] geslomix` (privzeto: `False`) | — | `FormSpremeniGeslo.pas` (7), `FormOsebje.pas` (5), `FormCitanjeOsebe.pas` (5), `dataOsebje.pas` (2), `MainSifranti.pas` (1) |  |
| `geslozgodovina` | `BOOL` | `[PARAMETRI] geslozgodovina` (privzeto: `False`) | — | `FormSpremeniGeslo.pas` (4) |  |
| `OsebjeFunkcijaSkupina` | `INT` | `[PARAMETRI] OsebjeFunkcijaSkupina` (privzeto: `98`) | — | `FormOsebje.pas` (1), `dataOsebje.pas` (1) |  |
| `ADprijava` | `BOOL` | `[PARAMETRI] ADprijava` (privzeto: `false`) | — | `Sifranti.dpr` (1), `MainSifranti.pas` (1) |  |
| `ADnaziv` | `STRING` | `[PARAMETRI] ADnaziv` (privzeto: `''`) | — | `FormCitanjeOsebeAD.pas` (1) |  |
| `PreveriGeslo` | `BOOL` | `[PARAMETRI] PreveriGeslo` (privzeto: `false`) | — | `Sifranti.dpr` (1), `MainSifranti.pas` (1) |  |
| `KronologdbName` | `STRING` | `[PARAMETRI] KronologdbName` (privzeto: `'GASTRO'`) | — | `DataKronologija.pas` (3) |  |
| `TabelaAIKronolog` | `STRING` | `[PARAMETRI] TabelaAIKronolog` (privzeto: `''`) | — | `DataKronologija.pas` (4) |  |
| `PrioriteteDaNe` | `BOOL` | `[PRIORITETE] UPORABIM PRIORITETE` (privzeto: `0`)<br>`[PARAMETRI] UPORABIM PRIORITETE` (privzeto: `0`) | — | `MainSifranti.pas` (5) |  |
| `ProjektNo` | `INT` | `[PRIORITETE] ŠTEVILKA PROJEKTA` (privzeto: `90`)<br>`[PARAMETRI] ŠTEVILKA PROJEKTA` (privzeto: `90`) | — | `MainSifranti.pas` (1), `DataKronologija.pas` (1) |  |

### 1.2 NIVO4 + Recepture (skupno) (9)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `RecepturePoCasu` | `BOOL` | `[PARAMETRI] Obdelujem recepture po FIRMAH in DATUMU ` (privzeto: `false`) | **NIVO4**, **Recepture** | `DataReceptVr.pas` (6), `DialogReceptGl.pas` (6), `DialogReceptVr.pas` (6), `DataRecepture.pas` (6), `FormReceptureNovo.pas` (4), `MainSifranti.pas` (3), *+5 enot* |  |
| `Nivo1234ReadOnly` | `BOOL` | `[PARAMETRI] Nivo1234ReadOnly` (privzeto: `false`) | **NIVO4**, **Recepture** | `DataNivo2.pas` (1), `DataNivo3.pas` (1), `DataNivo4.pas` (1), `DataReceptGl.pas` (1), `DataReceptVr.pas` (1), `DataNivo5.pas` (1), *+1 enot* |  |
| `pogojStrm` | `STRING` | `[PARAMETRI] pogojStrm` (privzeto: `''`) | **NIVO4**, **Recepture** | `DataNivo4Cene.pas` (3), `DataNivo4.pas` (2), `DataNivo4LookUp.pas` (2), `MainSifranti.pas` (1), `DataReceptGl.pas` (1) |  |
| `Nivo4Strm` | `INT` | `[PARAMETRI] Nivo4Strm` (privzeto: `0`) | **NIVO4**, **Recepture** | `MainSifranti.pas` (8), `DataNivo4.pas` (2), `DialogNivo4.pas` (1), `DataReceptGl.pas` (1), `DialogReceptGl.pas` (1) |  |
| `servis` | `BOOL` | `[PARAMETRI] servis` (privzeto: `false`) | **NIVO4**, **Recepture** | `DialogNivo4.pas` (3), `DialogReceptGl.pas` (2), `FormKlavzule.pas` (2), `MainSifranti.pas` (1), `DialogReceptVr.pas` (1), `FormStrmAll.pas` (1), *+1 enot* |  |
| `ModelKrka` | `BOOL` | `[PARAMETRI] MODELKRKA` (privzeto: `0`) | **NIVO4**, **Recepture** | `DataNivo4.pas` (13), `DialogNivo4.pas` (6), `FormReceptGl.pas` (3), `FormNivo4Novo.pas` (3), `FormNivo4.pas` (2), `FormJedilniGl.pas` (2), *+3 enot* |  |
| `Nivo4Receptura` | `BOOL` | `[PARAMETRI] Nivo4Receptura` (privzeto: `1`) | **NIVO4**, **Recepture** | `DialogNivo4.pas` (9), `FormNivo4Novo.pas` (9), `DataNivo4.pas` (4), `DialogReceptVr.pas` (1) |  |
| `Nivo1jedila` | `INT` | `[PARAMETRI] NIVO1JEDILA` (privzeto: `2`) | **NIVO4**, **Recepture** | `FormNivo4.pas` (2), `FormReceptGl.pas` (2), `DataNivo4.pas` (1) |  |
| `TekociObrat` | `INT` | `[PARAMETRI] TEKOCIOBRAT` (privzeto: `1`) | **NIVO4**, **Recepture** | `DialogCenikGl.pas` (9), `FormStrmAll.pas` (8), `FormSetupStrm.pas` (8), `DataNivo4.pas` (7), `DataPartnerji.pas` (7), `FormNarocila.pas` (7), *+29 enot* |  |

### 1.3 Artikli / NIVO4 / NIVO5 (42)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `NarocilaStoritveNivo4_id` | `INT` | `[PARAMETRI] NarocilaStoritveNivo4_id` (privzeto: `0`) | — | `DialogNarocilaVr.pas` (2) |  |
| `BazenDefaultNivo4Id` | `INT` | `[PARAMETRI] BazenDefaultNivo4Id` (privzeto: `0`) | — | `FormBazenKarte.pas` (2) |  |
| `Nivo4RecepturaNull` | `BOOL` | `[PARAMETRI] Nivo4RecepturaNull` (privzeto: `false`) | **NIVO4** | `DialogNivo4.pas` (2), `DataNivo4.pas` (1), `FormNivo4Novo.pas` (1) |  |
| `AliJeReceptura` | `BOOL` | `[PARAMETRI] AliJeReceptura` (privzeto: `false`) | **NIVO4** | `DialogNivo4.pas` (15), `DataNivo4.pas` (14), `FormNivo4Novo.pas` (7) |  |
| `Nivo4KontoId_polniiz_Nivo2KontoIdP` | `BOOL` | `[PARAMETRI] Nivo4KontoId_polniiz_Nivo2KontoIdP` (privzeto: `False`) | **NIVO4** | `DataNivo4.pas` (1) |  |
| `KonsignacijaNivo1` | `INT` | `[PARAMETRI] KonsignacijaNivo1` (privzeto: `98`) | — | `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `DataNivo4LookUp.pas` (1), `DialogCenikGl.pas` (1) |  |
| `KonsignacijaCenikKontrola` | `BOOL` | `[PARAMETRI] KonsignacijaCenikKontrola` (privzeto: `true`) | — | `DialogCenikVr.pas` (1), `DialogCenikGl.pas` (1) |  |
| `Nivo2Konsignacija` | `STRING` | `[PARAMETRI] Nivo2Konsignacija` (privzeto: `''`) | **NIVO4** | `DialogNivo4.pas` (5), `FormNivo4Novo.pas` (2) |  |
| `MetodaNIVO4STRMCENE` | `BOOL` | `[PARAMETRI] MetodaNIVO4STRMCENE` (privzeto: `False`) | — | `FormNivo4Cene.pas` (4), `DataNivo4Cene.pas` (3), `DataJedilniVr.pas` (1) |  |
| `AiNivo4Central` | `BOOL` | `[PARAMETRI] AiNivo4Central` (privzeto: `false`) | **NIVO4** | `DataNivo4.pas` (4), `FormNivo4.pas` (1), `MainSifranti.pas` (1), `DialogNivo4.pas` (1) |  |
| `AiNivo4CentralSql` | `STRING` | `[PARAMETRI] AiNivo4CentralSql` (privzeto: `'AND STR_MESTO_ID=:Strm'`) | **NIVO4** | `DataNivo4.pas` (1) | default je ' and str_mesto_id=:strm' .. lahko damo 'and str_mesto_id<=2' ali pa '' in dobimo samo po nivo4 |
| `pogojN1` | `STRING` | `[PARAMETRI] pogojN1` (privzeto: `''`) | **NIVO4** | `Sifranti.dpr` (3), `MainSifranti.pas` (2), `DataNivo4.pas` (1) |  |
| `pogojN2` | `STRING` | `[PARAMETRI] pogojN2` (privzeto: `''`) | **NIVO4** | `Sifranti.dpr` (3), `DataNivo4.pas` (2), `MainSifranti.pas` (1) |  |
| `TrgovskoEXT` | `BOOL` | `[PARAMETRI] TrgovskoEXT` (privzeto: `false`) | — | `DialogCenikGl.pas` (1) | marche |
| `Nivo4aAktiven` | `BOOL` | `[PARAMETRI] Nivo4aAktiven` (privzeto: `false`) | — | `DialogNivo5.pas` (5), `Sifranti.dpr` (1), `MainSifranti.pas` (1) |  |
| `AiNivo4Single` | `BOOL` | `[PARAMETRI] AiNivo4Single` (privzeto: `false`) | **NIVO4** | `DialogNivo4.pas` (6), `DataNivo4.pas` (5), `FormNivo4Novo.pas` (4), `FormNivo4.pas` (2) |  |
| `BarKodaZniclami` | `BOOL` | `[PARAMETRI] BarKodaZniclami` (privzeto: `false`) | — | `DataNivo5.pas` (2), `FormNivo5.pas` (1), `DialogNivo5.pas` (1) |  |
| `Nivo5samostojno` | `BOOL` | `[PARAMETRI] Nivo5samostojno` (privzeto: `false`) | **NIVO4** | `DialogNivo4.pas` (1) |  |
| `DeafultTezaKarte` | `INT` | `[PARAMETRI] DeafultTezaKarte` (privzeto: `1`) | **NIVO4** | `FormNivo4.pas` (1) |  |
| `ini_kriterij` | `INT` | `[PARAMETRI] ini_kriterij` (privzeto: `0`) | **NIVO4** | `DataNivo4.pas` (2), `DataStoritve.pas` (2) |  |
| `FilterCenik` | `STRING` | `[PARAMETRI] FilterCenik` (privzeto: `'(NIVO1_ID<>1 AND NIVO1_ID<>7 AND NIVO1_ID <> 6 AND NIVO1_ID <> 9 AND NIVO1_ID <> 20)'`) | **NIVO4** | `FormPrenosNivo4.pas` (2), `DataNivo4.pas` (1), `DataNivo4LookUp.pas` (1), `DialogCenikVr.pas` (1) |  |
| `FilterNivo4zaNivo5` | `STRING` | `[PARAMETRI] FilterNivo4zaNivo5` (privzeto: `'(NIVO1_ID<>2)'`) | — | `DataNivo4LookUp.pas` (1) |  |
| `FilterNivo4zaNarocila` | `STRING` | `[PARAMETRI] FilterNivo4zaNarocila` (privzeto: `'(NIVO1_ID<>2)'`) | — | `DataNivo4LookUp.pas` (1) |  |
| `FilterNivo4zaNormative` | `STRING` | `[PARAMETRI] FilterNivo4zaNormative` (privzeto: `'(NIVO1_ID<5)'`) | — | `DataNivo4LookUp.pas` (1) |  |
| `brisanjenivo4` | `BOOL` | `[PARAMETRI] brisanjenivo4` (privzeto: `false`) | **NIVO4** | `FormNivo4.pas` (3) |  |
| `editakciza` | `BOOL` | `[PARAMETRI] editakciza` (privzeto: `false`) | **NIVO4** | `DialogNivo4.pas` (3) |  |
| `ModelTabKrka` | `BOOL` | `[PARAMETRI] ModelTabKrka` (privzeto: `False`) | **NIVO4** | `DialogNivo4.pas` (1) | forma krka za drugacne števce |
| `Nivo4jeNivo3` | `BOOL` | `[PARAMETRI] Nivo4jeNivo3` (privzeto: `0`) | **NIVO4** | `DataNivo4.pas` (2), `FormNivo4Novo.pas` (2) |  |
| `Nivo4izNivo3` | `BOOL` | `[PARAMETRI] Nivo4izNivo3` (privzeto: `0`) | **NIVO4** | `DataNivo4.pas` (4), `DialogNivo4.pas` (1) |  |
| `Nivo4izNivo2` | `BOOL` | `[PARAMETRI] Nivo4izNivo2` (privzeto: `0`) | **NIVO4** | `DataNivo4.pas` (5), `DialogNivo4.pas` (1) |  |
| `Nivo4izNivo1` | `BOOL` | `[PARAMETRI] Nivo4izNivo1` (privzeto: `0`) | **NIVO4** | `DataNivo4.pas` (6), `DialogNivo4.pas` (1) |  |
| `autonivo5` | `BOOL` | `[PARAMETRI] autonivo5` (privzeto: `'NE'`) | **NIVO4** | `DataNivo4.pas` (1), `DialogNivo4.pas` (1) |  |
| `Nivo5vsi` | `BOOL` | `[PARAMETRI] Nivo5vsi` (privzeto: `false`) | — | `FormNivo5.pas` (1) |  |
| `modelSendvic` | `BOOL` | `[PARAMETRI] MODELSENDVIC` (privzeto: `'NE'`) | **NIVO4** | `DataNivo4.pas` (2), `FormNivo4.pas` (1), `DialogNivo4.pas` (1) |  |
| `PrenosVStoritve` | `BOOL` | `[PARAMETRI] PrenosVStoritve` (privzeto: `false`) | **NIVO4** | `DataNivo4.pas` (1) |  |
| `ObratAInivo4` | `INT` | `[PARAMETRI] OBRATAINIVO4` (privzeto: `0`) | **NIVO4** | `DataNivo4.pas` (6) |  |
| `PopraviAI` | `BOOL` | `[PARAMETRI] PopraviAI` (privzeto: `1`) | **NIVO4** | `DataNivo4.pas` (5) |  |
| `OmejenCenikNivo4` | `BOOL` | `[PARAMETRI] OmejenCenikNivo4` (privzeto: `false`) | — | `MainSifranti.pas` (1), `DialogCenikVr.pas` (1) |  |
| `AUTOPLU` | `BOOL` | `[PARAMETRI] AUTOPLU` (privzeto: `'NE'`) | **NIVO4** | `DialogNivo4.pas` (3), `MainSifranti.pas` (1) |  |
| `Trgovina` | `BOOL` | `[PARAMETRI] TRGOVINA` (privzeto: `'NE'`) | **NIVO4** | `MainSifranti.pas` (3), `DataNivo4LookUp.pas` (2), `DataNivo4.pas` (1) |  |
| `Nivo1Trgovina` | `INT` | `[PARAMETRI] NIVO1TRGOVINA` (privzeto: `5`) | **NIVO4** | `DataNivo4LookUp.pas` (3), `FormKalkulacije.pas` (2), `DataNivo4.pas` (1), `MainSifranti.pas` (1) |  |
| `GastroDaNe` | `BOOL` | `[PARAMETRI] GASTRODANE` (privzeto: `'DA'`) | **NIVO4** | `ReportNormativSeznam.pas` (2), `FormCenikPoNivo4.pas` (2), `DataNivo4LookUp.pas` (2), `FormCenikGl.pas` (2), `DialogCenikGl.pas` (2), `DataNivo4.pas` (1) |  |

### 1.4 Recepture / Normativi / Kalkulacije / Jedilni (19)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `IskanjeSteviloZnakov` | `INT` | `[PARAMETRI] IskanjeSteviloZnakov` (privzeto: `0`) | **Recepture** | `FormNivo4Novo.pas` (1), `FormReceptureNovo.pas` (1), `FormNarocila.pas` (1) |  |
| `ProjektIdMaterialno` | `INT` | `[PARAMETRI] ProjektIdMaterialno` (privzeto: `11`) | **Recepture** | `DataReceptVr.pas` (1) |  |
| `JedilniObrokiNicJeEna` | `BOOL` | `[PARAMETRI] JedilniObrokiNicJeEna` (privzeto: `False`) | — | `DataJedilniVr.pas` (1) |  |
| `Firma` | `STRING` | `[PARAMETRI] firma` (privzeto: `''`) | **Recepture** | `MainSifranti.pas` (25), `FormReceptureNovo.pas` (12), `DialogReceptGl.pas` (8), `FormSetupStrm.pas` (6), `DataReceptVr.pas` (3), `DataCenikAktivni.pas` (3), *+13 enot* |  |
| `JedilniSTOdefault` | `INT` | `[PARAMETRI] JedilniSTOdefault` (privzeto: `0`) | — | `DataJedilniVr.pas` (1) |  |
| `editreceptura` | `BOOL` | `[PARAMETRI] editreceptura` (privzeto: `false`) | **Recepture** | `MainSifranti.pas` (1), `DialogReceptGl.pas` (1) |  |
| `jedilnipalace` | `BOOL` | `[PARAMETRI] jedilnipalace` (privzeto: `false`) | — | `DialogJedilniGl.pas` (2), `FormJedilniGl.pas` (1), `ReportJedilni.pas` (1) |  |
| `vpzacene` | `STRING` | `[PARAMETRI] vpzacene` (privzeto: `'(1)'`) | **Recepture** | `DataReceptVr.pas` (4) |  |
| `VrstaCene` | `STRING` | `[PARAMETRI] VRSTACENE` (privzeto: `'N'`) | **Recepture** | `DataReceptVr.pas` (28), `FormKalkulacije.pas` (13), `FormSetupStrm.pas` (12), `FormReceptGl.pas` (10), `DialogReceptGl.pas` (8), `MainSifranti.pas` (5), *+6 enot* | Z - TZALOGE, P-PREVZEMI, I-INVENTURA, C-CENIKI , N - iz nivo4 |
| `SkladStrm` | `INT` | `[PARAMETRI] SKLADSTRM` (privzeto: `TekociObrat`) | **Recepture** | `DataReceptVr.pas` (15), `FormKalkulacije.pas` (15), `FormPogojiJedilni.pas` (10), `FormJedilniGl.pas` (8), `FormReceptGl.pas` (5), `FormKZ.pas` (5), *+12 enot* |  |
| `Dietetika` | `BOOL` | `[PARAMETRI] Dietetika` (privzeto: `'NE'`) | **Recepture** | `DialogReceptGl.pas` (5), `DialogJedilniGl.pas` (3), `MainSifranti.pas` (2), `DataReceptVr.pas` (1), `DataJedilniVr.pas` (1) |  |
| `DelovniNalogi` | `BOOL` | `[PARAMETRI] Delovninalogi` (privzeto: `'NE'`) | — | `MainSifranti.pas` (2) |  |
| `GlobalCeneBrezStrm` | `BOOL` | `[PARAMETRI] CeneBrezStrm` (privzeto: `'DA'`) | **Recepture** | `DataReceptVr.pas` (1) |  |
| `KalkManipulacija` | `BOOL` | `[PARAMETRI] KalkulacijaStrmizCenika` (privzeto: `0`) | **Recepture** | `DialogReceptGl.pas` (1), `DialogJedilniGl.pas` (1), `FormKalkulacije.pas` (1) |  |
| `CenaNicJeVeljavna` | `BOOL` | `[PARAMETRI] CenaNicJeVeljavna` (privzeto: `1`) | **Recepture** | `DataReceptVr.pas` (1) |  |
| `KalkulacijaStrmizCenika` | `BOOL` | `[PARAMETRI] KalkulacijaStrmizCenika` (privzeto: `1`) | — | `FormKalkulacije.pas` (1) |  |
| `KalkulacijaCene` | `BOOL` | `[PARAMETRI] KALKULACIJACENE` (privzeto: `'DA'`) | **Recepture** | `DialogReceptGl.pas` (22), `FormJedilniGl.pas` (12), `DialogJedilniGl.pas` (9), `FormReceptGl.pas` (3), `DialogJedilniVr.pas` (3), `FormVrstacene.pas` (3), *+4 enot* |  |
| `GostCenikStrm` | `INT` | `[PARAMETRI] Številka tocilnega mesta` (privzeto: `0`) | **Recepture** | `FormKalkulacije.pas` (23), `formCenikiEuroWizzard.pas` (6), `DataCenikGl.pas` (6), `MainSifranti.pas` (5), `FormCenikReceptura.pas` (5), `DialogReceptGl.pas` (4), *+10 enot* |  |
| `GostCenik` | `INT` | `[PARAMETRI] Številka cenika` (privzeto: `0`) | **Recepture** | `FormCenikReceptura.pas` (9), `formCenikiEuroWizzard.pas` (4), `DialogReceptGl.pas` (3), `FormSetupStrm.pas` (3), `FormKalkNabProdCena.pas` (3), `DialogCenikGl.pas` (3), *+5 enot* |  |

### 1.5 Ceniki / Prodaja (8)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `UpostevajFilterCenik` | `BOOL` | `[PARAMETRI] UpostevajFilterCenik` (privzeto: `true`) | — | `DialogCenikVr.pas` (1) |  |
| `ModelCenikIzvornoStrm` | `INT` | `[PARAMETRI] ModelCenikIzvornoStrm` (privzeto: `0`) | — | `DialogCenikVr.pas` (8), `DialogCenikVrVr.pas` (6) |  |
| `FilterStrmZaCenike` | `STRING` | `[PARAMETRI] FilterStrmZaCenike` (privzeto: `'STR_MESTO_ID > 100000'`) | — | `FormStrmAll.pas` (3), `FormCenikAktivni.pas` (2), `FormStrmIsci.pas` (2) | dodamo v INI kot pogoj npr. str_mesto_id in (111,222,333) |
| `DelezNabCene` | `BOOL` | `[PARAMETRI] DelezNabCene` (privzeto: `false`) | — | `DataCenikVr.pas` (2) |  |
| `Terme3000pribitek` | `BOOL` | `[PARAMETRI] Terme3000pribitek` (privzeto: `false`) | — | `DialogCenikGl.pas` (1) |  |
| `KopiGisCenikStrm` | `INT` | `[PARAMETRI] KopiGisCenikStrm` (privzeto: `0`) | — | `FormCenikGisHis.pas` (3) |  |
| `KopiGisCenikID` | `INT` | `[PARAMETRI] KopiGisCenikID` (privzeto: `0`) | — | `FormCenikGisHis.pas` (2) |  |
| `KopiHisCenikStrm` | `INT` | `[PARAMETRI] KopiHisCenikStrm` (privzeto: `0`) | — | `FormCenikGisHis.pas` (2) |  |

### 1.6 Splošni šifranti / Partnerji / STRM / Boni (14)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `SlipAcqSubString` | `STRING` | `[PARAMETRI] SlipAcqSubString` (privzeto: `'0100999100200'`) | — | `FormSlipEma.pas` (3) |  |
| `PlaciloIdKK` | `INT` | `[PARAMETRI] PlaciloIdKK` (privzeto: `6`) | — | `FormSlipEma.pas` (11) | 5 - postojna ... 6 Sava |
| `FirmaIzOsebja` | `BOOL` | `[PARAMETRI] FirmaIzOsebja` (privzeto: `false`) | — | `MainSifranti.pas` (1) |  |
| `IzvorPrihodekStrmid` | `BOOL` | `[PARAMETRI] IzvorPrihodekStrmid` (privzeto: `false`) | — | `DialogCenikVr.pas` (1), `DialogCenikVrVr.pas` (1), `DialogCenikGl.pas` (1) |  |
| `DNGL` | `BOOL` | `[PARAMETRI] DNGL` (privzeto: `false`) | — | `DialogDnGl.pas` (1) | prikazujemo samo glavo DN nor,. za Postojno |
| `StrmIzvorStrm` | `BOOL` | `[PARAMETRI] StrmIzvorStrm` (privzeto: `false`) | — | `DialogCenikVr.pas` (8), `DialogCenikGl.pas` (6), `DialogCenikVrVr.pas` (5), `DialogSTRM.pas` (2), `DataCenikVr.pas` (1), `DataCenikVrVr.pas` (1) |  |
| `BazenDefaultPlaciloIdLetna` | `INT` | `[PARAMETRI] BazenDefaultPlaciloIdLetna` (privzeto: `0`) | — | `FormBazenKarte.pas` (3) |  |
| `BazenDefaultPlaciloIdZaposleni` | `INT` | `[PARAMETRI] BazenDefaultPlaciloIdZaposleni` (privzeto: `0`) | — | `FormBazenKarte.pas` (1) |  |
| `gdprpartner` | `BOOL` | `[PARAMETRI] gdprpartner` (privzeto: `true`) | — | `DataPartnerji.pas` (1), `DialogPartnerji.pas` (1) |  |
| `Lojalnost` | `BOOL` | `[PARAMETRI] Lojalnost` (privzeto: `false`) | — | `MainSifranti.pas` (5), `Sifranti.dpr` (1) |  |
| `ZacetnoStrmINI` | `INT` | `[PARAMETRI] ZacetnoStrmINI` (privzeto: `0`) | — | `MainSifranti.pas` (1) |  |
| `ModelIzvorStrm` | `INT` | `[PARAMETRI] ModelIzvorStrm` (privzeto: `1`) | — | `DataCenikVr.pas` (2) | 1 - null, 2 - null+izjeme, 3 - vsi imajo strm |
| `StringPartnerNiVuporabi` | `STRING` | `[PARAMETRI] StringPartnerNiVuporabi` (privzeto: `'**'`) | — | `DialogPartnerji.pas` (3), `DataPartnerji.pas` (1) |  |
| `SkupinaPrometa` | `INT` | `[PARAMETRI] SkupinaPrometa` (privzeto: `10`) | — | `DataVrstePrometa.pas` (2), `MainSifranti.pas` (2), `DialogVzorci.pas` (1) |  |

### 1.7 Naročila / E-pošta / Integracije / Mobile (10)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `NarocilaStoritve` | `BOOL` | `[PARAMETRI] NarocilaStoritve` (privzeto: `False`) | — | `MainSifranti.pas` (1) |  |
| `NarocilaPodpisnik_id` | `INT` | `[PARAMETRI] NarocilaPodpisnik_id` (privzeto: `0`) | — | `DialogNarocilaGl.pas` (2) |  |
| `ReplyToEmail` | `STRING` | `[PARAMETRI] ReplyToEmail` (privzeto: `''`) | — | `FormNarocila.pas` (3) |  |
| `ccEmail` | `STRING` | `[PARAMETRI] ccEmail` (privzeto: `''`) | — | `FormNarocila.pas` (3) |  |
| `MailPredmet` | `STRING` | `[PARAMETRI] MailPredmet` (privzeto: `'Naročilo'`) | — | `FormNarocila.pas` (1) |  |
| `HTSlike` | `BOOL` | `[PARAMETRI] HTSlike` (privzeto: `false`) | — | `DialogHitreTipke.pas` (1) |  |
| `MobileHT` | `INT` | `[PARAMETRI] MobileHT` (privzeto: `36`) | — | `FormMobileHT.pas` (2) |  |
| `MicrosImport` | `BOOL` | `[PARAMETRI] MicrosImport` (privzeto: `False`) | — | `MainSifranti.pas` (1) |  |
| `Mobile` | `BOOL` | `[PARAMETRI] Mobile` (privzeto: `True`) | — | `Sifranti.dpr` (1) |  |
| `defurl` | `STRING` | `[PARAMETRI] DefUrl` (privzeto: `'https://web.ros.si/ora/r16s/ros/service1.asmx'`) | — | `FormMobileWebPrinter.pas` (2), `service1.pas` (1) |  |

### 1.8 Ostalo (14)

| VAR (`Globals.pas`) | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah `Sifranti.dpr` | Opomba |
|---|---|---|---|---|---|
| `FilterOsebeFunkcije` | `STRING` | `[PARAMETRI] FilterOsebeFunkcije` (privzeto: `''`) | — | `FormOsebje.pas` (3) |  |
| `globalizvor` | `STRING` | `[PARAMETRI] globalizvor` (privzeto: `'SIFRANTI'`) | — | `DataGdpr.pas` (8), `FormOsebje.pas` (3), `FormPartnerji.pas` (3) |  |
| `DefaultVeljavnostGesla` | `INT` | `[PARAMETRI] DefaultVeljavnostGesla` (privzeto: `42`) | — | `dataOsebje.pas` (4), `FormSpremeniGeslo.pas` (2), `FormCitanjeOsebe.pas` (2), `FormOsebje.pas` (1) |  |
| `DefaultVeljavnostPIN` | `INT` | `[PARAMETRI] DefaultVeljavnostPIN` (privzeto: `60`) | — | `dataOsebje.pas` (1) |  |
| `VrstaStevilcenjaDN` | `INT` | `[PARAMETRI] VrstaStevilcenjaDN` (privzeto: `1`) | — | `DialogJedilniGl.pas` (1), `DialogJedilniVr.pas` (1), `DataDNGL.pas` (1) |  |
| `DatumVeljavnostiBonov` | `INT` | `[PARAMETRI] DatumVeljavnostiBonov` (privzeto: `365`) | — | `DataBoni.pas` (1) |  |
| `ZakleniJedilneListe` | `BOOL` | `[PARAMETRI] ZakleniJedilneListe` (privzeto: `false`) | — | `FormJedilniGl.pas` (1) |  |
| `ModelSAP` | `BOOL` | `[PARAMETRI] ModelSAP` (privzeto: `false`) | — | `ReportPartnerji.pas` (4), `DialogPartnerji.pas` (2), `FormPartnerji.pas` (1) |  |
| `em_kg` | `INT` | `[PARAMETRI] em_kg` (privzeto: `3`) | — | `ReportDietSestava.pas` (2), `DataKalorijeZivilo.pas` (1) |  |
| `em_liter` | `INT` | `[PARAMETRI] em_kg` (privzeto: `2`) | — | `DataKalorijeZivilo.pas` (1), `ReportDietSestava.pas` (1) |  |
| `em_kos` | `INT` | `[PARAMETRI] em_kg` (privzeto: `1`) | — | `DataKalorijeZivilo.pas` (1), `ReportDietSestava.pas` (1) |  |
| `em_gram` | `INT` | `[PARAMETRI] em_kg` (privzeto: `7`) | — | `DataKalorijeZivilo.pas` (1), `ReportDietSestava.pas` (1) |  |
| `stdni` | `INT` | `[PARAMETRI] Stdnijedilni` (privzeto: `1`) | — | `FormJedilniGl.pas` (8) |  |
| `stdninazaj` | `INT` | `[PARAMETRI] stdninazaj` (privzeto: `7`) | — | `FormJedilniGl.pas` (1) |  |

## 2. INI spremenljivke uporabljene v `Sifranti.dpr`, ki so VCL / Desktop / Legacy (31)

Te spremenljivke se v Delphi aplikaciji sicer berejo iz INI in uporabljajo, vendar so vezane na VCL namizni vmesnik, barve gridov ali zgodovinski prehod SIT→EUR (v `SIFRANTIINI` jih dodamo le po potrebi):

| VAR (`Globals.pas`) | Tip | INI sekcija & ključ (privzeto) | NIVO4 / Recepture | Uporabljeno v enotah |
|---|---|---|---|---|
| `DefaultSeparator` | `INT` | `[PARAMETRI] DefaultSeparator` (privzeto: `2`) | — | `FormUvoz4pot.pas` (1) |
| `DefaultNaslovVrstica` | `BOOL` | `[PARAMETRI] DefaultNaslovVrstica` (privzeto: `True`) | — | `FormUvoz4pot.pas` (1) |
| `ImportPath` | `STRING` | `[PARAMETRI] ImportPath` (privzeto: `''`) | — | `FormUvoz4pot.pas` (2) |
| `MainFormPanel` | `BOOL` | `[PARAMETRI] MainFormPanel` (privzeto: `true`) | — | `MainSifranti.pas` (1) |
| `DefaultTheme` | `STRING` | `[PARAMETRI] DefaultTheme` (privzeto: `'Windows'`) | — | `Sifranti.dpr` (1) |
| `MainFormVisina` | `INT` | `[PARAMETRI] MainFormVisina` (privzeto: `980`) | — | `MainSifranti.pas` (1) |
| `SqlMonitor` | `INT` | `[PARAMETRI] SqlMonitor` (privzeto: `0`) | — | `BazeROS.pas` (2) |
| `BarvaRdeca` | `INT` | `[PARAMETRI] BarvaRdeca` (privzeto: `1591271`) | — | `FormOsebje.pas` (1), `FormJedilniGl.pas` (1), `FormKalkulacije.pas` (1), `FormCenikEdit.pas` (1), `FormPartnerji.pas` (1) |
| `GastroIcon` | `STRING` | `[PARAMETRI] GastroIcon` (privzeto: `''`) | — | `about.pas` (2) |
| `ThinSifranti` | `BOOL` | `[PARAMETRI] ThinSifranti` (privzeto: `false`) | — | `Sifranti.dpr` (1) |
| `Prevod_id` | `INT` | `[PARAMETRI] prevod_id` (privzeto: `90`) | — | `Sifranti.dpr` (2) |
| `CenikUtilEdit` | `BOOL` | `[PARAMETRI] CenikUtilEdit` (privzeto: `false`) | — | `FormCenikEdit.pas` (1) |
| `CenikUtilEditSIT` | `BOOL` | `[PARAMETRI] CenikUtilEditSIT` (privzeto: `false`) | — | `FormCenikEdit.pas` (1) |
| `CenikUtilEditEURO` | `BOOL` | `[PARAMETRI] CenikUtilEditEURO` (privzeto: `false`) | — | `FormCenikEdit.pas` (1) |
| `CenikUtilCalcEURO` | `BOOL` | `[PARAMETRI] CenikUtilCalcEURO` (privzeto: `false`) | — | `FormCenikEdit.pas` (1), `DialogCenikGl.pas` (1) |
| `CenikUtilZaokrozi` | `BOOL` | `[PARAMETRI] CenikUtilZaokrozi` (privzeto: `false`) | — | `FormCenikEdit.pas` (1) |
| `EuroAktiven` | `BOOL` | `[PARAMETRI] EuroAktiven` (privzeto: `false`) | — | `FormJedilniGl.pas` (1), `DataCenikVr.pas` (1), `FormCenikGl.pas` (1) |
| `EuroDatum` | `DATE` | `[PARAMETRI] EuroDatum` (privzeto: `'01.01.2007'`) | — | `formCenikiEuroWizzard.pas` (6), `ReportCenikPoNivo4.pas` (3), `ReportCenik.pas` (2), `FormJedilniGl.pas` (1), `FormCenikGl.pas` (1) |
| `KraticaValute` | `STRING` | `[PARAMETRI] Kratica valute` (privzeto: `'EUR'`) | — | `FormJedilniGl.pas` (2), `FormCenikGl.pas` (1) |
| `UporabimCPT` | `BOOL` | `[PARAMETRI] UporabimCPT` (privzeto: `true`) | — | `DialogCenikGl.pas` (6), `ReportCenikPoNivo4.pas` (4), `ReportCenik.pas` (3) |
| `CPT_string` | `STRING` | `[PARAMETRI] CPT_string` (privzeto: `'Vse cene so preracunane po centralnem paritetnem tecaju '`) | — | `ReportCenikPoNivo4.pas` (1), `ReportCenik.pas` (1) |
| `CPT_string2` | `STRING` | `[PARAMETRI] CPT_string2` (privzeto: `'Vse cene so preracunane po centralnem paritetnem tecaju '`) | — | `ReportCenikPoNivo4.pas` (1), `ReportCenik.pas` (1) |
| `colorn1234` | `BOOL` | `[PARAMETRI] BARVANJENIVO1234` (privzeto: `'DA'`) | NIVO4 | `FormColorNivo1234.pas` (6), `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `FormNivo4.pas` (1), `DataNivo4LookUp.pas` (1), *+1 enot* |
| `colorn1` | `INT` | `[PARAMETRI] BARVANIVO1` (privzeto: `$0000DDDD`) | NIVO4 | `FormColorNivo1234.pas` (4), `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `FormNivo4.pas` (1), `DataNivo4LookUp.pas` (1) |
| `colorn2` | `INT` | `[PARAMETRI] BARVANIVO2` (privzeto: `$0085F388`) | NIVO4 | `FormColorNivo1234.pas` (4), `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `FormNivo4.pas` (1), `DataNivo4LookUp.pas` (1) |
| `colorn3` | `INT` | `[PARAMETRI] BARVANIVO3` (privzeto: `$00FF9428`) | NIVO4 | `FormColorNivo1234.pas` (4), `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `FormNivo4.pas` (1), `DataNivo4LookUp.pas` (1) |
| `colorn4` | `INT` | `[PARAMETRI] BARVANIVO4` (privzeto: `$006A6AFF`) | NIVO4 | `FormColorNivo1234.pas` (4), `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `FormNivo4.pas` (1), `DataNivo4LookUp.pas` (1) |
| `colorn5` | `INT` | `[PARAMETRI] BARVANIVO5` (privzeto: `$003CC0C4`) | NIVO4 | `FormColorNivo1234.pas` (4), `FormNivo1.pas` (1), `FormNivo2.pas` (1), `FormNivo3.pas` (1), `FormNivo4.pas` (1), `DataNivo4LookUp.pas` (1) |
| `NiSlovenija` | `BOOL` | `[PARAMETRI] NiSlovenija` (privzeto: `false`) | NIVO4, Recepture | `MainSifranti.pas` (8), `Sifranti.dpr` (4), `FormTecajnica.pas` (4), `FormPogojiOdSifre.pas` (4), `DialogPartnerji.pas` (4), `FormNivo4.pas` (3), *+27 enot* |
| `NOVAVERZIJA` | `BOOL` | `[PARAMETRI] NOVAVERZIJA` (privzeto: `'NE'`) | NIVO4, Recepture | `DataVrstePrometa.pas` (1), `DataNivo2.pas` (1), `DataNivo3.pas` (1), `DataEM.pas` (1), `DataNivo4.pas` (1), `DataTarife.pas` (1), *+41 enot* |
| `ObracunskaValuta` | `INT` | `[PARAMETRI] ObracunskaValuta` (privzeto: `978`) | — | `DataStoritve.pas` (2), `FormCenikGl.pas` (1) |

## 3. Privilegijske spremenljivke — NE gredo v `SIFRANTIINI` (8)

Napolnijo se v `MainSifranti.pas` prek `UNITPRIVILEGIJI.privilegiji.dovoljeno(...)`:

| VAR | Privilegij ključ | NIVO4 / Recepture | Uporabljeno v enotah | Opomba |
|---|---|---|---|---|
| `CenikHappyHour` | `CenikHappyHour` | — | `MainSifranti.pas` (1), `DialogCenikGl.pas` (1) |  |
| `FilterStrmZaCenikeZaOsebo` | `FilterStrmZaCenikeZaOsebo` | — | `MainSifranti.pas` (1), `FormStrmAll.pas` (1), `FormCenikAktivni.pas` (1), `FormStrmIsci.pas` (1) | dodamo v privilegije |
| `OmejenePovezave` | `OmejenePovezave` | NIVO4 | `DialogCenikVr.pas` (3), `FormQuery.pas` (2), `DialogCenikGl.pas` (2), `FormNivo4.pas` (1), `MainSifranti.pas` (1), `DialogJedilniGl.pas` (1), *+2 enot* | stari XXL |
| `AdminSifrantov` | `AdminSifrantov` | NIVO4, Recepture | `MainSifranti.pas` (5), `DialogNivo4.pas` (4), `FormOsebje.pas` (3), `DialogReceptGl.pas` (3), `DataNivo4.pas` (2), `DialogOsebje.pas` (1), *+9 enot* | stari XXL |
| `CenikOmejen` | `CenikOmejen` | NIVO4 | `MainSifranti.pas` (3), `DialogCenikGl.pas` (3), `FormKalkulacije.pas` (2), `FormNivo4.pas` (1), `DialogCenikVr.pas` (1), `FormCenikGl.pas` (1) | onemogoca nekatere operacije v cenikih in tudi pri klicanju recepture je samo "vpogled" |
| `BazeKodiranjegesla` | `BazeKodiranjegesla` | — | `FormOsebje.pas` (1), `MainSifranti.pas` (1) | onemogoca nekatere operacije v cenikih in tudi pri klicanju recepture je samo "vpogled" |
| `ZaVecFirm` | `Za_Vec_Firm` | NIVO4, Recepture | `DialogReceptGl.pas` (2), `MainSifranti.pas` (1), `DialogNivo4.pas` (1), `DialogReceptVr.pas` (1), `FormStrmAll.pas` (1) | v dialogreceptgl in dlgnivo4 omogoca odprtje polja str_mesto_id (dbStrm) |
| `servisgesla` | `servisgesla` | — | `FormOsebje.pas` (4), `MainSifranti.pas` (3) |  |

## 4. Runtime / sejne / DB-setup spremenljivke — NE gredo v `SIFRANTIINI` (42)

| VAR | Tip | NIVO4 / Recepture | Uporabljeno v enotah | Opomba |
|---|---|---|---|---|
| `global_upime` | `string` | — | `FormCitanjeOsebeAD.pas` (1), `FormCitanjeOsebe.pas` (1) |  |
| `global_upgeslo` | `string` | — | `FormCitanjeOsebe.pas` (3), `FormSpremeniGeslo.pas` (2), `FormCitanjeOsebeAD.pas` (1) |  |
| `global_token` | `string` | — | `uServiceProvider.pas` (1) |  |
| `FirmaNaziv` | `string` | — | `MainSifranti.pas` (1), `FormNarocila.pas` (1) |  |
| `TipPartnerReprezentanca` | `Integer` | — | `DataSplosniSifranti.pas` (1) |  |
| `ShowDursPartner` | `Boolean` | — | `DataPartnerji.pas` (2), `DialogPartnerji.pas` (1) |  |
| `SifUserXL` | `boolean` | — | `MainSifranti.pas` (1) | stari XXL |
| `SifUserX` | `boolean` | — | `MainSifranti.pas` (1) | stari XXL |
| `SifUserL` | `boolean` | — | `MainSifranti.pas` (1) | stari XXL |
| `PrikazPoFirmi` | `Boolean` | — | `MainSifranti.pas` (9), `FormMobileSetup.pas` (5), `Sifranti.dpr` (4), `DataNivo4LookUp.pas` (1), `FormStrmAll.pas` (1), `DataIniPrinter.pas` (1), *+2 enot* |  |
| `CPT_tecaj` | `double` | — | `ReportCenikPoNivo4.pas` (2) |  |
| `DefaultVrstaStoritve` | `Integer` | — | `DataStoritve.pas` (1) |  |
| `Konto_Za_Tecajne_Razlike` | `string` | — | `DataKonti.pas` (1) |  |
| `stobrokov_zarecepturo` | `double` | — | `ReportNormativSestava.pas` (27), `ReportNormativ.pas` (22), `MainSifranti.pas` (2), `DialogJedilniGl.pas` (2) |  |
| `TekoceLeto` | `Integer` | — | `MainSifranti.pas` (2), `DataDNGL.pas` (2) |  |
| `VrstaCeneGLOBAL` | `string` | — | `MainSifranti.pas` (4), `FormSetupStrm.pas` (2) | Z - TZALOGE, P-PREVZEMI, I-INVENTURA, C-CENIKI, N - iz nivo4 |
| `SkladStrm2` | `INTEGER` | Recepture | `DataReceptVr.pas` (6), `FormKalkulacije.pas` (1), `FormSetupStrm.pas` (1) |  |
| `DniNazajKalk` | `INTEGER` | Recepture | `DataReceptVr.pas` (10), `FormSetupStrm.pas` (3) |  |
| `RecpCenikStrm` | `INTEGER` | — | `FormSetupStrm.pas` (2) |  |
| `RecpObrat` | `INTEGER` | — | `FormSetupStrm.pas` (3) |  |
| `ZdrObrat` | `INTEGER` | — | `FormSetupStrm.pas` (3) |  |
| `ZdrCenikStrm` | `Integer` | — | `FormSetupStrm.pas` (2) |  |
| `CekJeGotovina` | `Boolean` | — | `DialogTecaji.pas` (1) |  |
| `DatumPrazen` | `TdateTime` | Recepture | `DataRecepture.pas` (7), `DialogReceptVr.pas` (5), `DataReceptVr.pas` (2), `MainSifranti.pas` (1), `FormKalkNabProdCena.pas` (1), `DataCenikGl.pas` (1), *+1 enot* |  |
| `TekocaValuta` | `Integer` | — | `DataCenikVr.pas` (3), `DataCenikVrVr.pas` (2) |  |
| `PrijavaObrat` | `Boolean` | — | `MainSifranti.pas` (1) |  |
| `FaktorNivo1` | `Integer` | — | `DialogNivo2.pas` (3) |  |
| `Nivo2izNivo1` | `Integer` | — | `DialogNivo2.pas` (1) |  |
| `TekocaOseba` | `Integer` | NIVO4, Recepture | `MainSifranti.pas` (23), `DialogCenikGl.pas` (9), `FormSetupStrm.pas` (8), `FormNarocila.pas` (8), `DataNivo4.pas` (7), `DataCenikGl.pas` (7), *+40 enot* |  |
| `OdgovornaOseba` | `string` | — | `FormTecajnica.pas` (1) | (VARCHAR2 50) |
| `Blagajnik` | `string` | — | `FormTecajnica.pas` (1) | inicializiraj po prijavi |
| `IniTime` | `string` | — | `DataTecajnica.pas` (1) |  |
| `TekocaTecajnica` | `Integer` | — | `FormTecajnica.pas` (2), `ReportTecajnica.pas` (1) |  |
| `Banka` | `string` | — | `ReportTecajnica.pas` (2) |  |
| `Naslov` | `string` | — | `UnitListeREC.pas` (19) |  |
| `Menjalec` | `string` | — | `ReportTecajnica.pas` (2) |  |
| `MenjalnoMesto` | `string` | — | `ReportTecajnica.pas` (2) |  |
| `StringMaticna` | `string` | — | `ReportTecajnica.pas` (2) |  |
| `NazivObrata` | `string` | — | `FormKronolog.pas` (3), `DataStrm.pas` (1) |  |
| `VrstaIzpisa` | `Integer` | — | `ReportCenik.pas` (5) |  |
| `DatumOD` | `TdateTime` | — | `DataTecajnica.pas` (4), `FormPogojiOsnova.pas` (4), `FormKronolog.pas` (4), `UnitListeREC.pas` (3), `DataBoni.pas` (3), `DataTecaji.pas` (2), *+1 enot* |  |
| `DatumDO` | `TdateTime` | — | `FormPogojiOsnova.pas` (4), `FormKronolog.pas` (4), `FormPogojiJedilni.pas` (2) |  |

## 5. Neuporabljene `var` spremenljivke v `Sifranti.dpr` (80)

Spodnje spremenljivke so deklarirane v `Globals.pas`, vendar se **ne uporabljajo v nobeni od 396 enot** projekta `Sifranti.dpr`:

| VAR | Tip | Mrtvo INI branje v `Globals.pas` | Opomba |
|---|---|---|---|
| `WSToken` | `Boolean` | — |  |
| `BoniSlabitev` | `Boolean` | `[PARAMETRI] BoniSlabitev` (privzeto: `False`) |  |
| `MailTelo` | `string` | `[PARAMETRI] MailTelo` (privzeto: `'Telo'`) |  |
| `TujaPisava` | `Boolean` | `[PARAMETRI] TujaPisava` (privzeto: `False`) |  |
| `KrkaSifranti` | `Boolean` | `[PARAMETRI] KrkaSifranti` (privzeto: `false`) |  |
| `urlwebprinter` | `String` | `[PARAMETRI] urlwebprinter` (privzeto: `'http://web.ros.si/ora/r16s/ros/service1.asmx'`) |  |
| `PrevodiHIS` | `Boolean` | `[PARAMETRI] PrevodiHIS` (privzeto: `False`) |  |
| `MsSqlCatalog` | `string` | — |  |
| `MsSqlServer` | `string` | — |  |
| `DesignSkin` | `Boolean` | `[PARAMETRI] DesignSkin` (privzeto: `true`) |  |
| `nivo1ceniki` | `string` | — |  |
| `nivo1recepture` | `string` | — |  |
| `Nivo5IzNivo4` | `boolean` | — |  |
| `CPT_VALUTA` | `string` | `[PARAMETRI] CPT_VALUTA` (privzeto: `'EUR'`) |  |
| `CPT_VALUTA2` | `string` | `[PARAMETRI] CPT_VALUTA2` (privzeto: `'SIT'`) |  |
| `CPT_tecaj2` | `double` | — |  |
| `DefaultStoritev` | `Integer` | — |  |
| `Vmesni_str` | `string` | — |  |
| `Koncni_str` | `string` | — |  |
| `Prosti_str` | `string` | — |  |
| `TipStrM_prm` | `string` | — |  |
| `Prosta_Stat_str` | `string` | — |  |
| `Zased_Stat_str` | `string` | — |  |
| `Neocis_Stat_str` | `string` | — |  |
| `Neupor_Stat_str` | `string` | — |  |
| `TipKreditor_prm` | `integer` | — |  |
| `TipiInvert_prm` | `integer` | — |  |
| `OceObrat` | `integer` | — |  |
| `SortDrzava_def_prm` | `integer` | — |  |
| `BlokadaMejUre_prm` | `integer` | — |  |
| `KontrolaPogOce_prm` | `boolean` | — |  |
| `PisiMetra_prm` | `boolean` | — |  |
| `Prevedi_prm` | `boolean` | — |  |
| `KontrolaStor_ZDR_prm` | `boolean` | — |  |
| `KalkualcijeFaktor` | `boolean` | `[PARAMETRI] KalkualcijeFaktor` (privzeto: `false`) |  |
| `jedilniolima` | `Boolean` | `[PARAMETRI] jedilniolima` (privzeto: `false`) |  |
| `ListaF2` | `integer` | `[PARAMETRI] ListaF2` (privzeto: `1`) | 1 = nivo4 , 2 = nivo5 |
| `Tocilnica` | `string` | `[PARAMETRI] TocString` (privzeto: `'TOc'`) |  |
| `AliasRemote` | `string` | `[PARAMETRI] AliasRemote` (privzeto: `'RCP_remote'`) |  |
| `netoCene` | `Boolean` | `[PARAMETRI] NETOCENE` (privzeto: `1`) |  |
| `priprava_cen_prizagonu` | `Boolean` | `[PARAMETRI] priprava_cen_prizagonu` (privzeto: `'DA'`) |  |
| `krkaInsert` | `Boolean` | `[PARAMETRI] krkaInsert` (privzeto: `0`) |  |
| `Omejenvnosnivo2` | `Boolean` | `[PARAMETRI] Omejenvnosnivo2` (privzeto: `0`) |  |
| `IniZagon` | `Integer` | `[PARAMETRI] INIZAGON` (privzeto: `0`) |  |
| `IniApply` | `Integer` | `[PARAMETRI] INIAPPLY` (privzeto: `1`) |  |
| `TekocaKnjizba` | `Integer` | — |  |
| `Modelsklica` | `INTEGER` | `[PARAMETRI] MODELSKLICA` (privzeto: `2`) |  |
| `EditPrivilegij` | `Boolean` | — |  |
| `TekocePlacilo` | `Integer` | — |  |
| `Kopije1` | `Integer` | — |  |
| `Kopije2` | `Integer` | — |  |
| `PP` | `Boolean` | — | preview |
| `Firma1` | `string` | — |  |
| `Firma2` | `string` | — |  |
| `Naslov1` | `string` | — |  |
| `Naslov2` | `string` | — |  |
| `MaticnaStevilka` | `string` | — |  |
| `GlavaListka` | `Boolean` | — |  |
| `Prefiks` | `string` | — |  |
| `ZacetnaFaktura` | `string` | — |  |
| `VrstaPrometa` | `Integer` | — |  |
| `NazivVp` | `string` | — |  |
| `IzSTRM` | `Integer` | — |  |
| `Direktor` | `Integer` | — |  |
| `NazivDirektorja` | `string` | — |  |
| `Fakturist` | `Integer` | — |  |
| `MetodaObracuna` | `string` | — |  |
| `EnotaMere` | `Integer` | — |  |
| `NazivEnoteMere` | `string` | — |  |
| `TekocaVrstaTecaja` | `Integer` | — | pove kaksen tecaj vrnemo , 1-odkup = nakupni 3, srednji, 4-prodajni |
| `IniPopust` | `Integer` | — |  |
| `GlavaDaNe` | `Boolean` | — |  |
| `DvojnaRecepcija` | `Boolean` | — | ali se recepcijske datoteke hranijo na dveh lokacijah |
| `PreslikavaObratov` | `TStringList` | — | pove kateri obrat se preslika na katero recepcijo |
| `TarifaZaStoritve` | `Integer` | — |  |
| `OdDnevnika` | `Integer` | — |  |
| `DoDnevnika` | `Integer` | — |  |
| `DatumDnevnika` | `string` | — |  |
| `KrajDnevnika` | `string` | — |  |
| `StanjeAzurno` | `Boolean` | — |  |

## 6. Odkrite posebnosti in napake v `Globals.pas`

1. **Podvojeno branje `ProjektNo` in `PrioriteteDaNe` (vrstice 556–557 in 689–696):** Najprej bere iz sekcije `[PRIORITETE]`, nato takoj prepiše iz `[PARAMETRI]`. V `SIFRANTIINI` ohranimo enoznačno sekcijo `[PRIORITETE]` (enako kot `NAROCILAINI`).
2. **Napaka kopiranja pri `em_kg` / `em_liter` / `em_kos` / `em_gram` (vrstice 566–569):** Vse štiri spremenljivke berejo isti ključ `'em_kg'` namesto `em_liter`, `em_kos`, `em_gram`.
3. **Napaka kopiranja pri `KalkManipulacija` (vrstica 650):** Bere ključ `'KalkulacijaStrmizCenika'` namesto `'KalkManipulacija'`.
4. **Presledek na koncu ključa za `RecepturePoCasu` (vrstica 395):** `ReadBool('PARAMETRI', 'Obdelujem recepture po FIRMAH in DATUMU ', false)` ima presledek na koncu imena ključa (pri uvozu INI je treba narediti `.trim()`).
5. **Podvojena vrstica za `StrmIzvorStrm` (vrstici 400 in 406):** Dvakrat prebere isti ključ.
