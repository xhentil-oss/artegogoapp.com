const express = require("express");
const crypto = require("crypto");
const { pool, query, one } = require("../db");
const { requireAuth, hasPremium } = require("../auth");
const { verifyReceipt, RESULT } = require("../storeVerify");
const stripe = require("../stripe");
const { PREMIUM_STATES, applySubscription, planOf, record } = require("../subscriptionSync");

const router = express.Router();
router.use(requireAuth);

/**
 * ═══════════════════════════════════════════════════════════════
 *  ABONIMI (seksioni 8)
 * ═══════════════════════════════════════════════════════════════
 *
 * ⚠️  ASNJË RRUGË KËTU NUK E PRANON `is_premium` NGA KLIENTI.
 *
 *     Aksesi jepet vetëm nga dy vende: prova 3-ditore, që e jep vetë serveri
 *     dhe e llogarit me orën e vet, dhe një faturë e verifikuar te dyqani.
 *     `PUT /auth/me` e refuzon fushën me qëllim — dhe po ashtu edhe këto.
 *
 *     Kjo është arsyeja pse gjendja lexohet gjithmonë nga databaza e jo nga
 *     `localStorage`: te pajisja, çdo vlerë mund të ndryshohet nga DevTools.
 */

/** 3 ditë provë falas — i njëjti numër si te `domain/subscription.js`. */
const TRIAL_DAYS = 3;

/* ═══════════════ GJURMA E PROVËS ═══════════════ */

/**
 * ⚠️  `trial_used_at` E RUAN LLOGARINË, JO NJERIUN.
 *
 *     Një llogari e re nuk e ka atë shenjë — ndaj deri tani tri ditët falas
 *     merreshin sa herë të doje, mjaftonte një adresë tjetër. Kjo ishte vrima
 *     që klientja kërkoi të mbyllet (17 nëntor 2026).
 *
 *     Shenja duhet të rrijë mbi diçka që nuk krijohet falas. Sot kemi
 *     identifikuesin e pajisjes; kur të vendoset shërbimi i pagesave, do të
 *     kemi edhe gjurmën e kartës — dhe kodi poshtë nuk ndryshon për të, sepse
 *     të dyja kalojnë nga `claimTrial` me një `kind` tjetër.
 *
 * ⚠️  RUHET VETËM HASH-I, kurrë vlera burimore.
 *
 *     Një kopje e databazës nuk duhet të japë listën e pajisjeve të njerëzve.
 *     "Piper"-i e bën hash-in të pakrahasueshëm me ndonjë tabelë të jashtme:
 *     pa çelësin e serverit, i njëjti identifikues jep hash tjetër.
 */
const PEPPER = () => process.env.TRIAL_PEPPER || process.env.JWT_SECRET || "";

const gjurma = (value) =>
  crypto.createHash("sha256").update(`${PEPPER()}:${value}`).digest("hex");

/**
 * A e ka marrë tashmë provën kjo gjurmë — dhe nëse jo, e shënon.
 *
 * Thirret BRENDA transaksionit të provës, që shënimi dhe dhënia të jenë një
 * veprim i vetëm: ose të dyja, ose asnjëra.
 *
 * @returns {Promise<boolean>} `true` kur gjurma është e lirë dhe u shënua
 */
async function claimTrial(connection, kind, value, userId) {
  if (!value) return true; /* pa gjurmë nuk kemi çfarë të kontrollojmë */

  const hash = gjurma(String(value).slice(0, 200));

  const [[gjetur]] = await connection.query(
    `SELECT user_id FROM trial_claims WHERE kind = ? AND fingerprint = ?`,
    [kind, hash]
  );

  /* E njëjta llogari që rikërkon — nuk është abuzim, është përsëritje. */
  if (gjetur && gjetur.user_id !== userId) return false;
  if (gjetur) return true;

  /*
   * `IGNORE` sepse çelësi unik është gjykatësi i fundit: dy kërkesa në të
   * njëjtin çast e lexojnë të dyja si të lirë, dhe vetëm njëra e shkruan dot.
   */
  await connection.query(
    `INSERT IGNORE INTO trial_claims (kind, fingerprint, user_id) VALUES (?, ?, ?)`,
    [kind, hash, userId]
  );
  return true;
}

const PLANS = {
  month: { db: "monthly", days: 30, price: 24 },
  year: { db: "yearly", days: 365, price: 228 },
};

/** Emrat e planeve siç i njeh aplikacioni — e kundërta e `PLANS`. */
const PLAN_ID = { monthly: "month", yearly: "year", lifetime: "lifetime" };

const FIELDS = `is_premium, subscription_status, subscription_plan, subscription_price_eur,
                subscription_start_at, subscription_end_at, trial_used_at, cancelled_at,
                stripe_customer_id, stripe_subscription_id, cancel_at_period_end`;

/**
 * A i takon ende kësaj llogarie prova 3-ditore?
 *
 * ⚠️  `trial_used_at` NUK MJAFTON VETË — kjo u pa te prodhimi, 20 nëntor 2026.
 *
 *     Shenja shkruhet vetëm nga dy rrugë: prova pa kartë, që e jep vetë
 *     serveri, dhe `applySubscription`, kur Stripe na thotë se një provë u
 *     hap. Nëse njëra nga ato dy rrugë nuk mbërrin deri te rreshti — webhook
 *     i pakonfiguruar, ndërrim çelësash, fleta e mbyllur para se
 *     `/checkout/confirm` të thirrej — shenja mbetet bosh ndërsa njeriu i ka
 *     marrë vërtet tri ditët. Herën tjetër paywall-i ia ofron sërish, dhe
 *     abonimi mujor i mbaron pas tri ditësh në vend që të zgjasë një muaj.
 *
 *     Prandaj pyetet edhe `stripe_subscription_id`: kush ka pasur ndonjëherë
 *     një abonim te Stripe-i e ka kaluar tashmë këtë derë. Një lexim i
 *     vetëm, dy dëshmi të pavarura.
 *
 *     E përdorin të treja vendet që vendosin për provën — `shape`, `/trial`
 *     dhe `/checkout` — që ekrani dhe serveri të mos përgjigjen ndryshe.
 */
const trialEligible = (user) =>
  !user.trial_used_at && !user.stripe_subscription_id;

