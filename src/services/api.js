import { storage, STORAGE_KEYS } from "./storage.js";

/**
 * ═══════════════════════════════════════════════════════════════
 *  KLIENTI I API-së
 * ═══════════════════════════════════════════════════════════════
 *
 * I vetmi vend ku aplikacioni prek rrjetin. Çdo modul tjetër thërret
 * `api.get` / `api.post`, dhe nuk di as adresën, as token-in, as formën e
 * gabimeve.
 *
 * ⚠️  BAZA ËSHTË RELATIVE (`/api`) me qëllim.
 *
 *     Në prodhim faqja shërbehet nga `app.drartegogo.com`, ku edhe API-ja
 *     ndodhet te `/api` — pra e njëjta origjinë, dhe CORS-i nuk hyn fare në
 *     lojë. Në zhvillim, Vite-ja e përcjell `/api` te serveri (shih
 *     `vite.config.js`); përcjellja ndodh te Node-i, jo te shfletuesi, ndaj
 *     as aty nuk ka CORS.
 *
 *     Një adresë absolute do të kërkonte që `APP_ORIGIN` te cPanel të njihte
 *     edhe `localhost:5173` — pra konfigurim prodhimi i zgjeruar për hir të
 *     zhvillimit.
 */

/* `?.` sepse `import.meta.env` ekziston vetëm nën Vite; pa të, çdo provë
   e këtij moduli jashtë shfletuesit rrëzohet para se të nisë. */
const BASE = import.meta.env?.VITE_API_URL ?? "/api";

/** Sa pritet një përgjigje para se të dorëzohemi. */
const TIMEOUT_MS = 15000;

/**
 * Origjina e serverit — bosh te web-i, e plotë te aplikacioni nativ.
 *
 * ⚠️  KËTU ISHTE DEFEKTI I KOPERTINAVE TË REJA (14 dhjetor 2026).
 *
 *     Databaza e mban kopertinën si `/kopertina/emri.jpeg` — rrugë ndaj
 *     rrënjës. Te `app.drartegogo.com` ajo rrënjë është serveri, dhe figura
 *     vjen. Te aplikacioni i telefonit rrënja është VETË APLIKACIONI
 *     (`https://localhost`), ku ndodhen vetëm kopertinat që ishin aty ditën
 *     që u ndërtua pakoja. Pra çdo meditim i shtuar pas asaj dite dilte pa
 *     figurë — dhe asnjë ngarkim te cPanel nuk e ndreqte dot, sepse telefoni
 *     nuk e pyeste fare serverin.
 */
const ORIGJINA = (() => {
  const base = import.meta.env?.VITE_API_URL;
  if (!base || base.startsWith("/")) return "";
  try {
    return new URL(base).origin;
  } catch {
    return "";
  }
})();

/**
 * Rruga e një skedari media si adresë që hapet nga kudo.
 *
 * @param {string|null} path rruga nga databaza, p.sh. `/kopertina/x.jpeg`
 * @param {string|number|null} version çelës freskie — `updated_at` i rreshtit
 * @returns {string|null}
 */
export function mediaUrl(path, version = null) {
  if (!path) return path ?? null;
  /* Adresa të plota, `data:` dhe `blob:` nuk preken. */
  if (/^(https?:|data:|blob:|capacitor:)/i.test(path)) return path;

  const rruga = `${ORIGJINA}${path.startsWith("/") ? "" : "/"}${path}`;
  if (!version) return rruga;

  /*
   * Çelësi i freskisë — për kopertinat që ZËVENDËSOHEN me të njëjtin emër.
   *
   * Pa të, shfletuesi dhe WebView-i e mbajnë figurën e vjetër në kujtesë
   * me ditë: adresa nuk ndryshoi, pra për ta nuk ndryshoi asgjë. Me `?v=`
   * të lidhur me çastin e redaktimit, adresa e re lexohet një herë të vetme
   * dhe pastaj mbahet sërish në kujtesë — pra pa trafik të kotë.
   */
  const çelesi = String(version).replace(/\D/g, "").slice(0, 14);
  if (!çelesi) return rruga;
  return `${rruga}${rruga.includes("?") ? "&" : "?"}v=${çelesi}`;
}

