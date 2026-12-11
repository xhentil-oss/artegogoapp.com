const express = require("express");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { query, one } = require("../db");
const { requireAuth, requireAdmin } = require("../auth");

/**
 * ═══════════════════════════════════════════════════════════════
 *  MEDITIMET NGA PANELI — krijimi, redaktimi, publikimi
 * ═══════════════════════════════════════════════════════════════
 *
 * Deri tani çdo meditim i ri kërkonte një skedar SQL të shkruar me dorë, një
 * ngarkim FTP dhe një rrotullim te phpMyAdmin. Kjo do të thoshte se klientja
 * nuk shtonte dot asnjë meditim pa programues. Këtu e bën vetë: titull,
 * përshkrim, teknikë, kategori, kopertinë, audio — dhe publikim.
 *
 * ⚠️  LEXIMI MBETET TE `content.js`. Kjo rrugë vetëm SHKRUAN. Po ta kthente
 *     edhe listën publike, do të ekzistonin dy përkufizime të "çfarë është
 *     një meditim i botuar" — dhe ai i dyti do të harrohej kur ndryshonte i
 *     pari (shih `is_block = 0` dhe `published_at IS NOT NULL`).
 *
 * ⚠️  SKEDARET SHKOJNE ATY KU RRINE TE TJERET, jo te nje dosje e re.
 *
 *     Audioja te `meditime/<praktika>/`, kopertina te `kopertina/` — pra
 *     pikerisht ku i la importi fillestar dhe ku i pret `AUDIO_BASE_URL`.
 *     Kerkese e klientes (10 dhjetor 2026), dhe e vetmja forme qe punon:
 *     rruga e ruajtur te `audio_url` i jepet `/audio/:id`, qe e bashkon me
 *     `AUDIO_BASE_URL` — nje dosje e trete do te kerkonte nje rregull te
 *     dyte sherbimi te Apache-ja, dhe meditimi do te dukej i ngarkuar e nuk
 *     do te luante kurre.
 *
 *     Dy variabla mjedisi, te dyja rruge NE DISK:
 *
 *       AUDIO_DIR   dosja `meditime` — te ky server
 *                   /home2/appdrartegogo/public_html/meditime
 *       COVER_DIR   dosja e kopertinave — te ky server
 *                   /home2/appdrartegogo/public_html/kopertina
 *
 *     Pa to, rruget e ngarkimit kthejne 503 me shpjegim — kurre 500, dhe pa
 *     e prekur pjesen tjeter te panelit.
 *
 * ⚠️  PARASHTESA E RRUGES MERRET NGA VETE `AUDIO_DIR` (emri i dosjes se
 *     fundit), jo e shkruar ketu. Keshtu, kur audioja nje dite te kaloje
 *     jashte `public_html` pas `audio/audio.php`, mjafton te ndryshoje
 *     variabla: rruget e ruajtura te databaza mbeten fjale per fjale te
 *     njejtat, dhe asnje rresht nuk ka nevoje te preket.
 *
 * ⚠️  NEN-DOSJA ESHTE SLUG-U I PRAKTIKES, i verifikuar te tabela
 *     `techniques`. Jo tekst i lire: nje shtyp i gabuar do te krijonte nje
 *     dosje te re me nje meditim brenda, dhe askush nuk do ta kerkonte atje.
 */

/*
 * `multer` ngarkohet me kujdes — e njëjta arsye si te `media.js`: një
 * `require` i dështuar do ta rrëzonte nisjen e tërë API-së për hir të një
 * veçorie të vetme.
 */
let multer = null;
let multerMungon = null;
try {
  multer = require("multer");
} catch {
  multerMungon = "Biblioteka `multer` nuk është instaluar te serveri (npm install).";
}

/**
 * Llojet e pranuara.
 *
 * ⚠️  DUHET NËNBASHKËSI E `$MIME` TE `audio/audio.php`. Një `.aac` i pranuar
 *     këtu do të ruhej në disk dhe pastaj do të refuzohej nga verifikuesi me
 *     400 — meditimi do të dukej i ngarkuar dhe nuk do të luante kurrë.
 */