/** Gjendja e abonimit, në formën që pret aplikacioni. */
function shape(user) {
  const active = hasPremium(user);
  return {
    isPremium: active,
    status: active ? user.subscription_status : "expired",
    planId: PLAN_ID[user.subscription_plan] ?? null,
    priceEur: user.subscription_price_eur ? Number(user.subscription_price_eur) : null,
    startedAt: user.subscription_start_at,
    endsAt: user.subscription_end_at,
    cancelled: Boolean(user.cancelled_at),
    cancelledAt: user.cancelled_at,
    /* Jo `trial_used_at` i zhveshur — shih `trialEligible`. Ky fakt e fsheh
       butonin e provës te paywall-i, ndaj duhet të thotë të njëjtën gjë që
       thotë `/checkout` kur vendos nëse ta shtojë provën. */
    trialUsed: !trialEligible(user),

    /*
     * ⚠️  `cancelled` dhe `renewsAtEnd` NUK janë e njëjta gjë, dhe ekrani i
     *     duhen të dyja. E para thotë "u shtyp anulimi", e dyta "karta do të
     *     tarifohet sërish". Ndahen kur anulimi bëhet jashtë aplikacionit, ose
     *     kur një pagesë e dështuar e mbyll abonimin pa e prekur askush.
     */
    renewsAtEnd: !Boolean(user.cancel_at_period_end),

    /* Kush e mban faturimin — ekrani i anulimit ndryshon sipas tij. */
    provider: user.stripe_subscription_id ? "stripe" : null,

    /*
     * ⚠️  A PUNOJNË PAGESAT SOT? Teksti i paywall-it varet nga kjo.
     *
     *     Gjatë javëve derisa kompania jashtë Shqipërisë të regjistrohet dhe
     *     çelësat e Stripe-it të vijnë, prova jepet ende pa kartë. Po ta
     *     shkruante ekrani gjithsesi "Karta regjistrohet tani", do të ishte
     *     premtim i rremë — dhe pikërisht te fjalia që ligji e kërkon të jetë
     *     e saktë. Flaget e serverit, jo ekrani: vetëm ai e di nëse çelësi
     *     ekziston.
     */
    paymentsReady: stripe.ready(),
    publishableKey: stripe.ready() ? stripe.publishableKey() : null,
  };
}

/*
 * `record` jeton te `../subscriptionSync`.
 *
 * ⚠️  Ishte i shkruar dy herë — një herë këtu, një herë te rruga e Stripe-it.
 *     Dy kopje të të njëjtit `INSERT` devijojnë sapo tabela merr një kolonë,
 *     dhe njëra rrugë pushon së shkruari historik pa asnjë gabim të dukshëm.
 */

const readUser = (userId) => one(`SELECT id, ${FIELDS} FROM users WHERE id = ?`, [userId]);

/* ═══════════════ LEXIMI ═══════════════ */

router.get("/", async (req, res, next) => {
  try {
    res.json(shape(await readUser(req.userId)));
  } catch (err) {
    next(err);
  }
});

