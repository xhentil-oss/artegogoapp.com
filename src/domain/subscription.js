/**
 * ABONIMI — model freemium me provë falas.
 *
 * Logjikë e pastër: merr një regjistrim abonimi dhe një datë, kthen gjendjen.
 * Asnjë React, asnjë ruajtje — kështu rrjedha testohet pa hapur aplikacionin,
 * dhe zëvendësimi me Stripe prek vetëm shtresën që e thërret.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Sa ditë zgjat prova falas — seksioni 8: "3 ditë provë falas". */
export const TRIAL_DAYS = 3;

/**
 * Planet sipas seksionit 8.
 *
 * Vjetori: 228 / 12 = 19€ në muaj, kundrejt 24 × 12 = 288 — pra 21% më lirë.
 * `monthly` mbahet si numër dhe jo si tekst, që kursimi të llogaritet e të mos
 * shkruhet me dorë; një përqindje e shtypur ngec sapo ndryshon çmimi.
 */
export const PLANS = [
  { id: "month", label: "Mujor",  price: "24€",  periodDays: 30,  amount: 24,  monthly: 24 },
  { id: "year",  label: "Vjetor", price: "228€", periodDays: 365, amount: 228, monthly: 228 / 12, best: true },
];

/** Sa përqind kursen ky plan kundrejt atij mujor. */
export function savingsPercent(plan) {
  const monthly = PLANS.find((p) => p.id === "month").monthly;
  return Math.round((1 - plan.monthly / monthly) * 100);
}

/**
 * Çmimi i kartelës, në dy rreshta.
 *
 * Vjetori i mban të dyja shifrat me të zeza — totali dhe sa bie në muaj —
 * sepse pa të dytën 228 duket shumë kundrejt 24. `sub` rri në një rresht të
 * vetin: i gjithë vargu te një rresht i vetëm do të thyhej në tri rreshta te
 * kartela 167 px e gjerë.
 *
 * `price` mbetet i shkurtër ("228€") sepse e përdor butoni i pagesës —
 * "Paguaj tani · 228€/vjetore (19€/muaj)" nuk është buton, është fjali.
 */
export function planPrice(plan) {
  if (plan.id === "month") return { main: plan.price, sub: null };
  return { main: `${plan.price}/vjetore`, sub: `(${perMonthLabel(plan)}/muaj)` };
}

/**
 * Sa bie në muaj, pa "≈" kur pjesëtimi është i plotë.
 *
 * 228 / 12 bën saktësisht 19, ndaj një "≈19€" do të shtonte një pasiguri që
 * nuk ekziston. Me një çmim tjetër, që nuk pjesëtohet, shenja kthehet vetë.
 */
function perMonthLabel(plan) {
  const perMonth = Math.round(plan.monthly);
  const afersi = Math.abs(plan.monthly - perMonth) < 0.005 ? "" : "≈";
  return `${afersi}${perMonth}€`;
}

/** Teksti nën çmimin e planit: "/muaj" ose "21% zbritje". */
export function planNote(plan) {
  if (plan.id === "month") return "/muaj";
  return `${savingsPercent(plan)}% zbritje`;
}

export const planById = (id) => PLANS.find((p) => p.id === id) ?? PLANS[0];

/**
 * Tre hapat e timeline-it të provës (seksioni 8) — Sot → kujtesë → faturim.
 *
 * Etiketat rrjedhin nga `TRIAL_DAYS`, që të mos ngelen pas nëse kohëzgjatja e
 * provës ndryshon: një timeline i shkruar me dorë do të vazhdonte të thoshte
 * "Dita 3" edhe pasi prova të bëhej 7-ditore.
 */