const LLOJET = {
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/wave": ".wav",
};

/** Llojet e kopertinave — të njëjtat që pranon `media.js`. */
const KOPERTINAT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

/** 120MB — një meditim i gjatë pa kompresim i kalon lehtë 64-ta e medias. */
const MAX_BYTES = Number(process.env.AUDIO_MAX_MB || 120) * 1024 * 1024;

/** 12MB mjaftojnë shumë për një kopertinë; mbi këtë është gabim, jo nevojë. */
const MAX_COVER = 12 * 1024 * 1024;

const audioDir = () => process.env.AUDIO_DIR || "";
const coverDir = () => process.env.COVER_DIR || "";

/**
 * Parashtesa e rrugës së ruajtur — emri i dosjes së fundit të `AUDIO_DIR`.
 *
 * `/home2/.../public_html/meditime` → `meditime`, pra `audio_url` bëhet
 * `meditime/frymemarrje/<skedari>.mp3`: identike me të 244-tat e importit.
 */
const parashtesa = () => path.basename(audioDir().replace(/[\\/]+$/, "")) || "meditime";

/** Adresa publike e kopertinave. Relative — faqja dhe dosja rrinë te i njëjti host. */
const coverBase = () => (process.env.COVER_BASE_URL || "/kopertina").replace(/\/+$/, "");

/**
 * ═══════════════════════════════════════════════════════════════
 *  KUSH E SHTOI KËTË MEDITIM — kolona `source`
 * ═══════════════════════════════════════════════════════════════
 *
 * ⚠️  RRUGA E AUDIOS NUK E THOTË DOT. Versioni i parë i këtij skedari i
 *     shkruante skedarët te një dosje `panel/`, ndaj lista e panelit i
 *     njihte me `audio_url LIKE 'panel/%'`. Pastaj audiot kaluan te
 *     `public_html/meditime/<praktika>/` — pikërisht aty ku rrinë të 244-tat
 *     e importit, dhe me qëllim, që `/audio/:id` të mos ketë dy rregulla.
 *     Që nga ai çast rruga nuk ndan dot njërën nga tjetra: lista e panelit
 *     dilte bosh edhe pse meditimi ishte shtuar e botuar si duhet.
 *
 *     Shenja tani rri te një kolonë e vetën, `source`: `'panel'` për ato që
 *     i shton ky ekran, `'import'` për gjithçka që ishte më parë.
 *
 * ⚠️  Shërben edhe si dry te fshirja. Fshirja e një meditimi tërheq pas
 *     vetes seancat e dëgjuara të njerëzve (`CASCADE`); duke e lejuar vetëm
 *     mbi rreshtat `'panel'`, një prekje e gabuar nuk e cen historikun e
 *     bibliotekës së importuar.
 */
let burimOk = null;

async function kaBurim() {
  if (burimOk === null) {
    try {
      const rows = await query("SHOW COLUMNS FROM meditations LIKE 'source'");
      burimOk = rows.length > 0;
    } catch {
      burimOk = false;
    }
  }
  return burimOk;
}

function mungesa() {
  if (multerMungon) return multerMungon;
  if (!audioDir()) return "AUDIO_DIR nuk është vendosur te cPanel → Setup Node.js App.";
  return null;
}

function mungesaKopertines() {
  if (multerMungon) return multerMungon;
  if (!coverDir()) return "COVER_DIR nuk është vendosur te cPanel → Setup Node.js App.";
  return null;
}

/**
 * Emër i sigurt skedari, dhe i lexueshëm.
 *
 * ⚠️  Vetëm `[a-z0-9-]` para prapashtesës. Kështu i ka importi fillestar
 *     (`vizualizim-per-bollek.mp3`) dhe kështu e kërkon `audio.php` kur të
 *     vendoset. Një `ë` ose një hapësirë do të kalonte te disku dhe do të
 *     ngecte te shërbimi, ose do të shkruhej ndryshe nga ç'pret databaza.
 *
 * ⚠️  NUK MBISHKRUAN KURRË. Emri i pastruar përdoret ashtu siç është vetëm
 *     nëse dosja nuk e ka; përndryshe merr një prapashtesë të shkurtër
 *     rastësore. Pa këtë, dy meditime me të njëjtin emër skedari do të
 *     bëheshin një — dhe i pari do të fliste me zërin e të dytit.
 */
