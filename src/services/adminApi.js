import { api, upload } from "./api.js";
import {
  refreshFeed,
  refreshLive,
  refreshMeditations,
  refreshRhythm,
  refreshSeries,
} from "./catalog.js";
import { isDatabaseId } from "../lib/ids.js";

/**
 * ═══════════════════════════════════════════════════════════════
 *  PANELI I ADMIN-IT → DATABAZA
 * ═══════════════════════════════════════════════════════════════
 *
 * Deri tani paneli shkruante vetëm te `localStorage`: ndryshimet i shihte një
 * shfletues i vetëm, humbeshin me pastrimin e të dhënave, dhe telefoni i
 * klientes nuk merrte vesh asgjë. Këtu ato shkojnë te databaza.
 *
 * ⚠️  PAS SHKRIMIT, KATALOGU RILEXOHET.
 *
 *     Përndryshe do të ekzistonin dy të vërteta: ajo e databazës dhe një
 *     mbivendosje lokale mbi të. Sapo të devijonin, folderi do të tregonte
 *     "9 meditime" dhe brenda do të kishte 8 — pa asnjë mënyrë për të kuptuar
 *     cila anë kishte të drejtë.
 */

/* ─────────────── komuniteti ─────────────── */

/**
 * Boton një postim te feed-i.
 *
 * ⚠️  Vetëm admini e ka këtë të drejtë, dhe kufizimi zbatohet TE SERVERI
 *     (`requireAdmin`). Fshehja e kutisë së shkrimit nga përdoruesit e
 *     zakonshëm është vetëm pamje — kushdo mund të dërgojë një kërkesë me dorë.
 *
 * @returns {Promise<{ok:boolean, post?:object, error?:string}>}
 */
/**
 * NGARKON NJË SKEDAR dhe kthen adresën e tij publike.
 *
 * ⚠️  Kthen `{ ok, url, type }` ose `{ ok: false, error }` — kurrë nuk hedh.
 *     Paneli e thërret brenda një cikli skedarësh; një përjashtim i vetëm do
 *     ta ndalte ngarkimin e të tjerëve pa asnjë shenjë pse.
 */
export async function uploadMedia(file) {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await upload("/admin/media", form);
    return { ok: true, url: res.url, type: res.type };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ngarkimi dështoi." };
  }
}

/** A është gati ngarkimi te serveri — dhe nëse jo, pse. */
export async function mediaStatus() {
  try {
    return await api.get("/admin/media/status");
  } catch (err) {
    return { ready: false, reason: err?.message ?? "Nuk u lexua gjendja." };
  }
}

export async function publishPost({ text, type, author, meditationId = null, images = [], video = null }) {
  /*
   * MEDIA → një listë, plus e para veçmas.
   *
   * ⚠️  `mediaUrl`/`mediaType` dërgohen ende. Ato shkojnë te kolonat e vjetra
   *     të postimit, që aplikacionet e painstaluara sërish te telefonat —
   *     ato që nuk e njohin tabelën e re — të vazhdojnë ta shohin median.
   *     Lista shkon te `community_post_media` dhe mban karuselin.
   *
   * ⚠️  Të dyja fushat shkojnë bashkë ose s'shkon asnjëra: `chk_post_media` te
   *     databaza e refuzon njërën pa tjetrën, dhe API-ja kthen 400.
   */
  const media = video
    ? [{ url: video, type: "video" }]
    : images.filter(Boolean).map((url) => ({ url, type: "image" }));

  const mediaUrl = media[0]?.url ?? null;
  const mediaType = media[0]?.type ?? null;

  try {
    const post = await api.post("/admin/posts", {
      text,
      type,
      author,
      meditationId: meditationId && isDatabaseId(meditationId) ? meditationId : null,
      mediaUrl,
      mediaType,
      media,
    });
    /* Feed-i rilexohet, që postimi i ri të shfaqet ashtu siç e shohin të
       tjerët — me kohën dhe id-në e vërtetë, jo me atë të pritjes. */
    await refreshFeed();
    return { ok: true, post };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Botimi dështoi." };
  }
}

/**
 * Fsheh një postim.
 *
 * Serveri e shënon `is_published = 0` dhe NUK e fshin: postimet mbajnë reagime
 * e komente njerëzish, dhe një postim i hequr gabimisht duhet të rikthehet.
 */
