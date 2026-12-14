import { api, onTokenChange, mediaUrl } from "./api.js";
import { PHASES, PHASE_BY_DB, replaceBlocks } from "../data/blocks.js";
import { replaceCatalog } from "../domain/classification.js";
import { TECHNIQUE_BY_SLUG, CATEGORY_BY_SLUG, intentForCategory, intentFor } from "./taxonomy.js";
import { relativeTime } from "../lib/format.js";

/**
 * ═══════════════════════════════════════════════════════════════
 *  MBUSHJA E KATALOGUT NGA SERVERI
 * ═══════════════════════════════════════════════════════════════
 *
 * Thirret një herë, në nisje. Pas saj `contentRepository` mbetet krejt sinkron
 * dhe asnjë ekran nuk ndryshon — sepse përmbajtja shkon te i njëjti varg që
 * ata lexojnë tashmë (shih `domain/classification.js`).
 *
 * Kjo ishte zgjedhja kundrejt alternativës: t'i bëje të 23 skedarët që
 * importojnë `contentRepository` asinkronë, me gjendje ngarkimi te secili.
 * Katalogu është përmbajtje e palëvizshme dhe e vogël (~244 rreshta, nën
 * 150 KB) — nuk fiton asgjë nga ngarkimi me pjesë, dhe humb shumë.
 *
 * ⚠️  Dështimi NUK e ndal aplikacionin. `data/collections.js` mbetet aty si
 *     fallback offline — pikërisht roli që i ishte premtuar në komentin e vet.
 */

/** Serveri i kufizon 100 rreshta për kërkesë; katalogu ka 244. */
const PAGE = 100;

/*
 * ═══ VERSIONI I KATALOGUT ═══
 *
 * I njëjti model si `services/adminStore.js`: një numër që rritet, plus
 * abonim — dhe `Root` e lexon me `useSyncExternalStore`.
 *
 * ⚠️  PSE DUHET: përmbajtja shkon te vargje moduli që ekranet lexojnë
 *     sinkron, ndaj kur katalogu mbërrin PAS render-it të parë (server i
 *     ngadaltë, ose një riprovë pas dështimit) asnjë ekran nuk e merr vesh.
 *     Pikërisht kjo e bëri bibliotekën të tregonte përmbajtjen lokale — më
 *     pak kategori — dhe të mbetej ashtu derisa faqja rifreskohej.
 */
let version = 0;
const listeners = new Set();

/** Rezultati i mbushjes së fundit — pamja e lexon për të njoftuar rënien. */
let lastResult = { ok: true, count: 0 };

export const catalogVersion = () => version;
export const catalogResult = () => lastResult;

