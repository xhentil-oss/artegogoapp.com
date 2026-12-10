import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { T, radii } from "../../../theme/tokens.js";
import { listIntentions, listMeditations, listSeries } from "../../../services/contentRepository.js";
import { addTo, removeFrom, replaceIn } from "../../../services/adminStore.js";
import { useAdminState } from "../../../hooks/useAdmin.js";
import { nextId } from "../../../lib/id.js";
import { Empty, Field, Panel, PrimaryButton, Select, TextInput } from "../AdminUI.jsx";

/**
 * KRIJIM I SERIVE TË KURUARA — "Meditime të kuruara" te skeda "Programe".
 *
 * Një seri është një listë e radhitur meditimesh që luhen njëra pas tjetrës
 * me një prekje të vetme. Ndryshe nga një program, nuk ka ditë dhe nuk mban
 * progres: është thjesht një seancë e gatshme.
 *
 * ⚠️  RUHEN TITUJT, JO ID-TË — ndryshe nga programet, dhe qëllimisht.
 *     `seriesTracks` te `services/contentRepository.js` i gjen meditimet
 *     sipas titullit, pikërisht siç bën për serinë bazë te `data/catalog.js`.
 *     Po të ruanim id-të e databazës, një rimbushje e katalogut me id të reja
 *     do ta zbrazte serinë pa asnjë shenjë.
 *
 * ⚠️  RUAJTJA ËSHTË LOKALE, në pajisjen e admin-it — njësoj si programet.
 *     Seria e krijuar këtu duket te "Programe" në këtë telefon, jo te
 *     përdoruesit e tjerë. Për atë duhet një tabelë te databaza dhe një rrugë
 *     te `api/`, si te postimet dhe Live.
 */
export function SeriesTab() {
  const admin = useAdminState();
  const [editing, setEditing] = useState(null);

  const mine = admin.series;
  /* Seritë bazë janë ato që mbeten pasi heqim të miat nga lista e plotë —
     `listSeries` i bashkon të dyja, me të miat të parat. */
  const baseCount = Math.max(0, listSeries().length - mine.filter((s) => s.titles.length > 0).length);

  const create = (series) => {
    addTo("series", series);
    setEditing(series.id);
  };

  return (
    <>
      <Panel
        title="Meditime të kuruara"
        note={`${mine.length} të krijuara nga ti · ${baseCount} bazë. Një seri shfaqet te skeda "Programe" sapo të marrë meditimin e parë.`}
      >
        <NewSeriesForm onCreate={create} />
      </Panel>

      {mine.length === 0 && <Empty>Ende asnjë seri e krijuar.</Empty>}

      {mine.map((series) => (
        <SeriesEditor
          key={series.id}
          series={series}
          open={editing === series.id}
          onToggle={() => setEditing(editing === series.id ? null : series.id)}
          onRemove={() => removeFrom("series", series.id)}
        />
      ))}
    </>
  );
}

function NewSeriesForm({ onCreate }) {
  const [title, setTitle] = useState("");
  const [intent, setIntent] = useState(listIntentions()[0].id);

  const ready = title.trim().length > 0;

  const submit = () => {
    if (!ready) return;
    onCreate({
      id: nextId("ser"),
      /* Titulli i serisë shkruhet siç e shtyp klientja — kartela e vizaton me
         shkronjën serif, jo me të mëdha si programet. */
      title: title.trim(),
      intent,
      /* Kapaku zgjidhet më vonë, nga meditimet e vetë serisë: atëherë e dimë
         se figura ekziston vërtet te serveri. Pa të, kartela merr gradientin
         e qëllimit — jo një figurë të thyer. */
      cover: null,
      titles: [],
    });
    setTitle("");
  };

  return (
    <>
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

      <PrimaryButton onClick={submit} disabled={!ready} style={{ width: "100%" }}>
        <Plus size={15} /> Krijo serinë
      </PrimaryButton>
    </>
  );
}