export async function hidePost(id) {
  try {
    await api.del(`/admin/posts/${encodeURIComponent(id)}`);
    await refreshFeed();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Fshehja dështoi." };
  }
}

/* ─────────────── përdoruesit ─────────────── */

/**
 * Lista e përdoruesve të regjistruar.
 *
 * ⚠️  Nuk kalon nga `contentRepository` dhe nuk ruhet te `adminStore`.
 *
 *     Ato dy shtresa mbajnë përmbajtjen e aplikacionit — meditimet, pool-et,
 *     postimet — të cilat lexohen nga dhjetëra ekrane dhe duhen mbajtur në një
 *     kopje të vetme. Përdoruesit i sheh një ekran i vetëm, dhe një kopje
 *     lokale do të vjetrohej pa e vënë re kush: dikush regjistrohet, admini
 *     hap panelin, dhe lista tregon gjendjen e djeshme. Prandaj lexohet nga
 *     serveri sa herë hapet skeda.
 *
 * @returns {Promise<{ok:boolean, items?:object[], total?:number, error?:string}>}
 */
export async function fetchUsers({ q = "", limit = 100, offset = 0 } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  params.set("limit", String(limit));
  params.set("offset", String(offset));

  try {
    const data = await api.get(`/admin/users?${params}`);
    return { ok: true, items: data?.items ?? [], total: data?.total ?? 0 };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Lista nuk u lexua dot." };
  }
}

/**
 * TË GJITHË PËRDORUESIT, faqe pas faqeje — për eksportin te Excel.
 *
 * ⚠️  Serveri e kap kufirin te 200 rreshta për kërkesë, me qëllim: një
 *     `?limit=999999` do të tërhiqte tërë tabelën në një përgjigje. Ndaj
 *     faqet merren njëra pas tjetrës dhe bashkohen këtu — 753 llogari janë
 *     katër kërkesa, pra një pritje që nuk ndihet.
 *
 * ⚠️  NJËRA PAS TJETRËS, jo të gjitha njëherësh. Katër kërkesa paralele mbi
 *     të njëjtën tabelë nuk e shpejtojnë punën dhe e ngarkojnë serverin
 *     pikërisht kur dikush tjetër po hap aplikacionin.
 *
 * ⚠️  Lak me kufi të sipërm: nëse serveri do të kthente gjithmonë një faqe
 *     të plotë (një gabim i largët, por i mundshëm), pa `MAX` kjo do të
 *     rrotullohej pa fund dhe shfletuesi do të ngrinte.
 *
 * @param onProgress  thirret me `(sa, gjithsej)` pas çdo faqeje
 */
export async function fetchAllUsers(onProgress = null) {
  const FAQJA = 200;
  const MAX = 50;

  const items = [];
  let gjithsej = 0;

  try {
    for (let faqe = 0; faqe < MAX; faqe += 1) {
      const data = await api.get(`/admin/users?limit=${FAQJA}&offset=${faqe * FAQJA}`);
      const batch = data?.items ?? [];
      gjithsej = data?.total ?? batch.length;
      items.push(...batch);
      onProgress?.(items.length, gjithsej);

      if (batch.length < FAQJA) break;
      if (items.length >= gjithsej) break;
    }
    return { ok: true, items, total: gjithsej };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Lista nuk u lexua dot." };
  }
}

/** Numrat e kokës — gjithsej, në provë, me abonim, sot, këtë javë. */
export async function fetchUserStats() {
  try {
    return { ok: true, stats: await api.get("/admin/users/stats") };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Numrat nuk u lexuan dot." };
  }
}

/* ─────────────── sesionet live (Zoom) ─────────────── */

/**
 * SESIONET LIVE
 *
 * Çdo shkrim ndiqet nga `refreshLive()`, që kartelat te skeda "Live" të
 * tregojnë menjëherë gjendjen e vërtetë — jo atë që pret paneli se u ruajt.
 *
 * ⚠️  Lista për panelin lexohet nga `/admin/live`, jo nga `/content/live`:
 *     rruga publike e fsheh linkun kur sesioni është i fikur, dhe admini
 *     duhet ta shohë pikërisht atëherë — që ta vendosë para se ta nisë.
 */
export async function fetchLiveSessions() {
  try {
    return { ok: true, items: (await api.get("/admin/live")) ?? [] };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Sesionet nuk u lexuan dot." };
  }
}

