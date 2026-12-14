const express = require("express");
const { query, one } = require("../db");
const { optionalAuth } = require("../auth");
const { POST_FIELDS, flagsFor, attachMedia } = require("../posts");

const router = express.Router();

/**
 * PËRMBAJTJA — lexohet nga të gjithë, edhe pa hyrje.
 *
 * ⚠️  Meditimet premium KTHEHEN si metadata, edhe për përdorues pa abonim.
 *     Kjo është e qëllimshme: biblioteka duhet t'i tregojë të 244-ta me dryn,
 *     që përdoruesi të shohë çfarë fiton. Ajo që mbrohet është AUDIO —
 *     `audio_url` nuk kthehet kurrë nga këto rrugë; jepet vetëm nga
 *     `/audio/:id`, pas kontrollit të abonimit.
 */

/**
 * Kolonat publike të një meditimi — pa `audio_url` dhe pa `video_url`.
 *
 * ⚠️  `has_video` është FLAMUR, jo adresë. Aplikacioni duhet ta dijë që ky
 *     meditim shihet, jo vetëm dëgjohet — përndryshe player-i do të hapte
 *     diskun e zakonshëm dhe pastaj do të kërcente te videoja. Rruga e vërtetë
 *     mbetet e mbyllur pas `/audio/:id`, si edhe audioja.
 *
 * ⚠️  KËRKON `43_video_meditimi.sql` TË JETË RROTULLUAR I PARI. Pa kolonën
 *     `video_url`, ky SELECT dështon me #1054 — dhe bashkë me të bie e gjithë
 *     biblioteka, jo vetëm videoja.
 */
const MEDITATION_FIELDS = `
  m.id, m.title, m.subtitle, m.subgroup, m.narrator, m.duration_sec,
  m.cover_url, m.description, m.benefits, m.is_premium, m.average_rating, m.rating_count,
  /* Çelësi i freskisë së kopertinës — shih mediaUrl() te src/services/api.js.
     Pa të, një kopertinë e zëvendësuar me të njëjtin emër mbetet e vjetër në
     kujtesën e shfletuesit me ditë të tëra. */
  m.updated_at,
  (m.video_url IS NOT NULL) AS has_video,
  m.is_daily_featured, m.is_short_daily, m.is_morning_ritual,
  t.slug AS technique_slug, t.name AS technique_name,
  c.slug AS category_slug, c.name AS category_name`;

/*
 * ⚠️  `is_block = 0` përjashton mini-blloqet e ndërtuesit.
 *
 *     Ato rrinë te e njëjta tabelë sepse `creation_steps` u referohet me çelës
 *     të huaj — pa këtë, asnjë seancë e ndërtuar me një hapje ose mbyllje nuk
 *     do të ruhej dot. Por nuk janë meditime më vete: biblioteka duhet të
 *     tregojë 244, jo 259, dhe numrat e teknikave duhet të mbeten të njëjtë.
 *
 *     Jepen veçmas nga `/content/blocks`.
 */
/**
 * A ekziston `meditation_labels` (`133_etiketa_te_shumefishta.sql`)?
 *
 * ⚠️  Pa këtë rojë, një nën-pyetje mbi një tabelë që nuk ekziston do ta
 *     rrëzonte TËRË bibliotekën me #1146 — për hir të një veçorie që mund
 *     të mos jetë rrotulluar ende. Lexohet një herë dhe mbahet mend.
 */
let etiketaOk = null;
async function kaEtiketa() {
  if (etiketaOk === null) {
    try {
      await query("SELECT 1 FROM meditation_labels LIMIT 1");
      etiketaOk = true;
    } catch {
      etiketaOk = false;
    }
  }
  return etiketaOk;
}