function emriSkedarit(original, ext, dest) {
  const baza =
    path
      .basename(original || "meditim", path.extname(original || ""))
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "meditim";

  let emri = `${baza}${ext}`;
  for (let i = 0; i < 8 && fs.existsSync(path.join(dest, emri)); i += 1) {
    emri = `${baza}-${crypto.randomBytes(3).toString("hex")}${ext}`;
  }
  return emri;
}

const clip = (value, max) => String(value ?? "").trim().slice(0, max);

/** Teksti ose `null` — një varg bosh te databaza nuk ka kuptim. */
const ose = (value, max) => {
  const text = clip(value, max);
  return text === "" ? null : text;
};

/**
 * Rruga relative e një audioje, e pastruar.
 *
 * ⚠️  E njëjta listë e bardhë si te `audio.php`: pa pika brenda segmenteve,
 *     pra pa `..`, dhe me prapashtesë të njohur. Kjo rrugë shkruhet te
 *     databaza dhe pastaj nënshkruhet — një vlerë e papastër këtu do të
 *     bëhej pjesë e një URL-je të nënshkruar.
 */
const RRUGA_OK = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:mp3|m4a|ogg|wav|mp4|webm)$/;

const adminRoutes = express.Router();
adminRoutes.use(requireAuth, requireAdmin);

/* ─────────────── taksonomia ─────────────── */

/**
 * Teknikat dhe kategoritë, ashtu siç i ka databaza.
 *
 * ⚠️  Lexohen nga serveri dhe nuk shkruhen me dorë te paneli: id-të janë
 *     UUID-e të gjeneruara nga `03_seed.sql`, të ndryshme për çdo instalim.
 *     Një listë e ngurtë te klienti do të punonte te prodhimi dhe do të
 *     dështonte te çdo databazë e re, me një gabim çelësi të huaj.
 */
adminRoutes.get("/taxonomy", async (_req, res, next) => {
  try {
    const [techniques, categories] = await Promise.all([
      query("SELECT id, slug, name FROM techniques ORDER BY display_order, name"),
      query("SELECT id, slug, name FROM categories ORDER BY display_order, name"),
    ]);
    res.json({ techniques, categories });
  } catch (err) {
    next(err);
  }
});

/* ─────────────── ngarkimi i skedarëve ─────────────── */

/** Gjendja e vendosjes — paneli e lexon që të thotë ÇFARË mungon. */
adminRoutes.get("/meditations/audio/status", (_req, res) => {
  const pengesa = mungesa();
  const kopertina = mungesaKopertines();
  res.json({
    ready: !pengesa,
    reason: pengesa,
    maxMB: Math.round(MAX_BYTES / 1024 / 1024),
    coverReady: !kopertina,
    coverReason: kopertina,
  });
});

/**
 * NËN-DOSJA — slug-u i praktikës, i verifikuar te databaza.
 *
 * ⚠️  Verifikimi nuk është zbukurim. Pa të, `folder` është tekst nga klienti:
 *     një shtyp i gabuar do të krijonte `meditime/frymemarje/` krahas
 *     `meditime/frymemarrje/`, dhe meditimi do të rrinte vetëm në një dosje
 *     që askush nuk e hap kurrë.
 */
async function nendosja(value) {
  const slug = String(value ?? "").trim().toLowerCase();
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const row = await one("SELECT slug FROM techniques WHERE slug = ?", [slug]);
  return row ? row.slug : null;
}

