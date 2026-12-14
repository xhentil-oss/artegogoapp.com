import { COLLECTIONS } from "../data/collections.js";
import { TECHNIQUES } from "../data/techniques.js";
import { CATEGORIES } from "../data/categories.js";
import { SUB2TECH, SUB2CAT, subKey } from "../data/classification.js";

/**
 * KLASIFIKIMI I DYFISHTË
 *
 * Rregulli qendror i specifikimit: çdo meditim ka NJË teknikë dhe NJË
 * kategori, dhe shfaqet në të dyja pamjet — **nuk kopjohet, thjesht
 * filtrohet ndryshe**.
 *
 * Prandaj ekziston vetëm një listë e rrafshët; të dyja pamjet ndërtohen mbi
 * të. Nëse meditimet do të mbaheshin dy herë, numrat do të dilnin nga
 * sinkroni sapo të ndryshonte njëra kopje.
 */

const techniqueById = new Map(TECHNIQUES.map((t) => [t.id, t]));
const categoryById = new Map(CATEGORIES.map((c) => [c.id, c]));

/** Meditimet pa etiketa — baza që nuk ndryshon kurrë. */
const BASE = COLLECTIONS.flatMap((collection) =>
  collection.groups.flatMap((group) =>
    group.items.map((item) => ({
      ...item,
      /* nën-tema ruhet: është burimi i caktimit dhe ndihmon kur klienti
         të japë caktimin përfundimtar */
      subTheme: group.name,
      collectionId: collection.id,
    }))
  )
);

/**
 * Lista e vetme e vërtetë: çdo meditim një herë, me të dyja etiketat.
 *
 * Përmbajtja rishkruhet nga `applyClassificationOverrides` kur admin-i
 * ndryshon caktimin. Vetë vargu mbetet i njëjti objekt me qëllim: kështu
 * asnjë modul nuk ka nevojë ta rimarrë referencën, dhe `contentRepository`
 * mbetet i vetmi kufi që ekranet njohin.
 */
export const MEDITATIONS = [...BASE];

/** Meditimet pa etiketë — shenjë se hartat kanë mbetur pas të dhënave. */
export const unclassified = () =>
  MEDITATIONS.filter((m) => !m.techniqueId || !m.categoryId);

/**
 * Numëron sipas ETIKETAVE TË PLOTA, jo sipas asaj kryesore.
 *
 * ⚠️  Ndryshe folderi do të shkruante "9 meditime" dhe brenda do të kishte
 *     11 — pikërisht ato që janë shtuar aty si etiketë e dytë.
 */
const countBy = (key) =>
  MEDITATIONS.reduce((tally, m) => {
    for (const id of m[key] ?? []) {
      if (id) tally.set(id, (tally.get(id) ?? 0) + 1);
    }
    return tally;
  }, new Map());

let techniqueCounts = new Map();
let categoryCounts = new Map();

/**
 * Rindërton etiketat, duke i dhënë përparësi caktimit të admin-it.
 *
 * `data/classification.js` mban caktimin automatik të prototipit; paneli i
 * admin-it (seksioni 11) e mbishkruan atë nën-grup për nën-grup. Numëruesit
 * rillogariten këtu, sepse ndryshimi i një teknike zhvendos edhe numrat e
 * folderave — po të mos rillogariteshin, folderi do të tregonte "9 meditime"
 * dhe brenda do të kishte 8.
 *
 * @param {Record<string, {techniqueId?: string, categoryId?: string}>} overrides
 */
/**
 * Burimi i tanishëm i katalogut.
 *
 * Nis si `BASE` — 244 meditimet e shkruara te `data/collections.js`, që janë
 * fallback-u offline. Kur serveri përgjigjet, `replaceCatalog` e zëvendëson.
 * Dallimi ka rëndësi: te fallback-u klasifikimi vjen nga hartat lokale
 * (`SUB2TECH`), ndërsa te serveri e ka bërë tashmë databaza.
 */
let source = BASE;
let fromServer = false;

