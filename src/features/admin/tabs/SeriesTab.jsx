import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Plus, Trash2 } from "lucide-react";
import { T, radii } from "../../../theme/tokens.js";
import { sx } from "../../../theme/styles.js";
import { listIntentions, listMeditations } from "../../../services/contentRepository.js";
import {
  createSeries,
  deleteSeries,
  fetchSeriesAdmin,
  setSeriesItems,
  updateSeries,
} from "../../../services/adminApi.js";
import { Empty, Field, Panel, PrimaryButton, Select, TextInput } from "../AdminUI.jsx";

/**
 * SERITË E KURUARA (seksioni 11) — "Meditime të kuruara" te skeda "Programe".
 *
 * Një seri është një listë e radhitur meditimesh që luhen me një prekje të
 * vetme. Ndryshe nga një program, nuk ka ditë dhe nuk mban progres: është
 * thjesht një seancë e gatshme.
 *
 * ⚠️  SHKRUAN TE DATABAZA, JO TE `localStorage`.
 *
 *     Programet ruhen ende lokalisht, pra i sheh vetëm shfletuesi që i
 *     shkroi. Seritë jo: ato janë përmbajtje redaksionale për përdoruesit,
 *     dhe një seri që e sheh vetëm admini nuk ka kuptim. Shkojnë te
 *     `curated_series` dhe shfaqen te të gjithë pa AAB të ri.
 *
 * ⚠️  Zërat ruhen me ID meditimi. Titujt ndryshojnë te databaza; id-ja jo —
 *     dhe një meditim i riemërtuar nuk duhet ta zbrazë serinë në heshtje.
 */
