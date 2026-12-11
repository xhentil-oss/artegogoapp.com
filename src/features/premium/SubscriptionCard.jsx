import { useState } from "react";
import { createPortal } from "react-dom";
import { Crown, ExternalLink, Plus } from "lucide-react";
import { T, radii } from "../../theme/tokens.js";
import { sx, circle } from "../../theme/styles.js";
import { PLANS, STATUS_LABEL, TRIAL_DAYS, formatDate, planById } from "../../domain/subscription.js";
import { cancelPath, openPortal, stripeLejohet } from "../../services/billing.js";
import { CheckoutSheet } from "./CheckoutSheet.jsx";
import { useSession } from "../../store/SessionContext.jsx";
import { Paywall } from "./Paywall.jsx";

/**
 * Gjendja e abonimit, e dukshme dhe e menaxhueshme.
 *
 * Kur nuk ka abonim shfaqet paywall-i; përndryshe shfaqet plani, ditët e
 * mbetura dhe data e faturimit të radhës, plus anulimi ose rikthimi.
 */
export function SubscriptionCard() {
  const {
    subscriptionStatus,
    subscription,
    cancelSubscription,
    resumeSubscription,
    extendSubscription,
    confirmCheckout,
    paymentsReady,
  } = useSession();
  const { status, plan, daysLeft, renewsAt, accessUntil } = subscriptionStatus;

  /* Zgjatja: `null` · id-ja e planit që pritet · arka e hapur · mesazhi. */
  const [zgjatje, setZgjatje] = useState(null);
  const [arka, setArka] = useState(null);
  const [lajm, setLajm] = useState(null);

  /* `null` · `"pyet"` (konfirmim) · `"pune"` (duke pritur serverin) */
  const [faza, setFaza] = useState(null);
  const [gabim, setGabim] = useState(null);

  /*
   * A e mban Stripe këtë abonim?
   *
   * ⚠️  VENDOS NËSE BUTONI I ANULIMIT EKZISTON. Te App Store dhe Google Play
   *     anulimi bëhet VETËM te cilësimet e pajisjes; një buton brenda
   *     aplikacionit do të ndalte aksesin ndërsa dyqani do të vazhdonte të
   *     faturonte — pra do të ishte më keq se mungesa e tij.
   *
   *     Te Stripe është e kundërta: anulimi është veprim i vërtetë, dhe
   *     klientja e kërkoi shprehimisht si të detyrueshëm (19 nëntor 2026).
   */
  const stripe = subscription?.provider === "stripe";

  /*
   * ⚠️  ASKUSH NUK E FATURON KËTË ABONIM.
   *
   *     `provider` mbetet bosh kur aksesi është dhënë me dorë te databaza:
   *     llogaritë e shqyrtuesve, dhuratat, rregullimet pas një ankese. Deri më
   *     2 dhjetor 2026 kartela i trajtonte ato si abonime të zakonshme dhe
   *     shkruante «Rinovohet pas», «Faturimi i radhës» dhe «Menaxho nga
   *     Cilësimet → Abonimet në App Store» — të tria premtime për një faturim
   *     që nuk ekziston.
   *
   *     Apple e refuzoi shqyrtimin pikërisht për këtë (2.1(b)): aplikacioni
   *     fliste për abonime te App Store, ndërsa asnjë produkt In-App Purchase
   *     nuk ishte dorëzuar. Shqyrtuesi e pa atë rresht te llogaria që i dhamë.
   */
  const paFaturim = !subscription?.provider;

  const anulo = async () => {
    setFaza("pune");
    setGabim(null);
    const result = await cancelSubscription();
    setFaza(null);
    if (!result?.ok) setGabim(result?.error ?? "Anulimi nuk u krye. Provo sërish.");
  };

  /**
   * ZGJATJA: blerje sot, nisje kur mbaron ai akses që ke.
   *
   * Serveri kthen dy gjëra të ndryshme, sepse bën dy gjëra të ndryshme:
   * ose e ndryshon vetë abonimin që ekziston te Stripe (asgjë për të shtypur,
   * asnjë kartë për të shkruar), ose kthen një arkë për kartën e re.
   */
  const zgjat = async (planId) => {
    setZgjatje(planId);
    setLajm(null);
    const result = await extendSubscription(planId);
    setZgjatje(null);

    if (result?.ok && result.scheduled) {
      setLajm({
        mire: true,
        text: `Gati. Plani ${planById(planId).label.toLowerCase()} nis më ${formatDate(
          result.startsAt ?? accessUntil ?? renewsAt
        )} — deri atëherë nuk tarifohesh.`,
      });
      return;
    }

    if (result?.ok && result.clientSecret) {
      setArka(result);
      return;
    }

    setLajm({ mire: false, text: result?.error ?? "Zgjatja nuk u krye. Provo sërish." });
  };

  const rikthe = async () => {
    setFaza("pune");
    setGabim(null);
    const result = await resumeSubscription();
    setFaza(null);
    if (!result?.ok) setGabim(result?.error ?? "Rikthimi nuk u krye. Provo sërish.");
  };

  if (status === "none" || status === "expired") {
    return (
      <div style={{ marginBottom: 20 }}>
        {status === "expired" && (
          <div
            style={{
              background: T.bg2,
              border: `1px solid ${T.line}`,
              borderRadius: radii.md,
              padding: "10px 14px",
              marginBottom: 10,
              fontSize: 13,
              color: T.sub,
            }}
          >
            Abonimi yt ka skaduar. Përmbajtja premium është e kyçur sërish.
          </div>
        )}
        <Paywall
          feature={
            status === "expired"
              ? "Rikthe aksesin e plotë"
              : "Akses i plotë në të gjitha kategoritë dhe programet"
          }
        />
      </div>
    );
  }

  const trial = status === "trial";
  const cancelled = status === "cancelled";
  /* Abonimi i blerë përpara kohe, që pret të nisë. */
  const planifikuar = status === "scheduled";
  /* Dhurata e dhjetorit: nuk faturohet, nuk rinovohet, nuk anulohet. */
  const promo = status === "promo";

  /*
   * A mund të zgjatet ky abonim sot?
   *
   * ⚠️  VETËM TE FAQJA. Brenda aplikacionit të paketuar, Apple dhe Google e
   *     kërkojnë që çdo blerje të kalojë nga faturimi i tyre; një arkë Stripe
   *     brenda app-it e heq aplikacionin nga dyqani. I njëjti kufi që ndan
   *     `purchase` te `services/billing.js`.
   *
   * ⚠️  KUFIRI 730 DITË nuk është kapriço: zgjatja mbahet nga një dritare
   *     pritjeje te Stripe, dhe ajo nuk shkon më larg. Llogaritë me akses të
   *     përjetshëm — shqyrtuesit, admini — nuk kanë pse ta shohin fare.
   */
  const mundZgjatet =
    paymentsReady && stripeLejohet() && daysLeft >= 1 && daysLeft <= 730;

  return (
    <>
      {/*
        ⚠️  ARKA DEL TE `document.body`, JO ATY KU RRI KY KOMPONENT.
        
            `.ag-fullscreen` është `position: fixed` por pa `left` dhe pa
            `right`: gjerësia dhe ana e majtë i merr nga vendi ku do t’i binte
            te rrjedha normale. Te paywall-i ai vend është kreu i faqes, ndaj
            del sa tër ekrani. Këtu do t’i binte brenda kartelës së abonimit —
            një kuti me `padding` brenda një kolone të ngushtë — dhe fleta do
            të dilte e zhvendosur ose e prerë.
        
            Portali e nxjerr jashtë, drejt te trupi i faqes, pa e zhvendosur nga
            pema e React-it: gjendja dhe thirrjet mbeten të këtij komponenti.
      */}
      {arka && createPortal(
        <CheckoutSheet
          session={arka}
          plan={`${planById(arka.planId).price} · nis më ${formatDate(
            arka.startsAt ?? accessUntil ?? renewsAt
          )} · anulo kurdo te Profili`}
          onBack={() => setArka(null)}
          onDone={async (sessionId) => {
            setArka(null);
            await confirmCheckout(sessionId);
            setLajm({
              mire: true,
              text: `Gati. Plani ${planById(arka.planId).label.toLowerCase()} nis më ${formatDate(
                arka.startsAt ?? accessUntil ?? renewsAt
              )} — deri atëherë nuk tarifohesh.`,
            });
          }}
        />,
        document.body
      )}

    <section
      style={{
        background: "linear-gradient(135deg, #1A1A2E, #2B1B4A)",
        borderRadius: 20,
        padding: 20,
        marginBottom: 20,
      }}
    >
      <header style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={circle(34, "rgba(224,169,60,0.18)")}>
          <Crown size={17} color={T.gold} />
        </div>
        <div style={sx.flexText}>
          <div style={{ color: "#fff", fontSize: 15.5, fontWeight: 800 }}>
            {STATUS_LABEL[status]}
          </div>
          <div style={{ color: "rgba(255,255,255,0.65)", fontSize: 12.5, marginTop: 1 }}>
            {/* ⚠️  ÇMIMI SHKRUHET VETËM KUR DIKUSH E FATURON VËRTET.
                   Te dhurata, ai numër do të premtonte një faturë që nuk vjen
                   kurrë. Te një akses i dhënë me dorë (`paFaturim` — pa
                   `provider`, si llogaritë e shqyrtuesve) bën dëm më të madh:
                   shqyrtuesi i Apple-it lexoi «Plani Mujor · 24€», kërkoi
                   produktin In-App Purchase që e shet, nuk e gjeti, dhe e
                   refuzoi 1.0.6 nën 2.1(b) duke bashkëngjitur pikërisht këtë
                   kartelë. */}
            {promo
              ? "Dhuratë · nuk faturohesh"
              : paFaturim
                ? "Akses i dhënë · nuk faturohesh"
                : `Plani ${plan.label} · ${plan.price}`}
          </div>
        </div>
      </header>

      <Line
        label={
          planifikuar
            ? "Abonimi nis pas"
            : trial
              ? "Prova mbaron pas"
              : cancelled || promo || paFaturim
                ? "Aksesi mbaron pas"
                : "Rinovohet pas"
        }
        value={`${daysLeft} ditë`}
      />
      <Line
        label={
          planifikuar || trial
            ? "Faturimi i parë"
            : cancelled || promo || paFaturim
              ? "Aksesi deri më"
              : "Faturimi i radhës"
        }
        value={formatDate(accessUntil ?? renewsAt)}
      />

      {trial && (
        <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 1.55, margin: "12px 0 0" }}>
          Prova falas zgjat {TRIAL_DAYS} ditë. Nuk faturohesh derisa të mbarojë.
        </p>
      )}

      {cancelled && (
        <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 1.55, margin: "12px 0 0" }}>
          Rinovimi u ndal. Përmbajtja premium mbetet e hapur deri në datën e mësipërme.
        </p>
      )}

      {promo && (
        <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 1.55, margin: "12px 0 0" }}>
          Muaji falas i dhjetorit. Nuk ka faturim dhe nuk ka çfarë të anulohet —
          pas datës së mësipërme vendos vetë nëse do të vazhdosh.
        </p>
      )}

      {planifikuar && (
        <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 1.55, margin: "12px 0 0" }}>
          E ke blerë planin {plan?.label?.toLowerCase() ?? "e ri"} përpara kohe. Nuk tarifohesh
          deri më {formatDate(accessUntil ?? renewsAt)} — ditët që ke tani nuk humbasin.
        </p>
      )}

      {/*
        ZGJATJA — kërkesë e klientes, 11 dhjetor 2026.

        ⚠️  RRI KËTU, JO TE PAYWALL-I. Paywall-i është për kë nuk ka akses;
            kjo është për kë e ka dhe do më shumë. Dikush me muajin falas deri
            më 5 janar nuk e sheh kurrë paywall-in — dhe pikërisht ai ishte
            njeriu që nuk kishte asnjë mënyrë të abonohej.

        ⚠️  FSHIHET KUR ABONIMI ËSHTË BLERË TASHMË. Përndryshe i njëjti njeri
            do të blinte dy herë të njëjtën gjë.
      */}
      {mundZgjatet && !planifikuar && (
        <ExtendBlock busy={zgjatje} deri={accessUntil ?? renewsAt} onPick={zgjat} />
      )}

      {lajm && (
        <p
          style={{
            color: lajm.mire ? "#C8EFD4" : "#FFB4A8",
            fontSize: 12,
            lineHeight: 1.55,
            margin: "12px 0 0",
          }}
        >
          {lajm.text}
        </p>
      )}

      {gabim && (
        <p style={{ color: "#FFB4A8", fontSize: 12, lineHeight: 1.5, margin: "12px 0 0" }}>{gabim}</p>
      )}

      {/*
        ⚠️  TRE GJENDJE, JO DY.

            · Stripe + aktiv      → butoni i anulimit, me një hap konfirmimi.
            · Stripe + i anuluar  → butoni i rikthimit, sa kohë periudha zgjat.
            · Dyqan ose dhuratë   → vetëm udhëzimi; nuk kemi çfarë të anulojmë.
      */}
      {stripe && !promo && !cancelled && (
        <CancelBlock faza={faza} onAsk={() => setFaza("pyet")} onBack={() => setFaza(null)} onConfirm={anulo} until={accessUntil ?? renewsAt} trial={trial} />
      )}

      {stripe && cancelled && (
        <DarkButton onClick={rikthe} disabled={faza === "pune"}>
          {faza === "pune" ? "Duke rikthyer…" : "Rikthe rinovimin"}
        </DarkButton>
      )}

      {stripe && (
        <button
          onClick={openPortal}
          style={{
            ...sx.bareButton,
            width: "100%",
            marginTop: 10,
            color: "rgba(255,255,255,0.6)",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          Ndrysho kartën ose shkarko faturat
        </button>
      )}

      {/* Vetëm kur faturimin e mban vërtet një dyqan — shih `paFaturim`. */}
      {!paFaturim && !stripe && !cancelled && !promo && <ManageNotice />}
    </section>
    </>
  );
}