function ngarkuesi(dest) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => fs.mkdir(dest, { recursive: true }, (err) => cb(err, dest)),
    filename: (_req, file, cb) => cb(null, emriSkedarit(file.originalname, LLOJET[file.mimetype], dest)),
  });

  return multer({
    storage,
    limits: { fileSize: MAX_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!LLOJET[file.mimetype]) {
        cb(new Error(`Lloj skedari i papranuar: ${file.mimetype}. Pranohen mp3, m4a, ogg, wav.`));
        return;
      }
      cb(null, true);
    },
  }).single("file");
}

/**
 * POST /admin/meditations/audio   (multipart: file, folder)
 *
 * Kthen RRUGËN RELATIVE, jo një URL: `meditime/<praktika>/<skedari>.mp3`.
 * Adresa e plotë ndërtohet nga `/audio/:id` bashkë me `AUDIO_BASE_URL`, pas
 * kontrollit të abonimit — pikërisht ajo që do të humbiste po të ruanim këtu
 * një link të gatshëm.
 *
 * ⚠️  `folder` lexohet PASI multer-i ta ketë analizuar trupin, ndaj dosja
 *     nuk dihet para se skedari të shkruhet. Zgjidhja: dosja vjen nga vargu
 *     i pyetjes (`?folder=`), jo nga fushat e formës. Përndryshe do të na
 *     duhej të shkruanim te një dosje e përkohshme dhe ta zhvendosnim pas —
 *     dy veprime disku ku mjafton një, dhe një skedar i mbetur sa herë që
 *     zhvendosja dështon.
 */
adminRoutes.post("/meditations/audio", async (req, res, next) => {
  const pengesa = mungesa();
  if (pengesa) return res.status(503).json({ error: pengesa });

  try {
    const slug = await nendosja(req.query.folder);
    if (!slug) {
      return res.status(400).json({ error: "Zgjidh praktikën përpara se të ngarkosh audion." });
    }

    const dest = path.join(audioDir(), slug);
    ngarkuesi(dest)(req, res, (err) => {
      if (err) {
        const tepruar = err.code === "LIMIT_FILE_SIZE";
        return res.status(tepruar ? 413 : 400).json({
          error: tepruar
            ? `Skedari e kalon kufirin prej ${Math.round(MAX_BYTES / 1024 / 1024)}MB.`
            : err.message,
        });
      }
      if (!req.file) return res.status(400).json({ error: "Nuk erdhi asnjë skedar." });

      res.status(201).json({
        path: `${parashtesa()}/${slug}/${req.file.filename}`,
        bytes: req.file.size,
      });
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/meditations/cover   (multipart: file)
 *
 * Kopertina shkon te dosja `kopertina/`, krah atyre të importit, dhe kthen
 * një adresë RELATIVE (`/kopertina/<skedari>.jpg`) — si të 244-tat. Një URL
 * e plotë me host do të prishej ditën që domeni ndryshon, dhe kartelat e
 * vjetra do të mbeteshin pa figurë.
 *
 * ⚠️  Dosja `kopertina/` PËRJASHTOHET nga zip-i i faqes me qëllim (shih
 *     udhëzimin e vendosjes): një `Extract` nuk duhet t'i fshijë kurrë
 *     kopertinat e ngarkuara nga paneli.
 */
adminRoutes.post("/meditations/cover", (req, res) => {
  const pengesa = mungesaKopertines();
  if (pengesa) return res.status(503).json({ error: pengesa });

  const dest = coverDir();
  const ngarkues = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => fs.mkdir(dest, { recursive: true }, (err) => cb(err, dest)),
      filename: (_req, file, cb) =>
        cb(null, emriSkedarit(file.originalname, KOPERTINAT[file.mimetype], dest)),
    }),
    limits: { fileSize: MAX_COVER, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!KOPERTINAT[file.mimetype]) {
        cb(new Error(`Lloj figure i papranuar: ${file.mimetype}. Pranohen jpg, png, webp.`));
        return;
      }
      cb(null, true);
    },
  }).single("file");

  ngarkues(req, res, (err) => {
    if (err) {
      const tepruar = err.code === "LIMIT_FILE_SIZE";
      return res.status(tepruar ? 413 : 400).json({
        error: tepruar
          ? `Figura e kalon kufirin prej ${Math.round(MAX_COVER / 1024 / 1024)}MB.`
          : err.message,
      });
    }
    if (!req.file) return res.status(400).json({ error: "Nuk erdhi asnjë skedar." });

    res.status(201).json({ url: `${coverBase()}/${req.file.filename}`, bytes: req.file.size });
  });
});

