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
export const rotationDay = (date = new Date()) =>
  Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  ) + 1;
