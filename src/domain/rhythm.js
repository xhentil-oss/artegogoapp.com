import { DAILY_RHYTHM_STEPS } from "../data/greetings.js";

/**
 * RITMI DITOR — tre hapa në ditë (mëngjes, mesditë, mbrëmje).
 *
 * ⚠️  Ruhen te `habits`, me prefiks — jo te një çelës i vetin.
 *
 *     Arsyeja është praktike: tabela `habits` te databaza është e përgjithshme
 *     (`habit_type VARCHAR(60)`), me çelës unik mbi (user_id, date, habit_type),
 *     dhe `PUT /me/habits/:type` e llogarit DATËN te serveri. Pra ritmi merr
 *     falas pikërisht atë që i duhet: një rresht për ditë e për hap, dhe
 *     pamundësinë për të plotësuar ditë të shkuara — kërkesë e seksionit 10.
 *
 *     Një tabelë e re do të kërkonte migrim, endpoint-e dhe të njëjtat rregulla
 *     të rishkruara.
 *
 * Prefiksi i ndan nga gjashtë zakonet e përditshme (ujë, lëvizje…), që numri
 * te rrjeta e zakoneve të mos fryhet nga hapat e ritmit.
 */
const PREFIX = "ritual:";

export const rhythmKey = (stepId) => `${PREFIX}${stepId}`;

/** A i përket ky çelës ritmit ditor? */
export const isRhythmKey = (key) => typeof key === "string" && key.startsWith(PREFIX);

export const STEP_COUNT = DAILY_RHYTHM_STEPS.length;

/** Hapat e kryer për një ditë: `{ morning: true, … }`. */
export function stepsOn(habitsData = {}, dayKey) {
  const day = habitsData[dayKey] ?? {};
  return DAILY_RHYTHM_STEPS.reduce((done, step) => {
    if (day[rhythmKey(step.id)]) done[step.id] = true;
    return done;
  }, {});
}

/** Sa hapa janë kryer atë ditë. */
export const countOn = (habitsData, dayKey) => Object.keys(stepsOn(habitsData, dayKey)).length;

/**
 * Ditët që numërohen për ritmin: ato me TË PAKTËN NJË hap të kryer.
 *
 * ⚠️  Më parë kërkoheshin të TRE hapat. Rregulli u ndryshua me kërkesë të
 *     klientes (18 shtator 2026): mëngjesi, dreka OSE darka — një i vetëm —
 *     e bën ditën të vlefshme.
 *
 *     Ndryshimi qëndron edhe në vetvete. Me rregullin e vjetër, kush meditonte
 *     çdo mëngjes për një muaj rrinte përgjithmonë te "dita 1": i vetmi numër
 *     që e mat ritmin nuk lëvizte kurrë, ndërsa praktika ishte e përditshme.
 *     Tre hapat mbeten ideali i ditës, jo pragu i saj.
 *
 * Pamja nuk ndryshon: unaza vazhdon të tregojë "hapi N nga 3", sepse dita me
 * të tre hapat mbetet e mundshme dhe e dukshme — thjesht nuk kërkohet më.
 */
export function practiceDays(habitsData = {}) {
  return Object.keys(habitsData)
    .filter((day) => countOn(habitsData, day) > 0)
    .sort();
}

/**
 * Numri i ditës që po jetohet.
 *
 * Ditët e praktikuara të mbaruara + 1 për atë në vazhdim. Kështu një përdorues
 * i ri sheh "dita 1", dhe dita e nesërme bëhet "dita 2" nëse sot u krye qoftë
 * edhe një hap i vetëm.
 *
 * ⚠️  E sotmja PËRJASHTOHET nga numërimi me qëllim: ajo është dita që po
 *     jetohet, jo një e mbaruar. Pa këtë, unaza do të kërcente nga 1 në 2
 *     sapo të mbaronte meditimi i mëngjesit — pra dita do të ndërrohej nën sy
 *     ndërsa ti je ende brenda saj.
 */
export const dayNumber = (habitsData, todayKey) =>
  practiceDays(habitsData).filter((day) => day !== todayKey).length + 1;