export function subscribeCatalog(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function commitCatalog(result) {
  lastResult = result;
  version += 1;
  listeners.forEach((listener) => listener());
}

/**
 * Shënon se pamja u vizatua me përmbajtjen lokale ndërsa serveri lexohet ende.
 *
 * ⚠️  PA KËTË ka një boshllëk të matur: nisja vizaton te 2,5 s, ndërsa afati i
 *     `api.js` është 15 s. Kur serveri pranon lidhjen dhe nuk përgjigjet, për
 *     dymbëdhjetë sekonda e gjysmë tregohet përmbajtje lokale PA asnjë shenjë,
 *     dhe pastaj njoftimi shfaqet vetvetiu nën sy — dukje edhe më ngatërruese
 *     sesa heshtja.
 */
export function markCatalogPending() {
  /* Vetëm kur nuk ka mbërritur asnjë përgjigje — një dështim i vërtetë, ose
     një sukses, nuk duhet mbivendosur nga kjo. */
  if (version === 0) commitCatalog({ ok: false, pending: true, count: 0 });
}

/** Aq faqe sa mbulojnë katalogun edhe kur rritet — pa lak të pafund. */
const MAX_PAGES = 20;

/** Rreshtat jo bosh të kolonës `benefits`, ose `null` nëse s'ka asnjë. */
function splitBenefits(raw) {
  if (!raw) return null;
  const rreshtat = String(raw)
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  return rreshtat.length ? rreshtat : null;
}

/**
 * Përkthen një rresht të serverit në formën që njohin ekranet.
 *
 * Fushat e databazës janë `snake_case` dhe në sekonda; aplikacioni pret
 * `camelCase` dhe minuta. Përkthimi bëhet vetëm këtu.
 */
/**
 * `"a,b,c"` nga `GROUP_CONCAT` → lista e id-ve të njohura.
 *
 * Një slug që klienti nuk e njeh kapërcehet në heshtje: teknikat dhe
 * kategoritë janë listë e mbyllur te `data/`, dhe një e panjohur do të
 * prodhonte një dosje pa emër e pa ngjyrë.
 */
const idTeEtiketave = (tekst, harta) =>
  String(tekst ?? "")
    .split(",")
    .map((slug) => harta[slug.trim()])
    .filter(Boolean);

function toItem(row) {
  const categoryId = CATEGORY_BY_SLUG[row.category_slug] ?? null;
  const techniqueId = TECHNIQUE_BY_SLUG[row.technique_slug] ?? null;

  return {
    id: row.id,
    title: row.title,
    /* Minuta, të rrumbullakosura lart: një meditim 90-sekondësh është "2 min",
       kurrë "1" — dhe kurrë 0, që do ta bënte të padukshëm te ndërtuesi. */
    dur: Math.max(1, Math.round(row.duration_sec / 60)),
    /*
     * Sekondat e plota, pa rrumbullakosje. `dur` mjafton te kartelat e
     * meditimeve ("9 min"), por kartela e këngëve e shkruan gjatësinë
     * saktësisht ("3 min 49 s") — dhe për atë, minutat e rrumbullakosura
     * nuk kthehen dot prapa.
     */
    durationSec: Number(row.duration_sec) || 0,
    desc: row.description ?? `${row.title} — praktikë e udhëhequr nga Arte Gogo.`,
    /*
     * Përfitimet e vetë meditimit, një për rresht te databaza.
     *
     * `null` kur kolona është bosh — dhe atëherë fletja kthehet te harta
     * sipas qëllimit (`domain/benefits.js`). Lista bosh dhe `null` duhen
     * dalluar: një varg me vetëm hapësira do të jepte një ✓ të zbrazët.
     */
    benefits: splitBenefits(row.benefits),
    /* Të 244-ta janë korp; vetëm mini-blloqet lokale kanë hapje e mbyllje. */
    phase: PHASES.CORE,
    /* Kategoria e para; teknika kur ajo mungon (këngët). Shih `intentFor`. */
    intent: intentFor(categoryId, TECHNIQUE_BY_SLUG[row.technique_slug] ?? null),
    subTheme: row.subgroup ?? "Të tjera",
    /*
     * Kopertina e vërtetë, nëse databaza e mban. `null` → karta vizaton
     * peizazhin procedural, siç bënte gjithmonë.
     *
     * `mediaUrl` e lidh me serverin: te aplikacioni nativ një rrugë si
     * `/kopertina/x.jpeg` do të kërkohej brenda vetë pakos, ku ndodhen vetëm
     * figurat e ditës së ndërtimit. `updated_at` e shkund kujtesën kur një
     * kopertinë zëvendësohet me të njëjtin emër.
     */
    cover: mediaUrl(row.cover_url ?? null, row.updated_at ?? null),
    /*
     * A është ky meditim video.
     *
     * Serveri kthen vetëm flamurin, kurrë rrugën — ajo vjen e nënshkruar nga
     * `/audio/:id`, bashkë me kontrollin e abonimit. MySQL e jep `1`/`0`, jo
     * `true`/`false`, ndaj kalon nëpër `Boolean`.
     */
    hasVideo: Boolean(row.has_video),
    /*
     * Serveri nuk ka nocionin e "koleksionit" — ai ndan sipas teknikës. Slug-u
     * i teknikës zë vendin e tij, që çelësat e panelit të admin-it
     * (`subKey(collectionId, subTheme)`) të mbeten të qëndrueshëm.
     */
    collectionId: row.technique_slug ?? "srv",
    techniqueId,
    categoryId,
    /*
     * ETIKETAT E PLOTA — kryesorja e para, pastaj shtesat.
     *
     * ⚠️  `techniqueId` dhe `categoryId` MBETEN TË VETME dhe mbeten kryesore:
     *     prej tyre vjen ngjyra, grupimi brenda folderit dhe çdo zgjedhje që
     *     kërkon NJË meditim për një çast (ritmi ditor). Këto dy lista
     *     vendosin vetëm se KU DUKET meditimi — shih `domain/classification.js`.
     */
    techniqueIds: [
      ...new Set([techniqueId, ...idTeEtiketave(row.extra_techniques, TECHNIQUE_BY_SLUG)].filter(Boolean)),
    ],
    categoryIds: [
      ...new Set([categoryId, ...idTeEtiketave(row.extra_categories, CATEGORY_BY_SLUG)].filter(Boolean)),
    ],
    /*
     * Abonimi vendoset nga databaza, jo nga një listë te klienti. Prandaj
     * `domain/access.js` e nderon këtë fushë kur ekziston: rregulli i tre
     * meditimeve falas jeton te serveri, ku nuk anashkalohet dot.
     */
    premium: Boolean(row.is_premium),
    narrator: row.narrator ?? null,
    rating: Number(row.average_rating) || 0,
  };
}

/**
 * PROGRAMET
 *
 * Mbahen te një dyqan i thjeshtë modul-nivel dhe lexohen nga
 * `contentRepository.listPrograms()`. E njëjta arsye si te meditimet: ekranet
 * mbeten sinkrone.
 */
let serverPrograms = null;

export const programsFromServer = () => serverPrograms;

/**
 * `theme` te databaza → `intent` te aplikacioni.
 *
 * `intent` përcakton gradientin dhe pishinën e meditimeve nga të cilat
 * ndërtohen ndalesat e rrugëtimit (shih `domain/journey.js`). Pa hartim, çdo
 * program do të binte te e njëjta ngjyrë dhe të njëjtat ndalesa.
 */
const INTENT_BY_THEME = {
  zemra: "heart",
  arketipet: "transform",
  gjumi: "sleep",
  bolleku: "abundance",
};

function toProgram(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    /* Forma që pret UI-ja: "7 ditë · hapje e zemrës". */
    sub: [`${row.total_days} ditë`, row.subtitle].filter(Boolean).join(" · "),
    lessons: row.total_days,
    intent: INTENT_BY_THEME[row.theme] ?? "calm",
    color: row.cover_color ?? null,
    premium: Boolean(row.is_premium),
  };
}

