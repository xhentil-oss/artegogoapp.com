-- ═══════════════════════════════════════════════════════════════
--  Një meditim te më shumë se një praktikë dhe një kategori
--  14 dhjetor 2026
-- ═══════════════════════════════════════════════════════════════
--
--  KËRKESË E KLIENTES: te paneli i admin-it të zgjidhet më shumë se një
--  praktikë dhe më shumë se një kategori për të njëjtin meditim.
--
--  ⚠️  `technique_id` DHE `category_id` MBETEN KU JANË, DHE MBETEN TË VETME.
--
--      Ato janë etiketat KRYESORE, dhe prej tyre rrjedhin tri gjëra që nuk
--      durojnë dy vlera njëherësh:
--        · `intent` — ngjyra e kartelës dhe gradienti i folderit;
--        · grupimi brenda një folderi («sipas kategorive» / «sipas teknikave»);
--        · ritmi ditor dhe çdo zgjedhje që kërkon NJË meditim për një çast.
--
--      Kjo tabelë shton vetëm DUKSHMËRI: meditimi vazhdon të jetojë te
--      folderi i vet, dhe përveç tij shfaqet edhe te folderat e zgjedhur.
--      Pa këtë ndarje, çdo ekran që sot pyet «cila është kategoria e këtij
--      meditimi?» do të duhej rishkruar, dhe përgjigjja «tri» nuk i vlen
--      asnjërit prej tyre.
--
--  ⚠️  `ref_id` NUK KA ÇELËS TË HUAJ, me qëllim: tregon herë te `techniques`
--      dhe herë te `categories`, sipas `kind`. MySQL nuk e shpreh dot një
--      çelës të tillë. Verifikimi bëhet te API-ja (`routes/meditations.js`),
--      e cila refuzon çdo id që nuk gjendet te tabela përkatëse.
--
--  ⚠️  Fshirja e një meditimi i merr me vete etiketat (`CASCADE`). Fshirja e
--      një teknike ose kategorie NUK i merr — ato nuk fshihen kurrë nga
--      paneli, dhe një rresht i mbetur thjesht kapërcehet te leximi, sepse
--      `JOIN`-i nuk gjen asgjë.
--
--  I sigurt për t'u ekzekutuar dy herë: `IF NOT EXISTS`.
--
--  Vetëm SQL. Pastaj duhet edhe ngarkimi i API-së me Restart Node dhe zip-i
--  i faqes — pa ta, tabela rri bosh dhe asgjë nuk ndryshon.

SET NAMES utf8mb4;


-- ───────────────────────────────────────────────────────────────
--  1 — TABELA
-- ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS meditation_labels (
  meditation_id CHAR(36) NOT NULL,
  /* Cilën nga dy pamjet prek kjo etiketë. */
  kind          ENUM('technique','category') NOT NULL,
  /* Id-ja te `techniques` ose te `categories`, sipas `kind`. */
  ref_id        CHAR(36) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  /* Çelësi parësor e bën të pamundur të njëjtën etiketë dy herë — pra
     ruajtja e së njëjtës formë dy herë nuk prodhon dublikatë. */
  PRIMARY KEY (meditation_id, kind, ref_id),
  /* Lexohet edhe nga ana tjetër: «cilat meditime i përkasin kësaj dosjeje?» */
  KEY idx_label_ref (kind, ref_id),

  CONSTRAINT fk_label_meditation FOREIGN KEY (meditation_id)
    REFERENCES meditations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ───────────────────────────────────────────────────────────────
--  2 — KONTROLLI
-- ───────────────────────────────────────────────────────────────

--  Duhet të kthejë 4 rreshta: meditation_id, kind, ref_id, created_at.
SHOW COLUMNS FROM meditation_labels;

--  Duhet "0" — tabela nis bosh, dhe asgjë nuk ndryshon derisa paneli të
--  shkruajë etiketën e parë.
SELECT COUNT(*) AS etiketa_shtese FROM meditation_labels;
