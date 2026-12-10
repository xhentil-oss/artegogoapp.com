/**
 * Përmbajtja e kuruar e vitrinës: seri, programe, të shkurtra, tinguj.
 * Këto lista janë të vogla dhe redaksionale — kandidatët e parë për CMS.
 */

/**
 * Seri të kuruara — seanca të gatshme, jo kategori.
 *
 * ⚠️  Ishin tri kartela ("Seria e Zemrës", "Transformimi i Thellë", "Ritmi i
 *     Gjumit") që thjesht hapnin një kategori — pra një rrugë e dytë drejt
 *     listave që skeda "Bibliotekë" i jep tashmë. Klientja i hoqi (17 nëntor
 *     2026) dhe la një të vetme, me meditimet e zgjedhura prej saj.
 *
 * ⚠️  TANI VETËM FALLBACK (9 dhjetor 2026).
 *
 *     Seritë jetojnë te `curated_series` dhe i krijon paneli i admin-it —
 *     shih `mysql/126_serite_e_kuruara.sql`. Kjo listë përdoret VETËM kur
 *     serveri nuk lexohet fare; `contentRepository.listSeries()` i jep
 *     përparësi atij. Po të bashkoheshin, "Meditim për gjumë" do të dilte dy
 *     herë — një herë me id të databazës, një herë me `s1`.
 *
 * ⚠️  `titles`, jo id — si te `data/programDays.js`. Këtu id-të e databazës
 *     nuk njihen, ndaj lidhja bëhet me titull; seritë e serverit, përkundrazi,
 *     mbajnë `ids`, sepse atje çelësi i huaj e garanton lidhjen.
 */
export const SERIES = [
  {
    id: "s1",
    title: "Meditim për gjumë",
    sub: "4 MEDITIME · 34 MIN",
    intent: "sleep",
    cover: "/kopertina/meditim-per-gjume.jpeg",
    titles: [
      "Frymëmarrje ritmike 4x7x8 para gjumit për qetësim",
      "Rikthe energjinë",
      "Aktivizo dhembshurinë",
      "Fli shpejt",
    ],
  },
];

/**
 * Kapaku i çdo programi, i lidhur me `intent`-in e tij — JO me id-në.
 *
 * ⚠️  Programet vijnë nga serveri me id të databazës (shih
 *     `services/catalog.js`); `PROGRAMS` poshtë janë vetëm rezervë kur
 *     serveri nuk lexohet. Po t'i kisha lidhur fotot me "p1"…"p4", kapakët
 *     do të zhdukeshin sapo lista të vinte nga databaza.
 */
export const PROGRAM_COVERS = {
  heart:     "/kopertina/program-mistik-zemer.jpeg",
  transform: "/kopertina/program-transformim.jpeg",
  sleep:     "/kopertina/program-gjume-i-qete.jpeg",
  abundance: "/kopertina/program-bollek.jpeg",
};

/** Programe shumë-ditore. `lessons` = numri i seancave. */
export const PROGRAMS = [
  { id: "p1", title: "MISTIK ZEMËR", sub: "7 ditë · hapje e zemrës", lessons: 7,  intent: "heart" },
  { id: "p2", title: "TRANSFORMIM",  sub: "21 ditë · arketipet",     lessons: 21, intent: "transform" },
  { id: "p3", title: "GJUMË I QETË", sub: "10 ditë · ritual nate",   lessons: 10, intent: "sleep" },
  { id: "p4", title: "BOLLËK",       sub: "14 ditë · manifestim",    lessons: 14, intent: "abundance" },
];

/** Klipe të shkurtra ditore. */
export const SHORTS = [
  { id: "sh1", title: "Si të prekësh zemrën",   author: "Marvin",    intent: "heart" },
  { id: "sh2", title: "Koherenca në 60 sekonda", author: "Arte Gogo", intent: "calm" },
  { id: "sh3", title: "Energjia e mëngjesit",    author: "Marvin",    intent: "energy" },
];

/** Peizazhe tingullore — rrathë në faqen "Sot". */
export const SOUNDSCAPES = [
  { id: "snd1", title: "Solfeggio 349Hz", intent: "energy" },
  { id: "snd2", title: "Solfeggio 528Hz", intent: "abundance" },
  { id: "snd3", title: "Theta 6Hz",       intent: "transform" },
  { id: "snd4", title: "Alpha 10Hz",      intent: "focus" },
];

/** Sesionet live. */
export const LIVE_SESSIONS = [
  { id: "l1", emoji: "🧘", title: "Meditime Live",     sub: "Sesione të udhëhequra nga Dr. Artemisa në kohë reale",   live: true,  when: "Tani" },
  /* Emri u ndërrua me kërkesë të klientes (18 shtator 2026): "Workshope
     Online" → "Mësime dhe praktika live". Nën-titulli u shkurtua që të mos
     përsëriste fjalë për fjalë titullin e ri. */
  { id: "l2", emoji: "💡", title: "Mësime dhe praktika live", sub: "Me interaksion të drejtpërdrejtë — pyet dhe praktiko bashkë", live: false, when: "E mërkurë dhe e premte · 19:00" },
  { id: "l3", emoji: "🎯", title: "Pyetje & Përgjigje",    sub: "Pyetje dhe përgjigje live — merr ndihmë direkt",              live: false, when: "E mërkurë dhe e premte · 20:00" },
];