/**
 * MINI-BLLOQET E NDËRTUESIT
 *
 * Rrinë te e njëjta tabelë `meditations` (me `is_block = 1`), sepse
 * `creation_steps` u referohet me çelës të huaj. Këtu marrin id-të e vërteta —
 * pa to, një seancë e ndërtuar me një hapje ose mbyllje nuk ruhet dot.
 */
function toBlock(row) {
  const categoryId = CATEGORY_BY_SLUG[row.category_slug] ?? null;
  return {
    id: row.id,
    title: row.title,
    intent: intentForCategory(categoryId),
    phase: PHASE_BY_DB[row.phase] ?? PHASES.CORE,
    dur: Math.max(1, Math.round(row.duration_sec / 60)),
    desc: row.description ?? "",
    premium: Boolean(row.is_premium),
  };
}

async function fetchBlocks() {
  const rows = await api.get("/content/blocks", { auth: false });
  return Array.isArray(rows) && rows.length > 0 ? rows.map(toBlock) : null;
}

async function fetchPrograms() {
  const rows = await api.get("/content/programs", { auth: false });
  return Array.isArray(rows) && rows.length > 0 ? rows.map(toProgram) : null;
}

/**
 * KOMUNITETI
 *
 * Feed-i lexohet nga serveri, ndaj një postim i botuar nga paneli shihet nga
 * TË GJITHË — jo vetëm nga shfletuesi që e shkroi.
 */
let serverFeed = null;

export const feedFromServer = () => serverFeed;

/** Enum-i i databazës → etiketa që lexon njeriu. */
const POST_LABEL = {
  frymezim: "Frymëzim",
  njoftim: "Njoftim",
  informacion: "Perceptim",
  meditim: "Meditim",
};

/**
 * Media e një postimi → `{ images, video }`, forma që pret `PostCard`.
 *
 * ⚠️  Videoja dhe imazhet nuk përzihen: një postim është ose me video, ose me
 *     foto. Nëse lista i ka të dyja (gabim të dhënash), videoja fiton dhe
 *     fotot shpërfillen — më mirë një pamje e vetme e qartë sesa dy njëherësh.
 */
