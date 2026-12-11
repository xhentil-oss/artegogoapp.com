/**
 * ═══════════════════════════════════════════════════════════════
 *  SKEDAR EXCEL I VËRTETË (.xlsx) — pa asnjë varësi
 * ═══════════════════════════════════════════════════════════════
 *
 * Eksporti i parë ishte CSV me BOM dhe me rreshtin `sep=;`. Të dyja ishin të
 * menduara, dhe bashkë prishnin pikërisht atë që secila donte të ndreqte:
 *
 *   · BOM-i i thotë Excel-it "ky skedar është UTF-8".
 *   · `sep=;` i thotë "ndarësi është pikëpresje".
 *
 * Kur `sep=` është rreshti i parë, Excel-i kalon te një rrugë tjetër leximi
 * dhe NUK e shikon më BOM-in: skedari lexohet me faqen e kodeve të Windows-it,
 * dhe `ë` bëhet `Ã«`. Klientja e pa më 11 dhjetor 2026 — «NÃ« provë»,
 * «Aktiv sÃ«». Pa `sep=`, kolonat binin të gjitha në një, ndaj zgjedhja ishte
 * mes dy të këqijave.
 *
 * Një `.xlsx` i heq të dyja pyetjet njëherësh: brenda tij teksti rri në XML me
 * `encoding="UTF-8"` të deklaruar, dhe kolonat janë kolona — nuk ka ndarës për
 * të marrë me mend. Bie edhe paralajmërimi «HUMBJE E MUNDSHME E TË DHËNAVE»,
 * që Excel-i e nxjerr për çdo CSV.
 *
 * ⚠️  PA SHEETJS, DHE JO NGA KOKËFORTËSIA.
 *
 *     SheetJS do të shtonte rreth 300 KB te paketa — te e njëjta paketë që
 *     ngarkon çdo njeri që hap NDIEJ-in për të dëgjuar një meditim, për hir të
 *     një butoni që e shtyp vetëm admini, rrallë. Këtu nevojiten vetëm dy
 *     gjëra: një ZIP pa ngjeshje dhe gjashtë skedarë XML. Rreth 2 KB.
 *
 * ⚠️  ZIP PA NGJESHJE (`method: 0`), me qëllim.
 *
 *     Ngjeshja do të kërkonte deflate — qindra rreshta, ose `CompressionStream`
 *     që nuk e ka çdo shfletues. Një listë me 500 përdorues zë rreth 80 KB të
 *     pangjeshur; nuk ka asnjë arsye ta ndërlikojmë për aq.
 */

/* ─────────────── ZIP ─────────────── */

/** Tabela e CRC-32 — ndërtohet një herë, kur duhet së pari. */
let CRC_TABELA = null;
function crcTabela() {
  if (CRC_TABELA) return CRC_TABELA;
  CRC_TABELA = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC_TABELA[i] = c >>> 0;
  }
  return CRC_TABELA;
}

