import { useCallback, useEffect, useState } from "react";
import { Check, Gift, Plus, RefreshCw } from "lucide-react";
import { T, radii } from "../../../theme/tokens.js";
import { sx } from "../../../theme/styles.js";
import { MONTHS_SHORT } from "../../../lib/time.js";
import {
  addPromoCodes,
  deletePromoCode,
  fetchPromoCodes,
  updatePromoCode,
} from "../../../services/adminApi.js";
import { Empty, Field, Panel, PrimaryButton, TextArea, TextInput, inputStyle } from "../AdminUI.jsx";

/**
 * ═══════════════════════════════════════════════════════════════
 *  KODET E DHURATAVE
 * ═══════════════════════════════════════════════════════════════
 *
 * Klientja ka kodet e veta, të shtypura dhe të ndara me njerëz. Këtu i ngjit,
 * dhe pastaj i jep secilit sa ditë falas hap — 30 për njërin, 40 për tjetrin —
 * dhe deri kur mund të aktivizohet.
 *
 * ⚠️  KODET E DHJETORIT 2026 NUK DUKEN KËTU, DHE KJO ËSHTË E QËLLIMSHME.
 *
 *     Ato 300 kode u dhanë me një premtim të vetëm: akses deri më 5 janar
 *     2027. Nuk kanë ditë për t'u vendosur dhe nuk duhen prekur. Serveri i
 *     mban te një fushatë tjetër dhe asnjë buton i këtij tab-i nuk i arrin.
 *
 * ⚠️  NJË KOD I PËRDORUR NUK NDRYSHON DHE NUK FSHIHET.
 *
 *     Rreshti i tij është e vetmja provë se kujt iu dha dhurata. Fushat e tij
 *     dalin të mbyllura, dhe serveri e refuzon edhe po t'i dërgohet kërkesa
 *     me dorë.
 */

/** `2026-12-20` → `20 Dhj`. Pa vit kur është ky vit — rreshti është i ngushtë. */
function lexo(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const sivjet = new Date().getFullYear();
  return `${d} ${MONTHS_SHORT[m - 1]}${y === sivjet ? "" : ` ${y}`}`;
}

/**
 * A ka kaluar afati i aktivizimit?
 *
 * Dita e sotme ndërtohet nga ora vendase, jo nga `toISOString()`: në Tiranë
 * ajo e fundit kthen ende djeshmen deri në orën 01:00, dhe një kod i vlefshëm
 * do të shfaqej "i kaluar" për një orë çdo natë.
 */
function sot() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}
const kaluar = (iso) => Boolean(iso) && String(iso).slice(0, 10) < sot();

/** Fushë e vogël brenda rreshtit — numri i ditëve dhe data rrinë krah për krah. */
const vogel = {
  ...inputStyle,
  width: "100%",
  padding: "8px 10px",
  fontSize: 15,
};

