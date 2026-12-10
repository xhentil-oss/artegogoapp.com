import { useState } from "react";
import { REASON, REASON_TEXT } from "../../services/audio.js";
import { removeOffline, storeOffline, supportsOffline } from "../../services/offlineAudio.js";
import { useCollections } from "../../store/CollectionsContext.jsx";

/**
 * SHKARKIMI I NJË SEANCE TË PLOTË, BRENDA APLIKACIONIT.
 *
 * ⚠️  Nuk ruan asgjë te dosja "Downloads" e telefonit. Më parë skedari dilte
 *     nga aplikacioni dhe dëgjohej e shpërndahej pa abonim; tani kopja rri te
 *     kujtesa e aplikacionit (`offlineAudio.js`) dhe player-i e lexon prej saj
 *     kur nuk ka internet.
 *
 * ⚠️  I TAKON GJITHË SEANCËS, jo hapit që po luhet. Një krijim me dy hapa i
 *     shkarkuar përgjysmë e linte në mes atë që e dëgjonte pa internet.
 *
 * ⚠️  KY FUNKSION RRI NË NJË VEND TË VETËM me qëllim. E thërret edhe shigjeta
 *     e player-it, edhe kutia "Ruaje këtë meditim?" te fleta e përmbylljes.
 *     Dy kopje do të ndaheshin nga njëra-tjetra te rasti i parë i vështirë —
 *     402-shi i abonimit, ose hapi që dështon në mes.
 *
 * @param tracks  hapat e seancës (vetëm ata me `id`)
 * @param say     tregon një mesazh; `say(null)` e fshin
 * @param openUpsell  hapet kur serveri kthen 402 — ftesë, jo gabim
 */
export function useSequenceDownload(tracks, { say, openUpsell }) {
  const { isDownloaded, toggleDownload } = useCollections();
  const [downloading, setDownloading] = useState(false);

  const downloaded = tracks.length > 0 && tracks.every((item) => isDownloaded(item.id));

  const shkarko = async () => {
    if (tracks.length === 0 || downloading) return false;

    if (!supportsOffline()) {
      say("Kjo pajisje nuk e lejon ruajtjen brenda aplikacionit.");
      return false;
    }

    /*
     * ⚠️  Flitet PARA se të niset, dhe ikona bëhet orë.
     *
     *     Një meditim 9-minutësh është rreth 8MB: me internet celulari kalojnë
     *     dhjetëra sekonda gjatë të cilave asgjë nuk ndryshonte në ekran.
     *     Klientja shtypi dhe pa "asgjë" (16 nëntor 2026) — butoni po punonte,
     *     por heshturazi.
     *
     * ⚠️  Me disa hapa, numri i hapit hyn te mesazhi. Një seancë 20-minutëshe
     *     me tre meditime do të rrinte gjatë te "85%" tri herë rresht, dhe
     *     përdoruesi s'do ta dinte nëse ka ngecur apo po ecën.
     */
    setDownloading(true);

    let result = { ok: true };
    for (let i = 0; i < tracks.length; i += 1) {
      /*
       * ⚠️  Hapat që ndodhen tashmë te pajisja kapërcehen.
       *
       *     Kjo e bën riprovimin të vazhdojë aty ku u ndal — interneti i
       *     këputur te hapi i tretë nuk i rishkarkon dy të parët — dhe e bën
       *     emërtimin e një grumbulli të shkarkuar një veprim pa kosto.
       */
      if (isDownloaded(tracks[i].id)) continue;

      const hapi = tracks.length > 1 ? `Hapi ${i + 1}/${tracks.length} · ` : "";
      say(`${hapi}Po ruhet në aplikacion…`, 600000);

      try {
        result = await storeOffline(tracks[i], (percent, bytes) => {
          const mb = Math.round(bytes / 1048576);
          say(`${hapi}Po ruhet në aplikacion… ${percent}%${mb ? ` (${mb}MB)` : ""}`, 600000);
        });
      } catch (err) {
        /* Asnjë rrugë nuk mbetet e heshtur: edhe një përjashtim i papritur
           shkruhet në ekran, përndryshe butoni duket i prishur pa asnjë shenjë. */
        result = { ok: false, reason: null, detail: String(err?.message ?? err) };
      }

      /*
       * ⚠️  Hapi i ruajtur shënohet VETVETIU, edhe nëse i radhës dështon.
       *
       *     Ndryshe, interneti i këputur te hapi i tretë do t'i hidhte poshtë
       *     dy të parët që ndodhen vërtet te pajisja — dhe riprovimi do t'i
       *     shkarkonte sërish nga e para.
       */
      if (!result.ok) break;
      if (!isDownloaded(tracks[i].id)) toggleDownload(tracks[i].id);
    }
    setDownloading(false);

    if (result.ok) {
      say(
        tracks.length > 1
          ? "Seanca u ruajt e plotë — dëgjohet edhe pa internet"
          : "U ruajt në aplikacion — dëgjohet edhe pa internet"
      );
      return true;
    }
    /* 402 nga serveri nuk është gabim për t'u treguar — është ftesë. */
    if (result.reason === REASON.PREMIUM) {
      say(null);
      openUpsell?.();
      return false;
    }
    say(result.detail ?? REASON_TEXT[result.reason] ?? "Ruajtja nuk u krye.", 5000);
    return false;
  };

  /** Heq nga pajisja çdo hap të seancës dhe e fik flamurin te profili. */
  const hiq = async () => {
    for (const item of tracks) {
      await removeOffline(item.id);
      if (isDownloaded(item.id)) toggleDownload(item.id);
    }
    say("Hequr nga të shkarkuarat");
  };

  return { downloading, downloaded, shkarko, hiq };
}
