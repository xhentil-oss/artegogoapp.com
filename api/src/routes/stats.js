const express = require("express");
const { query, one } = require("../db");
const { requireAuth, requireAdmin } = require("../auth");

/**
 * ═══════════════════════════════════════════════════════════════
 *  STATISTIKAT E PËRMBAJTJES — çfarë dëgjohet vërtet
 * ═══════════════════════════════════════════════════════════════
 *
 * Paneli tregonte deri tani sa përdorues ka dhe sa prej tyre paguajnë, por
 * asgjë për meditimet: cili luhet, cili shkarkohet, cili ruhet. Kërkesë e
 * klientes (10 dhjetor 2026) — dhe e dhëna që vendos se çfarë duhet
 * regjistruar më tej.
 *
 * ⚠️  TË GJITHA NUMRAT JANË TË AGREGUARA. Asnjë rresht nuk tregon KUSH e
 *     dëgjoi a kush e shkarkoi. Paneli e ka tashmë listën e përdoruesve;
 *     bashkimi i dy pamjeve — "kjo llogari dëgjoi këtë meditim në këtë orë" —
 *     është gjurmim i sjelljes individuale, dhe për të nuk ka as nevojë as
 *     pëlqim.
 *
 * ⚠️  NJË KËRKESË, JO NJË PËR ÇDO RADHITJE. Lista kthehet e plotë dhe
 *     radhitet te shfletuesi: 244 rreshta janë asgjë për të dërguar një
 *     herë, dhe çdo prekje e "Shkarkimet" do të bëhej përndryshe një udhëtim
 *     i ri te serveri — me pritje të dukshme për një punë që bëhet aty për aty.
 *
 * ⚠️  Pesë pyetje të vogla, jo një JOIN i vetëm. Tri tabela të bashkuara me
 *     `LEFT JOIN` dhe `GROUP BY` shumëzojnë rreshtat mes tyre (një meditim me
 *     40 dëgjime dhe 5 shkarkime jep 200 rreshta), dhe numrat dalin të
 *     fryrë. Bashkimi bëhet këtu, me id-në si çelës — si te `series.js`.
 */

const router = express.Router();
router.use(requireAuth, requireAdmin);

/** Sa ditë tregon grafiku i aktivitetit. Dy javë — një muaj s'hyn te ekrani. */
const DITE = 14;

/** Rreshtat `{id, n}` → një hartë id→numër. */
const harta = (rows) => new Map(rows.map((r) => [r.id, Number(r.n) || 0]));

router.get("/stats", async (_req, res, next) => {
  try {
    const [totals, ditet, meditimet, shkarkimet, preferuarat, seancat] = await Promise.all([
      one(`
        SELECT
          (SELECT COUNT(*) FROM meditation_sessions)                     AS sessions,
          (SELECT COUNT(DISTINCT user_id) FROM meditation_sessions)      AS listeners,
          (SELECT COALESCE(SUM(duration_sec), 0) FROM meditation_sessions) AS seconds,
          (SELECT COUNT(*) FROM downloads)                               AS downloads,
          (SELECT COUNT(*) FROM favorites)                               AS favorites`),

      /*
       * `local_date` dhe jo `listened_at`: dita është ajo e orës së
       * përdoruesit, e shkruar nga API-ja. Me UTC, një meditim në 23:00 në
       * Tiranë do të binte te shtylla e nesërme.
       */
      query(
        `SELECT local_date AS day, COUNT(*) AS n
           FROM meditation_sessions
          WHERE local_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
          GROUP BY local_date
          ORDER BY local_date`,
        [DITE - 1]
      ),

      query(`
        SELECT m.id, m.title, m.cover_url, m.duration_sec, m.play_count,
               m.is_premium, m.published_at,
               t.name AS technique_name, c.name AS category_name
          FROM meditations m
          LEFT JOIN techniques t ON t.id = m.technique_id
          LEFT JOIN categories c ON c.id = m.category_id
         WHERE m.is_block = 0
         ORDER BY m.play_count DESC, m.title`),

      query("SELECT meditation_id AS id, COUNT(*) AS n FROM downloads GROUP BY meditation_id"),
      query("SELECT meditation_id AS id, COUNT(*) AS n FROM favorites GROUP BY meditation_id"),

      /* Dëgjimet e mbaruara deri në fund — "sa e çojnë deri në fund" është
         pyetja e dytë që vjen sapo shihet se cili luhet më shumë. */
      query(`
        SELECT meditation_id AS id, SUM(completed) AS n
          FROM meditation_sessions
         WHERE meditation_id IS NOT NULL
         GROUP BY meditation_id`),
    ]);

    const dl = harta(shkarkimet);
    const fav = harta(preferuarat);
    const fund = harta(seancat);

    res.json({
      totals: {
        sessions: Number(totals?.sessions) || 0,
        listeners: Number(totals?.listeners) || 0,
        minutes: Math.round((Number(totals?.seconds) || 0) / 60),
        downloads: Number(totals?.downloads) || 0,
        favorites: Number(totals?.favorites) || 0,
      },
      /* Ditët bosh nuk kthehen nga `GROUP BY`; i mbush klienti, që grafiku të
         ketë gjithmonë 14 shtylla dhe mungesa të duket si mungesë. */
      days: ditet.map((d) => ({
        day: typeof d.day === "string" ? d.day.slice(0, 10) : toISO(d.day),
        n: Number(d.n) || 0,
      })),
      items: meditimet.map((m) => ({
        id: m.id,
        title: m.title,
        cover_url: m.cover_url,
        technique_name: m.technique_name,
        category_name: m.category_name,
        minutes: Math.max(1, Math.round((Number(m.duration_sec) || 0) / 60)),
        is_premium: Boolean(m.is_premium),
        published: Boolean(m.published_at),
        plays: Number(m.play_count) || 0,
        completed: fund.get(m.id) ?? 0,
        downloads: dl.get(m.id) ?? 0,
        favorites: fav.get(m.id) ?? 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/** `DATE` nga mysql2 vjen si `Date`; e duam ditën, pa zonë kohore. */
function toISO(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

module.exports = { adminRoutes: router };