export async function createLiveSession(body) {
  try {
    const session = await api.post("/admin/live", body);
    await refreshLive();
    return { ok: true, session };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Sesioni nuk u ruajt." };
  }
}

export async function updateLiveSession(id, patch) {
  try {
    const session = await api.put(`/admin/live/${encodeURIComponent(id)}`, patch);
    await refreshLive();
    return { ok: true, session };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ndryshimi nuk u ruajt." };
  }
}

/** Ndez ose fik një sesion. Serveri i fik vetë të tjerët kur ky ndizet. */
export async function setLiveOn(id, on) {
  try {
    const session = await api.post(`/admin/live/${encodeURIComponent(id)}/live`, { on });
    await refreshLive();
    return { ok: true, session };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Gjendja nuk u ndryshua." };
  }
}

export async function deleteLiveSession(id) {
  try {
    await api.del(`/admin/live/${encodeURIComponent(id)}`);
    await refreshLive();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Fshirja dështoi." };
  }
}

/* ─────────────── seritë e kuruara ─────────────── */

/**
 * SERITË E KURUARA — "Meditime të kuruara"
 *
 * Çdo shkrim ndiqet nga `refreshSeries()`, që kartelat te skeda "Programe" të
 * tregojnë menjëherë gjendjen e vërtetë të databazës — jo atë që pret paneli
 * se u ruajt.
 *
 * ⚠️  Lista për panelin lexohet nga `/admin/series`, jo nga `/content/series`:
 *     rruga publike i fsheh seritë pa asnjë meditim, dhe pikërisht ato duhet
 *     t'i shohë admini — një seri sapo e krijuar është bosh deri sa t'i shtojë
 *     meditimin e parë.
 */
export async function fetchSeriesAdmin() {
  try {
    return { ok: true, items: (await api.get("/admin/series")) ?? [] };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Seritë nuk u lexuan dot." };
  }
}

export async function createSeries(body) {
  try {
    const series = await api.post("/admin/series", body);
    await refreshSeries();
    return { ok: true, series };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Seria nuk u ruajt." };
  }
}

export async function updateSeries(id, patch) {
  try {
    const series = await api.put(`/admin/series/${encodeURIComponent(id)}`, patch);
    await refreshSeries();
    return { ok: true, series };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ndryshimi nuk u ruajt." };
  }
}

/**
 * Zëvendëson të gjithë zërat e një serie, sipas rendit.
 *
 * ⚠️  Dërgohet lista e PLOTË, jo një shtim i vetëm. Rendi është përmbajtje te
 *     një seancë, dhe veprimet e pjesshme do ta linin të përzier kur dy
 *     ndryshime ndjekin njëri-tjetrin shpejt.
 */
export async function setSeriesItems(id, items) {
  try {
    const series = await api.put(`/admin/series/${encodeURIComponent(id)}/items`, { items });
    await refreshSeries();
    return { ok: true, series };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Meditimet nuk u ruajtën." };
  }
}

export async function deleteSeries(id) {
  try {
    await api.del(`/admin/series/${encodeURIComponent(id)}`);
    await refreshSeries();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Fshirja dështoi." };
  }
}

/* ─────────────── meditimet ─────────────── */

/**
 * MEDITIMET E PANELIT
 *
 * Çdo shkrim ndiqet nga `refreshMeditations()`: biblioteka, kërkimi, folderat
 * dhe ndërtuesi lexojnë të gjithë nga i njëjti katalog, dhe pa rileximin ai
 * do të mbante gjendjen e para shkrimit derisa faqja të rifreskohej.
 *
 * ⚠️  Lista e panelit vjen nga `/admin/meditations`, jo nga katalogu lokal:
 *     ajo i tregon edhe meditimet PA botuar — pikërisht ato që admini sapo
 *     krijoi dhe duhet t'i plotësojë.
 */
export async function fetchMeditationsAdmin({ q = "", mine = false, limit = 100 } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (mine) params.set("mine", "1");
  params.set("limit", String(limit));

  try {
    const data = await api.get(`/admin/meditations?${params}`);
    return {
      ok: true,
      items: data?.items ?? [],
      total: data?.total ?? 0,
      /* `false` = kolona `source` nuk është vendosur ende te databaza, pra
         filtri "vetëm të miat" nuk zbatohet dot dhe lista vjen e plotë. */
      sourceReady: data?.sourceReady !== false,
    };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Meditimet nuk u lexuan dot." };
  }
}

