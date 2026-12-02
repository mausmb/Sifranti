-- ============================================================================
-- ROS WEB SIFRANTI: Kreiranje in osnovno polnjenje tabele GASTS.SIFRANTIINI (Oracle)
-- Kodna tabela baze: EE8MSWIN1250 (NLS_LANG=SLOVENIAN_SLOVENIA.EE8MSWIN1250)
-- ============================================================================

CREATE TABLE GASTS.SIFRANTIINI
(
  ID               NUMBER(10)                   NOT NULL,
  SETUP_ID         NUMBER(10)                   DEFAULT 0                     NOT NULL,
  SEKCIJA          VARCHAR2(64 BYTE)            NOT NULL,
  KLJUC            VARCHAR2(100 BYTE)           NOT NULL,
  VREDNOST         VARCHAR2(1000 BYTE),
  TIP              VARCHAR2(20 BYTE)            DEFAULT 'STRING'              NOT NULL,
  PRIVZETO         VARCHAR2(250 BYTE),
  OPIS             VARCHAR2(500 BYTE),
  DATUM_SPREMEMBE  DATE                         DEFAULT SYSDATE               NOT NULL,
  UPORABNIK_ID     NUMBER(10),
  CONSTRAINT PK_SIFRANTIINI PRIMARY KEY (ID),
  CONSTRAINT UQ_SIFRANTIINI_KEY UNIQUE (SETUP_ID, SEKCIJA, KLJUC)
);

CREATE SEQUENCE GASTS.SEQ_SIFRANTIINI_ID START WITH 1 INCREMENT BY 1 NOCACHE ORDER;

CREATE INDEX GASTS.IDX_SIFRANTIINI_SETUP ON GASTS.SIFRANTIINI (SETUP_ID, SEKCIJA);

