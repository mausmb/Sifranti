-- ============================================================================
-- 02_seed_ai_sifrantiini_oracle.sql
-- Idempotentno vstavljanje AI in Gemini Live parametrov v SIFRANTIINI (Oracle)
-- Kodna tabela: EE8MSWIN1250 (brez UTF-8 BOM)
-- ============================================================================
DECLARE
  PROCEDURE upsert_ini(p_sek VARCHAR2, p_klj VARCHAR2, p_val VARCHAR2, p_tip VARCHAR2, p_opis VARCHAR2) IS
    v_cnt NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_cnt FROM SIFRANTIINI
     WHERE SETUP_ID = 0 AND UPPER(SEKCIJA) = UPPER(p_sek) AND UPPER(KLJUC) = UPPER(p_klj);
    IF v_cnt = 0 THEN
      INSERT INTO SIFRANTIINI (ID, SETUP_ID, SEKCIJA, KLJUC, VREDNOST, TIP, PRIVZETO, OPIS)
      VALUES (SEQ_SIFRANTIINI_ID.NEXTVAL, 0, p_sek, p_klj, p_val, p_tip, p_val, p_opis);
    END IF;
  END;
BEGIN
  upsert_ini('WEB', 'CHATBOT_PANEL_ENABLED', '1', 'BOOL', 'Prikaz rezerviranega desnega predala za AI pomoènika');
  upsert_ini('AI', 'SIFRANTI_AI_ENABLED', '1', 'BOOL', 'Vklop AI pomoènika v aplikaciji ROS Šifranti');
  upsert_ini('AI', 'AI_GEMINI_MODEL', '', 'STRING', 'Osnovni Gemini model za klepet in VAD prepis (prazno = iz .env ali gemini-3.8-flash)');
  upsert_ini('AI', 'AI_LIVE_ENABLED', '1', 'BOOL', 'Vklop Gemini Live dvosmernega mikrofona (0 = izklop Live, uporabi VAD/push)');
  upsert_ini('AI', 'AI_GEMINI_LIVE_MODEL', '', 'STRING', 'Model za Gemini Live mikrofon (prazno = iz config/.env ali gemini-4-live)');
  upsert_ini('AI', 'AI_LIVE_AUDIO_MODE', '', 'STRING', 'Naèin zajema zvoka za mikrofon: live_ws | vad | push (prazno = live_ws s fallbackom na vad)');
  upsert_ini('AI', 'AI_LIVE_AUDIO_OUTPUT', '0', 'BOOL', 'Vklop glasovnega odgovora Gemini Live (0 = tihi naèin privzeto, 1 = zvoèni odgovor)');
  upsert_ini('AI', 'AI_LIVE_PROACTIVE_AUDIO', '0', 'BOOL', 'Proactive Audio v Gemini Live (v1alpha; privzeto 0 za stabilen v1beta)');
  upsert_ini('AI', 'AI_VAD_SILENCE_MS', '0', 'INT', 'Dolžina tišine v ms za konec stavka v VAD naèinu (0 = privzeto 1100 ms)');
  COMMIT;
END;
/