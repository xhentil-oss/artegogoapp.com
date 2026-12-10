/**
 * ═══════════════════════════════════════════════════════════════
 *  CSV PËR EXCEL — dhe pse nuk është thjesht "tekst me presje"
 * ═══════════════════════════════════════════════════════════════
 *
 * Tri gjëra e ndajnë një skedar që hapet si duhet nga një që hapet si rrëmujë,
 * dhe të tria duken vetëm te Excel-i i Windows-it:
 *
 *   1. BOM-i. Pa tri bajtët e parë, Excel-i e lexon skedarin si ANSI dhe çdo
 *      `ë` e `ç` bëhet shenjë e çuditshme. Shqipja nuk hapet dot pa të.
 *
 *   2. `sep=;`. Excel-i e zgjedh ndarësin sipas gjuhës së Windows-it, jo sipas
 *      skedarit: te një sistem shqip ai pret `;`, dhe një skedar me presje
 *      bie i tëri në një kolonë të vetme. Rreshti i parë ia thotë
 *      shprehimisht, dhe atëherë gjuha nuk ka më rëndësi.
 *
 *   3. Mbrojtja nga formulat. Shih `mbroj()`.
 */

/**
 * ⚠️  VLERAT QË NISIN ME `= + - @` JANË FORMULA PËR EXCEL-IN.
 *
 *     Emri dhe email-i vijnë nga vetë përdoruesi — kushdo mund të regjistrohet
 *     me emrin `=HYPERLINK("http://...","Kliko")`, dhe ai tekst do të
 *     ekzekutohej te kompjuteri i adminit sapo të hapej skedari. Nuk është
 *     rast teorik; është mënyra e njohur e sulmit mbi eksportet.
 *
 *     Zgjidhja standarde: një apostrof përpara. Excel-i e trajton si tekst
 *     dhe nuk e tregon fare apostrofin te qelia.
 */
function mbroj(text) {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/**
 * Shenja e rendit të bajtëve, e shkruar me kod dhe jo si shenjë e padukshme
 * brenda tekstit: te redaktori ajo nuk duket fare, dhe një kopjim i pakujdesshëm
 * do ta hiqte pa e vënë re askush — derisa dikush të hapte skedarin dhe të
 * shihte `Ã«` në vend të `ë`.
 */
const BOM = String.fromCharCode(0xfeff);

/** Një qeli: gjithmonë me thonjëza, me thonjëzat e brendshme të dyfishuara. */
function qeli(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${mbroj(text).replace(/"/g, '""')}"`;
}

/**
 * Ndërton skedarin.
 *
 * @param {{key: string, label: string}[]} columns  kolonat, sipas rendit
 * @param {object[]} rows                           rreshtat
 * @returns {string} teksti i plotë, gati për shkarkim
 */
export function toCsv(columns, rows) {
  const krye = columns.map((c) => qeli(c.label)).join(";");
  const trupi = rows.map((row) => columns.map((c) => qeli(row[c.key])).join(";"));
  /* CRLF: Excel-i i vjetër nuk i njeh rreshtat me vetëm `\n`. */
  return `${BOM}sep=;\r\n${[krye, ...trupi].join("\r\n")}\r\n`;
}

/**
 * E ruan tekstin si skedar te pajisja.
 *
 * ⚠️  Adresa e objektit LIROHET pas pak, jo menjëherë. Te Safari-ja, një
 *     `revokeObjectURL` i thirrur në të njëjtin çast me klikimin e anulon
 *     shkarkimin para se të nisë.
 *
 * @returns {boolean} `false` kur shfletuesi nuk e mbështet
 */
export function downloadText(filename, text, mime = "text/csv;charset=utf-8") {
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

/** `2026-12-10` — për emrin e skedarit, që renditja alfabetike të jetë kohore. */
export const dataSot = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