/**
 * ETIKETAT SHTESË — praktikat dhe kategoritë e tjera ku shfaqet meditimi.
 *
 * ⚠️  Nën-pyetje, jo `JOIN`: një meditim mund të ketë disa etiketa të secilit
 *     lloj, dhe një `JOIN` do ta kthente rreshtin aq herë sa ato — pra
 *     biblioteka do të tregonte të njëjtin meditim katër herë.
 *
 * ⚠️  Kthehen SLUG-e, jo id-ra. Klienti i njeh teknikat dhe kategoritë me
 *     slug (`TECHNIQUE_BY_SLUG`), sepse id-të e databazës janë UUID-e të
 *     ndryshme për çdo instalim.
 */
const FUSHAT_E_ETIKETAVE = `,
  (SELECT GROUP_CONCAT(t2.slug) FROM meditation_labels l
     JOIN techniques t2 ON t2.id = l.ref_id
    WHERE l.meditation_id = m.id AND l.kind = 'technique') AS extra_techniques,
  (SELECT GROUP_CONCAT(c2.slug) FROM meditation_labels l
     JOIN categories c2 ON c2.id = l.ref_id
    WHERE l.meditation_id = m.id AND l.kind = 'category') AS extra_categories`;

const FROM_MEDITATIONS = `
  FROM meditations m
  LEFT JOIN techniques t ON t.id = m.technique_id
  LEFT JOIN categories c ON c.id = m.category_id
  WHERE m.published_at IS NOT NULL AND m.is_block = 0`;

router.get("/techniques", async (_req, res, next) => {
  try {
    res.json(
      await query(`
        SELECT t.id, t.slug, t.name, t.description, t.icon_name, t.display_order,
               COUNT(m.id) AS meditation_count
          FROM techniques t
          LEFT JOIN meditations m ON m.technique_id = t.id AND m.published_at IS NOT NULL AND m.is_block = 0
         GROUP BY t.id
         ORDER BY t.display_order`)
    );
  } catch (err) {
    next(err);
  }
});

router.get("/categories", async (_req, res, next) => {
  try {
    /* Kategoritë bosh nuk kthehen — kërkesë e drejtpërdrejtë e specifikimit. */
    res.json(
      await query(`
        SELECT c.id, c.slug, c.name, c.description, c.cover_url,
               c.display_order, c.is_featured, COUNT(m.id) AS meditation_count
          FROM categories c
          LEFT JOIN meditations m ON m.category_id = c.id AND m.published_at IS NOT NULL AND m.is_block = 0
         GROUP BY c.id
        HAVING meditation_count > 0
         ORDER BY c.display_order`)
    );
  } catch (err) {
    next(err);
  }
});

