import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * ═══════════════════════════════════════════════════════════════
 *  LUAJTJA NË SFOND — ura me shërbimin nativ të Android-it
 * ═══════════════════════════════════════════════════════════════
 *
 * ⚠️  PSE DUHET (16 dhjetor 2026, raport i klientit mbi v1.0.8).
 *
 *     Zëri luhet nga faqja. Me ekranin e fikur, Android-i ia kufizon rrjetin
 *     një aplikacioni që nuk ka shërbim në plan të parë: bufferi mbaron dhe
 *     meditimi hesht derisa të ndizet ekrani. Rimarrjet e v1.0.8 e fshehën
 *     gabimin, por jo shkakun.
 *
 *     `PlaybackService` (te `android/`) i thotë sistemit se këtu po dëgjohet
 *     media. Ky skedar vetëm e nis, e mban të informuar dhe e ndal.
 *
 * ⚠️  VETËM TE ANDROID-I NATIV. Te iOS-i të njëjtën punë e bëjnë
 *     `UIBackgroundModes: audio` dhe `AVAudioSession` te `AppDelegate`; te
 *     shfletuesi nuk ka çfarë të niset. Aty çdo funksion këtu nuk bën asgjë.
 */

const android = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
const Shtojca = android ? registerPlugin("BackgroundAudio") : null;

let aktiv = false;

/**
 * A e mban sistemi rrjetin hapur edhe me ekranin e fikur?
 *
 * Roja e ngecjes e pyet këtë: pa shërbimin, një lidhje e re në sfond
 * dështon gati gjithmonë dhe nuk ia vlen të provohet; me të, ia vlen.
 */
export const sfondiMbrohet = () => aktiv;

/** Nis shërbimin. Duhet thirrur ndërsa aplikacioni duket — pra te "Luaj". */
export function nisSfondin(gjendja) {
  if (!Shtojca || aktiv) return;
  aktiv = true;
  Shtojca.start(gjendja).catch(() => {
    aktiv = false;
  });
}

/** Titulli, gjendja dhe pozicioni — për kartelën e ekranit të kyçur. */
export function perditesoSfondin(gjendja) {
  if (!Shtojca || !aktiv) return;
  Shtojca.update(gjendja).catch(() => {});
}

export function ndalSfondin() {
  if (!Shtojca || !aktiv) return;
  aktiv = false;
  Shtojca.stop().catch(() => {});
}

/**
 * Dëgjon shtypjet e ekranit të kyçur.
 *
 * @param {(veprimi: { action: string, position: number }) => void} fn
 * @returns {() => void} funksioni që e heq dëgjuesin
 */
export function degjoVeprimet(fn) {
  if (!Shtojca) return () => {};

  let doreza = null;
  let hequr = false;
  Promise.resolve(Shtojca.addListener("action", fn))
    .then((d) => {
      doreza = d;
      if (hequr) d?.remove?.();
    })
    .catch(() => {});

  return () => {
    hequr = true;
    doreza?.remove?.();
  };
}
