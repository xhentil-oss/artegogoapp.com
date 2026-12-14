const express = require("express");
const { pool, query, one } = require("../db");
const { requireAuth, requireAdmin } = require("../auth");

/**
 * ═══════════════════════════════════════════════════════════════
 *  SERITË E KURUARA — "Meditime të kuruara"
 * ═══════════════════════════════════════════════════════════════
 *
 * Një seri është një listë e radhitur meditimesh që luhen me një prekje.
 * Leximi është publik; shkrimi i takon vetëm admin-it — si te `live.js`.
 *
 * ⚠️  SERITË BOSH NUK KTHEHEN PUBLIKISHT.
 *
 *     Paneli e krijon serinë para se t'i shtojë meditimet, ndaj mes dy
 *     hapave ekziston gjithmonë një seri pa asnjë zë. Po ta kthente rruga
 *     publike, te telefonat do të shfaqej një kartelë që premton një seancë
 *     dhe nuk luan asgjë. Paneli, përkundrazi, i sheh të gjitha — përndryshe
 *     seria sapo e krijuar do të zhdukej nga ekrani që e krijoi.
 */

/* ─────────────── ndihmësit ─────────────── */

/**
 * Rreshtat e databazës → një seri me zërat e saj.
 *
 * Dy pyetje, jo një JOIN i vetëm: me JOIN, një seri me 8 meditime do të
 * kthehej si 8 rreshta me titullin e përsëritur, dhe bashkimi do të bëhej
 * sidoqoftë këtu.
 */
async function withItems(rows) {
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const items = await query(
    `SELECT i.series_id, i.meditation_id, i.position
       FROM curated_series_items i
      WHERE i.series_id IN (${ids.map(() => "?").join(",")})
      ORDER BY i.series_id, i.position`,
    ids
  );

  const byId = new Map(rows.map((r) => [r.id, { ...r, items: [] }]));
  for (const item of items) byId.get(item.series_id)?.items.push(item.meditation_id);
  return [...byId.values()];
}

/**
 * Një listë id-sh meditimesh, e pastruar.
 *
 * ⚠️  Kthen `false` kur hyrja nuk është varg — dallimi nga një varg bosh ka
 *     rëndësi: bosh do të thotë "zbraze serinë", kurse jo-varg është kërkesë
 *     e gabuar dhe duhet 400, jo një seri e fshirë në heshtje.
 */
function cleanIds(value) {
  if (!Array.isArray(value)) return false;
  /* 200 është shumë më tepër se ç'duhet një seancë; ekziston që një kërkesë
     e dëmtuar të mos shkruajë mijëra rreshta. */
  return value.map((v) => String(v ?? "").trim()).filter(Boolean).slice(0, 200);
}

const clip = (value, max) => String(value ?? "").trim().slice(0, max);

/* ─────────────── publike ─────────────── */

const publik = express.Router();

/**
 * GET /content/series
 *
 * ⚠️  Tabela mund të mos ekzistojë ende (migrimi `126_serite_e_kuruara.sql` i
 *     parrjedhur). Atëherë kthehet listë bosh dhe aplikacioni bie te seria e
 *     vet lokale — një veçori e re nuk duhet ta rrëzojë ekranin që punonte.
 */
publik.get("/series", async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT s.id, s.title, s.intent, s.cover_url, s.display_order, s.updated_at
         FROM curated_series s
        WHERE EXISTS (SELECT 1 FROM curated_series_items i WHERE i.series_id = s.id)
        ORDER BY s.display_order, s.created_at`
    );
    res.json(await withItems(rows));
  } catch (err) {
    if (err?.code === "ER_NO_SUCH_TABLE") {
      console.warn("[artegogo] `curated_series` mungon — rrjedh `mysql/126_serite_e_kuruara.sql`.");
      return res.json([]);
    }
    next(err);
  }
});

/* ─────────────── admin ─────────────── */

const admin = express.Router();
admin.use(requireAuth, requireAdmin);

/** Të gjitha, edhe ato pa asnjë meditim. */
admin.get("/series", async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT id, title, intent, cover_url, display_order, created_at
         FROM curated_series ORDER BY display_order, created_at`
    );
    res.json(await withItems(rows));
  } catch (err) {
    if (err?.code === "ER_NO_SUCH_TABLE") return res.json([]);
    next(err);
  }
});

admin.post("/series", async (req, res, next) => {
  const { title, intent = "calm", coverUrl = null } = req.body ?? {};

  const emri = clip(title, 160);
  if (!emri) return res.status(400).json({ error: "Titulli nuk mund të jetë bosh." });

  try {
    const { id } = await one("SELECT UUID() AS id");
    const { n } = (await one("SELECT COALESCE(MAX(display_order), 0) + 1 AS n FROM curated_series")) ?? { n: 1 };

    await query(
      `INSERT INTO curated_series (id, title, intent, cover_url, display_order)
       VALUES (?, ?, ?, ?, ?)`,
      [id, emri, clip(intent, 32) || "calm", coverUrl ? clip(coverUrl, 400) : null, n]
    );

    res.status(201).json({ ...(await one("SELECT id, title, intent, cover_url FROM curated_series WHERE id = ?", [id])), items: [] });
  } catch (err) {
    next(err);
  }
});

