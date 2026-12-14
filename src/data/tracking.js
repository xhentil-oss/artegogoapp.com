/** Konfigurimi i trackerave të zakoneve, gjendjes emocionale dhe historikut. */

export const HABITS = [
  { id: "water",     label: "Ujë",         emoji: "💧" },
  /* Specifikimi e quan "Ecje/Aktivitet fizik"; te pllaka e ngushtë të dyja
     s'hyjnë, dhe vetëm "Ecje" do të linte jashtë palestrën apo notin. */
  { id: "walk",      label: "Lëvizje",     emoji: "🚶" },
  { id: "meditate",  label: "Meditim",     emoji: "🧘" },
  { id: "breathe",   label: "Frymëmarrje", emoji: "🌬️" },
  { id: "read",      label: "Lexim",       emoji: "📖" },
  { id: "gratitude", label: "Mirënjohje",  emoji: "🙏" },
];

/**
 * FJALORI I VETËM I GJENDJES.
 *
 * Të njëjtat katër etiketa dalin pas seancës dhe te Profili. Deri më 8
 * dhjetor 2026 ishin dy grupe të ndryshme: ekrani i fundit kishte katër
 * etiketa me emra, Profili kishte pesë fytyra pa emra, dhe të dyja shkruanin
 * te vende të ndryshme. Kështu e njëjta pyetje bëhej dy herë dhe përgjigja e
 * parë nuk dukej askund. Klientja kërkoi më 8 dhjetor 2026 që te Profili të
 * dalin po këta emra.
 *
 * ⚠️  `v` DUHET TË MBETET I NDRYSHËM PËR SECILIN.
 *
 *     Zgjedhja te Profili njihet me `moodToday === mood.v`. Po t'i jepnim
 *     "i/e qetë" dhe "i/e lehtësuar" të njëjtën vlerë, shtypja e njërës do
 *     të ndriçonte të dyja njëherësh.
 *
 * ⚠️  SHKALLA MBETET 1–5, EDHE PSE VLERA 1 NUK PËRDORET MË.
 *
 *     Grafiku te `DotChart` e vendos pikën me `(value - 1) / 4`, pra pret
 *     tavanin 5. Katër gjendjet zënë 2–5 që dallimi mes tyre të duket te
 *     kurba; po t'i shtrydhnim të katra lart, grafiku do të ishte një vijë e
 *     drejtë. Të dhënat e vjetra me vlerën 1 vizatohen ende saktë.
 *
 * Radha këtu është radha në ekran, te të dy vendet: nga më e qeta te më e
 * ngritura.
 */
export const SESSION_MOODS = [
  { v: 2, e: "😌", c: "#7BC97B", label: "i/e qetë" },
  { v: 3, e: "🌊", c: "#5BA8D0", label: "i/e lehtësuar" },
  { v: 4, e: "💗", c: "#E0657E", label: "i/e plotë" },
  { v: 5, e: "✨", c: "#E0A93C", label: "i/e lumtur" },
];

/**
 * Alias historik: Profili e njeh shkallën si `MOODS`.
 * I njëjti varg, që të mos ndahen kurrë më në dy fjalorë.
 */
export const MOODS = SESSION_MOODS;

/** Vlera 1–5 e një etikete, ose `null` nëse etiketa nuk njihet. */
export const sessionMoodValue = (label) =>
  SESSION_MOODS.find((m) => m.label === label)?.v ?? null;

/**
 * SHKALLA ME FYTYRA — e rikthyer më 14 dhjetor 2026, me kërkesë të klientes.
 *
 * ⚠️  DY SHKALLË, NJË E DHËNË E VETME.
 *
 *     `SESSION_MOODS` mban katër gjendje me emra, të gjitha të mira: dikush
 *     nuk del nga një meditim "i/e trishtuar", ndaj ajo shkallë nuk zbret dot
 *     nën 2. Kjo këtu mbërrin deri te 1 dhe e mbulon tërë ditën, jo vetëm
 *     çastin pas seancës.
 *
 *     Të dyja shkruajnë te e NJËJTA hartë ditësh (`STORAGE_KEYS.moods`), sepse
 *     të dyja përgjigjen të njëjtës pyetje me të njëjtën shkallë 1–5. Një
 *     hartë e dytë do të thoshte dy përgjigje për të njëjtën ditë, dhe grafiku
 *     e medaljet nuk do të dinin cilën të besonin.
 */
export const FACE_MOODS = [
  { v: 5, e: "😁", c: "#2BB673" },
  { v: 4, e: "🙂", c: "#7BC97B" },
  { v: 3, e: "😐", c: "#E6C26B" },
  { v: 2, e: "😔", c: "#E89B7B" },
  { v: 1, e: "😢", c: "#E0657E" },
];

/** Periudhat e grafikëve. */
export const PERIODS = [
  { id: "week",  label: "Javore",  days: 7 },
  { id: "month", label: "Mujore",  days: 30 },
  { id: "year",  label: "Vjetore", months: 12 },
];

/**
 * Historik demo.
 *
 * ⚠️  NUK përdoret më nga aplikacioni. Progresi tani vjen nga databaza, dhe
 *     këto gjashtë ditë të shpikura shfaqeshin te profili i çdo llogarie të
 *     re si "130 minuta · 6 seanca". Mbahet vetëm si referencë e formës.
 */
export const SEED_HISTORY = [
  { date: "8 Qer",  min: 22, intent: "heart" },
  { date: "9 Qer",  min: 15, intent: "calm" },
  { date: "10 Qer", min: 30, intent: "transform" },
  { date: "11 Qer", min: 18, intent: "focus" },
  { date: "12 Qer", min: 25, intent: "heal" },
  { date: "13 Qer", min: 20, intent: "heart" },
];