export function trialTimeline(subscription = null) {
  /*
   * Datat e vërteta, kur abonimi ekziston.
   *
   * ⚠️  Pa këtë, timeline-i ishte dekor: "Dita 2" mbetej "Dita 2" edhe pasi
   *     prova kishte nisur, dhe përdoruesi nuk mësonte kurrë KUR do të
   *     tarifohej. Tani, sapo prova nis, hapat tregojnë data konkrete dhe ai
   *     që ka kaluar shënohet i kryer.
   */
  const start = subscription?.startedAt ? new Date(subscription.startedAt) : null;
  const now = start ? effectiveNow(subscription) : null;

  const dateFor = (dayOffset) => {
    if (!start) return null;
    const at = new Date(start.getTime() + dayOffset * DAY_MS);
    return at;
  };

  /** `Sot`, ose `3 shtator` kur dita ka kaluar apo është e ardhme. */
  const label = (fallback, dayOffset) => {
    const at = dateFor(dayOffset);
    if (!at) return fallback;
    if (at.toDateString() === now.toDateString()) return "Sot";
    return formatDate(at);
  };

  const done = (dayOffset) => {
    const at = dateFor(dayOffset);
    return Boolean(at) && now > at;
  };

  return [
    {
      id: "start",
      day: label("Sot", 0),
      title: "Fillon prova falas",
      detail: "Zhbllokon gjithçka.",
      done: done(0),
    },
    {
      id: "remind",
      day: label(`Dita ${TRIAL_DAYS - 1}`, TRIAL_DAYS - 1),
      title: "Të kujtojmë",
      detail: start
        ? "Njoftim në pajisje që prova po mbaron."
        : "Njoftim që prova po mbaron.",
      done: done(TRIAL_DAYS - 1),
    },
    {
      id: "bill",
      day: label(`Dita ${TRIAL_DAYS}`, TRIAL_DAYS),
      title: "Fillon abonimi",
      detail: "Tarifohesh vetëm nëse s'ke anuluar.",
      done: done(TRIAL_DAYS),
    },
  ];
}

/**
 * Përkthen gjendjen e serverit në regjistrimin që njeh aplikacioni.
 *
 * ⚠️  Serveri mban `status`, `startedAt`, `endsAt`; aplikacioni mendon me
 *     `trialEndsAt` dhe llogarit vetë periudhat. Përkthimi bëhet vetëm këtu.
 *
 *     Për një provë, `endsAt` ËSHTË fundi i provës. Për një abonim të paguar,
 *     prova ka kaluar, ndaj `trialEndsAt` nxirret nga data e nisjes — kështu
 *     `describeSubscription` e klasifikon saktë si "aktiv" dhe jo si "provë".
 */
export function fromServer(state) {
  if (!state?.startedAt) return null;

  const startedAt = new Date(state.startedAt);
  const trialEndsAt =
    state.status === "trial" && state.endsAt
      ? new Date(state.endsAt)
      : new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS);

  return {
    planId: state.planId ?? "year",
    startedAt: startedAt.toISOString(),
    trialEndsAt: trialEndsAt.toISOString(),
    cancelled: Boolean(state.cancelled),
    cancelledAt: state.cancelledAt ? new Date(state.cancelledAt).toISOString() : null,
    /* Ora demo nuk vjen nga serveri — ajo është mjet i pajisjes. */
    offsetDays: 0,
    /* E vërteta e aksesit, ashtu siç e tha serveri. */
    serverIsPremium: Boolean(state.isPremium),
    serverStatus: state.status ?? null,
    trialUsed: Boolean(state.trialUsed),
    endsAt: state.endsAt ?? null,

    /*
     * ⚠️  `cancelled` dhe `renewsAtEnd` nuk janë e njëjta gjë.
     *
     *     E para thotë "u shtyp anulimi te ky aplikacion". E dyta thotë "karta
     *     do të tarifohet sërish", dhe e di vetëm Stripe. Ndahen kur anulimi
     *     bëhet nga paneli i faturimit, ose kur një pagesë e dështuar e mbyll
     *     abonimin pa e prekur askush butonin — dhe pikërisht atëherë ekrani
     *     duhet të thotë të vërtetën, jo atë që mban mend databaza jonë.
     */
    renewsAtEnd: state.renewsAtEnd !== false,

    /* Kush e mban faturimin: `stripe`, ose `null` kur abonimi s'ka kaluar atje. */
    provider: state.provider ?? null,
  };
}

/* ─────────────── muaji falas i dhjetorit ─────────────── */

/**
 * Fushata e vetme: 4 dhjetor 2026 – 5 janar 2027, vetëm me kod.
 *
 * ⚠️  NISJA U ZHVENDOS NGA 5 NË 4 DHJETOR, me kërkesë të klientes (4 dhjetor
 *     2026), që të mund të bëjë prova para se fushata të shkojë te njerëzit.
 *     Mbarimi NUK u prek: 5 janar 2027 mbetet.
 *
 * ⚠️  KËTO DATA JANË VETËM PËR PAMJEN — vendosin nëse shfaqet kutia e kodit.
 *     Fjala e fundit është e serverit (`api/src/routes/subscription.js`), i
 *     cili i ka të vetat: ora e telefonit nuk hap asgjë.
 *
 *     Nëse ndryshojnë, duhen ndryshuar te të dy vendet.
 */
