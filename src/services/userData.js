import { api, hasToken } from "./api.js";
import { storage, STORAGE_KEYS } from "./storage.js";
import { findMeditation } from "./contentRepository.js";
import { postFromServer } from "./catalog.js";
import { isDatabaseId } from "../lib/ids.js";
import { sessionMoodValue } from "../data/tracking.js";
/* Etiketa e ditës mbahet te një vend i vetëm: dy kopje devijojnë, dhe grafiku
   do të tregonte "31 Gsh" ndërsa historiku "Sot" për të njëjtën ditë. */
import { dayLabel } from "../domain/history.js";
import { dergoRadhen, iaVlenSerish, radhit } from "./sessionOutbox.js";

/**
 * ═══════════════════════════════════════════════════════════════
 *  TË DHËNAT E PËRDORUESIT — nga shfletuesi te databaza
 * ═══════════════════════════════════════════════════════════════
 *
 * Zakonet, gjendjet, historiku, të preferuarat dhe shkarkimet shkruheshin te
 * `localStorage`. Tani shkruhen te serveri, dhe `localStorage` mbetet vetëm
 * kujtesë e ndërmjetme — që aplikacioni të hapet edhe pa internet.
 *
 * ⚠️  SERVERI ËSHTË BURIMI I VËRTETË, JO SHFLETUESI.
 *     Prandaj `load()` e mbishkruan gjendjen lokale kur përgjigjet: nëse
 *     përdoruesi ka meditutar te telefoni, historiku duhet të shfaqet edhe te
 *     kompjuteri. E kundërta — të mbetej lokalja — do të thoshte dy realitete
 *     paralele që nuk pajtohen kurrë.
 *
 * Çdo çelës ka dy funksione:
 *   `load()`           — sjell gjendjen e plotë nga serveri, në formën lokale
 *   `write(prev, next)` — nxjerr NDRYSHIMIN dhe dërgon vetëm atë
 *
 * `write` punon me ndryshimin, jo me gjendjen e plotë, sepse endpoint-et janë
 * të tipizuara (`PUT /favorites/:id`, `DELETE /favorites/:id`) — nuk ka asnjë
 * rrugë që pranon "ja e gjithë lista". Kjo është zgjedhje e serverit dhe e
 * saktë: dërgimi i listës së plotë do të lejonte një klient të fshinte pa
 * dashje gjithçka me një kërkesë të cunguar.
 */

/* ─────────────── ndihmësa ─────────────── */

/** Çelësat e shtuar dhe të hequr mes dy objektesh. */
function diffKeys(prev = {}, next = {}) {
  const added = Object.keys(next).filter((k) => !(k in prev));
  const removed = Object.keys(prev).filter((k) => !(k in next));
  return { added, removed };
}

/** Data e sotme sipas orës së pajisjes — vetëm për etiketa, kurrë për shkrim. */
const todayLocal = () => new Intl.DateTimeFormat("en-CA").format(new Date());

/* ─────────────── zakonet ─────────────── */

/*
 * Serveri kthen rreshta `{date, habit_type, value}`; aplikacioni pret
 * `{ "2026-08-31": { water: true } }`. Përkthimi bëhet vetëm këtu.
 */
const habits = {
  async load() {
    const rows = await api.get("/me/habits?days=365");
    const map = {};
    for (const row of rows ?? []) {
      (map[row.date] ??= {})[row.habit_type] = Number(row.value) > 0;
    }
    return map;
  },

  async write(prev, next) {
    const today = todayLocal();
    const before = prev[today] ?? {};
    const after = next[today] ?? {};

    /* Vetëm dita e sotme shkruhet — serveri e refuzon gjithsesi çdo datë
       tjetër, sepse e llogarit vetë nga zona kohore e përdoruesit. */
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
      (id) => Boolean(before[id]) !== Boolean(after[id])
    );

    await Promise.all(
      changed.map((id) => api.put(`/me/habits/${encodeURIComponent(id)}`, { value: after[id] ? 1 : 0 }))
    );
  },
};

