import { storage, STORAGE_KEYS } from "./storage.js";
import { api, setToken, clearToken, hasToken } from "./api.js";

/**
 * LLOGARIA E PËRDORUESIT — kufiri me shërbimin e vërtetetimit.
 *
 * Fjalëkalimi verifikohet te serveri, siç duhet: `POST /auth/login` e krahason
 * me `users.password_hash` (bcrypt) dhe kthen një token JWT. Këtu ai vetëm
 * kalon — **nuk ruhet askund**, as i hash-uar, as i kriptuar.
 *
 * ⚠️  Kontrollet më poshtë (`validate`) janë vetëm mirësjellje ndaj
 *     përdoruesit: kursejnë një kërkesë rrjeti kur email-i është dukshëm i
 *     gabuar. Ato NUK janë siguri — kushdo që hap DevTools i anashkalon. I
 *     vetmi kontroll që vlen është ai i serverit, dhe ai bëhet gjithsesi.
 *
 * Serveri kthen `{ token, user }`. Token-i shkon te `services/api.js`, që e
 * vendos te çdo kërkesë e mëpasme; nga `user` mbahet vetëm sa i duhet
 * aplikacionit për të ditur kush është.
 */

/** Sa i gjatë duhet të jetë fjalëkalimi. Kufiri i vërtetë vendoset te serveri. */
export const MIN_PASSWORD = 6;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const isEmail = (value) => EMAIL_RE.test((value ?? "").trim());

/**
 * Verifikon fushat përpara se të prekim shërbimin.
 * @returns {string|null} mesazhi i gabimit, ose null kur është në rregull
 */
export function validate({ email, password }) {
  if (!isEmail(email)) return "Shkruaj një email të vlefshëm.";
  if ((password ?? "").length < MIN_PASSWORD) {
    return `Fjalëkalimi duhet të ketë së paku ${MIN_PASSWORD} shenja.`;
  }
  return null;
}

/** Llogaria e ruajtur, ose null. */
export const currentAccount = () => storage.get(STORAGE_KEYS.account, null);

/**
 * Rifreskon nga serveri atë pak që vjetrohet te llogaria e ruajtur.
 *
 * ⚠️  EKZISTON PËR `createdAt` — SPIRANCËN E RITMIT DITOR.
 *
 *     Deri më 14 dhjetor 2026 serveri nuk e kthente fare datën e hapjes, dhe
 *     hyrja e mbushte me çastin e saj. Pra çdo hyrje e re e kthente njeriun
 *     te "dita 1", dhe ritmi i tij nisej nga e para. Pa këtë rifreskim, të
 *     gjithë ata që janë hyrë më parë do ta mbanin atë vlerë të rreme
 *     derisa të dilnin e të hynin sërish.
 *
 * ⚠️  PREKEN VETËM FUSHAT QE VIJNË NGA SERVERI DHE NUK KANË GJENDJE KËTU.
 *     Abonimi ka logjikën e vet te `SessionContext` — një mbishkrim i verbër
 *     këtu do të prishte pikërisht atë që ajo mban me kujdes.
 *
 * @returns {Promise<object|null>} llogaria e re, ose `null` kur s'ka ndryshim
 */
export async function syncAccount() {
  if (!hasToken()) return null;

  try {
    const data = await api.get("/auth/me");
    const user = data?.user;
    const account = await currentAccount();
    if (!user || !account) return null;

    const next = {
      ...account,
      createdAt: user.created_at ?? account.createdAt,
      isAdmin: Boolean(user.is_admin),
      onboarded: Boolean(user.onboarding_completed),
    };

    /* Pa shkrim kur asgjë nuk ndryshoi — as te disku, as te ekrani. */
    const njejtë = ["createdAt", "isAdmin", "onboarded"].every((k) => next[k] === account[k]);
    if (njejtë) return null;

    await storage.set(STORAGE_KEYS.account, next);
    return next;
  } catch {
    /* Pa rrjet, llogaria e ruajtur mbetet e vlefshme. */
    return null;
  }
}

/**
 * Krijon llogari të re.
 * @returns {Promise<{ ok: true, account: object } | { ok: false, error: string }>}
 */