/**
 * Teknikat dhe kategoritë me id-të e vërteta të databazës.
 *
 * ⚠️  Lexohen nga serveri, nuk shkruhen te klienti: id-të janë UUID-e të
 *     gjeneruara te seed-i dhe ndryshojnë nga një instalim te tjetri.
 */
export async function fetchTaxonomy() {
  try {
    const data = await api.get("/admin/taxonomy");
    return { ok: true, techniques: data?.techniques ?? [], categories: data?.categories ?? [] };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Teknikat nuk u lexuan dot." };
  }
}

/** A është gati ngarkimi i audios te serveri — dhe nëse jo, pse. */
export async function audioStatus() {
  try {
    return await api.get("/admin/meditations/audio/status");
  } catch (err) {
    return { ready: false, reason: err?.message ?? "Nuk u lexua gjendja." };
  }
}

/**
 * NGARKON AUDION e një meditimi dhe kthen RRUGËN RELATIVE.
 *
 * ⚠️  Jo një URL. Skedari shkon te `meditime/<praktika>/`, krah të 244-tave,
 *     dhe adresa e tij ndërtohet nga `/audio/:id` bashkë me `AUDIO_BASE_URL`
 *     pas kontrollit të abonimit — shih `api/src/routes/meditations.js`.
 *
 * ⚠️  `folder` shkon te vargu i pyetjes, jo te forma: serveri duhet ta dijë
 *     dosjen PARA se të shkruajë skedarin, dhe fushat e formës lexohen pas tij.
 */
export async function uploadMeditationAudio(file, folder) {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await upload(
      `/admin/meditations/audio?folder=${encodeURIComponent(folder ?? "")}`,
      form
    );
    return { ok: true, path: res.path, bytes: res.bytes };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ngarkimi dështoi." };
  }
}

/**
 * NGARKON VIDEON e një meditimi me figurë dhe kthen RRUGËN RELATIVE.
 *
 * ⚠️  Te e njëjta dosje si audioja (`meditime/<praktika>/`) dhe te e njëjta
 *     rrugë e nënshkruar `/audio/:id`. Aplikacioni e merr vesh nga `kind`
 *     te përgjigjja se duhet treguar figura, jo disku.
 *
 * ⚠️  Vetëm mp4 dhe webm. Një `.mov` do të ruhej te serveri dhe pastaj do të
 *     refuzohej nga verifikuesi — meditimi do të dukej i ngarkuar dhe nuk do
 *     të luante kurrë.
 */
export async function uploadMeditationVideo(file, folder) {
  try {
    const form = new FormData();
    form.append("file", file);
    /* 15 minuta: 180-ta e parazgjedhur mjafton për një mp3 prej 9MB, jo për
       një video prej 55MB mbi një lidhje të ngadaltë — dhe një ngarkim i
       ndërprerë nga afati lë një skedar gjysmak te serveri. */
    const res = await upload(
      `/admin/meditations/video?folder=${encodeURIComponent(folder ?? "")}`,
      form,
      { timeoutMs: 900000 }
    );
    return { ok: true, path: res.path, bytes: res.bytes };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ngarkimi dështoi." };
  }
}

/**
 * NGARKON KOPERTINËN te dosja `kopertina/` dhe kthen adresën relative.
 *
 * ⚠️  Jo te `/admin/media`: ajo rrugë shkruan te dosja e medias së postimeve.
 *     Kopertinat e meditimeve rrinë bashkë me të 244-tat, sepse ajo dosje
 *     përjashtohet nga zip-i i faqes — një `Extract` nuk duhet t'i fshijë.
 */
export async function uploadMeditationCover(file) {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await upload("/admin/meditations/cover", form);
    return { ok: true, url: res.url };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ngarkimi dështoi." };
  }
}

export async function createMeditation(body) {
  try {
    const meditation = await api.post("/admin/meditations", body);
    /* Edhe ritmi: meditimi mund të ketë hyrë te mëngjesi, dreka ose darka. */
    await Promise.all([refreshMeditations(), refreshRhythm()]);
    return { ok: true, meditation };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Meditimi nuk u ruajt." };
  }
}