/* Mbahen që `replaceCatalog` të mos i humbasë kur rindërton listën. */
let currentOverrides = {};

/**
 * Zëvendëson katalogun me atë të serverit.
 *
 * ⚠️  `MEDITATIONS` mbetet I NJËJTI varg — zbrazet dhe rimbushet, nuk
 *     ricaktohet. Kjo është arsyeja pse asnjë ekran nuk ka nevojë të bëhet
 *     asinkron: ata e importojnë vargun një herë, dhe përmbajtja e re shfaqet
 *     te rivizatimi i radhës.
 */
export function replaceCatalog(items) {
  source = items;
  fromServer = true;
  applyClassificationOverrides(currentOverrides);
}

/** A po lexohet përmbajtja nga serveri, apo nga fallback-u lokal? */
export const isFromServer = () => fromServer;

export function applyClassificationOverrides(overrides = {}) {
  currentOverrides = overrides;

  MEDITATIONS.length = 0;
  for (const item of source) {
    const key = subKey(item.collectionId, item.subTheme);
    const override = overrides[key];

    /* Te përmbajtja e serverit, etiketa e vet meditimit është ajo e vërteta;
       hartat lokale përdoren vetëm kur lexojmë nga fallback-u. */
    const techniqueId = override?.techniqueId ?? (fromServer ? item.techniqueId : SUB2TECH[key]);
    const categoryId = override?.categoryId ?? (fromServer ? item.categoryId : SUB2CAT[key]);

    MEDITATIONS.push({
      ...item,
      techniqueId,
      categoryId,
      /*
       * ETIKETAT E PLOTA — ku DUKET meditimi, përtej dosjes së vet.
       *
       * ⚠️  Kryesorja hyn gjithmonë e para, edhe kur admini e ka ndryshuar
       *     me një mbishkrim: ndryshe një meditim i rivendosur do të
       *     zhdukej nga dosja e re dhe do të mbetej te e vjetra.
       *
       * ⚠️  Fallback-u lokal (244-ta e `data/collections.js`) nuk ka lista
       *     — atje etiketa e vetme është edhe e tëra, siç ka qenë
       *     gjithmonë. Pra ekranet pa internet nuk ndryshojnë aspak.
       */
      techniqueIds: [...new Set([techniqueId, ...(item.techniqueIds ?? [])].filter(Boolean))],
      categoryIds: [...new Set([categoryId, ...(item.categoryIds ?? [])].filter(Boolean))],
    });
  }

  techniqueCounts = countBy("techniqueIds");
  categoryCounts = countBy("categoryIds");
}

/* Ndërtimi fillestar — pa mbishkrime, pra caktimi i prototipit. */
applyClassificationOverrides();

/** Çelësat e nën-grupeve, për panelin e admin-it. */
export const listSubGroups = () => {
  const seen = new Map();
  MEDITATIONS.forEach((m) => {
    const key = subKey(m.collectionId, m.subTheme);
    if (!seen.has(key)) {
      seen.set(key, {
        key,
        collectionId: m.collectionId,
        subTheme: m.subTheme,
        techniqueId: m.techniqueId,
        categoryId: m.categoryId,
        count: 0,
      });
    }
    seen.get(key).count += 1;
  });
  return [...seen.values()];
};

/**
 * Teknikat me numrin e meditimeve. Ato bosh nuk shfaqen.
 *
 * `includeSoon` lejon përjashtimin: praktikat e shënuara me `soon` te
 * `data/techniques.js` dalin edhe pa asnjë meditim. E përdor vetëm
 * biblioteka, që klientja t'i shohë pllakat para se të vijë audioja;
 * ndërtuesi i seancave e thërret pa argument dhe i mban të fshehura.
 */
export const listTechniques = ({ includeSoon = false } = {}) =>
  TECHNIQUES.map((t) => ({ ...t, count: techniqueCounts.get(t.id) ?? 0 })).filter(
    (t) => t.count > 0 || (includeSoon && t.soon),
  );

