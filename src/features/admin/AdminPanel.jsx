import { useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  Gift,
  Headphones,
  MessageCircle,
  Radio,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { T, layout, radii } from "../../theme/tokens.js";
import { useAdminSync } from "../../hooks/useAdmin.js";
import { sx } from "../../theme/styles.js";
import { padTop, padBottom } from "../../theme/responsive.js";
import { resetAdmin } from "../../services/adminStore.js";
import { useNavigation } from "../../store/NavigationContext.jsx";
import { useBodyScrollLock } from "../../hooks/useBodyScrollLock.js";
import { MeditationsTab } from "./tabs/MeditationsTab.jsx";
import { ProgramsTab } from "./tabs/ProgramsTab.jsx";
import { SeriesTab } from "./tabs/SeriesTab.jsx";
import { StatsTab } from "./tabs/StatsTab.jsx";
import { CommunityTab } from "./tabs/CommunityTab.jsx";
import { LiveTab } from "./tabs/LiveTab.jsx";
import { UsersTab } from "./tabs/UsersTab.jsx";
import { CodesTab } from "./tabs/CodesTab.jsx";

/**
 * Tabet e panelit.
 *
 * ⚠️  RENDI DHE PËRBËRJA NUK JANË TË SPECIFIKIMIT (vendime të klientes,
 *     21 shtator 2026).
 *
 *     "Përdoruesit", "Komuniteti" dhe "Live" u ngritën në krye sepse janë
 *     ato që hapen përditësisht; media dhe programet preken rrallë. Rendi i
 *     parë ndiqte specifikimin, jo përdorimin — dhe tab-i më i shpeshtë
 *     rrinte i fundit, jashtë pamjes, duke kërkuar rrëshqitje çdo herë.
 *
 *     U HOQËN dy taba të seksionit 11: "Njoftimet" (pool-et e çasteve të
 *     ditës) dhe "Klasifikimi" (teknika+kategoria sipas nën-grupit). Të dy
 *     kishin bërë punën e tyre: pool-et jetojnë te databaza dhe caktimi i
 *     meditimeve mbetet ai që është. Nëse ndonjëherë duhen sërish, gjenden
 *     te historiku i git-it — me gjithë rrugët e tyre te `adminApi`.
 *
 *     U HOQ edhe "Media" (11 dhjetor 2026, kërkesë e klientes). Ishte një
 *     ngarkues i mbetur nga prototipi: e thoshte vetë te kutia e tij se
 *     skedari nuk ruhej askund. Media e vërtetë ngarkohet aty ku përdoret —
 *     fotot e postimeve te "Komuniteti", audioja dhe kopertinat te
 *     "Meditime". Rruga `/admin/media` mbetet: nga ajo kalojnë postimet.
 *
 *     U SHTUA "Kodet" (11 dhjetor 2026, kërkesë e klientes): kodet e
 *     dhuratave, me ditët falas që jep secili dhe afatin brenda të cilit
 *     duhet aktivizuar. Kodet e fushatës së dhjetorit nuk duken atje — ato
 *     kanë afatin e tyre të premtuar dhe nuk preken nga paneli.
 *
 *     I pari është edhe ai që hapet kur paneli çelet pa një tab të kërkuar.
 */
const PANEL_TABS = [
  { id: "users", label: "Përdoruesit", icon: Users, Component: UsersTab },
  { id: "community", label: "Komuniteti", icon: MessageCircle, Component: CommunityTab },
  { id: "live", label: "Live", icon: Radio, Component: LiveTab },
  { id: "meditations", label: "Meditime", icon: Headphones, Component: MeditationsTab },
  { id: "stats", label: "Statistika", icon: BarChart3, Component: StatsTab },
  { id: "codes", label: "Kodet", icon: Gift, Component: CodesTab },
  { id: "programs", label: "Programet", icon: CalendarDays, Component: ProgramsTab },
  { id: "series", label: "Të kuruara", icon: Sparkles, Component: SeriesTab },
];

/**
 * PANELI I ADMINISTRATORIT (seksioni 11).
 *
 * Çdo ndryshim këtu shkruhet te `services/adminStore` dhe duket menjëherë në
 * aplikacion — klasifikimi te biblioteka, pool-et te njoftimet, programet te
 * skeda e tyre, postimet dhe Live te komuniteti. Kjo është dallimi mes një
 * paneli të vërtetë dhe një pamjeje demo.
 *
 * ⚠️  Ruajtja është lokale, në pajisjen e admin-it. Në aplikacionin e vërtetë
 *     këto kalojnë te backend-i dhe i shohin të gjithë përdoruesit.
 */
export function AdminPanel() {
  const { closeAdmin, adminTab } = useNavigation();
  /* Tab-i fillestar vjen nga kush e hapi panelin — p.sh. butoni "Posto" te
     feed-i e çon drejt te "Komuniteti". */
  const [tab, setTab] = useState(adminTab ?? PANEL_TABS[0].id);
  useBodyScrollLock();

  const active = PANEL_TABS.find((t) => t.id === tab) ?? PANEL_TABS[0];
  const Active = active.Component;

  const reset = () => {
    /* Fshirja prek vetëm mbishkrimet; përmbajtja bazë nuk cenohet kurrë. */
    if (window.confirm("Të hiqen të gjitha ndryshimet e panelit? Përmbajtja bazë mbetet.")) {
      resetAdmin();
    }
  };

  return (
    <div
      className="ag-fullscreen"
      style={{
        ...sx.fullSheet,
        zIndex: 65,
        padding: `${padTop(20)} ${layout.gutter}px ${padBottom(40)}`,
      }}
    >
      <div style={{ maxWidth: layout.frameWidth, margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
          <button onClick={closeAdmin} aria-label="Mbyll panelin" style={sx.bareButton}>
            <ArrowLeft size={24} color={T.ink} />
          </button>

          <div style={sx.flexText}>
            <div style={{ color: T.ink, fontSize: 20, fontWeight: 800 }}>Paneli i Admin-it</div>
            <div style={{ color: T.sub, fontSize: 12 }}>Ndryshimet duken menjëherë</div>
          </div>

          <button
            onClick={reset}
            aria-label="Hiq të gjitha ndryshimet"
            className="ag-press"
            style={{
              ...sx.bareButton,
              display: "flex",
              alignItems: "center",
              gap: 5,
              color: T.sub,
              fontSize: 12,
              padding: 8,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <RotateCcw size={14} /> Rivendos
          </button>
        </header>

        <SyncBar />

        <nav
          className="ag-scroll-x"
          style={{ display: "flex", gap: 8, marginBottom: 18, overflowX: "auto" }}
        >
          {PANEL_TABS.map(({ id, label, icon: Icon }) => {
            const on = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-pressed={on}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  background: on ? T.ink : T.bg2,
                  color: on ? "#fff" : T.sub,
                  border: `1px solid ${on ? T.ink : T.line}`,
                  borderRadius: radii.md,
                  padding: "10px 15px",
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                <Icon size={15} /> {label}
              </button>
            );
          })}
        </nav>

        <Active />
      </div>
    </div>
  );
}

/**
 * Shiriti i gjendjes së ruajtjes.
 *
 * ⚠️  Ekziston sepse tani ndryshimet shkojnë te databaza, dhe një dështim
 *     rrjeti ose mungesë të drejtash duhet të shihet. Pa të, paneli do të
 *     dukej sikur ruajti — ndërsa mesazhi "Vetëm administratorët" do të
 *     kishte mbetur i pahapur te konsola.
 */
function SyncBar() {
  const sync = useAdminSync();
  if (!sync.busy && !sync.error && !sync.saved) return null;

  const tone = sync.error
    ? { bg: "#FDECEC", ink: "#B3261E", border: "#F5C6C4" }
    : { bg: T.bg2, ink: T.sub, border: T.line };

  return (
    <div
      role="status"
      style={{
        background: tone.bg,
        border: `1px solid ${tone.border}`,
        color: tone.ink,
        borderRadius: radii.lg,
        padding: "9px 12px",
        fontSize: 12,
        fontWeight: 600,
        marginBottom: 12,
        lineHeight: 1.5,
      }}
    >
      {sync.busy ? "Po ruhet te databaza…" : sync.error ? `Nuk u ruajt — ${sync.error}` : sync.saved}
    </div>
  );
}
