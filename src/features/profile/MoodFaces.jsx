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
 * Kartela e vjetër me pesë fytyra — e rikthyer më 14 dhjetor 2026.
 *
 * ⚠️  DY KARTELA, E NJËJTA DITË.
 *
 *     Kjo rri SIPËR `MoodTracker`-it, me kërkesë të klientes: ajo poshtë do
 *     të ndryshohet më vonë. Deri atëherë të dyja shkruajnë te e njëjta
 *     hartë (`STORAGE_KEYS.moods`), ndaj një fytyrë e zgjedhur këtu ndryshon
 *     edhe atë që tregon kartela poshtë, dhe anasjelltas. Kjo nuk është
 *     harresë: dy harta do të thoshin dy përgjigje për të njëjtën ditë, dhe
 *     as grafiku as medaljet nuk do të dinin cilën të besonin.
 */
export function MoodFaces() {
  const [period, setPeriod] = useState("week");
  const { moods, moodToday, setMood } = useProgress();

  const points = buildPoints(period, moods);

  return (
    <section style={{ ...sx.panel, marginBottom: 16 }}>
      <div style={{ color: T.ink, fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Si u ndjeve sot?</div>
      <div style={{ color: T.sub, fontSize: 13, marginBottom: 16 }}>Shëno gjendjen tënde çdo ditë</div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 22 }}>
        {FACE_MOODS.map((mood) => {
          const selected = moodToday === mood.v;
          return (
            <button
              key={mood.v}
              onClick={() => setMood(mood.v)}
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
