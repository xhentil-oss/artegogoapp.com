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

/** Skala e gjendjes, 5 (shumë mirë) → 1 (keq). */
export const MOODS = [
  { v: 5, e: "😁", c: "#2BB673" },
  { v: 4, e: "🙂", c: "#7BC97B" },
  { v: 3, e: "😐", c: "#E6C26B" },
  { v: 2, e: "😔", c: "#E89B7B" },
  { v: 1, e: "😢", c: "#E0657E" },
];

/** Etiketat emocionale që zgjidhen pas një seance. */
/**
 * ⚠️  `value` E LIDH ME GRAFIKUN E PROFILIT.
 *
 *     Deri më 8 dhjetor 2026 këto etiketa shkonin vetëm si tekst mbi seancën
 *     e fundit, dhe grafiku i gjendjes te Profili mbetej bosh nëse njeriu nuk
 *     shtypte edhe një herë emoji-n atje. Pra e njëjta pyetje bëhej dy herë.
 *
 *     Tani secila etiketë mbart vlerën e vet te shkalla 1–5 e `MOODS`, që
 *     zgjedhja pas seancës të mbushë vetë ditën te grafiku. Të katra janë
 *     gjendje të mira — askush nuk del nga një meditim "i/e trishtuar" —
 *     ndaj asnjëra nuk zbret nën 4.
 */
export const SESSION_MOODS = [
  { emoji: "😌", label: "i/e qetë",      value: 4 },
  { emoji: "💗", label: "i/e plotë",     value: 5 },
  { emoji: "🌊", label: "i/e lehtësuar", value: 4 },
  { emoji: "✨", label: "i/e lumtur",    value: 5 },
];

/** Vlera 1–5 e një etikete seance, ose `null` nëse etiketa nuk njihet. */
export const sessionMoodValue = (label) =>
  SESSION_MOODS.find((m) => m.label === label)?.value ?? null;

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
