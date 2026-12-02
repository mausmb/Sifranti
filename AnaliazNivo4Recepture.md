# Analiza `Globals.pas` `VAR` in INI parametrov: NIVO4 & Recepture

Izločene spremenljivke iz `C:\GeminiCli\Delphi\SkupninewArecept\Globals.pas` za prihodnjo spletno implementacijo kompleksnih modulov **NIVO4** in **Recepture**:
- **NIVO4 enote (3):** `DataNivo4.pas`, `DialogNivo4.pas`, `FormNivo4.pas`
- **Recepture enote (8):** `FormReceptureNovo.pas`, `DataRecepture.pas`, `DataReceptGl.pas`, `DialogReceptGl.pas`, `FormReceptGl.pas`, `DataReceptVr.pas`, `DialogReceptVr.pas`, `DialogReceptureVr.pas` *(enota `FormReceptVr.pas` v projektu ne obstaja)*

## Povzetek
- **NIVO4 skupaj:** 51 spremenljivk (46 INI, 4 privilegiji, 1 runtime)
- **Recepture skupaj:** 31 spremenljivk (25 INI, 3 privilegiji, 4 runtime)
- **Skupne obema moduloma (NIVO4 ∩ Recepture):** 14 spremenljivk

## 1. Skupne spremenljivke (uporabljene v NIVO4 in Recepturah) (14)

| VAR | Tip | Vir (INI / Privilegij / Runtime) | NIVO4 enote | Recepture enote |
|---|---|---|---|---|
| `RecepturePoCasu` | `Boolean` | `[PARAMETRI] Obdelujem recepture po FIRMAH in DATUMU ` (privzeto: `false`) | `DataNivo4.pas` (1) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (6), `FormReceptGl.pas` (2), `DialogReceptGl.pas` (6), `DialogReceptVr.pas` (6), `FormReceptureNovo.pas` (4), `DataRecepture.pas` (6) |
| `Nivo1234ReadOnly` | `Boolean` | `[PARAMETRI] Nivo1234ReadOnly` (privzeto: `false`) | `DataNivo4.pas` (1) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (1) |
| `AdminSifrantov` | `boolean` | Privilegij: `AdminSifrantov` | `DataNivo4.pas` (2), `FormNivo4.pas` (1), `DialogNivo4.pas` (4) | `DialogReceptGl.pas` (3), `DialogReceptVr.pas` (1), `FormReceptureNovo.pas` (1) |
| `ZaVecFirm` | `boolean` | Privilegij: `Za_Vec_Firm` | `DialogNivo4.pas` (1) | `DialogReceptGl.pas` (2), `DialogReceptVr.pas` (1) |
| `pogojStrm` | `string` | `[PARAMETRI] pogojStrm` (privzeto: `''`) | `DataNivo4.pas` (2) | `DataReceptGl.pas` (1) |
| `Nivo4Strm` | `Integer` | `[PARAMETRI] Nivo4Strm` (privzeto: `0`) | `DataNivo4.pas` (2), `DialogNivo4.pas` (1) | `DataReceptGl.pas` (1), `DialogReceptGl.pas` (1) |
| `servis` | `boolean` | `[PARAMETRI] servis` (privzeto: `false`) | `DialogNivo4.pas` (3) | `DialogReceptGl.pas` (2), `DialogReceptVr.pas` (1) |
| `ModelKrka` | `Boolean` | `[PARAMETRI] MODELKRKA` (privzeto: `0`) | `DataNivo4.pas` (13), `FormNivo4.pas` (2), `DialogNivo4.pas` (6) | `FormReceptGl.pas` (3), `DialogReceptGl.pas` (1) |
| `NiSlovenija` | `Boolean` | `[PARAMETRI] NiSlovenija` (privzeto: `false`) | `FormNivo4.pas` (3), `DialogNivo4.pas` (1) | `FormReceptGl.pas` (2), `DialogReceptGl.pas` (1) |
| `Nivo4Receptura` | `Boolean` | `[PARAMETRI] Nivo4Receptura` (privzeto: `1`) | `DataNivo4.pas` (4), `DialogNivo4.pas` (9) | `DialogReceptVr.pas` (1) |
| `Nivo1jedila` | `Integer` | `[PARAMETRI] NIVO1JEDILA` (privzeto: `2`) | `DataNivo4.pas` (1), `FormNivo4.pas` (2) | `FormReceptGl.pas` (2) |
| `NOVAVERZIJA` | `Boolean` | `[PARAMETRI] NOVAVERZIJA` (privzeto: `'NE'`) | `DataNivo4.pas` (1) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (1) |
| `TekocaOseba` | `Integer` | Runtime / seja | `DataNivo4.pas` (7) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (5), `FormReceptGl.pas` (1), `DialogReceptGl.pas` (3), `FormReceptureNovo.pas` (1), `DataRecepture.pas` (3) |
| `TekociObrat` | `Integer` | `[PARAMETRI] TEKOCIOBRAT` (privzeto: `1`) | `DataNivo4.pas` (7) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (5), `DialogReceptGl.pas` (3), `FormReceptureNovo.pas` (1), `DataRecepture.pas` (3) |

