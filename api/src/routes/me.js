const express = require("express");
const { pool, query, one } = require("../db");
const { requireAuth } = require("../auth");
const { POST_FIELDS, flagsFor, attachMedia } = require("../posts");

const router = express.Router();

/**
 * TË DHËNAT PERSONALE
 *
 * ⚠️  KY SKEDAR ZËVENDËSON ROW LEVEL SECURITY-NË.
 *
 *     Te versioni Postgres, databaza vetë ndalonte një përdorues të lexonte
 *     të dhënat e tjetrit — 44 politika që vlenin edhe kur kodi kishte gabim.
 *     MySQL nuk e ka. Ndaj ÇDO query këtu mban `user_id = ?`, dhe ai `user_id`
 *     vjen GJITHMONË nga `req.userId` (token-i), KURRË nga trupi i kërkesës.
 *
 *     Një `WHERE user_id = ?` i harruar në një rrugë të vetme do të thoshte
 *     që kushdo lexon zakonet, gjendjen emocionale dhe historikun e të tjerëve
 *     — pa asnjë gabim, pa asnjë shenjë.
 */

/* Të gjitha rrugët këtu kërkojnë hyrje. */
router.use(requireAuth);

/* ═══════════════ SEANCAT ═══════════════ */

/*
 * A ekziston `meditation_sessions.mood_label`? (migrimi 130)
 *
 * ⚠️  MBAHET MEND VETËM "PO".
 *
 *     Nëse përgjigja "jo" ruhej, atëherë një API i ngarkuar PËRPARA se SQL-ja
 *     të ekzekutohej do ta mbante atë përfundim derisa dikush të rinisnte
 *     Node-in — dhe askush nuk do ta dinte pse kartela rri bosh.
 */
let etiketaOk = false;
async function kaEtiketen() {
  if (etiketaOk) return true;
  try {
    const rows = await query("SHOW COLUMNS FROM meditation_sessions LIKE 'mood_label'");
    etiketaOk = rows.length > 0;
  } catch {
    etiketaOk = false;
  }
  return etiketaOk;
}

/** Etiketa e përjetimit, e pastruar — ose `null`. */
function etiketa(vlera) {
  const tekst = typeof vlera === "string" ? vlera.trim() : "";
  return tekst && tekst.length <= 60 ? tekst : null;
}