/* ─────────────── lista ─────────────── */

/**
 * GET /admin/meditations
 *
 * ⚠️  I kthen EDHE ato pa botuar, ndryshe nga rruga publike. Një meditim i
 *     sapokrijuar pa audio është pikërisht ai që admini duhet të gjejë — po
 *     ta fshihnim, do të zhdukej nga ekrani që e krijoi.
 *
 * ⚠️  `audio_url` nuk del as këtu si adresë e shërbyeshme: kthehet vetëm
 *     rruga relative, e cila pa nënshkrim nuk hap asgjë.
 */
adminRoutes.get("/meditations", async (req, res, next) => {
  try {
    const q = clip(req.query.q, 120);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const where = ["m.is_block = 0"];
    const params = [];
    if (q) {
      where.push("(m.title LIKE ? OR m.subgroup LIKE ?)");
      params.push(`%${q}%`, `%${q}%`);
    }
    /* Vetëm ato të panelit, kur kërkohet: 244 rreshta nuk hyjnë te një ekran
       telefoni, dhe ato që shtoi vetë klientja janë ato që do të ndreqë.
       Pa kolonën `source` filtri nuk zbatohet — më mirë lista e plotë, e
       renditur nga më e reja, se sa një ekran bosh. */
    const burim = await kaBurim();
    if (req.query.mine === "1" && burim) where.push("m.`source` = 'panel'");

    const rows = await query(
      `SELECT m.id, m.title, m.subtitle, m.subgroup, m.narrator, m.duration_sec,
              m.cover_url, m.description, m.benefits, m.is_premium, m.published_at,
              m.technique_id, m.category_id, m.audio_url,
              t.name AS technique_name, c.name AS category_name
         FROM meditations m
         LEFT JOIN techniques t ON t.id = m.technique_id
         LEFT JOIN categories c ON c.id = m.category_id
        WHERE ${where.join(" AND ")}
        ORDER BY m.created_at DESC, m.title
        LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const total = await one(
      `SELECT COUNT(*) AS n FROM meditations m WHERE ${where.join(" AND ")}`,
      params
    );

    res.json({
      items: rows.map(publikues),
      total: total?.n ?? rows.length,
      limit,
      offset,
      sourceReady: burim,
    });
  } catch (err) {
    next(err);
  }
});

/** Rreshti ashtu si e sheh paneli — rruga e audios zëvendësohet me një flamur. */
function publikues(row) {
  const { audio_url, ...rest } = row;
  return { ...rest, has_audio: Boolean(audio_url), audio_path: audio_url ?? null };
}

/* ─────────────── krijimi ─────────────── */

/**
 * Lexon fushat e trupit, të pastruara.
 *
 * `undefined` do të thotë "mos e prek" te redaktimi; prandaj kthehet një
 * objekt me vetëm ato çelësa që erdhën vërtet.
 */
function fushat(body) {
  const out = {};
  if (body.title !== undefined) out.title = clip(body.title, 200);
  if (body.subtitle !== undefined) out.subtitle = ose(body.subtitle, 255);
  if (body.subgroup !== undefined) out.subgroup = ose(body.subgroup, 120);
  if (body.narrator !== undefined) out.narrator = ose(body.narrator, 120);
  if (body.description !== undefined) out.description = ose(body.description, 4000);
  if (body.benefits !== undefined) out.benefits = ose(body.benefits, 2000);
  if (body.coverUrl !== undefined) out.cover_url = ose(body.coverUrl, 400);
  if (body.techniqueId !== undefined) out.technique_id = ose(body.techniqueId, 36);
  if (body.categoryId !== undefined) out.category_id = ose(body.categoryId, 36);
  if (body.isPremium !== undefined) out.is_premium = body.isPremium ? 1 : 0;
  if (body.durationSec !== undefined) out.duration_sec = Math.max(1, Math.round(Number(body.durationSec) || 0));
  if (body.audioPath !== undefined) out.audio_url = ose(body.audioPath, 400);
  return out;
}

/** Kontrollet që vlejnë njësoj te krijimi dhe te redaktimi. */
async function ankesa(f) {
  if (f.title !== undefined && !f.title) return "Titulli nuk mund të jetë bosh.";
  if (f.duration_sec !== undefined && !(f.duration_sec > 0)) {
    return "Kohëzgjatja duhet të jetë më e madhe se zero.";
  }
  if (f.audio_url !== undefined && f.audio_url && !RRUGA_OK.test(f.audio_url)) {
    return "Rruga e audios nuk është e vlefshme.";
  }
  /*
   * Teknika dhe kategoria verifikohen PARA shkrimit. Pa këtë, një id e
   * gabuar do të kthehej si "Referencë e pavlefshme" nga trajtuesi i
   * përgjithshëm — e saktë, por pa thënë cila nga të dyja.
   */
  if (f.technique_id) {
    const row = await one("SELECT id FROM techniques WHERE id = ?", [f.technique_id]);
    if (!row) return "Teknika nuk u gjet.";
  }
  if (f.category_id) {
    const row = await one("SELECT id FROM categories WHERE id = ?", [f.category_id]);
    if (!row) return "Kategoria nuk u gjet.";
  }
  return null;
}

adminRoutes.post("/meditations", async (req, res, next) => {
  const f = fushat(req.body ?? {});

  if (!f.title) return res.status(400).json({ error: "Titulli nuk mund të jetë bosh." });
  if (!(f.duration_sec > 0)) {
    return res.status(400).json({ error: "Kohëzgjatja duhet të jetë më e madhe se zero." });
  }

  try {
    const gabim = await ankesa(f);
    if (gabim) return res.status(400).json({ error: gabim });

    /*
     * ⚠️  BOTIMI KËRKON AUDIO — rregull i databazës (`chk_med_published`), jo
     *     i këtij ekrani. Kontrollohet këtu që përgjigjja të jetë e lexueshme:
     *     ndryshe MySQL kthen një shkelje kufizimi dhe admini sheh "Gabim i
     *     brendshëm" pa e ditur se i mungon vetëm skedari.
     */
    const botohet = Boolean(req.body?.publish);
    if (botohet && !f.audio_url) {
      return res.status(400).json({ error: "Pa audio meditimi nuk publikohet dot." });
    }

    const { id } = await one("SELECT UUID() AS id");
    const burim = await kaBurim();

    await query(
      `INSERT INTO meditations
         (id, title, subtitle, technique_id, category_id, subgroup, narrator,
          duration_sec, audio_url, cover_url, description, benefits,
          is_premium, is_block, published_at${burim ? ", `source`" : ""})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ${
         botohet ? "NOW()" : "NULL"
       }${burim ? ", 'panel'" : ""})`,
      [
        id,
        f.title,
        f.subtitle ?? null,
        f.technique_id ?? null,
        f.category_id ?? null,
        f.subgroup ?? null,
        f.narrator ?? null,
        f.duration_sec,
        f.audio_url ?? null,
        f.cover_url ?? null,
        f.description ?? null,
        f.benefits ?? null,
        f.is_premium === undefined ? 1 : f.is_premium,
      ]
    );

    res.status(201).json(publikues(await lexo(id)));
  } catch (err) {
    next(err);
  }
});

const lexo = (id) =>
  one(
    `SELECT m.id, m.title, m.subtitle, m.subgroup, m.narrator, m.duration_sec,
            m.cover_url, m.description, m.benefits, m.is_premium, m.published_at,
            m.technique_id, m.category_id, m.audio_url,
            t.name AS technique_name, c.name AS category_name
       FROM meditations m
       LEFT JOIN techniques t ON t.id = m.technique_id
       LEFT JOIN categories c ON c.id = m.category_id
      WHERE m.id = ?`,
    [id]
  );

/* ─────────────── redaktimi ─────────────── */

/**
 * PUT /admin/meditations/:id — vetëm fushat e dërguara.
 *
 * ⚠️  Audioja e një meditimi TË BOTUAR nuk hiqet dot këtu. `audioPath: null`
 *     mbi një rresht me `published_at` do të shkelte `chk_med_published`; dhe
 *     edhe sikur databaza ta lejonte, meditimi do të mbetej i dukshëm te
 *     biblioteka dhe i heshtur te player-i. Hiqe nga botimi i pari.
 */
adminRoutes.put("/meditations/:id", async (req, res, next) => {
  const f = fushat(req.body ?? {});
  const celesat = Object.keys(f);
  if (celesat.length === 0) return res.status(400).json({ error: "Asnjë fushë për të ndryshuar." });

  try {
    const aktual = await one(
      "SELECT id, published_at, audio_url FROM meditations WHERE id = ? AND is_block = 0",
      [req.params.id]
    );
    if (!aktual) return res.status(404).json({ error: "Meditimi nuk u gjet." });

    const gabim = await ankesa(f);
    if (gabim) return res.status(400).json({ error: gabim });

    if (f.audio_url === null && aktual.published_at) {
      return res.status(400).json({ error: "Hiqe nga botimi para se të heqësh audion." });
    }

    await query(
      `UPDATE meditations SET ${celesat.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`,
      [...celesat.map((k) => f[k]), req.params.id]
    );

    res.json(publikues(await lexo(req.params.id)));
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/meditations/:id/publish — ndez ose fik dukshmërinë.
 *
 * Fikja NUK fshin asgjë: `published_at` bëhet NULL dhe rreshti mbetet me
 * audion, kopertinën dhe historikun e dëgjimeve. Një meditim i hequr gabimisht
 * kthehet me një prekje.
 */
adminRoutes.post("/meditations/:id/publish", async (req, res, next) => {
  const on = Boolean(req.body?.on);
  try {
    const row = await one(
      "SELECT id, audio_url FROM meditations WHERE id = ? AND is_block = 0",
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: "Meditimi nuk u gjet." });
    if (on && !row.audio_url) {
      return res.status(400).json({ error: "Pa audio meditimi nuk publikohet dot." });
    }

    await query(
      `UPDATE meditations SET published_at = ${on ? "NOW()" : "NULL"} WHERE id = ?`,
      [req.params.id]
    );
    res.json(publikues(await lexo(req.params.id)));
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /admin/meditations/:id
 *
 * ⚠️  FSHIRJA ËSHTË E PAKTHYESHME DHE PREK EDHE TË TJERËT: seancat e
 *     dëgjuara, të preferuarat dhe hapat e programeve i referohen këtij
 *     rreshti. Çelësat e huaj janë `CASCADE`/`SET NULL`, ndaj databaza nuk
 *     ankohet — thjesht historiku i njerëzve zvogëlohet në heshtje.
 *
 *     Prandaj paneli e ofron si veprim të dytë, pas "Hiqe nga botimi", dhe
 *     vetëm për meditimet e ngarkuara prej tij.
 */
adminRoutes.delete("/meditations/:id", async (req, res, next) => {
  try {
    if (!(await kaBurim())) {
      return res.status(409).json({
        error: "Fshirja pret kolonën `source` — hape 127_burimi_meditimeve.sql te phpMyAdmin.",
      });
    }

    const result = await query(
      "DELETE FROM meditations WHERE id = ? AND is_block = 0 AND `source` = 'panel'",
      [req.params.id]
    );
    if ((result.affectedRows ?? 0) === 0) {
      return res
        .status(404)
        .json({ error: "Fshihen vetëm meditimet e shtuara nga paneli." });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = { adminRoutes };
