-- ═══════════════════════════════════════════════════════════════
--  "Pulso në bollëk" — meditim i ri
--  9 dhjetor 2026
-- ═══════════════════════════════════════════════════════════════
--
--  Te "Meditime riprogramimi" → "Ndiej bollëkun", dhe te hapi i darkës
--  i ritmit ditor.
--
--  ✓  SHTIM, JO ZËVENDËSIM. Krijohet një rresht i ri; asnjë meditim
--     ekzistues nuk preket. Riprogramimi kalon nga 2 në 3 meditime të
--     dukshme, kategoria "Ndiej bollëkun" nga 3 në 4, dhe katalogu i
--     botuar nga 69 në 70. (Numrat u matën nga jashtë sot:
--     `/api/content/meditations?limit=100` → `total: 69`.)
--
--  ⚠️  `id` SHKRUHET ME DORË KËTU — ndryshe nga `49_vizualizim_per_bollek.sql`.
--
--      Arsyeja është `src/data/dailyRhythmOrder.js`: lista e darkës te
--      aplikacioni e kërkon meditimin pikërisht me `id`, dhe ai skedar
--      shkruhet para se SQL-ja të ekzekutohet. Me `DEFAULT (UUID())`
--      identifikuesi do të njihej vetëm pasi ta kishim rrotulluar këtë
--      skedar — pra do të duheshin dy ndërtime faqeje në vend të një.
--
--      Rrjeta mbetet: `gjejZerin()` e gjen zërin edhe me titull nëse
--      identifikuesi nuk përputhet. Pra as një gabim shtypi nuk e zbraz
--      hapin e darkës.
--
--  ⚠️  DY SKEDARË DUHEN NGARKUAR PARA (ose pas) KËSAJ:
--
--        public_html/meditime/meditime-riprogramimi/pulso-ne-bollek.mp3
--        public_html/kopertina/pulso-ne-bollek.jpeg
--
--      Të dy emrat janë slug — pa hapësira, pa shkronja të mëdha, pa "ë".
--      Skedarët origjinalë quhen "Pulso ne bollek2.mp3" dhe
--      "pulso ne bollek.jpeg"; të riemërtuarit ndodhen te dosja e
--      ngarkimeve. Provuar sot: të dyja adresat kthejnë 404, ndërsa
--      dosjet amë kthejnë 200 — pra vendi është i saktë, mungon vetëm
--      skedari.
--
--  ⚠️  KOHËZGJATJA ËSHTË E MATUR, JO E HAMENDËSUAR.
--      15 993 korniza × 1152 mostra ÷ 48 000 Hz = 383,83 s → 384.
--      Një rrymë e vetme `mp3`, 192 kbps, 48 kHz, stereo, pa rrymë video.
--      Karta do të shkruajë "6 min".
--
--  ⚠️  NËN-GRUPI ËSHTË I RI: "Bollëku".
--
--      Te "Meditime riprogramimi" nuk kishte nën-grup bollëku për t'u
--      rimarrë — ka vetëm "Emocione", "Vetëbesimi" dhe "Sfidat". Një nga
--      ata do ta lidhte këtë meditim me çelësin e caktimit të tjetrit
--      (`subKey(teknika, nën-grupi)` te paneli i admin-it): një ndryshim
--      i vetëm aty do ta zhvendoste edhe këtë meditim nga "Ndiej bollëkun"
--      pa e kërkuar askush. Një nën-grup i vetin e mban të pavarur.
--
--      Nën-grupi NUK shihet te ekrani — dosjet grupohen sipas kategorisë
--      dhe teknikës, jo sipas tij.
--
--  ✓  `is_premium = 1`, si të gjitha të tjerat. Shih `mysql/12_no_free.sql`.
--
--  ✓  NUK PREKET NGA `65_fshehja_e_vendmbajtesve.sql` — ka kopertinë dhe zë
--     të vërtetë që ditën e parë.
--
--  ⚠️  PËRFITIMET (`benefits`) MBETEN BOSH. Klientja dërgoi përshkrimin, jo
--      listën me ✓. Pa to, fletja bie te lista e përgjithshme e qëllimit
--      "bollëk" (`domain/benefits.js`) — e njëjta që shihet sot te meditimet
--      pa përfitime të vetat. Poshtë ka një bllok gati, nëse i pëlqejnë.
--
--  ⚠️  DUHET EDHE ZIP I FAQES. Ky është nga rastet e rralla ku vetëm SQL-ja
--      nuk mjafton: `src/data/dailyRhythmOrder.js` ndryshoi, ndaj hapi i
--      darkës e njeh këtë meditim vetëm pas ndërtimit të ri.
--      Pa Restart Node-i.
--
--  I sigurt për t'u ekzekutuar dy herë: `NOT EXISTS` mbi `id` e ndal
--  dyfishimin, dhe pool-i përdor `ON DUPLICATE KEY UPDATE`.

SET NAMES utf8mb4;


-- ───────────────────────────────────────────────────────────────
--  1 — MEDITIMI
-- ───────────────────────────────────────────────────────────────

INSERT INTO meditations
  (id, title, subgroup, technique_id, category_id, narrator,
   duration_sec, audio_url, video_url, cover_url,
   description, benefits, is_premium, is_block, published_at)