export function CodesTab() {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(true);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(null);

  /* Forma e shtimit. */
  const [ngjitur, setNgjitur] = useState("");
  const [dite, setDite] = useState("30");
  const [afat, setAfat] = useState("10");
  const [shtim, setShtim] = useState(null);

  /** Përgjigjja e serverit → ekrani. E përbashkët nga të tria vendet që lexojnë. */
  const apliko = useCallback((res) => {
    setBusy(false);
    if (res.ok) {
      setItems(res.items);
      setReady(res.ready);
      setError(null);
    } else {
      setError(res.error);
    }
  }, []);

  const load = useCallback(() => fetchPromoCodes().then(apliko), [apliko]);

  /*
   * ⚠️  LEXIMI I PARË RRI KËTU, I SHKRUAR GJATË.
   *
   *     Një thirrje e thjeshtë `load()` brenda efektit do të ishte më e
   *     shkurtër, por shkruan gjendje para se vizatimi i parë të mbarojë dhe
   *     nis një cikël të dytë. Këtu asgjë nuk shkruhet derisa serveri të
   *     përgjigjet — dhe `anuluar` e mbyll rrugën kur tab-i mbyllet ndërkohë.
   */
  useEffect(() => {
    let anuluar = false;
    fetchPromoCodes().then((res) => {
      if (!anuluar) apliko(res);
    });
    return () => {
      anuluar = true;
    };
  }, [apliko]);

  const shto = async () => {
    setShtim(null);
    const res = await addPromoCodes({
      codes: ngjitur,
      days: dite === "" ? null : Number(dite),
      activateDays: afat === "" ? null : Number(afat),
    });

    if (!res.ok) {
      setShtim({ gabim: res.error });
      return;
    }

    /* Raporti është i plotë me qëllim: kush e ngjit një listë nga letra ka
       nevojë të dijë jo vetëm sa hynë, por cilët kode mbetën jashtë dhe pse. */
    setShtim({
      shtuar: res.added.length,
      dublikate: res.duplicates,
      gabuara: res.invalid,
    });
    if (res.added.length > 0) setNgjitur("");
    load();
  };

  /** Ruan një fushë të vetme të një kodi dhe e pasqyron rreshtin aty për aty. */
  const ruaj = async (code, patch) => {
    const res = await updatePromoCode(code, patch);
    if (res.ok && res.item) {
      setItems((prev) => prev.map((it) => (it.code === code ? res.item : it)));
    } else if (!res.ok) {
      setError(res.error);
    }
  };

  const hiq = async (code) => {
    if (!window.confirm(`Të hiqet kodi ${code}? Nuk është përdorur ende.`)) return;
    const res = await deletePromoCode(code);
    if (res.ok) setItems((prev) => prev.filter((it) => it.code !== code));
    else setError(res.error);
  };

  const perdorur = items.filter((it) => it.usedAt).length;

  return (
    <>
      <Panel
        title="Shto kode"
        note="Ngjiti kodet një për rresht. Ditët dhe afati vlejnë për të gjitha ato që shton tani — secilin mund ta ndryshosh më poshtë."
      >
        <Field label="Kodet" hint="8 shenja secili">
          <TextArea
            value={ngjitur}
            onChange={(e) => setNgjitur(e.target.value)}
            placeholder={"AB12CD34\nEF56GH78"}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            style={{ letterSpacing: 1.2, fontWeight: 700 }}
          />
        </Field>

        <div style={{ display: "flex", gap: 10 }}>
          <div style={{ flex: 1 }}>
            <Field label="Ditë falas" hint="p.sh. 30">
              <TextInput
                value={dite}
                onChange={(e) => setDite(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                placeholder="30"
              />
            </Field>
          </div>
          <div style={{ flex: 1 }}>
            <Field label="Afat aktivizimi" hint="ditë; bosh = pa afat">
              <TextInput
                value={afat}
                onChange={(e) => setAfat(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                placeholder="10"
              />
            </Field>
          </div>
        </div>

        <PrimaryButton onClick={shto} disabled={!ngjitur.trim()} style={{ width: "100%" }}>
          <Plus size={15} /> Shto kodet
        </PrimaryButton>

        {shtim && (
          <div style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.6, color: T.sub }}>
            {shtim.gabim ? (
              <span style={{ color: T.gold }}>{shtim.gabim}</span>
            ) : (
              <>
                <div style={{ color: T.ink, fontWeight: 700 }}>
                  {shtim.shtuar} kode u shtuan.
                </div>
                {shtim.dublikate?.length > 0 && (
                  <div>Ekzistonin tashmë: {shtim.dublikate.join(", ")}</div>
                )}
                {shtim.gabuara?.length > 0 && (
                  <div>Pa 8 shenja, u lanë jashtë: {shtim.gabuara.join(", ")}</div>
                )}
              </>
            )}
          </div>
        )}
      </Panel>

      <Panel
        title="Kodet"
        note={
          ready
            ? `${items.length} kode · ${perdorur} të përdorura`
            : "Mungon migrimi — hape 128_kodet_e_dhuratave.sql te phpMyAdmin."
        }
        action={
          <button
            onClick={() => {
              setBusy(true);
              load();
            }}
            aria-label="Rifresko"
            className="ag-press"
            style={{ ...sx.bareButton, color: T.sub, padding: 6, cursor: "pointer" }}
          >
            <RefreshCw size={15} />
          </button>
        }
      >
        {error && (
          <div style={{ color: T.gold, fontSize: 12.5, marginBottom: 10 }}>{error}</div>
        )}

        {busy && items.length === 0 && <Empty>Po lexohen…</Empty>}

        {!busy && items.length === 0 && (
          <Empty>Asnjë kod ende. Ngjiti më sipër.</Empty>
        )}

        {items.map((item) => (
          /*
           * ⚠️  ÇELËSI MBAN EDHE VLERAT, JO VETËM KODIN.
           *
           *     Fushat e rreshtit janë gjendje e tij; pa këtë, pas një ruajtjeje
           *     do të duhej një efekt që t’i rishkruante ato nga jashtë — dhe
           *     ai efekt nis një cikël të dytë vizatimi. Me çelëësin që ndryshon,
           *     React e rilind rreshtin me vlerat e reja, pa asnjë efekt.
           */
          <KodRresht
            key={`${item.code}:${item.days ?? ""}:${item.activateBy ?? ""}:${item.usedAt ?? ""}`}
            item={item}
            onSave={ruaj}
            onRemove={hiq}
          />
        ))}
      </Panel>
    </>
  );
}

/**
 * Një kod me fushat e tij.
 *
 * ⚠️  Shkruhet te serveri kur fusha HUMBET fokusin, jo me çdo shkronjë.
 *     Një kërkesë për çdo prekje tastiere do të dërgonte "3", pastaj "30" —
 *     dhe një kod do të mbetej me 3 ditë nëse përgjigjet mbërrijnë pa radhë.
 */
function KodRresht({ item, onSave, onRemove }) {
  const [dite, setDite] = useState(item.days === null ? "" : String(item.days));
  const [afat, setAfat] = useState(item.activateBy ?? "");
  const [ruajtur, setRuajtur] = useState(false);

  const perdorur = Boolean(item.usedAt);

  const shenje = () => {
    setRuajtur(true);
    setTimeout(() => setRuajtur(false), 1200);
  };

  const ruajDitet = () => {
    const vlera = dite === "" ? null : Number(dite);
    if (vlera === item.days) return;
    if (vlera !== null && (!Number.isInteger(vlera) || vlera < 1)) {
      setDite(item.days === null ? "" : String(item.days));
      return;
    }
    onSave(item.code, { days: vlera });
    shenje();
  };

  const ruajAfatin = (value) => {
    setAfat(value);
    if ((value || null) === (item.activateBy ?? null)) return;
    onSave(item.code, { activateBy: value || null });
    shenje();
  };

  /* Gjendja — një fjali e vetme, aty ku duhet parë. */
  let gjendja;
  if (perdorur) {
    gjendja = `Përdorur më ${lexo(item.usedAt)}${item.usedEmail ? ` · ${item.usedEmail}` : ""}`;
  } else if (item.days === null) {
    gjendja = "Pa ditë ende — nuk hap asgjë.";
  } else if (kaluar(item.activateBy)) {
    gjendja = `Afati kaloi më ${lexo(item.activateBy)}.`;
  } else {
    gjendja = `E lirë · ${item.days} ditë${
      item.activateBy ? ` · deri më ${lexo(item.activateBy)}` : " · pa afat"
    }`;
  }

  return (
    <div
      style={{
        padding: "11px 12px",
        background: T.bg,
        border: `1px solid ${T.line}`,
        borderRadius: radii.md,
        marginBottom: 8,
        opacity: perdorur ? 0.62 : 1,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 9 }}>
        <Gift size={15} color={perdorur ? T.faint : T.gold} style={{ flexShrink: 0 }} />
        <span
          style={{
            flex: 1,
            minWidth: 0,
            color: T.ink,
            fontSize: 15,
            fontWeight: 800,
            letterSpacing: 1.6,
          }}
        >
          {item.code}
        </span>
        {ruajtur && <Check size={15} color={T.gold} />}
        {!perdorur && (
          <button
            onClick={() => onRemove(item.code)}
            aria-label={`Hiq kodin ${item.code}`}
            className="ag-press"
            style={{ ...sx.bareButton, color: T.faint, fontSize: 12, padding: 4, cursor: "pointer" }}
          >
            Fshi
          </button>
        )}
      </div>

      {!perdorur && (
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <div style={{ flex: "0 0 92px" }}>
            <input
              value={dite}
              onChange={(e) => setDite(e.target.value.replace(/\D/g, "").slice(0, 4))}
              onBlur={ruajDitet}
              inputMode="numeric"
              placeholder="ditë"
              aria-label={`Ditë falas për kodin ${item.code}`}
              style={{ ...vogel, fontWeight: 700, textAlign: "center" }}
            />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <input
              type="date"
              value={afat}
              onChange={(e) => ruajAfatin(e.target.value)}
              aria-label={`Afati i aktivizimit për kodin ${item.code}`}
              style={vogel}
            />
          </div>
        </div>
      )}

      <div style={{ color: T.sub, fontSize: 12, lineHeight: 1.5 }}>{gjendja}</div>
    </div>
  );
}
