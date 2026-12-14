-- ═══════════════════════════════════════════════════════════════
--  "Ushtrime për drenazh limfatik" — meditim i ri, me figurë
--  14 dhjetor 2026
-- ═══════════════════════════════════════════════════════════════
--
--  Te "Teknika Somatike" → "Energji e lartë".
--
--  ✓  SHTIM, JO ZËVENDËSIM. Krijohet një rresht i ri; asnjë meditim
--     ekzistues nuk preket. Kategoria "Energji e lartë" kalon nga 2 në 3
--     meditime, dhe brenda saj shfaqet një grup i tretë: "Teknika
--     Somatike", pas "Meditime për Trupin" dhe "Vizualizim".
--
--  ⚠️  KY ËSHTË MEDITIM ME FIGURË, I TRETI I APLIKACIONIT.
--
--      Shkon te `video_url`. Rruga zgjidhet te `api/src/routes/audio.js`:
--
--          const path = row.video_url || row.audio_url;
--
--      Kolona `video_url` ekziston që më 10 nëntor (`43_video_meditimi.sql`),
--      ndaj këtu nuk duhet as ALTER, as ngarkim te `artegogo-api`, as
--      Restart Node-i.
--
--  ⚠️  `audio_url` MBAN TË NJËJTIN SKEDAR, JO NJË MP3 QË S'EKZISTON.
--
--      Kufizimi `chk_med_published` kërkon që çdo rresht i botuar ta ketë
--      `audio_url` jo-NULL. Te "EFT për ankthin" aty mbeti rruga e vjetër
--      e një mp3-je që nuk ngarkohet kurrë; këtu, meqë rreshti është i ri,
--      vendoset vetë videoja. Nuk lexohet asnjëherë sa kohë `video_url`
--      është e mbushur, por po u zbrazt ajo ndonjëherë, rruga mbetet e
--      vërtetë në vend që të çojë te një 404.
--
--  ⚠️  DY SKEDARË DUHEN NGARKUAR, PËRNDRYSHE KARTELA HAPET BOSH:
--
--        public_html/meditime/teknika-somatike/ushtrime-per-drenazh-limfatik.mp4
--        public_html/kopertina/ushtrime-per-drenazh-limfatik.jpeg
--
--      Të dy emrat janë slug — pa hapësira, pa shkronja të mëdha, pa "ë".
--      Origjinalët quhen "drenazh limfatik.mp4" dhe "drenazh limfatik.jpeg";
--      të riemërtuarit ndodhen te dosja e ngarkimeve.
--
--  ✓  VIDEOJA NUK U KONVERTUA — DHE KJO ËSHTË MATUR, JO HAMENDËSUAR.
--
--      576×752, 30 fps, H.264 + AAC, 722 kbps, 54 197 189 bajt (51,7 MB)
--      për 10 minuta. Kjo është ~90 KB/s — nën "Shkundje somatike" dhe
--      shumë nën origjinalin e EFT-së (14,7 Mbps). Kontejneri është
--      tashmë `.mp4`, dhe `moov`-i ndodhet te bajti 52, pra në fillim:
--      videoja nis pa u shkarkuar e tëra. Një kalim i dytë nëpër ffmpeg
--      do të humbte cilësi pa fituar asgjë.
--
--  ⚠️  KOHËZGJATJA ËSHTË E LEXUAR NGA SKEDARI: 600,000000 s → 600.
--      Karta do të shkruajë "10 min". Pa këtë, shiriti i kohës do të
--      ndalej diku dhe do të rrinte bosh deri te numri i rremë.
--
--  ⚠️  NËN-GRUPI ËSHTË I VETI: "Drenazhi limfatik".
--
--      Te "Teknika Somatike" ekziston vetëm "Lirim & Çlirim". Po ta
--      rimerrnim atë, ky meditim do të lidhej me çelësin e caktimit të
--      tjetrave (`subKey(teknika, nën-grupi)` te paneli i admin-it), dhe
--      një ndryshim i vetëm aty do ta zhvendoste edhe këtë nga "Energji e
--      lartë" pa e kërkuar askush. Nën-grupi NUK shihet te ekrani.
--
--  ✓  PËRFITIMET JANË FJALËT E KLIENTES, pa shtuar asgjë: dhjetë rreshtat
--     që vijnë pas "Përmes lëvizjeve ritmike … mund të:". Te fleta dalin
--     nën titullin "Çfarë do të ndjesh", secili me një shenjë ✓ — ndaj
--     zemrat 💜 hiqen, që të mos dalin dy shenja për një rresht.
--
--  ✓  `is_premium = 1`, si të gjitha të tjerat. Shih `mysql/12_no_free.sql`.
--
--  ✓  NUK PREKET NGA `65_fshehja_e_vendmbajtesve.sql` — ka kopertinë dhe
--     figurë të vërtetë që ditën e parë.
--
--  I sigurt për t'u ekzekutuar dy herë: `NOT EXISTS` mbi `id` e ndal
--  dyfishimin.

SET NAMES utf8mb4;


-- ───────────────────────────────────────────────────────────────
--  1 — MEDITIMI
-- ───────────────────────────────────────────────────────────────

INSERT INTO meditations
  (id, title, subgroup, technique_id, category_id, narrator,
   duration_sec, audio_url, video_url, cover_url,
   description, benefits, is_premium, is_block, published_at)
