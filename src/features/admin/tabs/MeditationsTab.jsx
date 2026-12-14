import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Loader2,
  Music,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Video as VideoIcon,
} from "lucide-react";
import { T, radii } from "../../../theme/tokens.js";
import { sx } from "../../../theme/styles.js";
import {
  audioStatus,
  createMeditation,
  deleteMeditation,
  fetchMeditationsAdmin,
  fetchTaxonomy,
  setMeditationPublished,
  updateMeditation,
  uploadMeditationAudio,
  uploadMeditationVideo,
  uploadMeditationCover,
} from "../../../services/adminApi.js";
import { mediaUrl } from "../../../services/api.js";
import { CATEGORY_BY_SLUG, TECHNIQUE_BY_SLUG } from "../../../services/taxonomy.js";
import {
  Empty,
  Field,
  GhostButton,
  Panel,
  PrimaryButton,
  Select,
  TextArea,
  TextInput,
} from "../AdminUI.jsx";

/**
 * ═══════════════════════════════════════════════════════════════
 *  MEDITIMET — krijimi i plotë nga paneli (10 dhjetor 2026)
 * ═══════════════════════════════════════════════════════════════
 *
 * Kërkesë e klientes: meditimet e skedës "Meditime" t'i shtojë vetë — audio,
 * kopertina, përshkrimi, teknika dhe kategoria — pa skedarë SQL, pa FTP dhe
 * pa një version të ri te dyqanet.
 *
 * ⚠️  TEKNIKA DHE KATEGORIA ZGJIDHEN, NUK SHKRUHEN.
 *
 *     Të dyja listat vijnë nga databaza (`/admin/taxonomy`) sepse id-të e
 *     tyre janë UUID-e, të ndryshme për çdo instalim. Por ka edhe një arsye
 *     më të fortë: aplikacioni i njeh teknikat e kategoritë me slug-un e tyre
 *     (`services/taxonomy.js`), dhe një slug i panjohur do ta linte meditimin
 *     jashtë çdo folderi — i shtuar me sukses dhe i padukshëm askund.
 *
 * ⚠️  AUDIOJA NGARKOHET E PARA, AUTOMATIKISHT.
 *
 *     Skedari shkon te serveri sapo zgjidhet, jo kur shtypet "Ruaj": një
 *     meditim 9-minutësh është ~9MB dhe me internet celulari do të dukej
 *     sikur butoni "Ruaj" ngeci. Kështu shiriti i ngarkimit shihet aty ku
 *     pritet, dhe "Ruaj" mbetet i menjëhershëm.
 */
