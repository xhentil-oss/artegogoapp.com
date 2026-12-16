import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAudioUrl, REASON } from "../services/audio.js";
import { readOffline } from "../services/offlineAudio.js";
import { sfondiMbrohet } from "../services/backgroundAudio.js";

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

/**
 * Sa herë provohet një lidhje e re kur elementi dështon gjatë luajtjes.
 *
 * ⚠️  ISHTE 2, DHE NUK ZEROHEJ KURRË BRENDA NJË MEDITIMI (14 dhjetor 2026).
 *
 *     Pasoja, e raportuar nga përdoruesit: dy ndërprerje të vogla rrjeti —
 *     një ashensor, një tunel — dhe e treta e mbyllte meditimin përfundimisht
 *     me "Nuk u lidhëm me serverin". Tani numëruesi zerohet pas 15 sekondash
 *     luajtjeje të qetë: një rrjet i dobët nuk mblidhet gjithë seancën.
 */
const MAX_RETRIES = 5;

/** Sa shpesh kontrollohet nëse koha po ecën vërtet. */
const ROJA_MS = 3000;

/** Pas kaq kontrollesh pa lëvizje, provohet shtytja e butë; pastaj lidhja e re. */
const NGECJE_SHTYTJE = 2;
const NGECJE_RILIDHJE = 4;

/** Sa kontrolle të mbara duhen që numëruesi i rimarrjeve të zerohet. */
const QETESI_PER_ZERIM = 5;

/**
 * DURIMI KUR LIDHJA E RE NUK MERRET DOT.
 *
 * ⚠️  15 DHJETOR 2026 — "ndalon papritur dhe thotë nuk u lidhëm me serverin".
 *
 *     Rimarrja me pauzë ekzistonte vetëm për gabimin e elementit media. Vetë
 *     kërkesa për lidhjen e re dorëzohej te dështimi i parë, dhe ekrani
 *     shkonte te "Nuk u lidhëm me serverin" me kohën te 0:00. Një tunel,
 *     një kalim nga Wi-Fi te celulari, dhe meditimi mbyllej.
 *
 *     20 prova me pauzë që rritet deri në 15 sekonda japin rreth tre minuta
 *     e gjysmë durim — kohë e mjaftueshme për çdo ndërprerje të zakonshme,
 *     dhe prapë e fundme, që një skedar i munguar vërtet të mos presë pa fund.
 */
const MAX_RILIDHJE = 20;
const PAUZA_MAX_MS = 15000;

/**
 * HAPI TJETËR PËRGATITET PARA SE TË DUHET.
 *
 * ⚠️  16 DHJETOR 2026 — "hapi 2 nuk nisi derisa ndeza ekranin".
 *
 *     Kalimi mes dy hapave ishte një zinxhir pritjesh: `ended` → ndryshim
 *     indeksi → render → kërkesë për lidhjen e nënshkruar → përgjigje → `src`
 *     → `play()`. Në çastin kur hapi i parë mbaron, faqja nuk ka më media
 *     aktive; me ekranin e fikur sistemi e ngrin, dhe kërkesa mbetet pezull.
 *
 *     Tani lidhja e hapit tjetër merret ndërsa luan i tanishmi. Kur vjen
 *     `ended`, i njëjti element merr `src`-në e re dhe `play()` brenda vetë
 *     dëgjuesit — pa asnjë pritje, pa asnjë kërkesë rrjeti në atë çast.
 *
 *     Lidhja vlen të paktën një orë; pas dyzet minutash merret e re, që një
 *     pauzë e gjatë të mos e lërë hapin tjetër me një lidhje të skaduar.
 */
const FRESKIA_MS = 40 * 60 * 1000;
/** Sa shpesh kontrollohet që përgatitja ekziston dhe është e freskët. */
const PERGATITJA_MS = 30000;
/** Sa gjatë vlen një dorëzim i bërë te `ended` derisa ta marrë `load`. */
const DOREZIMI_MS = 5000;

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

/** Liron një burim të përgatitur që nuk u përdor. */
function hidhBurimin(burimi) {
  if (!burimi) return;
  if (burimi.result?.blob) URL.revokeObjectURL(burimi.result.url);
  if (burimi.ngrohesi) {
    burimi.ngrohesi.removeAttribute("src");
    burimi.ngrohesi.load();
  }
}

/**
 * @param {string|null} meditationId meditimi që luhet
 * @param {string|null} nextId meditimi që vjen pas tij te e njëjta seancë
 */
