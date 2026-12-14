import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Download, Loader2 } from "lucide-react";
import { T, fonts, onDark, radii } from "../../theme/tokens.js";
import { sx } from "../../theme/styles.js";
import { immersiveBackdrop } from "../../theme/gradients.js";
import { FLUID, padTop, padBottom } from "../../theme/responsive.js";
import { SESSION_MOODS } from "../../data/tracking.js";
import { intentMeta } from "../../domain/intent.js";
import { totalMinutes } from "../../domain/sequence.js";
import { useSession } from "../../store/SessionContext.jsx";
import { usePlayer } from "../../store/PlayerContext.jsx";
import { useProgress } from "../../store/ProgressContext.jsx";
import { useCollections } from "../../store/CollectionsContext.jsx";
import { useNavigation } from "../../store/NavigationContext.jsx";
import { useBodyScrollLock } from "../../hooks/useBodyScrollLock.js";
import { tingulliFitores } from "../../lib/sfx.js";
import { StatRow } from "../../components/ui/Charts.jsx";
import { useSequenceDownload } from "./useSequenceDownload.js";

const CONFETTI_COUNT = 14;

/** Ekrani i përmbylljes: statistika, zgjedhje gjendjeje, konfeti. */
export function CompletionSheet({ sequence }) {
  const { name } = useSession();
  const { dismissCompletion, completedSource } = usePlayer();
  /* Seanca regjistrohet te `complete()` përpara se kjo fletë të dalë, ndaj
     streak-u këtu e përfshin edhe ditën e sotme. */
  const { streak } = useProgress();
  const { saveSession } = useCollections();
  const [mood, setMood] = useState(null);
  useBodyScrollLock();

  /*
   * Tingulli i arritjes, një herë kur hapet fleta.
   *
   * ⚠️  Roja me `ref` nuk është zbukurim: nën `StrictMode` React-i i thërret
   *     efektet dy herë gjatë zhvillimit, dhe fanfara do të binte dyfish mbi
   *     vetveten — e dëgjueshme si jehonë e shëmtuar.
   *
   * ⚠️  Konteksti i zërit është hapur më parë, te `play()`. Këtu nuk ka asnjë
   *     prekje përdoruesi, ndaj një `AudioContext` i krijuar tani do të mbetej
   *     i heshtur te iPhone-i.
   */
  const rane = useRef(false);
  useEffect(() => {
    if (rane.current) return;
    rane.current = true;
    tingulliFitores();
  }, []);

  const meta = intentMeta(sequence[0]?.intent ?? "calm");
  const confetti = buildConfetti(meta.g);

  return (
    <div
      className="ag-fullscreen"
      style={{
        zIndex: 65,
        background: immersiveBackdrop(meta.g, "30%"),
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: `${padTop(28)} 28px ${padBottom(28)}`,
        overflowY: "auto",
        WebkitOverflowScrolling: "touch",
      }}
    >
      <div style={{ ...sx.absoluteFill, overflow: "hidden", pointerEvents: "none" }}>
        {confetti.map((piece, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              top: 60,
              left: piece.left,
              width: piece.size,
              height: piece.size,
              borderRadius: 2,
              background: piece.color,
              animation: `confettiFall ${piece.duration}s ${piece.delay}s ease-in both`,
              opacity: 0,
            }}
          />
        ))}
      </div>

      {/*
        ⚠️  `margin: auto` NË VEND TË `justifyContent: center`.

            Me nëntë gjendje, përmbajtja e kalon ekranin te telefonat e vegjël.
            Një flë kolone me `justify-content: center` që rrëshqet e PRET
            kreun: rrëshqitja nuk shkon dot mbi pikën zero, dhe unaza me
            "Urime" mbetet e padukshme. `margin: auto` e qendron njësoj kur
            ka vend, dhe e lëshon qendrimin kur s'ka.
      */}
      <div
        className="ag-page"
        style={{ width: "100%", maxWidth: 420, margin: "auto 0", textAlign: "center", position: "relative" }}
      >
        <div
          style={{
            width: FLUID.completionRing,
            aspectRatio: "1 / 1",
            margin: "0 auto 28px",
            borderRadius: "50%",
            background: `conic-gradient(from 0deg, ${meta.g[0]}, ${T.gold}, ${meta.g[1]}, ${meta.g[0]})`,
            padding: 4,
            animation: "scaleIn .6s cubic-bezier(.2,1.2,.3,1) both",
            boxShadow: `0 0 50px ${meta.g[0]}88`,
          }}
        >
          <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: "rgba(10,6,20,0.5)", ...sx.center }}>
            <Check size={56} color="#fff" strokeWidth={2.5} />
          </div>
        </div>

        <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 13, letterSpacing: 3, marginBottom: 8 }}>
          SEANCA U KRYE
        </div>
        <h2
          style={{
            color: "#fff",
            fontSize: "clamp(23px, 7.5vw, 30px)",
            fontWeight: 700,
            margin: "0 0 10px",
            /* moment i veçantë — serif sipas specifikimit */
            fontFamily: fonts.display,
          }}
        >
          Urime, {name}
        </h2>
        <p style={{ color: onDark.secondary, fontSize: 15, lineHeight: 1.6, margin: "0 0 28px" }}>
          Sapo plotësove edhe një hap drejt koherencës zemër-tru. Mbaje këtë ndjesi me vete.
        </p>

        <div style={{ marginBottom: 28 }}>
          <StatRow
            onDark
            stats={[
              { value: `+${totalMinutes(sequence)}`, label: "MINUTA" },
              { value: sequence.length, label: "HAPA" },
              { value: streak, label: "DITË RRESHT" },
            ]}
          />
        </div>

        {/*
          ⚠️  DY KUSHTE, DHE SECILI HEQ NJË RAST KU KUTIA S'KA KUPTIM.

              · `builder`        — seanca u ndërtua te "Krijo", jo u zgjodh nga
                                   katalogu. Një meditim i bibliotekës e ka
                                   emrin e vet; t'i kërkosh njeriut një emër të
                                   dytë për të njëjtën gjë është punë pa lidhje.
              · `length > 1`     — edhe te Ndërtuesi, një hap i vetëm mbetet ai
                                   meditim me atë emër. Emri i ri ka kuptim
                                   vetëm kur dy a tre meditime bëhen një seancë
                                   që nuk ekzistonte më parë.

          ⚠️  KY KUSHT U HOQ NJË HERË DHE U KTHYE. Arsyeja e heqjes ishte se
              "pas një meditimi të bibliotekës kutia nuk dilte fare". Ajo ishte
              sjellja e duhur, jo gabim: klientja e kërkoi kthimin më 8 dhjetor
              2026, pikërisht sepse kutia po dilte pas çdo dëgjimi të vetëm.
              Mos e hiq sërish pa e pyetur atë.
        */}
        {completedSource === "builder" && sequence.length > 1 && (
          <SaveSessionBox
            sequence={sequence}
            onSave={(sessionName) => saveSession(sessionName, sequence)}
          />
        )}

        <div style={{ color: onDark.primary, fontSize: 15, fontWeight: 600, marginBottom: 14 }}>Si u ndjeve?</div>
        {/* Tre kolona, jo një rresht: "Plotësi / Hapje Zemre" nuk hyn dot
            përkrah tetë të tjerave te një ekran telefoni. */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 8,
            marginBottom: 30,
          }}
        >
          {SESSION_MOODS.map((option) => {
            const selected = mood === option.label;
            return (
              <button
                key={option.label}
                onClick={() => setMood(option.label)}
                className="ag-press"
                style={{
                  background: selected ? onDark.fillStrong : "rgba(255,255,255,0.08)",
                  border: `1px solid ${selected ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.15)"}`,
                  borderRadius: radii.lg,
                  padding: "10px 6px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  minHeight: 78,
                  transition: "all .2s",
                  transform: selected ? "scale(1.05)" : "scale(1)",
                }}
              >
                <span style={{ fontSize: 22 }}>{option.e}</span>
                {/* `hyphens` dhe `lineHeight` e mbajnë emrin brenda kutisë edhe
                    te ekranet e ngushta, pa e prerë fjalën në mes. */}
                <span
                  style={{
                    color: "#fff",
                    fontSize: 10.5,
                    lineHeight: 1.25,
                    hyphens: "auto",
                  }}
                >
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>

        <button
          onClick={() => dismissCompletion(mood)}
          className="ag-press"
          style={{
            width: "100%",
            background: "#fff",
            color: meta.g[1],
            border: "none",
            borderRadius: radii.pill,
            padding: 16,
            fontSize: 15.5,
            fontWeight: 700,
            cursor: "pointer",
            marginBottom: 12,
          }}
        >
          Vazhdo
        </button>
      </div>
    </div>
  );
}

/**
 * "Ruaje këtë meditim?" — shfaqet vetëm kur seanca vjen nga Ndërtuesi.
 * Pas ruajtjes shkon te Profili → "Të krijuara" dhe mund të luhet sërish.
 *
 * ⚠️  Pas emrit vjen SHKARKIMI, në të njëjtën kuti (10 dhjetor 2026).
 *
 *     Emri dhe shkarkimi janë i njëjti vendim i njeriut — "kjo seancë më
 *     pëlqeu, dua ta mbaj" — por ishin në dy vende të largëta: emri këtu,
 *     shkarkimi te shigjeta e player-it, që në këtë çast ka mbyllur. Kush e
 *     emërtonte seancën dhe shtypte "Vazhdo" nuk e kishte më asnjë rrugë ta
 *     shkarkonte pa e nisur seancën nga e para.
 *
 *     Butoni del VETËM pasi të jetë dhënë emri: hapat pa emër shkojnë te "Të
 *     shkarkuarat" të copëtuar në emrat e katalogut, pikërisht ajo që u
 *     ndreq më 10 dhjetor.
 */
function SaveSessionBox({ sequence, onSave }) {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(null);
  const [flash, setFlash] = useState(null);
  const { openUpsell } = useNavigation();

  /* Fleta e përmbylljes nuk zhduket vetë; ora vetëm e fshin mesazhin. */
  const flashTimer = useRef(null);
  const say = (message, ms = 3200) => {
    clearTimeout(flashTimer.current);
    setFlash(message);
    if (message) flashTimer.current = setTimeout(() => setFlash(null), ms);
  };
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const tracks = (sequence ?? []).filter((item) => item?.id);
  const { downloading, downloaded, shkarko } = useSequenceDownload(tracks, { say, openUpsell });

  const save = () => {
    if (!name.trim()) return;
    onSave(name);
    setSaved(name.trim());
  };

  if (saved) {
    return (
      <div
        style={{
          background: "rgba(255,255,255,0.12)",
          border: "1px solid rgba(255,255,255,0.22)",
          borderRadius: radii.lg,
          padding: "14px 16px",
          marginBottom: 24,
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#fff", fontSize: 14 }}>
          <Check size={17} /> U ruajt te Profili → Të krijuara
        </div>

        <p style={{ color: onDark.secondary, fontSize: 12.5, margin: "10px 0 12px", lineHeight: 1.5 }}>
          {downloaded
            ? `«${saved}» dëgjohet edhe pa internet — te Profili → Të krijuara.`
            : "Shkarkoje që ta dëgjosh edhe pa internet — mbetet një rresht i vetëm, me këtë emër."}
        </p>

        <button
          onClick={shkarko}
          disabled={downloading || downloaded}
          className="ag-press"
          style={{
            width: "100%",
            background: downloaded ? "rgba(255,255,255,0.16)" : "#fff",
            color: downloaded ? "#fff" : T.ink,
            border: "none",
            borderRadius: radii.pill,
            padding: "12px 16px",
            fontSize: 14,
            fontWeight: 700,
            cursor: downloading || downloaded ? "default" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {downloading ? (
            <Loader2 size={16} className="ag-spin" />
          ) : (
            <Download size={16} />
          )}
          {downloading ? "Po shkarkohet…" : downloaded ? "E shkarkuar" : "Shkarko seancën"}
        </button>

        {flash && (
          <div
            role="status"
            style={{
              color: onDark.secondary,
              fontSize: 12,
              marginTop: 10,
              textAlign: "center",
              lineHeight: 1.45,
            }}
          >
            {flash}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        background: "rgba(255,255,255,0.10)",
        border: "1px solid rgba(255,255,255,0.20)",
        borderRadius: radii.lg,
        padding: 16,
        marginBottom: 24,
        textAlign: "left",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <Bookmark size={16} color="#fff" />
        <span style={{ color: "#fff", fontSize: 14.5, fontWeight: 700 }}>Ruaje këtë meditim?</span>
      </div>
      <p style={{ color: onDark.secondary, fontSize: 12.5, margin: "0 0 12px", lineHeight: 1.5 }}>
        Jepi një emër dhe do ta gjesh te Profili → Të krijuara. Pastaj mund ta shkarkosh.
      </p>

      <div style={{ display: "flex", gap: 8 }}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder="Emri i meditimit"
          style={{
            ...sx.flexText,
            background: "rgba(255,255,255,0.14)",
            border: "1px solid rgba(255,255,255,0.25)",
            borderRadius: radii.pill,
            padding: "11px 16px",
            color: "#fff",
            outline: "none",
          }}
        />
        <button
          onClick={save}
          disabled={!name.trim()}
          className="ag-press"
          style={{
            background: name.trim() ? "#fff" : "rgba(255,255,255,0.2)",
            color: name.trim() ? T.ink : "rgba(255,255,255,0.6)",
            border: "none",
            borderRadius: radii.pill,
            padding: "0 18px",
            height: 44,
            cursor: name.trim() ? "pointer" : "default",
            fontSize: 14,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          Ruaj
        </button>
      </div>
    </div>
  );
}

/** Pozicione dhe ngjyra deterministe — asnjë random, asnjë kërcim në render. */
function buildConfetti([from, to]) {
  const palette = [from, to, T.gold, "#fff", T.eve1];
  return Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
    left: `${(i * 7 + 5) % 100}%`,
    delay: (i % 5) * 0.15,
    duration: 2.4 + (i % 3) * 0.5,
    color: palette[i % palette.length],
    size: 6 + (i % 3) * 3,
  }));
}
