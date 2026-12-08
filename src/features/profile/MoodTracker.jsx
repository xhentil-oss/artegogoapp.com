import { useState } from "react";
import { T } from "../../theme/tokens.js";
import { sx } from "../../theme/styles.js";
import { MOODS, PERIODS } from "../../data/tracking.js";
import { lastDays, lastMonths } from "../../lib/time.js";
import { useProgress } from "../../store/ProgressContext.jsx";
import { SegmentedControl } from "../../components/ui/Controls.jsx";
import { DotChart } from "../../components/ui/Charts.jsx";

/** Gjendja emocionale e ditës + kurbë historike. */
export function MoodTracker() {
  const [period, setPeriod] = useState("week");
  const { moods, moodToday, setMood } = useProgress();

  const points = buildPoints(period, moods);

  return (
    <section style={{ ...sx.panel, marginBottom: 16 }}>
      <div style={{ color: T.ink, fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Si u ndjeve sot?</div>
      <div style={{ color: T.sub, fontSize: 13, marginBottom: 16 }}>Shëno gjendjen tënde çdo ditë</div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 22 }}>
        {MOODS.map((mood) => {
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
                padding: "12px 4px 10px",
                cursor: "pointer",
                transition: "background .2s, border-color .2s",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 5,
              }}
            >
              {/* Pa zbehje: fytyrat rrinë me ngjyrat e veta edhe pa u zgjedhur,
                  dhe zgjedhja shihet nga kufiri e sfondi, jo nga zbehja e
                  tjetrave. */}
              <span style={{ fontSize: 26 }}>{mood.e}</span>
              {/*
                ⚠️  EMRI RRI NËN FYTYRË, I PLOTË.

                    Më parë këtu kishte vetëm emoji-n, dhe njeriu duhej ta
                    merrte me mend se ç'do të thoshte secila. Klientja e
                    kërkoi emrin më 8 dhjetor 2026. "i/e lehtësuar" është më i
                    gjati; `hyphens` dhe `lineHeight` e mbajnë brenda kutisë
                    edhe te ekranet e ngushta, pa e prerë fjalën.
              */}
              <span
                style={{
                  color: selected ? T.ink : T.sub,
                  fontSize: 10.5,
                  fontWeight: selected ? 700 : 600,
                  lineHeight: 1.25,
                  textAlign: "center",
                  hyphens: "auto",
                }}
              >
                {mood.label}
              </span>
            </button>
          );
        })}
      </div>

      <SegmentedControl options={PERIODS} value={period} onChange={setPeriod} style={{ marginBottom: 16 }} />

      {/* `lastDays`/`lastMonths` mbarojnë gjithmonë me çastin e tanishëm, ndaj
          e sotmja është pika e fundit — në të tria periudhat. */}
      <DotChart
        points={points}
        colorFor={moodColor}
        dense={period === "month"}
        labelEvery={period === "month" ? 5 : 1}
        highlight={points.length - 1}
      />
    </section>
  );
}

/** Ngjyra e pikës — mood-i më i afërt me vlerën (mesataret janë dhjetore). */
function moodColor(value) {
  return MOODS.reduce(
    (closest, mood) => (Math.abs(mood.v - value) < Math.abs(closest.v - value) ? mood : closest),
    MOODS[2]
  ).c;
}

function buildPoints(period, moods) {
  if (period === "year") {
    return lastMonths(12).map((month) => {
      const values = Object.entries(moods)
        .filter(([key]) => key.startsWith(month.key))
        .map(([, value]) => value);
      return {
        label: month.initial,
        value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      };
    });
  }

  const days = period === "week" ? 7 : 30;
  return lastDays(days).map((day) => ({
    label: period === "week" ? day.weekday : day.dayOfMonth,
    value: moods[day.key] ?? null,
  }));
}
