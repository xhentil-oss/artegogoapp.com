-- ═══════════════════════════════════════════════════════════════
--  "Ushtrime për drenazh limfatik" hyn te ritmi ditor
--  14 dhjetor 2026
-- ═══════════════════════════════════════════════════════════════
--
--  Te DY listat: mëngjesi si i trembëdhjeti, dreka si i dymbëdhjeti.
--  Kërkesë e klientes — janë dhjetë minuta lëvizjeje, po aq të përdorshme
--  kur zgjohesh sa kur ngrihesh nga karrigia në mesditë.
--
--  ⚠️  I NJËJTI MEDITIM NË DY SLLOTE ËSHTË I LEJUAR.
--
--      Çelësi i `notification_pools` është (slot, meditation_id), jo vetëm
--      meditimi. Pra dy rreshta rrinë pa u përplasur, dhe fshirja e
--      meditimit i heq të dy (`ON DELETE CASCADE`).
--
--  ⚠️  RADHA E SERVERIT DHE E APLIKACIONIT DUHET TË JENË E NJËJTA.
--
--      Serveri zgjedh me `ORDER BY position`, aplikacioni me renditjen e
--      `src/data/dailyRhythmOrder.js`. Po të ndryshojë vetëm njëra anë,
--      njoftimi premton një meditim dhe kartela hap një tjetër — defekti
--      që `122_ritmi_njoftimet.sql` e mbylli më 20 nëntor. Prandaj poshtë
--      ka një kontroll që i nxjerr të dyja listat të plota.
--
--  ⚠️  ÇIKLI I TRIOS SHKURTOHET: nga 1 716 ditë në 156.
--
--      Mëngjesi bëhet 13 sa darka, dhe dy lista me gjatësi të njëjtë ecin
--      bashkë — pra i njëjti çift mëngjes–darkë kthehet më shpejt. Asnjë
--      meditim nuk humbet për këtë: secila listë i kalon të gjithë zërat e
--      vet njësoj, një për ditë.
--
--  ⚠️  DUHET EDHE ZIP I FAQES. `dailyRhythmOrder.js` ndryshoi, ndaj kartela
--      e ritmit e njeh këtë meditim vetëm pas ndërtimit të ri.
--      Pa Restart Node-i.
--
--  I sigurt për t'u ekzekutuar dy herë: `ON DUPLICATE KEY UPDATE`.

SET NAMES utf8mb4;


-- ───────────────────────────────────────────────────────────────
--  1 — DY RRESHTAT
-- ───────────────────────────────────────────────────────────────

INSERT INTO notification_pools (slot, meditation_id, `position`) VALUES
  ('morning', '3ad393d0-b1dd-4742-ad7c-b9e1501d4692', 13),
  ('noon',    '3ad393d0-b1dd-4742-ad7c-b9e1501d4692', 12)
ON DUPLICATE KEY UPDATE `position` = VALUES(`position`);

-- Duhet "2 rows affected".


-- ───────────────────────────────────────────────────────────────
--  2 — KONTROLLET
-- ───────────────────────────────────────────────────────────────

--  a) Mëngjesi. Duhen 13 rreshta, 1–13 pa boshllëk, me ushtrimet të fundit.
SELECT p.`position`, m.title
  FROM notification_pools p
  JOIN meditations m ON m.id = p.meditation_id
 WHERE p.slot = 'morning'
 ORDER BY p.`position`;


--  b) Dreka. Duhen 12 rreshta, 1–12 pa boshllëk, me ushtrimet të fundit.
SELECT p.`position`, m.title
  FROM notification_pools p
  JOIN meditations m ON m.id = p.meditation_id
 WHERE p.slot = 'noon'
 ORDER BY p.`position`;


--  c) Darka nuk u prek. Duhen 13 rreshta, me "Pulso në bollëk" të fundit.
SELECT p.`position`, m.title
  FROM notification_pools p
  JOIN meditations m ON m.id = p.meditation_id
 WHERE p.slot = 'evening'
 ORDER BY p.`position`;


-- ═══════════════════════════════════════════════════════════════
--  SI TA KTHESH, NËSE DO
-- ═══════════════════════════════════════════════════════════════
--      DELETE FROM notification_pools
--       WHERE meditation_id = '3ad393d0-b1dd-4742-ad7c-b9e1501d4692';
--
--  Bashkë me të duhet edhe heqja e dy rreshtave te
--  `src/data/dailyRhythmOrder.js` dhe një zip i ri i faqes.
