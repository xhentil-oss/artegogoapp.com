const express = require("express");
const { query, one } = require("../db");
const { requireAuth, requireAdmin } = require("../auth");

/**
 * ═══════════════════════════════════════════════════════════════
 *  KODET E DHURATAVE — krijimi dhe ditët, nga paneli
 * ═══════════════════════════════════════════════════════════════
 *
 * Deri tani kodet jetonin vetëm te databaza, dhe rregulli i tyre te kodi i
 * serverit: një fushatë, një afat, i njëjti për të treqindat. Kërkesa e
 * klientes (11 dhjetor 2026) është tjetër — secili kod të japë aq ditë sa
 * vendos ajo, dhe të ketë afatin e vet brenda të cilit duhet aktivizuar.
 *
 * ⚠️  FUSHATA E DHJETORIT NUK PREKET NGA ASNJË RRUGË KËTU.
 *
 *     Të 300 kodet e saj mbajnë `campaign = 'dhjetor2026'` dhe rregullin e
 *     vjetër: akses deri më 5 janar 2027. Çdo pyetje më poshtë filtron
 *     `campaign = 'dhurata'`, ndaj paneli as nuk i sheh, as nuk i ndryshon,
 *     as nuk i fshin. Kjo nuk është rastësi — është kërkesë e saj.
 *
 * ⚠️  KODET SHKRUHEN, NUK GJENEROHEN.
 *
 *     Klientja i ka tashmë kodet e veta, të shtypura a të ndara me njerëz.
 *     Një gjenerues do të prodhonte kode të dyta, dhe listat e saj do të
 *     mbeteshin letër pa vlerë. Paneli pranon atë që ngjit ajo.
 *
 * ⚠️  NJË KOD I SHLYER NUK FSHIHET DHE NUK NDRYSHOHET.
 *
 *     Rreshti i shlyer është e vetmja provë se kujt iu dha ç'gjë dhe kur.
 *     Fshirja e tij do ta çlironte kodin për një shlyerje të dytë — e njëjta
 *     vrimë që `ON DELETE SET NULL` mbyll për llogaritë e fshira.
 */

const router = express.Router();
router.use(requireAuth, requireAdmin);

/** Fushata e kodeve që menaxhohen nga paneli. E ndarë nga `dhjetor2026`. */
const CAMPAIGN = "dhurata";

/** Tetë shenja, shkronja të mëdha dhe numra — si te kodet ekzistuese. */
const FORMA = /^[A-Z0-9]{8}$/;

/** Kufij të arsyeshëm: një kod me 20000 ditë është gabim shtypjeje, jo dhuratë. */
const DITE_MAX = 3650;

/**
 * A ka rrotulluar `128_kodet_e_dhuratave.sql`?
 *
 * Pa këtë, paneli do të kthente 500 derisa migrimi të ngarkohej — dhe gabimi
 * nuk do të thoshte pse. Me të, tab-i hapet dhe e shkruan vetë se ç'mungon.
 */
let kolonatOk = false;
async function kaKolonat() {
  /*
   * ⚠️  Vetëm "po" mbahet mend.
   *
   *     Një "jo" i ruajtur do të thoshte se migrimi i hapur PAS nisjes së
   *     Node-it nuk do të vihej re derisa serveri të rinisej sërish — dhe
   *     rendi i hapave te cPanel-i nuk është gjithmonë ai që presim.
   */
  if (kolonatOk) return true;
  try {
    const rows = await query("SHOW COLUMNS FROM promo_codes LIKE 'days'");
    kolonatOk = rows.length > 0;
  } catch {
    kolonatOk = false;
  }
  return kolonatOk;
}

/** `Date` → `YYYY-MM-DD` me orën e serverit, pa zonë kohore. */
function dita(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/**
 * `YYYY-MM-DD` → `YYYY-MM-DD 23:59:59`.
 *
 * Afati i aktivizimit është gjithëpërfshirës: kush e shlyen kodin ditën e
 * fundit, në mbrëmje, e ka ende brenda afatit. Një `00:00:00` do t'ia hiqte
 * atij njeriu një ditë të tërë pa e thënë askund.
 */
function afati(value) {
  if (value === null || value === undefined || value === "") return null;
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined; // formë e gabuar
  return `${text} 23:59:59`;
}

/** Ditët: numër i plotë brenda kufijve, ose `null` ("ende pa vendosur"). */
function ditet(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > DITE_MAX) return undefined;
  return n;
}