/* ─────────────── gjendja emocionale ─────────────── */

const moods = {
  async load() {
    const rows = await api.get("/me/moods?days=365");
    return Object.fromEntries((rows ?? []).map((row) => [row.date, Number(row.mood_score)]));
  },

  async write(prev, next) {
    const today = todayLocal();
    if (prev[today] === next[today] || next[today] == null) return;
    await api.put("/me/moods", { mood_score: Number(next[today]) });
  },
};

/* ─────────────── kartela me fytyra ─────────────── */

/*
 * Gjendja e ditës me pesë fytyra — `face_moods` te serveri (migrimi 135).
 *
 * ⚠️  DERI MË 16 DHJETOR 2026 RRINTE VETËM TE PAJISJA: nuk dilte te një
 *     telefon tjetër dhe humbiste kur aplikacioni çinstalohej.
 *
 * ⚠️  NGJITJA E PARË, NJË HERË PËR PAJISJE.
 *
 *     Serveri fiton te çdo lexim. Herën e parë, kjo do t'i fshinte fytyrat e
 *     ditëve të fundit që pajisja i mban e serveri ende jo. Ndaj ato dërgohen
 *     përpara, me ditën e tyre, dhe vetëm pastaj lexohet lista. Shenja
 *     `facesMigrated` vihet vetëm pasi serveri u përgjigj — një API pa
 *     tabelën (503) e lë ngjitjen për herën tjetër.
 */
const VLERE_FYTYRE = (v) => Number.isInteger(v) && v >= 1 && v <= 5;

const faces = {
  async load() {
    const lexo = async () => {
      const rows = await api.get("/me/faces?days=365");
      return Object.fromEntries((rows ?? []).map((row) => [row.date, Number(row.score)]));
    };

    let map = await lexo();
    if (await storage.get(STORAGE_KEYS.facesMigrated, false)) return map;

    const lokale = (await storage.get(STORAGE_KEYS.faces, {})) ?? {};
    let derguar = 0;
    for (const [dita, vlera] of Object.entries(lokale)) {
      if (map[dita] != null || !VLERE_FYTYRE(vlera)) continue;
      try {
        await api.put("/me/faces", { score: vlera, date: dita });
        derguar += 1;
      } catch {
        /* Ditë jashtë afatit, ose rrjet i prishur: nuk e ndal të tjerat. */
      }
    }
    await storage.set(STORAGE_KEYS.facesMigrated, true);
    if (derguar > 0) map = await lexo();
    return map;
  },

  async write(prev, next) {
    /* Vetëm zëri që ndryshoi. Dita nuk dërgohet: e vendos serveri, sipas
       zonës kohore të përdoruesit — si te zakonet dhe gjendjet. */
    const ndryshuar = Object.keys(next).filter(
      (dita) => next[dita] !== prev[dita] && VLERE_FYTYRE(next[dita])
    );
    if (ndryshuar.length === 0) return;
    const efundit = ndryshuar.sort()[ndryshuar.length - 1];
    await api.put("/me/faces", { score: next[efundit] });
  },
};

/* ─────────────── njoftim kur një seancë shkon te serveri ─────────────── */

/*
 * Streak-u dhe medaljet i llogarit një trigger brenda MySQL-së, sapo seanca
 * shkruhet. Pa këtë sinjal, aplikacioni nuk do ta dinte se diçka ndryshoi —
 * dhe medalja e fituar do të shfaqej vetëm pas rifreskimit të faqes.
 */
const sessionListeners = new Set();