/**
 * Anulimi, me një hap konfirmimi.
 *
 * ⚠️  NJË SHTYPJE NUK MJAFTON, DHE KJO NUK ËSHTË PENGESË E QËLLIMSHME. Butoni
 *     rri mes të dhënave të abonimit, ku gishti rrëshqet; një anulim i rastit
 *     do të ndalte një rinovim që njeriu e donte, dhe rikthimi do të kërkonte
 *     të kuptuarit se çfarë ndodhi. Konfirmimi e thotë edhe deri kur mbetet
 *     aksesi — pikërisht pyetja që e ndal dikë nga paniku.
 */
function CancelBlock({ faza, onAsk, onBack, onConfirm, until, trial }) {
  if (faza !== "pyet") {
    return (
      <DarkButton onClick={onAsk} disabled={faza === "pune"}>
        {faza === "pune" ? "Duke anuluar…" : "Anulo abonimin"}
      </DarkButton>
    );
  }

  return (
    <div
      style={{
        background: "rgba(255,255,255,0.07)",
        border: "1px solid rgba(255,255,255,0.14)",
        borderRadius: radii.md,
        padding: "13px 14px",
        marginTop: 14,
      }}
    >
      <p style={{ color: "#fff", fontSize: 13, fontWeight: 700, margin: 0 }}>
        Ta ndalim rinovimin?
      </p>
      <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, lineHeight: 1.55, margin: "6px 0 12px" }}>
        {trial
          ? `Nuk tarifohesh fare. Aksesi vazhdon deri më ${formatDate(until)}.`
          : `Nuk tarifohesh më. Gjithçka mbetet e hapur deri më ${formatDate(until)} — ditët që ke paguar nuk humbasin.`}
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={onBack}
          style={{
            ...sx.bareButton,
            flex: 1,
            padding: "10px 12px",
            borderRadius: radii.md,
            border: "1px solid rgba(255,255,255,0.22)",
            color: "#fff",
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          Jo, vazhdo
        </button>
        <button
          onClick={onConfirm}
          style={{
            ...sx.bareButton,
            flex: 1,
            padding: "10px 12px",
            borderRadius: radii.md,
            background: "#fff",
            color: "#1A1A2E",
            fontSize: 13,
            fontWeight: 800,
          }}
        >
          Po, anulo
        </button>
      </div>
    </div>
  );
}

