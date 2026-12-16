-- ═══════════════════════════════════════════════════════════════
--  135 · KARTELA ME FYTYRA — gjendja e ditës, te serveri
-- ═══════════════════════════════════════════════════════════════
--
--  Kartela "Si u ndjeve sot?" me pesë fytyra te Profili ruhej vetëm te
--  pajisja: nuk dilte te një telefon tjetër dhe humbiste kur aplikacioni
--  çinstalohej. Me këtë tabelë ajo ndjek llogarinë, si çdo gjë tjetër.
--
--  E NDARË NGA `moods` me qëllim: ajo mban përgjigjen pas seancës. Janë dy
--  pyetje të ndryshme, dhe një rresht i vetëm për të dyja do të thoshte që
--  njëra t'ia fshinte tjetrës përgjigjen e së njëjtës ditë.
--
--  I sigurt për t'u ekzekutuar dy herë.

CREATE TABLE IF NOT EXISTS face_moods (
  id         CHAR(36) NOT NULL DEFAULT (UUID()),
  user_id    CHAR(36) NOT NULL,
  `date`     DATE     NOT NULL,
  score      TINYINT  NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_face (user_id, `date`),
  CONSTRAINT fk_face_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_face_score CHECK (score BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Kontroll: duhet të kthejë një rresht me emrin e tabelës.
SHOW TABLES LIKE 'face_moods';