/**
 * Ruan token-in dhe llogarinë pas një përgjigjeje të suksesshme.
 *
 * Nga `user` mbahen vetëm fushat që i duhen aplikacionit. Kopjimi i gjithë
 * objektit do të linte te `localStorage` gjendjen e abonimit — dhe ajo lexohet
 * gjithmonë nga serveri, sepse aty nuk redaktohet dot.
 */
async function establish({ token, user }, fallbackEmail) {
  const account = {
    id: user?.id ?? null,
    email: user?.email ?? fallbackEmail,
    name: user?.name ?? null,
    /*
     * ⚠️  E drejta e admin-it vjen NGA SERVERI (`users.is_admin`), jo nga një
     *     ndërprerës te pajisja. Ruhet vetëm që ekrani të dijë çfarë të
     *     tregojë; vendimin e vërtetë e merr `requireAdmin` te çdo shkrim,
     *     ndaj një vlerë e ndryshuar me dorë nuk jep asnjë të drejtë.
     */
    isAdmin: Boolean(user?.is_admin),
    /*
     * ⚠️  A e ka kaluar onboarding-un — SIPAS SERVERIT.
     *
     *     Deri më 17 nëntor 2026 kjo pyetje i bëhej vetëm pajisjes: profili
     *     rrinte te `localStorage` dhe asgjëkund tjetër. Kush hynte nga një
     *     telefon i dytë, ose pasi kishte pastruar shfletuesin — p.sh. pas
     *     një rivendosjeje fjalëkalimi — gjente sërish ekranin "Mirë se
     *     erdhe", sikur të mos kishte përdorur kurrë aplikacionin.
     */
    onboarded: Boolean(user?.onboarding_completed),
    createdAt: user?.created_at ?? new Date().toISOString(),
  };
  await setToken(token);
  await storage.set(STORAGE_KEYS.account, account);
  return { ok: true, account };
}

/**
 * Krijim llogarie.
 *
 * ⚠️  NUK HYN MENJËHERË. Serveri nuk kthen më token te regjistrimi: dërgon një
 *     email dhe pret klikimin. Kështu një adresë e trilluar nuk hap llogari —
 *     kërkesa e klientes, 16 nëntor 2026.
 *
 * @returns {{ok:true, pending:true, email:string, message:string}|{ok:false, error:string}}
 */
export async function signUp({ email, password }) {
  const problem = validate({ email, password });
  if (problem) return { ok: false, error: problem };

  const clean = email.trim().toLowerCase();
  try {
    const data = await api.post("/auth/register", { email: clean, password }, { auth: false });

    /*
     * Serverët e vjetër (para ngarkimit të API-së së re) kthejnë ende token.
     * Atëherë sillemi si më parë — përndryshe aplikacioni do të ngecte te një
     * ekran "kontrollo email-in" për një email që serveri nuk e dërgoi kurrë.
     */
    if (data?.token) return await establish(data, clean);

    return {
      ok: true,
      pending: true,
      email: clean,
      message: data?.message ?? "Të dërguam një email. Hap link-un brenda tij për të hapur llogarinë.",
    };
  } catch (err) {
    /* Serveri e formulon vetë mesazhin — përfshirë "Kjo llogari ekziston". */
    return { ok: false, error: err.message };
  }
}

/**
 * Hap llogarinë me token-in e verifikimit nga email-i.
 *
 * Pas suksesit përdoruesi është brenda: sapo provoi se adresa është e tij.
 */
export async function completeVerification(token) {
  if (!token || token.length !== 64) return { ok: false, error: "Link i pavlefshëm." };

  try {
    const data = await api.post("/auth/verify", { token }, { auth: false });
    return await establish(data, data?.user?.email);
  } catch (err) {
    return { ok: false, error: err?.message ?? "Verifikimi dështoi." };
  }
}

/** Kërkon një link të ri verifikimi. Përgjigjja është e njëjtë për çdo rast. */
export async function resendVerification(email) {
  const clean = String(email ?? "").trim().toLowerCase();
  if (!clean.includes("@")) return { ok: false, error: "Shkruaj një email të vlefshëm." };

  try {
    const data = await api.post("/auth/resend", { email: clean }, { auth: false });
    return { ok: true, message: data?.message ?? "Link-u i ri është nisur." };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Dërgimi dështoi." };
  }
}

