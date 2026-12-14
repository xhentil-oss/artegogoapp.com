const express = require("express");
const { query, one } = require("../db");
const { requireAuth, requireAdmin } = require("../auth");

const router = express.Router();

/**
 * ═══════════════════════════════════════════════════════════════
 *  NJOFTIMET DHE POOL-ET (seksioni 9)
 * ═══════════════════════════════════════════════════════════════
 *
 * Tre pool-e — mëngjes, drekë, darkë — dhe një meditim i zgjedhur për çdo ditë.
 *
 * ⚠️  PËRZGJEDHJA BËHET KËTU, JO TE APLIKACIONI.
 *
 *     Kërkesa e seksionit 9 është e prerë: njoftimi duhet të mbërrijë edhe kur
 *     aplikacioni është i mbyllur. Një përzgjedhje te klienti nuk mund ta bëjë
 *     atë — kodi nuk rrjedh fare kur aplikacioni nuk është hapur. Prandaj
 *     zgjedhja jeton te serveri, dhe i njëjti funksion e përdor si API-ja
 *     (kur përdoruesi hap ekranin) ashtu edhe cron-i (kur dërgon njoftimin).
 */

const SLOTS = ["morning", "noon", "evening"];

/** Njoftimet e përdoruesit lidhen me `reminder_type`; pool-et me `slot`. */
const SLOT_BY_REMINDER = { morning: "morning", midday: "noon", evening: "evening" };

const FUSHAT_E_MEDITIMIT = `m.id, m.title, m.subgroup, m.duration_sec, m.is_premium,
            c.slug AS category_slug, c.name AS category_name`;

/**
 * Dita e rrotullimit — cili zë i listës i takon kësaj date.
 *
 * ⚠️  KALENDARI, JO DITËT E PRAKTIKUARA (kërkesë e klientes, 10 dhjetor 2026).
 *
 *     Deri më sot numëroheshin ditët me të paktën një hap të kryer. Pasoja
 *     ishte se kush nuk i hapte meditimet sot, merrte po ato nesër dhe
 *     pasnesër: ritmi rrinte i ngrirë pikërisht te ata që e kishin humbur.
 *     Tani lista ecën me datën, dhe tre meditimet ndërrohen çdo mëngjes
 *     pavarësisht se ç'u krye dje.
 *
 * ⚠️  E NJËJTA FORMULË SI TE KLIENTI (`src/domain/rhythm.js` → `rotationDay`).
 *     Të dy anët duhet të japin të njëjtin numër për të njëjtën datë, ose
 *     njoftimi i mëngjesit premton një meditim dhe kartela hap një tjetër —
 *     defekt që ka ndodhur tashmë një herë, më 20 nëntor 2026.
 *
 *     Ditët nga 1970-01-01, mbi datën LOKALE të përdoruesit (`localToday`).
 *     Pa pyetje te databaza: data mjafton, dhe një `SELECT` më pak për çdo
 *     njoftim do të thotë një gjë më pak që dështon te cron-i i mëngjesit.
 */