export async function updateMeditation(id, patch) {
  try {
    const meditation = await api.put(`/admin/meditations/${encodeURIComponent(id)}`, patch);
    await Promise.all([refreshMeditations(), refreshRhythm()]);
    return { ok: true, meditation };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ndryshimi nuk u ruajt." };
  }
}

/** Ndez ose fik dukshmërinë. Fikja nuk fshin asgjë — vetëm e heq nga lista. */
export async function setMeditationPublished(id, on) {
  try {
    const meditation = await api.post(`/admin/meditations/${encodeURIComponent(id)}/publish`, { on });
    /* Heqja nga botimi e nxjerr edhe nga ritmi ditor: të dy burimet e
       filtrojnë me `published_at`, ndaj lista duhet rilexuar. */
    await Promise.all([refreshMeditations(), refreshRhythm()]);
    return { ok: true, meditation };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Gjendja nuk u ndryshua." };
  }
}

export async function deleteMeditation(id) {
  try {
    await api.del(`/admin/meditations/${encodeURIComponent(id)}`);
    await Promise.all([refreshMeditations(), refreshRhythm()]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Fshirja dështoi." };
  }
}

/* ─────────────── statistikat ─────────────── */

/**
 * STATISTIKAT E PËRMBAJTJES — një kërkesë e vetme.
 *
 * ⚠️  Lista kthehet e plotë dhe radhitet te shfletuesi. Një kërkesë për çdo
 *     radhitje ("sipas shkarkimeve", "sipas të preferuarave") do të ishte
 *     pritje e dukshme për një punë që bëhet aty për aty.
 *
 * ⚠️  Nuk ruhet te `adminStore` dhe nuk kalon nga katalogu: numrat vjetrohen
 *     sa hap e mbyll sytë, dhe një kopje lokale do të tregonte gjendjen e
 *     hapjes së mëparshme pa e thënë.
 */
export async function fetchStats() {
  try {
    return { ok: true, stats: await api.get("/admin/stats") };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Statistikat nuk u lexuan dot." };
  }
}

/* ─────────────── kodet e dhuratave ─────────────── */

/**
 * KODET QË JAPIN DITË FALAS.
 *
 * ⚠️  Lexohen vetëm kodet e fushatës së panelit. Të 300 kodet e dhjetorit
 *     2026 rrinë jashtë kësaj liste me qëllim: ato kanë afatin e tyre të
 *     premtuar (5 janar 2027) dhe nuk duhen prekur nga asnjë buton këtu.
 *
 * ⚠️  Asnjë kod nuk shkruhet te paketa e aplikacionit. Lista vjen nga
 *     serveri, vetëm për llogari admin, dhe vetëm sa është paneli i hapur.
 */
export async function fetchPromoCodes() {
  try {
    const data = await api.get("/admin/promo-codes");
    return {
      ok: true,
      ready: data?.ready !== false,
      items: Array.isArray(data?.items) ? data.items : [],
      used: Number(data?.used) || 0,
    };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Kodet nuk u lexuan dot." };
  }
}

/**
 * Shton kode të ngjitura.
 *
 * @param {object} p
 * @param {string} p.codes       teksti i ngjitur — një kod për rresht ose me presje
 * @param {number|null} p.days   sa ditë falas jep secili (null = vendoset më vonë)
 * @param {number|null} p.activateDays  brenda sa ditësh duhet aktivizuar (null = pa afat)
 */
export async function addPromoCodes({ codes, days = null, activateDays = null }) {
  try {
    const data = await api.post("/admin/promo-codes", { codes, days, activateDays });
    return {
      ok: true,
      added: data?.added ?? [],
      duplicates: data?.duplicates ?? [],
      invalid: data?.invalid ?? [],
    };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Kodet nuk u shtuan." };
  }
}

/** Ndryshon ditët ose afatin e një kodi të pashlyer. */
export async function updatePromoCode(code, patch) {
  try {
    const data = await api.put(`/admin/promo-codes/${encodeURIComponent(code)}`, patch);
    return { ok: true, item: data?.item ?? null };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Ndryshimi nuk u ruajt." };
  }
}

/** Heq një kod që nuk është përdorur ende. */
export async function deletePromoCode(code) {
  try {
    await api.del(`/admin/promo-codes/${encodeURIComponent(code)}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message ?? "Heqja dështoi." };
  }
}
