import { useState } from "react";
import { T } from "../../theme/tokens.js";
import { sx } from "../../theme/styles.js";
import { FACE_MOODS, PERIODS } from "../../data/tracking.js";
import { useProgress } from "../../store/ProgressContext.jsx";
import { SegmentedControl } from "../../components/ui/Controls.jsx";
import { DotChart } from "../../components/ui/Charts.jsx";
import { buildPoints, ngjyraSipas } from "./moodPoints.js";

const ngjyra = ngjyraSipas(FACE_MOODS);

/**
 * Kartela me pesë fytyra — e rikthyer më 14 dhjetor 2026.
 *
 * ⚠️  FUNKSION MË VETE, JO KOPJE E KARTELËS POSHTË.
 *
 *     Klientja e tha shkoqur: "kto te dyja skan lidhje me njera tjetren".
 *     Ndaj kjo shkruan te `STORAGE_KEYS.faces`, kurse pyetja e fundit të
 *     meditimit te `STORAGE_KEYS.moods`. Zgjedhja këtu nuk prek asgjë poshtë
 *     në faqe dhe nuk prek përgjigjen që jepet pas seancës.
 *
 *     Që më 16 dhjetor 2026 kjo hartë ruhet te serveri (`face_moods`,
 *     migrimi 135), që të dalë njësoj te çdo pajisje dhe pas riinstalimit.
 */
export function MoodFaces() {
  const [period, setPeriod] = useState("week");
  const { faces, faceToday, setFace } = useProgress();

  const points = buildPoints(period, faces);

  return (
    <section style={{ ...sx.panel, marginBottom: 16 }}>
      <div style={{ color: T.ink, fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Si u ndjeve sot?</div>
      <div style={{ color: T.sub, fontSize: 13, marginBottom: 16 }}>Shëno gjendjen tënde çdo ditë</div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 22 }}>
        {FACE_MOODS.map((mood) => {
          const selected = faceToday === mood.v;
          return (
            <button
              key={mood.v}
              onClick={() => setFace(mood.v)}
              className="ag-press"
              style={{
                flex: 1,
                background: selected ? `${mood.c}22` : T.bg,
                border: `2px solid ${selected ? mood.c : T.line}`,
                borderRadius: 16,
                padding: "12px 4px",
                cursor: "pointer",
                transition: "background .2s, border-color .2s",
              }}
            >
              <span style={{ fontSize: 28 }}>{mood.e}</span>
            </button>
          );
        })}
      </div>

      <SegmentedControl options={PERIODS} value={period} onChange={setPeriod} style={{ marginBottom: 16 }} />

      <DotChart
        points={points}
        colorFor={ngjyra}
        dense={period === "month"}
        labelEvery={period === "month" ? 5 : 1}
        highlight={points.length - 1}
      />
    </section>
  );
}