const diteNgaEpoka = (data) => {
  const [y, m, d] = String(data).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

/**
 * Dita e rrotullimit për një përdorues të caktuar.
 *
 * ⚠️  NUMËROHET NGA DITA E TIJ E PARË (14 dhjetor 2026).
 *
 *     Më parë numëroheshin ditët nga 1970-01-01, të njëjta për këdo — pra
 *     tri llogari me "dita 3", "dita 4" dhe "dita 17" merrnin të njëjtat tre
 *     meditime, sepse ishte e njëjta datë. Klientja e pa dhe e kërkoi
 *     ndryshimin: dita 1 e secilit jep zërin e parë të listës.
 *
 *     Mbetet KALENDARI, jo praktika: kush nuk mediton sot, nesër merr të
 *     radhës — jo po ato.
 *
 *     Pa spirancë (përdorues pa `created_at`) kthehet numërimi i vjetër: më
 *     mirë një listë që ecën për të gjithë njësoj sesa një listë e ngrirë
 *     te zëri i parë.
 */
function rotationDay(localDate, startDate = null) {
  const sot = diteNgaEpoka(localDate);
  if (sot === null) return 1;

  const nisja = startDate ? diteNgaEpoka(startDate) : null;
  if (nisja === null) return sot + 1;

  /* Një llogari e hapur "nesër" (ora e serverit para asaj të përdoruesit)
     nuk duhet të japë ditë zero a negative. */
  return Math.max(1, sot - nisja + 1);
}

/**
 * Meditimi i ditës për një çast.
 *
 * ⚠️  RENDITJE E CAKTUAR, JO E RASTËSISHME (kërkesë e klientes, 20 nëntor 2026).
 *
 *     Më parë zgjidhej me `MD5(user + slot + datë + id)` nga një pool i gjerë:
 *     i qëndrueshëm brenda ditës, por i palidhur me ekranin e ritmit, i cili
 *     zgjidhte sipas qëllimit. Pasoja ishte se njoftimi i mëngjesit premtonte
 *     një meditim dhe kartela e ritmit hapte një tjetër.
 *
 *     Tani të dy anët lexojnë të njëjtën listë — ajo këtu te `position`, ajo e
 *     ekranit te `data/dailyRhythmOrder.js` — dhe të njëjtën ditë ritmi.
 *
 * ⚠️  RRUGA E VJETËR MBETET, për rastin kur asnjë rresht i këtij çasti nuk ka
 *     `position`: pra kur `122_ritmi_njoftimet.sql` nuk është ekzekutuar ende.
 *     Pa të, një server i ringarkuar para SQL-së do t'i linte njoftimet pa
 *     meditim fare.
 */
/**
 * ═══════════════════════════════════════════════════════════════
 *  RADHA E CIKLIT TË RADHËS — KOPJE FJALË PËR FJALË
 * ═══════════════════════════════════════════════════════════════
 *
 * ⚠️  BURIMI ËSHTË `src/domain/rhythm.js` → `rhythmIndex`. Këto dy kopje
 *     DUHET të mbeten identike: aplikacioni nuk importon dot nga `api/`, dhe
 *     serveri nuk importon dot nga `src/`. Nëse ndryshon njëra pa tjetrën,
 *     njoftimi i mëngjesit premton një meditim dhe kartela hap një tjetër —
 *     defekti që ka ndodhur tashmë dy herë, më 20 nëntor dhe më 14 dhjetor.
 *
 *     Komentet e plota — pse hapi rri mes 1 dhe `gjatesia - 2`, pse unaza
 *     rrjedh nga cikli i parë, pse hash-it i duhet përzierja përfundimtare —
 *     rrinë te skedari i aplikacionit.
 */
const trazo = (celesi, cikli) => {
  const tekst = `${celesi}:${cikli}`;
  let h = 2166136261;
  for (let i = 0; i < tekst.length; i += 1) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
};

const fillimiICiklit = (cikli, gjatesia, celesi) => {
  if (cikli <= 0 || gjatesia <= 2) return 0;

  let fillimi = 0;
  for (let c = 1; c <= cikli; c += 1) {
    const hap = 1 + (trazo(celesi, c) % (gjatesia - 2));
    fillimi = (fillimi + hap) % gjatesia;
  }
  return fillimi;
};

function rhythmIndex(day, gjatesia, celesi = "") {
  if (!(gjatesia > 0)) return 0;

  const d = Math.max(1, Math.floor(Number(day) || 1)) - 1;
  const cikli = Math.floor(d / gjatesia);
  const brenda = d % gjatesia;

  return (fillimiICiklit(cikli, gjatesia, celesi) + brenda) % gjatesia;
}

async function pickForSlot(userId, slot, localDate, startDate = null) {
  const lista = await query(
    `SELECT ${FUSHAT_E_MEDITIMIT}
       FROM notification_pools p
       JOIN meditations m ON m.id = p.meditation_id
       LEFT JOIN categories c ON c.id = m.category_id
      WHERE p.slot = ? AND m.published_at IS NOT NULL AND p.\`position\` IS NOT NULL
      ORDER BY p.\`position\``,
    [slot]
  );

  if (lista.length > 0) {
    const dita = rotationDay(localDate, startDate);
    /* Cikli i radhës nis nga një zë tjetër — shih `rhythmIndex` më lart.
       `slot` është çelësi, i njëjti që përdor edhe aplikacioni. */
    return lista[rhythmIndex(dita, lista.length, slot)];
  }

  return one(
    `SELECT ${FUSHAT_E_MEDITIMIT}
       FROM notification_pools p
       JOIN meditations m ON m.id = p.meditation_id
       LEFT JOIN categories c ON c.id = m.category_id
      WHERE p.slot = ? AND m.published_at IS NOT NULL
      ORDER BY MD5(CONCAT(?, ?, ?, m.id))
      LIMIT 1`,
    [slot, userId, slot, localDate]
  );
}

/**
 * DITA KUR U HAP LLOGARIA — spiranca e ritmit ditor.
 *
 * ⚠️  LEXOHET NGA DATABAZA KUR `requireAuth` NUK E KA SJELLË.
 *
 *     Ndryshe ky ekran varet nga një skedar i dytë (`src/auth.js`, ku
 *     `created_at` u shtua te SELECT-i i rreshtit të përdoruesit). Po të
 *     ngarkohej vetëm `src/routes/`, spiranca do të vinte `null`, dhe
 *     `rotationDay` do të binte heshtur te formula e vjetër e kalendarit —
 *     pra njoftimi do të tregonte një meditim dhe kartela e ritmit një
 *     tjetër, pikërisht defekti që kjo punë mbylli. Ndodhi më 14 dhjetor
 *     2026, dhe prandaj rruga nuk varet më nga ai skedar.
 *
 * ⚠️  Një kërkesë shtesë vetëm kur mungon: kur `requireAuth` e sjell, nuk
 *     preket databaza fare.
 */
async function hapjaELlogarise(req) {
  if (req.user?.created_at) return req.user.created_at;
  try {
    const row = await one("SELECT created_at FROM users WHERE id = ?", [req.userId]);
    return row?.created_at ?? null;
  } catch {
    return null;
  }
}

/** Data e sotme sipas zonës kohore të përdoruesit — kurrë sipas klientit. */
const localToday = (user) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: user.timezone || "Europe/Tirane" }).format(new Date());

