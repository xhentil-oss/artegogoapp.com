import { api, hasToken } from "./api.js";
import { storage, STORAGE_KEYS } from "./storage.js";

/**
 * ═══════════════════════════════════════════════════════════════
 *  RADHA E SEANCAVE — meditimi i mbaruar nuk humbet
 * ═══════════════════════════════════════════════════════════════
 *
 * ⚠️  PSE EKZISTON (16 dhjetor 2026, kërkesë e klientit).
 *
 *     Një seancë shkruhet te serveri në çastin kur meditimi mbaron. Nëse ai
 *     çast gjen pajisjen pa rrugë — pa rrjet, ose e nxjerrë nga llogaria sepse
 *     u hy diku tjetër («një llogari, një pajisje») — kërkesa dështonte dhe
 *     seanca mbetej vetëm te ekrani. Hyrja e radhës lexonte historikun nga
 *     serveri, serveri fitonte, dhe meditimi i bërë zhdukej: pa minuta, pa
 *     ditë te vargu, pa medalje.
 *
 *     Tani seanca që nuk u dërgua ruhet këtu, me çastin kur u dëgjua, dhe
 *     niset sapo të ketë sërish hyrje dhe rrjet. Serveri e vendos te dita e
 *     dëgjimit, jo te dita e mbërritjes, dhe nuk e shkruan dy herë.
 *
 * ⚠️  ÇDO SEANCË MBAN LLOGARINË E VET.
 *
 *     Pas një nxjerrjeje mund të hyjë dikush tjetër te e njëjta pajisje. Pa
 *     këtë shenjë, meditimi i të parit do t'i shkruhej të dytit. Një seancë
 *     pret llogarinë e saj; nëse ajo nuk kthehet brenda afatit, bie.
 */

/** I njëjti afat si te serveri (`VONESA_MAX_MS` te `api/src/routes/me.js`). */
const AFATI_MS = 7 * 24 * 60 * 60 * 1000;

/** Radha nuk rritet pa kufi te një pajisje që s'lidhet kurrë. */
const MAX_NE_RADHE = 100;

/*
 * Një veprim në një kohë.
 *
 * Shtimi dhe dërgimi lexojnë e shkruajnë të njëjtën listë; po të rridhnin
 * njëherësh, njëri do të mbishkruante punën e tjetrit dhe një seancë do të
 * humbte pikërisht te mekanizmi që ekziston për të mos e humbur.
 */
let zinxhiri = Promise.resolve();
const neRadhe = (pune) => {
  const hapi = zinxhiri.then(pune, pune);
  zinxhiri = hapi.catch(() => {});
  return hapi;
};

const lexo = async () => {
  const lista = await storage.get(STORAGE_KEYS.pendingSessions, []);
  return Array.isArray(lista) ? lista : [];
};

const eVjeter = (zeri, tani = Date.now()) => {
  const kur = Date.parse(zeri?.payload?.listened_at ?? "");
  return !Number.isFinite(kur) || tani - kur > AFATI_MS;
};

/**
 * A ia vlen të provohet sërish pas këtij gabimi?
 *
 * Po: pa rrjet (0), pa hyrje (401), server i zënë ose i rënë (429, 5xx).
 * Jo: kërkesë që serveri e kuptoi dhe e refuzoi (400, 422…) — ridërgimi do
 * të merrte të njëjtën përgjigje përgjithmonë.
 */
export const iaVlenSerish = (err) => {
  const status = err?.status ?? 0;
  return status === 0 || status === 401 || status === 429 || status >= 500;
};

/**
 * Ruan një seancë për t'u dërguar më vonë.
 *
 * @param {object} payload trupi i `POST /me/sessions`, me `listened_at`
 * @param {string|null} userId llogaria që e dëgjoi
 */
export function radhit(payload, userId) {
  /* Pa llogari nuk dihet kujt i takon, dhe pa çast nuk dihet cilës ditë. */
  if (!userId || !payload?.listened_at) return Promise.resolve(false);
  /* Jashtë afatit serveri nuk e pranon më; nuk ka pse të presë. */
  if (eVjeter({ payload })) return Promise.resolve(false);

  return neRadhe(async () => {
    const lista = (await lexo()).filter((z) => !eVjeter(z));
    const ekziston = lista.some(
      (z) =>
        z.userId === userId &&
        z.payload.listened_at === payload.listened_at &&
        (z.payload.meditation_id ?? null) === (payload.meditation_id ?? null)
    );
    if (ekziston) return true;

    lista.push({ userId, payload });
    await storage.set(STORAGE_KEYS.pendingSessions, lista.slice(-MAX_NE_RADHE));
    return true;
  });
}

/**
 * Dërgon gjithçka që i takon llogarisë së hyrë.
 *
 * @returns {Promise<number>} sa seanca u shkruan te serveri
 */
export function dergoRadhen() {
  return neRadhe(async () => {
    if (!hasToken()) return 0;

    const llogaria = await storage.get(STORAGE_KEYS.account, null);
    if (!llogaria?.id) return 0;

    const lista = await lexo();
    if (lista.length === 0) return 0;

    const mbeten = [];
    let derguar = 0;
    let ndal = false;

    for (const zeri of lista) {
      if (eVjeter(zeri)) continue;

      /* E dikujt tjetër, ose rruga u mbyll gjatë këtij kalimi: pret. */
      if (ndal || zeri.userId !== llogaria.id) {
        mbeten.push(zeri);
        continue;
      }

      try {
        await api.post("/me/sessions", zeri.payload);
        derguar += 1;
      } catch (err) {
        if (!iaVlenSerish(err)) continue;
        mbeten.push(zeri);
        /* Pa rrjet ose pa hyrje, të tjerat do të dështonin njësoj. */
        ndal = true;
      }
    }

    await storage.set(STORAGE_KEYS.pendingSessions, mbeten);
    return derguar;
  });
}