router.get("/sessions", async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const me = (await kaEtiketen()) ? "s.mood_label," : "";
    res.json(
      await query(
        `SELECT s.id, s.meditation_id, s.program_id, s.program_day, s.duration_sec,
                s.completed, s.source, s.mood_before, s.mood_after, ${me} s.local_date, s.listened_at,
                m.title AS meditation_title
           FROM meditation_sessions s
           LEFT JOIN meditations m ON m.id = s.meditation_id
          WHERE s.user_id = ?
          ORDER BY s.listened_at DESC
          LIMIT ${limit}`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

/**
 * Sa vonë pranohet një seancë e dëgjuar më parë.
 *
 * ⚠️  SHTATË DITË, DHE JO PA KUFI.
 *
 *     Një seancë që mbaron ndërsa pajisja nuk e arrin dot serverin — pa
 *     rrjet, ose e nxjerrë nga llogaria sepse u hy diku tjetër — ruhet te
 *     telefoni dhe dërgohet pas hyrjes së radhës. Ajo duhet të bjerë te dita
 *     kur u dëgjua, jo te dita kur mbërriti: përndryshe meditimi i së hënës,
 *     i dërguar të mërkurën, do ta linte të hënën bosh dhe vargun të këputur.
 *
 *     Por një çast i dhënë nga klienti është edhe një derë: pa kufi, kushdo
 *     do të shkruante seanca për çdo ditë të vitit dhe do të ndërtonte një
 *     varg që s'e ka jetuar. Shtatë ditë mjaftojnë për një fundjavë pa rrjet
 *     dhe e mbajnë abuzimin te një javë.
 */
const VONESA_MAX_MS = 7 * 24 * 60 * 60 * 1000;
/* Ora e telefonit mund të jetë pak përpara asaj të serverit. */
const PERPARA_MAX_MS = 5 * 60 * 1000;

/**
 * Çasti i dëgjimit siç e dha klienti.
 *
 * @returns {{ sekonda: number }|{ gabim: string }|null} `null` kur nuk u dha
 */
function castiIDegjimit(vlera) {
  if (vlera === null || vlera === undefined || vlera === "") return null;
  const ms = typeof vlera === "string" ? Date.parse(vlera) : NaN;
  if (!Number.isFinite(ms)) return { gabim: "invalid" };

  const tani = Date.now();
  if (ms > tani + PERPARA_MAX_MS) return { gabim: "future" };
  if (ms < tani - VONESA_MAX_MS) return { gabim: "too_old" };

  /* Sekonda të plota: `DATETIME` nuk mban thyesa, dhe krahasimi i dërgimit
     të dyfishtë më poshtë duhet të gjejë saktësisht atë që u shkrua. */
  return { sekonda: Math.floor(Math.min(ms, tani) / 1000) };
}

/**
 * Regjistron një seancë të dëgjuar.
 *
 * `local_date` llogaritet KËTU nga zona kohore e përdoruesit, jo merret nga
 * klienti: një telefon me orë të gabuar — ose një kërkesë e ndërtuar me dorë —
 * do të mund të shpikte ditë dhe të fryhte streak-un.
 *
 * `listened_at` pranohet vetëm brenda kufijve të `castiIDegjimit`, dhe dita
 * nxirret prej tij këtu — klienti jep një çast, kurrë një datë.
 */
router.post("/sessions", async (req, res, next) => {
  try {
    const {
      meditation_id = null,
      sound_id = null,
      program_id = null,
      program_day = null,
      duration_sec,
      completed = false,
      source = "library",
      mood_before = null,
      mood_after = null,
      mood_label = null,
      listened_at = null,
    } = req.body ?? {};

    if (!Number.isInteger(duration_sec) || duration_sec < 0) {
      return res.status(400).json({ error: "`duration_sec` duhet numër jo-negativ." });
    }

    const casti = castiIDegjimit(listened_at);
    if (casti?.gabim) {
      /* 422, jo 400: klienti e dallon dhe e heq nga radha, në vend që ta
         ridërgojë përgjithmonë një seancë që nuk do të pranohet kurrë. */
      return res.status(422).json({
        error: "Seanca është jashtë afatit në të cilin mund të regjistrohet.",
        code: casti.gabim === "too_old" ? "session_too_old" : "session_time_invalid",
      });
    }

    const tz = req.user.timezone || "Europe/Tirane";
    const kur = casti ? new Date(casti.sekonda * 1000) : new Date();
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(kur);

    /*
     * ⚠️  E NJËJTA SEANCË NUK SHKRUHET DY HERË.
     *
     *     Radha e telefonit e ridërgon një seancë kur nuk mori përgjigje — por
     *     "pa përgjigje" nuk do të thotë "pa shkrim": kërkesa mund të ketë
     *     mbërritur dhe vetëm kthimi të ketë humbur. Çasti i dëgjimit është i
     *     njëjtë te të dy dërgimet, ndaj shërben si shenjë njohjeje.
     *
     *     `FROM_UNIXTIME`, jo një `Date` i lidhur: pool-i i shkruan datat në
     *     UTC, kurse `CURRENT_TIMESTAMP` i kolonës ndjek orën e serverit. Kështu
     *     të dyja rrugët flasin të njëjtën orë.
     */
    if (casti) {
      const ekziston = await one(
        `SELECT id, DATE_FORMAT(local_date, '%Y-%m-%d') AS local_date
           FROM meditation_sessions
          WHERE user_id = ? AND listened_at = FROM_UNIXTIME(?) AND meditation_id <=> ?
          LIMIT 1`,
        [req.userId, casti.sekonda, meditation_id]
      );
      if (ekziston) {
        return res.status(200).json({
          id: ekziston.id,
          local_date: ekziston.local_date,
          streak: await gjendjaEVargut(req.userId, tz),
          duplicate: true,
        });
      }
    }

    const id = (await one("SELECT UUID() AS id")).id;
    const fjala = (await kaEtiketen()) ? etiketa(mood_label) : undefined;
    await query(
      `INSERT INTO meditation_sessions
         (id, user_id, meditation_id, sound_id, program_id, program_day,
          duration_sec, completed, source, mood_before, mood_after,
          ${fjala === undefined ? "" : "mood_label,"} local_date
          ${casti ? ", listened_at" : ""})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${fjala === undefined ? "" : "?,"} ?
               ${casti ? ", FROM_UNIXTIME(?)" : ""})`,
      [id, req.userId, meditation_id, sound_id, program_id, program_day,
       duration_sec, completed ? 1 : 0, source, mood_before, mood_after,
       ...(fjala === undefined ? [] : [fjala]), localDate,
       ...(casti ? [casti.sekonda] : [])]
    );

    const streak = await gjendjaEVargut(req.userId, tz);
    await pasqyroVargun(req.userId, streak);
    res.status(201).json({ id, local_date: localDate, streak });
  } catch (err) {
    next(err);
  }
});

/**
 * Shënon përjetimin e një seance të regjistruar.
 *
 * ⚠️  KJO RRUGË EKZISTON SEPSE RADHA ËSHTË E KUNDERT.
 *
 *     Seanca shkruhet sapo meditimi mbaron; pyetja "Si u ndjeve?" vjen pas
 *     saj, kur rreshti është tashmë në databazë. Pa këtë përditësim,
 *     zgjedhja e njeriut do të mbetej vetëm te telefoni i tij dhe do të
 *     zhdukej me rifreskimin e parë të faqes.
 */
router.put("/sessions/:id/mood", async (req, res, next) => {
  try {
    if (!(await kaEtiketen())) {
      return res.status(503).json({ error: "Kolona `mood_label` nuk ekziston ende." });
    }

    const fjala = etiketa(req.body?.mood_label);
    if (!fjala) return res.status(400).json({ error: "`mood_label` duhet 1–60 shenja." });

    const nota = Number(req.body?.mood_after);
    const vlera = Number.isInteger(nota) && nota >= 1 && nota <= 5 ? nota : null;

    /* `user_id` nga token-i: pa të, kushdo do të shkruante mbi seancën e tjetrit. */
    const r = await query(
      `UPDATE meditation_sessions
          SET mood_label = ?, mood_after = COALESCE(?, mood_after)
        WHERE id = ? AND user_id = ?`,
      [fjala, vlera, req.params.id, req.userId]
    );

    if (!r.affectedRows) return res.status(404).json({ error: "Seanca nuk u gjet." });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ STREAK DHE MEDALJE ═══════════════ */

/*
 * ⚠️  TË DYJA LLOGARITEN NGA HISTORIKU I SEANCAVE, NË ÇDO LEXIM (16 dhjetor 2026).
 *
 *     Deri atë ditë i mbanin dy trigger-a: njëri e rriste `streaks.current_streak`
 *     kur shkruhej një seancë, tjetri jepte një medalje kur ai numër kalonte një
 *     shumëfish. Pra numri ishte një GJENDJE e ruajtur, jo një përfundim — dhe
 *     një gjendje e ruajtur gabon sapo diçka nuk shkon sipas radhës:
 *
 *       · klienti raportoi një llogari me 7 seanca te serveri, tri ditë rresht,
 *         dhe varg 0 pa asnjë medalje;
 *       · një seancë që mbërrin me vonesë (shih `castiIDegjimit`) e gjente
 *         trigger-in me datë më të re se e saja, dhe ai e kthente vargun te 1;
 *       · trigger-at mund të mungojnë fare te një databazë e importuar pa ta,
 *         dhe asgjë nuk e tregon.
 *
 *     Seancat janë e vetmja e vërtetë. Ditët me të paktën një seancë të kryer
 *     ndahen në vargje ditësh rresht; vargu i fundit është i tanishmi, më i
 *     gjati është rekordi, dhe çdo varg jep medaljet e veta. Asnjë pajisje,
 *     asnjë hyrje dhe asnjë radhë mbërritjeje nuk hyn në llogari.
 *
 *     I NJËJTI RREGULL SI TE `src/domain/medals.js` — bronz çdo 3 ditë, argjend
 *     çdo 7, ar çdo 21, brenda secilit varg. Nëse njëra anë ndryshon, ekrani pa
 *     rrjet dhe ai me rrjet do të tregojnë dy numra.
 *
 *     Tabelat `streaks` dhe `medals` mbeten, por nuk lexohen më këtu.
 *     `pasqyroVargun` e mban `streaks` të përditësuar për panelin e admin-it.
 */

const DITE_MS = 86400000;
const numriIDites = (celesi) => Math.round(Date.parse(`${celesi}T00:00:00Z`) / DITE_MS);
const celesiIDites = (numri) => new Date(numri * DITE_MS).toISOString().slice(0, 10);

const MEDALJET = [
  { lloji: "bronze", cdo: 3 },
  { lloji: "silver", cdo: 7 },
  { lloji: "gold", cdo: 21 },
];

/** Ditët me të paktën një seancë të kryer, me totalet e tyre. */
async function ditetEMeditimit(userId) {
  /* `DATE_FORMAT`, që dita të vijë si tekst dhe të mos kalojë nga asnjë
     përkthim zone kohore. */
  const rows = await query(
    `SELECT DATE_FORMAT(local_date, '%Y-%m-%d') AS dita,
            COUNT(*) AS seanca, COALESCE(SUM(duration_sec), 0) AS sekonda
       FROM meditation_sessions
      WHERE user_id = ? AND completed = 1
      GROUP BY local_date
      ORDER BY local_date`,
    [userId]
  );
  return rows.map((r) => ({
    dita: r.dita,
    numri: numriIDites(r.dita),
    seanca: Number(r.seanca) || 0,
    sekonda: Number(r.sekonda) || 0,
  }));
}

/** Vargjet e ditëve rresht, nga më i vjetri. */
function vargjet(ditet) {
  const dalin = [];
  for (const { numri } of ditet) {
    const fundit = dalin[dalin.length - 1];
    if (fundit && numri === fundit.fund + 1) {
      fundit.fund = numri;
      fundit.gjatesia += 1;
    } else if (!fundit || numri > fundit.fund) {
      dalin.push({ nisje: numri, fund: numri, gjatesia: 1 });
    }
  }
  return dalin;
}

const sotPer = (tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

/**
 * Gjendja e vargut, në formën që kishte rreshti i `streaks`.
 *
 * Vargu quhet i gjallë nëse mbyllet sot ose dje: dita e sotme mund të jetë
 * ende pa u medituar, ndaj nuk këputet në mesnatë — këputet kur kalon një
 * ditë e tërë pa meditim.
 */
async function gjendjaEVargut(userId, tz) {
  const ditet = await ditetEMeditimit(userId);
  const runs = vargjet(ditet);
  const fundit = runs[runs.length - 1] ?? null;
  const sot = numriIDites(sotPer(tz));
  const gjalle = Boolean(fundit) && (fundit.fund === sot || fundit.fund === sot - 1);
  const sekonda = ditet.reduce((s, d) => s + d.sekonda, 0);

  return {
    user_id: userId,
    current_streak: gjalle ? fundit.gjatesia : 0,
    best_streak: runs.reduce((m, r) => Math.max(m, r.gjatesia), 0),
    last_meditation_date: fundit ? celesiIDites(fundit.fund) : null,
    current_streak_started_on: gjalle ? celesiIDites(fundit.nisje) : null,
    total_sessions: ditet.reduce((s, d) => s + d.seanca, 0),
    total_seconds: sekonda,
    total_minutes: Math.floor(sekonda / 60),
  };
}

/**
 * Kopjon gjendjen e llogaritur te `streaks`.
 *
 * Paneli i admin-it e lexon atë tabelë për listën e përdoruesve. Dështimi nuk
 * e ndal seancën: tabela është pasqyrë, jo burim.
 */
async function pasqyroVargun(userId, g) {
  try {
    await query(
      `INSERT INTO streaks (user_id, current_streak, best_streak, current_streak_started_on,
                            last_meditation_date, total_sessions, total_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         current_streak = VALUES(current_streak),
         best_streak = VALUES(best_streak),
         current_streak_started_on = VALUES(current_streak_started_on),
         last_meditation_date = VALUES(last_meditation_date),
         total_sessions = VALUES(total_sessions),
         total_seconds = VALUES(total_seconds)`,
      [userId, g.current_streak, g.best_streak, g.current_streak_started_on,
       g.last_meditation_date, g.total_sessions, g.total_seconds]
    );
  } catch (err) {
    console.warn("[me] pasqyra e vargut nuk u shkrua:", err?.message);
  }
}

router.get("/streak", async (req, res, next) => {
  try {
    res.json(await gjendjaEVargut(req.userId, req.user.timezone || "Europe/Tirane"));
  } catch (err) {
    next(err);
  }
});

/**
 * Medaljet, një rresht për secilën — më e reja e para.
 *
 * Ato të një vargu të këputur MBETEN: çdo varg i historikut i jep të vetat,
 * dhe historiku nuk fshihet.
 */
router.get("/medals", async (req, res, next) => {
  try {
    const runs = vargjet(await ditetEMeditimit(req.userId));
    const lista = [];

    for (const run of runs) {
      for (let dita = 1; dita <= run.gjatesia; dita += 1) {
        for (const { lloji, cdo } of MEDALJET) {
          if (dita % cdo !== 0) continue;
          lista.push({
            medal_type: lloji,
            reason: `${dita} ditë rresht`,
            streak_day: dita,
            earned_at: celesiIDites(run.nisje + dita - 1),
          });
        }
      }
    }

    lista.sort((a, b) => (a.earned_at < b.earned_at ? 1 : a.earned_at > b.earned_at ? -1 : 0));
    res.json(lista);
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ TË PREFERUARAT DHE SHKARKIMET ═══════════════ */

/*
 * Të dyja listat shkruhen veçmas, me emrat e tabelave TË SHKRUAR.
 *
 * Versioni i parë i gjeneronte me një cikël dhe `${table}` brenda SQL-së.
 * Emri vinte nga një listë e ngurtë, ndaj nuk ishte rrezik atëherë — por
 * interpolimi i një emri tabele është pikërisht modeli që bëhet injeksion
 * ditën që dikush e lidh me një parametër kërkese. Përveç kësaj, SQL-ja e
 * shkruar plot mund të kërkohet me `grep`; ajo e gjeneruar jo.
 */

router.get("/favorites", async (req, res, next) => {
  try {
    res.json(
      await query(
        `SELECT m.id, m.title, m.duration_sec, m.cover_url, m.is_premium, f.created_at
           FROM favorites f
           JOIN meditations m ON m.id = f.meditation_id
          WHERE f.user_id = ?
          ORDER BY f.created_at DESC`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

/*
 * `INSERT IGNORE` mbështetet te çelësi unik (user_id, meditation_id): shtimi
 * dy herë nuk krijon dublikatë dhe nuk jep gabim.
 *
 * ⚠️  POR `IGNORE` e zbret edhe shkeljen e çelësit të huaj në paralajmërim.
 *     Pra një `meditation_id` që nuk ekziston kthente `204` — sukses i rremë,
 *     pa asnjë rresht të shkruar. Aplikacioni e tregonte zemrën të kuqe,
 *     ndërsa te pajisja tjetër ajo zhdukej, dhe asgjë nuk e shënonte gabimin.
 *
 *     Prandaj ekzistenca kontrollohet e para. Kjo është një query më shumë,
 *     dhe ia vlen: një shkrim që dështon duhet të thotë se dështoi.
 */
async function requireMeditation(id) {
  const row = await one("SELECT id FROM meditations WHERE id = ?", [id]);
  return Boolean(row);
}
router.put("/favorites/:meditationId", async (req, res, next) => {
  try {
    if (!(await requireMeditation(req.params.meditationId))) {
      return res.status(404).json({ error: "Meditimi nuk u gjet." });
    }
    const id = (await one("SELECT UUID() AS id")).id;
    await query("INSERT IGNORE INTO favorites (id, user_id, meditation_id) VALUES (?, ?, ?)", [
      id,
      req.userId,
      req.params.meditationId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.delete("/favorites/:meditationId", async (req, res, next) => {
  try {
    await query("DELETE FROM favorites WHERE user_id = ? AND meditation_id = ?", [
      req.userId,
      req.params.meditationId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.get("/downloads", async (req, res, next) => {
  try {
    res.json(
      await query(
        `SELECT m.id, m.title, m.duration_sec, m.cover_url, m.is_premium, d.downloaded_at
           FROM downloads d
           JOIN meditations m ON m.id = d.meditation_id
          WHERE d.user_id = ?
          ORDER BY d.downloaded_at DESC`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

router.put("/downloads/:meditationId", async (req, res, next) => {
  try {
    if (!(await requireMeditation(req.params.meditationId))) {
      return res.status(404).json({ error: "Meditimi nuk u gjet." });
    }
    const id = (await one("SELECT UUID() AS id")).id;
    await query("INSERT IGNORE INTO downloads (id, user_id, meditation_id) VALUES (?, ?, ?)", [
      id,
      req.userId,
      req.params.meditationId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.delete("/downloads/:meditationId", async (req, res, next) => {
  try {
    await query("DELETE FROM downloads WHERE user_id = ? AND meditation_id = ?", [
      req.userId,
      req.params.meditationId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ POSTIMET: PËLQIMET DHE TË RUAJTURAT ═══════════════ */

/*
 * Pëlqimi dhe ruajtja janë të DY VEPRIME të veçanta mbi të njëjtin postim,
 * me dy tabela të veçanta (`post_reactions`, `post_saves`) — sepse janë
 * pyetje të ndryshme: "ma pëlqen" e shohin të gjithë si numër, "e ruajta" e
 * shoh vetëm unë te lista ime.
 *
 * ⚠️  `reaction_count` te postimi NUK shkruhet nga këtu. E përditëson
 *     trigger-i (`mysql/02_triggers.sql`), duke rinumëruar tabelën — pra numri
 *     mbetet i saktë edhe nëse dy pëlqime mbërrijnë njëkohësisht, dhe nuk
 *     devijon kurrë nga rreshtat e vërteta. Një `count = count + 1` i shkruar
 *     me dorë do të devijonte me kohë, dhe kthimi mbrapsht do të ishte i
 *     pamundur pa rinumëruar gjithsesi.
 *
 * ⚠️  Ekzistenca e postimit kontrollohet PARA shkrimit, për të njëjtën arsye
 *     si te të preferuarat: `INSERT IGNORE` e zbret shkeljen e çelësit të huaj
 *     në paralajmërim, ndaj një id e panjohur do të kthente `204` — sukses i
 *     rremë, pa asnjë rresht të shkruar.
 */
async function postExists(id) {
  const row = await one("SELECT id FROM community_posts WHERE id = ? AND is_published = 1", [id]);
  return Boolean(row);
}

/** Vetëm id-të — aplikacioni i mban si `{ postId: data }`. */
router.get("/post-likes", async (req, res, next) => {
  try {
    res.json(
      await query(
        `SELECT r.post_id AS id, r.created_at
           FROM post_reactions r
           JOIN community_posts p ON p.id = r.post_id AND p.is_published = 1
          WHERE r.user_id = ?
          ORDER BY r.created_at DESC`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

router.put("/post-likes/:postId", async (req, res, next) => {
  try {
    if (!(await postExists(req.params.postId))) {
      return res.status(404).json({ error: "Postimi nuk u gjet." });
    }
    const id = (await one("SELECT UUID() AS id")).id;
    await query(
      "INSERT IGNORE INTO post_reactions (id, user_id, post_id, reaction_type) VALUES (?, ?, ?, 'like')",
      [id, req.userId, req.params.postId]
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.delete("/post-likes/:postId", async (req, res, next) => {
  try {
    await query("DELETE FROM post_reactions WHERE user_id = ? AND post_id = ?", [
      req.userId,
      req.params.postId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/**
 * Postimet e ruajtura — TË PLOTA, jo vetëm id-të.
 *
 * ⚠️  Ndryshe nga pëlqimet: lista e të ruajturave vizatohet te profili edhe
 *     kur postimi ka rrëshqitur jashtë feed-it (ai kthen 50 të fundit). Po të
 *     ktheheshin vetëm id-të, një postim i ruajtur para një muaji do të dukej
 *     si rresht bosh — ose do të zhdukej pa shpjegim.
 */
router.get("/post-saves", async (req, res, next) => {
  try {
    const flags = flagsFor(req.userId);
    const posts = await query(
      `SELECT ${POST_FIELDS}, s.created_at, ${flags.sql}
         FROM post_saves s
         JOIN community_posts p ON p.id = s.post_id
         LEFT JOIN meditations m ON m.id = p.meditation_id
        WHERE s.user_id = ? AND p.is_published = 1
        ORDER BY s.created_at DESC`,
      [...flags.params, req.userId]
    );
    res.json(await attachMedia(posts));
  } catch (err) {
    next(err);
  }
});

router.put("/post-saves/:postId", async (req, res, next) => {
  try {
    if (!(await postExists(req.params.postId))) {
      return res.status(404).json({ error: "Postimi nuk u gjet." });
    }
    const id = (await one("SELECT UUID() AS id")).id;
    await query("INSERT IGNORE INTO post_saves (id, user_id, post_id) VALUES (?, ?, ?)", [
      id,
      req.userId,
      req.params.postId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.delete("/post-saves/:postId", async (req, res, next) => {
  try {
    await query("DELETE FROM post_saves WHERE user_id = ? AND post_id = ?", [
      req.userId,
      req.params.postId,
    ]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ KUJTESAT ═══════════════ */

router.get("/reminders", async (req, res, next) => {
  try {
    res.json(
      await query(
        `SELECT reminder_type, time_of_day, is_enabled,
                on_mon, on_tue, on_wed, on_thu, on_fri, on_sat, on_sun
           FROM reminders WHERE user_id = ? ORDER BY FIELD(reminder_type,'morning','midday','evening')`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

router.put("/reminders/:type", async (req, res, next) => {
  try {
    const { type } = req.params;
    if (!["morning", "midday", "evening"].includes(type)) {
      return res.status(400).json({ error: "Çast i panjohur." });
    }

    const { time_of_day = null, is_enabled = null } = req.body ?? {};
    await query(
      `UPDATE reminders
          SET time_of_day = COALESCE(?, time_of_day),
              is_enabled = COALESCE(?, is_enabled)
        WHERE user_id = ? AND reminder_type = ?`,
      [time_of_day, is_enabled === null ? null : Number(Boolean(is_enabled)), req.userId, type]
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ ZAKONET DHE GJENDJA ═══════════════ */

router.get("/habits", async (req, res, next) => {
  try {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    res.json(
      await query(
        `SELECT \`date\`, habit_type, value FROM habits
          WHERE user_id = ? AND \`date\` >= DATE_SUB(CURDATE(), INTERVAL ${days} DAY)
          ORDER BY \`date\` DESC`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

/**
 * Shënon një zakon.
 *
 * Data NUK merret nga kërkesa: seksioni 10 e kërkon që ditët e kaluara të mos
 * plotësohen dot, dhe kufiri duhet të qëndrojë edhe kur klienti ka gabim.
 */
router.put("/habits/:type", async (req, res, next) => {
  try {
    const value = Number(req.body?.value ?? 1);
    const id = (await one("SELECT UUID() AS id")).id;
    const tz = req.user.timezone || "Europe/Tirane";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

    await query(
      `INSERT INTO habits (id, user_id, \`date\`, habit_type, value)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value)`,
      [id, req.userId, today, req.params.type, value]
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.get("/moods", async (req, res, next) => {
  try {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    res.json(
      await query(
        `SELECT \`date\`, mood_score, mood_label, energy_level FROM moods
          WHERE user_id = ? AND \`date\` >= DATE_SUB(CURDATE(), INTERVAL ${days} DAY)
          ORDER BY \`date\` DESC`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

router.put("/moods", async (req, res, next) => {
  try {
    const score = Number(req.body?.mood_score);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      return res.status(400).json({ error: "`mood_score` duhet 1–5." });
    }

    const id = (await one("SELECT UUID() AS id")).id;
    const tz = req.user.timezone || "Europe/Tirane";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

    await query(
      `INSERT INTO moods (id, user_id, \`date\`, mood_score, mood_label)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE mood_score = VALUES(mood_score), mood_label = VALUES(mood_label)`,
      [id, req.userId, today, score, req.body?.mood_label ?? null]
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ KARTELA ME FYTYRA ═══════════════ */

/*
 * Gjendja e ditës me pesë fytyra — tabela `face_moods` (migrimi 135).
 *
 * ⚠️  E NDARË NGA `moods`: ajo mban përgjigjen pas seancës. Shih migrimin.
 *
 * ⚠️  PA TABELËN, 503 — JO NJË LISTË BOSH.
 *
 *     Aplikacioni e trajton përgjigjen e serverit si të vërtetën dhe e
 *     zëvendëson me të atë që mban pajisja. Një `[]` nga një API i ngarkuar
 *     para se SQL-ja të ekzekutohej do t'i fshinte fytyrat e ruajtura te
 *     telefoni. Me 503 ato mbeten aty ku janë derisa tabela të ekzistojë.
 */
const paTabele = (err) => err?.code === "ER_NO_SUCH_TABLE";

router.get("/faces", async (req, res, next) => {
  try {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    res.json(
      await query(
        `SELECT DATE_FORMAT(\`date\`, '%Y-%m-%d') AS \`date\`, score FROM face_moods
          WHERE user_id = ? AND \`date\` >= DATE_SUB(CURDATE(), INTERVAL ${days} DAY)
          ORDER BY \`date\` DESC`,
        [req.userId]
      )
    );
  } catch (err) {
    if (paTabele(err)) return res.status(503).json({ error: "Tabela `face_moods` nuk ekziston ende." });
    next(err);
  }
});

router.put("/faces", async (req, res, next) => {
  try {
    const score = Number(req.body?.score);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      return res.status(400).json({ error: "`score` duhet 1–5." });
    }

    const tz = req.user.timezone || "Europe/Tirane";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

    /*
     * Dita është e sotmja, përveç kur klienti sjell një ditë të shkuar.
     *
     * ⚠️  DERI SHTATË DITË PRAPA, KURRË NË TË ARDHMEN.
     *
     *     Ekziston për një rast të vetëm: fytyrat që rrinin vetëm te pajisja
     *     para kësaj tabele duhet të ngjiten te serveri herën e parë, me ditën
     *     e tyre. I njëjti afat si te seancat e vonuara.
     */
    let dita = today;
    const kerkuar = req.body?.date;
    if (typeof kerkuar === "string" && /^\d{4}-\d{2}-\d{2}$/.test(kerkuar) && kerkuar !== today) {
      const diff = numriIDites(today) - numriIDites(kerkuar);
      if (!Number.isFinite(diff) || diff < 0 || diff > 7) {
        return res.status(422).json({ error: "Dita është jashtë afatit.", code: "date_out_of_range" });
      }
      dita = kerkuar;
    }

    const id = (await one("SELECT UUID() AS id")).id;
    await query(
      `INSERT INTO face_moods (id, user_id, \`date\`, score)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE score = VALUES(score)`,
      [id, req.userId, dita, score]
    );
    res.status(204).end();
  } catch (err) {
    if (paTabele(err)) return res.status(503).json({ error: "Tabela `face_moods` nuk ekziston ende." });
    next(err);
  }
});

/* ═══════════════ RRUGËTIMI I PROGRAMEVE ═══════════════ */

router.get("/journey", async (req, res, next) => {
  try {
    const progress = await query(
      `SELECT program_id, current_day, total_days_completed, started_at, last_activity_at
         FROM user_program_progress WHERE user_id = ?`,
      [req.userId]
    );
    const completions = await query(
      `SELECT program_id, day_number, completed_at
         FROM user_program_day_completions WHERE user_id = ? ORDER BY day_number`,
      [req.userId]
    );
    res.json({ progress, completions });
  } catch (err) {
    next(err);
  }
});

router.post("/journey/:programId/start", async (req, res, next) => {
  try {
    const id = (await one("SELECT UUID() AS id")).id;
    await query(
      `INSERT IGNORE INTO user_program_progress (id, user_id, program_id) VALUES (?, ?, ?)`,
      [id, req.userId, req.params.programId]
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/**
 * Shënon një ditë të rrugëtimit si të kryer.
 *
 * Rregulli "një ndalesë në ditë" zbatohet KËTU, jo vetëm te aplikacioni:
 * përndryshe një kërkesë e përsëritur do ta mbaronte programin 7-ditor brenda
 * një minute.
 */
router.post("/journey/:programId/complete/:day", async (req, res, next) => {
  try {
    const day = Number(req.params.day);
    if (!Number.isInteger(day) || day < 1) return res.status(400).json({ error: "Ditë e pavlefshme." });

    const tz = req.user.timezone || "Europe/Tirane";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

    const usedToday = await one(
      `SELECT 1 AS yes FROM user_program_day_completions
        WHERE user_id = ? AND program_id = ? AND DATE(completed_at) = ?`,
      [req.userId, req.params.programId, today]
    );
    if (usedToday) {
      return res.status(409).json({ error: "Një ndalesë në ditë. Kthehu nesër." });
    }

    await query(
      `INSERT IGNORE INTO user_program_day_completions (user_id, program_id, day_number)
       VALUES (?, ?, ?)`,
      [req.userId, req.params.programId, day]
    );
    res.status(201).json({ day, completed_on: today });
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ SEANCAT E NDËRTUARA (Krijo) ═══════════════ */

/*
 * Një seancë e ndërtuar është `creations` + hapat e saj te `creation_steps`.
 *
 * ⚠️  Të dyja shkruhen brenda NJË transaksioni. Pa të, një dështim te hapi i
 *     tretë do të linte një seancë me dy hapa — e ruajtur, e dukshme, dhe e
 *     gabuar. Më mirë të mos ruhet fare sesa të ruhet gjysma.
 */
router.get("/creations", async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT c.id, c.name, c.goal, c.generation_type, c.total_duration_sec, c.created_at,
              s.step_order, s.meditation_id, m.title AS step_title, m.duration_sec AS step_sec
         FROM creations c
         LEFT JOIN creation_steps s ON s.creation_id = c.id
         LEFT JOIN meditations m ON m.id = s.meditation_id
        WHERE c.user_id = ?
        ORDER BY c.created_at DESC, s.step_order`,
      [req.userId]
    );

    /* Grupimi bëhet këtu, jo te klienti: JOIN-i kthen një rresht për hap. */
    const byId = new Map();
    for (const row of rows) {
      if (!byId.has(row.id)) {
        byId.set(row.id, {
          id: row.id,
          name: row.name,
          goal: row.goal,
          generation_type: row.generation_type,
          total_duration_sec: row.total_duration_sec,
          created_at: row.created_at,
          steps: [],
        });
      }
      if (row.meditation_id) {
        byId.get(row.id).steps.push({
          order: row.step_order,
          meditation_id: row.meditation_id,
          title: row.step_title,
          duration_sec: row.step_sec,
        });
      }
    }
    res.json([...byId.values()]);
  } catch (err) {
    next(err);
  }
});

router.post("/creations", async (req, res, next) => {
  const { name, goal = null, generation_type = "manual", steps } = req.body ?? {};

  if (!name || typeof name !== "string" || name.trim().length === 0) {
    return res.status(400).json({ error: "Seanca duhet të ketë një emër." });
  }
  if (!Array.isArray(steps) || steps.length === 0) {
    return res.status(400).json({ error: "Seanca duhet të ketë të paktën një hap." });
  }
  if (steps.length > 40) {
    return res.status(400).json({ error: "Shumë hapa për një seancë." });
  }
  if (!["manual", "ai_generated"].includes(generation_type)) {
    return res.status(400).json({ error: "`generation_type` i panjohur." });
  }

  const connection = await pool.getConnection();
  try {
    /*
     * Hapat verifikohen PARA se të nisë transaksioni.
     *
     * Pa këtë, një id e panjohur do të rrëzohej te çelësi i huaj dhe klienti do
     * të merrte "Gabim i brendshëm" — pa e ditur kurrë cili hap ishte problemi.
     */
    const ids = steps.map((s) => s?.meditation_id).filter(Boolean);
    if (ids.length !== steps.length) {
      return res.status(400).json({ error: "Çdo hap duhet të ketë një meditim." });
    }
    const [found] = await connection.query(
      `SELECT id FROM meditations WHERE id IN (${ids.map(() => "?").join(",")})`,
      ids
    );
    const known = new Set(found.map((r) => r.id));
    const missing = [...new Set(ids)].filter((id) => !known.has(id));
    if (missing.length > 0) {
      return res.status(400).json({ error: `Hapa të panjohur: ${missing.length}` });
    }

    const [[{ id }]] = await connection.query("SELECT UUID() AS id");
    const total = steps.reduce((sum, s) => sum + (Number(s.duration_sec) || 0), 0);

    await connection.beginTransaction();
    await connection.query(
      `INSERT INTO creations (id, user_id, name, goal, generation_type, total_duration_sec, is_saved)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [id, req.userId, name.trim().slice(0, 160), goal, generation_type, total]
    );
    for (const [i, step] of steps.entries()) {
      await connection.query(
        `INSERT INTO creation_steps (creation_id, meditation_id, step_order) VALUES (?, ?, ?)`,
        [id, step.meditation_id, i + 1]
      );
    }
    await connection.commit();

    res.status(201).json({ id, total_duration_sec: total, steps: steps.length });
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
});

router.delete("/creations/:id", async (req, res, next) => {
  try {
    /* `user_id` te kushti: pa të, kushdo do të fshinte seancat e kujtdo. */
    await query("DELETE FROM creations WHERE id = ? AND user_id = ?", [req.params.id, req.userId]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