export const PROMO_FROM = new Date("2026-12-04T00:00:00+01:00");
export const PROMO_UNTIL = new Date("2027-01-05T23:59:59+01:00");

/**
 * A është kjo oferta ende e hapur?
 *
 * ⚠️  NUK E VENDOS MË NËSE SHFAQET KUTIA E KODIT (11 dhjetor 2026).
 *
 *     Kutia rri gjithmonë, sepse kodet e panelit krijohen kur të duash dhe
 *     secili mban ditët e veta. Kjo funksion mbetet si gjurmë e dritares së
 *     fushatës së dhjetorit, të cilën serveri vazhdon ta zbatojë për të.
 */
export const promoOpen = (now = new Date()) => now >= PROMO_FROM && now <= PROMO_UNTIL;

/** Krijon një abonim të ri, që nis me provën falas. */
export function startSubscription(planId, now = new Date()) {
  const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY_MS);
  return {
    planId,
    startedAt: now.toISOString(),
    trialEndsAt: trialEndsAt.toISOString(),
    cancelled: false,
    /** Vetëm për demonstrim: sa ditë përpara "zhvendoset ora". */
    offsetDays: 0,
  };
}

/**
 * Fundi i periudhës së parë që mbaron PAS datës së dhënë.
 *
 * Për një abonim aktiv, thirret me datën e sotme → jep faturimin e radhës.
 * Për një abonim të anuluar, thirret me datën e ANULIMIT → jep fundin e
 * periudhës që ishte paguar atëherë. Ky dallim është thelbësor: po të
 * llogaritej nga data e sotme, një abonim i anuluar nuk do të skadonte kurrë.
 */
function periodEndAfter(subscription, date) {
  const period = planById(subscription.planId).periodDays * DAY_MS;
  let end = new Date(subscription.trialEndsAt).getTime();
  while (end <= date.getTime()) end += period;
  return new Date(end);
}

/** Data efektive, duke përfshirë zhvendosjen e demonstrimit. */
export const effectiveNow = (subscription, now = new Date()) =>
  new Date(now.getTime() + (subscription?.offsetDays ?? 0) * DAY_MS);

const daysBetween = (from, to) => Math.max(0, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));

/**
 * Gjendja e plotë e abonimit.
 *
 * @returns {{
 *   status: "none"|"trial"|"active"|"cancelled"|"expired",
 *   isPremium: boolean, plan: object|null,
 *   daysLeft: number, accessUntil: Date|null, renewsAt: Date|null
 * }}
 */