/**
 * Kategoritë me numrin e meditimeve.
 * Specifikimi e kërkon shprehimisht: "Kategoritë bosh NUK shfaqen."
 */
export const listCategories = () =>
  CATEGORIES.map((c) => ({ ...c, count: categoryCounts.get(c.id) ?? 0 })).filter((c) => c.count > 0);

/** Kategoritë pa meditime — të dobishme për raportim, jo për UI. */
export const emptyCategories = () =>
  CATEGORIES.filter((c) => (categoryCounts.get(c.id) ?? 0) === 0);

/** Grupon meditimet sipas një etikete, duke ruajtur rendin e specifikimit. */
function groupBy(items, key, order) {
  const buckets = new Map();
  items.forEach((item) => {
    const id = item[key];
    if (!buckets.has(id)) buckets.set(id, []);
    buckets.get(id).push(item);
  });

  return order
    .filter((entry) => buckets.has(entry.id))
    .map((entry) => ({ name: entry.label, items: buckets.get(entry.id) }));
}

/**
 * PAMJA 1 — hap një teknikë, meditimet brenda grupohen SIPAS KATEGORISË.
 * Kthen të njëjtën formë si një koleksion, që fleta e folderit ta shfaqë
 * pa asnjë ndryshim.
 */
export function techniqueFolder(techniqueId) {
  const technique = techniqueById.get(techniqueId);
  if (!technique) return null;

  /* `includes`, jo `===`: meditimi mund të jetë shtuar këtu si etiketë e
     dytë, ndërsa dosja e vet mbetet tjetra. */
  const items = MEDITATIONS.filter((m) => m.techniqueIds.includes(techniqueId));
  return {
    id: technique.id,
    label: technique.label,
    intent: technique.intent,
    /* E njëjta foto si te pllaka — folderi i hapur duhet ta vazhdojë atë që
       preku përdoruesi, jo t'i japë një peizazh tjetër. Kategoritë nuk kanë
       foto, ndaj `categoryFolder` nuk e dërgon fare dhe hero-ja e tyre rri
       art procedural. */
    cover: technique.cover,
    desc: "sipas kategorive",
    groups: groupBy(items, "categoryId", CATEGORIES),
    /*
     * Dy pamje për të njëjtin folder.
     *
     * "rows"  — rreshta horizontalë të ndarë sipas kategorisë. Mënyra e
     *           meditimeve: ato jetojnë te një kategori, dhe grupimi është
     *           gjysma e kuptimit.
     * "grid"  — një rrjetë e vetme me kapakë të mëdhenj, pa ndarje. Mënyra e
     *           këngëve dhe e muzikës (shih `grid` te `data/techniques.js`):
     *           ato nuk kanë kategori që të ndahen, dhe kapaku është vetë
     *           arsyeja pse zgjidhet njëra apo tjetra.
     *
     * `items` rri e rrafshët pikërisht për të dytën; rrjeta nuk i grupon.
     */
    layout: technique.grid ? "grid" : "rows",
    items,
  };
}

/**
 * PAMJA 2 — hap një kategori, meditimet brenda grupohen SIPAS TEKNIKËS.
 */
export function categoryFolder(categoryId) {
  const category = categoryById.get(categoryId);
  if (!category) return null;

  const items = MEDITATIONS.filter((m) => m.categoryIds.includes(categoryId));
  return {
    id: category.id,
    label: category.label,
    intent: category.intent,
    /* Si te `techniqueFolder`: koka e dosjes vazhdon atë që preku përdoruesi.
       Shumica e kategorive nuk kanë foto ende, ndaj `cover` rri `undefined`
       dhe `CoverArt` bie vetë te arti. */
    cover: category.cover,
    /* Ku duhet parë fotoja kur pritet te brezi i kokës — shih `position` te
       `components/art/CoverArt.jsx`. Pa të, qendra, si gjithmonë. */
    coverPos: category.coverPos,
    desc: "sipas teknikave",
    groups: groupBy(items, "techniqueId", TECHNIQUES),
  };
}