/** Rreshti i databazës → forma që pret paneli. */
const shape = (row) => ({
  code: row.code,
  days: row.days === null ? null : Number(row.days),
  activateBy: dita(row.activate_by),
  usedAt: row.used_at ? new Date(row.used_at).toISOString() : null,
  usedEmail: row.used_email ?? null,
  createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
});

/* ─────────────── lista ─────────────── */

router.get("/promo-codes", async (_req, res, next) => {
  try {
    if (!(await kaKolonat())) {
      return res.json({ ready: false, items: [], total: 0, used: 0 });
    }

    const rows = await query(
      `SELECT p.code, p.\`days\`, p.activate_by, p.used_at, p.created_at,
              u.email AS used_email
         FROM promo_codes p
         LEFT JOIN users u ON u.id = p.used_by
        WHERE p.campaign = ?
        ORDER BY p.created_at DESC, p.code ASC`,
      [CAMPAIGN]
    );

    res.json({
      ready: true,
      items: rows.map(shape),
      total: rows.length,
      used: rows.filter((r) => r.used_at).length,
    });
  } catch (err) {
    next(err);
  }
});

/* ─────────────── shtimi ─────────────── */

/**
 * Pranon një listë kodesh të ngjitura — një për rresht, me presje, me hapësira.
 *
 * Kthen tri grupe, sepse të treja i duhen klientes për të kuptuar se ç'ndodhi:
 * sa hynë, cilat ekzistonin tashmë (edhe te fushata e dhjetorit — kodi është
 * çelësi kryesor i tabelës), dhe cilat nuk kishin formën e duhur.
 */
router.post("/promo-codes", async (req, res, next) => {
  try {
    if (!(await kaKolonat())) {
      return res.status(409).json({ error: "Mungon migrimi 128_kodet_e_dhuratave.sql." });
    }

    const ditë = ditet(req.body?.days);
    if (ditë === undefined) {
      return res.status(400).json({ error: `Ditët duhen 1–${DITE_MAX}.` });
    }

    /* Afati vjen ose si datë e saktë, ose si "pas sa ditësh" — dhe në rastin
       e dytë llogaritet KËTU, me orën e serverit, jo me atë të telefonit. */
    let deri = afati(req.body?.activateBy);
    if (deri === undefined) {
      return res.status(400).json({ error: "Afati i aktivizimit ka formë të gabuar." });
    }
    const brendaDitesh = ditet(req.body?.activateDays);
    if (brendaDitesh === undefined) {
      return res.status(400).json({ error: `Afati duhet 1–${DITE_MAX} ditë.` });
    }
    if (deri === null && brendaDitesh !== null) {
      const d = new Date();
      d.setDate(d.getDate() + brendaDitesh);
      deri = afati(dita(d));
    }

    const ngjitur = String(req.body?.codes ?? "")
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter(Boolean);

    if (ngjitur.length === 0) {
      return res.status(400).json({ error: "Nuk u gjet asnjë kod." });
    }

    const pa_dublikate = [...new Set(ngjitur)];
    const gabim = pa_dublikate.filter((c) => !FORMA.test(c));
    const vlefshem = pa_dublikate.filter((c) => FORMA.test(c));

    if (vlefshem.length === 0) {
      return res.status(400).json({ error: "Asnjë kod me 8 shenja.", invalid: gabim });
    }

    /*
     * Kush ekziston tashmë — qoftë edhe te fushata e dhjetorit, sepse `code`
     * është çelësi kryesor i tabelës.
     *
     * ⚠️  Vendmbajtësit shkruhen një për vlerë, jo `IN (?)` me një varg.
     *     `db.query` punon me `pool.execute` (prepared statements): atje një
     *     varg nuk hapet në listë, dhe pyetja do të kërkonte një kod të vetëm
     *     me emrin "A,B,C". Vlerat vazhdojnë të lidhen, asnjë nuk ngjitet.
     */
    const ekzistuese = await query(
      `SELECT code FROM promo_codes WHERE code IN (${vlefshem.map(() => "?").join(", ")})`,
      vlefshem
    );
    const tashme = new Set(ekzistuese.map((r) => r.code));
    const tereja = vlefshem.filter((c) => !tashme.has(c));

    if (tereja.length > 0) {
      await query(
        `INSERT INTO promo_codes (code, campaign, \`days\`, activate_by)
         VALUES ${tereja.map(() => "(?, ?, ?, ?)").join(", ")}`,
        tereja.flatMap((c) => [c, CAMPAIGN, ditë, deri])
      );
    }

    res.status(201).json({
      added: tereja,
      duplicates: [...tashme],
      invalid: gabim,
    });
  } catch (err) {
    next(err);
  }
});