export function describeSubscription(subscription, now = new Date()) {
  if (!subscription) {
    return { status: "none", isPremium: false, plan: null, daysLeft: 0, accessUntil: null, renewsAt: null };
  }

  const at = effectiveNow(subscription, now);
  const plan = planById(subscription.planId);

  /*
   * ⚠️  KUR SERVERI E KA DHËNË FUNDIN, AI ËSHTË FUNDI. PIKË.
   *
   *     Llogaritja poshtë e nxjerr datën nga `startedAt + 3 ditë`, duke
   *     supozuar se çdo abonim nis me provë. Për një abonim të paguar sot
   *     drejtpërdrejt, ajo jep tri ditë në vend të një muaji — dhe profili i
   *     shkruante klientes «Aksesi mbaron pas 3 ditë · 23 nëntor 2026» për një
   *     muaj që ishte paguar vërtet dhe që te Stripe mbaronte më 20 dhjetor.
   *     Numrat e saktë ekzistonin; ekrani thjesht nuk i lexonte.
   *
   *     `endsAt` vjen nga `subscription_end_at`, të cilën serveri e kopjon nga
   *     Stripe. Ajo e di muajin, vitin, ditët e mbetura nga një ndryshim plani,
   *     kuponat dhe zonën kohore të faturimit — gjëra që një shumëzim me 30
   *     nuk i di dot. Mujori, vjetori dhe dhurata kalojnë të treja këtej.
   *
   *     Rruga e vjetër mbetet vetëm për regjistrime pa `endsAt`: demonstrimi
   *     me orë të zhvendosur dhe abonimet e dyqaneve.
   */
  if (subscription.endsAt && subscription.serverStatus) {
    const fundi = new Date(subscription.endsAt);
    if (!Number.isNaN(fundi.getTime())) {
      if (at >= fundi) {
        return { status: "expired", isPremium: false, plan, daysLeft: 0, accessUntil: null, renewsAt: null };
      }

      /* Dhurata nuk rinovohet kurrë; një abonim i anuluar as ai. Të dyja
         tregojnë "aksesi deri më", jo "faturimi i radhës". */
      const paRinovim =
        subscription.serverStatus === "promo" ||
        subscription.serverStatus === "cancelled" ||
        subscription.renewsAtEnd === false;

      return {
        status:
          subscription.serverStatus === "promo"
            ? "promo"
            : /*
               * ⚠️  `scheduled` VJEN PARA `paRinovim`, dhe rendi ka rëndësi.
               *
               *     Është një abonim i blerë përpara kohe, që nis kur mbaron
               *     aksesi i sotëm. Rinovimi i tij është i ndezur, ndaj nuk
               *     bie te `paRinovim` — por pa këtë degë do të lexohej thjesht
               *     "active", dhe kartela do të shkruante «Rinovohet pas» për
               *     një abonim që ende nuk ka nisur e as nuk është tarifuar.
               */
              subscription.serverStatus === "scheduled"
              ? "scheduled"
              : paRinovim
                ? "cancelled"
                : subscription.serverStatus === "trial"
                  ? "trial"
                  : "active",
        isPremium: true,
        plan,
        daysLeft: daysBetween(at, fundi),
        accessUntil: paRinovim ? fundi : null,
        renewsAt: paRinovim ? null : fundi,
      };
    }
  }

  const trialEnds = new Date(subscription.trialEndsAt);
  const inTrial = at < trialEnds;

  /* Anulimi nuk e pret aksesin menjëherë: vlen deri në fund të periudhës
     së paguar — ose deri në fund të provës, nëse ende s'ka nisur faturimi.
     Matet nga MOMENTI I ANULIMIT, jo nga sot. */
  if (subscription.cancelled) {
    const cancelledAt = new Date(subscription.cancelledAt ?? subscription.startedAt);
    const accessUntil =
      cancelledAt < trialEnds ? trialEnds : periodEndAfter(subscription, cancelledAt);
    const stillValid = at < accessUntil;
    return {
      status: stillValid ? "cancelled" : "expired",
      isPremium: stillValid,
      plan,
      daysLeft: stillValid ? daysBetween(at, accessUntil) : 0,
      accessUntil,
      renewsAt: null,
    };
  }

  const renewsAt = periodEndAfter(subscription, at);
  return {
    status: inTrial ? "trial" : "active",
    isPremium: true,
    plan,
    daysLeft: inTrial ? daysBetween(at, trialEnds) : daysBetween(at, renewsAt),
    accessUntil: null,
    renewsAt,
  };
}

/** Etiketat në shqip për çdo gjendje. */
export const STATUS_LABEL = {
  none: "Llogari Falas",
  trial: "Provë falas",
  active: "Premium aktiv",
  promo: "Muaji falas",
  /* Aksesi ËSHTË aktiv — ajo që pret është fatura, jo e drejta për të dëgjuar. */
  scheduled: "Premium aktiv",
  cancelled: "Anuluar",
  expired: "Skaduar",
};

const MONTHS_SQ = [
  "janar", "shkurt", "mars", "prill", "maj", "qershor",
  "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor",
];

/**
 * Data në shqip, e formatuar me dorë.
 *
 * `toLocaleDateString("sq-AL")` nuk është i besueshëm: shumë browser-a nuk
 * kanë të dhënat e gjuhës shqipe dhe bien te anglishtja pa paralajmërim.
 */
export const formatDate = (date) => {
  if (!date) return "";

  /*
   * ⚠️  PRANON EDHE TEKST, JO VETËM `Date`.
   *
   *     Deri më 11 dhjetor 2026 ky funksion thirrte `date.getDate()` mbi
   *     çfarëdo që i jepej. Çdo datë që vjen nga serveri është tekst ISO — JSON
   *     nuk ka tip date — dhe një tekst nuk e ka atë metodë. Rezultati nuk
   *     ishte një datë e shtrembër: ishte një përjashtim gjatë vizatimit, dhe
   *     meqë aplikacioni s’ka rrjetë sigurie për gabime, React e hoqi të gjithë
   *     pemën — ekran bosh. E pa klientja kur shtypi «Zgjat abonimin».
   *
   *     Prandaj kthimi bëhet këtu, një herë, për të gjitha thirrësit.
   */
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";

  return `${d.getDate()} ${MONTHS_SQ[d.getMonth()]} ${d.getFullYear()}`;
};
