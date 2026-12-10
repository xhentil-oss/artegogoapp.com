-- ═══════════════════════════════════════════════════════════════
--  126 · SERITË E KURUARA ("Meditime të kuruara")
-- ═══════════════════════════════════════════════════════════════
--
--  Deri tani seria "Meditim për gjumë" ishte e shkruar me dorë te
--  `src/data/catalog.js`: për ta ndryshuar duhej prekur kodi, rindërtuar
--  faqja dhe ngarkuar zip-i. Këtu seritë marrin një vend të përbashkët, dhe
--  paneli i admin-it i krijon vetë — i sheh çdo përdorues, pa AAB të ri.
--
--  ⚠️  ZËRAT RUHEN ME ID MEDITIMI, JO ME TITULL.
--
--      Te kodi ruheshin tituj, sepse lista jetonte jashtë databazës dhe
--      id-të e serverit nuk njiheshin. Këtu seria dhe meditimi rrinë në të
--      njëjtën databazë, ndaj çelësi i huaj është e vërteta: një meditim i
--      riemërtuar e mban vendin te seria, dhe një i fshirë del vetë prej saj
--      (`ON DELETE CASCADE`) në vend që të linte një zë fantazmë.
--
--  ⚠️  RENDI RUHET, SEPSE ËSHTË PËRMBAJTJE.
--      Meditimet luhen njëri pas tjetrit pikërisht sipas `position`; një seri
--      e radhitur ndryshe është një seancë tjetër.
--
--  SI RRJEDHET: phpMyAdmin → databaza → Import → ky skedar → Go.
--  Pas tij duhet edhe ringarkimi i `api/` dhe një Restart Node, sepse vjen
--  me rrugë të reja (`api/src/routes/series.js`).
-- ═══════════════════════════════════════════════════════════════

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS curated_series (
  id            CHAR(36)     NOT NULL DEFAULT (UUID()),
  title         VARCHAR(160) NOT NULL,
  /* `intent` i aplikacionit (calm, sleep, heart…): jep gradientin e kartelës
     dhe kategorinë ku bie prekja kur katalogu ende nuk është lexuar. */
  intent        VARCHAR(32)  NOT NULL DEFAULT 'calm',
  /* Rruga e kopertinës, p.sh. `/kopertina/meditim-per-gjume.jpeg`. NULL →
     kartela vizaton gradientin e qëllimit, kurrë një figurë të thyer. */
  cover_url     VARCHAR(400) NULL,
  display_order INT          NOT NULL DEFAULT 0,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                             ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_seri_rendi (display_order, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS curated_series_items (
  series_id     CHAR(36) NOT NULL,
  meditation_id CHAR(36) NOT NULL,
  position      INT      NOT NULL,
  /*
   * Çelësi primar është (seria, pozicioni), jo (seria, meditimi): i njëjti
   * meditim mund të përsëritet brenda një seance — hapje dhe mbyllje me të
   * njëjtën frymëmarrje është zgjedhje redaksionale, jo gabim.
   */
  PRIMARY KEY (series_id, position),
  KEY idx_seri_meditimi (meditation_id),
  CONSTRAINT fk_seri_item_seria FOREIGN KEY (series_id)
    REFERENCES curated_series (id) ON DELETE CASCADE,
  CONSTRAINT fk_seri_item_meditimi FOREIGN KEY (meditation_id)
    REFERENCES meditations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*
 * Seria që aplikacioni tregonte tashmë, tani si rreshta të vërtetë.
 *
 * `WHERE NOT EXISTS` mbi titullin: skedari mund të rrjedhë dy herë pa krijuar
 * dublikatë dhe pa prishur ndryshimet që paneli ka bërë ndërkohë.
 */
INSERT INTO curated_series (id, title, intent, cover_url, display_order)
SELECT '9f2c7a10-6d4b-4a1e-9c33-5e8b7a0d2f41',
       'Meditim për gjumë', 'sleep', '/kopertina/meditim-per-gjume.jpeg', 1
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM curated_series WHERE title = 'Meditim për gjumë');

/*
 * Të katër meditimet e saj, sipas radhës së dikurshme te `data/catalog.js`.
 *
 * Lidhja bëhet me titull VETËM KËTU, një herë, sepse kjo është pikërisht
 * nyja ku lista e vjetër prej titujsh përkthehet në id. Nëse një titull nuk
 * gjendet — p.sh. meditimi është riemërtuar te databaza — ai zë thjesht nuk
 * shtohet, dhe seria del më e shkurtër në vend që importi të dështojë.
 * Kontrolloje me `SELECT` në fund.
 *
 * ⚠️  Mbrojtja nga rrjedhja e dyfishtë rri te një tabelë e nxjerrë me
 *     `COUNT(*)`, JO te një `WHERE NOT EXISTS` i drejtpërdrejtë.
 *
 *     Një `NOT EXISTS` mbi tabelën ku po shkruhet rivlerësohet rresht pas
 *     rreshti, dhe pas të parit do të shihte atë që sapo u shtua: do të
 *     hynte vetëm meditimi i parë dhe tre të tjerët do të hiqeshin në
 *     heshtje. Agregati e detyron MySQL-në ta materializojë kushtin një herë,
 *     para se të nisë shkrimi.
 */
INSERT INTO curated_series_items (series_id, meditation_id, position)
SELECT '9f2c7a10-6d4b-4a1e-9c33-5e8b7a0d2f41', m.id, t.pos
  FROM (
    SELECT 1 AS pos, 'Frymëmarrje ritmike 4x7x8 para gjumit për qetësim' AS titulli
    UNION ALL SELECT 2, 'Rikthe energjinë'
    UNION ALL SELECT 3, 'Aktivizo dhembshurinë'
    UNION ALL SELECT 4, 'Fli shpejt'
  ) AS t
  JOIN meditations m ON m.title = t.titulli
  JOIN (
    SELECT COUNT(*) AS n FROM curated_series_items
     WHERE series_id = '9f2c7a10-6d4b-4a1e-9c33-5e8b7a0d2f41'
  ) AS g ON g.n = 0;

/* ── Provat ───────────────────────────────────────────────────── */
/* Pritet 1 rresht. */
SELECT id, title, intent, cover_url FROM curated_series;

/* Priten 4 rreshta, me pozicionet 1..4 dhe titujt e plotë. */
SELECT i.position, m.title, ROUND(m.duration_sec / 60) AS minuta
  FROM curated_series_items i
  JOIN meditations m ON m.id = i.meditation_id
 WHERE i.series_id = '9f2c7a10-6d4b-4a1e-9c33-5e8b7a0d2f41'
 ORDER BY i.position;