/* ─────────────── ditët e një kodi ─────────────── */

router.put("/promo-codes/:code", async (req, res, next) => {
  try {
    if (!(await kaKolonat())) {
      return res.status(409).json({ error: "Mungon migrimi 128_kodet_e_dhuratave.sql." });
    }

    const code = String(req.params.code ?? "").trim().toUpperCase();
    if (!FORMA.test(code)) return res.status(400).json({ error: "Kod i pavlefshëm." });

    const rresht = await one(
      `SELECT code, used_at FROM promo_codes WHERE code = ? AND campaign = ?`,
      [code, CAMPAIGN]
    );
    if (!rresht) return res.status(404).json({ error: "Ky kod nuk është i panelit." });
    if (rresht.used_at) {
      return res.status(409).json({ error: "Kodi është përdorur — ditët nuk ndryshojnë më." });
    }

    const fusha = [];
    const vlerat = [];

    if ("days" in (req.body ?? {})) {
      const ditë = ditet(req.body.days);
      if (ditë === undefined) return res.status(400).json({ error: `Ditët duhen 1–${DITE_MAX}.` });
      fusha.push("`days` = ?");
      vlerat.push(ditë);
    }

    if ("activateBy" in (req.body ?? {})) {
      const deri = afati(req.body.activateBy);
      if (deri === undefined) return res.status(400).json({ error: "Afat me formë të gabuar." });
      fusha.push("activate_by = ?");
      vlerat.push(deri);
    }

    if (fusha.length === 0) return res.status(400).json({ error: "Asgjë për të ndryshuar." });

    await query(`UPDATE promo_codes SET ${fusha.join(", ")} WHERE code = ?`, [...vlerat, code]);

    const pas = await one(
      `SELECT p.code, p.\`days\`, p.activate_by, p.used_at, p.created_at,
              u.email AS used_email
         FROM promo_codes p
         LEFT JOIN users u ON u.id = p.used_by
        WHERE p.code = ?`,
      [code]
    );
    res.json({ item: shape(pas) });
  } catch (err) {
    next(err);
  }
});

/* ─────────────── heqja ─────────────── */

router.delete("/promo-codes/:code", async (req, res, next) => {
  try {
    if (!(await kaKolonat())) {
      return res.status(409).json({ error: "Mungon migrimi 128_kodet_e_dhuratave.sql." });
    }

    const code = String(req.params.code ?? "").trim().toUpperCase();
    if (!FORMA.test(code)) return res.status(400).json({ error: "Kod i pavlefshëm." });

    const rresht = await one(
      `SELECT code, used_at FROM promo_codes WHERE code = ? AND campaign = ?`,
      [code, CAMPAIGN]
    );
    if (!rresht) return res.status(404).json({ error: "Ky kod nuk është i panelit." });
    if (rresht.used_at) {
      return res.status(409).json({ error: "Kodi është përdorur — rreshti mbetet si provë." });
    }

    await query(`DELETE FROM promo_codes WHERE code = ? AND campaign = ?`, [code, CAMPAIGN]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = { adminRoutes: router, CAMPAIGN };