/**
 * ZGJAT ABONIMIN — dy plane, një premtim i qartë.
 *
 * ⚠️  DATA SHKRUHET, NUK NÌNKUPTOHET. Kërkesa e klientes e thotë
 *     shprehimisht: përdoruesi duhet ta dijë se periudha e re i SHTOHET asaj
 *     që ka. Një buton "Abonohu" pa datë do të linte pikërisht frikën që e
 *     ndal njeriun — "a i humbas ditët që kam?" — pa përgjigje.
 */
function ExtendBlock({ busy, deri, onPick }) {
  return (
    <div
      style={{
        marginTop: 14,
        paddingTop: 14,
        borderTop: "1px solid rgba(255,255,255,0.10)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 7,
          color: "#fff",
          fontSize: 13.5,
          fontWeight: 800,
          marginBottom: 5,
        }}
      >
        <Plus size={14} color={T.gold} />
        Zgjat abonimin
      </div>
      <p style={{ color: "rgba(255,255,255,0.62)", fontSize: 12, lineHeight: 1.55, margin: "0 0 11px" }}>
        Blije tani — nis më {formatDate(deri)}, kur mbaron aksesi që ke. Periudha e re i
        shtohet asaj; asnjë ditë nuk humbet dhe nuk tarifohesh deri atëherë.
      </p>

      <div style={{ display: "flex", gap: 8 }}>
        {PLANS.map((p) => (
          <button
            key={p.id}
            onClick={() => onPick(p.id)}
            disabled={Boolean(busy)}
            className="ag-press"
            style={{
              ...sx.bareButton,
              flex: 1,
              padding: "11px 10px",
              borderRadius: radii.md,
              border: "1px solid rgba(255,255,255,0.26)",
              background: p.best ? "rgba(224,169,60,0.16)" : "transparent",
              color: "#fff",
              fontSize: 13,
              fontWeight: 700,
              opacity: busy ? 0.55 : 1,
              cursor: busy ? "default" : "pointer",
            }}
          >
            {busy === p.id ? "Pritni…" : `${p.label} · ${p.price}`}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Buton mbi sfondin e errët të kartës — i njëjti stil për të dy veprimet. */
function DarkButton({ onClick, disabled, children }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        ...sx.bareButton,
        width: "100%",
        marginTop: 14,
        padding: 12,
        borderRadius: radii.pill,
        border: "1px solid rgba(255,255,255,0.26)",
        color: "#fff",
        fontSize: 13.5,
        fontWeight: 700,
        opacity: disabled ? 0.55 : 1,
        cursor: disabled ? "default" : "pointer",
      }}
    >
      {children}
    </button>
  );
}

/**
 * Ku anulohet vërtet abonimi.
 *
 * Nuk ka buton "Anulo" këtu me qëllim: abonimi kalon përmes In-App Purchase,
 * dhe si Apple ashtu edhe Google e mbajnë anulimin te cilësimet e pajisjes.
 * Një buton brenda aplikacionit do të premtonte diçka që s'e bën dot — do të
 * ndalte vetëm aksesin, ndërsa faturimi te dyqani do të vazhdonte.
 */
function ManageNotice() {
  return (
    <div
      style={{
        display: "flex",
        gap: 9,
        alignItems: "flex-start",
        background: "rgba(255,255,255,0.07)",
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: radii.md,
        padding: "11px 13px",
        marginTop: 14,
      }}
    >
      <ExternalLink size={14} color="rgba(255,255,255,0.6)" style={{ flexShrink: 0, marginTop: 2 }} />
      <span style={{ color: "rgba(255,255,255,0.72)", fontSize: 11.5, lineHeight: 1.55 }}>
        Menaxho ose anulo nga <strong style={{ color: "#fff" }}>{cancelPath()}</strong>, të paktën
        24 orë para përfundimit.
      </span>
    </div>
  );
}

function Line({ label, value }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        padding: "8px 0",
        borderTop: "1px solid rgba(255,255,255,0.10)",
      }}
    >
      <span style={{ color: "rgba(255,255,255,0.6)", fontSize: 13 }}>{label}</span>
      <span style={{ color: "#fff", fontSize: 13.5, fontWeight: 600 }}>{value}</span>
    </div>
  );
}