SELECT '361914df-d8ea-4f94-87d9-f53bb7ab618d',
       'Pulso në bollëk',
       'Bollëku',
       tec.id,
       cat.id,
       'Arte Gogo',
       384,
       'meditime/meditime-riprogramimi/pulso-ne-bollek.mp3',
       NULL,
       '/kopertina/pulso-ne-bollek.jpeg',
       CONCAT(
         'Pulso të gjithë trupin në ndjesinë e bollëkut, me pranim dhe dashuri për një jetë të mbushur me mundësi dhe mrekulli.',
         '\n\n', 'Pulso me paqe dhe lehtësim, duke e riprogramuar trupin me ndjesinë e falënderimit, lumturisë dhe mrekullisë së të jetuarit në bollëk.',
         '\n\n', 'Ky meditim të ndihmon të çlirohesh nga bllokimet emocionale, frika e mungesës dhe modelet e sjelljeve vetësabotuese. Stërvit sistemin nervor të ndihet i sigurt në bollëk, duke krijuar hapësirë për të marrë vendime në favor të tij, për të hapur dyer të reja, për të dalluar mundësi të reja dhe për ta lejuar, ruajtur e shtuar bollëkun në jetën tënde.',
         '\n\n', 'Mos prit që bollëku të vijë për ta ndier atë. Fillo ta përjetosh brenda teje, pikërisht tani.',
         '\n\n', 'Pulso në bollëk. Mendo në bollëk. Ndiej në bollëk. Jeto në bollëk.'
       ),
       NULL,
       1, 0, NOW()
  FROM techniques tec
  JOIN categories cat ON cat.slug = 'bolleku'
 WHERE tec.slug = 'meditime-riprogramimi'
   AND NOT EXISTS (
     SELECT 1 FROM meditations m
      WHERE m.id = '361914df-d8ea-4f94-87d9-f53bb7ab618d'
   );

-- Duhet "1 row affected".


-- ───────────────────────────────────────────────────────────────
--  2 — HAPI I DARKËS TE RITMI DITOR
-- ───────────────────────────────────────────────────────────────
--
--  Pozicioni 13 — i fundit i listës së darkës, pas "Fli shpejt".
--  Lista e serverit dhe ajo e aplikacionit duhet të kenë të NJËJTËN
--  radhë; shih `src/data/dailyRhythmOrder.js`, ku u shtua i trembëdhjeti.
--  Po të ndryshonte vetëm njëra, njoftimi i darkës do të premtonte një
--  meditim dhe kartela do të hapte një tjetër — pikërisht gabimi që
--  `122_ritmi_njoftimet.sql` e mbylli më 20 nëntor.

INSERT INTO notification_pools (slot, meditation_id, `position`) VALUES
  ('evening', '361914df-d8ea-4f94-87d9-f53bb7ab618d', 13)
ON DUPLICATE KEY UPDATE `position` = VALUES(`position`);

-- Duhet "1 row affected".


-- ───────────────────────────────────────────────────────────────
--  3 — KONTROLLET
-- ───────────────────────────────────────────────────────────────

--  a) Vetë meditimi. Një rresht, me 384, të dy rrugët dhe pesë paragrafët.
SELECT m.id, m.title, m.subgroup, m.duration_sec, m.audio_url, m.cover_url,
       t.name AS teknika, c.name AS kategoria, m.published_at
  FROM meditations m
  JOIN techniques t ON t.id = m.technique_id
  JOIN categories c ON c.id = m.category_id
 WHERE m.id = '361914df-d8ea-4f94-87d9-f53bb7ab618d';


--  b) Kategoria "Ndiej bollëkun". Duhen 4 rreshta.
SELECT m.title, t.name AS teknika, m.duration_sec, m.cover_url
  FROM meditations m
  JOIN categories c ON c.id = m.category_id
  LEFT JOIN techniques t ON t.id = m.technique_id
 WHERE c.slug = 'bolleku'
   AND m.published_at IS NOT NULL
   AND m.is_block = 0
 ORDER BY m.title;


--  c) Praktika "Meditime riprogramimi". Duhen 3 rreshta.
SELECT m.title, m.subgroup, c.name AS kategoria, m.duration_sec
  FROM meditations m
  JOIN techniques t ON t.id = m.technique_id
  LEFT JOIN categories c ON c.id = m.category_id
 WHERE t.slug = 'meditime-riprogramimi'
   AND m.published_at IS NOT NULL
   AND m.is_block = 0
 ORDER BY m.title;


--  d) Lista e darkës. Duhen 13 rreshta, 1–13 pa boshllëk,
--     me "Pulso në bollëk" të fundit.
SELECT p.`position`, m.title
  FROM notification_pools p
  JOIN meditations m ON m.id = p.meditation_id
 WHERE p.slot = 'evening'
 ORDER BY p.`position`;


-- ═══════════════════════════════════════════════════════════════
--  PËRFITIMET — BLLOK I GATSHËM, NËSE I DO
-- ═══════════════════════════════════════════════════════════════
--  Të tria rreshtat janë marrë nga paragrafi i tretë i vetë përshkrimit,
--  pa shtuar asgjë që klientja nuk e shkroi. Hiq dy vijat para UPDATE-it.
--
--      UPDATE meditations
--         SET benefits = CONCAT(
--               'Çlirim nga bllokimet emocionale dhe frika e mungesës',
--               '\n', 'Sistem nervor që ndihet i sigurt në bollëk',
--               '\n', 'Hapësirë për vendime, dyer dhe mundësi të reja'
--             )
--       WHERE id = '361914df-d8ea-4f94-87d9-f53bb7ab618d';


-- ═══════════════════════════════════════════════════════════════
--  SI TA HEQËSH, NËSE DO
-- ═══════════════════════════════════════════════════════════════
--  Fshirja e rreshtit e heq vetvetiu edhe nga pool-i i darkës
--  (`ON DELETE CASCADE` te `fk_pool_meditation`).
--
--      DELETE FROM meditations
--       WHERE id = '361914df-d8ea-4f94-87d9-f53bb7ab618d';
--
--  Ose, për ta fshehur pa e fshirë:
--      UPDATE meditations SET published_at = NULL
--       WHERE id = '361914df-d8ea-4f94-87d9-f53bb7ab618d';