/**
 * Token-i i verifikimit nga adresa — `/?verify=<token>`.
 * I njëjti mekanizëm si `?reset=`; aplikacioni nuk ka rrugëzim.
 */
export function verifyTokenFromUrl() {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("verify");
  return value && value.length === 64 ? value : null;
}

/** Heq `?verify=` nga adresa pa rifreskuar faqen. */
export function clearVerifyFromUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("verify");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}

/**
 * Hyrje në një llogari.
 *
 * ⚠️  Kur kredencialet janë të gabuara, serveri kthen të njëjtin mesazh për
 *     një email që nuk ekziston dhe për një fjalëkalim të gabuar. Kjo është e
 *     qëllimshme dhe nuk duhet "përmirësuar": mesazhe të ndryshme do t'i
 *     tregonin kujtdo se cilat email-e janë të regjistruara.
 */
export async function signIn({ email, password }) {
  const problem = validate({ email, password });
  if (problem) return { ok: false, error: problem };

  const clean = email.trim().toLowerCase();
  try {
    const data = await api.post("/auth/login", { email: clean, password }, { auth: false });
    return await establish(data, clean);
  } catch (err) {
    /* `code` përcillet që ekrani të dallojë "pa verifikuar" nga një fjalëkalim
       i gabuar — i pari ka një rrugë dalëse, i dyti jo. */
    return { ok: false, error: err.message, code: err?.code ?? null };
  }
}

/**
 * Shënon te serveri se onboarding-u u krye, bashkë me emrin.
 *
 * ⚠️  Ky shkrim është i vetmi që e bën profilin të mbijetojë ndërrimin e
 *     pajisjes. Pa të, `users.onboarding_completed` mbetet 0 përgjithmonë
 *     dhe çdo hyrje e re nga një telefon tjetër nis nga "Mirë se erdhe".
 *
 * ⚠️  Nuk hedh kurrë. Onboarding-u ka mbaruar te pajisja pavarësisht nëse
 *     rrjeti e pranoi shkrimin; një gabim këtu nuk duhet ta mbajë
 *     përdoruesin jashtë aplikacionit. Llogaria e re e provon sërish te
 *     hyrja e radhës, sepse `establish` e lexon flamurin nga serveri.
 *
 * @returns {Promise<object|null>} llogaria e rifreskuar, ose null
 */
export async function saveProfile({ name }) {
  if (!hasToken()) return null;
  try {
    const data = await api.put("/auth/me", {
      name: name?.trim() || null,
      onboarding_completed: true,
    });
    const account = await currentAccount();
    if (!account) return null;
    const next = {
      ...account,
      name: data?.user?.name ?? name?.trim() ?? account.name,
      onboarded: true,
    };
    await storage.set(STORAGE_KEYS.account, next);
    return next;
  } catch {
    return null;
  }
}

/**
 * Shkëputje — heq token-in dhe llogarinë, por RUAN progresin në pajisje.
 *
 * Token-i hiqet i pari: nëse diçka dështon në mes, më mirë të mbetet një
 * llogari pa token (që thjesht kërkon hyrje) sesa një token pa llogari.
 */
export async function signOut() {
  await clearToken();
  await storage.remove(STORAGE_KEYS.account);
  /* Shpërblimet e llogarisë së mëparshme hiqen: përndryshe hyrja e radhës do
     të shihte për një çast medaljet e dikujt tjetër. */
  await storage.remove(STORAGE_KEYS.rewards);
  /* Po ashtu rrugëtimi: ditët e kryera janë të llogarisë, jo të pajisjes. */
  await storage.remove(STORAGE_KEYS.journey);
}