function ndajMedian(row) {
  const lista = Array.isArray(row.media) && row.media.length > 0
    ? row.media
    : row.media_url && row.media_type
      ? [{ url: row.media_url, type: row.media_type }]
      : [];

  const video = lista.find((m) => m.type === "video");
  if (video) return { images: [], video: mediaUrl(video.url) };

  return {
    images: lista.filter((m) => m.type === "image").map((m) => mediaUrl(m.url)),
    video: null,
  };
}

function toPost(row) {
  return {
    id: row.id,
    author: row.author_name,
    handle: row.author_role,
    /* Koha llogaritet në lexim, jo ruhet: një "Tani" i ruajtur do të mbetej
       "Tani" edhe pas një jave. */
    time: relativeTime(row.published_at),
    type: POST_LABEL[row.post_type] ?? "Frymëzim",
    verified: Boolean(row.is_verified),
    likes: Number(row.reaction_count) || 0,
    comments: Number(row.comment_count) || 0,
    /*
     * A e pëlqeu / a e ruajti KY përdorues — sipas serverit, në çastin e
     * leximit.
     *
     * ⚠️  `liked` nuk është gjendja që shfaqet (atë e mban
     *     `store/CommunityContext`); është PIKA E NISJES për numrin:
     *     `reaction_count` e përmban tashmë pëlqimin tim, ndaj pa këtë flamur
     *     një "+1" lokal do ta numëronte dy herë sapo faqja rifreskohej.
     */
    liked: Boolean(row.liked),
    saved: Boolean(row.saved),
    text: row.text_content,
    /*
     * Meditimi i bashkangjitur.
     *
     * ⚠️  Titulli dhe kohëzgjatja vijnë NGA FEED-I, jo nga katalogu lokal.
     *     Serveri i kthen tashmë me `JOIN`, dhe kërkimi te katalogu do të
     *     dështonte për një meditim të papublikuar — postimi do të tregonte
     *     një bashkëngjitje bosh, pa asnjë shenjë pse.
     */
    meditationId: row.meditation_id ?? null,
    meditationTitle: row.meditation_title ?? null,
    meditationDuration: Number(row.duration_sec) || 0,
    /* Feed-i nuk kthen qëllimin e meditimit të bashkangjitur, ndaj karta
       ngjyroset njësoj për të gjitha — më mirë një ngjyrë e vetme sesa një
       kusht që pretendon të zgjedhë dhe kthen të njëjtën gjë. */
    intent: "heart",
    /*
     * MEDIA E POSTIMIT.
     *
     * `row.media` vjen nga `community_post_media` dhe mban karuselin e plotë.
     * Kur mungon — server i vjetër, ose migrimi i parrjedhur — bihet te
     * `media_url`/`media_type` e vetë postimit, pra te sjellja e mëparshme.
     */
    ...ndajMedian(row),
    publishedAt: row.published_at,
  };
}

/**
 * ⚠️  ME TOKEN, kur ai ekziston — ndryshe nga katalogu, që lexohet anonim.
 *
 *     Rruga mbetet publike (`optionalAuth` te serveri), por vetëm një kërkesë
 *     e identifikuar kthen `liked` dhe `saved`. Pa Authorization, zemra do të
 *     dukej e shuar pas çdo rifreskimi edhe kur pëlqimi rrinte te databaza.
 */
async function fetchFeed() {
  const rows = await api.get("/content/feed?limit=50");
  return Array.isArray(rows) ? rows.map(toPost) : null;
}

/** Përkthimi i një postimi të serverit — i njëjti për feed-in dhe të ruajturat. */
export const postFromServer = toPost;

/*
 * ═══ SESIONET LIVE ═══
 *
 * Kartelat e Zoom-it. Më parë jetonin te `data/catalog.js` dhe te
 * `localStorage` i admin-it — pra një sesion i planifikuar e shihte vetëm
 * shfletuesi që e shkroi. Tani vijnë nga databaza, si feed-i.
 */
let serverLive = null;

export const liveFromServer = () => serverLive;

