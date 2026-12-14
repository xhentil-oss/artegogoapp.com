import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAudioUrl, REASON } from "../services/audio.js";
import { readOffline } from "../services/offlineAudio.js";

/**
 * ═══════════════════════════════════════════════════════════════
 *  LUAJTJA E SKEDARIT TË VËRTETË
 * ═══════════════════════════════════════════════════════════════
 *
 * Drejton një element `<audio>` të vetëm për meditimin e tanishëm.
 *
 * ⚠️  Deri tani player-i luante VETËM tone demo (`useDemoAudio`) dhe mbante
 *     kohën me një timer. Pra `services/audio.js` — ai që merr lidhjen e
 *     nënshkruar — thirrej vetëm nga butoni "Shkarko". Kjo shpjegonte një
 *     sjellje që dukej e pakuptueshme: shkarkimi punonte, luajtja jo.
 *
 * ⚠️  KOHA VJEN NGA SKEDARI, jo nga një timer.
 *
 *     Një timer një-sekondësh devijon: nëse skeda humb fokusin, shfletuesi e
 *     ngadalëson, dhe shiriti do të tregonte 6:00 ndërsa zëri është te 7:20.
 *     `currentTime` e elementit është e vetmja e vërtetë.
 *
 * ⚠️  DËSHTIMI NUK E NDAL PLAYER-IN. Pa skedar (nuk është ngarkuar ende,
 *     kërkon abonim, ose mungon lidhja), `usable` mbetet `false` dhe motori
 *     kthehet te tonet — pra meditimet pa audio vazhdojnë të sillen si më
 *     parë, në vend që të mbeten pa asnjë zë.
 *
 * ⚠️  ÇDO FUNKSION I KTHYER ËSHTË I QËNDRUESHËM (deps bosh).
 *
 *     Thirrësi i fut te varësitë e `useCallback`-ave të vet. Po të
 *     rikrijoheshin në çdo render, `goNext` te motori do të ndryshonte
 *     identitet çdo render, dhe bashkë me të do të rilidhej dëgjuesi i
 *     "ended" e do të rifillonte intervali — pikërisht ajo rrjedhë që u hoq
 *     më 8 shtator 2026. Gjendja e ndryshueshme mbahet te `ref`, dhe jashtë
 *     nxjerrim vetëm vlera të thjeshta.
 *
 * ⚠️  «PO NGARKOHET» RRJEDH, NUK VENDOSET.
 *
 *     `loaded` shkruhet vetëm nga callback-e (përgjigjja e lidhjes, ngjarjet
 *     e elementit) dhe mban ID-në për të cilën vlen. Gjatë render-it,
 *     `loaded.id !== meditationId` do të thotë "po ngarkohet". Kështu asnjë
 *     `setState` nuk thirret te trupi i efektit — përndryshe çdo ndryshim
 *     hapi do të shkaktonte render-e në kaskadë, dhe pamja do të tregonte
 *     për një çast kohëzgjatjen e hapit të mëparshëm.
 */

/** Sa herë provohet një lidhje e re kur elementi dështon gjatë luajtjes. */
const MAX_RETRIES = 2;

const IDLE = { id: null, status: "idle", reason: null };

/**
 * Adresa e figurës me një çast të kërkuar — që kutia të mos rrijë gri.
 *
 * ⚠️  `preload = "auto"` NUK MJAFTON TE WEBVIEW-i I ANDROID-IT.
 *
 *     Skedari shkarkohet dhe kohëzgjatja njihet — te telefoni i klientes
 *     shiriti tregonte 1:51 — por asnjë kuadro nuk pikturohet derisa të
 *     shtypet "Luaj". Pasoja: një drejtkëndësh gri me një trekëndësh në
 *     mes, aty ku duhej të ishte meditimi.
 *
 *     `#t=0.1` e detyron shfletuesin të kërkojë atë çast, dhe kërkimi e
 *     pikturon kuadron. Fragmenti nuk i dërgohet kurrë serverit, ndaj as
 *     adresa e nënshkruar dhe as kopja jashtë linje nuk preken.
 *
 * ⚠️  VETËM PËR FIGURËN. Një mp3 nuk ka çfarë të pikturojë, dhe `#t`
 *     thjesht do t'ia hiqte dhjetëshen e parë të sekondës së zërit.
 */