/*
 * Token-i mbahet edhe në kujtesë, jo vetëm te `localStorage`.
 *
 * `storage` është asinkron, ndaj një `await` para çdo kërkese do të shtonte
 * një cikël të panevojshëm. Kujtesa është burimi i shpejtë; disku është ai që
 * mbijeton rifreskimin.
 */
let token = null;

/*
 * Dëgjuesit e ndryshimit të identitetit.
 *
 * ⚠️  Pa këtë, çdo efekt që lexon nga serveri rrjedh VETËM në montim — pra
 *     përpara hyrjes — dhe nuk rilexon kurrë pas saj. Medaljet, streak-u,
 *     zakonet dhe të preferuarat dilnin zero derisa faqja rifreskohej, edhe
 *     kur databaza i kishte të gjitha.
 */
const tokenListeners = new Set();

/** @returns {() => void} funksioni që e heq dëgjuesin */
export function onTokenChange(listener) {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

function announceToken() {
  for (const listener of tokenListeners) {
    try {
      listener(token);
    } catch {
      /* Një dëgjues i prishur nuk duhet ta ndalë hyrjen. */
    }
  }
}

/** Lexon token-in e ruajtur — thirret një herë, në nisje. */
export async function loadToken() {
  token = await storage.get(STORAGE_KEYS.token, null);
  return token;
}

export async function setToken(value) {
  token = value;
  await storage.set(STORAGE_KEYS.token, value);
  announceToken();
}

export async function clearToken() {
  token = null;
  await storage.remove(STORAGE_KEYS.token);
  announceToken();
}

export const hasToken = () => Boolean(token);

/* ─────────────── sesioni i zhvendosur ─────────────── */

/**
 * Serveri e njoftoi se llogaria u hap diku tjetër.
 *
 * ⚠️  I ndarë nga `onTokenChange`: heqja e token-it ndodh për çdo 401,
 *     përfshirë një të skaduar pas tridhjetë ditësh. Vetëm ky sinjal thotë
 *     PSE — dhe pa atë arsye, ekrani do të kërkonte hyrje pa shpjeguar asgjë.
 */
const sessionEndedListeners = new Set();

/** @returns {() => void} funksioni që e heq dëgjuesin */
export function onSessionEnded(listener) {
  sessionEndedListeners.add(listener);
  return () => sessionEndedListeners.delete(listener);
}

function announceSessionEnded(reason) {
  for (const listener of sessionEndedListeners) {
    try {
      listener(reason);
    } catch {
      /* Një dëgjues i prishur nuk duhet t'i ndalë të tjerët. */
    }
  }
}

/**
 * Gabim me kod statusi — që thirrësi të dallojë "pa abonim" (402) nga
 * "sesioni skadoi" (401) pa lexuar tekstin e mesazhit.
 */
export class ApiError extends Error {
  /**
   * @param {string} message mesazhi i serverit, gati për ekran
   * @param {number} status kodi HTTP; `0` kur serveri nuk u arrit fare
   * @param {string|null} code etiketa e serverit (`email_unverified`,
   *   `not_configured`…), kur ekranet duhet të sillen ndryshe e jo vetëm të
   *   tregojnë tekstin
   */
  constructor(message, status, code = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** Mesazhe për rastet ku serveri nuk arrihet fare. */
const OFFLINE = "Nuk u lidhëm me serverin. Kontrollo internetin.";
const SLOW = "Serveri nuk u përgjigj në kohë.";

async function request(path, { method = "GET", body, auth = true } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (err) {
    throw new ApiError(err?.name === "AbortError" ? SLOW : OFFLINE, 0);
  } finally {
    clearTimeout(timer);
  }

  /*
   * Një token i skaduar hiqet menjëherë. Pa këtë, çdo kërkesë e mëpasme do të
   * dërgonte të njëjtin token të pavlefshëm dhe do të merrte 401 — dhe
   * aplikacioni do të dukej i prishur në vend që thjesht i shkëputur.
   */
  if (response.status === 401 && auth) await clearToken();

  if (response.status === 204) {
    /* Rrjedha mbyllet kur ekziston — higjienë, që lidhja të lirohet menjëherë.
       (Chromium-i i shënon gjithsesi këto përgjigje pa trup si `ERR_ABORTED`
       te paneli i rrjetit; kjo është artefakt i tij, jo dështim: statusi është
       204 dhe të dhënat mbërrijnë te databaza.) */
    await response.body?.cancel?.().catch?.(() => {});
    return null;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    /* Përgjigje pa JSON — p.sh. faqja e gabimit e Passenger-it. */
  }

  /* Arsyeja lexohet VETËM pasi trupi është zbërthyer — heqja e token-it më
     lart ndodh para tij, sepse ajo nuk varet nga përmbajtja. */
  if (response.status === 401 && payload?.code === "session_replaced") {
    announceSessionEnded(payload.error);
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error ?? `Gabim ${response.status}.`,
      response.status,
      payload?.code ?? null
    );
  }

  /*
   * ⚠️  NJË PËRGJIGJE E SUKSESSHME PA TRUP ËSHTË GABIM, JO VLERË.
   *
   *     Deri më 23 nëntor 2026 këtu kthehej `null`, dhe thirrësi e zbërthente
   *     menjëherë: `establish({ token, user })` me `null` nxirrte te ekrani
   *     «Cannot destructure property 'token' from null or undefined value» —
   *     tekst i brendshëm JavaScript-i, te fusha ku njeriu pret një arsye.
   *
   *     Asnjë rrugë e API-së sonë nuk kthen 2xx pa JSON; `204` kapet më lart.
   *     Pra kur ndodh, fajin e ka diçka mes nesh dhe serverit — një proxy, një
   *     ndërprerje, një faqe gabimi e hostit. Statusi del te mesazhi, që ajo
   *     «diçka» të mos mbetet e padukshme.
   */
  if (payload === null) {
    throw new ApiError(`Serveri u përgjigj pa të dhëna (${response.status}).`, response.status);
  }

  return payload;
}

/**
 * NGARKIM SKEDARI — multipart, jo JSON.
 *
 * ⚠️  `Content-Type` NUK vendoset. Shfletuesi duhet ta shkruajë vetë, sepse
 *     vetëm ai e di kufirin (`boundary`) që ndan pjesët e trupit. Po ta
 *     vendosnim ne, serveri do të merrte një kufi të gabuar dhe skedari do të
 *     mbërrinte i palexueshëm.
 *
 * ⚠️  Afat i gjatë, jo 15 sekondat e zakonshme: një video 40MB mbi një lidhje
 *     shtëpiake i kalon lehtë, dhe ndërprerja do të dukej si gabim serveri.
 */
export async function upload(path, formData, { timeoutMs = 180000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: "POST",
      signal: controller.signal,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: formData,
    });
  } catch (err) {
    throw new ApiError(err?.name === "AbortError" ? SLOW : OFFLINE, 0);
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401) await clearToken();

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    /* Përgjigje pa JSON — p.sh. faqja e gabimit e Passenger-it. */
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error ?? `Gabim ${response.status}.`,
      response.status,
      payload?.code ?? null
    );
  }
  return payload;
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: "GET" }),
  post: (path, body, opts) => request(path, { ...opts, method: "POST", body }),
  put: (path, body, opts) => request(path, { ...opts, method: "PUT", body }),
  del: (path, opts) => request(path, { ...opts, method: "DELETE" }),
};
