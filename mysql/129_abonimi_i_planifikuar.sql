-- ═══════════════════════════════════════════════════════════════
--  ABONIMI I BLERË PËRPARA KOHE — gjendja `scheduled`
--
--  Kërkesë e klientes (11 dhjetor 2026): kush ka akses deri më 5 janar duhet
--  të mund ta blejë vitin sot, dhe viti t'i nisë më 5 janar. Ditët që ka nuk
--  humbasin, dhe karta nuk tarifohet deri atëherë.
--
--  Te Stripe një abonim i tillë rri `trialing` derisa të nisë. Po ta kishim
--  përkthyer ashtu, profili do t'i shkruante dikujt që sapo pagoi 228 €:
--
--      «Në provë · Prova mbaron pas 25 ditë · Prova falas zgjat 3 ditë.»
--
--  Prandaj një gjendje e gjashtë, e ndarë nga prova: `scheduled`.
--
--  ⚠️  `MODIFY COLUMN` E ZËVENDËSON LISTËN, NUK I SHTON ASAJ.
--
--      Të pesë vlerat e vjetra përsëriten më poshtë me qëllim. Po të harrohej
--      qoftë edhe njëra — p.sh. 'promo', që erdhi te `120` — rreshtat e atyre
--      njerëzve do të bëheshin të palexueshëm dhe shkrimi i ri do të dështonte.
--
--  ⚠️  AKSESI NUK VARET NGA KJO KOLONË.
--
--      `hasPremium` lexon `is_premium` dhe `subscription_end_at`, jo gjendjen.
--      Pra kjo shtesë ndryshon atë që LEXOHET te ekrani, jo atë që hapet.
--
--  I sigurt për t'u ri-ekzekutuar: `MODIFY COLUMN` me të njëjtën listë nuk
--  ndryshon asgjë.
-- ═══════════════════════════════════════════════════════════════

SET NAMES utf8mb4;

ALTER TABLE users
  MODIFY COLUMN subscription_status
  ENUM('active','cancelled','expired','trial','promo','scheduled')
  NOT NULL DEFAULT 'expired';

/* Kontrolli: duhet të dalë lista e re te `Type`, me 'scheduled' në fund. */
SHOW COLUMNS FROM users LIKE 'subscription_status';
