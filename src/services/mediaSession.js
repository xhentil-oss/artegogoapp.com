/**
 * ═══════════════════════════════════════════════════════════════
 *  EKRANI I KYÇUR — ÇFARË SHEH NJERIU KUR TELEFONI ËSHTË NË XHEP
 * ═══════════════════════════════════════════════════════════════
 *
 * Gjatë një meditimi, ekrani i kyçur tregon një luajtës me titull, emër dhe
 * figurë. Ato të dhëna i merr nga `navigator.mediaSession`.
 *
 * ⚠️  PA KËTO, SHFLETUESI I ZGJEDH VETË — DHE I ZGJEDH KEQ.
 *
 *     Deri më 24 nëntor 2026 asgjë nuk i vendosej, ndaj Chrome-i binte te
 *     ikonat e manifestit dhe merrte atë 192 pikselëshe, të cilën e zmadhonte
 *     sa gjysma e ekranit. Dilte e turbullt — jo gabim, thjesht figurë e vogël
 *     e shtrirë.
 *
 *     Tani i jepet kopertina e vetë meditimit, që është e madhe dhe e lidhur
 *     me atë që dëgjohet. Ikonat mbeten si rrjetë e dytë, për meditimet pa
 *     kopertinë.
 *
 * ⚠️  `sizes` NUK MATET, DEKLAROHET. Shfletuesi zgjedh figurën më të madhe që
 *     i deklarohet dhe nuk e kontrollon; prandaj kopertina shënohet 512 — jo
 *     për të gënjyer, por që të zgjidhet para ikonës 192.
 */

/** Rrjeta e dytë: ikonat e aplikacionit, kur meditimi s'ka kopertinë. */
const IKONAT = [
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
];

const mbeshtetet = () =>
  typeof navigator !== "undefined" &&
  "mediaSession" in navigator &&
  typeof window !== "undefined" &&
  typeof window.MediaMetadata === "function";

/**
 * Shkruan çfarë po luhet.
 *
 * I sigurt të thirret sa herë: thirrja me të njëjtat vlera thjesht rishkruan
 * të njëjtën gjë, dhe një dështim nuk e prek luajtjen.
 *
 * @param {{title?: string, artist?: string, album?: string, cover?: string|null}} track
 */
export function setNowPlaying({ title, artist = "Arte Gogo", album, cover } = {}) {
  if (!mbeshtetet() || !title) return;

  const artwork = cover
    ? [{ src: cover, sizes: "512x512", type: "image/jpeg" }, ...IKONAT]
    : IKONAT;

  try {
    navigator.mediaSession.metadata = new window.MediaMetadata({
      title,
      artist,
      ...(album ? { album } : {}),
      artwork,
    });
  } catch {
    /* Një ekran i kyçur pa titull nuk është arsye për ta ndalur meditimin. */
  }
}

/**
 * ═══════════════ KONTROLLET DHE GJENDJA ═══════════════
 *
 * ⚠️  METADATA E VETME NUK MJAFTON (15 DHJETOR 2026).
 *
 *     Deri sot këtu shkruhej vetëm titulli dhe kopertina. Pa `playbackState`
 *     dhe pa asnjë `setActionHandler`, Android-i nuk e njeh dot sesionin si
 *     luajtje të vërtetë: njoftimi del i gjymtë ose nuk del fare, butonat te
 *     ekrani i kyçur nuk veprojnë, dhe sistemi e trajton aplikacionin si një
 *     faqe të zakonshme — pra e fjet pa ngurrim kur fiket ekrani.
 *
 *     Me kontrollet e vendosura, meditimi bëhet media e njohur për sistemin.
 *     Kjo nuk e zëvendëson një shërbim nativ në plan të parë, por e zvogëlon
 *     ndjeshëm gjasën që procesi të vritet — dhe i jep njeriut Play/Pause pa
 *     e shkyçur telefonin.
 */

/**
 * Lidh butonat e ekranit të kyçur me motorin.
 *
 * Çdo veprim i padhënë hiqet shprehimisht: një `handler` i mbetur nga një
 * meditim i mëparshëm do të vepronte mbi diçka që nuk luhet më.
 *
 * @param {Object} veprimet
 * @returns {void}
 */
export function setHandlers(veprimet = {}) {
  if (!mbeshtetet()) return;

  const harta = {
    play: veprimet.onPlay,
    pause: veprimet.onPause,
    seekbackward: veprimet.onSeekBackward,
    seekforward: veprimet.onSeekForward,
    previoustrack: veprimet.onPrevious,
    nexttrack: veprimet.onNext,
  };

  for (const [emri, fn] of Object.entries(harta)) {
    try {
      navigator.mediaSession.setActionHandler(emri, fn ?? null);
    } catch {
      /* Veprim i pambështetur nga ky shfletues — kalohet pa bujë. */
    }
  }
}

/**
 * "Po luan" apo "në pauzë" — ikona te njoftimi varet nga kjo.
 *
 * @param {boolean} playing
 */
export function setPlaybackState(playing) {
  if (!mbeshtetet()) return;
  try {
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  } catch {
    /* pa rëndësi */
  }
}

/**
 * Shiriti i përparimit te ekrani i kyçur.
 *
 * ⚠️  Vlerat e pavlefshme hidhen nga shfletuesi me përjashtim — prandaj
 *     kontrollohen këtu: një `position` më i madh se `duration`, ose një
 *     kohëzgjatje që ende nuk njihet, do të prishnin thirrjen.
 */
export function setPosition({ duration, position, rate = 1 } = {}) {
  if (!mbeshtetet() || typeof navigator.mediaSession.setPositionState !== "function") return;
  const gjate = Number(duration);
  const ku = Number(position);
  if (!Number.isFinite(gjate) || gjate <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: gjate,
      position: Math.max(0, Math.min(Number.isFinite(ku) ? ku : 0, gjate)),
      playbackRate: rate > 0 ? rate : 1,
    });
  } catch {
    /* pa rëndësi */
  }
}

/** Heq të dhënat — kur luajtja mbaron dhe asgjë nuk po dëgjohet më. */
export function clearNowPlaying() {
  if (!mbeshtetet()) return;
  try {
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = "none";
  } catch {
    /* pa rëndësi */
  }
  /* Veprimet hiqen bashkë me të dhënat: përndryshe njoftimi i sistemit mbetet
     me butona që i përkasin një meditimi të mbyllur. */
  setHandlers({});
}
