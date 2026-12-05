-- ============================================================================
-- 02b_seed_ai_sifrantiini_mssql.sql
-- Idempotentno vstavljanje AI in Gemini Live parametrov v SIFRANTIINI (MS SQL)
-- ============================================================================
DECLARE @rows TABLE (SEKCIJA VARCHAR(64), KLJUC VARCHAR(100), VREDNOST VARCHAR(1000), TIP VARCHAR(20), OPIS VARCHAR(500));
INSERT INTO @rows VALUES
  ('WEB', 'CHATBOT_PANEL_ENABLED', '1', 'BOOL', 'Prikaz rezerviranega desnega predala za AI pomoènika'),
  ('AI', 'SIFRANTI_AI_ENABLED', '1', 'BOOL', 'Vklop AI pomoènika v aplikaciji ROS Šifranti'),
  ('AI', 'AI_GEMINI_MODEL', '', 'STRING', 'Osnovni Gemini model za klepet in VAD prepis (prazno = iz .env ali gemini-3.8-flash)'),
  ('AI', 'AI_LIVE_ENABLED', '1', 'BOOL', 'Vklop Gemini Live dvosmernega mikrofona (0 = izklop Live, uporabi VAD/push)'),
  ('AI', 'AI_GEMINI_LIVE_MODEL', '', 'STRING', 'Model za Gemini Live mikrofon (prazno = iz config/.env ali gemini-4-live)'),
  ('AI', 'AI_LIVE_AUDIO_MODE', '', 'STRING', 'Naèin zajema zvoka za mikrofon: live_ws | vad | push (prazno = live_ws s fallbackom na vad)'),
  ('AI', 'AI_LIVE_AUDIO_OUTPUT', '0', 'BOOL', 'Vklop glasovnega odgovora Gemini Live (0 = tihi naèin privzeto, 1 = zvoèni odgovor)'),
  ('AI', 'AI_LIVE_PROACTIVE_AUDIO', '0', 'BOOL', 'Proactive Audio v Gemini Live (v1alpha; privzeto 0 za stabilen v1beta)'),
  ('AI', 'AI_VAD_SILENCE_MS', '0', 'INT', 'Dolžina tišine v ms za konec stavka v VAD naèinu (0 = privzeto 1100 ms)');

INSERT INTO dbo.SIFRANTIINI (ID, SETUP_ID, SEKCIJA, KLJUC, VREDNOST, TIP, PRIVZETO, OPIS)
SELECT NEXT VALUE FOR dbo.SEQ_SIFRANTIINI_ID, 0, r.SEKCIJA, r.KLJUC, r.VREDNOST, r.TIP, r.VREDNOST, r.OPIS
FROM @rows r
WHERE NOT EXISTS (
  SELECT 1 FROM dbo.SIFRANTIINI f
  WHERE f.SETUP_ID = 0 AND UPPER(f.SEKCIJA) = UPPER(r.SEKCIJA) AND UPPER(f.KLJUC) = UPPER(r.KLJUC)
);
GO