/**
 * Dita e rrotullimit — cili zë i listës shfaqet sot.
 *
 * ⚠️  KALENDARI, JO PRAKTIKA (kërkesë e klientes, 10 dhjetor 2026).
 *
 * ⚠️  DHE NGA DITA E PARË E SECILIT, JO NGA 1970 (14 dhjetor 2026).
 *
 *     Deri atë ditë numëroheshin ditët nga 1970-01-01, pra të njëjtat për
 *     këdo. Klientja hapi tri llogari me "dita 3", "dita 4" dhe "dita 17"
 *     dhe të trija treguan të njëjtat tre meditime — sepse ishte e njëjta
 *     datë. Tani spiranca është dita kur u hap llogaria (`users.created_at`),
 *     ndaj dita 1 e secilit jep zërin e parë dhe numri te unaza përputhet me
 *     atë që sheh në ekran.
 *
 *     E njëjta spirancë përdoret te serveri (`api/src/routes/notifications.js`),
 *     përndryshe njoftimi premton një meditim dhe kartela hap një tjetër.
 *
 *     Deri tani tre meditimet zgjidheshin me `dayNumber()`, pra me ditët e
 *     praktikuara. Pasoja ishte se kush nuk i hapte sot, i gjente po ato
 *     nesër, dhe pasnesër, derisa t'i kryente — "ritmi ditor" rrinte i
 *     ngrirë pikërisht te ata që e kishin humbur ritmin. Tani lista ecën me
 *     datën: çdo ditë tre meditime të reja, pavarësisht se ç'u krye dje.
 *
 *     `dayNumber()` NUK u hoq — ajo mbetet numri te unaza ("dita 15"), sepse
 *     ai mat udhëtimin e njeriut. Dy gjëra të ndryshme, dy numra të ndryshëm.
 *
 * ⚠️  E NJËJTA FORMULË SI TE SERVERI (`api/src/routes/notifications.js` →
 *     `rotationDay`). Nëse njëra anë ndryshon pa tjetrën, njoftimi i mëngjesit
 *     do të premtojë një meditim dhe kartela do të hapë një tjetër — defekt
 *     që ka ndodhur tashmë një herë, më 20 nëntor 2026.
 *
 *     Numërohen ditët nga 1970-01-01, mbi datën LOKALE. `Date.UTC` mbi pjesët
 *     e saj, jo `Date.parse` mbi vetë objektin: kështu ora e ditës dhe zona
 *     kohore nuk hyjnë fare në llogari, dhe rezultati ndërron saktësisht në
 *     mesnatë.
 */
const diteNgaEpoka = (vlera) => {
  const [y, m, d] = String(vlera).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

export const rotationDay = (date = new Date(), startedAt = null) => {
  const sot = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  );

  const nisja = startedAt ? diteNgaEpoka(startedAt) : null;
  if (nisja === null) return sot + 1;

  /* Një datë hapjeje "në të ardhmen" — ora e serverit përpara asaj të
     telefonit — nuk duhet të japë ditë zero a negative. */
  return Math.max(1, sot - nisja + 1);
};

/* ═══════════════════════════════════════════════════════════════
 *  RADHA E CIKLIT TË RADHËS
 * ═══════════════════════════════════════════════════════════════
 *
 * Kërkesë e klientes, 14 dhjetor 2026: kur mbarojnë të 12 meditimet e një
 * sllot, cikli i ardhshëm të mos nisë sërish nga i pari, por nga një zë
 * tjetër — "pak e ndryshueshme si radhë".
 *
 * ⚠️  CIKLI I PARË MBETET SIÇ ËSHTË: dita 1 jep zërin e parë. Ajo radhë u
 *     caktua me dorë nga klientja dhe nuk duhet prekur te takimi i parë me
 *     aplikacionin.
 *
 * ⚠️  ASNJË MEDITIM NUK HUMBET DHE ASNJË NUK PËRSËRITET BRENDA CIKLIT.
 *     Cikli vetëm rrotullohet: me 12 zëra dhe fillim te i 5-ti, radha bëhet
 *     5·6·7…12·1·2·3·4. Një zgjedhje e vërtetë e rastit do ta linte dikë
 *     jashtë për javë të tëra dhe do të përsëriste dikë tjetër dy herë.
 *
 * ⚠️  NUK ËSHTË I RASTIT, ËSHTË I PAPARASHIKUESHËM. `Math.random()` do të
 *     jepte një përgjigje tjetër te çdo rifreskim i faqes, dhe serveri do
 *     të dërgonte njoftim për një meditim të tretë. Fillimi llogaritet nga
 *     numri i ciklit me një hash të fiksuar: i njëjti për të gjithë, i
 *     njëjti sot dhe nesër, dhe i njëjti te serveri.
 *
 * ⚠️  E NJËJTA FORMULË SI TE `api/src/routes/notifications.js`. Po të
 *     ndryshojë njëra anë pa tjetrën, njoftimi dhe kartela ndahen sërish.
 */