SELECT '3ad393d0-b1dd-4742-ad7c-b9e1501d4692',
       'Ushtrime për drenazh limfatik',
       'Drenazhi limfatik',
       tec.id,
       cat.id,
       'Arte Gogo',
       600,
       'meditime/teknika-somatike/ushtrime-per-drenazh-limfatik.mp4',
       'meditime/teknika-somatike/ushtrime-per-drenazh-limfatik.mp4',
       '/kopertina/ushtrime-per-drenazh-limfatik.jpeg',
       CONCAT(
         '✨ Zgjo trupin tënd duke stimuluar sistemin limfatik!',
         '\n\n', '💜 Kryeji këto ushtrime duke dëgjuar me vëmendje trupin tënd, duke respektuar ritmin dhe kufijtë e tij, pa e sforcuar. Lëvizjet duhet të jenë të natyrshme, të buta dhe të ndërgjegjshme, pa shkaktuar parehati.',
         '\n\n', 'A e dije se, ndryshe nga sistemi i qarkullimit të gjakut, sistemi limfatik nuk ka një pompë qendrore si zemra? Ai mbështetet te kontraktimet muskulore, frymëmarrja dhe lëvizjet e trupit, si edhe te kontraktimet e vetë enëve limfatike, për të transportuar limfën.',
         '\n\n', 'Sistemi limfatik luan një rol thelbësor në funksionimin e sistemit imunitar, largimin e lëngjeve të tepërta nga indet dhe ruajtjen e ekuilibrit të mjedisit ku jetojnë qelizat tona.',
         '\n\n', 'Kur qëndrojmë për periudha të gjata pa lëvizur, reduktohet edhe kontributi i pompës muskulore në qarkullimin limfatik.',
         '\n\n', 'Vetëm 10 minuta lëvizje në mëngjes janë një mënyrë fantastike për të zgjuar të gjithë trupin dhe për ta përgatitur atë për një ditë plot energji! ⚡'
       ),
       CONCAT(
         'Stimulojmë qarkullimin limfatik dhe atë të gjakut.',
         '\n', 'Favorizojmë drenazhimin natyral të lëngjeve të tepërta nga indet.',
         '\n', 'Ndihmojmë në reduktimin e ënjtjes dhe mbajtjes së lëngjeve në trup.',
         '\n', 'Mbështesim hidratimin dhe ekuilibrin e lëngjeve në inde.',
         '\n', 'Mbështesim funksionimin e sistemit imunitar.',
         '\n', 'Përmirësojmë mobilitetin e fashave dhe indeve lidhëse.',
         '\n', 'Stimulojmë motilitetin intestinal, duke ndihmuar në reduktimin e fryrjes abdominale.',
         '\n', 'Reduktojmë tensionin dhe ngurtësinë muskulore.',
         '\n', 'Ndihmojmë në reduktimin e ndjesisë së rëndesës në trup.',
         '\n', 'Rrisim ndjesinë e vitalitetit, energjisë dhe gjallërisë.'
       ),
       1, 0, NOW()
  FROM techniques tec
  JOIN categories cat ON cat.slug = 'energji-e-larte'
 WHERE tec.slug = 'teknika-somatike'
   AND NOT EXISTS (
     SELECT 1 FROM meditations m
      WHERE m.id = '3ad393d0-b1dd-4742-ad7c-b9e1501d4692'
   );

-- Duhet "1 row affected".


-- ───────────────────────────────────────────────────────────────
--  2 — KONTROLLET
-- ───────────────────────────────────────────────────────────────

--  a) Vetë meditimi. Një rresht, me 600, të dyja rrugët dhe kopertinën.
SELECT m.id, m.title, m.subgroup, m.duration_sec, m.video_url, m.cover_url,
       t.name AS teknika, c.name AS kategoria, m.published_at
  FROM meditations m
  JOIN techniques t ON t.id = m.technique_id
  JOIN categories c ON c.id = m.category_id
 WHERE m.id = '3ad393d0-b1dd-4742-ad7c-b9e1501d4692';


--  b) Kategoria "Energji e lartë". Duhen 3 rreshta.
SELECT m.title, t.name AS teknika, m.duration_sec, m.cover_url
  FROM meditations m
  JOIN categories c ON c.id = m.category_id
  LEFT JOIN techniques t ON t.id = m.technique_id
 WHERE c.slug = 'energji-e-larte'
   AND m.published_at IS NOT NULL
   AND m.is_block = 0
 ORDER BY t.name, m.title;


--  c) Meditimet me figurë. Duhen 3 rreshta: "Shkundje somatike" (136 s),
--     "EFT për ankthin" (111 s) dhe ky (600 s).
SELECT m.title, t.name AS teknika, m.duration_sec, m.video_url
  FROM meditations m
  JOIN techniques t ON t.id = m.technique_id
 WHERE m.video_url IS NOT NULL
   AND m.published_at IS NOT NULL
   AND m.is_block = 0
 ORDER BY m.title;


-- ═══════════════════════════════════════════════════════════════
--  SI TA HEQËSH, NËSE DO
-- ═══════════════════════════════════════════════════════════════
--      DELETE FROM meditations
--       WHERE id = '3ad393d0-b1dd-4742-ad7c-b9e1501d4692';
--
--  Ose, për ta fshehur pa e fshirë:
--
--      UPDATE meditations SET published_at = NULL
--       WHERE id = '3ad393d0-b1dd-4742-ad7c-b9e1501d4692';
