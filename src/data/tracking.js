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
 * GJENDJET PAS SEANCËS — harta e re, me kërkesë të klientes, 14 dhjetor 2026.
 *
 * Deri më sot ishin katër. Katër fjalë nuk e mbulojnë atë që ndodh vertët
 * pas një meditimi: dikush del i çliruar me lot në sy, dikush me energji në
 * trup, dikush sapo ka kaluar një mur që e kishte përpara. Ato tani kanë
 * secila kutinë e vet.
 *
 * ⚠️  `v` ËSHTË SHKALLA 1–5 E GRAFIKUT, JO NJËSIA DALLUESE.
 *
 *     Databaza e ruan gjendjen si numër 1–5 (`moods.mood_score`, me kontroll
 *     në server), dhe `DotChart` e vendos pikën me `(value - 1) / 4`. Nëntë
 *     gjendje nuk hyjnë dot në pesë numra pa përsëritje, ndaj disa e ndajnë
 *     të njëjtën `v`. Kjo është në rregull VETËM sepse këtu zgjedhja njihet
 *     nga `label`. Mos e kopjo këtë varg te një ekran që krahason `v`.
 *
 *     Radha e numrave është sa lart të ngre gjendja, jo sa e mirë është:
 *     "Tejkalim Rezistence" dhe "Çlirim emocional" janë punë e mbaruar mirë,
 *     thjesht e lënë njeriun më të qetë se të ngritur.
 */
export const SESSION_MOODS = [
  { v: 4, e: "😌", c: "#7BC97B", label: "Qetësi" },
  { v: 4, e: "🌊", c: "#5BA8D0", label: "Lehtësim / Paqe" },
  { v: 5, e: "💗", c: "#E0657E", label: "Plotësi / Hapje Zemre" },
  { v: 5, e: "✨",     c: "#E0A93C", label: "Gëzim / Lumturi" },
  { v: 5, e: "⚡",     c: "#F2994A", label: "Energji / Liri" },
  { v: 3, e: "🧱", c: "#B07CD0", label: "Tejkalim Rezistence" },
  { v: 4, e: "〰️", c: "#8E7CE0", label: "Vibrime / Pulsime" },
  { v: 3, e: "🥹", c: "#E8A3C0", label: "Çlirim emocional" },
];

/**
 * Shkalla me emra e Profilit — kartela e poshtërme.
 *
 * ⚠️  NUK ËSHTË MË I NJËJTI VARG ME `SESSION_MOODS`.
 *
 *     Deri më 14 dhjetor 2026 ishte alias i tij, që e njëjta pyetje të mos
 *     bëhej me dy fjalorë. Atë ditë pyetja pas seancës u bë më e gjerë, kurse
 *     kjo kartelë mbeti si ishte: klientja tha që "kete do e modifikojme me
 *     vone". Ndaj këtu rrin kopja e vjetër, e paprekur, derisa të vendosë ajo.
 *
 *     Këtu `v` ËSHTË njësia dalluese — kartela e njeh të zgjedhurën me
 *     `moodToday === mood.v` — ndaj të katërt duhet të mbeten të ndryshme.
 */
export const MOODS = [
  { v: 2, e: "😌", c: "#7BC97B", label: "i/e qetë" },
  { v: 3, e: "🌊", c: "#5BA8D0", label: "i/e lehtësuar" },
  { v: 4, e: "💗", c: "#E0657E", label: "i/e plotë" },
  { v: 5, e: "✨",     c: "#E0A93C", label: "i/e lumtur" },
];

/** Vlera 1–5 e një etikete seance, ose `null` nëse etiketa nuk njihet. */
export const sessionMoodValue = (label) =>
  SESSION_MOODS.find((m) => m.label === label)?.v ?? null;

/**
 * SHKALLA ME FYTYRA — e rikthyer më 14 dhjetor 2026, me kërkesë të klientes.
 *
 * ⚠️  DY SHKALLË TË PAVARURA.
 *
 *     `SESSION_MOODS` mban katër gjendje me emra, të gjitha të mira: dikush
 *     nuk del nga një meditim "i/e trishtuar", ndaj ajo shkallë nuk zbret dot
 *     nën 2, dhe ajo është që shkon te serveri.
 *
 *     Kjo këtu mbërrin deri te 1 dhe e mbulon tërë ditën, jo vetëm çastin
 *     pas seancës. Ruhet veç, te `STORAGE_KEYS.faces`: dy pyetje të ndryshme,
 *     dy përgjigje të ndryshme.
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