## 2. NIVO4 (`DataNivo4.pas`, `DialogNivo4.pas`, `FormNivo4.pas`) (51)

### INI parametri (46)

| VAR | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | Enote & pojavitve | Primer uporabe v kodi |
|---|---|---|---|---|
| `RecepturePoCasu` | `BOOL` | `[PARAMETRI] Obdelujem recepture po FIRMAH in DATUMU ` (privzeto: `false`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1681` — `if (Nivo4Strm <> 0) and ((AliJeReceptura) OR (AliJePolIzdelek)) and not recepturepocasu th` |
| `Nivo4RecepturaNull` | `BOOL` | `[PARAMETRI] Nivo4RecepturaNull` (privzeto: `false`) | `DataNivo4.pas` (1), `DialogNivo4.pas` (2) | `DataNivo4.pas:1267` — `if (Nivo4RecepturaNull) and (dmNivo4.tblNivo4SIFRA_RECEPTURE.AsInteger=0) then` |
| `Nivo1234ReadOnly` | `BOOL` | `[PARAMETRI] Nivo1234ReadOnly` (privzeto: `false`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1723` — `if Nivo1234ReadOnly then begin` |
| `AliJeReceptura` | `BOOL` | `[PARAMETRI] AliJeReceptura` (privzeto: `false`) | `DataNivo4.pas` (14), `DialogNivo4.pas` (15) | `DataNivo4.pas:183` — `AliJeReceptura: Boolean;` |
| `Nivo4KontoId_polniiz_Nivo2KontoIdP` | `BOOL` | `[PARAMETRI] Nivo4KontoId_polniiz_Nivo2KontoIdP` (privzeto: `False`) | `DataNivo4.pas` (1) | `DataNivo4.pas:2079` — `if Nivo4KontoId_polniiz_Nivo2KontoIdP then` |
| `Nivo2Konsignacija` | `STRING` | `[PARAMETRI] Nivo2Konsignacija` (privzeto: `''`) | `DialogNivo4.pas` (5) | `DialogNivo4.pas:551` — `if (Nivo2Konsignacija <> '') then` |
| `AiNivo4Central` | `BOOL` | `[PARAMETRI] AiNivo4Central` (privzeto: `false`) | `DataNivo4.pas` (4), `FormNivo4.pas` (1), `DialogNivo4.pas` (1) | `DataNivo4.pas:1301` — `If (tblNivo4.state = dsInsert) and AiNivo4Central then` |
| `AiNivo4CentralSql` | `STRING` | `[PARAMETRI] AiNivo4CentralSql` (privzeto: `'AND STR_MESTO_ID=:Strm'`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1438` — `sqlAiNivo4.SQL.Text:='SELECT MAX(NIVO4_ID)+1 AS AI FROM NIVO4 WHERE NIVO1_ID=:Nivo1 '+AiNi` |
| `pogojN1` | `STRING` | `[PARAMETRI] pogojN1` (privzeto: `''`) | `DataNivo4.pas` (1) | `DataNivo4.pas:2114` — `storg := storg + pogojN1;` |
| `pogojN2` | `STRING` | `[PARAMETRI] pogojN2` (privzeto: `''`) | `DataNivo4.pas` (2) | `DataNivo4.pas:2120` — `storg := storg + ' AND ' + pogojN2` |
| `pogojStrm` | `STRING` | `[PARAMETRI] pogojStrm` (privzeto: `''`) | `DataNivo4.pas` (2) | `DataNivo4.pas:2130` — `storg := storg + ' AND STR_MESTO_ID IN ' + pogojStrm` |
| `Nivo4Strm` | `INT` | `[PARAMETRI] Nivo4Strm` (privzeto: `0`) | `DataNivo4.pas` (2), `DialogNivo4.pas` (1) | `DataNivo4.pas:1681` — `if (Nivo4Strm <> 0) and ((AliJeReceptura) OR (AliJePolIzdelek)) and not recepturepocasu th` |
| `AiNivo4Single` | `BOOL` | `[PARAMETRI] AiNivo4Single` (privzeto: `false`) | `DataNivo4.pas` (5), `FormNivo4.pas` (2), `DialogNivo4.pas` (6) | `DataNivo4.pas:437` — `if AiNivo4Single then Begin` |
| `Nivo5samostojno` | `BOOL` | `[PARAMETRI] Nivo5samostojno` (privzeto: `false`) | `DialogNivo4.pas` (1) | `DialogNivo4.pas:970` — `if Nivo5samostojno then` |
| `DeafultTezaKarte` | `INT` | `[PARAMETRI] DeafultTezaKarte` (privzeto: `1`) | `FormNivo4.pas` (1) | `FormNivo4.pas:368` — `FilterValue := IntToStr(DeafultTezaKarte);` |
| `ini_kriterij` | `INT` | `[PARAMETRI] ini_kriterij` (privzeto: `0`) | `DataNivo4.pas` (2) | `DataNivo4.pas:1924` — `krit := ini_kriterij` |
| `FilterCenik` | `STRING` | `[PARAMETRI] FilterCenik` (privzeto: `'(NIVO1_ID<>1 AND NIVO1_ID<>7 AND NIVO1_ID <> 6 AND NIVO1_ID <> 9 AND NIVO1_ID <> 20)'`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1098` — `tblNivo4.Filter := FilterCenik;` |
| `servis` | `BOOL` | `[PARAMETRI] servis` (privzeto: `false`) | `DialogNivo4.pas` (3) | `DialogNivo4.pas:943` — `if ZaVecFirm or AdminSifrantov or servis then` |
| `brisanjenivo4` | `BOOL` | `[PARAMETRI] brisanjenivo4` (privzeto: `false`) | `FormNivo4.pas` (3) | `FormNivo4.pas:128` — `if not Brisanjenivo4 then` |
| `editakciza` | `BOOL` | `[PARAMETRI] editakciza` (privzeto: `false`) | `DialogNivo4.pas` (3) | `DialogNivo4.pas:977` — `if editakciza then` |
| `ModelTabKrka` | `BOOL` | `[PARAMETRI] ModelTabKrka` (privzeto: `False`) | `DialogNivo4.pas` (1) | `DialogNivo4.pas:1011` — `if ModelTabKrka then begin` |
| `ModelKrka` | `BOOL` | `[PARAMETRI] MODELKRKA` (privzeto: `0`) | `DataNivo4.pas` (13), `FormNivo4.pas` (2), `DialogNivo4.pas` (6) | `DataNivo4.pas:256` — `if modelkrka then` |
| `Nivo4jeNivo3` | `BOOL` | `[PARAMETRI] Nivo4jeNivo3` (privzeto: `0`) | `DataNivo4.pas` (2) | `DataNivo4.pas:1687` — `if Nivo4izNivo3 or nivo4jeNivo3 then // postavimo šifro za model krka` |
| `Nivo4izNivo3` | `BOOL` | `[PARAMETRI] Nivo4izNivo3` (privzeto: `0`) | `DataNivo4.pas` (4), `DialogNivo4.pas` (1) | `DataNivo4.pas:1687` — `if Nivo4izNivo3 or nivo4jeNivo3 then // postavimo šifro za model krka` |
| `Nivo4izNivo2` | `BOOL` | `[PARAMETRI] Nivo4izNivo2` (privzeto: `0`) | `DataNivo4.pas` (5), `DialogNivo4.pas` (1) | `DataNivo4.pas:2071` — `if Nivo4izNivo2 then` |
| `Nivo4izNivo1` | `BOOL` | `[PARAMETRI] Nivo4izNivo1` (privzeto: `0`) | `DataNivo4.pas` (6), `DialogNivo4.pas` (1) | `DataNivo4.pas:1751` — `if Nivo4izNivo1 then // postavimo šifro za Nivo4izNivo1` |
| `autonivo5` | `BOOL` | `[PARAMETRI] autonivo5` (privzeto: `'NE'`) | `DataNivo4.pas` (1), `DialogNivo4.pas` (1) | `DataNivo4.pas:390` — `if autonivo5 then` |
| `colorn1234` | `BOOL` | `[PARAMETRI] BARVANJENIVO1234` (privzeto: `'DA'`) | `FormNivo4.pas` (1) | `FormNivo4.pas:226` — `if colorn1234 then begin` |
| `colorn1` | `INT` | `[PARAMETRI] BARVANIVO1` (privzeto: `$0000DDDD`) | `FormNivo4.pas` (1) | `FormNivo4.pas:230` — `ABrush.Color := colorn1;` |
| `colorn2` | `INT` | `[PARAMETRI] BARVANIVO2` (privzeto: `$0085F388`) | `FormNivo4.pas` (1) | `FormNivo4.pas:232` — `ABrush.Color := colorn2;` |
| `colorn3` | `INT` | `[PARAMETRI] BARVANIVO3` (privzeto: `$00FF9428`) | `FormNivo4.pas` (1) | `FormNivo4.pas:234` — `ABrush.Color := colorn3;` |
| `colorn4` | `INT` | `[PARAMETRI] BARVANIVO4` (privzeto: `$006A6AFF`) | `FormNivo4.pas` (1) | `FormNivo4.pas:236` — `ABrush.Color := colorn4;` |
| `colorn5` | `INT` | `[PARAMETRI] BARVANIVO5` (privzeto: `$003CC0C4`) | `FormNivo4.pas` (1) | `FormNivo4.pas:238` — `ABrush.Color := colorn5;` |
| `NiSlovenija` | `BOOL` | `[PARAMETRI] NiSlovenija` (privzeto: `false`) | `FormNivo4.pas` (3), `DialogNivo4.pas` (1) | `FormNivo4.pas:253` — `if NiSlovenija then PrevediFormo(QRNIVO5);` |
| `modelSendvic` | `BOOL` | `[PARAMETRI] MODELSENDVIC` (privzeto: `'NE'`) | `DataNivo4.pas` (2), `FormNivo4.pas` (1), `DialogNivo4.pas` (1) | `DataNivo4.pas:1281` — `if modelSendvic then` |
| `PrenosVStoritve` | `BOOL` | `[PARAMETRI] PrenosVStoritve` (privzeto: `false`) | `DataNivo4.pas` (1) | `DataNivo4.pas:351` — `if PrenosVStoritve and ((dmNivo4.tblNivo4NIVO1_ID.AsInteger > 1) and` |
| `Nivo4Receptura` | `BOOL` | `[PARAMETRI] Nivo4Receptura` (privzeto: `1`) | `DataNivo4.pas` (4), `DialogNivo4.pas` (9) | `DataNivo4.pas:1270` — `if Nivo4Receptura and AliJeReceptura then` |
| `ObratAInivo4` | `INT` | `[PARAMETRI] OBRATAINIVO4` (privzeto: `0`) | `DataNivo4.pas` (6) | `DataNivo4.pas:387` — `dmNivo4.PopraviNovaSifra1(ObratAInivo4, Tnivo1, 'AINIVO4');` |
| `PopraviAI` | `BOOL` | `[PARAMETRI] PopraviAI` (privzeto: `1`) | `DataNivo4.pas` (5) | `DataNivo4.pas:386` — `if modelkrka and PopraviAI then` |
| `Nivo1jedila` | `INT` | `[PARAMETRI] NIVO1JEDILA` (privzeto: `2`) | `DataNivo4.pas` (1), `FormNivo4.pas` (2) | `DataNivo4.pas:1745` — `if tblNivo4NIVO1_ID.AsInteger <> Nivo1jedila then` |
| `AUTOPLU` | `BOOL` | `[PARAMETRI] AUTOPLU` (privzeto: `'NE'`) | `DialogNivo4.pas` (3) | `DialogNivo4.pas:703` — `if AUTOPLU then` |
| `NOVAVERZIJA` | `BOOL` | `[PARAMETRI] NOVAVERZIJA` (privzeto: `'NE'`) | `DataNivo4.pas` (1) | `DataNivo4.pas:498` — `if novaverzija then` |
| `Trgovina` | `BOOL` | `[PARAMETRI] TRGOVINA` (privzeto: `'NE'`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1095` — `if trgovina then` |
| `Nivo1Trgovina` | `INT` | `[PARAMETRI] NIVO1TRGOVINA` (privzeto: `5`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1096` — `tblNivo4.Filter := 'NIVO1_ID=' + IntToStr(Nivo1Trgovina)` |
| `GastroDaNe` | `BOOL` | `[PARAMETRI] GASTRODANE` (privzeto: `'DA'`) | `DataNivo4.pas` (1) | `DataNivo4.pas:1091` — `if GastroDaNe then` |
| `TekociObrat` | `INT` | `[PARAMETRI] TEKOCIOBRAT` (privzeto: `1`) | `DataNivo4.pas` (7) | `DataNivo4.pas:317` — `dmKronologija.VpisiKronologijo(TekociObrat, TekocaOseba, Now,` |

### Privilegiji (`PRIORITETE`) (4)

| VAR | Privilegij | Enote & pojavitve | Primer uporabe |
|---|---|---|---|
| `OmejenePovezave` | `OmejenePovezave` | `FormNivo4.pas` (1) | `FormNivo4.pas:329` — `if OmejenePovezave then` |
| `AdminSifrantov` | `AdminSifrantov` | `DataNivo4.pas` (2), `FormNivo4.pas` (1), `DialogNivo4.pas` (4) | `DataNivo4.pas:1304` — `if not AdminSifrantov then` |
| `CenikOmejen` | `CenikOmejen` | `FormNivo4.pas` (1) | `FormNivo4.pas:178` — `if CenikOmejen then` |
| `ZaVecFirm` | `Za_Vec_Firm` | `DialogNivo4.pas` (1) | `DialogNivo4.pas:943` — `if ZaVecFirm or AdminSifrantov or servis then` |

### Runtime / DB-setup spremenljivke (1)

| VAR | Tip | Enote & pojavitve | Primer uporabe |
|---|---|---|---|
| `TekocaOseba` | `Integer` | `DataNivo4.pas` (7) | `DataNivo4.pas:317` — `dmKronologija.VpisiKronologijo(TekociObrat, TekocaOseba, Now,` |

## 3. Recepture (`FormReceptureNovo.pas`, `DataRecepture.pas`, `DataReceptGl.pas`, `DialogReceptGl.pas`, `FormReceptGl.pas`, `DataReceptVr.pas`, `DialogReceptVr.pas`, `DialogReceptureVr.pas`) (31)

### INI parametri (25)

| VAR | Tip (`SIFRANTIINI`) | INI sekcija & ključ (privzeto) | Enote & pojavitve | Primer uporabe v kodi |
|---|---|---|---|---|
| `IskanjeSteviloZnakov` | `INT` | `[PARAMETRI] IskanjeSteviloZnakov` (privzeto: `0`) | `FormReceptureNovo.pas` (1) | `FormReceptureNovo.pas:399` — `if Length(SearchBox1.Text) >= IskanjeSteviloZnakov then Begin` |
| `ProjektIdMaterialno` | `INT` | `[PARAMETRI] ProjektIdMaterialno` (privzeto: `11`) | `DataReceptVr.pas` (1) | `DataReceptVr.pas:193` — `sqlZaklepanje.parambyname('pprojektid').Asinteger:=ProjektIdMaterialno;` |
| `RecepturePoCasu` | `BOOL` | `[PARAMETRI] Obdelujem recepture po FIRMAH in DATUMU ` (privzeto: `false`) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (6), `FormReceptGl.pas` (2), `DialogReceptGl.pas` (6), `DialogReceptVr.pas` (6), `FormReceptureNovo.pas` (4), `DataRecepture.pas` (6) | `DataReceptGl.pas:531` — `IF (nivo4strm<>0) and not RecepturePoCasu THEN Begin` |
| `Nivo1234ReadOnly` | `BOOL` | `[PARAMETRI] Nivo1234ReadOnly` (privzeto: `false`) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (1) | `DataReceptGl.pas:163` — `if Nivo1234ReadOnly then begin` |
| `pogojStrm` | `STRING` | `[PARAMETRI] pogojStrm` (privzeto: `''`) | `DataReceptGl.pas` (1) | `DataReceptGl.pas:534` — `sqlReceptGl.SQL.Text:=sqlReceptGl.SQL.Text+' WHERE GRECEPT.STR_MESTO_ID IN '+PogojStrm;` |
| `Firma` | `STRING` | `[PARAMETRI] firma` (privzeto: `''`) | `DataReceptVr.pas` (3), `DialogReceptGl.pas` (8), `FormReceptureNovo.pas` (10), `DataRecepture.pas` (2) | `DataReceptVr.pas:212` — `tblReceptVrFIRMA.AsString:=Firma;` |
| `Nivo4Strm` | `INT` | `[PARAMETRI] Nivo4Strm` (privzeto: `0`) | `DataReceptGl.pas` (1), `DialogReceptGl.pas` (1) | `DataReceptGl.pas:531` — `IF (nivo4strm<>0) and not RecepturePoCasu THEN Begin` |
| `servis` | `BOOL` | `[PARAMETRI] servis` (privzeto: `false`) | `DialogReceptGl.pas` (2), `DialogReceptVr.pas` (1) | `DialogReceptGl.pas:239` — `if RecepturePoCasu and (ZaVecFirm or AdminSifrantov or servis) then Begin` |
| `editreceptura` | `BOOL` | `[PARAMETRI] editreceptura` (privzeto: `false`) | `DialogReceptGl.pas` (1) | `DialogReceptGl.pas:277` — `if editreceptura then` |
| `ModelKrka` | `BOOL` | `[PARAMETRI] MODELKRKA` (privzeto: `0`) | `FormReceptGl.pas` (3), `DialogReceptGl.pas` (1) | `FormReceptGl.pas:100` — `if modelkrka then begin` |
| `vpzacene` | `STRING` | `[PARAMETRI] vpzacene` (privzeto: `'(1)'`) | `DataReceptVr.pas` (4) | `DataReceptVr.pas:1103` — `+ '    WHERE VRSTA_PROMETA_ID IN ' + VPZACENE + ' AND PREVZEM_IZDAJA=' + '''P''' + ' AND D` |
| `NiSlovenija` | `BOOL` | `[PARAMETRI] NiSlovenija` (privzeto: `false`) | `FormReceptGl.pas` (2), `DialogReceptGl.pas` (1) | `FormReceptGl.pas:245` — `if NiSlovenija then PrevediFormo(QRNormativSeznam);` |
| `VrstaCene` | `STRING` | `[PARAMETRI] VRSTACENE` (privzeto: `'N'`) | `DataReceptVr.pas` (25), `FormReceptGl.pas` (9), `DialogReceptGl.pas` (8) | `DataReceptVr.pas:143` — `function IzracunPozicijCene(var nabcena: Double; var prodcena: Double; Receptura: Integer;` |
| `SkladStrm` | `INT` | `[PARAMETRI] SKLADSTRM` (privzeto: `TekociObrat`) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (15), `FormReceptGl.pas` (5), `DialogReceptGl.pas` (2), `FormReceptureNovo.pas` (1) | `DataReceptGl.pas:504` — `sqlReceptGl.ParamByName('STRM').asinteger:=SkladStrm;` |
| `Dietetika` | `BOOL` | `[PARAMETRI] Dietetika` (privzeto: `'NE'`) | `DataReceptVr.pas` (1), `DialogReceptGl.pas` (5) | `DataReceptVr.pas:1183` — `if DIETETIKA then Begin // izracunaj kalorije in holesterol` |
| `GlobalCeneBrezStrm` | `BOOL` | `[PARAMETRI] CeneBrezStrm` (privzeto: `'DA'`) | `DataReceptVr.pas` (1) | `DataReceptVr.pas:1091` — `if GlobalCeneBrezStrm then` |
| `KalkManipulacija` | `BOOL` | `[PARAMETRI] KalkulacijaStrmizCenika` (privzeto: `0`) | `DialogReceptGl.pas` (1) | `DialogReceptGl.pas:271` — `if KalkManipulacija then` |
| `CenaNicJeVeljavna` | `BOOL` | `[PARAMETRI] CenaNicJeVeljavna` (privzeto: `1`) | `DataReceptVr.pas` (1) | `DataReceptVr.pas:375` — `if (Pom = 0) and CenaNicJeVeljavna then begin` |
| `Nivo4Receptura` | `BOOL` | `[PARAMETRI] Nivo4Receptura` (privzeto: `1`) | `DialogReceptVr.pas` (1) | `DialogReceptVr.pas:163` — `if Nivo4Receptura then begin` |
| `Nivo1jedila` | `INT` | `[PARAMETRI] NIVO1JEDILA` (privzeto: `2`) | `FormReceptGl.pas` (2) | `FormReceptGl.pas:107` — `btnEdit.Enabled := (dmReceptGl.tblReceptGlNIVO1_ID.AsInteger = Nivo1jedila) and (Zaprto);` |
| `NOVAVERZIJA` | `BOOL` | `[PARAMETRI] NOVAVERZIJA` (privzeto: `'NE'`) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (1) | `DataReceptGl.pas:399` — `if NOVAVERZIJA then begin` |
| `KalkulacijaCene` | `BOOL` | `[PARAMETRI] KALKULACIJACENE` (privzeto: `'DA'`) | `DataReceptGl.pas` (1), `FormReceptGl.pas` (2), `DialogReceptGl.pas` (21), `DialogReceptVr.pas` (1) | `DataReceptGl.pas:338` — `if KalkulacijaCene and Preracun then begin` |
| `GostCenikStrm` | `INT` | `[PARAMETRI] Številka tocilnega mesta` (privzeto: `0`) | `FormReceptGl.pas` (2), `DialogReceptGl.pas` (4) | `FormReceptGl.pas:186` — `if GostCenikStrm = 0 then` |
| `GostCenik` | `INT` | `[PARAMETRI] Številka cenika` (privzeto: `0`) | `DataReceptVr.pas` (1), `DialogReceptGl.pas` (3) | `DataReceptVr.pas:953` — `stavek := 'SELECT CENA1 AS CENA FROM CENIKVR WHERE CENIK_ID=' + IntToStr(GostCenik) + ' AN` |
| `TekociObrat` | `INT` | `[PARAMETRI] TEKOCIOBRAT` (privzeto: `1`) | `DataReceptGl.pas` (1), `DataReceptVr.pas` (5), `DialogReceptGl.pas` (3), `FormReceptureNovo.pas` (1), `DataRecepture.pas` (3) | `DataReceptGl.pas:155` — `dmKronologija.VpisiKronologijo(TekociObrat, TekocaOseba, Now, 'BRISANJE  RECEPTURE ' + tbl` |

### Privilegiji (`PRIORITETE`) (2)

| VAR | Privilegij | Enote & pojavitve | Primer uporabe |
|---|---|---|---|
| `AdminSifrantov` | `AdminSifrantov` | `DialogReceptGl.pas` (3), `DialogReceptVr.pas` (1), `FormReceptureNovo.pas` (1) | `DialogReceptGl.pas:223` — `if AdminSifrantov then` |
| `ZaVecFirm` | `Za_Vec_Firm` | `DialogReceptGl.pas` (2), `DialogReceptVr.pas` (1) | `DialogReceptGl.pas:239` — `if RecepturePoCasu and (ZaVecFirm or AdminSifrantov or servis) then Begin` |

### Runtime / DB-setup spremenljivke (4)

| VAR | Tip | Enote & pojavitve | Primer uporabe |
|---|---|---|---|
| `SkladStrm2` | `INTEGER` | `DataReceptVr.pas` (6) | `DataReceptVr.pas:590` — `if skladstrm2 > 0 then begin` |
| `DniNazajKalk` | `INTEGER` | `DataReceptVr.pas` (10) | `DataReceptVr.pas:581` — `sqlZadnjaCena.ParamByName('DatOd').AsDateTime := date - DniNazajKalk;` |
| `DatumPrazen` | `TdateTime` | `DataReceptVr.pas` (2), `DialogReceptVr.pas` (5), `FormReceptureNovo.pas` (1), `DataRecepture.pas` (6) | `DataReceptVr.pas:1391` — `result:=DatumPrazen;` |
| `TekocaOseba` | `Integer` | `DataReceptGl.pas` (1), `DataReceptVr.pas` (5), `FormReceptGl.pas` (1), `DialogReceptGl.pas` (3), `FormReceptureNovo.pas` (1), `DataRecepture.pas` (3) | `DataReceptGl.pas:155` — `dmKronologija.VpisiKronologijo(TekociObrat, TekocaOseba, Now, 'BRISANJE  RECEPTURE ' + tbl` |
