import { useEffect, useState } from "react";
import { Bookmark, Download, Headphones, Loader2, Users } from "lucide-react";
import { T, radii } from "../../../theme/tokens.js";
import { sx } from "../../../theme/styles.js";
import { BarChart } from "../../../components/ui/Charts.jsx";
import { fetchStats } from "../../../services/adminApi.js";
import { Empty, Panel } from "../AdminUI.jsx";

/**
 * ═══════════════════════════════════════════════════════════════
 *  STATISTIKAT — çfarë dëgjohet vërtet (10 dhjetor 2026)
 * ═══════════════════════════════════════════════════════════════
 *
 * Tri pamje, secila me një punë të vetme:
 *
 *   · katër numra        — madhësia e gjithçkaje, me një shikim
 *   · 14 ditët e fundit  — a po rritet apo po bie
 *   · lista e radhitur   — cili meditim, dhe sa
 *
 * ⚠️  NJË MATJE PËR ÇDO GRAFIK. Dëgjimet, shkarkimet dhe të preferuarat nuk
 *     vizatohen bashkë si tri shtylla ngjyra-ngjyra: numrat e tyre ndryshojnë
 *     nga njëri-tjetri dhjetëfish, dhe shtylla e vogël do të dukej "zero" pa
 *     qenë. Zgjidhet njëra me butonat lart, dhe dy të tjerat rrinë si shifra
 *     krah titullit — të lexueshme, pa u krahasuar vizualisht gabim.
 *
 * ⚠️  NGJYRA NUK MBART KUPTIM KËTU. Një matje, një ngjyrë — gjatësia e
 *     shtyllës është e gjithë informacioni. Teksti mban gjithmonë ngjyrat e
 *     tekstit, kurrë atë të shtyllës.
 *
 * ⚠️  Numrat janë TË AGREGUAR. Serveri nuk kthen kurrë se kush e dëgjoi a
 *     kush e shkarkoi — shih `api/src/routes/stats.js`.
 */

/** Tri radhitjet e mundshme të listës. */
const MATJET = [
  { id: "plays", label: "Dëgjime", icon: Headphones },
  { id: "downloads", label: "Shkarkime", icon: Download },
  { id: "favorites", label: "Të preferuara", icon: Bookmark },
];

/** Sa rreshta tregohen njëherësh; "Shfaq më shumë" shton po aq. */
const HAPI = 12;