function toLive(row) {
  return {
    id: row.id,
    emoji: row.emoji ?? "🧘",
    title: row.title,
    sub: row.subtitle ?? "",
    when: row.schedule_text ?? "Së shpejti",
    live: Boolean(row.is_live),
    /* Vjen vetëm kur sesioni është në ajër — shih `api/src/routes/live.js`. */
    joinUrl: row.join_url ?? null,
  };
}

async function fetchLive() {
  const rows = await api.get("/content/live", { auth: false });
  return Array.isArray(rows) ? rows.map(toLive) : null;
}

/** Rilexon sesionet live — pas çdo ndryshimi te paneli. */
export async function refreshLive() {
  const fresh = await fetchLive().catch(() => null);
  if (fresh) {
    serverLive = fresh;
    commitCatalog(lastResult);
  }
  return fresh;
}

/*
 * ═══ SERITË E KURUARA ═══
 *
 * "Meditime të kuruara" te skeda "Programe". Më parë ishin një listë e
 * shkruar me dorë te `data/catalog.js`; tani vijnë nga databaza dhe i krijon
 * paneli, pa prekur kodin dhe pa AAB të ri.
 */
let serverSeries = null;

export const seriesFromServer = () => serverSeries;

/**
 * Rreshti i serverit → forma që njeh `contentRepository`.
 *
 * ⚠️  `ids`, jo `titles`. Te databaza seria dhe meditimet rrinë bashkë, ndaj
 *     çelësi i huaj është i sigurt; `titles` mbetet vetëm te seria lokale e
 *     `data/catalog.js`, e cila shkruhej para se id-të të njiheshin.
 *     `seriesTracks` i kupton të dyja.
 */
function toSeries(row) {
  return {
    id: row.id,
    title: row.title,
    intent: row.intent ?? "calm",
    cover: mediaUrl(row.cover_url ?? null, row.updated_at ?? null),
    ids: Array.isArray(row.items) ? row.items : [],
  };
}

async function fetchSeries() {
  const rows = await api.get("/content/series", { auth: false });
  return Array.isArray(rows) ? rows.map(toSeries) : null;
}

/** Rilexon seritë — pas çdo ndryshimi te paneli. */
export async function refreshSeries() {
  const fresh = await fetchSeries().catch(() => null);
  if (fresh) {
    serverSeries = fresh;
    commitCatalog(lastResult);
  }
  return fresh;
}

/* ─────────────── RITMI DITOR ─────────────── */

/**
 * Cilat meditime i përkasin mëngjesit, drekës dhe darkës — nga serveri.
 *
 * ⚠️  DERI MË 14 DHJETOR 2026 KJO LISTË RRINTE E SHKRUAR TE APLIKACIONI
 *     (`src/data/dailyRhythmOrder.js`). Pasoja: ndryshimi i saj kërkonte një
 *     ndërtim të ri dhe një version të ri te Play Store, ndërsa njoftimet e
 *     lexonin tashmë nga databaza — dy burime që ndaheshin nga njëri-tjetri
 *     sa herë që preknim vetëm njërin.
 *
 *     Tani paneli e vendos, serveri e thotë, dhe lista e shkruar mbetet
 *     vetëm rrjetë sigurie për çastin kur serveri nuk përgjigjet.
 */
let serverRhythm = null;

export const rhythmFromServer = () => serverRhythm;

/** Slloti i databazës → id-ja e hapit te aplikacioni. */
const HAPI_I_SLLOTIT = { morning: "morning", noon: "midday", evening: "evening" };

async function fetchRhythm() {
  const data = await api.get("/content/rhythm", { auth: false });
  if (!data || typeof data !== "object") return null;

  const dalja = {};
  for (const [slot, hapi] of Object.entries(HAPI_I_SLLOTIT)) {
    const lista = Array.isArray(data[slot]) ? data[slot].filter(Boolean) : [];
    if (lista.length > 0) dalja[hapi] = lista;
  }
  /* Një përgjigje krejt bosh NUK e zëvendëson listën e shkruar: do të
     linte ritmin ditor pa asnjë meditim, dhe do të dukej si difekt. */
  return Object.keys(dalja).length > 0 ? dalja : null;
}

