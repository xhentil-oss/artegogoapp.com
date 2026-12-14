-- ═══════════════════════════════════════════════════════════════
--  "Ushtrime për drenazh limfatik" hyn te ritmi ditor
--  14 dhjetor 2026
-- ═══════════════════════════════════════════════════════════════
--
--  VETËM te dreka, si i dymbëdhjeti.
--
--  ⚠️  HYRI PËR PAK EDHE TE MËNGJESI, DHE U HOQ PO ATË DITË.
--
--      Një meditim i vetëm nuk duhet të dalë dy herë në të njëjtën ditë.
--      Prandaj poshtë ka një `DELETE` për sllotin 'morning': po ta kesh
--      ekzekutuar versionin e parë të këtij skedari, ai e pastron; po të
--      mos e kesh ekzekutuar, nuk prek asgjë dhe thotë "0 rows affected".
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
--      Dreka bëhet 12 sa mëngjesi, dhe dy lista me gjatësi të njëjtë ecin
--      bashkë — pra i njëjti çift mëngjes–drekë kthehet më shpejt. Asnjë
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
--  1 — RRESHTI I DREKËS
-- ───────────────────────────────────────────────────────────────

INSERT INTO notification_pools (slot, meditation_id, `position`) VALUES
  ('noon', '3ad393d0-b1dd-4742-ad7c-b9e1501d4692', 12)
ON DUPLICATE KEY UPDATE `position` = VALUES(`position`);

-- Duhet "1 row affected".


-- Pastrimi i mëngjesit — "0 rows affected" nëse nuk u shtua kurrë aty.
DELETE FROM notification_pools
 WHERE slot = 'morning'
   AND meditation_id = '3ad393d0-b1dd-4742-ad7c-b9e1501d4692';


-- ───────────────────────────────────────────────────────────────
--  2 — KONTROLLET
-- ───────────────────────────────────────────────────────────────

--  a) Mëngjesi. Duhen 12 rreshta, 1–12 pa boshllëk, PA ushtrimet.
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
--  Bashkë me të duhet edhe heqja e rreshtit te
--  `src/data/dailyRhythmOrder.js` dhe një zip i ri i faqes.