/**
 * Ndryshon titullin, qëllimin ose kopertinën — vetëm fushat e dërguara.
 *
 * `coverUrl: null` do të thotë "hiqe kopertinën", dhe kjo duhet dalluar nga
 * mungesa e fushës ("mos e prek"); prandaj trajtohet veç e `COALESCE`-it.
 */
admin.put("/series/:id", async (req, res, next) => {
  const { title, intent, coverUrl } = req.body ?? {};

  if (title !== undefined && !clip(title, 160)) {
    return res.status(400).json({ error: "Titulli nuk mund të jetë bosh." });
  }

  try {
    const result = await query(
      `UPDATE curated_series
          SET title     = COALESCE(?, title),
              intent    = COALESCE(?, intent),
              cover_url = ${coverUrl === undefined ? "cover_url" : "?"}
        WHERE id = ?`,
      [
        title !== undefined ? clip(title, 160) : null,
        intent !== undefined ? clip(intent, 32) || null : null,
        ...(coverUrl === undefined ? [] : [coverUrl ? clip(coverUrl, 400) : null]),
        req.params.id,
      ]
    );
    if ((result.affectedRows ?? 0) === 0) return res.status(404).json({ error: "Seria nuk u gjet." });

    const [row] = await withItems([
      await one("SELECT id, title, intent, cover_url FROM curated_series WHERE id = ?", [req.params.id]),
    ]);
    res.json(row);
  } catch (err) {
    next(err);
  }
});

/**
 * ZËVENDËSON TË GJITHË ZËRAT e një serie, sipas rendit të dërguar.
 *
 * ⚠️  Zëvendësim i plotë, jo shtim/heqje zë për zë. Paneli e mban rendin te
 *     ekrani dhe e dërgon të plotë; me veprime të pjesshme, dy ndryshime të
 *     shpejta njëri pas tjetrit do të linin pozicione të përziera — dhe te
 *     një seancë, rendi ËSHTË përmbajtja.
 *
 * ⚠️  Fshirja dhe shkrimi bëhen brenda një transaksioni: një dështim në mes
 *     do ta linte serinë bosh, pra të zhdukur nga rruga publike.
 */
admin.put("/series/:id/items", async (req, res, next) => {
  const ids = cleanIds(req.body?.items);
  if (ids === false) return res.status(400).json({ error: "Pritej një listë meditimesh." });

  try {
    const seria = await one("SELECT id FROM curated_series WHERE id = ?", [req.params.id]);
    if (!seria) return res.status(404).json({ error: "Seria nuk u gjet." });

    /*
     * Id-të që nuk ekzistojnë te `meditations` hiqen KËTU, para shkrimit.
     * Pa këtë, çelësi i huaj do ta rrëzonte të gjithë kërkesën me një gabim
     * MySQL të palexueshëm, dhe admini nuk do ta merrte vesh cili zë e prishi.
     */
    let valid = [];
    if (ids.length > 0) {
      const rows = await query(
        `SELECT id FROM meditations WHERE id IN (${ids.map(() => "?").join(",")})`,
        ids
      );
      const gjetur = new Set(rows.map((r) => r.id));
      valid = ids.filter((id) => gjetur.has(id));
    }

    /*
     * ⚠️  Lidhje e veçuar, jo `query()`.
     *
     *     `query()` shkon nëpër pool-in: fshirja dhe shtimi mund të binin te
     *     dy lidhje të ndryshme, dhe atëherë `START TRANSACTION` nuk do të
     *     mbulonte asgjë. I njëjti model si te `subscription.js`.
     */
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("DELETE FROM curated_series_items WHERE series_id = ?", [req.params.id]);
      if (valid.length > 0) {
        await connection.execute(
          `INSERT INTO curated_series_items (series_id, meditation_id, position) VALUES ${valid
            .map(() => "(?, ?, ?)")
            .join(", ")}`,
          valid.flatMap((id, i) => [req.params.id, id, i + 1])
        );
      }
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    const [row] = await withItems([
      await one("SELECT id, title, intent, cover_url FROM curated_series WHERE id = ?", [req.params.id]),
    ]);
    res.json({ ...row, skipped: ids.length - valid.length });
  } catch (err) {
    next(err);
  }
});

/** Fshin serinë. Zërat ikin vetë — `ON DELETE CASCADE`. */
admin.delete("/series/:id", async (req, res, next) => {
  try {
    const result = await query("DELETE FROM curated_series WHERE id = ?", [req.params.id]);
    if ((result.affectedRows ?? 0) === 0) return res.status(404).json({ error: "Seria nuk u gjet." });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = { publicRoutes: publik, adminRoutes: admin };