INSERT INTO GASTS.SIFRANTIINI (ID, SETUP_ID, SEKCIJA, KLJUC, VREDNOST, TIP, PRIVZETO, OPIS)
SELECT GASTS.SEQ_SIFRANTIINI_ID.NEXTVAL, 0, SEKCIJA, KLJUC, VREDNOST, TIP, PRIVZETO, OPIS FROM (
    SELECT 'PARAMETRI' AS SEKCIJA, 'NarocilaStoritve' AS KLJUC, '0' AS VREDNOST, 'BOOL' AS TIP, '0' AS PRIVZETO, 'Globals.NarocilaStoritve (MainSifranti)' AS OPIS FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'NarocilaStoritveNivo4_id', '0', 'INT', '0', 'Globals.NarocilaStoritveNivo4_id (DialogNarocilaVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'NarocilaPodpisnik_id', '0', 'INT', '0', 'Globals.NarocilaPodpisnik_id (DialogNarocilaGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ReplyToEmail', '', 'STRING', '', 'Globals.ReplyToEmail (FormNarocila)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ccEmail', '', 'STRING', '', 'Globals.ccEmail (FormNarocila)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'MailPredmet', 'Naroèilo', 'STRING', 'Naroèilo', 'Globals.MailPredmet (FormNarocila)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'SlipAcqSubString', '0100999100200', 'STRING', '0100999100200', 'Globals.SlipAcqSubString (FormSlipEma)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'PlaciloIdKK', '6', 'INT', '6', '5 - postojna ... 6 Sava — Globals.PlaciloIdKK (FormSlipEma)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'UpostevajFilterCenik', '1', 'BOOL', '1', 'Globals.UpostevajFilterCenik (DialogCenikVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FirmaIzOsebja', '0', 'BOOL', '0', 'Globals.FirmaIzOsebja (MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'IzvorPrihodekStrmid', '0', 'BOOL', '0', 'Globals.IzvorPrihodekStrmid (DialogCenikVr, DialogCenikVrVr, DialogCenikGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'HTSlike', '0', 'BOOL', '0', 'Globals.HTSlike (DialogHitreTipke)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DNGL', '0', 'BOOL', '0', 'prikazujemo samo glavo DN nor,. za Postojno — Globals.DNGL (DialogDnGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FilterOsebeFunkcije', '', 'STRING', '', 'Globals.FilterOsebeFunkcije (FormOsebje)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'IskanjeSteviloZnakov', '0', 'INT', '0', '[Recepture] Globals.IskanjeSteviloZnakov (FormNivo4Novo, FormReceptureNovo, FormNarocila)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ProjektIdMaterialno', '11', 'INT', '11', '[Recepture] Globals.ProjektIdMaterialno (DataReceptVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'StrmIzvorStrm', '0', 'BOOL', '0', 'Globals.StrmIzvorStrm (DialogCenikVr, DialogCenikGl, DialogCenikVrVr +3)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Obdelujem recepture po FIRMAH in DATUMU', '0', 'BOOL', '0', '[NIVO4, Recepture] Globals.RecepturePoCasu (DataReceptVr, DialogReceptGl, DialogReceptVr +8)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'BazenDefaultNivo4Id', '0', 'INT', '0', 'Globals.BazenDefaultNivo4Id (FormBazenKarte)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'BazenDefaultPlaciloIdLetna', '0', 'INT', '0', 'Globals.BazenDefaultPlaciloIdLetna (FormBazenKarte)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'BazenDefaultPlaciloIdZaposleni', '0', 'INT', '0', 'Globals.BazenDefaultPlaciloIdZaposleni (FormBazenKarte)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4RecepturaNull', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo4RecepturaNull (DialogNivo4, DataNivo4, FormNivo4Novo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'MobileHT', '36', 'INT', '36', 'Globals.MobileHT (FormMobileHT)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo1234ReadOnly', '0', 'BOOL', '0', '[NIVO4, Recepture] Globals.Nivo1234ReadOnly (DataNivo2, DataNivo3, DataNivo4 +4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'gdprpartner', '1', 'BOOL', '1', 'Globals.gdprpartner (DataPartnerji, DialogPartnerji)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'globalizvor', 'SIFRANTI', 'STRING', 'SIFRANTI', 'Globals.globalizvor (DataGdpr, FormOsebje, FormPartnerji)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'geslodolzina', '5', 'INT', '5', 'Globals.geslodolzina (FormSpremeniGeslo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'geslomix', '0', 'BOOL', '0', 'Globals.geslomix (FormSpremeniGeslo, FormOsebje, FormCitanjeOsebe +2)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'geslozgodovina', '0', 'BOOL', '0', 'Globals.geslozgodovina (FormSpremeniGeslo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'MicrosImport', '0', 'BOOL', '0', 'Globals.MicrosImport (MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Mobile', '1', 'BOOL', '1', 'Globals.Mobile (Sifranti.dpr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DefUrl', 'https://web.ros.si/ora/r16s/ros/service1.asmx', 'STRING', 'https://web.ros.si/ora/r16s/ros/service1.asmx', 'Globals.defurl (FormMobileWebPrinter, service1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ModelCenikIzvornoStrm', '0', 'INT', '0', 'Globals.ModelCenikIzvornoStrm (DialogCenikVr, DialogCenikVrVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'AliJeReceptura', '0', 'BOOL', '0', '[NIVO4] Globals.AliJeReceptura (DialogNivo4, DataNivo4, FormNivo4Novo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4KontoId_polniiz_Nivo2KontoIdP', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo4KontoId_polniiz_Nivo2KontoIdP (DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Lojalnost', '0', 'BOOL', '0', 'Globals.Lojalnost (MainSifranti, Sifranti.dpr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KonsignacijaNivo1', '98', 'INT', '98', 'Globals.KonsignacijaNivo1 (FormNivo1, FormNivo2, FormNivo3 +2)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KonsignacijaCenikKontrola', '1', 'BOOL', '1', 'Globals.KonsignacijaCenikKontrola (DialogCenikVr, DialogCenikGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FilterStrmZaCenike', 'STR_MESTO_ID > 100000', 'STRING', 'STR_MESTO_ID > 100000', 'dodamo v INI kot pogoj npr. str_mesto_id in (111,222,333) — Globals.FilterStrmZaCenike (FormStrmAll, FormCenikAktivni, FormStrmIsci)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'JedilniObrokiNicJeEna', '0', 'BOOL', '0', 'Globals.JedilniObrokiNicJeEna (DataJedilniVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'OsebjeFunkcijaSkupina', '98', 'INT', '98', 'Globals.OsebjeFunkcijaSkupina (FormOsebje, dataOsebje)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo2Konsignacija', '', 'STRING', '', '[NIVO4] Globals.Nivo2Konsignacija (DialogNivo4, FormNivo4Novo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'MetodaNIVO4STRMCENE', '0', 'BOOL', '0', 'Globals.MetodaNIVO4STRMCENE (FormNivo4Cene, DataNivo4Cene, DataJedilniVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'AiNivo4Central', '0', 'BOOL', '0', '[NIVO4] Globals.AiNivo4Central (DataNivo4, FormNivo4, MainSifranti +1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'AiNivo4CentralSql', 'AND STR_MESTO_ID=:Strm', 'STRING', 'AND STR_MESTO_ID=:Strm', '[NIVO4] default je '' and str_mesto_id=:strm'' .. lahko damo ''and str_mesto_id<=2'' ali pa '''' in dobimo samo po nivo4 — Globals.AiNivo4CentralSql (DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'pogojN1', '', 'STRING', '', '[NIVO4] Globals.pogojN1 (Sifranti.dpr, MainSifranti, DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'pogojN2', '', 'STRING', '', '[NIVO4] Globals.pogojN2 (Sifranti.dpr, DataNivo4, MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'pogojStrm', '', 'STRING', '', '[NIVO4, Recepture] Globals.pogojStrm (DataNivo4Cene, DataNivo4, DataNivo4LookUp +2)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'firma', '', 'STRING', '', '[Recepture] Globals.Firma (MainSifranti, FormReceptureNovo, DialogReceptGl +16)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4Strm', '0', 'INT', '0', '[NIVO4, Recepture] Globals.Nivo4Strm (MainSifranti, DataNivo4, DialogNivo4 +2)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'JedilniSTOdefault', '0', 'INT', '0', 'Globals.JedilniSTOdefault (DataJedilniVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'TrgovskoEXT', '0', 'BOOL', '0', 'marche — Globals.TrgovskoEXT (DialogCenikGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ADprijava', '0', 'BOOL', '0', 'Globals.ADprijava (Sifranti.dpr, MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ADnaziv', '', 'STRING', '', 'Globals.ADnaziv (FormCitanjeOsebeAD)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'PreveriGeslo', '0', 'BOOL', '0', 'Globals.PreveriGeslo (Sifranti.dpr, MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DefaultVeljavnostGesla', '42', 'INT', '42', 'Globals.DefaultVeljavnostGesla (dataOsebje, FormSpremeniGeslo, FormCitanjeOsebe +1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DefaultVeljavnostPIN', '60', 'INT', '60', 'Globals.DefaultVeljavnostPIN (dataOsebje)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DelezNabCene', '0', 'BOOL', '0', 'Globals.DelezNabCene (DataCenikVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ZacetnoStrmINI', '0', 'INT', '0', 'Globals.ZacetnoStrmINI (MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ModelIzvorStrm', '1', 'INT', '1', '1 - null, 2 - null+izjeme, 3 - vsi imajo strm — Globals.ModelIzvorStrm (DataCenikVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Terme3000pribitek', '0', 'BOOL', '0', 'Globals.Terme3000pribitek (DialogCenikGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4aAktiven', '0', 'BOOL', '0', 'Globals.Nivo4aAktiven (DialogNivo5, Sifranti.dpr, MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'AiNivo4Single', '0', 'BOOL', '0', '[NIVO4] Globals.AiNivo4Single (DialogNivo4, DataNivo4, FormNivo4Novo +1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'VrstaStevilcenjaDN', '1', 'INT', '1', 'Globals.VrstaStevilcenjaDN (DialogJedilniGl, DialogJedilniVr, DataDNGL)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DatumVeljavnostiBonov', '365', 'INT', '365', 'Globals.DatumVeljavnostiBonov (DataBoni)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ZakleniJedilneListe', '0', 'BOOL', '0', 'Globals.ZakleniJedilneListe (FormJedilniGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'BarKodaZniclami', '0', 'BOOL', '0', 'Globals.BarKodaZniclami (DataNivo5, FormNivo5, DialogNivo5)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KopiGisCenikStrm', '0', 'INT', '0', 'Globals.KopiGisCenikStrm (FormCenikGisHis)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KopiGisCenikID', '0', 'INT', '0', 'Globals.KopiGisCenikID (FormCenikGisHis)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KopiHisCenikStrm', '0', 'INT', '0', 'Globals.KopiHisCenikStrm (FormCenikGisHis)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo5samostojno', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo5samostojno (DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'StringPartnerNiVuporabi', '**', 'STRING', '**', 'Globals.StringPartnerNiVuporabi (DialogPartnerji, DataPartnerji)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'DeafultTezaKarte', '1', 'INT', '1', '[NIVO4] Globals.DeafultTezaKarte (FormNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ModelSAP', '0', 'BOOL', '0', 'Globals.ModelSAP (ReportPartnerji, DialogPartnerji, FormPartnerji)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ini_kriterij', '0', 'INT', '0', '[NIVO4] Globals.ini_kriterij (DataNivo4, DataStoritve)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FilterCenik', '(NIVO1_ID<>1 AND NIVO1_ID<>7 AND NIVO1_ID <> 6 AND NIVO1_ID <> 9 AND NIVO1_ID <> 20)', 'STRING', '(NIVO1_ID<>1 AND NIVO1_ID<>7 AND NIVO1_ID <> 6 AND NIVO1_ID <> 9 AND NIVO1_ID <> 20)', '[NIVO4] Globals.FilterCenik (FormPrenosNivo4, DataNivo4, DataNivo4LookUp +1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FilterNivo4zaNivo5', '(NIVO1_ID<>2)', 'STRING', '(NIVO1_ID<>2)', 'Globals.FilterNivo4zaNivo5 (DataNivo4LookUp)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FilterNivo4zaNarocila', '(NIVO1_ID<>2)', 'STRING', '(NIVO1_ID<>2)', 'Globals.FilterNivo4zaNarocila (DataNivo4LookUp)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'FilterNivo4zaNormative', '(NIVO1_ID<5)', 'STRING', '(NIVO1_ID<5)', 'Globals.FilterNivo4zaNormative (DataNivo4LookUp)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'servis', '0', 'BOOL', '0', '[NIVO4, Recepture] Globals.servis (DialogNivo4, DialogReceptGl, FormKlavzule +4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KronologdbName', 'GASTRO', 'STRING', 'GASTRO', 'Globals.KronologdbName (DataKronologija)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'TabelaAIKronolog', '', 'STRING', '', 'Globals.TabelaAIKronolog (DataKronologija)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'brisanjenivo4', '0', 'BOOL', '0', '[NIVO4] Globals.brisanjenivo4 (FormNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'editreceptura', '0', 'BOOL', '0', '[Recepture] Globals.editreceptura (MainSifranti, DialogReceptGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'editakciza', '0', 'BOOL', '0', '[NIVO4] Globals.editakciza (DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'jedilnipalace', '0', 'BOOL', '0', 'Globals.jedilnipalace (DialogJedilniGl, FormJedilniGl, ReportJedilni)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'ModelTabKrka', '0', 'BOOL', '0', '[NIVO4] forma krka za drugacne števce — Globals.ModelTabKrka (DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'MODELKRKA', '0', 'BOOL', '0', '[NIVO4, Recepture] Globals.ModelKrka (DataNivo4, DialogNivo4, FormReceptGl +6)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4jeNivo3', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo4jeNivo3 (DataNivo4, FormNivo4Novo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4izNivo3', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo4izNivo3 (DataNivo4, DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4izNivo2', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo4izNivo2 (DataNivo4, DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4izNivo1', '0', 'BOOL', '0', '[NIVO4] Globals.Nivo4izNivo1 (DataNivo4, DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'em_kg', '3', 'INT', '3', 'Globals.em_kg (ReportDietSestava, DataKalorijeZivilo)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'em_liter', '2', 'INT', '2', 'Globals.em_liter (DataKalorijeZivilo, ReportDietSestava)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'em_kos', '1', 'INT', '1', 'Globals.em_kos (DataKalorijeZivilo, ReportDietSestava)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'em_gram', '7', 'INT', '7', 'Globals.em_gram (DataKalorijeZivilo, ReportDietSestava)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'autonivo5', '0', 'BOOL', '0', '[NIVO4] Globals.autonivo5 (DataNivo4, DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo5vsi', '0', 'BOOL', '0', 'Globals.Nivo5vsi (FormNivo5)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'vpzacene', '(1)', 'STRING', '(1)', '[Recepture] Globals.vpzacene (DataReceptVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'VRSTACENE', 'N', 'STRING', 'N', '[Recepture] Z - TZALOGE, P-PREVZEMI, I-INVENTURA, C-CENIKI , N - iz nivo4 — Globals.VrstaCene (DataReceptVr, FormKalkulacije, FormSetupStrm +9)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'SKLADSTRM', '1', 'INT', '1', '[Recepture] Globals.SkladStrm (DataReceptVr, FormKalkulacije, FormPogojiJedilni +15)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Dietetika', '0', 'BOOL', '0', '[Recepture] Globals.Dietetika (DialogReceptGl, DialogJedilniGl, MainSifranti +2)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Delovninalogi', '0', 'BOOL', '0', 'Globals.DelovniNalogi (MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'CeneBrezStrm', '1', 'BOOL', '1', '[Recepture] Globals.GlobalCeneBrezStrm (DataReceptVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Stdnijedilni', '1', 'INT', '1', 'Globals.stdni (FormJedilniGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'stdninazaj', '7', 'INT', '7', 'Globals.stdninazaj (FormJedilniGl)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KalkManipulacija', '0', 'BOOL', '0', '[Recepture] Globals.KalkManipulacija (DialogReceptGl, DialogJedilniGl, FormKalkulacije)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'CenaNicJeVeljavna', '1', 'BOOL', '1', '[Recepture] Globals.CenaNicJeVeljavna (DataReceptVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'MODELSENDVIC', '0', 'BOOL', '0', '[NIVO4] Globals.modelSendvic (DataNivo4, FormNivo4, DialogNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'PrenosVStoritve', '0', 'BOOL', '0', '[NIVO4] Globals.PrenosVStoritve (DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Nivo4Receptura', '1', 'BOOL', '1', '[NIVO4, Recepture] Globals.Nivo4Receptura (DialogNivo4, FormNivo4Novo, DataNivo4 +1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'OBRATAINIVO4', '0', 'INT', '0', '[NIVO4] Globals.ObratAInivo4 (DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'PopraviAI', '1', 'BOOL', '1', '[NIVO4] Globals.PopraviAI (DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'NIVO1JEDILA', '2', 'INT', '2', '[NIVO4, Recepture] Globals.Nivo1jedila (FormNivo4, FormReceptGl, DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'OmejenCenikNivo4', '0', 'BOOL', '0', 'Globals.OmejenCenikNivo4 (MainSifranti, DialogCenikVr)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KalkulacijaStrmizCenika', '1', 'BOOL', '1', 'Globals.KalkulacijaStrmizCenika (FormKalkulacije)' FROM DUAL UNION ALL
    SELECT 'PRIORITETE', 'UPORABIM PRIORITETE', '0', 'BOOL', '0', 'Globals.PrioriteteDaNe (MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PRIORITETE', 'ŠTEVILKA PROJEKTA', '90', 'INT', '90', 'Globals.ProjektNo (MainSifranti, DataKronologija)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'AUTOPLU', '0', 'BOOL', '0', '[NIVO4] Globals.AUTOPLU (DialogNivo4, MainSifranti)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'TRGOVINA', '0', 'BOOL', '0', '[NIVO4] Globals.Trgovina (MainSifranti, DataNivo4LookUp, DataNivo4)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'KALKULACIJACENE', '1', 'BOOL', '1', '[Recepture] Globals.KalkulacijaCene (DialogReceptGl, FormJedilniGl, DialogJedilniGl +7)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'NIVO1TRGOVINA', '5', 'INT', '5', '[NIVO4] Globals.Nivo1Trgovina (DataNivo4LookUp, FormKalkulacije, DataNivo4 +1)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Številka tocilnega mesta', '0', 'INT', '0', '[Recepture] Globals.GostCenikStrm (FormKalkulacije, formCenikiEuroWizzard, DataCenikGl +13)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'Številka cenika', '0', 'INT', '0', '[Recepture] Globals.GostCenik (FormCenikReceptura, formCenikiEuroWizzard, DialogReceptGl +8)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'GASTRODANE', '1', 'BOOL', '1', '[NIVO4] Globals.GastroDaNe (ReportNormativSeznam, FormCenikPoNivo4, DataNivo4LookUp +3)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'TEKOCIOBRAT', '1', 'INT', '1', '[NIVO4, Recepture] Globals.TekociObrat (DialogCenikGl, FormStrmAll, FormSetupStrm +32)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'SkupinaPrometa', '10', 'INT', '10', 'Globals.SkupinaPrometa (DataVrstePrometa, MainSifranti, DialogVzorci)' FROM DUAL UNION ALL
    SELECT 'PARAMETRI', 'PISIDNEVNIK', '1', 'BOOL', '1', 'Zapisovanje poslovne kronologije v tabelo KRONOLOGIJA' FROM DUAL UNION ALL
    SELECT 'AD_WEB', 'AD_LDAP_URL', '', 'STRING', '', 'LDAP/LDAPS naslov AD strežnika (npr. ldaps://dc.firma.si:636)' FROM DUAL UNION ALL
    SELECT 'AD_WEB', 'AD_UPN_SUFFIX', '', 'STRING', '', 'UPN pripona za AD bind (npr. @firma.si)' FROM DUAL UNION ALL
    SELECT 'AD_WEB', 'AD_BASE_DN', '', 'STRING', '', 'Base DN za AD iskanje (opcijsko)' FROM DUAL UNION ALL
    SELECT 'AD_WEB', 'AD_TLS_REJECT_UNAUTH', '1', 'BOOL', '1', 'Strogo preverjanje AD TLS certifikata' FROM DUAL UNION ALL
    SELECT 'DIAGNOSTIKA', 'DEBUGLEVEL', '0', 'INT', '0', 'Stopnja kronologije: 0=osnovno, 1=UI/akcije/filtri, 2=polni SQL trace' FROM DUAL UNION ALL
    SELECT 'WEB', 'SESSION_TIMEOUT_MIN', '480', 'INT', '480', 'Potek neaktivne spletne seje v minutah' FROM DUAL
);

COMMIT;