export function MeditationsTab() {
  const [items, setItems] = useState([]);
  const [duke, setDuke] = useState(true);
  const [gabimi, setGabimi] = useState(null);
  const [taxonomy, setTaxonomy] = useState({ techniques: [], categories: [] });
  const [gjendja, setGjendja] = useState(null);
  /* A e njeh databaza kolonën `source`? Pa të, lista vjen e plotë dhe
     fshirja është e mbyllur — shih 127_burimi_meditimeve.sql. */
  const [burimi, setBurimi] = useState(true);
  /* `null` = asnjë formë e hapur; "new" = krijim; një id = redaktim. */
  const [hapur, setHapur] = useState(null);

  const lexo = useCallback(async () => {
    const result = await fetchMeditationsAdmin({ mine: true, limit: 200 });
    setDuke(false);
    if (result.ok) {
      setItems(result.items);
      setBurimi(result.sourceReady);
      setGabimi(null);
    } else setGabimi(result.error);
  }, []);

  /*
   * ⚠️  Asnjë `setState` sinkron brenda efektit — gjendja vendoset vetëm pas
   *     `await`-it, si te `LiveTab`. Tri kërkesat nisen bashkë: lista,
   *     taksonomia dhe gjendja e ngarkimit nuk varen nga njëra-tjetra.
   */
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchMeditationsAdmin({ mine: true, limit: 200 }),
      fetchTaxonomy(),
      audioStatus(),
    ]).then(([lista, taks, gjend]) => {
      if (cancelled) return;
      setDuke(false);
      if (lista.ok) {
        setItems(lista.items);
        setBurimi(lista.sourceReady);
      } else setGabimi(lista.error);
      if (taks.ok) setTaxonomy(njohura(taks));
      setGjendja(gjend);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ruaj = async (vlerat, id) => {
    const result = id
      ? await updateMeditation(id, vlerat)
      : await createMeditation(vlerat);
    if (!result.ok) {
      setGabimi(result.error);
      return false;
    }
    setGabimi(null);
    setHapur(null);
    await lexo();
    return true;
  };

  const ndrysho = async (id, on) => {
    const result = await setMeditationPublished(id, on);
    if (!result.ok) return setGabimi(result.error);
    setGabimi(null);
    lexo();
  };

  const fshi = async (id) => {
    const result = await deleteMeditation(id);
    if (!result.ok) return setGabimi(result.error);
    lexo();
  };

  return (
    <>
      {gjendja && (!gjendja.ready || gjendja.coverReady === false) && (
        <div
          style={{
            display: "flex",
            gap: 9,
            alignItems: "flex-start",
            background: T.bg2,
            border: `1px solid ${T.line}`,
            borderRadius: radii.md,
            padding: "11px 12px",
            marginBottom: 14,
          }}
        >
          <AlertTriangle size={14} color={T.gold} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ color: T.sub, fontSize: 11.5, lineHeight: 1.55 }}>
            {!gjendja.ready
              ? `Ngarkimi i audios nuk është gati: ${gjendja.reason}`
              : `Ngarkimi i kopertinave nuk është gati: ${gjendja.coverReason}`}
          </span>
        </div>
      )}

      {hapur === "new" ? (
        <Panel
          title="Meditim i ri"
          note="Teksti, kopertina dhe media. Një skedar — audio OSE video — duhet ngarkuar para se meditimi të ruhet."
        >
          <MeditationForm
            taxonomy={taxonomy}
            maxMB={gjendja?.maxMB}
            videoMaxMB={gjendja?.videoMaxMB}
            onSave={(vlerat) => ruaj(vlerat, null)}
            onCancel={() => setHapur(null)}
          />
        </Panel>
      ) : (
        <PrimaryButton
          onClick={() => setHapur("new")}
          style={{ width: "100%", marginBottom: 14 }}
        >
          <Plus size={15} /> Shto meditim
        </PrimaryButton>
      )}

      {gabimi && (
        <div
          style={{
            background: "#FDECEF",
            border: `1px solid ${T.live}`,
            borderRadius: radii.md,
            padding: "10px 12px",
            marginBottom: 14,
            color: T.ink,
            fontSize: 12.5,
          }}
        >
          {gabimi}
        </div>
      )}

      <Panel
        title={burimi ? "Meditimet e mia" : "Të gjitha meditimet"}
        note={
          duke
            ? "Duke lexuar…"
            : burimi
              ? `${items.length} të shtuara nga paneli · të importit nuk preken këtu`
              : `${items.length} gjithsej · hape 127_burimi_meditimeve.sql te phpMyAdmin që lista të ndahet`
        }
      >
        {duke && items.length === 0 && (
          <div style={{ ...sx.center, padding: 20 }}>
            <Loader2 size={18} color={T.faint} className="ag-spin" />
          </div>
        )}

        {!duke && items.length === 0 && <Empty>Ende asnjë meditim i shtuar nga paneli.</Empty>}

        {items.map((item) => (
          <MeditationRow
            key={item.id}
            item={item}
            taxonomy={taxonomy}
            maxMB={gjendja?.maxMB}
            videoMaxMB={gjendja?.videoMaxMB}
            fshihet={burimi}
            hapur={hapur === item.id}
            onOpen={() => setHapur(hapur === item.id ? null : item.id)}
            onSave={(vlerat) => ruaj(vlerat, item.id)}
            onPublish={(on) => ndrysho(item.id, on)}
            onDelete={() => fshi(item.id)}
          />
        ))}
      </Panel>
    </>
  );
}

/**
 * Mban vetëm teknikat dhe kategoritë që aplikacioni di t'i vendosë.
 *
 * ⚠️  Ura mes serverit dhe ekraneve është `services/taxonomy.js`: një slug që
 *     nuk gjendet aty kthehet si `null` te `toItem`, dhe meditimi mbetet pa
 *     folder — i ruajtur me sukses dhe i padukshëm kudo. Më mirë të mos dalë
 *     fare te lista e zgjedhjes sesa të zhduket pas ruajtjes.
 */
