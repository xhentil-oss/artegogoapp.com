-- ═══════════════════════════════════════════════════════════════
--  KODET E DHURATAVE — ditë të lira, të caktuara nga paneli
--
--  Fushata e dhjetorit 2026 (`campaign = 'dhjetor2026'`) kishte një rregull të
--  vetëm, të shkruar te kodi: kushdo që e shlyente një kod merrte akses deri
--  më 5 janar 2027, pavarësisht ditës. Kjo ishte e drejtë për një fushatë të
--  vetme me një afat të vetëm, dhe NUK PREKET nga ky migrim.
--
--  Kërkesa e re (11 dhjetor 2026): klientja do të japë kode që hapin një numër
--  ditësh — 30 për njërin, 40 për tjetrin — dhe secili kod të ketë edhe një
--  afat brenda të cilit duhet aktivizuar. Një rregull i tillë nuk rri dot te
--  kodi i serverit: ndryshon për çdo kod, dhe vendoset nga ajo, jo nga ne.
--
--  Prandaj kalon te rreshti:
--
--    `days`        sa ditë akses jep ky kod, duke nisur nga çasti i shlyerjes
--    `activate_by` deri kur mund të shlyhet (NULL = pa afat)
--
--  ⚠️  `days IS NULL` DO TË THOTË "KOD I PAVLEFSHËM ENDE".
--
--      Kështu rrinë të 300 kodet e dhjetorit pas këtij migrimi — dhe pikërisht
--      kjo i mban të pacenuara: serveri sheh `campaign = 'dhjetor2026'` dhe
--      ndjek rregullin e vjetër, pa i parë fare këto dy kolona.
--
--      Për kodet e reja, NULL do të thotë që klientja nuk ka vendosur ende sa
--      ditë jep kodi. Shlyerja refuzohet derisa ta vendosë. Kjo është zgjedhje:
--      një kod që hyn me një vlerë të parazgjedhur do të ishte një kod që jep
--      diçka pa e ditur askush sa.
--
--  ⚠️  KODET VETË NUK JANË KËTU DHE NUK DO TË JENË KURRË.
--
--      Depoja është publike. Kodet shkruhen nga paneli — Admin → "Kodet" —
--      dhe përfundojnë vetëm te databaza.
--
--  I sigurt për t'u ri-ekzekutuar vetëm një herë: `ADD COLUMN` nuk ka
--  `IF NOT EXISTS` te MySQL 5.7. Nëse kthen "Duplicate column name", kjo do të
--  thotë se migrimi ka rrotulluar tashmë — asgjë për të ndrequr.
-- ═══════════════════════════════════════════════════════════════

SET NAMES utf8mb4;

ALTER TABLE promo_codes
  ADD COLUMN `days`      SMALLINT UNSIGNED NULL AFTER campaign,
  ADD COLUMN activate_by DATETIME          NULL AFTER `days`;

/* Lista e panelit radhitet me të rejat sipër, dhe filtrohet sipas fushatës. */
ALTER TABLE promo_codes
  ADD KEY idx_promo_fushata_krijimi (campaign, created_at);

/* Kontrolli: `dhjetori` duhet 300 dhe `dhuratat` 0 — kodet e reja hyjnë nga
   paneli, jo nga kjo dosje. */
SELECT
  (SELECT COUNT(*) FROM promo_codes WHERE campaign = 'dhjetor2026') AS dhjetori,
  (SELECT COUNT(*) FROM promo_codes WHERE campaign = 'dhurata')     AS dhuratat;
