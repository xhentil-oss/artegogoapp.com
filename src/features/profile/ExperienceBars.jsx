import { useMemo } from "react";
import { T } from "../../theme/tokens.js";
import { sx } from "../../theme/styles.js";
import { SESSION_MOODS } from "../../data/tracking.js";
import { useProgress } from "../../store/ProgressContext.jsx";

/**
 * Përjetimet më të shpeshta gjatë meditimeve.
 *
 * Zëvendëson kartelën e vjetër me katër fjalë dhe kurbë — me kërkesë të
 * klientes, 14 dhjetor 2026. Ajo kartelë pyeste edhe një herë atë që pyetet
 * në fund të çdo meditimi; kjo nuk pyet fare, vetëm numëron përgjigjet që
 * janë dhënë tashmë.
 *
 * ⚠️  BURIMI ËSHTË HISTORIKU, JO NJË NUMËRATOR I VETMUAR.
 *
 *     Numrat dalin nga vetë seancat (`entry.mood`), ndaj nuk kanë si të
 *     shmangen prej tij: po u fshi një seancë, bie edhe shiriti. Një numërator
 *     i veçantë do të vazhdonte të mbante një numër që nuk e mbështet asgjë.
 *
 *     Historiku vjen nga serveri me 200 seancat e fundit. Kjo thuhet poshtë
 *     kartelës, që numrat të mos lexohen si "gjithë jeta".
 */
export function ExperienceBars() {
  const { history } = useProgress();

  const { rows, total } = useMemo(() => {
    const numra = new Map();
    for (const entry of history) {
      if (!entry?.mood) continue;
      numra.set(entry.mood, (numra.get(entry.mood) ?? 0) + 1);
    }

    const gjithsej = [...numra.values()].reduce((a, b) => a + b, 0);

    /* Radha: nga më e shpeshta te më e rralla. Barazimet i ndan radha e
       fjalorit, që dy hapje të njëpasnjëshme të mos i ndërrojnë vendet. */
    const lista = SESSION_MOODS.map((mood, i) => ({
      ...mood,
      count: numra.get(mood.label) ?? 0,
      rend: i,
    })).sort((a, b) => b.count - a.count || a.rend - b.rend);

    return { rows: lista, total: gjithsej };
  }, [history]);

  return (
    <section style={{ ...sx.panel, marginBottom: 16 }}>
      <div style={{ color: T.ink, fontSize: 16, fontWeight: 800, marginBottom: 4 }}>
        Përjetimet më të shpeshta
      </div>
      <div style={{ color: T.sub, fontSize: 13, marginBottom: total ? 18 : 14 }}>
        Si ndihesh zakonisht pas meditimit.
      </div>

      {!total && (
        <div
          style={{
            background: T.bg,
            border: `1px dashed ${T.line}`,
            borderRadius: 14,
            padding: "16px 14px",
            color: T.sub,
            fontSize: 12.5,
            lineHeight: 1.45,
          }}
        >
          Ende asnjë përjetim i shënuar. Në fund të çdo meditimi zgjidh si u ndjeve
          — këtu do të mblidhen me kalimin e ditëve.
        </div>
      )}

      {total > 0 && (
        <>
          {rows.map((mood) => {
            const pct = Math.round((mood.count / total) * 100);
            return (
              <div
                key={mood.label}
                style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 11 }}
              >
                <span style={{ fontSize: 18, width: 22, textAlign: "center", flexShrink: 0 }}>
                  {mood.e}
                </span>

                {/* Emri rri gjithmonë i plotë: pa të, dy shirita me të njëjtën
                    gjatësi nuk dallohen nga njëri-tjetri. */}
                <span
                  style={{
                    width: 96,
                    flexShrink: 0,
                    color: mood.count ? T.ink : T.sub,
                    fontSize: 11.5,
                    fontWeight: 700,
                    lineHeight: 1.2,
                  }}
                >
                  {mood.label}
                </span>

                <div
                  style={{
                    flex: 1,
                    height: 10,
                    borderRadius: 999,
                    background: T.line,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: mood.c,
                      transition: "width .45s ease",
                    }}
                  />
                </div>

                <span
                  style={{
                    minWidth: 40,
                    flexShrink: 0,
                    textAlign: "center",
                    borderRadius: 999,
                    padding: "3px 5px",
                    fontSize: 11,
                    fontWeight: 800,
                    color: mood.count ? mood.c : T.sub,
                    background: mood.count ? `${mood.c}1F` : T.bg,
                  }}
                >
                  {pct}%
                </span>
              </div>
            );
          })}

          <div style={{ color: T.sub, fontSize: 11.5, marginTop: 14 }}>
            Nga {total} {total === 1 ? "seancë e shënuar" : "seanca të shënuara"}.
          </div>
        </>
      )}
    </section>
  );
}