/** Rilexon ritmin — pas çdo ndryshimi te paneli. */
export async function refreshRhythm() {
  const fresh = await fetchRhythm().catch(() => null);
  if (fresh) {
    serverRhythm = fresh;
    commitCatalog(lastResult);
  }
  return fresh;
}

/** Kur u lexua feed-i i fundit — për `refreshFeedIfStale`. */
let feedReadAt = 0;

/** Kur u lexua katalogu i fundit — për rifreskimin te kthimi në plan të parë. */
let katalogLexuarMe = 0;

/**
 * Rilexon vetëm feed-in — pas botimit, fshirjes, ose hyrjes/daljes.
 *
 * ⚠️  Njofton edhe abonentët (`commitCatalog`): pa këtë, feed-i i ri rrinte te
 *     dyqani dhe ekrani vazhdonte të vizatonte postimet e vjetra derisa diçka
 *     tjetër e rivizatonte pemën.
 */
export async function refreshFeed() {
  const fresh = await fetchFeed().catch(() => null);
  if (fresh) {
    serverFeed = fresh;
    feedReadAt = Date.now();
    commitCatalog(lastResult);
  }
  return fresh;
}

/**
 * Rilexon feed-in vetëm nëse ka kaluar kohë mjaftueshëm.
 *
 * ⚠️  Numri i pëlqimeve është i PËRBASHKËT: kur pëlqen një profil tjetër, ai
 *     rritet te databaza, por kartela te ky telefon vazhdon të tregojë numrin
 *     e çastit kur u lexua feed-i. Pa këtë, dy pëlqime nga dy llogari dukeshin
 *     si një, derisa faqja rifreskohej me dorë.
 *
 * ⚠️  Me afat, jo në çdo hapje: skeda "Komunitet" hapet dhjetëra herë në ditë,
 *     dhe një kërkesë për secilën do të ishte trafik pa kuptim — postimet
 *     ndryshojnë shumë më ngadalë se sa preket shiriti i poshtëm.
 */
export function refreshFeedIfStale(maxAgeMs = 30000) {
  if (Date.now() - feedReadAt < maxAgeMs) return null;
  return refreshFeed();
}

/*
 * Feed-i rilexohet kur ndryshon identiteti.
 *
 * ⚠️  `liked` dhe `saved` varen nga token-i, dhe feed-i lexohet një herë në
 *     nisje — pra para hyrjes. Pa këtë, kush hynte pa rifreskuar faqen i
 *     shihte të gjitha postimet si të papëlqyera, dhe pëlqimi i vjetër do të
 *     rifillonte numërimin nga zero te pamja.
 */
onTokenChange(() => {
  refreshFeed();
});

/** Merr të gjitha faqet e meditimeve. */
async function fetchAllMeditations() {
  const items = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await api.get(
      `/content/meditations?limit=${PAGE}&offset=${page * PAGE}`,
      { auth: false }
    );
    const batch = data?.items ?? [];
    items.push(...batch);

    if (batch.length < PAGE) break;
    if (items.length >= (data?.total ?? 0)) break;
  }

  return items;
}

/**
 * RILEXON VETËM MEDITIMET — pas çdo ndryshimi te paneli.
 *
 * ⚠️  Nuk është `hydrateCatalog()` e plotë me qëllim: ajo rilexon edhe
 *     programet, blloqet, feed-in, Live-n dhe seritë — pesë kërkesa që nuk
 *     kanë ndryshuar sepse u shtua një meditim. Katalogu është pjesa e vetme
 *     që preket.
 *
 * ⚠️  Një përgjigje bosh NUK e zëvendëson atë që ekziston. Po ta bënte, një
 *     rrjet i këputur pas një shkrimi do ta zbrazte bibliotekën te pajisja e
 *     admin-it — dhe do të dukej sikur shkrimi e fshiu përmbajtjen.
 */
export async function refreshMeditations() {
  const rows = await fetchAllMeditations().catch(() => null);
  if (!rows || rows.length === 0) return null;

  const items = rows.map(toItem);
  replaceCatalog(items);
  katalogLexuarMe = Date.now();
  commitCatalog({ ok: true, count: items.length });
  return items;
}

