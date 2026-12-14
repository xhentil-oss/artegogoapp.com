-- ════════════════════════════════════════════════════════════════
--  130 · Përjetimi i seancës — fjala, jo vetëm nota
-- ════════════════════════════════════════════════════════════════
--
--  Pas çdo meditimi përdoruesi zgjedh si u ndje. Deri tani nga ajo zgjedhje
--  te databaza mbërrinte vetëm një numër 1–5 (`mood_after`), dhe tetë fjalë
--  nuk hyjnë dot në pesë numra: "Energji / Liri" dhe "Gëzim / Lumturi"
--  mbërrinin të dyja si 5, pra bëheshin e njëjta gjë.
--
--  Kartela e re te Profili ("Përjetimet më të shpeshta") i numëron pikërisht
--  këto fjalë. Pa këtë kolonë ajo do të mbetej bosh sapo faqja të rifreskohej,
--  sepse historiku lexohet nga serveri, jo nga telefoni.
--
--  I padëmshëm të ekzekutohet mbi të dhënat ekzistuese: kolona rri NULL për
--  çdo seancë të vjetër, dhe kartela i lë jashtë llogarisë.

ALTER TABLE meditation_sessions
  ADD COLUMN mood_label VARCHAR(60) NULL AFTER mood_after;

-- Verifikim: duhet të kthejë një rresht me `mood_label`.
SHOW COLUMNS FROM meditation_sessions LIKE 'mood_label';