export function useTrackAudio(meditationId, nextId = null) {
  const elRef = useRef(null);
  /** Hapi tjetër, i lexueshëm nga dëgjuesi i `ended`. */
  const nextIdRef = useRef(nextId);
  /** Burimi i përgatitur i hapit tjetër: `{ id, result, at, ngrohesi }`. */
  const gatiRef = useRef(null);
  /** Dorëzimi i bërë te `ended`, që `load` ta njohë: `{ id, result, at }`. */
  const kalimRef = useRef(null);
  /** E vërtetë vetëm gjatë thirrjes së dëgjuesit të `ended` pas një dorëzimi. */
  const neDorezimRef = useRef(false);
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
  /**
   * Sekonda e fundit e luajtur me sukses.
   *
   * ⚠️  NUK MERRET NGA `el.currentTime` NË ÇASTIN E GABIMIT.
   *
   *     Kur elementi dështon rëndë — ose kur rrjeti kthehet pasi ai u zbraz —
   *     `currentTime` është tashmë 0, dhe meditimi do të rinisej nga fillimi.
   *     Prandaj ky mbahet veç, i përditësuar me çdo tik të kohës.
   */
  const pozicioniRef = useRef(0);
  /** Bileta e kërkesës së fundit; përgjigjet e vjetra e humbin garën. */
  const requestRef = useRef(0);
  /**
   * `blob:` URL-ja e kopjes së brendshme, që të lirohet kur ndërron meditimi.
   * Pa këtë, çdo hap i një seance të shkarkuar do të linte pas vetes një
   * skedar të plotë në kujtesë.
   */
  const blobUrlRef = useRef(null);
  /** Sa herë është provuar lidhja e re pas një dështimi rrjeti. */
  const provaLidhjeRef = useRef(0);
  /** Ora e provës së radhës — anulohet sa herë nis një ngarkim i ri. */
  const rilidhjaRef = useRef(null);
  /**
   * Vetë `load`, e mbajtur te një ref.
   *
   * ⚠️  Prova e radhës duhet ta thërrasë `load`-in nga brenda `load`-it, dhe
   *     një `useCallback` nuk e sheh dot vetveten — `react-hooks/immutability`
   *     e ndal me arsye. Ref-i e zgjidh pa e bërë funksionin të varet nga
   *     vetja dhe pa e rikrijuar atë në çdo render.
   */
  const loadRef = useRef(null);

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

    const onTime = () => {
      setCurrentTime(el.currentTime);
      if (el.currentTime > 0) pozicioniRef.current = el.currentTime;
    };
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
      /* Mbaroi — asgjë për të rikthyer; përndryshe një dëgjim i dytë do të
         nisej nga sekonda e fundit. */
      pozicioniRef.current = 0;
      resumeAtRef.current = 0;

      /*
       * ⚠️  DORËZIMI: HAPI TJETËR NIS KËTU, PA ASNJË PRITJE.
       *
       *     Gjithçka më poshtë është sinkrone me qëllim. Çdo `await` do ta
       *     linte faqen pa media aktive për një çast — dhe me ekranin e fikur
       *     ai çast nuk mbaron derisa njeriu ta prekë telefonin.
       *
       *     Motori njoftohet menjëherë pas, dhe e gjen elementin duke luajtur:
       *     `reset` nuk e ndal (shih `neDorezimRef`), dhe `load` e njeh
       *     burimin e vendosur në vend që të kërkojë një të ri.
       */
      const pas = nextIdRef.current;
      const gati = gatiRef.current;
      if (
        pas &&
        gati &&
        gati.id === pas &&
        endedRef.current &&
        Date.now() - gati.at < FRESKIA_MS
      ) {
        gatiRef.current = null;
        if (gati.ngrohesi) {
          gati.ngrohesi.removeAttribute("src");
          gati.ngrohesi.load();
        }
        el.src = meKuadroTePare(gati.result);
        el.load();
        el.play().catch(() => {});
        kalimRef.current = { id: pas, result: gati.result, at: Date.now() };
        neDorezimRef.current = true;
      }

      try {
        endedRef.current?.();
      } finally {
        neDorezimRef.current = false;
      }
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
      clearTimeout(rilidhjaRef.current);
      rilidhjaRef.current = null;
      /* Kopja e brendshme nuk duhet të mbetet në kujtesë pas player-it. */
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      hidhBurimin(gatiRef.current);
      gatiRef.current = null;
      kalimRef.current = null;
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
    /* Një provë e mbetur pezull nuk duhet të mbivendoset mbi këtë ngarkim. */
    clearTimeout(rilidhjaRef.current);
    rilidhjaRef.current = null;

    const kalimi = kalimRef.current;
    kalimRef.current = null;

    /* Kopja e mëparshme lirohet para se të vijë e reja. */
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    if (!id) return;

    /*
     * ⚠️  BURIMI ËSHTË TASHMË TE ELEMENTI DHE PO LUAN.
     *
     *     Dëgjuesi i `ended` e vendosi dhe e nisi vetë (shih «DORËZIMI»). Një
     *     `el.load()` këtu do ta ndalte e do ta kthente në zero — pra do ta
     *     zhbënte pikërisht atë që kalimi i menjëhershëm fitoi.
     *
     *     Gjendja shkruhet në një mikro-detyrë, jo këtu: `load` thirret nga
     *     trupi i një efekti, dhe aty `setState` shkakton render-e në kaskadë.
     */
    if (kalimi && kalimi.id === id && Date.now() - kalimi.at < DOREZIMI_MS) {
      if (kalimi.result.blob) blobUrlRef.current = kalimi.result.url;
      readyRef.current = true;
      provaLidhjeRef.current = 0;
      queueMicrotask(() => {
        if (ticket !== requestRef.current) return;
        const el = elRef.current;
        if (!el) return;
        /* Pas pastrimit të efektit, që e zeron: luajtja është e dëshiruar. */
        wantPlayRef.current = true;
        setDuration(Number.isFinite(el.duration) ? el.duration : 0);
        setCurrentTime(el.currentTime || 0);
        setLoaded({ id, status: "ready", reason: null });
        settledRef.current?.("ready");
      });
      return;
    }
    /* Një dorëzim për një meditim tjetër nuk u përdor: burimi i tij lirohet. */
    if (kalimi?.result?.blob) URL.revokeObjectURL(kalimi.result.url);

    /*
     * Burimi i përgatitur shërben edhe pa `ended` — p.sh. te shigjeta ⏭:
     * lidhja është gati, ndaj nuk kërkohet një e dytë.
     */
    const gati = gatiRef.current;
    const iPergatitur =
      gati && gati.id === id && Date.now() - gati.at < FRESKIA_MS ? gati : null;
    if (iPergatitur) {
      gatiRef.current = null;
      if (iPergatitur.ngrohesi) {
        iPergatitur.ngrohesi.removeAttribute("src");
        iPergatitur.ngrohesi.load();
      }
    }

    /*
     * KOPJA E BRENDSHME E PARA.
     *
     * ⚠️  Rendi nuk është çështje shpejtësie — është i vetmi që punon pa
     *     internet. `fetchAudioUrl` i kërkon serverit një lidhje të
     *     nënshkruar; pa rrjet ajo dështon, dhe një meditim i shkarkuar do të
     *     mbetej i padëgjueshëm pikërisht atëherë kur i duhet përdoruesit.
     */
    const burimi = iPergatitur
      ? Promise.resolve(iPergatitur.result).then((result) => {
          if (result.blob) {
            if (ticket === requestRef.current) blobUrlRef.current = result.url;
            else URL.revokeObjectURL(result.url);
          }
          return result;
        })
      : readOffline(id)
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
        /*
         * ⚠️  NJË DËSHTIM RRJETI NUK E MBYLL MEDITIMIN.
         *
         *     `OFFLINE` do të thotë "kërkesa nuk mbërriti", jo "skedari nuk
         *     ekziston". Dallimi është i gjithi: i pari kalon vetë, i dyti jo.
         *
         *     Gjendja mbetet `loading`, jo `unavailable`. Kështu motori nuk
         *     e nis hapin tjetër, tonet nuk zëvendësojnë skedarin, dhe ekrani
         *     tregon se po punohet në vend të një dështimi. Sekonda ku ishim
         *     ruhet te `resumeAtRef`, që prova e radhës të vazhdojë prej aty
         *     e të mos e kthejë meditimin në fillim.
         *
         *     `settledRef` NUK thirret: asgjë nuk është vendosur ende.
         */
        if (result.reason === REASON.OFFLINE && provaLidhjeRef.current < MAX_RILIDHJE) {
          provaLidhjeRef.current += 1;
          resumeAtRef.current = resumeAtRef.current || pozicioniRef.current || 0;
          setLoaded({ id, status: "loading", reason: null });
          clearTimeout(rilidhjaRef.current);
          rilidhjaRef.current = setTimeout(
            () => loadRef.current?.(id, { autoplay: autoplay || wantPlayRef.current }),
            Math.min(1000 * 2 ** (provaLidhjeRef.current - 1), PAUZA_MAX_MS)
          );
          return;
        }

        setLoaded({ id, status: "unavailable", reason: result.reason });
        settledRef.current?.("unavailable");
        return;
      }

      /* Lidhja erdhi: durimi i grumbulluar harrohet. */
      provaLidhjeRef.current = 0;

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

  /* Ref-i mbushet pas render-it, jo gjatë tij: `react-hooks/purity` e ndal
     shkrimin te një ref brenda trupit, dhe prova e radhës vjen gjithsesi më
     vonë se efekti. */
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    nextIdRef.current = nextId;
  }, [nextId]);

  /*
   * PËRGATITJA E HAPIT TJETËR — shih `FRESKIA_MS`.
   *
   * Nis vetëm pasi hapi i tanishëm është vendosur, që të mos i marrë rrjetin
   * atij që duhet të dëgjohet tani. Kopja e brendshme ka përparësi, si te
   * `load`: një seancë e shkarkuar kalon nga hapi në hap pa prekur rrjetin.
   *
   * ⚠️  EDHE TË DHËNAT, JO VETËM ADRESA. Një element i dytë, i heshtur, e
   *     hap adresën me `preload`: shfletuesi fillon ta shkarkojë skedarin, dhe
   *     kur elementi kryesor merr të njëjtën adresë e gjen fillimin gati.
   *     Vetëm për zërin — një video e dytë në kujtesë do të ishte e rëndë.
   */
  const iVendosur = loaded.id === meditationId && loaded.status === "ready";
  useEffect(() => {
    if (!nextId || !iVendosur) return undefined;

    let anuluar = false;
    let nePune = false;

    const pergatit = () => {
      if (nePune) return;
      const kemi = gatiRef.current;
      if (kemi && kemi.id === nextId && Date.now() - kemi.at < FRESKIA_MS) return;

      nePune = true;
      readOffline(nextId)
        .then((kopja) =>
          kopja
            ? { ok: true, url: kopja.url, kind: kopja.kind, blob: true }
            : fetchAudioUrl(nextId)
        )
        .catch(() => fetchAudioUrl(nextId))
        .then((result) => {
          nePune = false;
          if (anuluar || !result?.ok) {
            if (result?.blob) URL.revokeObjectURL(result.url);
            return;
          }

          let ngrohesi = null;
          if (!result.blob && result.kind !== "video" && typeof Audio === "function") {
            ngrohesi = new Audio();
            ngrohesi.preload = "auto";
            ngrohesi.src = result.url;
          }

          hidhBurimin(gatiRef.current);
          gatiRef.current = { id: nextId, result, at: Date.now(), ngrohesi };
        });
    };

    pergatit();
    /* Riprovon kur rrjeti mungonte, dhe e rifreskon kur lidhja vjetrohet. */
    const ora = setInterval(pergatit, PERGATITJA_MS);

    return () => {
      anuluar = true;
      clearInterval(ora);
    };
  }, [nextId, iVendosur]);

  /* Lidhja kërkohet sapo ndryshon meditimi — jo në momentin e prekjes.
     Kështu, kur përdoruesi shtyp "Luaj", skedari është zakonisht gati, dhe
     te iOS prekja e tij mbetet brenda gjestit. */
  useEffect(() => {
    retriesRef.current = 0;
    provaLidhjeRef.current = 0;
    resumeAtRef.current = 0;
    pozicioniRef.current = 0;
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

    let ora = null;

    const onError = () => {
      if (!meditationId || !readyRef.current) return;
      /* Dorëzimi sapo ndodhi dhe render-i s'ka mbërritur ende: ky dëgjues
         njeh ende meditimin e vjetër, dhe do të ringarkonte atë. Roja e
         ngecjes e kap gabimin sapo hapi i ri të jetë vendosur. */
      if (kalimRef.current && Date.now() - kalimRef.current.at < DOREZIMI_MS) return;
      if (retriesRef.current >= MAX_RETRIES) {
        readyRef.current = false;
        /*
         * ⚠️  ARSYEJA E VËRTETË, JO GJITHMONË "MUNGON".
         *
         *     Më parë këtu shkruhej gjithmonë `MISSING` — "Audio ende nuk
         *     është ngarkuar" — edhe kur i vetmi fajtor ishte rrjeti. Mesazhi
         *     i gënjente të dyja anët: përdoruesi mendonte se meditimi është
         *     bosh, dhe ne kërkonim skedarin që ishte aty.
         */
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;
        setLoaded({
          id: meditationId,
          status: "unavailable",
          reason: offline ? REASON.OFFLINE : REASON.MISSING,
        });
        return;
      }

      const dotePerseritej = !el.paused || wantPlayRef.current;
      retriesRef.current += 1;
      /* `currentTime` mund të jetë zbrazur tashmë nga dështimi — shih
         `pozicioniRef`. */
      resumeAtRef.current = el.currentTime || pozicioniRef.current || 0;

      /*
       * PRITJE E SHKURTËR PARA RIMARRJES, E RRITUR ÇDO HERË.
       *
       * ⚠️  Më parë lidhja e re kërkohej në çast. Kur rrjeti kishte rënë
       *     vërtet, të dyja provat digjeshin brenda një sekonde — pra
       *     "dy rimarrje" ishin në të vërtetë dy e gjysmë sekonda durim,
       *     dhe meditimi mbyllej para se telefoni të rilidhej.
       */
      clearTimeout(ora);
      ora = setTimeout(
        () => load(meditationId, { autoplay: dotePerseritej }),
        Math.min(500 * 2 ** (retriesRef.current - 1), 8000)
      );
    };

    el.addEventListener("error", onError);
    return () => {
      clearTimeout(ora);
      el.removeEventListener("error", onError);
    };
  }, [meditationId, load]);

  /**
   * ROJA E NGECJES — kur koha ndalon pa asnjë gabim.
   *
   * ⚠️  KY ËSHTË DEFEKTI "VAZHDON VETËM PAS SKIP 15".
   *
   *     Kur bufferi zbrazet në një rrjet të dobët, elementi NUK hedh
   *     `error`: hyn në pritje dhe aty mbetet. Asnjë nga rrugët e
   *     mësipërme nuk niset, sepse asgjë nuk ka dështuar zyrtarisht. I vetmi
   *     që e zgjonte ishte përdoruesi, duke shtypur «+15» — sepse një
   *     kërkim e detyron elementin të kërkojë sërish të dhëna.
   *
   *     Tani e bën vetë: përpara një shtytje të butë në të njëjtin vend,
   *     dhe nëse edhe pas saj koha nuk lëviz, një lidhje të re nga po ajo
   *     sekondë. Përdoruesi nuk e sheh — dhe pikërisht ky është qëllimi.
   *
   * ⚠️  VEPRON VETËM KUR ELEMENTI NUK ËSHTË NË PAUZË. Një meditim i ndalur
   *     me dorë nuk duhet të zgjohet nga asnjë roje.
   */
  useEffect(() => {
    if (!meditationId) return undefined;

    let ekohetfundit = -1;
    let ngecje = 0;
    let qetesi = 0;

    const ora = setInterval(() => {
      const el = elRef.current;
      if (!el || el.paused || !readyRef.current) {
        ekohetfundit = -1;
        ngecje = 0;
        qetesi = 0;
        return;
      }

      const tani = el.currentTime;
      if (tani > ekohetfundit + 0.05) {
        ekohetfundit = tani;
        ngecje = 0;
        qetesi += 1;
        /* Luajtje e qetë për një çerek minute: harrohen rimarrjet e vjetra. */
        if (qetesi >= QETESI_PER_ZERIM) {
          retriesRef.current = 0;
          qetesi = 0;
        }
        return;
      }

      qetesi = 0;
      ngecje += 1;

      if (ngecje === NGECJE_SHTYTJE) {
        try {
          el.currentTime = tani + 0.01;
        } catch {
          /* pa metadata — shtytja nuk bëhet dot, pret rilidhja */
        }
        el.play().catch(() => {});
      } else if (ngecje >= NGECJE_RILIDHJE) {
        /*
         * ⚠️  ME EKRANIN E FIKUR, LIDHJA E RE NUK KËRKOHET.
         *
         *     Android-i ia pret rrjetin një aplikacioni në sfond. Një
         *     `load()` atje dështon gati gjithmonë — dhe pikërisht ky
         *     dështim e çonte meditimin te "Nuk u lidhëm me serverin" me
         *     kohën te 0:00 (raportuar më 15 dhjetor 2026).
         *
         *     Shtytja e butë më lart mbetet, sepse ajo nuk e prek rrjetin.
         *     Lidhja e re pret kthimin e ekranit ose të rrjetit, ku
         *     `visibilitychange` dhe `online` e nisin vetë — me pozicionin
         *     e ruajtur, jo nga fillimi.
         */
        /*
         * ⚠️  PËRVEÇSE KUR SHËRBIMI NATIV E MBAN RRJETIN HAPUR (16 dhjetor).
         *
         *     Me `PlaybackService` në punë, sfondi nuk është më i kufizuar:
         *     lidhja e re merret edhe me ekranin e fikur, dhe meditimi
         *     shërohet vetë, pa pritur që njeriu ta ndezë telefonin.
         */
        if (typeof document !== "undefined" && document.hidden && !sfondiMbrohet()) return;
        ngecje = 0;
        resumeAtRef.current = tani || pozicioniRef.current || 0;
        load(meditationId, { autoplay: true });
      }
    }, ROJA_MS);

    return () => clearInterval(ora);
  }, [meditationId, load]);

  /**
   * Kthimi i rrjetit — rilidhje pa prekur asgjë.
   *
   * Pa këtë, kush e humbte lidhjen për një minutë mbetej me ekranin
   * "Nuk u lidhëm me serverin" edhe pasi interneti kthehej, derisa ta mbyllte
   * e ta rihapte meditimin.
   */
  useEffect(() => {
    if (!meditationId) return undefined;

    const kthehet = () => {
      const el = elRef.current;
      if (!el) return;
      if (readyRef.current && !el.error) return;

      retriesRef.current = 0;
      provaLidhjeRef.current = 0;
      resumeAtRef.current = pozicioniRef.current || 0;
      load(meditationId, { autoplay: wantPlayRef.current });
    };

    /*
     * ⚠️  EDHE KTHIMI I EKRANIT, JO VETËM I RRJETIT.
     *
     *     Në sfond roja nuk kërkon lidhje të re — rrjeti atje është i
     *     kufizuar dhe prova do të digjej kot. Pra dikush që e la meditimin
     *     me ekranin e fikur dhe u kthye pas pak do të gjente një meditim të
     *     heshtur, pa asgjë që ta zgjonte: ngjarja `online` nuk vjen, sepse
     *     rrjeti nuk kishte rënë kurrë.
     *
     *     `visibilitychange` e mbulon pikërisht atë: sapo ekrani kthehet,
     *     lidhja kërkohet sërish nga sekonda ku mbeti.
     */
    const neDukje = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      kthehet();
    };

    window.addEventListener("online", kthehet);
    document.addEventListener("visibilitychange", neDukje);
    return () => {
      window.removeEventListener("online", kthehet);
      document.removeEventListener("visibilitychange", neDukje);
    };
  }, [meditationId, load]);

  /**
   * "Luaj".
   *
   * ⚠️  KUR SKEDARI NUK ËSHTË GATI, BUTONI PROVON SËRISH — NUK HESHT.
   *
   *     Më parë këtu kthehej pa bërë asgjë. Pasi rimarrjet mbaroheshin,
   *     shtypja e "Luaj" nuk jepte as zë, as mesazh, as shenjë — defekti
   *     "butoni Play nuk funksionon më". Tani kërkon një lidhje të re nga
   *     sekonda ku mbeti.
   */
  const play = useCallback(() => {
    wantPlayRef.current = true;
    const el = elRef.current;
    if (!el) return;

    if (!readyRef.current) {
      if (!meditationId) return;
      retriesRef.current = 0;
      resumeAtRef.current = pozicioniRef.current || 0;
      load(meditationId, { autoplay: true });
      return;
    }

    el.play().catch(() => setPlaying(false));
  }, [meditationId, load]);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    elRef.current?.pause();
  }, []);

  /** Rikthen kohën në zero dhe ndalon — për kalimin te hapi tjetër. */
  const reset = useCallback(() => {
    pozicioniRef.current = 0;
    resumeAtRef.current = 0;
    /* Hapi tjetër sapo u nis nga dëgjuesi i `ended`: ndalja këtu do ta
       heshtte pikërisht atë që duhet të vazhdojë. */
    if (neDorezimRef.current) {
      setCurrentTime(0);
      return;
    }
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