function njohura({ techniques, categories }) {
  return {
    techniques: techniques.filter((t) => TECHNIQUE_BY_SLUG[t.slug]),
    categories: categories.filter((c) => CATEGORY_BY_SLUG[c.slug]),
  };
}

/** Një rresht i listës, me formën e redaktimit që hapet poshtë tij. */
function MeditationRow({
  item,
  taxonomy,
  maxMB,
  fshihet,
  hapur,
  onOpen,
  onSave,
  onPublish,
  onDelete,
}) {
  /* Fshirja në dy hapa, si te `LiveTab` — por këtu kushton më shumë: rreshti
     fshihet bashkë me seancat e dëgjuara dhe të preferuarat e njerëzve. */
  const [pyet, setPyet] = useState(false);
  const kerkoFshirjen = () => {
    if (!pyet) {
      setPyet(true);
      setTimeout(() => setPyet(false), 4000);
      return;
    }
    onDelete();
  };

  const botuar = Boolean(item.published_at);

  return (
    <div style={{ padding: "12px 0", borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
        {item.cover_url ? (
          <img
            /* `mediaUrl` i jep rrugës strehën e serverit: te aplikacioni nativ
               rrënja është pakoja, ku kopertina e sapongarkuar nuk ndodhet. */
            src={mediaUrl(item.cover_url, item.updated_at ?? null)}
            alt=""
            style={{ width: 40, height: 40, borderRadius: radii.md, objectFit: "cover", flexShrink: 0 }}
          />
        ) : (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: radii.md,
              background: T.bg,
              border: `1px solid ${T.line}`,
              ...sx.center,
              flexShrink: 0,
            }}
          >
            {item.has_video ? (
              <VideoIcon size={16} color={T.faint} />
            ) : (
              <Music size={16} color={T.faint} />
            )}
          </div>
        )}

        <div style={sx.flexText}>
          <div style={{ color: T.ink, fontSize: 13.5, fontWeight: 700, ...sx.truncate }}>
            {item.title}
          </div>
          <div style={{ color: T.faint, fontSize: 11.5, marginTop: 2, ...sx.truncate }}>
            {[
              item.technique_name,
              item.category_name,
              kohezgjatja(item.duration_sec),
              /* Ritmi ditor duket pa u hapur forma — ndryshe duhej hapur
                 secili meditim për të kujtuar ku ishte vendosur. */
              SLLOTET.filter((x) => item.slots?.includes(x.id))
                .map((x) => x.label)
                .join(" + ") || null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>

        <button
          onClick={() => onPublish(!botuar)}
          role="switch"
          aria-checked={botuar}
          aria-label={`Botuar — ${item.title}`}
          disabled={!item.has_audio && !item.has_video && !botuar}
          className="ag-press"
          style={{
            background: botuar ? T.ink : T.bg,
            color: botuar ? "#fff" : T.sub,
            border: `1px solid ${botuar ? T.ink : T.line}`,
            borderRadius: radii.pill,
            padding: "6px 12px",
            cursor: !item.has_audio && !item.has_video && !botuar ? "not-allowed" : "pointer",
            fontSize: 11.5,
            fontWeight: 800,
            flexShrink: 0,
            opacity: !item.has_audio && !item.has_video && !botuar ? 0.5 : 1,
          }}
        >
          {botuar ? "NË APP" : "Publiko"}
        </button>

        <button
          onClick={onOpen}
          aria-label={`Ndrysho ${item.title}`}
          className="ag-press"
          style={{ ...sx.bareButton, padding: 6, cursor: "pointer", flexShrink: 0 }}
        >
          <Pencil size={15} color={hapur ? T.ink : T.faint} />
        </button>

        {/* Pa kolonen `source` serveri e refuzon fshirjen; butoni nuk del. */}
        {fshihet && (
        <button
          onClick={kerkoFshirjen}
          aria-label={pyet ? `Konfirmo fshirjen — ${item.title}` : `Fshi ${item.title}`}
          className="ag-press"
          style={{
            background: pyet ? T.live : "none",
            color: "#fff",
            border: "none",
            borderRadius: radii.pill,
            padding: pyet ? "6px 11px" : 6,
            cursor: "pointer",
            fontSize: 11.5,
            fontWeight: 800,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            gap: 5,
          }}
        >
          <Trash2 size={15} color={pyet ? "#fff" : T.faint} />
          {pyet && "Fshije"}
        </button>
        )}
      </div>

      {!item.has_audio && (
        <div style={{ color: T.gold, fontSize: 11.5, marginTop: 7 }}>
          Pa audio — ngarkoje që të publikohet.
        </div>
      )}

      {hapur && (
        <div style={{ marginTop: 12 }}>
          <MeditationForm
            item={item}
            taxonomy={taxonomy}
            maxMB={maxMB}
            onSave={onSave}
            onCancel={onOpen}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Forma e një meditimi — e njëjta te krijimi dhe te redaktimi.
 *
 * ⚠️  Një formë, jo dy. Fushat janë trembëdhjetë; dy kopje do të ndaheshin nga
 *     njëra-tjetra te e para që shtohet, dhe redaktimi do të mbetej pa të.
 */
function MeditationForm({ item = null, taxonomy, maxMB, videoMaxMB, onSave, onCancel }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [benefits, setBenefits] = useState(item?.benefits ?? "");
  const [techniqueId, setTechniqueId] = useState(item?.technique_id ?? "");
  const [categoryId, setCategoryId] = useState(item?.category_id ?? "");
  const [subgroup, setSubgroup] = useState(item?.subgroup ?? "");
  const [narrator, setNarrator] = useState(item?.narrator ?? "Arte Gogo");
  const [coverUrl, setCoverUrl] = useState(item?.cover_url ?? "");
  const [audioPath, setAudioPath] = useState(item?.audio_path ?? "");
  const [videoPath, setVideoPath] = useState(item?.video_path ?? "");
  const [slots, setSlots] = useState(() =>
    Array.isArray(item?.slots) ? item.slots : []
  );
  /* Praktikat dhe kategoritë SHTESË — kryesorja rri te `techniqueId` /
     `categoryId` dhe nuk përsëritet kurrë këtu. */
  const [extraTechniques, setExtraTechniques] = useState(() =>
    Array.isArray(item?.extra_technique_ids) ? item.extra_technique_ids : []
  );
  const [extraCategories, setExtraCategories] = useState(() =>
    Array.isArray(item?.extra_category_ids) ? item.extra_category_ids : []
  );
  const [durationSec, setDurationSec] = useState(item?.duration_sec ?? 0);
  const [isPremium, setIsPremium] = useState(item ? Boolean(item.is_premium) : true);
  const [publish, setPublish] = useState(item ? Boolean(item.published_at) : true);

  const [duke, setDuke] = useState(null);
  const [gabimi, setGabimi] = useState(null);
  const [ruhet, setRuhet] = useState(false);

  const audioInput = useRef(null);
  const videoInput = useRef(null);
  const coverInput = useRef(null);

  /*
   * Dosja e audios vendoset nga praktika e zgjedhur.
   *
   * ⚠️  Prandaj "Praktika" rri MBI "Audio" te kjo formë, dhe butoni i
   *     ngarkimit rri i fikur derisa ajo të zgjidhet. Serveri e di dosjen
   *     para se ta shkruajë skedarin; po t'i linim të dyja të lira, audioja
   *     do të duhej zhvendosur pas ngarkimit — dhe një zhvendosje e
   *     dështuar lë një skedar 9MB pa pronar te dosja e gabuar.
   */
  const slugu = taxonomy.techniques.find((t) => t.id === techniqueId)?.slug ?? null;

  const zgjidhAudion = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setGabimi(null);
    /*
     * Kohëzgjatja lexohet NGA SKEDARI, para ngarkimit.
     *
     * ⚠️  Pa të, admini do ta shkruante me dorë — dhe lista do të tregonte
     *     "9 min" për një skedar 11-minutësh, pa asnjë mënyrë ta vërente
     *     derisa dikush ta dëgjonte deri në fund.
     */
    const sekonda = await audioDuration(file);
    if (sekonda) setDurationSec(sekonda);

    setDuke("audio");
    const result = await uploadMeditationAudio(file, slugu);
    setDuke(null);
    if (!result.ok) return setGabimi(result.error);
    setAudioPath(result.path);
  };

  /*
   * MEDITIMI ME FIGURË.
   *
   * ⚠️  Videoja e ka zërin brenda vetes, ndaj audioja nuk është më e
   *     detyrueshme: serveri e vendos `audio_url` te i njëjti skedar, dhe
   *     `/audio/:id` i jep përparësi videos që të mos dëgjohen të dyja.
   *
   * ⚠️  Vetëm mp4 dhe webm. Një `.mov` nga iPhone-i duhet konvertuar i pari —
   *     përndryshe ngarkohet dhe nuk luan kurrë.
   */
  const zgjidhVideon = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setGabimi(null);
    /* E njëjta lexuese si te audioja: elementi `<audio>` e lexon kohëzgjatjen
       edhe nga një mp4, pa e hapur figurën. */
    const sekonda = await audioDuration(file);
    if (sekonda) setDurationSec(sekonda);

    setDuke("video");
    const result = await uploadMeditationVideo(file, slugu);
    setDuke(null);
    if (!result.ok) return setGabimi(result.error);
    setVideoPath(result.path);
  };

  const zgjidhKopertinen = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setGabimi(null);
    setDuke("cover");
    const result = await uploadMeditationCover(file);
    setDuke(null);
    if (!result.ok) return setGabimi(result.error);
    setCoverUrl(result.url);
  };

  /*
   * NJË SKEDAR ËSHTË I DETYRUESHËM KËTU — audio OSE video — edhe pse serveri
   * e pranon një meditim pa asnjërin.
   *
   * ⚠️  Lista e këtij tabi i njeh meditimet e veta nga rruga e audios
   *     (`panel/…`). Një rresht pa audio do të ruhej me sukses dhe do të
   *     zhdukej nga ekrani që sapo e krijoi — mes 241 vendmbajtësve të
   *     importit, që gjithashtu rrinë pa skedar. Serveri mbetet tolerant
   *     sepse redaktimi duhet të vazhdojë të punojë; forma, jo.
   */
  const gati =
    title.trim().length > 0 && durationSec > 0 && Boolean(audioPath || videoPath) && !duke;

  const dergo = async () => {
    if (!gati) return;
    setRuhet(true);
    const ok = await onSave({
      title: title.trim(),
      description: description.trim(),
      benefits: benefits.trim(),
      techniqueId: techniqueId || null,
      categoryId: categoryId || null,
      /* Kryesorja hiqet nga shtesat edhe këtu, jo vetëm te serveri: ndryshe
         pullat do të dukeshin dy herë të zgjedhura pas ruajtjes. */
      extraTechniqueIds: extraTechniques.filter((id) => id !== techniqueId),
      extraCategoryIds: extraCategories.filter((id) => id !== categoryId),
      subgroup: subgroup.trim(),
      narrator: narrator.trim(),
      coverUrl: coverUrl.trim(),
      audioPath: audioPath.trim(),
      videoPath: videoPath.trim(),
      slots,
      durationSec,
      isPremium,
      /* Te redaktimi botimi ndryshohet me çelësin e rreshtit, jo këtu: një
         formë që e fik botimin pa e thënë do ta zhdukte meditimin nga
         aplikacioni si efekt anësor i një ndreqjeje teksti. */
      ...(item ? {} : { publish: publish && Boolean(audioPath || videoPath) }),
    });
    setRuhet(false);
    if (ok === false) return;
  };

  return (
    <div>
      <Field label="Titulli">
        <TextInput
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="p.sh. Qetëso mendjen para gjumit"
          aria-label="Titulli i meditimit"
        />
      </Field>

      <Field label="Përshkrimi" hint="shfaqet te fleta e meditimit">
        <TextArea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Për çfarë shërben ky meditim…"
          aria-label="Përshkrimi"
        />
      </Field>

      <Field label="Përfitimet" hint="një për rresht">
        <TextArea
          value={benefits}
          onChange={(e) => setBenefits(e.target.value)}
          placeholder={"Gjumë më i thellë\nMendje e qetë"}
          aria-label="Përfitimet"
          style={{ minHeight: 70 }}
        />
      </Field>

      <Field label="Praktika" hint="kryesorja — folderi te «Eksploro praktikat»">
        <Select
          value={techniqueId}
          onChange={(e) => setTechniqueId(e.target.value)}
          options={taxonomy.techniques.map((t) => ({ id: t.id, label: t.name }))}
          placeholder="Zgjidh praktikën…"
          aria-label="Praktika"
        />
      </Field>

      <Etiketa
        label="Shfaqet edhe te këto praktika"
        hint="opsionale — meditimi del te secila dosje e zgjedhur"
        options={taxonomy.techniques}
        kryesorja={techniqueId}
        zgjedhur={extraTechniques}
        onToggle={setExtraTechniques}
      />

      <Field label="Kategoria" hint="kryesorja — ngjyra dhe ritmi ditor">
        <Select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          options={taxonomy.categories.map((c) => ({ id: c.id, label: c.name }))}
          placeholder="Zgjidh kategorinë…"
          aria-label="Kategoria"
        />
      </Field>

      <Etiketa
        label="Shfaqet edhe te këto kategori"
        hint="opsionale — meditimi del te secila dosje e zgjedhur"
        options={taxonomy.categories}
        kryesorja={categoryId}
        zgjedhur={extraCategories}
        onToggle={setExtraCategories}
      />

      <Field label="Nën-grupi" hint="nën-dosja brenda praktikës, e lirë">
        <TextInput
          value={subgroup}
          onChange={(e) => setSubgroup(e.target.value)}
          placeholder="p.sh. Gjumi"
          aria-label="Nën-grupi"
        />
      </Field>

      <Field label="Zëri">
        <TextInput
          value={narrator}
          onChange={(e) => setNarrator(e.target.value)}
          aria-label="Zëri i meditimit"
        />
      </Field>

      {/* ─── audio ─── */}
      <input
        ref={audioInput}
        type="file"
        accept="audio/*"
        onChange={zgjidhAudion}
        aria-label="Zgjidh audion"
        style={{ display: "none" }}
      />
      <Field
        label="Audio"
        hint={
          slugu
            ? `shkon te meditime/${slugu}/${maxMB ? ` · deri ${maxMB}MB` : ""}`
            : "zgjidh praktikën e para"
        }
      >
        <GhostButton
          onClick={() => audioInput.current?.click()}
          disabled={duke === "audio" || !slugu}
          style={{
            width: "100%",
            padding: "13px 14px",
            opacity: slugu ? 1 : 0.55,
            cursor: slugu ? "pointer" : "not-allowed",
          }}
        >
          {duke === "audio" ? (
            <>
              <Loader2 size={15} className="ag-spin" /> Po ngarkohet…
            </>
          ) : audioPath ? (
            <>
              <Check size={15} color={T.ink} /> Audio e ngarkuar — ndërroje
            </>
          ) : (
            <>
              <Upload size={15} /> Ngarko audion
            </>
          )}
        </GhostButton>
        {audioPath && (
          <div style={{ color: T.faint, fontSize: 11, marginTop: 6, ...sx.truncate }}>
            {audioPath} · {kohezgjatja(durationSec)}
          </div>
        )}
      </Field>

      {/* ─── video (opsionale) ─── */}
      <input
        ref={videoInput}
        type="file"
        accept="video/mp4,video/webm"
        onChange={zgjidhVideon}
        aria-label="Zgjidh videon"
        style={{ display: "none" }}
      />
      <Field
        label="Video"
        hint={
          slugu
            ? `mp4 ose webm — meditim me figurë, pa audio më vete${
                videoMaxMB ? ` · deri ${videoMaxMB}MB` : ""
              }`
            : "zgjidh praktikën e para"
        }
      >
        <GhostButton
          onClick={() => videoInput.current?.click()}
          disabled={duke === "video" || !slugu}
          style={{
            width: "100%",
            padding: "13px 14px",
            opacity: slugu ? 1 : 0.55,
            cursor: slugu ? "pointer" : "not-allowed",
          }}
        >
          {duke === "video" ? (
            <>
              <Loader2 size={15} className="ag-spin" /> Po ngarkohet…
            </>
          ) : videoPath ? (
            <>
              <Check size={15} color={T.ink} /> Video e ngarkuar — ndërroje
            </>
          ) : (
            <>
              <VideoIcon size={15} /> Ngarko videon
            </>
          )}
        </GhostButton>
        {videoPath && (
          <div style={{ color: T.faint, fontSize: 11, marginTop: 6, ...sx.truncate }}>
            {videoPath} · {kohezgjatja(durationSec)}
          </div>
        )}
      </Field>

      {/* ─── kopertina ─── */}
      <input
        ref={coverInput}
        type="file"
        accept="image/*"
        onChange={zgjidhKopertinen}
        aria-label="Zgjidh kopertinën"
        style={{ display: "none" }}
      />
      <Field label="Kopertina" hint="jpg, png, webp">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {coverUrl && (
            <img
              src={coverUrl}
              alt=""
              style={{ width: 52, height: 52, borderRadius: radii.md, objectFit: "cover", flexShrink: 0 }}
            />
          )}
          <GhostButton
            onClick={() => coverInput.current?.click()}
            disabled={duke === "cover"}
            style={{ flex: 1, padding: "13px 14px" }}
          >
            {duke === "cover" ? (
              <>
                <Loader2 size={15} className="ag-spin" /> Po ngarkohet…
              </>
            ) : (
              <>
                <ImageIcon size={15} /> {coverUrl ? "Ndërro kopertinën" : "Ngarko kopertinën"}
              </>
            )}
          </GhostButton>
        </div>
      </Field>

      <Field label="Kohëzgjatja" hint="sekonda — lexohet nga skedari">
        <TextInput
          value={String(durationSec || "")}
          onChange={(e) => setDurationSec(Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0))}
          inputMode="numeric"
          aria-label="Kohëzgjatja në sekonda"
        />
      </Field>

      {/* ─── ritmi ditor ─── */}
      <Field label="Ritmi ditor" hint="ku shfaqet si praktikë e ditës — mund edhe asnjë, mund edhe të tria">
        <div style={{ display: "flex", gap: 8 }}>
          {SLLOTET.map((sllot) => {
            const zgjedhur = slots.includes(sllot.id);
            return (
              <button
                key={sllot.id}
                type="button"
                onClick={() =>
                  setSlots((e) =>
                    e.includes(sllot.id) ? e.filter((x) => x !== sllot.id) : [...e, sllot.id]
                  )
                }
                aria-pressed={zgjedhur}
                className="ag-press"
                style={{
                  flex: 1,
                  padding: "11px 8px",
                  borderRadius: radii.md,
                  border: `1px solid ${zgjedhur ? T.ink : T.line}`,
                  background: zgjedhur ? T.ink : T.bg,
                  color: zgjedhur ? "#fff" : T.sub,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {sllot.label}
              </button>
            );
          })}
        </div>
        <div style={{ color: T.faint, fontSize: 11, marginTop: 6 }}>
          {slots.length === 0
            ? "Asnjë — nuk hyn te ritmi ditor."
            : `Hyn i fundit te radha: ${SLLOTET.filter((x) => slots.includes(x.id))
                .map((x) => x.label.toLowerCase())
                .join(", ")}.`}
        </div>
      </Field>

      <Kuti
        label="Kërkon abonim"
        note="Hiqe vetëm nëse ky meditim duhet të dëgjohet falas nga të gjithë."
        checked={isPremium}
        onChange={setIsPremium}
      />

      {!item && (
        <Kuti
          label="Publiko menjëherë"
          note="Shfaqet menjëherë te biblioteka, te kërkimi dhe te folderi i praktikës."
          checked={publish}
          onChange={setPublish}
        />
      )}

      {gabimi && (
        <div style={{ color: T.live, fontSize: 12, marginBottom: 10, lineHeight: 1.5 }}>{gabimi}</div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <PrimaryButton onClick={dergo} disabled={!gati || ruhet} style={{ flex: 1 }}>
          {ruhet ? <Loader2 size={15} className="ag-spin" /> : <Check size={15} />}
          {item ? "Ruaj ndryshimet" : "Ruaj meditimin"}
        </PrimaryButton>
        <GhostButton onClick={onCancel}>Anulo</GhostButton>
      </div>
    </div>
  );
}

/** Kuti zgjedhjeje me shpjegim — `Field` nuk e mban dot një `checkbox`. */
function Kuti({ label, note, checked, onChange }) {
  return (
    <label
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        background: T.bg,
        border: `1px solid ${T.line}`,
        borderRadius: radii.md,
        padding: "11px 12px",
        marginBottom: 12,
        cursor: "pointer",
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ width: 17, height: 17, marginTop: 1, flexShrink: 0, accentColor: T.ink }}
      />
      <span style={sx.flexText}>
        <span style={{ display: "block", color: T.ink, fontSize: 12.5, fontWeight: 700 }}>{label}</span>
        <span style={{ display: "block", color: T.faint, fontSize: 11.5, marginTop: 2, lineHeight: 1.5 }}>
          {note}
        </span>
      </span>
    </label>
  );
}

/**
 * PULLA PËR ÇDO ETIKETË SHTESË.
 *
 * ⚠️  Kryesorja shfaqet e para, e shuar dhe e pashtypshme, me shenjën
 *     «kryesore». Ndryshe admini do ta shtypte atë duke menduar se e shton,
 *     dhe asgjë nuk do të ndryshonte — serveri e përjashton gjithmonë nga
 *     shtesat, sepse një etiketë e ruajtur dy herë do të mbetej e varrosur
 *     te dosja e vjetër ditën që kryesorja ndryshon.
 *
 * ⚠️  Lista e plotë, jo një kërkim: teknikat janë 13 dhe kategoritë 18 —
 *     një fushë kërkimi mbi 18 zëra është më shumë punë se sytë.
 */
function Etiketa({ label, hint, options, kryesorja, zgjedhur, onToggle }) {
  return (
    <Field label={label} hint={hint}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {options.map((opt) => {
          const eKryesorja = opt.id === kryesorja;
          const aktive = !eKryesorja && zgjedhur.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              disabled={eKryesorja}
              onClick={() =>
                onToggle((e) =>
                  e.includes(opt.id) ? e.filter((x) => x !== opt.id) : [...e, opt.id]
                )
              }
              aria-pressed={aktive}
              className={eKryesorja ? undefined : "ag-press"}
              style={{
                padding: "7px 11px",
                borderRadius: radii.pill,
                border: `1px solid ${aktive ? T.ink : T.line}`,
                background: aktive ? T.ink : T.bg,
                color: aktive ? "#fff" : eKryesorja ? T.faint : T.sub,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: eKryesorja ? "default" : "pointer",
                opacity: eKryesorja ? 0.6 : 1,
              }}
            >
              {opt.name}
              {eKryesorja ? " · kryesore" : ""}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

/**
 * TRE PJESËT E DITËS.
 *
 * ⚠️  `id` duhet të jetë saktësisht vlera e `notification_pools.slot` te
 *     databaza (`morning` · `noon` · `evening`). Serveri i refuzon të tjerat
 *     në heshtje, ndaj një shtyp i gabuar këtu do të dukej si një prekje që
 *     nuk ruhet kurrë.
 */
const SLLOTET = [
  { id: "morning", label: "Mëngjes" },
  { id: "noon", label: "Drekë" },
  { id: "evening", label: "Darkë" },
];

/** Lexon kohëzgjatjen nga vetë skedari, pa e ngarkuar askund. */
function audioDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (value) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.addEventListener("loadedmetadata", () =>
      done(Number.isFinite(audio.duration) ? Math.round(audio.duration) : null)
    );
    /* Formate që shfletuesi nuk i lexon dot nuk duhet ta bllokojnë ngarkimin —
       kohëzgjatja atëherë shkruhet me dorë. */
    audio.addEventListener("error", () => done(null));
    audio.src = url;
  });
}

const kohezgjatja = (sekonda) =>
  sekonda > 0 ? `${Math.floor(sekonda / 60)}:${String(sekonda % 60).padStart(2, "0")}` : "—";