const meKuadroTePare = (result) =>
  result.kind === "video" && !String(result.url).includes("#")
    ? `${result.url}#t=0.1`
    : result.url;

export function useTrackAudio(meditationId) {
  const elRef = useRef(null);
  /** Përdoruesi shtypi "Luaj" para se lidhja të mbërrinte. */
  const wantPlayRef = useRef(false);
  /** A ka elementi një `src` të vlefshme — që `play` të mos varet nga render-i. */
  const readyRef = useRef(false);
  /** Dëgjuesi i "ended", i vendosur nga motori përmes `onEnded`. */
  const endedRef = useRef(null);
  /** Dëgjuesi i "audioja u vendos", përmes `onSettled`. */
  const settledRef = useRef(null);
  /** Rimarrjet e lidhjes pas një dështimi, që të mos bëhen lak i pafund. */
  const retriesRef = useRef(0);
  /** Ku ishim kur lidhja u prish — koha rikthehet pas rimarrjes. */
  const resumeAtRef = useRef(0);
  /** Bileta e kërkesës së fundit; përgjigjet e vjetra e humbin garën. */
  const requestRef = useRef(0);
  /**
   * `blob:` URL-ja e kopjes së brendshme, që të lirohet kur ndërron meditimi.
   * Pa këtë, çdo hap i një seance të shkarkuar do të linte pas vetes një
   * skedar të plotë në kujtesë.
   */
  const blobUrlRef = useRef(null);

  const [loaded, setLoaded] = useState(IDLE);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  /*
   * Elementi krijohet një herë dhe ripërdoret: një `<audio>` e re për çdo hap
   * do të humbte lejen e luajtjes që dha prekja e përdoruesit — te iOS ajo
   * leje i takon elementit, jo faqes.
   *
   * ⚠️  ËSHTË `<video>`, EDHE PËR MEDITIMET PA FIGURË.
   *
   *     Një `<video>` e luan një mp3 njësoj si `<audio>`; e kundërta nuk vlen.
   *     Me dy elemente — një për zërin, një për figurën — çdo rregull i
   *     mësipërm do të duhej shkruar dy herë: rimarrja e lidhjes së skaduar,
   *     bileta e kërkesës, koha që rrjedh nga skedari. Dhe te iOS leja e
   *     luajtjes i takon elementit: kalimi nga një meditim me zë te një me
   *     figurë do ta humbte atë, pra do të kërkonte një prekje të dytë pa
   *     asnjë arsye të dukshme për përdoruesin.
   *
   *     Kur nuk ka figurë, elementi rri i pavendosur te faqja — dhe një
   *     element media luan edhe pa qenë te DOM-i.
   */
  useEffect(() => {
    const el = document.createElement("video");
    el.preload = "auto";
    /* Pa këtë, iOS e hap videon me ekran të plotë dhe del nga fleta jonë. */
    el.playsInline = true;
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
    elRef.current = el;

    const onTime = () => setCurrentTime(el.currentTime);
    const onMeta = () => {
      setDuration(Number.isFinite(el.duration) ? el.duration : 0);
      /* Rikthimi te vendi ku ishim, pasi lidhja u rimarr. */
      if (resumeAtRef.current > 0) {
        try {
          el.currentTime = resumeAtRef.current;
        } catch {
          /* jashtë intervalit të lejuar — nis nga fillimi */
        }
        resumeAtRef.current = 0;
      }
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      endedRef.current?.();
    };

    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);

    return () => {
      el.pause();
      el.remove();
      el.removeAttribute("src");
      el.load();
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      readyRef.current = false;
      elRef.current = null;
      /* Kopja e brendshme nuk duhet të mbetet në kujtesë pas player-it. */
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  /**
   * Merr një lidhje të nënshkruar dhe e vë te elementi.
   *
   * ⚠️  E ndarë nga efekti sepse thirret edhe nga trajtuesi i gabimit:
   *     lidhja skadon pas një ore, dhe një dëgjim i gjatë ose një kërcim te
   *     një pjesë e pa-shkarkuar do të merrte `410`. Pa këtë, zëri do të
   *     pushonte në mes pa shpjegim.
   *
   *     Këtu shkruhen vetëm `ref`-e; `setState` bëhet brenda callback-ut.
   */
  const load = useCallback((id, { autoplay = false } = {}) => {
    const ticket = ++requestRef.current;
    readyRef.current = false;

    /* Kopja e mëparshme lirohet para se të vijë e reja. */
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    if (!id) return;

    /*
     * KOPJA E BRENDSHME E PARA.
     *
     * ⚠️  Rendi nuk është çështje shpejtësie — është i vetmi që punon pa
     *     internet. `fetchAudioUrl` i kërkon serverit një lidhje të
     *     nënshkruar; pa rrjet ajo dështon, dhe një meditim i shkarkuar do të
     *     mbetej i padëgjueshëm pikërisht atëherë kur i duhet përdoruesit.
     */
    const burimi = readOffline(id)
      .then((kopja) => {
        if (!kopja) return fetchAudioUrl(id);
        blobUrlRef.current = kopja.url;
        return { ok: true, url: kopja.url, kind: kopja.kind };
      })
      .catch(() => fetchAudioUrl(id));

    burimi.then((result) => {
      /* Meditimi ndërroi ndërkohë, ose komponenti u shkëput. */
      if (ticket !== requestRef.current) return;
      const el = elRef.current;
      if (!el) return;

      if (!result.ok) {
        setLoaded({ id, status: "unavailable", reason: result.reason });
        settledRef.current?.("unavailable");
        return;
      }

      el.src = meKuadroTePare(result);
      el.load();
      readyRef.current = true;
      setDuration(0);
      setCurrentTime(0);
      setLoaded({ id, status: "ready", reason: null });
      /*
       * Lajmi shkon te motori si CALLBACK, jo si gjendje për t'u vëzhguar me
       * efekt. Kështu vendimi "vazhdo luajtjen te hapi tjetër" merret pikërisht
       * atje ku ndodh ngjarja, dhe motori nuk ka nevojë të thërrasë `setState`
       * te trupi i një efekti — gjë që `react-hooks/set-state-in-effect` e
       * ndal me arsye: do të shkaktonte render-e në kaskadë çdo hap.
       */
      settledRef.current?.("ready");

      if (autoplay || wantPlayRef.current) {
        el.play().catch(() => {
          /* Shfletuesi e refuzoi luajtjen pa prekje të drejtpërdrejtë. Nuk
             raportohet si mungesë skedari — skedari është aty; thjesht duhet
             një prekje e dytë. */
          setPlaying(false);
        });
      }
    });
  }, []);

  /* Lidhja kërkohet sapo ndryshon meditimi — jo në momentin e prekjes.
     Kështu, kur përdoruesi shtyp "Luaj", skedari është zakonisht gati, dhe
     te iOS prekja e tij mbetet brenda gjestit. */
  useEffect(() => {
    retriesRef.current = 0;
    resumeAtRef.current = 0;
    load(meditationId);

    /*
     * Një "Luaj" i mbetur pezull nuk duhet të zgjojë hapin tjetër.
     *
     * Përgjigjet në fluturim NUK anulohen këtu me dorë: `load` rrit biletën
     * në fillim të vet, ndaj një përgjigje e vjetër e humbet garën vetë. Kur
     * komponenti shkëputet, elementi është `null` — dhe cleanup-i i tij
     * rrjedh i pari, sepse efekti i tij është deklaruar më lart.
     */
    return () => {
      wantPlayRef.current = false;
    };
  }, [meditationId, load]);

  /*
   * Gabimi i elementit: lidhje e skaduar, rrjet i prishur, ose një pjesë që
   * shfletuesi provoi të marrë pas kërcimit. Provohet një lidhje e re nga po
   * ai vend — dhe vetëm dy herë, që një skedar që mungon vërtet të mos
   * kthehet në lak kërkesash.
   */
  useEffect(() => {
    const el = elRef.current;
    if (!el) return undefined;

    const onError = () => {
      if (!meditationId || !readyRef.current) return;
      if (retriesRef.current >= MAX_RETRIES) {
        readyRef.current = false;
        setLoaded({ id: meditationId, status: "unavailable", reason: REASON.MISSING });
        return;
      }
      retriesRef.current += 1;
      resumeAtRef.current = el.currentTime || 0;
      load(meditationId, { autoplay: !el.paused });
    };

    el.addEventListener("error", onError);
    return () => el.removeEventListener("error", onError);
  }, [meditationId, load]);

  const play = useCallback(() => {
    wantPlayRef.current = true;
    const el = elRef.current;
    if (!el || !readyRef.current) return;
    el.play().catch(() => setPlaying(false));
  }, []);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    elRef.current?.pause();
  }, []);

  /** Rikthen kohën në zero dhe ndalon — për kalimin te hapi tjetër. */
  const reset = useCallback(() => {
    wantPlayRef.current = false;
    const el = elRef.current;
    if (!el) return;
    el.pause();
    try {
      el.currentTime = 0;
    } catch {
      /* pa metadata ende, `currentTime` nuk shkruhet dot */
    }
    setCurrentTime(0);
  }, []);

  const seekBy = useCallback((deltaSeconds) => {
    const el = elRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const next = Math.min(Math.max(el.currentTime + deltaSeconds, 0), el.duration);
    el.currentTime = next;
    setCurrentTime(next);
  }, []);

  /**
   * Kërcim te një sekondë e caktuar — jo me hap, por aty ku tregon gishti.
   *
   * ⚠️  `Number.isFinite(el.duration)` është kushti që nuk hiqet. Derisa të
   *     vijnë metadata-t, `duration` është `NaN`; shkrimi i `currentTime`
   *     atëherë hedh `InvalidStateError` dhe luajtësi ngec. Prandaj një prekje
   *     mbi shirit para se skedari të hapet thjesht nuk bën gjë — më mirë pa
   *     përgjigje se e prishur.
   *
   * ⚠️  `setCurrentTime` thirret menjëherë, pa pritur `timeupdate`. Shfletuesi
   *     e dërgon atë ngjarje rreth katër herë në sekondë; pa këtë rresht,
   *     shiriti do të kthehej për një çast aty ku ishte dhe do të dukej sikur
   *     kërcimi dështoi.
   */
  const seekTo = useCallback((seconds) => {
    const el = elRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const next = Math.min(Math.max(seconds, 0), el.duration);
    el.currentTime = next;
    setCurrentTime(next);
  }, []);

  /**
   * Vendos dëgjuesin për fundin e skedarit.
   *
   * Mban një `ref` në vend që t'i shtojë një dëgjues elementit: kështu
   * funksioni mbetet i qëndrueshëm dhe nuk varet nga cikli i jetës i
   * elementit, ndaj një ndryshim i `goNext` nuk e prek fare `<audio>`.
   */
  const onEnded = useCallback((handler) => {
    endedRef.current = handler;
    return () => {
      if (endedRef.current === handler) endedRef.current = null;
    };
  }, []);

  /**
   * Vendos dëgjuesin për çastin kur audioja e një meditimi vendoset —
   * `"ready"` ose `"unavailable"`.
   *
   * Motori e përdor për të vazhduar luajtjen te hapi tjetër: aty vendos nëse
   * nis skedari apo nisin tonet.
   */
  const onSettled = useCallback((handler) => {
    settledRef.current = handler;
    return () => {
      if (settledRef.current === handler) settledRef.current = null;
    };
  }, []);

  /*
   * Gjendja e nxjerrjes, e rrjedhur — shih shënimin lart. `loaded` i një
   * meditimi tjetër nuk vlen për këtë, ndaj lexohet si "po ngarkohet".
   */
  const settled = loaded.id === meditationId;
  const status = !meditationId ? "unavailable" : settled ? loaded.status : "loading";
  const reason = !meditationId ? REASON.LOCAL : settled ? loaded.reason : null;

  /**
   * Fut figurën te kutia e dhënë dhe kthen funksionin që e shkëput.
   *
   * Thirret nga një EFEKT te player-i, jo nga `ref={...}`. Një shigjetë te
   * `ref` do të ndryshonte identitet çdo render, React-i do ta thërriste
   * sërish me `null` e pastaj me kutinë — dhe heqja e një `<video>` nga faqja
   * e ndal luajtjen. Katër herë në sekondë, sa herë përditësohet koha.
   *
   * Elementi ekziston kur kjo thirret: efektet e këtij hook-u janë regjistruar
   * para atyre të player-it, ndaj rrjedhin para tyre.
   */
  const attachVideo = useCallback((node) => {
    const el = elRef.current;
    if (!el || !node) return undefined;
    node.appendChild(el);
    return () => el.remove();
  }, []);

  return {
    usable: status === "ready",
    status,
    reason,
    attachVideo,
    duration,
    currentTime,
    playing,
    play,
    pause,
    reset,
    seekBy,
    seekTo,
    onEnded,
    onSettled,
  };
}