function crc32(bytes) {
  const tabela = crcTabela();
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = tabela[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const enkodo = (text) => new TextEncoder().encode(text);

/**
 * Ndërton një arkiv ZIP me hyrje të pangjeshura.
 *
 * @param {{name: string, data: Uint8Array}[]} files
 * @returns {Blob}
 */
function zip(files) {
  const pjeset = [];
  const katalogu = [];
  let offset = 0;

  /*
   * Data dhe ora shkruhen si zero.
   *
   * Formati i vjetër i ZIP-it i ruan si MS-DOS, me hapa dy-sekondëshe dhe pa
   * zonë kohore. Vlera zero lexohet nga të gjithë; një datë e gabuar brenda
   * arkivit nuk i shërben askujt, ndërsa emri i skedarit e mban tashmë ditën.
   */
  const koha = 0;
  const data = 0;

  files.forEach((file) => {
    const emri = enkodo(file.name);
    const crc = crc32(file.data);
    const madhesia = file.data.length;

    const kokaLokale = new Uint8Array(30 + emri.length);
    const dv = new DataView(kokaLokale.buffer);
    dv.setUint32(0, 0x04034b50, true); // nënshkrimi
    dv.setUint16(4, 20, true); // version i nevojshëm
    dv.setUint16(6, 0x0800, true); // flamuri: emrat janë UTF-8
    dv.setUint16(8, 0, true); // metoda: e ruajtur
    dv.setUint16(10, koha, true);
    dv.setUint16(12, data, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, madhesia, true);
    dv.setUint32(22, madhesia, true);
    dv.setUint16(26, emri.length, true);
    dv.setUint16(28, 0, true); // pa fusha shtesë
    kokaLokale.set(emri, 30);

    pjeset.push(kokaLokale, file.data);
    katalogu.push({ emri, crc, madhesia, offset });
    offset += kokaLokale.length + madhesia;
  });

  const nisjaKatalogut = offset;
  katalogu.forEach((hyrje) => {
    const rresht = new Uint8Array(46 + hyrje.emri.length);
    const dv = new DataView(rresht.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true); // version i krijuesit
    dv.setUint16(6, 20, true); // version i nevojshëm
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, koha, true);
    dv.setUint16(14, data, true);
    dv.setUint32(16, hyrje.crc, true);
    dv.setUint32(20, hyrje.madhesia, true);
    dv.setUint32(24, hyrje.madhesia, true);
    dv.setUint16(28, hyrje.emri.length, true);
    /*
     * ⚠️  ADRESA E KOKËS LOKALE, TE BAJTI 42 — pa të, arkivi është i prishur.
     *
     *     Kjo mungonte te shkrimi i parë, dhe pasoja nuk ishte një qeli e
     *     gabuar: çdo hyrje e katalogut tregonte nga skedari i parë, ndaj
     *     çdo çelës ZIP e lexonte arkivin si të dëmtuar. Excel-i do të kishte
     *     thënë vetëm "skedari nuk hapet", pa asnjë shenjë pse.
     */
    dv.setUint32(42, hyrje.offset, true);
    rresht.set(hyrje.emri, 46);
    pjeset.push(rresht);
    offset += rresht.length;
  });

  const fundi = new Uint8Array(22);
  const dvFundi = new DataView(fundi.buffer);
  dvFundi.setUint32(0, 0x06054b50, true);
  dvFundi.setUint16(8, katalogu.length, true);
  dvFundi.setUint16(10, katalogu.length, true);
  dvFundi.setUint32(12, offset - nisjaKatalogut, true);
  dvFundi.setUint32(16, nisjaKatalogut, true);
  pjeset.push(fundi);

  return new Blob(pjeset, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/* ─────────────── XML ─────────────── */

/**
 * ⚠️  XML-ja NUK I DURON DOT KARAKTERET E KONTROLLIT.
 *
 *     Një emër i ngjitur nga diku mund të sjellë një bajt kontrolli; Excel-i
 *     atëherë e shpall skedarin të dëmtuar dhe nuk e hap FARE — jo një qeli të
 *     prishur, por tërë dosjen e humbur. Prandaj hiqen para se të shkruhen.
 */
// eslint-disable-next-line no-control-regex
const KONTROLLET = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

const xml = (value) =>
  String(value ?? "")
    .replace(KONTROLLET, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** `A`, `B`, … `Z`, `AA` — emri i kolonës sipas numrit, duke nisur nga 1. */
function shkronjaKolones(n) {
  let emri = "";
  let i = n;
  while (i > 0) {
    const mbetja = (i - 1) % 26;
    emri = String.fromCharCode(65 + mbetja) + emri;
    i = Math.floor((i - mbetja) / 26);
  }
  return emri;
}

/**
 * `Date` → numri serial i Excel-it.
 *
 * ⚠️  NISJA ËSHTË 30 DHJETOR 1899, JO 1 JANARI 1900. Excel-i mban një gabim
 *     të vjetër të Lotus-it — e quan 1900 vit të brishtë ndonëse nuk është —
 *     dhe zhvendosja prej dy ditësh e mbyll atë llogari. Me 1 janarin, çdo
 *     datë do të dilte dy ditë më parë.
 *
 * Koha hiqet: data llogaritet me orën vendase, që një regjistrim i orës 01:00
 * të mos bjerë te dita e djeshme.
 */
function serialDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const vetemDita = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((vetemDita - Date.UTC(1899, 11, 30)) / 86400000);
}

/**
 * Një qeli.
 *
 * ⚠️  TEKSTI SHKRUHET SI `inlineStr`, jo si tabelë vargjesh e përbashkët.
 *     Tabela e përbashkët (`sharedStrings.xml`) kursen vend kur i njëjti tekst
 *     përsëritet shumë; te një listë përdoruesish pothuaj asgjë nuk përsëritet,
 *     dhe do të shtonte një skedar të tërë e një nivel treguesish për asgjë.
 */
function qeli(ref, value, lloj) {
  if (value === null || value === undefined || value === "") return "";

  if (lloj === "number") {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    return `<c r="${ref}" s="2"><v>${n}</v></c>`;
  }

  if (lloj === "date") {
    const serial = serialDate(value);
    if (serial === null) return "";
    return `<c r="${ref}" s="3"><v>${serial}</v></c>`;
  }

  return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}

/**
 * Gjerësia e një kolone, sipas përmbajtjes.
 *
 * Pa të, çdo kolonë del e ngushtë njësoj dhe datat shfaqen si `########` —
 * pikërisht ajo që pa klientja te skedari i parë.
 */
function gjeresia(column, rows) {
  /* Datat kanë gjerësi të njohur; `String(Date)` është fjali e tërë. */
  if (column.type === "date") return 12;

  const gjate = rows.reduce((max, row) => {
    const text = row[column.key];
    return Math.max(max, text === null || text === undefined ? 0 : String(text).length);
  }, String(column.label).length);
  return Math.min(Math.max(gjate + 3, 10), 44);
}

/* ─────────────── skedari ─────────────── */

const KREU = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/**
 * Ndërton një libër pune me një fletë të vetme.
 *
 * @param {{key: string, label: string, type?: "text"|"number"|"date"}[]} columns
 * @param {object[]} rows
 * @param {string} [sheetName] emri i fletës, siç duket te skeda poshtë
 * @returns {Blob} skedari `.xlsx`, gati për shkarkim
 */
export function toXlsx(columns, rows, sheetName = "Lista") {
  const kolonat = columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${gjeresia(c, rows)}" customWidth="1"/>`)
    .join("");

  const kryeRreshti = columns
    .map((c, i) => `<c r="${shkronjaKolones(i + 1)}1" s="1" t="inlineStr"><is><t>${xml(c.label)}</t></is></c>`)
    .join("");

  const trupi = rows
    .map((row, r) => {
      const nr = r + 2;
      const qelite = columns
        .map((c, i) => qeli(`${shkronjaKolones(i + 1)}${nr}`, row[c.key], c.type ?? "text"))
        .join("");
      return `<row r="${nr}">${qelite}</row>`;
    })
    .join("");

  const fundi = `${shkronjaKolones(columns.length)}${rows.length + 1}`;

  /*
   * Tri lehtësira që e bëjnë fletën të përdorshme pa asnjë klikim:
   * kreu ngrin në vend kur rrëshqet, filtrat janë gati, dhe gjerësitë janë
   * caktuar. Një listë me 500 rreshta pa to kërkon tri veprime çdo herë.
   */
  const fleta = `${KREU}
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0" tabSelected="1">
<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
</sheetView></sheetViews>
<cols>${kolonat}</cols>
<sheetData><row r="1">${kryeRreshti}</row>${trupi}</sheetData>
<autoFilter ref="A1:${fundi}"/>
</worksheet>`;

  /* `numFmtId="164"` është formati ynë i datës; ato nën 164 i ka Excel-i. */
  const stilet = `${KREU}
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF1A1A2E"/><name val="Calibri"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF4E6C8"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
</styleSheet>`;

  const libri = `${KREU}
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${xml(sheetName).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const lidhjet = `${KREU}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rrenja = `${KREU}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const llojet = `${KREU}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  return zip([
    { name: "[Content_Types].xml", data: enkodo(llojet) },
    { name: "_rels/.rels", data: enkodo(rrenja) },
    { name: "xl/workbook.xml", data: enkodo(libri) },
    { name: "xl/_rels/workbook.xml.rels", data: enkodo(lidhjet) },
    { name: "xl/styles.xml", data: enkodo(stilet) },
    { name: "xl/worksheets/sheet1.xml", data: enkodo(fleta) },
  ]);
}

/**
 * E ruan një `Blob` si skedar te pajisja.
 *
 * ⚠️  Adresa e objektit LIROHET pas pak, jo menjëherë. Te Safari-ja, një
 *     `revokeObjectURL` i thirrur në të njëjtin çast me klikimin e anulon
 *     shkarkimin para se të nisë.
 *
 * @returns {boolean} `false` kur shfletuesi nuk e mbështet
 */
export function downloadBlob(filename, blob) {
  try {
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