/**
 * Fshin llogarinë përgjithmonë.
 *
 * ⚠️  NUK KTHEHET MBRAPSHT. Serveri fshin rreshtin te `users`, dhe të 20
 *     tabelat e lidhura ikin me `ON DELETE CASCADE`: seancat, medaljet,
 *     streak-u, zakonet, të preferuarat, krijimet, rrugëtimi, abonimi.
 *
 * ⚠️  PAJISJA PASTROHET E TËRA, jo si te `signOut`. Zakonet dhe të preferuarat
 *     ruhen pa ndarje sipas llogarie, ndaj po të mbeteshin, llogaria e radhës
 *     te ky telefon do t'i shihte si të vetat.
 *
 * ⚠️  Pastrimi bëhet VETËM pas suksesit te serveri. Po ta bënim përpara, një
 *     fjalëkalim i gabuar do të zhdukte të dhënat e pajisjes pa fshirë asgjë
 *     te serveri — humbja më e keqe e mundshme.
 *
 * @param {string} password fjalëkalimi aktual, si konfirmim
 * @returns {Promise<{ok:true} | {ok:false, error:string}>}
 */
export async function deleteAccount(password) {
  if (!password) return { ok: false, error: "Shkruaj fjalëkalimin për të konfirmuar." };

  try {
    await api.del("/auth/me", { body: { password } });
  } catch (err) {
    if (err?.status === 401) return { ok: false, error: "Fjalëkalimi nuk përputhet." };
    if (err?.status === 403) return { ok: false, error: err.message };
    return { ok: false, error: err?.message ?? "Fshirja nuk u krye." };
  }

  await clearToken();
  await storage.clearAll();
  return { ok: true };
}

/* ─────────────── rivendosja e fjalëkalimit ─────────────── */

/**
 * Kërkon një link rivendosjeje.
 *
 * ⚠️  Serveri kthen TË NJËJTËN përgjigje edhe kur email-i nuk ekziston, dhe
 *     ekrani duhet ta respektojë atë: një "kjo llogari nuk ekziston" do t'i
 *     tregonte kujtdo se cilat email-e janë të regjistruara. Prandaj mesazhi
 *     vjen nga serveri, dhe klienti nuk shton asnjë përfundim të vetin.
 *
 * @returns {Promise<{ok:boolean, message?:string, error?:string, notConfigured?:boolean}>}
 */
export async function requestReset(email) {
  if (!isEmail(email)) return { ok: false, error: "Shkruaj një email të vlefshëm." };

  try {
    const data = await api.post("/auth/forgot", { email: email.trim().toLowerCase() }, { auth: false });
    return { ok: true, message: data?.message };
  } catch (err) {
    if (err?.status === 501) return { ok: false, notConfigured: true, error: err.message };
    return { ok: false, error: err?.message ?? "Kërkesa dështoi." };
  }
}

/**
 * Vendos fjalëkalimin e re me token-in nga email-i.
 *
 * Pas suksesit përdoruesi HYN menjëherë — serveri kthen token-in bashkë me
 * llogarinë. Ai sapo provoi identitetin përmes email-it; një ekran hyrjeje pas
 * kësaj do të ishte hap i kotë.
 */
export async function resetPassword({ token, password }) {
  if ((password ?? "").length < MIN_PASSWORD) {
    return { ok: false, error: `Fjalëkalimi duhet të ketë së paku ${MIN_PASSWORD} shenja.` };
  }

  try {
    const data = await api.post("/auth/reset", { token, password }, { auth: false });
    return await establish(data, data?.user?.email);
  } catch (err) {
    return { ok: false, error: err?.message ?? "Rivendosja dështoi." };
  }
}

/**
 * Token-i i rivendosjes nga adresa, nëse është.
 *
 * Aplikacioni nuk ka rrugëzim; link-u i email-it është `/?reset=<token>`, dhe
 * ekrani i hyrjes e lexon që andej.
 */
export function resetTokenFromUrl() {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("reset");
  return value && value.length === 64 ? value : null;
}

/**
 * Heq `?reset=` nga adresa pa rifreskuar faqen.
 *
 * ⚠️  Duhet patjetër pas rivendosjes: përndryshe token-i mbetet te shiriti i
 *     adresës, hyn te historiku i shfletuesit, dhe kopjohet bashkë me link-un
 *     kur përdoruesi e ndan faqen.
 */
export function clearResetFromUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("reset");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}