/** @returns {() => void} funksioni që e heq dëgjuesin */
export function onSessionSaved(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

const announceSession = () => {
  for (const listener of sessionListeners) {
    try {
      listener();
    } catch {
      /* Një dëgjues i prishur nuk duhet ta ndalë ruajtjen. */
    }
  }
};

/**
 * Dërgon seancat që prisnin, dhe njofton nëse ndonjë mbërriti.
 *
 * Thirret para çdo leximi të historikut, dhe sa herë pajisja rifiton rrugën
 * (rrjeti kthehet, ekrani ndizet).
 *
 * @returns {Promise<number>} sa u shkruan
 */
export async function flushPendingSessions() {
  const derguar = await dergoRadhen().catch(() => 0);
  if (derguar > 0) announceSession();
  return derguar;
}

/* ─────────────── historiku i seancave ─────────────── */

/** Dita sipas UTC-së — çelësi me të cilin `ProgressContext` i shkruan seancat. */
const todayUtc = () => new Date().toISOString().slice(0, 10);

const history = {
  async load() {
    /*
     * ⚠️  RADHA PARA LEXIMIT, DHE RENDI KA RËNDËSI.
     *
     *     Serveri fiton: lista që kthehet më poshtë zëvendëson atë të pajisjes.
     *     Një seancë që pret te radha nuk është ende atje, ndaj leximi do ta
     *     fshinte nga ekrani — dhe pas hyrjes njeriu do të shihte pikërisht
     *     meditimin e sapombaruar të zhdukur. E dërguar e para, ajo vjen
     *     brenda vetë listës.
     */
    await flushPendingSessions();

    const rows = await api.get("/me/sessions?limit=200");
    const today = todayLocal();
    const map = {};

    for (const row of rows ?? []) {
      /*
       * `intent` nuk ruhet te databaza — nxirret nga vetë meditimi, që ngjyra e
       * grafikut të mbetet e njëjtë edhe kur kategoria e tij ndryshon më vonë.
       */
      const meditation = row.meditation_id ? findMeditation(row.meditation_id) : null;
      (map[row.local_date] ??= []).push({
        id: row.id,
        date: dayLabel(row.local_date, today),
        min: Math.max(1, Math.round(row.duration_sec / 60)),
        intent: meditation?.intent ?? "calm",
        title: row.meditation_title ?? meditation?.title ?? null,
        /* Fjala, jo nota: një "5" nuk tregon dot nëse ishte "Gëzim / Lumturi"
           apo "Energji / Liri". Seancat para migrimit 130 e kanë bosh. */
        mood: row.mood_label ?? undefined,
      });
    }
    return map;
  },

  /**
   * Vetëm seancat e reja dërgohen.
   *
   * ⚠️  Njihen nga mungesa e `id`: një seancë e ardhur nga serveri e ka, një
   *     e sapokrijuar jo. Pa këtë shenjë, çdo shkrim do të ridërgonte gjithë
   *     ditën — dhe historiku do të dyfishohej me çdo etiketë gjendjeje.
   */
  async write(prev, next) {
    const today = todayLocal();
    const utc = todayUtc();

    /*
     * ⚠️  KËRKOHEN TE TË GJITHA DITËT, JO VETËM TE E SOTMJA LOKALE.
     *
     *     `ProgressContext` e shkruan seancën nën ditën UTC, kurse këtu
     *     kërkohej vetëm nën ditën lokale. Në Tiranë të dyja ndahen pas
     *     mesnatës — një orë në dimër, dy në verë — dhe çdo meditim i bërë në
     *     atë dritare nuk gjendej, pra nuk dërgohej kurrë.
     *
     *     Një zë i ditëve të tjera dërgohet vetëm kur mban çastin e vet
     *     (`at`): pa të, serveri do ta shkruante te dita e sotme.
     */
    const fresh = Object.entries(next).flatMap(([dita, zerat]) =>
      (zerat ?? []).filter(
        (entry) => !entry.id && !entry.sent && (entry.at || dita === today || dita === utc)
      )
    );

    /* E lexuar PARA dërgimit: një 401 e fshin llogarinë nga pajisja, dhe
       pas tij nuk do të dihej më kujt i takon seanca. */
    const llogaria = fresh.length > 0 ? await storage.get(STORAGE_KEYS.account, null) : null;
    let gabimi = null;

    for (const entry of fresh) {
      /* Shënohet para dërgimit: nëse dy shkrime ndodhin njëri pas tjetrit,
         i dyti nuk e përsërit atë që sapo u nis. */
      entry.sent = true;
      /* Etiketa shkon bashkë me seancën kur ekziston; përndryshe e dërgon
         `etiketo()` më poshtë, sapo njeriu të zgjedhë. */
      entry.moodSent = Boolean(entry.mood);

      const payload = {
        meditation_id: entry.meditationId ?? null,
        duration_sec: Math.round((entry.min ?? 0) * 60),
        completed: true,
        source: entry.source ?? "library",
        /*
         * ⚠️  NUMËR, JO ETIKETË.
         *
         *     `meditation_sessions.mood_after` është TINYINT me kontroll
         *     1–5. Deri më 14 dhjetor 2026 këtu nisej vetë fjala
         *     ("i/e qetë"), dhe shpëtonte vetëm sepse seanca gati gjithmonë
         *     shkonte te serveri PËRPARA se njeriu të shtypte gjendjen. Kur
         *     radha ndryshonte — internet i ngadaltë, shtypje e shpejtë —
         *     MySQL-ja e hidhte poshtë tërë seancën, me gjithë minutat dhe
         *     ditën e streak-ut.
         */
        mood_after: sessionMoodValue(entry.mood) ?? null,
        mood_label: entry.mood ?? null,
        /* Çasti i dëgjimit: me të, një seancë e dërguar me vonesë bie te
           dita e vet, dhe një dërgim i dyfishtë njihet nga serveri. */
        listened_at: entry.at ?? new Date().toISOString(),
      };

      try {
        const saved = await api.post("/me/sessions", payload);
        entry.id = saved?.id ?? null;
      } catch (err) {
        /*
         * ⚠️  DËSHTIMI NUK E HUMBET MË SEANCËN.
         *
         *     Më parë zëri mbetej i shënuar `sent` pa `id`: nuk provohej më, dhe
         *     leximi i radhës nga serveri e fshinte. Tani shkon te radha dhe
         *     niset sapo të ketë sërish hyrje dhe rrjet.
         */
        if (iaVlenSerish(err)) await radhit(payload, llogaria?.id ?? null);
        gabimi = err;
      }
    }

    await etiketo([...(next[today] ?? []), ...(utc !== today ? next[utc] ?? [] : [])]);

    /* Vetëm kur diçka u dërgua vërtet — përndryshe çdo etiketë gjendjeje do
       të shkaktonte një rileximi të panevojshëm të shpërblimeve. */
    if (fresh.some((entry) => entry.id)) announceSession();

    /* I njëjti sinjal si më parë për `usePersistentMap`: ekrani e di që
       diçka nuk arriti, edhe pse tani nuk ka humbur. */
    if (gabimi) throw gabimi;
  },
};

/**
 * Dërgon përjetimin e seancave që janë të shkruara tashmë te serveri.
 *
 * ⚠️  SEANCA SHKRUHET PARA SE TË PYETET "SI U NDJEVE?".
 *
 *     Kur njeriu zgjedh fjalën, rreshti e ka marrë id-në e vet dhe nuk
 *     përfshihet më te seancat "të reja". Pa këtë hap, zgjedhja do të rrinte
 *     vetëm te telefoni dhe do të zhdukej me rifreskimin e parë — sepse
 *     historiku lexohet nga serveri, dhe serveri fiton.
 */
async function etiketo(entries) {
  for (const entry of entries) {
    if (!entry.id || !entry.mood || entry.moodSent) continue;
    /* Shënohet para dërgimit, që dy shkrime rëresht të mos e përsërisin. */
    entry.moodSent = true;
    try {
      await api.put(`/me/sessions/${encodeURIComponent(entry.id)}/mood`, {
        mood_label: entry.mood,
        mood_after: sessionMoodValue(entry.mood),
      });
    } catch (err) {
      /* Le të provohet sërish me ndryshimin tjetër — p.sh. kur kolona
         `mood_label` nuk është ende te databaza (503). */
      entry.moodSent = false;
      throw err;
    }
  }
}

/* ─────────────── të preferuarat dhe shkarkimet ─────────────── */

/** Të dyja kanë të njëjtën formë: `{ meditationId: dataISO }`. */
function idListStore(path) {
  return {
    async load() {
      const rows = await api.get(`/me/${path}`);
      return Object.fromEntries((rows ?? []).map((row) => [row.id, row.created_at]));
    },

    async write(prev, next) {
      const { added, removed } = diffKeys(prev, next);
      /* Mini-blloqet lokale nuk ekzistojnë te databaza — shih `lib/ids.js`.
         Ato mbeten te `localStorage` dhe nuk dërgohen fare. */
      await Promise.all([
        ...added.filter(isDatabaseId).map((id) => api.put(`/me/${path}/${encodeURIComponent(id)}`)),
        ...removed.filter(isDatabaseId).map((id) => api.del(`/me/${path}/${encodeURIComponent(id)}`)),
      ]);
    },
  };
}

/* ─────────────── postimet: pëlqimet dhe të ruajturat ─────────────── */

/**
 * Pëlqimet — `{ postId: dataISO }`, e njëjta formë si të preferuarat.
 *
 * ⚠️  Numri i pëlqimeve NUK mbahet këtu. Ai vjen me postimin nga serveri, ku
 *     e rinumëron trigger-i; lokalisht mbahet vetëm "e pëlqeva unë". Dy vende
 *     që mbajnë numra do të devijonin, dhe kartela do të tregonte një numër
 *     që nuk e ka asnjë tjetër.
 */
const postLikes = {
  async load() {
    const rows = await api.get("/me/post-likes");
    return Object.fromEntries((rows ?? []).map((row) => [row.id, row.created_at]));
  },

  async write(prev, next) {
    const { added, removed } = diffKeys(prev, next);
    await Promise.all([
      ...added.filter(isDatabaseId).map((id) => api.put(`/me/post-likes/${encodeURIComponent(id)}`)),
      ...removed.filter(isDatabaseId).map((id) => api.del(`/me/post-likes/${encodeURIComponent(id)}`)),
    ]);
  },
};

/**
 * Të ruajturat — `{ postId: { at, post } }`.
 *
 * ⚠️  Mbahet EDHE postimi, jo vetëm id-ja. Feed-i kthen 50 të fundit; një
 *     postim i ruajtur para një muaji nuk gjendet më atje, ndaj lista e
 *     profilit do të kishte rreshta bosh. Serveri e kthen të plotë pikërisht
 *     për këtë (`GET /me/post-saves`).
 *
 * ⚠️  Serveri kthen vetëm postime `is_published = 1`: një postim i hequr nga
 *     admini zhduket vetvetiu nga lista në leximin e parë. Nuk fshihet me dorë
 *     — po u rikthye, kthehet edhe te të ruajturat.
 */
const postSaves = {
  async load() {
    const rows = await api.get("/me/post-saves");
    return Object.fromEntries(
      (rows ?? []).map((row) => [row.id, { at: row.created_at, post: postFromServer(row) }])
    );
  },

  async write(prev, next) {
    const { added, removed } = diffKeys(prev, next);
    await Promise.all([
      ...added.filter(isDatabaseId).map((id) => api.put(`/me/post-saves/${encodeURIComponent(id)}`)),
      ...removed.filter(isDatabaseId).map((id) => api.del(`/me/post-saves/${encodeURIComponent(id)}`)),
    ]);
  },
};

/* ─────────────── seancat e ndërtuara (Krijo) ─────────────── */

/*
 * Forma lokale: `{ [id]: { id, name, blockIds, createdAt } }`.
 * Serveri: `creations` + `creation_steps`, me radhën e hapave të ruajtur.
 *
 * ⚠️  Hapat i referohen `meditations` me çelës të huaj — prandaj edhe të 15
 *     mini-blloqet e ndërtuesit jetojnë atje (`is_block = 1`). Pa këtë,
 *     çdo seancë me një hapje ose mbyllje do të refuzohej, dhe pothuajse çdo
 *     seancë e ndërtuar i ka.
 */
const creations = {
  async load() {
    const rows = await api.get("/me/creations");
    return Object.fromEntries(
      (rows ?? []).map((row) => [
        row.id,
        {
          id: row.id,
          name: row.name,
          blockIds: (row.steps ?? []).sort((a, b) => a.order - b.order).map((s) => s.meditation_id),
          createdAt: row.created_at,
          /* Shenjë se ky rresht ekziston tashmë te serveri — shih `write`. */
          saved: true,
        },
      ])
    );
  },

  async write(prev, next) {
    const { added, removed } = diffKeys(prev, next);

    /* Fshirjet i pari: një seancë e hequr nuk duhet të mbetet te serveri edhe
       nëse ruajtja e një tjetre dështon. */
    await Promise.all(
      removed
        .filter((id) => prev[id]?.saved || isDatabaseId(id))
        .map((id) => api.del(`/me/creations/${encodeURIComponent(id)}`))
    );

    for (const key of added) {
      const item = next[key];
      /* Ato që erdhën nga serveri nuk ridërgohen. */
      if (!item || item.saved) continue;

      const steps = (item.blockIds ?? [])
        .map((id) => findMeditation(id))
        .filter((m) => m && isDatabaseId(m.id))
        .map((m) => ({ meditation_id: m.id, duration_sec: (m.dur ?? 0) * 60 }));

      if (steps.length === 0) continue;

      const saved = await api.post("/me/creations", {
        name: item.name,
        generation_type: item.generated ? "ai_generated" : "manual",
        steps,
      });

      /*
       * Id-ja lokale (`s1788…`) zëvendësohet nga ajo e databazës.
       *
       * Objekti ndryshohet në vend sepse `next` është tashmë gjendja e re; pa
       * këtë, fshirja e mëvonshme do të dërgonte id-në lokale, që serveri nuk
       * e njeh, dhe seanca do të mbetej aty përgjithmonë.
       */
      if (saved?.id) {
        item.id = saved.id;
        item.saved = true;

        /*
         * ⚠️  EDHE ÇELËSI I HARTËS NDRYSHON, jo vetëm `id` brenda.
         *
         *     Përndryshe seanca rri te `{ "s1765…": { id: "<uuid>" } }` —
         *     dy të vërteta për të njëjtën gjë. Fshirja e mëvonshme nis nga
         *     çelësi, pra do të dërgonte `DELETE /me/creations/s1765…`, që
         *     serveri nuk e njeh: seanca do të rikthehej te lista në hapjen
         *     e radhës, dhe pastrimi i shkarkimeve të saj nuk do të gjente
         *     asgjë për të pastruar.
         */
        if (saved.id !== key) {
          next[saved.id] = item;
          delete next[key];
        }
      }
    }
  },
};

/* ─────────────── regjistri ─────────────── */

const REMOTE = {
  [STORAGE_KEYS.habits]: habits,
  [STORAGE_KEYS.moods]: moods,
  [STORAGE_KEYS.faces]: faces,
  [STORAGE_KEYS.history]: history,
  [STORAGE_KEYS.favorites]: idListStore("favorites"),
  [STORAGE_KEYS.downloads]: idListStore("downloads"),
  [STORAGE_KEYS.customSessions]: creations,
  [STORAGE_KEYS.postLikes]: postLikes,
  [STORAGE_KEYS.postSaves]: postSaves,
};

/**
 * Përshtatësi për një çelës, ose `null`.
 *
 * `null` kur përdoruesi nuk ka hyrë ende (nuk ka ku të shkruhet) ose kur
 * çelësi nuk ka barasvlerës te serveri. Në të dyja rastet mbetet `localStorage`.
 */
export const remoteFor = (storageKey) => (hasToken() ? REMOTE[storageKey] ?? null : null);