export function SeriesTab() {
  const [series, setSeries] = useState([]);
  const [duke, setDuke] = useState(true);
  const [gabimi, setGabimi] = useState(null);
  const [hapur, setHapur] = useState(null);

  const [title, setTitle] = useState("");
  const [intent, setIntent] = useState(listIntentions()[0].id);

  const lexo = useCallback(async () => {
    const result = await fetchSeriesAdmin();
    setDuke(false);
    if (result.ok) {
      setSeries(result.items);
      setGabimi(null);
    } else setGabimi(result.error);
  }, []);

  /* Asnjë `setState` sinkron brenda efektit — `duke` nis i vërtetë dhe fiket
     kur përgjigjja mbërrin. I njëjti model si te `LiveTab`. */
  useEffect(() => {
    let cancelled = false;
    fetchSeriesAdmin().then((result) => {
      if (cancelled) return;
      setDuke(false);
      if (result.ok) setSeries(result.items);
      else setGabimi(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = title.trim().length > 0;

  const krijo = async () => {
    if (!ready) return;
    const result = await createSeries({ title: title.trim(), intent });
    if (!result.ok) return setGabimi(result.error);

    setTitle("");
    setGabimi(null);
    /* Hapet menjëherë: një seri pa meditime nuk shfaqet te përdoruesit, ndaj
       hapi i dytë është pjesë e të njëjtës punë, jo një veprim i veçantë. */
    setHapur(result.series?.id ?? null);
    lexo();
  };

  /*
   * Ruajtja e zërave është OPTIMISTE.
   *
   * ⚠️  Shigjetat lart/poshtë shtypen disa herë rresht. Po të pritej përgjigjja
   *     e serverit para çdo rivizatimi, rreshti do të kërcente me vonesë dhe
   *     shtypja e dytë do të nisej nga rendi i vjetër. Ekrani ndryshon
   *     menjëherë; nëse serveri e refuzon, lista rilexohet dhe gabimi del.
   */
  const ruajZerat = async (id, items) => {
    setSeries((prev) => prev.map((s) => (s.id === id ? { ...s, items } : s)));
    const result = await setSeriesItems(id, items);
    if (!result.ok) {
      setGabimi(result.error);
      lexo();
    } else setGabimi(null);
  };

  const ruajKapakun = async (id, coverUrl) => {
    const result = await updateSeries(id, { coverUrl });
    if (!result.ok) return setGabimi(result.error);
    setGabimi(null);
    lexo();
  };

  const fshi = async (id) => {
    const result = await deleteSeries(id);
    if (!result.ok) return setGabimi(result.error);
    lexo();
  };

  return (
    <>
      <Panel
        title="Seri e re"
        note='Shfaqet te skeda "Programe" → "Meditime të kuruara", për të gjithë përdoruesit — sapo të marrë meditimin e parë.'
      >
        <Field label="Titulli">
          <TextInput
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="p.sh. Meditim për mëngjes"
            aria-label="Titulli i serisë"
          />
        </Field>

        <Field label="Qëllimi" hint="ngjyra e kartelës">
          <Select
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            options={listIntentions()}
            aria-label="Qëllimi i serisë"
          />
        </Field>

        <PrimaryButton onClick={krijo} disabled={!ready} style={{ width: "100%" }}>
          <Plus size={15} /> Krijo serinë
        </PrimaryButton>
      </Panel>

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

      {duke && series.length === 0 && (
        <div style={{ ...sx.center, padding: 20 }}>
          <Loader2 size={18} color={T.faint} className="ag-spin" />
        </div>
      )}

      {!duke && series.length === 0 && <Empty>Ende asnjë seri e krijuar.</Empty>}

      {series.map((s) => (
        <SeriesEditor
          key={s.id}
          series={s}
          open={hapur === s.id}
          onToggle={() => setHapur(hapur === s.id ? null : s.id)}
          onItems={(items) => ruajZerat(s.id, items)}
          onCover={(url) => ruajKapakun(s.id, url)}
          onRemove={() => fshi(s.id)}
        />
      ))}
    </>
  );
}

/**
 * Redaktori i një serie — meditimet, radha e tyre dhe kapaku.
 *
 * Radha ka rëndësi: meditimet luhen pikërisht siç janë renditur këtu, ndaj
 * shigjetat lart/poshtë nuk janë zbukurim.
 */
function SeriesEditor({ series, open, onToggle, onItems, onCover, onRemove }) {
  const meditations = listMeditations();
  /*
   * Fshirja në dy hapa, si te `LiveTab`: koshi rri ngjitur me veprimet e
   * tjera dhe gishti nuk e ka luksin e miut. Pyetja rri aty ku është butoni
   * — `window.confirm` te telefoni duket si njoftim i huaj — dhe tërhiqet
   * vetë, që një prekje e rastësishme të mos e lërë të ngarkuar.
   */
  const [pyet, setPyet] = useState(false);

  const ids = series.items ?? [];
  const byId = new Map(meditations.map((m) => [m.id, m]));
  const chosen = ids.map((id) => byId.get(id) ?? null);

  const minutes = chosen.reduce((sum, m) => sum + (m?.dur ?? 0), 0);
  const covers = chosen.filter((m) => m?.cover);

  const move = (from, to) => {
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    [next[from], next[to]] = [next[to], next[from]];
    onItems(next);
  };

  const kerkoFshirjen = () => {
    if (!pyet) {
      setPyet(true);
      setTimeout(() => setPyet(false), 4000);
      return;
    }
    onRemove();
  };

  return (
    <section
      style={{
        background: T.bg,
        border: `1px solid ${T.line}`,
        borderRadius: radii.lg,
        padding: 13,
        marginBottom: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button
          onClick={onToggle}
          aria-expanded={open}
          style={{
            flex: 1,
            background: "none",
            border: "none",
            padding: 0,
            textAlign: "left",
            cursor: "pointer",
          }}
        >
          <div style={{ color: T.ink, fontSize: 14, fontWeight: 800 }}>{series.title}</div>
          <div style={{ color: T.sub, fontSize: 12, marginTop: 2 }}>
            {ids.length === 0
              ? "Pa meditime — ende e pashfaqur"
              : `${ids.length} meditime${minutes > 0 ? ` · ${minutes} min` : ""}`}
          </div>
        </button>

        <button
          onClick={kerkoFshirjen}
          aria-label={pyet ? `Konfirmo fshirjen — ${series.title}` : `Fshi ${series.title}`}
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
      </div>

      {open && (
        <div style={{ marginTop: 12 }}>
          <div style={{ background: T.bg2, borderRadius: radii.md, padding: 10 }}>
            <div style={{ color: T.ink, fontSize: 12.5, fontWeight: 700, marginBottom: 7 }}>
              Meditimet · sipas radhës së luajtjes
            </div>

            {ids.map((id, i) => (
              <TrackRow
                key={`${id}-${i}`}
                index={i}
                meditation={chosen[i]}
                first={i === 0}
                last={i === ids.length - 1}
                onUp={() => move(i, i - 1)}
                onDown={() => move(i, i + 1)}
                onRemove={() => onItems(ids.filter((_, j) => j !== i))}
              />
            ))}

            <select
              value=""
              onChange={(e) => e.target.value && onItems([...ids, e.target.value])}
              aria-label={`Shto meditim te ${series.title}`}
              style={{
                width: "100%",
                boxSizing: "border-box",
                background: T.bg,
                border: `1px dashed ${T.line}`,
                borderRadius: radii.sm,
                padding: "8px 10px",
                color: T.sub,
                fontSize: 16,
                fontFamily: "inherit",
                cursor: "pointer",
              }}
            >
              <option value="">+ Shto meditim…</option>
              {meditations
                .filter((m) => !ids.includes(m.id))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.subTheme})
                  </option>
                ))}
            </select>
          </div>

          {/*
           * Kapaku merret nga një meditim i vetë serisë — kështu figura
           * ekziston me siguri te serveri. Një fushë teksti e lirë do të
           * lejonte një rrugë të gabuar, dhe kartela do të dilte bosh.
           */}
          <div style={{ marginTop: 10 }}>
            <Field
              label="Kapaku"
              hint={covers.length === 0 ? "shto meditime me kopertinë" : "nga një meditim i serisë"}
            >
              <Select
                value={series.cover_url ?? ""}
                onChange={(e) => onCover(e.target.value || null)}
                placeholder="Pa kapak — gradienti i qëllimit"
                options={covers.map((m) => ({ id: m.cover, label: m.title }))}
                disabled={covers.length === 0}
                aria-label={`Kapaku i ${series.title}`}
              />
            </Field>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Një meditim i serisë.
 *
 * ⚠️  `meditation` mund të jetë `null`: ruhet id-ja, dhe para se katalogu të
 *     lexohet nga serveri ajo nuk gjendet dot. Atëherë rreshti e thotë këtë
 *     hapur, në vend që të zhdukej pa gjurmë dhe seria të dukej më e shkurtër
 *     se ç'është vërtet.
 */
function TrackRow({ index, meditation, first, last, onUp, onDown, onRemove }) {
  const arrow = {
    background: "none",
    border: "none",
    padding: 2,
    cursor: "pointer",
    lineHeight: 0,
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 5 }}>
      <span style={{ color: T.faint, fontSize: 11.5, fontWeight: 700, width: 16, flexShrink: 0 }}>
        {index + 1}.
      </span>

      <span style={{ flex: 1, minWidth: 0, color: meditation ? T.sub : T.faint, fontSize: 12.5 }}>
        {meditation ? `${meditation.title} · ${meditation.dur}m` : "Meditim i panjohur te katalogu"}
      </span>

      <button onClick={onUp} disabled={first} aria-label={`Ngjit zërin ${index + 1}`} style={arrow}>
        <ChevronUp size={14} color={first ? T.line : T.faint} />
      </button>
      <button onClick={onDown} disabled={last} aria-label={`Zbrit zërin ${index + 1}`} style={arrow}>
        <ChevronDown size={14} color={last ? T.line : T.faint} />
      </button>
      <button
        onClick={onRemove}
        aria-label={`Hiq zërin ${index + 1}`}
        style={{ background: "none", border: "none", color: T.faint, fontSize: 11, cursor: "pointer" }}
      >
        Hiq
      </button>
    </div>
  );
}