/**
 * FNV-1a mbi `çelës:cikël`, me një përzierje përfundimtare.
 *
 * ⚠️  PËRZIERJA NUK ËSHTË ZBUKURIM. Pa të, dy cikle të njëpasnjëshme ndryshojnë
 *     vetëm te shkronja e fundit e tekstit, dhe FNV-ja e mbyll punën pikërisht
 *     me atë shkronjë: rezultatet dalin një progresion aritmetik. E mata —
 *     hapat ishin 2, 3, 4, 5, 6 me radhë, pra lista "e ndryshueshme" rrëshqiste
 *     me një zë për cikël dhe kthehej te fillimi si më parë.
 *
 *     Mbyllja e MurmurHash3-it (`fmix32`) e shpërndan ndryshimin e një biti
 *     mbi të gjithë fjalën.
 */
const trazo = (celesi, cikli) => {
  const tekst = `${celesi}:${cikli}`;
  let h = 2166136261;
  for (let i = 0; i < tekst.length; i += 1) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
};

/**
 * Zëri nga i cili nis një cikël.
 *
 * ⚠️  NDËRTOHET HAP PAS HAPI NGA CIKLI I PARË, jo me një hash të vetëm mbi
 *     numrin e ciklit. Provova së pari atë rrugën e shkurtër dhe ishte e
 *     gabuar: fillimi i ri duhet krahasuar me zërin e FUNDIT të ciklit që
 *     sapo mbaroi, dhe ai varet nga fillimi i atij cikli — pra nga i njëjti
 *     rregull, një hap më lart. Me një hash të vetëm, ndreqja e një cikli
 *     prishte krahasimin e të ardhshmit: 88 përsëritje te 500 cikle.
 *
 * ⚠️  Hapi mes dy cikleve rri mes 1 dhe `gjatesia - 2`:
 *       · 0 do ta niste ciklin e ri nga i njëjti zë si i mëparshmi;
 *       · `gjatesia - 1` do ta vendoste zërin e djeshëm si të parin e sotëm.
 *     Pra përsëritja dy ditë rresht bëhet e PAMUNDUR, jo e rrallë.
 *
 * ⚠️  Lista me 1 ose 2 zëra nuk rrotullohet fare: me dy zëra çdo rrotullim i
 *     mundshëm e përsërit njërin te kalimi. Ato mbeten siç ishin.
 *
 * Unaza rrjedh nga cikli i parë deri te i sotmi — pak mijëra mbledhje të
 * plota në rastin më të keq, pra pa kosto të matshme.
 */
const fillimiICiklit = (cikli, gjatesia, celesi) => {
  if (cikli <= 0 || gjatesia <= 2) return 0;

  let fillimi = 0;
  for (let c = 1; c <= cikli; c += 1) {
    const hap = 1 + (trazo(celesi, c) % (gjatesia - 2));
    fillimi = (fillimi + hap) % gjatesia;
  }
  return fillimi;
};

/**
 * Indeksi i zërit që shfaqet sot, brenda listës së një slloti.
 *
 * @param {number} day       dita e rrotullimit, duke nisur nga 1
 * @param {number} gjatesia  sa zëra ka lista
 * @param {string} celesi    slloti (`morning` · `noon` · `evening`) — që tri
 *                           listat të mos rrotullohen të gjitha njësoj
 * @returns {number} indeks 0-bazë
 */
export function rhythmIndex(day, gjatesia, celesi = "") {
  if (!(gjatesia > 0)) return 0;

  /* `day` vjen nga serveri te disa rrugë; një vlerë e papritur nuk duhet të
     japë indeks jashtë listës. */
  const d = Math.max(1, Math.floor(Number(day) || 1)) - 1;
  const cikli = Math.floor(d / gjatesia);
  const brenda = d % gjatesia;

  return (fillimiICiklit(cikli, gjatesia, celesi) + brenda) % gjatesia;
}