export function StatsTab() {
  const [stats, setStats] = useState(null);
  const [duke, setDuke] = useState(true);
  const [gabimi, setGabimi] = useState(null);
  const [matja, setMatja] = useState("plays");
  const [sa, setSa] = useState(HAPI);

  useEffect(() => {
    let cancelled = false;
    fetchStats().then((result) => {
      if (cancelled) return;
      setDuke(false);
      if (result.ok) setStats(result.stats);
      else setGabimi(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (duke) {
    return (
      <Panel title="Statistikat" note="Duke lexuar…">
        <div style={{ ...sx.center, padding: 24 }}>
          <Loader2 size={18} color={T.faint} className="ag-spin" />
        </div>
      </Panel>
    );
  }

  if (gabimi) {
    return (
      <Panel title="Statistikat">
        <div style={{ color: T.live, fontSize: 12.5, lineHeight: 1.5 }}>{gabimi}</div>
      </Panel>
    );
  }

  const totals = stats?.totals ?? {};
  const items = stats?.items ?? [];

  /* Radhitja bëhet mbi një kopje: `sort` e ndryshon vargun në vend, dhe
     vargu këtu i përket gjendjes — renditja e saj do të ishte mutacion. */
  const renditur = [...items].sort((a, b) => (b[matja] ?? 0) - (a[matja] ?? 0));
  const maxi = Math.max(1, renditur[0]?.[matja] ?? 0);
  const dukshme = renditur.slice(0, sa);
  const gjithsej = renditur.filter((m) => (m[matja] ?? 0) > 0).length;

  return (
    <>
      <Panel title="Gjithçka deri sot" note="Nga dita e parë e aplikacionit.">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Kuti icon={Headphones} value={totals.sessions} label="DËGJIME" />
          <Kuti icon={Users} value={totals.listeners} label="DËGJUES" />
          <Kuti icon={Download} value={totals.downloads} label="SHKARKIME" />
          <Kuti icon={Bookmark} value={totals.favorites} label="TË PREFERUARA" />
        </div>

        <div
          style={{
            color: T.sub,
            fontSize: 12,
            textAlign: "center",
            marginTop: 12,
            lineHeight: 1.5,
          }}
        >
          Gjithsej <strong style={{ color: T.ink }}>{numri(totals.minutes)}</strong> minuta të
          dëgjuara.
        </div>
      </Panel>

      <Panel title="Dy javët e fundit" note="Dëgjime në ditë — sipas orës së përdoruesit.">
        <Ditet days={stats?.days ?? []} />
      </Panel>

      <Panel
        title="Meditimet"
        note={
          gjithsej > 0
            ? `${gjithsej} me të paktën një ${emri(matja)}`
            : "Ende pa të dhëna për këtë matje."
        }
      >
        <div style={{ display: "flex", gap: 7, marginBottom: 14 }}>
          {MATJET.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => {
                setMatja(id);
                setSa(HAPI);
              }}
              aria-pressed={matja === id}
              className="ag-press"
              style={{
                flex: 1,
                background: matja === id ? T.ink : T.bg,
                color: matja === id ? "#fff" : T.sub,
                border: `1px solid ${matja === id ? T.ink : T.line}`,
                borderRadius: radii.md,
                padding: "9px 6px",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {gjithsej === 0 && <Empty>Asnjë {emri(matja)} ende.</Empty>}

        {gjithsej > 0 &&
          dukshme.map((item, i) => (
            <Rreshti key={item.id} item={item} rank={i + 1} matja={matja} max={maxi} />
          ))}

        {sa < renditur.length && gjithsej > sa && (
          <button
            onClick={() => setSa(sa + HAPI)}
            className="ag-press"
            style={{
              width: "100%",
              background: T.bg,
              border: `1px solid ${T.line}`,
              borderRadius: radii.md,
              padding: "10px 12px",
              marginTop: 10,
              cursor: "pointer",
              color: T.sub,
              fontSize: 12.5,
              fontWeight: 700,
            }}
          >
            Shfaq më shumë
          </button>
        )}
      </Panel>

      <Panel title="Praktikat" note="Dëgjimet e mbledhura sipas praktikës.">
        <Praktikat items={items} />
      </Panel>
    </>
  );
}

/** Një numër i vetëm me etiketën e tij. */
function Kuti({ icon: Icon, value, label }) {
  return (
    <div
      style={{
        background: T.bg2,
        border: `1px solid ${T.line}`,
        borderRadius: radii.lg,
        padding: "13px 14px",
      }}
    >
      <Icon size={15} color={T.faint} />
      <div style={{ color: T.ink, fontSize: 24, fontWeight: 800, marginTop: 6, lineHeight: 1.1 }}>
        {numri(value)}
      </div>
      <div style={{ color: T.sub, fontSize: 10, letterSpacing: 0.8, marginTop: 3 }}>{label}</div>
    </div>
  );
}

/**
 * Shtyllat e 14 ditëve.
 *
 * ⚠️  Ditët pa asnjë dëgjim MBUSHEN këtu, jo te serveri: `GROUP BY` kthen
 *     vetëm ditët që ekzistojnë, dhe një javë me tri dëgjime do të vizatohej
 *     si tri shtylla krah për krah — pra si tri ditë me radhë, gënjeshtër e
 *     plotë. Boshllëku duhet të duket boshllëk.
 */
function Ditet({ days }) {
  const sipas = new Map(days.map((d) => [d.day, d.n]));
  const sot = new Date();

  const bars = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(sot.getFullYear(), sot.getMonth(), sot.getDate() - i);
    const celesi = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
    bars.push({ label: String(d.getDate()), value: sipas.get(celesi) ?? 0, sot: i === 0 });
  }

  const max = Math.max(1, ...bars.map((b) => b.value));
  const gjithsej = bars.reduce((sum, b) => sum + b.value, 0);

  if (gjithsej === 0) return <Empty>Asnjë dëgjim në dy javët e fundit.</Empty>;

  return (
    <>
      {/*
        ⚠️  `highlight` nuk përdoret, dhe kjo është me qëllim: te pjesa tjetër
            e aplikacionit ai e vizaton të sotmen jeshile, se aty jeshilja do
            të thotë "zakon i mbajtur". Këtu dita e sotme nuk është arritje e
            askujt — ndaj dallohet me të njëjtën ngjyrë, vetëm më të plotë,
            dhe çdo ditë e mban etiketën e vet.
      */}
      <BarChart
        bars={bars}
        max={max}
        dense
        height={86}
        fill={(bar) => (bar.sot ? T.accent : `${T.accent}66`)}
      />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          color: T.faint,
          fontSize: 11,
          marginTop: 9,
        }}
      >
        <span>{numri(gjithsej)} dëgjime në 14 ditë</span>
        <span>më e larta: {numri(max)}</span>
      </div>
    </>
  );
}

/**
 * Një rresht i listës së radhitur.
 *
 * Shtylla mat VETËM matjen e zgjedhur; dy të tjerat rrinë si shifra poshtë
 * titullit. Gjatësia krahasohet me të parin e listës, jo me shumën — pyetja
 * është "sa larg nga i pari", jo "sa pjesë e së tërës".
 */
function Rreshti({ item, rank, matja, max }) {
  const vlera = item[matja] ?? 0;
  const perqind = Math.max(2, Math.round((vlera / max) * 100));

  return (
    <div style={{ padding: "10px 0", borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span
          style={{
            width: 20,
            textAlign: "right",
            color: T.faint,
            fontSize: 12,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {rank}
        </span>

        <div style={sx.flexText}>
          <div style={{ color: T.ink, fontSize: 13, fontWeight: 600, ...sx.truncate }}>
            {item.title}
          </div>
          <div style={{ color: T.faint, fontSize: 11, marginTop: 2, ...sx.truncate }}>
            {[item.technique_name, `${item.minutes} min`, !item.published && "pa botuar"]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>

        <span style={{ color: T.ink, fontSize: 14, fontWeight: 800, flexShrink: 0 }}>
          {numri(vlera)}
        </span>
      </div>

      {/* Pista mban gjatësinë e plotë; shtylla brenda saj mat vlerën. */}
      <div
        style={{
          height: 6,
          background: T.line,
          borderRadius: 4,
          overflow: "hidden",
          margin: "8px 0 0 30px",
        }}
      >
        <div
          style={{
            width: `${perqind}%`,
            height: "100%",
            background: T.accent,
            borderRadius: 4,
            transition: "width .3s",
          }}
        />
      </div>

      <div style={{ color: T.faint, fontSize: 11, marginTop: 6, marginLeft: 30 }}>
        {detajet(item, matja)}
      </div>
    </div>
  );
}

/**
 * Rreshti i dytë — dy matjet që nuk janë te shtylla.
 *
 * ⚠️  Ndërtohet si listë dhe bashkohet me `·`, jo me copa teksti që mbajnë
 *     secila ndarësin e vet. Me të dytën, matja e zgjedhur që hiqet nga
 *     mesi linte pas vetes një `·` të varur — dukej si e dhënë që mungon.
 *
 * ⚠️  «% DERI NË FUND» U HOQ, dhe mos e kthe pa ndryshuar regjistrimin.
 *
 *     Dilte 100% te çdo rresht, dhe jo se njerëzit i çojnë meditimet deri në
 *     fund: `services/userData.js` dërgon `completed: true` gjithmonë, sepse
 *     një seancë shkruhet VETËM kur audioja mbaron vetvetiu (shih `finish()`
 *     te `usePlayerEngine`). Dëgjimet e ndërprera nuk ekzistojnë te databaza.
 *
 *     Pra përqindja ishte raport i një numri me vetveten — një rresht që
 *     dukej matje dhe nuk ishte. Serveri vazhdon ta kthejë `completed`, që
 *     ditën kur të regjistrohen edhe ndërprerjet, këtu të shtohet vetëm një
 *     rresht.
 */
function detajet(item, matja) {
  const pjeset = [];
  if (matja !== "plays") pjeset.push(`${numri(item.plays)} dëgjime`);
  if (matja !== "downloads") pjeset.push(`${numri(item.downloads)} shkarkime`);
  if (matja !== "favorites") pjeset.push(`${numri(item.favorites)} të preferuara`);
  return pjeset.join(" · ");
}

/** Dëgjimet e mbledhura sipas praktikës — e njëjta formë, një nivel më lart. */
function Praktikat({ items }) {
  const sipas = new Map();
  for (const item of items) {
    const emri = item.technique_name ?? "Pa praktikë";
    sipas.set(emri, (sipas.get(emri) ?? 0) + (item.plays ?? 0));
  }

  const rreshtat = [...sipas.entries()]
    .map(([name, plays]) => ({ name, plays }))
    .filter((r) => r.plays > 0)
    .sort((a, b) => b.plays - a.plays);

  if (rreshtat.length === 0) return <Empty>Ende asnjë dëgjim.</Empty>;

  const max = rreshtat[0].plays;

  return rreshtat.map((r) => (
    <div key={r.name} style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", gap: 10, marginBottom: 5 }}>
        <span style={{ ...sx.flexText, color: T.ink, fontSize: 12.5, ...sx.truncate }}>
          {r.name}
        </span>
        <span style={{ color: T.sub, fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
          {numri(r.plays)}
        </span>
      </div>
      <div style={{ height: 6, background: T.line, borderRadius: 4, overflow: "hidden" }}>
        <div
          style={{
            width: `${Math.max(2, Math.round((r.plays / max) * 100))}%`,
            height: "100%",
            background: T.accent,
            borderRadius: 4,
          }}
        />
      </div>
    </div>
  ));
}

/** 1 234 — me hapësirë, jo me presje: presja te shqipja është presje dhjetore. */
const numri = (value) => (Number(value) || 0).toLocaleString("sq-AL").replace(/,/g, " ");

const emri = (matja) =>
  matja === "plays" ? "dëgjim" : matja === "downloads" ? "shkarkim" : "të preferuar";