/**
 * Redaktori i një serie — meditimet, radha e tyre dhe kapaku.
 *
 * Radha ka rëndësi: meditimet luhen pikërisht siç janë renditur këtu, ndaj
 * shigjetat lart/poshtë nuk janë zbukurim.
 */
function SeriesEditor({ series, open, onToggle, onRemove }) {
  const meditations = listMeditations();

  /* E njëjta krahasim si te `seriesTracks`: pa hapësira anash, pa dallim
     shkronje të madhe/vogël. */
  const byTitle = new Map(meditations.map((m) => [(m.title ?? "").trim().toLowerCase(), m]));
  const chosen = series.titles.map((t) => byTitle.get(t.trim().toLowerCase()) ?? null);

  const minutes = chosen.reduce((sum, m) => sum + (m?.dur ?? 0), 0);
  const covers = chosen.filter((m) => m?.cover);

  const setTitles = (titles) => replaceIn("series", series.id, { titles });

  const move = (from, to) => {
    if (to < 0 || to >= series.titles.length) return;
    const next = [...series.titles];
    [next[from], next[to]] = [next[to], next[from]];
    setTitles(next);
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
            {series.titles.length === 0
              ? "Pa meditime — ende e pashfaqur"
              : `${series.titles.length} meditime${minutes > 0 ? ` · ${minutes} min` : ""}`}
          </div>
        </button>

        <button
          onClick={onRemove}
          aria-label={`Fshi ${series.title}`}
          className="ag-press"
          style={{ background: "none", border: "none", padding: 6, cursor: "pointer" }}
        >
          <Trash2 size={16} color={T.faint} />
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 12 }}>
          <div style={{ background: T.bg2, borderRadius: radii.md, padding: 10 }}>
            <div style={{ color: T.ink, fontSize: 12.5, fontWeight: 700, marginBottom: 7 }}>
              Meditimet · sipas radhës së luajtjes
            </div>

            {series.titles.map((title, i) => (
              <TrackRow
                key={`${title}-${i}`}
                index={i}
                title={title}
                meditation={chosen[i]}
                first={i === 0}
                last={i === series.titles.length - 1}
                onUp={() => move(i, i - 1)}
                onDown={() => move(i, i + 1)}
                onRemove={() => setTitles(series.titles.filter((_, j) => j !== i))}
              />
            ))}

            <select
              value=""
              onChange={(e) => e.target.value && setTitles([...series.titles, e.target.value])}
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
                .filter((m) => !series.titles.some((t) => t.trim().toLowerCase() === m.title.trim().toLowerCase()))
                .map((m) => (
                  <option key={m.id} value={m.title}>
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
            <Field label="Kapaku" hint={covers.length === 0 ? "shto meditime me kopertinë" : "nga një meditim i serisë"}>
              <Select
                value={series.cover ?? ""}
                onChange={(e) => replaceIn("series", series.id, { cover: e.target.value || null })}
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
 * ⚠️  `meditation` mund të jetë `null`: titulli ruhet si tekst, dhe para se
 *     katalogu të lexohet nga serveri — ose nëse një meditim riemërtohet te
 *     databaza — nuk gjendet dot. Atëherë rreshti e thotë këtë hapur, në vend
 *     që të zhdukej pa gjurmë dhe seria të shkurtohej në heshtje.
 */
function TrackRow({ index, title, meditation, first, last, onUp, onDown, onRemove }) {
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
        {title}
        {meditation ? ` · ${meditation.dur}m` : " · nuk u gjet te katalogu"}
      </span>

      <button onClick={onUp} disabled={first} aria-label={`Ngjit ${title}`} style={arrow}>
        <ChevronUp size={14} color={first ? T.line : T.faint} />
      </button>
      <button onClick={onDown} disabled={last} aria-label={`Zbrit ${title}`} style={arrow}>
        <ChevronDown size={14} color={last ? T.line : T.faint} />
      </button>
      <button
        onClick={onRemove}
        aria-label={`Hiq ${title}`}
        style={{ background: "none", border: "none", color: T.faint, fontSize: 11, cursor: "pointer" }}
      >
        Hiq
      </button>
    </div>
  );
}
