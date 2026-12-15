-- ══════════════════════════════════════════════════════════════
--  PA KYÇJE PAJISJEJE PËR LLOGARITË E TESTIMIT
--
--  Rregulli "një llogari — një pajisje" (`api/src/auth.js`) shkruan një
--  `session_id` të ri në çdo hyrje dhe e vret token-in e pajisjes së
--  mëparshme. Mbron abonimin nga ndarja, dhe e bën mirë.
--
--  Gjatë testimit kthehet kundër nesh. Kush provon njëkohësisht te telefoni
--  dhe te `app.drartegogo.com` e nxjerr veten jashtë sa herë kalon nga njëra
--  te tjetra: të gjitha kërkesat `/api/me/*` kthejnë 401 në çast, llogaria
--  zbrazet, dhe meditimi që po luante ndalon.
--
--  ⚠️  VETËM PËR LLOGARITË E TESTIMIT. Një `skip_session_lock = 1` i dhënë
--      pa dallim do të thoshte që një abonim i vetëm mund të ndahet pa kufi.
--
--  ⚠️  EMAIL-AT NUK SHKRUHEN KËTU. Kjo depo është publike. Zëvendësoji të
--      dy vendmbajtësit poshtë te phpMyAdmin, para se ta ekzekutosh, dhe
--      mos e ruaj skedarin me adresat brenda.
-- ══════════════════════════════════════════════════════════════

UPDATE users
   SET skip_session_lock = 1
 WHERE email IN ('EMAIL_I_TESTUESES', 'EMAIL_I_KLIENTES');

-- Kontroll: duhet të kthejë rreshtat e prekur, me 1 te kolona e fundit.
SELECT id, email, skip_session_lock
  FROM users
 WHERE skip_session_lock = 1;

-- Për ta hequr më vonë (kur testimi të mbarojë):
--   UPDATE users SET skip_session_lock = 0 WHERE email IN ('…', '…');