/**
 * Mbush katalogun nga serveri.
 *
 * @returns {Promise<{ ok: boolean, count: number, error?: string }>}
 *          Nuk hedh kurrë — thirrësi vendos ç'të bëjë, dhe nisja nuk bllokohet.
 */
export async function hydrateCatalog() {
  try {
    /*
     * Programet merren paralelisht, dhe dështimi i tyre NUK e prish katalogun:
     * pa meditime aplikacioni s'ka çfarë të tregojë, pa programe ka.
     */
    const [rows, programs, blocks, feed, live, series, rhythm] = await Promise.all([
      fetchAllMeditations(),
      fetchPrograms().catch(() => null),
      fetchBlocks().catch(() => null),
      fetchFeed().catch(() => null),
      fetchLive().catch(() => null),
      fetchSeries().catch(() => null),
      fetchRhythm().catch(() => null),
    ]);
    serverPrograms = programs;
    serverFeed = feed;
    serverLive = live;
    serverSeries = series;
    if (rhythm) serverRhythm = rhythm;
    if (feed) feedReadAt = Date.now();
    if (blocks) replaceBlocks(blocks);
    katalogLexuarMe = Date.now();

    /*
     * Një përgjigje bosh nuk e zëvendëson fallback-un.
     *
     * ⚠️  Pa këtë kusht, një databazë e zbrazët — ose një gabim që kthen `[]` —
     *     do ta linte bibliotekën pa asgjë, dhe do të dukej si difekt i
     *     aplikacionit. Më mirë përmbajtja lokale sesa asnjë.
     */
    if (rows.length === 0) {
      const bosh = { ok: false, count: 0, error: "Serveri nuk ktheu asnjë meditim." };
      commitCatalog(bosh);
      return bosh;
    }

    const items = rows.map(toItem);

    /* Një etiketë që nuk njihet do ta fshihte meditimin nga të dyja pamjet —
       më mirë ta dimë sesa ta numërojmë gabim në heshtje. */
    const orphans = items.filter((m) => !m.techniqueId || !m.categoryId).length;
    if (orphans > 0) {
      console.warn(`[artegogo] ${orphans} meditime me etiketë të panjohur nga serveri.`);
    }

    replaceCatalog(items);
    /* Njoftimi bëhet PASI përmbajtja është vendosur, që ekrani i ri-vizatuar
       të lexojë të dhënat e reja e jo ato të vjetra. */
    const mire = { ok: true, count: items.length };
    commitCatalog(mire);
    return mire;
  } catch (err) {
    const keq = { ok: false, count: 0, error: err?.message ?? "Gabim i panjohur." };
    commitCatalog(keq);
    return keq;
  }
}

/**
 * Sa gjatë mbetet i vlefshëm katalogu i lexuar — nën këtë, kthimi në plan të
 * parë nuk kërkon asgjë.
 */
const KATALOGU_I_VJETER_MS = 5 * 60 * 1000;

/**
 * RIFRESKIM KUR APLIKACIONI KTHEHET NË PLAN TË PARË.
 *
 * ⚠️  Te telefoni aplikacioni nuk mbyllet — minimizohet. Pa këtë, një meditim
 *     i shtuar te paneli nuk dukej derisa sistemi ta vriste procesin, sepse
 *     `hydrateCatalog()` rrjedh vetëm te nisja e ftohtë. Tani mjafton të dalësh
 *     e të kthehesh: titujt, përshkrimet, kopertinat dhe meditimet e reja vijnë
 *     brenda sekondash, pa version të ri te Play ose App Store.
 *
 * ⚠️  Me afat, jo në çdo kthim: shiriti i poshtëm dhe mbyllja e tastierës e
 *     ndezin `visibilitychange` dhjetëra herë në ditë.
 *
 * ⚠️  Dështimi rri i heshtur: `refreshMeditations` nuk e zëvendëson kurrë
 *     katalogun me një përgjigje bosh, ndaj një rrjet i këputur te kthimi nuk
 *     prek asgjë nga ç'është në ekran.
 */
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - katalogLexuarMe < KATALOGU_I_VJETER_MS) return;
    katalogLexuarMe = Date.now(); /* para kërkesës — që dy ngjarje të njëpasnjëshme të mos lexojnë dy herë */
    refreshMeditations();
    refreshSeries();
    refreshRhythm();
  });
}
