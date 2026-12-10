import { useEffect, useRef } from "react";
import { DEFAULT_TAB, TABS } from "../config/navigation.js";
import { useNavigation } from "../store/NavigationContext.jsx";
import { usePlayer } from "../store/PlayerContext.jsx";

/**
 * ═══════════════════════════════════════════════════════════════
 *  SHIGJETA E ANDROID-IT KTHEN NJË HAP, NUK MBYLL APLIKACIONIN
 * ═══════════════════════════════════════════════════════════════
 *
 * Deri më 8 dhjetor 2026 shtypja e shigjetës e nxirrte njeriun fare nga
 * aplikacioni, nga kudo — edhe nga një fletë e hapur mbi ekran. Klientja e
 * raportoi nga përdoruesit e Play Store-it.
 *
 * ⚠️  NUK ISHTE GABIM I KODIT TONË, ISHTE MUNGESË E TIJ.
 *
 *     Capacitor-i, pa askënd që ta dëgjojë butonin, ia lë punën WebView-it:
 *     kthehu një hap te historiku, dhe nëse historik nuk ka, mbyll aktivitetin.
 *     Aplikacioni ynë është një faqe e vetme — lëvizja ndodh te gjendja e
 *     React-it, jo te adresa — ndaj historik nuk ekziston kurrë dhe dega e
 *     dytë merrte gjithmonë. Prandaj mbyllej edhe kur kishte dhjetë shtresa
 *     të hapura sipër.
 *
 * ⚠️  RADHA KËTU DUHET TË NDJEKË Z-INDEX-IN E `Overlays`.
 *
 *     Shigjeta duhet të heqë atë që njeriu SHEH sipër, jo atë që ne kujtojmë
 *     se është hapur e fundit. Nëse te `App.jsx` shtohet një fletë e re,
 *     shtoje edhe këtu, te vendi i saj sipas lartësisë.
 *
 * ⚠️  PLAYER-I MINIMIZOHET, NUK MBYLLET.
 *
 *     Një meditim në mes nuk duhet të vdesë nga një shtypje e pakujdesshme.
 *     `minimize()` e lë zërin të vazhdojë dhe nxjerr mini-player-in, pra
 *     shigjeta bëhet "largoje nga sytë", jo "ndaloje".
 *
 * ⚠️  TE RRËNJA MBYLLET, DHE KJO ËSHTË E QËLLIMSHME.
 *
 *     Para mbylljes kalohet një hap i ndërmjetëm: nga çdo skedë tjetër
 *     shkohet te skeda e parë. Pra nga Profili duhen dy shtypje për të dalë,
 *     jo një — sa për të mos ikur pa dashje.
 *
 * ⚠️  DËGJUESI REGJISTROHET NJË HERË TË VETME, DHE KJO U NDREQ MË 10 DHJETOR.
 *
 *     Versioni i parë e kishte `[nav, player]` te varësitë e efektit: çdo
 *     ndërrim skede, çdo fletë e hapur dhe çdo meditim i nisur e shkulte
 *     dëgjuesin dhe e vinte prapë. `App.addListener` kalon nga ura JS↔native
 *     dhe nuk kthehet në të njëjtin çast — pra midis heqjes dhe vendosjes
 *     mbetej një e çarë prej disa milisekondash ku butoni nuk dëgjohej nga
 *     askush, dhe një shtypje pikërisht atëherë e mbyllte aplikacionin.
 *
 *     Tani efekti ka varësi bosh dhe gjendja lexohet nga `gjendja.current`,
 *     e cila rifreskohet te çdo render. Dëgjuesi jeton sa vetë aplikacioni.
 *
 * Dëgjuesi punon vetëm te Android-i; te iOS-i butoni nuk ekziston, dhe te
 * shfletuesi `Capacitor.isNativePlatform()` kthen `false`.
 */
export function useBackButton() {
  const nav = useNavigation();
  const player = usePlayer();

  /* E freskët pas çdo render-i; dëgjuesi lexon prej saj, jo nga mbyllja e tij.
     Shkrimi bëhet te një efekt pa varësi — gjatë render-it nuk lejohet, dhe
     as nuk duhet: butoni shtypet gjithmonë pasi ekrani është vizatuar. */
  const gjendja = useRef({ nav, player });
  useEffect(() => {
    gjendja.current = { nav, player };
  });

  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return;

    let hequr = false;
    let shkeputje = null;

    /** @returns {boolean} `true` nëse u hoq një shtresë, `false` te rrënja. */
    const njeHapPas = () => {
      const { nav, player } = gjendja.current;
      const { overlay } = nav;

      /* Shtresat mbi ekran, nga më e larta te më e ulëta. */
      if (overlay.upsell) return nav.closeUpsell(), true;
      if (overlay.notifications) return nav.closeNotifications(), true;
      if (overlay.privacy) return nav.closePrivacy(), true;
      if (overlay.saved) return nav.closeSaved(), true;
      if (overlay.admin) return nav.closeAdmin(), true;
      if (player.completed) return player.dismissCompletion(), true;
      if (player.active) return player.minimize(), true;
      if (overlay.search) return nav.closeSearch(), true;
      if (nav.meditation) return nav.closeMeditation(), true;
      if (nav.folder) return nav.closeFolder(), true;

      /* Pastaj thellësia brenda skedës. */
      if (nav.category) return nav.closeCategory(), true;
      if (nav.tab === TABS.COMMUNITY && nav.communityView !== "feed") {
        return nav.setCommunityView("feed"), true;
      }

      /* Dhe në fund skeda vetë. */
      if (nav.tab !== DEFAULT_TAB) return nav.goToTab(DEFAULT_TAB), true;

      return false;
    };

    (async () => {
      const { App } = await import("@capacitor/app");
      if (hequr) return;
      const handle = await App.addListener("backButton", () => {
        if (!njeHapPas()) App.exitApp();
      });
      if (hequr) handle.remove();
      else shkeputje = handle;
    })();

    return () => {
      hequr = true;
      shkeputje?.remove();
    };
  }, []);
}