/* GET /content/meditations?technique=&category=&q=&limit=&offset= */
router.get("/meditations", async (req, res, next) => {
  try {
    const { technique, category, q } = req.query;

    /*
     * Filtrat shtohen si copëza SQL-je me parametra — asnjë vlerë nuk ngjitet
     * te teksti. Kufiri kthehet në numër dhe kapet mes 1 dhe 100: pa të, një
     * `?limit=999999` do të tërhiqte tërë tabelën në një kërkesë.
     */
    const where = [];
    const params = [];

    if (technique) { where.push("t.slug = ?"); params.push(technique); }
    if (category) { where.push("c.slug = ?"); params.push(category); }
    if (q) {
      where.push("(m.title LIKE ? OR m.description LIKE ? OR m.subgroup LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const rows = await query(
      `SELECT ${MEDITATION_FIELDS}${(await kaEtiketa()) ? FUSHAT_E_ETIKETAVE : ""} ${FROM_MEDITATIONS}
       ${where.length ? `AND ${where.join(" AND ")}` : ""}
       ORDER BY m.title
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const total = await one(
      `SELECT COUNT(*) AS n ${FROM_MEDITATIONS} ${where.length ? `AND ${where.join(" AND ")}` : ""}`,
      params
    );

    res.json({ items: rows, total: total?.n ?? rows.length, limit, offset });
  } catch (err) {
    next(err);
  }
});

router.get("/meditations/:id", async (req, res, next) => {
  try {
    const row = await one(
      `SELECT ${MEDITATION_FIELDS}${(await kaEtiketa()) ? FUSHAT_E_ETIKETAVE : ""} ${FROM_MEDITATIONS} AND m.id = ?`,
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: "Meditimi nuk u gjet." });
    res.json(row);
  } catch (err) {
    next(err);
  }
});

router.get("/sounds", async (_req, res, next) => {
  try {
    res.json(
      await query(
        `SELECT id, name, category, cover_url, duration_sec, is_loop, is_premium,
                average_rating, rating_count
           FROM sounds ORDER BY display_order`
      )
    );
  } catch (err) {
    next(err);
  }
});

/* ---------- programet ---------- */
router.get("/programs", async (_req, res, next) => {
  try {
    res.json(
      await query(`
        SELECT p.id, p.slug, p.title, p.subtitle, p.description, p.theme,
               p.total_days, p.cover_url, p.cover_color, p.is_premium,
               COALESCE(pt.total_minutes, p.total_duration_min) AS total_minutes
          FROM programs p
          LEFT JOIN program_totals pt ON pt.program_id = p.id
         WHERE p.is_active = 1
         ORDER BY p.display_order`)
    );
  } catch (err) {
    next(err);
  }
});

/** Ditët e një programi me meditimet e secilës — ushqen rrugëtimin. */
router.get("/programs/:slug/days", async (req, res, next) => {
  try {
    const program = await one("SELECT id, total_days FROM programs WHERE slug = ?", [req.params.slug]);
    if (!program) return res.status(404).json({ error: "Programi nuk u gjet." });

    const rows = await query(
      `SELECT d.day_number, d.title, d.description,
              m.id AS meditation_id, m.title AS meditation_title, m.duration_sec,
              pdm.order_in_day
         FROM program_days d
         LEFT JOIN program_day_meditations pdm ON pdm.program_day_id = d.id
         LEFT JOIN meditations m ON m.id = pdm.meditation_id
        WHERE d.program_id = ?
        ORDER BY d.day_number, pdm.order_in_day`,
      [program.id]
    );

    /* Grupimi bëhet këtu, jo te klienti: një ditë me dy meditime kthehet si
       një objekt, dhe rrugëtimi nuk merret me rreshta të përsëritur. */
    const days = new Map();
    for (const row of rows) {
      if (!days.has(row.day_number)) {
        days.set(row.day_number, { day: row.day_number, title: row.title, meditations: [] });
      }
      if (row.meditation_id) {
        days.get(row.day_number).meditations.push({
          id: row.meditation_id,
          title: row.meditation_title,
          duration_sec: row.duration_sec,
        });
      }
    }

    res.json({ total_days: program.total_days, days: [...days.values()] });
  } catch (err) {
    next(err);
  }
});

/* ---------- komuniteti ---------- */
/**
 * Feed-i i komunitetit.
 *
 * ⚠️  `optionalAuth`, jo `requireAuth`: leximi mbetet publik, por kur kërkesa
 *     mban token, çdo postim kthen edhe `liked` dhe `saved` TË ATIJ përdoruesi.
 *     Pa to, aplikacioni nuk do ta dinte a është zemra e ndezur — dhe numri i
 *     pëlqimeve do të numërohej dy herë pas çdo rifreskimi (shih `posts.js`).
 */
router.get("/feed", optionalAuth, async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const flags = flagsFor(req.userId);

    const posts = await query(
      `SELECT ${POST_FIELDS}, ${flags.sql}
         FROM community_posts p
         LEFT JOIN meditations m ON m.id = p.meditation_id
        WHERE p.is_published = 1
        ORDER BY p.published_at DESC
        LIMIT ${limit} OFFSET ${offset}`,
      flags.params
    );

    res.json(await attachMedia(posts));
  } catch (err) {
    next(err);
  }
});

router.get("/quotes/today", async (_req, res, next) => {
  try {
    /*
     * Citati lidhet me datën, jo me `RAND()`: përndryshe do të ndryshonte në
     * çdo kërkesë, dhe dy ekrane që e tregojnë të njëjtin çast do të shfaqnin
     * citate të ndryshme njëkohësisht.
     */
    /*
     * ⚠️  Zgjedhja bëhet me funksione dritareje, JO me nën-query te `OFFSET`.
     *     MySQL dhe MariaDB e pranojnë vetëm një numër aty; versioni i parë
     *     ishte përkthim i drejtpërdrejtë nga Postgres-i dhe jepte 500.
     *
     *     `COUNT(*) OVER ()` jep totalin te çdo rresht, ndaj mbetet një query
     *     e vetme. Nëse nuk ka asnjë citat aktiv, tabela e brendshme del bosh
     *     dhe kthehet `{text: null}` — pa pjesëtim me zero.
     */
    const row = await one(`
      SELECT text, author, category FROM (
        SELECT text, author, category,
               ROW_NUMBER() OVER (ORDER BY id) - 1 AS rn,
               COUNT(*)     OVER ()             AS total
          FROM daily_quotes
         WHERE is_active = 1
      ) q
      WHERE rn = DAYOFYEAR(CURDATE()) MOD total`);
    res.json(row ?? { text: null });
  } catch (err) {
    next(err);
  }
});

/**
 * Mini-blloqet e ndërtuesit.
 *
 * Jepen me `phase` (Hapje/Korpi/Mbyllje), sepse `domain/sequence.js` i monton
 * seancat sipas saj: pa fazën, një mbyllje mund të vinte e para.
 */
router.get("/blocks", async (_req, res, next) => {
  try {
    res.json(
      await query(`
        SELECT m.id, m.title, m.description, m.duration_sec, m.phase, m.is_premium,
               c.slug AS category_slug
          FROM meditations m
          LEFT JOIN categories c ON c.id = m.category_id
         WHERE m.is_block = 1 AND m.published_at IS NOT NULL
         ORDER BY FIELD(m.phase, 'opening', 'core', 'closing'), m.duration_sec`)
    );
  } catch (err) {
    next(err);
  }
});

/**
 * RITMI DITOR — cilat meditime i përkasin mëngjesit, drekës dhe darkës.
 *
 * ⚠️  DERI MË 14 DHJETOR 2026 KJO LISTË RRINTE E SHKRUAR TE APLIKACIONI
 *     (`src/data/dailyRhythmOrder.js`), ndërsa njoftimet e lexonin nga
 *     `notification_pools`. Dy burime për të njëjtën gjë: njëri ndryshohej
 *     me SQL, tjetri me një ndërtim të ri — dhe sa herë që njëri lëvizte pa
 *     tjetrin, njoftimi premtonte një meditim dhe kartela hapte një tjetër.
 *
 *     Tani burimi është një i vetëm, dhe paneli e ndryshon me një prekje.
 *     Lista e shkruar te aplikacioni mbetet vetëm si rrjetë sigurie për
 *     çastin kur serveri nuk përgjigjet.
 *
 * ⚠️  `position IS NOT NULL` dhe `published_at IS NOT NULL` — njësoj si te
 *     `pickForSlot` i njoftimeve. Dy anët duhet të zgjedhin të njëjtin zë
 *     për të njëjtën ditë; një filtër i ndryshëm këtu do t'i ndante sërish.
 */
router.get("/rhythm", async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT p.slot, p.meditation_id, p.\`position\`
         FROM notification_pools p
         JOIN meditations m ON m.id = p.meditation_id
        WHERE m.published_at IS NOT NULL AND p.\`position\` IS NOT NULL
        ORDER BY p.slot, p.\`position\``
    );

    const dalja = { morning: [], noon: [], evening: [] };
    for (const row of rows) {
      if (dalja[row.slot]) dalja[row.slot].push(row.meditation_id);
    }
    res.json(dalja);
  } catch (err) {
    /* Tabela mund të mos ekzistojë te një instalim i ri — atëherë
       aplikacioni bie te lista e vet, pa u prishur ekrani. */
    if (err?.code === "ER_NO_SUCH_TABLE") return res.json({ morning: [], noon: [], evening: [] });
    next(err);
  }
});

module.exports = router;