/* ═══════════════ LEXIM PUBLIK ═══════════════ */

/** Përmbajtja e pool-eve — për panelin e admin-it. */
router.get("/content/pools", async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT p.slot, m.id, m.title, m.subgroup, m.duration_sec
         FROM notification_pools p
         JOIN meditations m ON m.id = p.meditation_id
        ORDER BY p.slot, m.subgroup, m.title`
    );
    const pools = { morning: [], noon: [], evening: [] };
    for (const row of rows) pools[row.slot]?.push(row);
    res.json(pools);
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ ME HYRJE ═══════════════ */

const me = express.Router();
me.use(requireAuth);

/**
 * Çfarë do të propozohet sot, për çdo kujtesë të ndezur.
 *
 * Kthen edhe kujtesat e fikura, me `enabled: false` — ekrani i njoftimeve i
 * tregon të gjitha, dhe pa këtë do t'i duhej një kërkesë e dytë për oraret.
 */
me.get("/reminders/today", async (req, res, next) => {
  try {
    const today = localToday(req.user);
    const nisja = await hapjaELlogarise(req);
    const reminders = await query(
      `SELECT reminder_type, time_of_day, is_enabled FROM reminders WHERE user_id = ?`,
      [req.userId]
    );
    const byType = new Map(reminders.map((r) => [r.reminder_type, r]));

    const slots = await Promise.all(
      Object.entries(SLOT_BY_REMINDER).map(async ([reminderType, slot]) => {
        const reminder = byType.get(reminderType);
        return {
          reminder: reminderType,
          slot,
          time: reminder?.time_of_day ?? null,
          enabled: Boolean(reminder?.is_enabled),
          meditation: await pickForSlot(req.userId, slot, today, nisja),
        };
      })
    );

    res.json({ date: today, slots });
  } catch (err) {
    next(err);
  }
});

/** Njoftimet e dërguara — ato që sheh përdoruesi te zilja. */
me.get("/notifications", async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    res.json(
      await query(
        `SELECT id, title, body, type, related_id, is_read, sent_at
           FROM notifications WHERE user_id = ?
          ORDER BY sent_at DESC LIMIT ${limit}`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

me.put("/notifications/:id/read", async (req, res, next) => {
  try {
    /* `user_id` te kushti: pa të, kushdo do të shënonte si të lexuara
       njoftimet e kujtdo — dhe do të merrte vesh se ekzistojnë. */
    await query("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", [
      req.params.id,
      req.userId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/**
 * Fshin një njoftim të vetëm.
 *
 * ⚠️  `user_id` te kushti, si te shënimi si i lexuar: pa të, një id e marrë
 *     me hamendje do të fshinte njoftimin e një tjetri.
 *
 * Fshirje e vërtetë, jo flamur "i fshehur": rreshti i njoftimit nuk mban asgjë
 * që duhet ruajtur pasi përdoruesi e heq — çfarë u dërgua dhe kur, e mban
 * `dedupe_key` derisa dita të mbarojë.
 *
 * ⚠️  Pasojë që duhet ditur: me `dedupe_key` të fshirë bashkë me rreshtin,
 *     cron-i i radhës mund ta rikrijojë të njëjtin njoftim brenda së njëjtës
 *     ditë, nëse ora e kujtesës është ende brenda dritares. Pas asaj dritareje
 *     — pra pak minuta — nuk kthehet më.
 */
me.delete("/notifications/:id", async (req, res, next) => {
  try {
    await query("DELETE FROM notifications WHERE id = ? AND user_id = ?", [
      req.params.id,
      req.userId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

me.put("/notifications/read-all", async (req, res, next) => {
  try {
    await query("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", [
      req.userId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ ADMIN: PËRMBAJTJA E POOL-EVE ═══════════════ */

const admin = express.Router();
admin.use(requireAuth, requireAdmin);

/**
 * Zëvendëson përmbajtjen e një pool-i.
 *
 * Seksioni 9: "Klientët caktojnë vetë cilat meditime hyjnë në secilin pool."
 * Ndaj lista vjen e plotë dhe zëvendëson atë ekzistuese — heqja e një meditimi
 * duhet të jetë po aq e mundur sa shtimi.
 */
admin.put("/pools/:slot", async (req, res, next) => {
  const { slot } = req.params;
  if (!SLOTS.includes(slot)) return res.status(400).json({ error: "Pool i panjohur." });

  const ids = Array.isArray(req.body?.meditationIds) ? req.body.meditationIds : null;
  if (!ids) return res.status(400).json({ error: "`meditationIds` duhet listë." });
  if (ids.length > 500) return res.status(400).json({ error: "Listë tepër e gjatë." });

  try {
    if (ids.length > 0) {
      /* Ekzistenca kontrollohet para fshirjes: një id e gabuar nuk duhet ta
         lërë pool-in bosh — njoftimi i asaj kohe do të pushonte pa u vënë re. */
      const found = await query(
        `SELECT id FROM meditations WHERE id IN (${ids.map(() => "?").join(",")})`,
        ids
      );
      if (found.length !== new Set(ids).size) {
        return res.status(400).json({ error: "Disa meditime nuk u gjetën." });
      }
    }

    await query("DELETE FROM notification_pools WHERE slot = ?", [slot]);
    for (const id of new Set(ids)) {
      await query("INSERT INTO notification_pools (slot, meditation_id) VALUES (?, ?)", [slot, id]);
    }
    res.json({ slot, count: new Set(ids).size });
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ ADMIN: KLASIFIKIMI ═══════════════ */

/**
 * Rikaton teknikën dhe/ose kategorinë e një grupi meditimesh.
 *
 * ⚠️  Vjen një LISTË ID-SH, jo një çelës nën-grupi.
 *
 *     Te aplikacioni grupet identifikohen me "teknikë/nën-grup". Po ta pranonte
 *     serveri ashtu, çelësi do të ndryshonte pikërisht nga veprimi që po bëhet:
 *     sapo teknika zhvendoset, grupi i vjetër nuk ekziston më, dhe një ndryshim
 *     i dytë do të prekte diçka tjetër. Me id-të, veprimi është i njëjti sa
 *     herë të përsëritet.
 *
 *     Të dyja etiketat janë opsionale — klientja mund të ndryshojë vetëm
 *     kategorinë pa e prekur teknikën.
 */
admin.put("/meditations/classification", async (req, res, next) => {
  const ids = Array.isArray(req.body?.meditationIds) ? [...new Set(req.body.meditationIds)] : null;
  const { techniqueSlug = null, categorySlug = null } = req.body ?? {};

  if (!ids || ids.length === 0) return res.status(400).json({ error: "`meditationIds` duhet listë." });
  if (ids.length > 500) return res.status(400).json({ error: "Listë tepër e gjatë." });
  if (!techniqueSlug && !categorySlug) {
    return res.status(400).json({ error: "Duhet të paktën teknika ose kategoria." });
  }

  try {
    /* Slug-ët përkthehen në id PARA shkrimit: një slug i panjohur duhet të
       dështojë me mesazh, jo të shkruajë `NULL` dhe t'i fshehë meditimet nga
       të dyja pamjet. */
    let techniqueId;
    if (techniqueSlug) {
      const row = await one("SELECT id FROM techniques WHERE slug = ?", [techniqueSlug]);
      if (!row) return res.status(400).json({ error: `Teknikë e panjohur: ${techniqueSlug}` });
      techniqueId = row.id;
    }
    let categoryId;
    if (categorySlug) {
      const row = await one("SELECT id FROM categories WHERE slug = ?", [categorySlug]);
      if (!row) return res.status(400).json({ error: `Kategori e panjohur: ${categorySlug}` });
      categoryId = row.id;
    }

    const placeholders = ids.map(() => "?").join(",");
    const found = await query(`SELECT id FROM meditations WHERE id IN (${placeholders})`, ids);
    if (found.length !== ids.length) {
      return res.status(400).json({ error: "Disa meditime nuk u gjetën." });
    }

    const sets = [];
    const params = [];
    if (techniqueId) {
      sets.push("technique_id = ?");
      params.push(techniqueId);
    }
    if (categoryId) {
      sets.push("category_id = ?");
      params.push(categoryId);
    }

    const result = await query(
      `UPDATE meditations SET ${sets.join(", ")} WHERE id IN (${placeholders})`,
      [...params, ...ids]
    );
    res.json({ updated: result.affectedRows ?? 0, techniqueSlug, categorySlug });
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ ADMIN: DEMONSTRIM I MEDALJEVE ═══════════════ */

/**
 * Ndërton një streak të gjatë, që medaljet të shihen pa pritur tri javë.
 *
 * ⚠️  Streak-u rritet HAP PAS HAPI, jo me një `UPDATE` të vetëm.
 *
 *     Medaljet i jep trigger-i sa herë `current_streak` kalon një shumëfish.
 *     Një kërcim 0 → 21 do ta fironte një herë të vetme dhe do të jepte një
 *     bronz, një argjend, një ar — ndërsa specifikimi kërkon SHTATË bronz,
 *     TRE argjend, një ar. Kalimi nëpër çdo vlerë e jep numërimin e saktë.
 *
 *     Vetëm për admin, dhe vetëm mbi llogarinë e vet: një rrugë që fabrikon
 *     shpërblime nuk duhet t'i preket kujtdo.
 */
admin.post("/demo/streak", async (req, res, next) => {
  const days = Number(req.body?.days);
  if (!Number.isInteger(days) || days < 0 || days > 400) {
    return res.status(400).json({ error: "`days` duhet 0–400." });
  }

  try {
    await query("DELETE FROM medals WHERE user_id = ?", [req.userId]);
    await query(
      `INSERT INTO streaks (user_id, current_streak, best_streak, current_streak_started_on,
                            last_meditation_date, total_sessions, total_seconds)
       VALUES (?, 0, 0, CURDATE(), CURDATE(), 0, 0)
       ON DUPLICATE KEY UPDATE current_streak = 0, best_streak = 0,
                               current_streak_started_on = CURDATE()`,
      [req.userId]
    );

    for (let day = 1; day <= days; day += 1) {
      await query(
        `UPDATE streaks
            SET current_streak = ?, best_streak = GREATEST(best_streak, ?)
          WHERE user_id = ?`,
        [day, day, req.userId]
      );
    }

    /*
     * Data e fundit shtyhet dy ditë prapa.
     *
     * ⚠️  Kjo e bën rregullin e prishjes të provueshëm: seanca e radhës (e
     *     sotme) e gjen një boshllëk, ndaj `trg_session_streak` e kthen
     *     `current_streak` te 1 dhe ruan `best_streak` me `GREATEST`. Me datën
     *     e sotme, seanca do të numërohej si e njëjta ditë dhe rregulli nuk do
     *     të shihej fare.
     */
    if (days > 0) {
      await query(
        `UPDATE streaks
            SET last_meditation_date = DATE_SUB(CURDATE(), INTERVAL 2 DAY)
          WHERE user_id = ?`,
        [req.userId]
      );
    }

    const medals = await query(
      "SELECT medal_type, COUNT(*) AS n FROM medals WHERE user_id = ? GROUP BY medal_type",
      [req.userId]
    );
    res.json({ days, medals: Object.fromEntries(medals.map((m) => [m.medal_type, Number(m.n)])) });
  } catch (err) {
    next(err);
  }
});

module.exports = { publicRoutes: router, meRoutes: me, adminRoutes: admin, pickForSlot, SLOT_BY_REMINDER };