/** Historiku — për profilin dhe për çdo mosmarrëveshje faturimi. */
router.get("/events", async (req, res, next) => {
  try {
    res.json(
      await query(
        `SELECT event, store, plan, price_eur, source, note, created_at
           FROM subscription_events WHERE user_id = ?
          ORDER BY created_at DESC LIMIT 50`,
        [req.userId]
      )
    );
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ PROVA FALAS ═══════════════ */

/**
 * Nis provën 3-ditore.
 *
 * Datat llogariten KËTU. Një `endsAt` i dërguar nga klienti do të thoshte
 * provë e përjetshme me një kërkesë të vetme.
 */
router.post("/trial", async (req, res, next) => {
  const planId = String(req.body?.planId ?? "year");
  const plan = PLANS[planId];
  if (!plan) return res.status(400).json({ error: "Plan i panjohur." });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    /*
     * `FOR UPDATE` mbyll rreshtin derisa transaksioni të mbarojë.
     *
     * ⚠️  Pa të, dy kërkesa të njëkohshme do ta lexonin të dyja
     *     `trial_used_at` si bosh dhe do ta jepnin provën dy herë — mjaft për
     *     ta rinisur atë pa fund duke shtypur shpejt dy herë.
     */
    const [[user]] = await connection.query(
      `SELECT id, ${FIELDS} FROM users WHERE id = ? FOR UPDATE`,
      [req.userId]
    );

    if (!trialEligible(user)) {
      await connection.rollback();
      return res.status(409).json({ error: "Prova falas është përdorur tashmë.", ...shape(user) });
    }

    /*
     * Pajisja, jo vetëm llogaria.
     *
     * ⚠️  Kontrollohet PASI `trial_used_at` del bosh, dhe brenda të njëjtit
     *     transaksion: kështu gjurma shënohet vetëm kur prova jepet vërtet. Një
     *     shënim i bërë më herët do të digjte pajisjen edhe kur dhënia dështon.
     */
    const eLire = await claimTrial(connection, "device", req.body?.deviceId, req.userId);
    if (!eLire) {
      await connection.rollback();
      return res.status(409).json({
        error:
          "Prova falas është përdorur tashmë te kjo pajisje. " +
          "Hyr me llogarinë e parë, ose zgjidh një abonim për të vazhduar.",
        code: "trial_device_used",
        ...shape(user),
      });
    }

    await connection.query(
      `UPDATE users
          SET is_premium = 1,
              subscription_status = 'trial',
              subscription_plan = ?,
              subscription_price_eur = ?,
              subscription_start_at = NOW(),
              subscription_end_at = DATE_ADD(NOW(), INTERVAL ? DAY),
              trial_used_at = NOW(),
              cancelled_at = NULL
        WHERE id = ?`,
      [plan.db, plan.price, TRIAL_DAYS, req.userId]
    );
    await record(connection, req.userId, "trial_started", { plan: plan.db, price: plan.price });
    await connection.commit();

    res.status(201).json(shape(await readUser(req.userId)));
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
});

/* ═══════════════ MUAJI FALAS ME KOD ═══════════════ */

/**
 * Fushata e vetme e dhjetorit 2026.
 *
 * ⚠️  DATAT JETOJNË KËTU, te serveri, jo te aplikacioni.
 *     Aplikacioni i ka të vetat vetëm për të vendosur nëse e SHFAQ kutinë e
 *     kodit (`src/domain/subscription.js`). Kush e ndryshon orën e telefonit
 *     nuk fiton asgjë: kodi kalon ose bie këtu.
 *
 * ⚠️  Aksesi mbaron për të gjithë më 5 janar 2027, pavarësisht ditës që
 *     shlyhet kodi — "një muaj falas, 4 dhjetor – 5 janar", siç u kërkua.
 *     Nëse ndonjëherë duhet 30 ditë nga shlyerja, ndryshon vetëm `fundi()`.
 *
 * ⚠️  NISJA U ZHVENDOS NGA 5 NË 4 DHJETOR, me kërkesë të klientes (4 dhjetor
 *     2026), që të bëjë prova para se fushata të shkojë te njerëzit. Mbarimi
 *     mbeti 5 janar — pra dhurata e parë zgjat një ditë më shumë, çmim i
 *     pranueshëm përballë një fushate të paprovuar.
 */
const PROMO = {
  campaign: "dhjetor2026",
  from: new Date("2026-12-04T00:00:00+01:00"),
  until: new Date("2027-01-05T23:59:59+01:00"),
};

/** Deri kur vlen dhurata e dhjetorit për dikë që e shlyen tani. */
const fundi = () => PROMO.until;

/**
 * ═══════════════ KODET E PANELIT ═══════════════
 *
 * Fushata e dytë (11 dhjetor 2026) nuk ka një afat të vetëm për të gjithë:
 * secili kod mban ditët e veta dhe afatin e vet, të vendosura nga klientja te
 * Admin → "Kodet". Rregulli, pra, lexohet nga rreshti, jo nga ky skedar.
 *
 * ⚠️  KODET E DHJETORIT NUK E NDJEKIN KËTË RRUGË.
 *
 *     Ato mbajnë `campaign = 'dhjetor2026'` dhe `days IS NULL`, dhe vazhdojnë
 *     të japin akses deri më 5 janar 2027 — pikërisht siç u premtua te 300
 *     letrat që janë tashmë nëpër duar. Degëzimi poshtë është i vetmi vend ku
 *     dy fushatat ndahen.
 */
const DITA_MS = 24 * 60 * 60 * 1000;

/**
 * A ka rrotulluar `128_kodet_e_dhuratave.sql`?
 *
 * Pa këtë kontroll, një `SELECT days` para migrimit do ta rrëzonte edhe
 * shlyerjen e kodeve të dhjetorit — një fushatë e gjallë e prishur nga një
 * kolonë që ende nuk ekziston.
 */
let ditetOk = false;
async function kaDitet() {
  /* Vetëm "po" mbahet mend — shih `routes/promo.js` për arsyen. */
  if (ditetOk) return true;
  try {
    const rows = await query("SHOW COLUMNS FROM promo_codes LIKE 'days'");
    ditetOk = rows.length > 0;
  } catch {
    ditetOk = false;
  }
  return ditetOk;
}

/**
 * Shlyen një kod dhe hap aksesin falas.
 *
 * Kushtet, dhe secili ka arsyen e vet:
 *   · kodi ekziston dhe nuk është përdorur   → "një kod, një herë"
 *   · llogaria nuk ka marrë kod tjetër       → kode të shumta, jo muaj të shumtë për një njeri
 *   · kodi është brenda afatit të vet        → dhuratë, jo derë e hapur përgjithmonë
 */
router.post("/promo", async (req, res, next) => {
  const code = String(req.body?.code ?? "").trim().toUpperCase();

  /* Forma kontrollohet para databazës: një varg i gjatë nuk ka pse ta prekë. */
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    return res.status(400).json({ error: "Kodi ka 8 shenja, shkronja dhe numra." });
  }

  const now = new Date();
  const meDite = await kaDitet();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    /* `FOR UPDATE` e mbyll rreshtin: dy telefona me të njëjtin kod në të
       njëjtin çast nuk e marrin dot të dy. */
    const [[kodi]] = await connection.query(
      `SELECT code, campaign, used_at${meDite ? ", `days`, activate_by" : ""}
         FROM promo_codes WHERE code = ? FOR UPDATE`,
      [code]
    );

    if (!kodi) {
      await connection.rollback();
      return res.status(404).json({ error: "Ky kod nuk ekziston." });
    }
    if (kodi.used_at) {
      await connection.rollback();
      return res.status(409).json({ error: "Ky kod është përdorur tashmë." });
    }

    /* ── Cilës fushate i përket ky kod, dhe deri kur vlen dhurata e tij ── */

    const iDhjetorit = kodi.campaign === PROMO.campaign;
    const ditet = meDite && kodi.days !== null ? Number(kodi.days) : 0;
    let fund;

    if (iDhjetorit) {
      /*
       * ⚠️  ADMINI E PROVON EDHE JASHTË DRITARES.
       *
       *     Pa këtë, fushata nuk provohej dot derisa të vinte 5 dhjetori — pra
       *     do të zbulohej e prishur pikërisht ditën kur treqind njerëz presin
       *     ta përdorin. Vlen VETËM për llogari me `is_admin = 1`, dhe kodi
       *     shlyhet vërtet: prova e djeg një kod, si çdo shlyerje tjetër.
       */
      if (!req.user?.is_admin) {
        if (now < PROMO.from) {
          await connection.rollback();
          return res.status(403).json({ error: "Oferta nis më 4 dhjetor. Provo sërish atëherë." });
        }
        if (now > PROMO.until) {
          await connection.rollback();
          return res.status(403).json({ error: "Oferta ka mbaruar më 5 janar 2027." });
        }
      }
      fund = fundi();
    } else {
      /*
       * ⚠️  PA DITË, PA DHURATË.
       *
       *     Një kod i shtuar te paneli pa u vendosur sa ditë jep nuk hap
       *     asgjë. Alternativa — një vlerë e parazgjedhur — do të thoshte se
       *     kodi jep diçka që askush nuk e vendosi me vetëdije.
       */
      if (ditet <= 0) {
        await connection.rollback();
        return res.status(409).json({ error: "Ky kod nuk është gati ende. Shkruaj te ne." });
      }
      if (kodi.activate_by && now > new Date(kodi.activate_by) && !req.user?.is_admin) {
        await connection.rollback();
        return res.status(403).json({ error: "Afati i aktivizimit të këtij kodi ka kaluar." });
      }
      fund = new Date(now.getTime() + ditet * DITA_MS);
    }

    /*
     * Një llogari, një kod PËR ÇDO FUSHATË.
     *
     * Filtri mban fushatën e vetë kodit: kush mori muajin e dhjetorit nuk
     * mbetet i përjashtuar nga një dhuratë e mëvonshme, dhe anasjelltas.
     */
    const [[tashme]] = await connection.query(
      `SELECT code FROM promo_codes WHERE used_by = ? AND campaign = ? LIMIT 1`,
      [req.userId, kodi.campaign]
    );
    if (tashme) {
      await connection.rollback();
      return res.status(409).json({ error: "Kjo llogari e ka marrë tashmë këtë dhuratë." });
    }

    const [[user]] = await connection.query(
      `SELECT id, ${FIELDS} FROM users WHERE id = ? FOR UPDATE`,
      [req.userId]
    );

    /*
     * ⚠️  Një abonim që shkon më larg se dhurata NUK shkurtohet.
     *
     *     Pa këtë, kush kishte paguar një vit do ta shkëmbente atë me një muaj
     *     — dhe kodi do të digjej për asgjë. Më mirë të mos pranohet fare.
     */
    if (hasPremium(user) && new Date(user.subscription_end_at) >= fund) {
      await connection.rollback();
      return res.status(409).json({
        error: "Ti ke tashmë akses përtej kësaj oferte. Kodi mbeti i papërdorur.",
      });
    }

    await connection.query(
      `UPDATE users
          SET is_premium = 1,
              subscription_status = 'promo',
              subscription_plan = 'monthly',
              subscription_price_eur = 0,
              subscription_start_at = NOW(),
              subscription_end_at = ?,
              cancelled_at = NULL
        WHERE id = ?`,
      [fund, req.userId]
    );

    await connection.query(
      `UPDATE promo_codes SET used_at = NOW(), used_by = ? WHERE code = ?`,
      [req.userId, code]
    );

    /* Kodi shkruhet te shënimi: pa të, një ankesë "nuk m'u aktivizua" nuk
       gjurmohet dot deri te rreshti që u shlye. */
    await record(connection, req.userId, "promo_redeemed", {
      plan: "monthly",
      price: 0,
      note: iDhjetorit ? code : `${code} · ${ditet} ditë`,
    });

    await connection.commit();
    res.status(201).json(shape(await readUser(req.userId)));
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
});

/* ═══════════════ FATURA E DYQANIT ═══════════════ */

/**
 * Verifikon një blerje dhe, vetëm nëse kalon, jep aksesin.
 *
 * ⚠️  Pa kredencialet e Apple/Google, `verifyReceipt` kthen `not_configured`
 *     dhe kjo rrugë përgjigjet `501`. Nuk jepet asnjë ditë akses. Shih
 *     `src/storeVerify.js` për arsyen.
 */
router.post("/verify", async (req, res, next) => {
  const { store, receipt, planId } = req.body ?? {};
  const plan = PLANS[String(planId ?? "")];
  if (!plan) return res.status(400).json({ error: "Plan i panjohur." });

  try {
    const check = await verifyReceipt({ store, receipt });

    if (check.result === RESULT.NOT_CONFIGURED) {
      return res.status(501).json({
        error: "Verifikimi i pagesave nuk është konfiguruar ende te serveri.",
        code: "not_configured",
      });
    }
    if (check.result !== RESULT.OK) {
      return res.status(402).json({ error: "Fatura nuk u verifikua." });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        `UPDATE users
            SET is_premium = 1, subscription_status = 'active',
                subscription_plan = ?, subscription_price_eur = ?,
                subscription_start_at = COALESCE(subscription_start_at, NOW()),
                subscription_end_at = ?, cancelled_at = NULL
          WHERE id = ?`,
        [plan.db, plan.price, check.expiresAt, req.userId]
      );
      await record(connection, req.userId, "verified", {
        store,
        plan: plan.db,
        price: plan.price,
        transactionId: check.transactionId,
      });
      await connection.commit();
    } catch (err) {
      await connection.rollback().catch(() => {});
      connection.release();
      throw err;
    }
    connection.release();

    res.status(201).json(shape(await readUser(req.userId)));
  } catch (err) {
    next(err);
  }
});

/* ═══════════════ STRIPE ═══════════════ */

/**
 * Çmimet te Stripe, sipas planit që njeh aplikacioni.
 *
 * ⚠️  NUK SHKRUHEN TE KODI. Një `price_…` i ngulitur do të thoshte se çdo
 *     ndryshim çmimi kërkon ringarkim serveri; këtu mjafton fusha te cPanel.
 *     Dhe gjatë provave, çelësi `sk_test_` shkon me çmime provash — po të
 *     ishin te kodi, provat do të preknin çmimet e vërteta.
 */
const PRICE_FOR = (planId) => {
  const raw = planId === "month" ? process.env.STRIPE_PRICE_MONTH : process.env.STRIPE_PRICE_YEAR;
  return String(raw ?? "").trim();
};

/** Origjina e aplikacionit — e para e listës `APP_ORIGIN`. */
const APP_URL = () =>
  (process.env.APP_ORIGIN || "").split(",")[0].trim() || "https://app.drartegogo.com";

/**
 * Klienti i Stripe-it për këtë llogari — krijohet një herë e ripërdoret.
 *
 * ⚠️  `idempotencyKey` i lidhur me id-në e përdoruesit. Dy kërkesa njëkohëse
 *     (dy skeda të hapura) do të krijonin dy klientë për të njëjtin njeri;
 *     i dyti do ta mbishkruante të parin te `users`, dhe abonimi i blerë me
 *     të parin do të bëhej i paarritshëm — pagesë që ekziston, akses që jo.
 *
 * ⚠️  ID-JA E RUAJTUR VERIFIKOHET PARA SE TË PËRDORET.
 *
 *     Një id klienti vlen vetëm brenda llogarisë që e krijoi. Kur çelësi
 *     ndërrohet — sandbox në vend të llogarisë kryesore, ose test në vend të
 *     live — klienti i ruajtur nuk ekziston më dhe çdo arkë e mëtejshme bie me
 *     "No such customer". Ndodhi më 19 nëntor 2026 gjatë vendosjes së parë.
 *
 *     Pa verifikim kjo nuk shërohet vetvetiu: id-ja e vdekur rri te `users`
 *     përgjithmonë dhe përdoruesi nuk blen dot kurrë më. Një kërkesë GET para
 *     arkës e zgjidh, dhe paguhet vetëm në çastin e blerjes.
 *
 *     Çelësi i idempotencës e mban brenda id-në e vjetër, që rikrijimi pas një
 *     pastrimi të mos kthejë sërish atë që sapo u hodh.
 */
async function customerAlive(id) {
  try {
    const customer = await stripe.customers.retrieve(id);
    /* Një klient i fshirë kthehet me status 200 dhe `deleted: true`. */
    return !customer?.deleted;
  } catch (err) {
    if (err instanceof stripe.StripeError && (err.code === "resource_missing" || err.status === 404)) {
      return false;
    }
    throw err;
  }
}

async function ensureCustomer(userId, user, profile) {
  const stored = user.stripe_customer_id;
  if (stored && (await customerAlive(stored))) return stored;

  if (stored) {
    await query(
      `UPDATE users SET stripe_customer_id = NULL, stripe_subscription_id = NULL WHERE id = ?`,
      [userId]
    );
  }

  const customer = await stripe.customers.create(
    {
      email: profile?.email ?? undefined,
      name: profile?.name ?? undefined,
      metadata: { user_id: userId },
    },
    { idempotencyKey: stored ? `customer:${userId}:${stored}` : `customer:${userId}` }
  );

  await query(`UPDATE users SET stripe_customer_id = ? WHERE id = ?`, [customer.id, userId]);
  return customer.id;
}

/** Përgjigjja kur çelësat ende nuk janë vendosur — gjendje e ditur, jo defekt. */
const notConfigured = (res) =>
  res.status(501).json({
    error: "Pagesat nuk janë aktivizuar ende.",
    code: "not_configured",
  });

/**
 * Dështimet e Stripe-it, të dukshme.
 *
 * ⚠️  MESAZHI I STRIPE-IT KTHEHET I PLOTË, NDRYSHE NGA RREGULLI I SHTËPISË.
 *
 *     Trajtuesi i përgjithshëm te `app.js` i fsheh gabimet me qëllim: mesazhet
 *     e MySQL-së përmbajnë emra tabelash dhe kolonash, dhe ato i japin
 *     sulmuesit hartën e databazës. Për Stripe-in ai rregull nuk vlen, dhe
 *     kostoja e tij u pa menjëherë: një `price_…` i krijuar te Test mode
 *     ndërsa çelësi ishte `sk_live_` dilte te ekrani si "Gabim i brendshëm" —
 *     pra pikërisht gabimi më i zakonshëm i vendosjes nuk kishte asnjë shenjë
 *     se ku ishte.
 *
 *     Mesazhet e Stripe-it janë përshkruese dhe jo të fshehta ("No such
 *     price"), dhe vetë Stripe i mbulon çelësat brenda tyre. Shifrat e kartës
 *     nuk kalojnë kurrë nga këtu — shih `services/billing.purchase`.
 *
 *     Këto janë gabime konfigurimi; pasi vendosja të jetë e saktë, një
 *     përdorues i vërtetë nuk i sheh. Refuzimi i kartës nuk vjen deri këtu:
 *     atë e trajton vetë faqja e Stripe-it.
 */
function stripeFail(res, err, next) {
  if (!(err instanceof stripe.StripeError)) return next(err);
  if (err.code === "not_configured") return notConfigured(res);

  console.error(`[artegogo] Stripe ${err.code}: ${err.message}`);
  return res.status(502).json({ error: `Stripe: ${err.message}`, code: err.code });
}

/**
 * Hap seancën e pagesës.
 *
 * Rrjedha që kërkoi klientja: karta jepet që në fillim, tri ditët nisin
 * menjëherë, dhe tarifimi ndodh ditën e katërt vetëm nëse nuk është anuluar.
 *
 * ⚠️  PROVA JEPET VETËM NJË HERË. `trial_used_at` e mban shenjën përtej
 *     anulimit dhe përtej skadimit; pa të, anulim-rinisja do të jepte tri ditë
 *     falas pa fund te e njëjta llogari.
 *
 * ⚠️  `skipTrial` VJEN NGA BUTONI, DHE DUHET.
 *
 *     Paywall-i ka dy butona: «Fillo provën 3-ditore falas» dhe «Paguaj tani».
 *     Deri më 20 nëntor 2026 të dy dërgonin të njëjtën kërkesë, dhe serveri e
 *     vendoste provën vetëm nga `trial_used_at`. Pasoja: kush shtypte «Paguaj
 *     tani» pa e pasur përdorur provën, merrte tri ditë falas dhe nuk
 *     tarifohej fare. Një klientes i doli «Rinovohet pas 3 ditë» në vend të
 *     një muaji, dhe llogaria mbeti pa pagesë.
 *
 *     Kërkesa e dytë nuk mund të nxirret nga gjendja — janë dy vendime të
 *     ndryshme të të njëjtit njeri me të njëjtën gjendje. Prandaj vjen nga
 *     ekrani.
 *
 *     Asnjë rrezik nga ana tjetër: `skipTrial` vetëm HEQ një favor. Një
 *     kërkesë e shtrembëruar me `skipTrial: true` tarifon dërguesin e saj.
 *
 * ⚠️  AKSESI NUK HAPET KËTU. Kjo rrugë kthen vetëm një fjalëkalim seance.
 *     Gjendja ndryshon kur Stripe konfirmon — me webhook, ose me
 *     `/checkout/confirm` kur njeriu kthehet te faqja. Po ta hapnim aksesin te
 *     kjo rrugë, do të mjaftonte ta thirrje dhe ta mbyllje faqen për të fituar
 *     një vit falas.
 *
 * ⚠️  ARKA RRI BRENDA APLIKACIONIT (`ui_mode: "embedded"`).
 *
 *     Fushat e kartës vizatohen nga Stripe brenda një kornize të mbyllur te
 *     fleta e abonimit; shifrat nuk kalojnë kurrë nga serveri ynë dhe
 *     përdoruesi nuk e lë kurrë NDIEJ-in. Kthehet `client_secret`, jo një
 *     adresë — `session.url` është bosh te kjo mënyrë.
 *
 * ⚠️  `redirect_on_completion: "never"` — PA RINGARKIM FAQEJE.
 *
 *     Me sjelljen e parazgjedhur, Stripe e çon dritaren te `return_url` pasi
 *     karta pranohet. Adresa do të ishte e jona, por ringarkimi i plotë e
 *     nxjerr njeriun nga fleta, e kthen te nisja dhe i humb vendin ku ishte.
 *     Me `never`, arka mbyllet brenda dhe aplikacioni vazhdon aty ku ishte;
 *     konfirmimi bëhet me `/checkout/confirm`, të thirrur nga `onComplete`.
 *
 *     Prandaj `return_url` nuk dërgohet fare — Stripe e refuzon bashkë me
 *     `never`. `cancel_url` as nuk pranohet këtu dhe as nuk duhet: anulimi
 *     është mbyllja e fletës.
 */
router.post("/checkout", async (req, res, next) => {
  try {
    if (!stripe.ready()) return notConfigured(res);

    const planId = req.body?.planId === "month" ? "month" : "year";
    const price = PRICE_FOR(planId);
    if (!price) return notConfigured(res);

    const user = await readUser(req.userId);

    /*
     * ⚠️  KUSH KA AKSES NUK BLEN NGA E PARA — E ZGJAT.
     *
     *     Këtu rrinte një `409`, dhe pasoja e tij ishte se njerëzit me dhuratë
     *     ose me kod nuk kishin asnjë mënyrë të abonoheshin: paywall-i nuk u
     *     hapej fare, dhe po t’u hapej, serveri i refuzonte. Tani e njëjta
     *     fletë pagese — e vetëmja që ka aplikacioni — bën të dyja punët;
     *     cila nga të dyja, e vendos serveri, jo ekrani.
     */
    if (hasPremium(user)) {
      return await zgjatjaEAbonimit(req, res, user, planId, price);
    }

    const customer = await ensureCustomer(req.userId, user, req.user);
    const skipTrial = req.body?.skipTrial === true;
    let trialDays = skipTrial || !trialEligible(user) ? null : TRIAL_DAYS;

    /*
     * ⚠️  FJALËN E FUNDIT PËR PROVËN E KA STRIPE, JO RRESHTI YNË.
     *
     *     Databaza jonë e mëson provën e mëparshme vetëm nëse webhook-u ose
     *     `/checkout/confirm` ka arritur të shkruajë. Stripe-i, përkundrazi, i
     *     mban të gjitha abonimet e një klienti — edhe ato të anuluara, edhe
     *     ato që mbaruan pa u paguar kurrë. Një lexim i vetëm, vetëm kur jemi
     *     gati t'ia japim provën, e mbyll përfundimisht rrugën e tri ditëve të
     *     dyta.
     *
     *     Kostoja është një kërkesë e vetme GET, dhe vetëm për llogaritë që
     *     duken ende të pacenuara. Kush shtyp «Paguaj tani» nuk e prek fare.
     */
    if (trialDays) {
      const meHerët = await stripe.subscriptions.list(customer);
      if ((meHerët?.data?.length ?? 0) > 0) trialDays = null;
    }

    const session = await stripe.checkout.createSession(
      {
        mode: "subscription",
        customer,
        client_reference_id: req.userId,
        line_items: [{ price, quantity: 1 }],
        locale: "auto",
        /* Karta kërkohet edhe kur shuma e parë është zero — kjo është e gjithë
           pika e provës me kartë. */
        payment_method_collection: "always",
        subscription_data: {
          metadata: { user_id: req.userId },
          ...(trialDays
            ? {
                trial_period_days: trialDays,
                /* Pa kartë në fund të provës, abonimi mbyllet — jo të mbetet
                   i hapur dhe i papaguar. */
                trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
              }
            : {}),
        },
        metadata: { user_id: req.userId },
        ui_mode: "embedded",
        redirect_on_completion: "never",
      },
      /*
       * Çelësi ndryshon çdo minutë, me qëllim.
       *
       * Brenda minutës, dy shtypje të butonit kthejnë TË NJËJTËN seancë — pra
       * një klikim i dyfishtë nuk hap dy abonime. Pas minutës, një përpjekje e
       * re e meriton një seancë të re: e para mund të ketë skaduar, ose njeriu
       * mund të ketë ndërruar planin.
       */
      { idempotencyKey: `checkout:${req.userId}:${planId}:${Math.floor(Date.now() / 60000)}` }
    );

    res.json({
      clientSecret: session.client_secret,
      sessionId: session.id,
      publishableKey: stripe.publishableKey(),
      testMode: stripe.isTestMode(),
    });
  } catch (err) {
    stripeFail(res, err, next);
  }
});

/**
 * Kthimi nga Stripe — zbatohet menjëherë, pa pritur webhook-un.
 *
 * ⚠️  NUK E ZËVENDËSON WEBHOOK-UN, E PLOTËSON. Webhook-u është burimi i
 *     vërtetë, sepse arrin edhe kur njeriu e mbyll skedën. Por ai mund të
 *     vonohet disa sekonda, dhe gjatë atyre sekondave ekrani do t'i thoshte
 *     "nuk ke abonim" dikujt që sapo pagoi. Kjo rrugë e mbyll atë boshllëk.
 *
 * ⚠️  SEANCA KONTROLLOHET SE KUJT I PËRKET. Pa atë kontroll, mjaftonte të
 *     merrje me mend — ose të kopjoje — një `cs_…` të dikujt tjetër për t'i
 *     marrë abonimin. Prandaj krahasohet `metadata.user_id`.
 */
router.post("/checkout/confirm", async (req, res, next) => {
  try {
    if (!stripe.configured()) return notConfigured(res);

    const sessionId = String(req.body?.sessionId ?? "").trim();
    if (!sessionId.startsWith("cs_")) {
      return res.status(400).json({ error: "Seanca e pagesës mungon." });
    }

    const session = await stripe.checkout.retrieveSession(sessionId);
    const owner = session?.metadata?.user_id ?? session?.client_reference_id;
    if (owner !== req.userId) {
      return res.status(403).json({ error: "Kjo pagesë nuk i përket kësaj llogarie." });
    }

    const subscription =
      session?.subscription && typeof session.subscription === "object"
        ? session.subscription
        : session?.subscription
          ? await stripe.subscriptions.retrieve(session.subscription)
          : null;

    if (!subscription) {
      /* Pagesa ende nuk ka mbaruar — nuk është gabim, është "prit pak". */
      return res.status(202).json({ pending: true, ...shape(await readUser(req.userId)) });
    }

    await applySubscription(subscription, { source: "app", eventId: null });
    res.json(shape(await readUser(req.userId)));
  } catch (err) {
    stripeFail(res, err, next);
  }
});

/**
 * Paneli i faturimit te Stripe — kartë e re, fatura, anulim.
 *
 * Anulimin e bën edhe `/cancel` brenda aplikacionit, siç kërkoi klientja. Ky
 * panel ekziston për atë që aplikacioni nuk e mbulon dot vetë: ndërrimin e
 * kartës së skaduar dhe shkarkimin e faturave, të cilat ligji i kërkon.
 */
router.post("/portal", async (req, res, next) => {
  try {
    if (!stripe.configured()) return notConfigured(res);

    const user = await readUser(req.userId);
    if (!user.stripe_customer_id) {
      return res.status(409).json({ error: "Kjo llogari nuk ka pagesa te Stripe." });
    }

    const session = await stripe.billingPortal.createSession({
      customer: user.stripe_customer_id,
      return_url: `${APP_URL()}/?pagesa=kthim`,
    });

    res.json({ url: session.url });
  } catch (err) {
    stripeFail(res, err, next);
  }
});

/* ═══════════════ ZGJATJA E NJË ABONIMI QË VAZHDON ═══════════════ */

/**
 * ═══════════════════════════════════════════════════════════════
 *  BLERJE SOT, NISJE KUR MBARON AJO QË KE
 * ═══════════════════════════════════════════════════════════════
 *
 * Kërkesë e klientes (11 dhjetor 2026): dikush me muajin falas deri më 5
 * janar duhet të mund ta blejë vitin sot, dhe viti t'i nisë më 5 janar — jo
 * në çastin e blerjes. Ditët që ka nuk humbasin.
 *
 * ⚠️  DY RRUGË, SEPSE GJENDJA ËSHTË VËRTET E NDRYSHME.
 *
 *   A) ABONIM I GJALLË TE STRIPE (mujor i paguar, vjetor i paguar).
 *      Nuk hapet abonim i dytë. Ndërrohet çmimi i atij që ekziston, me
 *      `proration_behavior: "none"`: asgjë nuk tarifohet sot, dhe fatura e
 *      radhës — pikërisht ditën kur mbaron periudha e paguar — vjen me
 *      çmimin e ri. Një abonim i dytë do të thoshte dy fatura, dy webhook-e
 *      që shkruajnë mbi njëri-tjetrin, dhe një njeri që paguan dy herë.
 *
 *   B) AKSES PA ABONIM (dhuratë, kod, akses i dhënë me dorë).
 *      Hapet një abonim i ri me `trial_period_days` sa ditë i kanë mbetur.
 *      Stripe nuk tarifon asgjë gjatë asaj dritareje dhe lëshon faturën e
 *      parë ditën që ajo mbaron.
 *
 * ⚠️  `trial_period_days` DHE JO `trial_end`.
 *
 *      Të dyja do ta bënin punën, por e para është tashmë në përdorim te
 *      `/checkout` me këtë llogari dhe këtë version të API-së — pra e provuar.
 *      `trial_end` ka kufij që ndryshojnë me versionin (ka pasur një prag
 *      prej 48 orësh), dhe një kufi i pakonfirmuar nuk provohet mbi një
 *      llogari Live me para të vërteta.
 *
 * ⚠️  DITËT RRUMBULLAKOSEN PËRPJETË (`Math.ceil`).
 *
 *      Me rrumbullakosje poshtë, prova do të mbaronte deri në 24 orë PARA
 *      aksesit të tanishëm, dhe `applySubscription` do ta shkurtonte
 *      `subscription_end_at`. Përpjetë, njeriu fiton disa orë — dhe asnjë
 *      çast nuk mbetet pa mbulim.
 */
const DITA_MS_Z = 24 * 60 * 60 * 1000;

/** Kufiri i sipërm i një prove te Stripe. Mbi të, zgjatja nuk ka kuptim. */
const ZGJATJA_MAX_DITE = 730;

/**
 * Zgjatja — e njëjta punë, pavarësisht se cila rrugë e thirri.
 *
 * ⚠️  THIRRET EDHE NGA `/checkout`.
 *
 *     Deri më 11 dhjetor 2026 `/checkout` kthente 409 për kë kishte akses, dhe
 *     ekrani duhej të mbante një fletë të dytë pagese vetëm për zgjatjen — dy
 *     rrugë që duhej të mbësnin të njëjtat gabime dhe të mbësnin vërtet.
 *     Tani fleta është një e vetëm: ajo që ekziston. Serveri vendos se çfarë
 *     do të thotë "blej" për këtë llogari.
 *
 * Hidh gabimet; thirrësi i ka të vetat `try/catch` me `stripeFail`.
 */
async function zgjatjaEAbonimit(req, res, user, planId, price) {
  {
    const fundi = new Date(user.subscription_end_at);
    const mbeten = Math.ceil((fundi.getTime() - Date.now()) / DITA_MS_Z);
    if (!Number.isFinite(mbeten) || mbeten < 1) {
      return res.status(409).json({ error: "Nuk ke abonim për të zgjatur." });
    }
    if (mbeten > ZGJATJA_MAX_DITE) {
      return res.status(409).json({
        error: "Aksesi yt shkon shumë larg për ta zgjatur tani.",
      });
    }

    /*
     * A është i gjallë vërtet abonimi te Stripe?
     *
     * ⚠️  `stripe_subscription_id` NUK MJAFTON. Mbetet i shkruar edhe pasi
     *     abonimi anulohet përfundimisht; po ta besonim, do të përpiqeshim të
     *     ndërronim çmimin e një abonimi të vdekur dhe njeriu do të mbetej pa
     *     asnjë rrugë për të paguar.
     */
    let live = null;
    if (user.stripe_subscription_id) {
      try {
        const gjetur = await stripe.subscriptions.retrieve(user.stripe_subscription_id);
        if (PREMIUM_STATES.has(gjetur?.status)) live = gjetur;
      } catch {
        live = null;
      }
    }

    /* ── A) Ndërrimi i planit te abonimi që ekziston ── */
    if (live) {
      const tani = planOf(live);
      const iRi = planId === "month" ? "monthly" : "yearly";

      /*
       * I njëjti plan, dhe rinovimi i ndezur — nuk ka çfarë të blihet.
       *
       * Kjo nuk është gabim, është përgjigje: abonimi vazhdon vetvetiu atë
       * ditë. Një "blerje" e dytë do të ishte e njëjta gjë me një emër tjetër.
       */
      if (tani === iRi && !live.cancel_at_period_end) {
        return res.status(409).json({
          error: "Ky abonim rinovohet vetvetiu — nuk ke pse ta blesh sërish.",
          code: "already_renewing",
        });
      }

      const item = live.items?.data?.[0];
      if (!item?.id) {
        return res.status(409).json({ error: "Abonimi te Stripe nuk u lexua dot." });
      }

      const updated = await stripe.subscriptions.update(live.id, {
        items: [{ id: item.id, price }],
        /* Asnjë tarifim dhe asnjë kredi sot: ndryshimi vlen nga fatura tjetër. */
        proration_behavior: "none",
        /* Kush kishte anuluar dhe zgjat tani, e do abonimin — rinovimi kthehet. */
        cancel_at_period_end: false,
        metadata: { user_id: req.userId },
      });

      await applySubscription(updated, { source: "app", eventId: null });

      return res.json({
        scheduled: true,
        startsAt: stripe.periodEnd(updated) ?? fundi,
        ...shape(await readUser(req.userId)),
      });
    }

    /* ── B) Abonim i ri që fle derisa të mbarojë aksesi i tanishëm ── */
    const customer = await ensureCustomer(req.userId, user, req.user);

    const session = await stripe.checkout.createSession(
      {
        mode: "subscription",
        customer,
        client_reference_id: req.userId,
        line_items: [{ price, quantity: 1 }],
        locale: "auto",
        payment_method_collection: "always",
        subscription_data: {
          /*
           * `kind: "extension"` NUK ËSHTË ZBUKURIM.
           *
           * Pa të, `statusOf` do ta lexonte këtë abonim si "provë" — dhe
           * profili do t'i shkruante dikujt që sapo bleu një vit "Prova falas
           * zgjat 3 ditë". Me të, gjendja bëhet `scheduled` dhe `trial_used_at`
           * nuk preket: dritarja këtu nuk është provë, është pritje.
           */
          metadata: { user_id: req.userId, kind: "extension" },
          trial_period_days: mbeten,
          trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
        },
        metadata: { user_id: req.userId, kind: "extension" },
        ui_mode: "embedded",
        redirect_on_completion: "never",
      },
      { idempotencyKey: `extend:${req.userId}:${planId}:${Math.floor(Date.now() / 60000)}` }
    );

    return res.json({
      clientSecret: session.client_secret,
      sessionId: session.id,
      publishableKey: stripe.publishableKey(),
      testMode: stripe.isTestMode(),
      startsAt: fundi,
      trialDays: mbeten,
    });
  }
}

/**
 * Rrugë e veçantë për zgjatjen.
 *
 * Mbetet për pajtueshmëri me versionet e faqes që e thirrin ende; puna e
 * vërtetë bëhet nga `/checkout`, që e njeh vetë gjendjen e llogarisë.
 */
router.post("/extend", async (req, res, next) => {
  try {
    if (!stripe.ready()) return notConfigured(res);

    const planId = req.body?.planId === "month" ? "month" : "year";
    const price = PRICE_FOR(planId);
    if (!price) return notConfigured(res);

    const user = await readUser(req.userId);
    if (!hasPremium(user)) {
      return res.status(409).json({ error: "Nuk ke abonim për të zgjatur." });
    }

    return await zgjatjaEAbonimit(req, res, user, planId, price);
  } catch (err) {
    stripeFail(res, err, next);
  }
});

/* ═══════════════ ANULIMI DHE RIKTHIMI ═══════════════ */

/**
 * Anulon abonimin.
 *
 * ⚠️  Aksesi NUK pritet menjëherë: `subscription_end_at` mbetet siç është,
 *     sepse periudha është paguar. Kush anulon një abonim vjetor në muajin e
 *     dytë e mban deri në fund të vitit — kërkesë e shprehur e klientes, dhe
 *     e drejtë: ato ditë janë blerë.
 *
 * ⚠️  DY RRUGË TË NDRYSHME, SIPAS ASAJ QË MBAN FATURIMIN.
 *
 *     Te Stripe, anulimi është veprim i vërtetë: `cancel_at_period_end = true`
 *     e ndalon tarifimin e radhës. Pa të, databaza jonë do të shkruante
 *     'cancelled' ndërsa karta vazhdonte të paguante — dhe përdoruesi do të
 *     kishte të drejtë të plotë të ankohej.
 *
 *     Te App Store dhe Google Play anulimi bëhet vetëm nga Cilësimet e
 *     telefonit; atje mbetet rruga e vjetër, ku regjistrohet vullneti.
 */
router.post("/cancel", async (req, res, next) => {
  /*
   * Stripe-i trajtohet PARA transaksionit, jo brenda tij.
   *
   * Një thirrje rrjeti brenda një transaksioni e mban rreshtin të kyçur sa
   * zgjat ajo — dhe `FOR UPDATE` mbi `users` do të bllokonte çdo kërkesë
   * tjetër të atij njeriu derisa Stripe të përgjigjej.
   */
  try {
    const current = await readUser(req.userId);
    if (current?.stripe_subscription_id) {
      if (!hasPremium(current)) {
        return res.status(409).json({ error: "Nuk ka abonim aktiv." });
      }

      const updated = await stripe.subscriptions.update(current.stripe_subscription_id, {
        cancel_at_period_end: true,
      });
      await applySubscription(updated, { source: "app", eventId: null });
      return res.json(shape(await readUser(req.userId)));
    }
  } catch (err) {
    if (!(err instanceof stripe.StripeError)) return next(err);
    /* Stripe nuk u arrit ose abonimi nuk ekziston më atje. NUK shkruajmë
       'cancelled' lokalisht: do të ishte premtim që nuk e mban dot kush. */
    return res.status(err.status === 404 ? 409 : 502).json({
      error: "Anulimi nuk u konfirmua nga Stripe. Provo sërish për pak.",
      code: err.code,
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[user]] = await connection.query(
      `SELECT id, ${FIELDS} FROM users WHERE id = ? FOR UPDATE`,
      [req.userId]
    );

    if (!user.subscription_start_at) {
      await connection.rollback();
      return res.status(409).json({ error: "Nuk ka abonim aktiv." });
    }

    await connection.query(
      `UPDATE users SET subscription_status = 'cancelled', cancelled_at = NOW() WHERE id = ?`,
      [req.userId]
    );
    await record(connection, req.userId, "cancelled", { plan: user.subscription_plan });
    await connection.commit();

    res.json(shape(await readUser(req.userId)));
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
});

/**
 * Rikthen një abonim të anuluar, sa kohë periudha nuk ka mbaruar.
 *
 * Te Stripe kjo është thjesht e kundërta e anulimit — `cancel_at_period_end`
 * kthehet te `false` dhe tarifimi i radhës rikthehet. Pas fundit të periudhës
 * nuk ka çfarë të rikthehet: abonimi atje është mbyllur dhe duhet një i ri.
 */
router.post("/resume", async (req, res, next) => {
  try {
    const current = await readUser(req.userId);
    if (current?.stripe_subscription_id) {
      if (!hasPremium(current)) {
        return res.status(409).json({ error: "Periudha ka mbaruar. Duhet një abonim i ri." });
      }

      const updated = await stripe.subscriptions.update(current.stripe_subscription_id, {
        cancel_at_period_end: false,
      });
      await applySubscription(updated, { source: "app", eventId: null });
      return res.json(shape(await readUser(req.userId)));
    }
  } catch (err) {
    if (!(err instanceof stripe.StripeError)) return next(err);
    return res.status(err.status === 404 ? 409 : 502).json({
      error: "Rikthimi nuk u konfirmua nga Stripe. Provo sërish për pak.",
      code: err.code,
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[user]] = await connection.query(
      `SELECT id, ${FIELDS} FROM users WHERE id = ? FOR UPDATE`,
      [req.userId]
    );

    if (!user.cancelled_at) {
      await connection.rollback();
      return res.status(409).json({ error: "Abonimi nuk është i anuluar." });
    }
    if (!hasPremium(user)) {
      await connection.rollback();
      return res.status(409).json({ error: "Periudha ka mbaruar. Duhet një abonim i ri." });
    }

    /* Kthimi te 'trial' nëse prova ende nuk ka mbaruar, ndryshe te 'active'. */
    const status = user.trial_used_at && user.subscription_status === "cancelled"
      ? (new Date(user.subscription_end_at) - new Date(user.subscription_start_at)) / 86400000 <= TRIAL_DAYS
        ? "trial"
        : "active"
      : "active";

    await connection.query(
      `UPDATE users SET subscription_status = ?, cancelled_at = NULL WHERE id = ?`,
      [status, req.userId]
    );
    await record(connection, req.userId, "resumed", { plan: user.subscription_plan });
    await connection.commit();

    res.json(shape(await readUser(req.userId)));
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
});

module.exports = router;
