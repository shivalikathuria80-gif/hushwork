// Reads and writes office files with what the browser already has (no big library): a .docx, .xlsx or .pptx is a zip of XML, and browsers can unzip.
// PDFs are the exception: reading them needs unpdf, loaded only when one is opened. Reading takes the text and the tables, not the looks.
const decode = (bytes) => new TextDecoder().decode(bytes);
const encode = (text) => new TextEncoder().encode(text);
const UNPACKED_MAX = 80_000_000; // a small zip can unpack to gigabytes on purpose

// ---- zip -------------------------------------------------------------------------------------------------------------------------------------
async function pipe(bytes, stream, max = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error("That file is too big when unpacked."); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// Returns { names, text(name) }. Only the parts asked for are unpacked.
export async function unzip(buffer) {
  const bytes = new Uint8Array(buffer); const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("This file is damaged, locked with a password, or not really an Office file.");
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0 && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; i -= 1) {
    const nameSize = view.getUint16(at + 28, true);
    entries.set(decode(bytes.subarray(at + 46, at + 46 + nameSize)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
    at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  let budget = UNPACKED_MAX;
  return {
    names: [...entries.keys()],
    async text(name) {
      const one = entries.get(name);
      if (!one) return "";
      const from = one.start + 30 + view.getUint16(one.start + 26, true) + view.getUint16(one.start + 28, true);
      const raw = bytes.subarray(from, from + one.size);
      const out = one.method === 0 ? raw : await pipe(raw, new DecompressionStream("deflate-raw"), budget);
      budget -= out.length;
      return decode(out);
    },
  };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function zip(files, type) {
  const parts = []; const index = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const title = encode(name); const plain = encode(text); const packed = await pipe(plain, new CompressionStream("deflate-raw"));
    const fields = (view, o) => { view.setUint16(o, 20, true); view.setUint16(o + 2, 0x0800, true); view.setUint16(o + 4, 8, true); view.setUint32(o + 6, 0x00210000, true); view.setUint32(o + 10, crc32(plain), true); view.setUint32(o + 14, packed.length, true); view.setUint32(o + 18, plain.length, true); view.setUint16(o + 22, title.length, true); };
    const local = new DataView(new ArrayBuffer(30)); local.setUint32(0, 0x04034b50, true); fields(local, 4);
    const central = new DataView(new ArrayBuffer(46)); central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); fields(central, 6); central.setUint32(42, at, true);
    parts.push(local, title, packed); index.push(central, title);
    at += 30 + title.length + packed.length;
  }
  const count = Object.keys(files).length; const size = index.reduce((sum, one) => sum + one.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end], { type });
}

// ---- XML words -------------------------------------------------------------------------------------------------------------------------------
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (all, code) => {
  if (code[0] !== "#") return NAMED[code.toLowerCase()] ?? all;
  const number = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
  return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : "";
});
const escape = (text) => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"]/g, (one) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[one]);
const attr = (tag, name) => { const hit = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return hit ? unescape(hit[1]) : ""; };

// ---- reading ---------------------------------------------------------------------------------------------------------------------------------
async function readDocx(zipped) {
  const xml = await zipped.text("word/document.xml");
  const out = []; let line = ""; let head = ""; let row = null; let inText = false;
  for (const [token, tag, words] of xml.matchAll(/<(\/?[\w:]+)[^>]*>|([^<]+)/g)) {
    if (words !== undefined) { if (inText) line += unescape(words); continue; }
    const selfClosed = token.endsWith("/>");
    if (tag === "w:t") inText = !selfClosed;
    else if (tag === "/w:t") inText = false;
    else if (tag === "w:tab" && line) line += "\t";
    else if (tag === "w:br") line += "\n";
    else if (tag === "w:pStyle") { const level = /^Heading(\d)|^Title$/i.exec(attr(token, "w:val")); if (level) head = `${"#".repeat(Number(level[1] ?? 1))} `; }
    else if (tag === "w:numPr" && !head) head = "- ";
    else if (tag === "w:tr") row = [""];
    else if (tag === "/w:tc" && row) row.push("");
    else if (tag === "/w:tr" && row) { out.push(`| ${row.slice(0, -1).join(" | ")} |`); row = null; }
    else if (tag === "/w:p") { if (row) row[row.length - 1] += (row.at(-1) && line ? " " : "") + line.trim(); else if (line.trim()) out.push(head + line.trim()); line = ""; head = ""; }
  }
  return out.join("\n");
}

const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const column = (ref) => { let n = 0; for (const c of ref.replace(/\d+/g, "")) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
function excelDate(number, from1904) {
  const time = new Date(Math.round((number - (from1904 ? 24107 : 25569)) * 86400) * 1000);
  return Number.isNaN(time.getTime()) ? number : time.toISOString().replace("T00:00:00.000Z", "").replace(/:00\.000Z$|\.000Z$/, "").replace("T", " ");
}

// { SheetName: [[cell, ...], ...] }. Numbers stay numbers, dates become 2026-05-31, a formula Excel has not worked out yet stays "=SUM(...)".
export async function readSheets(buffer) {
  const zipped = await unzip(buffer);
  const book = await zipped.text("xl/workbook.xml"); const rels = await zipped.text("xl/_rels/workbook.xml.rels"); const styles = await zipped.text("xl/styles.xml");
  const strings = [...(await zipped.text("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((si) => [...(si[1] ?? "").replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => unescape(t[1])).join(""));
  const custom = new Set([...styles.matchAll(/<numFmt\s[^>]*>/g)].filter(([tag]) => /[dyhs]/i.test(attr(tag, "formatCode").replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""))).map(([tag]) => Number(attr(tag, "numFmtId"))));
  const isDate = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? "").matchAll(/<xf\s[^>]*>/g)].map(([tag]) => { const id = Number(attr(tag, "numFmtId")); return DATE_FORMATS.has(id) || custom.has(id); });
  const from1904 = /date1904="(1|true)"/.test(book);
  const targets = new Map([...rels.matchAll(/<Relationship\s[^>]*>/g)].map(([tag]) => [attr(tag, "Id"), attr(tag, "Target")]));
  const sheets = {};
  for (const [tag] of book.matchAll(/<sheet\s[^>]*>/g)) {
    const target = targets.get(attr(tag, "r:id")) ?? "";
    const xml = await zipped.text(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    const rows = [];
    for (const [, rowTag, body = ""] of xml.matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = []; const number = Number(attr(rowTag ?? "", "r")) || rows.length + 1;
      if (number > 200_000) break;
      for (const [, cellTag, inner = ""] of body.matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(cellTag ?? "", "r"); const type = attr(cellTag ?? "", "t");
        const value = /<v[^>]*>([^<]*)<\/v>/.exec(inner)?.[1]; const formula = /<f[^>]*>([^<]*)<\/f>/.exec(inner)?.[1];
        let cell = "";
        if (type === "inlineStr") cell = [...inner.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => unescape(t[1])).join("");
        else if (value === undefined) cell = formula ? `=${unescape(formula)}` : "";
        else if (type === "s") cell = strings[Number(value)] ?? "";
        else if (type === "b") cell = value === "1";
        else if (type === "str" || type === "e" || type === "d") cell = unescape(value);
        else cell = isDate[Number(attr(cellTag ?? "", "s"))] ? excelDate(Number(value), from1904) : Number(value);
        const place = ref ? column(ref) : row.length;
        if (place < 2000) { while (row.length < place) row.push(""); row[place] = cell; }
      }
      while (rows.length < number - 1 && rows.length < 200_000) rows.push([]);
      rows[number - 1] = row;
    }
    while (rows.length && !rows.at(-1).some((cell) => cell !== "")) rows.pop();
    sheets[attr(tag, "name") || `Sheet${Object.keys(sheets).length + 1}`] = rows;
  }
  return sheets;
}

async function readPptx(zipped) {
  const words = (xml) => [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g)].map((p) => [...(p[1] ?? p[2]).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => unescape(t[1])).join("")).filter((line) => line.trim());
  const number = (name) => Number(/(\d+)\.xml$/.exec(name)[1]);
  const slides = zipped.names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => number(a) - number(b));
  const out = [];
  for (const [i, name] of slides.entries()) {
    out.push(`## Slide ${i + 1}`, ...words(await zipped.text(name)));
    const note = /Target="\.\.\/(notesSlides\/[^"]+)"/.exec(await zipped.text(name.replace("slides/", "slides/_rels/") + ".rels"))?.[1];
    if (note) { const said = words(await zipped.text(`ppt/${note}`)).filter((line) => !/^\d+$/.test(line)); if (said.length) out.push(`Notes: ${said.join(" ")}`); }
  }
  return out.join("\n");
}

async function readPdf(buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(buffer)), { mergePages: false });
  if (!text.join("").trim()) return "(This PDF has no text in it: it is probably a scan or a photo, which Hushwork cannot read yet.)";
  return text.map((page, i) => `[Page ${i + 1}]\n${page}`).join("\n");
}

export const extensionOf = (path) => (/\.([a-z0-9]+)$/i.exec(path)?.[1] ?? "").toLowerCase();
const NOT_TEXT = new Set("png jpg jpeg gif webp bmp ico heic tif tiff psd ai mp3 mp4 wav m4a mov avi mkv zip rar 7z gz tar exe dll msi iso bin dat db sqlite woff woff2 ttf otf doc xls ppt odt ods".split(" "));
export const canRead = (path) => !NOT_TEXT.has(extensionOf(path));

// Any file → its text, for the AI.
export async function fileText(file, path = file.name) {
  const kind = extensionOf(path);
  if (["doc", "xls", "ppt"].includes(kind)) throw new Error(`"${path}" is in the old Office format. Ask the person to save it as .${kind}x.`);
  if (NOT_TEXT.has(kind)) throw new Error(`Hushwork cannot read .${kind} files.`);
  if (kind === "pdf") return readPdf(await file.arrayBuffer());
  if (kind === "docx") return readDocx(await unzip(await file.arrayBuffer()));
  if (kind === "pptx") return readPptx(await unzip(await file.arrayBuffer()));
  if (kind === "xlsx" || kind === "xlsm") return Object.entries(await readSheets(await file.arrayBuffer())).map(([name, rows]) => `# ${name} (${rows.length} rows)\n${toCsv(rows)}`).join("\n\n");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.subarray(0, 2000).includes(0)) throw new Error(`"${path}" is not a text file.`);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); } // older Excel saves CSV like this
}

// ---- CSV -------------------------------------------------------------------------------------------------------------------------------------
export const toCsv = (rows) => rows.map((row) => row.map((cell) => { const text = cell === null || cell === undefined ? "" : String(cell); return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }).join(",")).join("\n");

export function fromCsv(text) {
  const source = String(text).replace(/^\ufeff/, "");
  const first = source.slice(0, (source.indexOf("\n") + 1 || source.length + 1) - 1);
  const mark = [",", ";", "\t"].map((one) => [one, first.split(one).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = []; let cell = ""; let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if (quoted) { if (c === '"') { if (source[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === mark) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Rows → one object per row, named by the heading row, with real numbers: "1,200.50", "₹900" and "(45.00)" count; "00123" and long ids stay text.
export function toRecords(rows) {
  const names = (rows[0] ?? []).map((name, i) => String(name ?? "").trim() || `column${i + 1}`);
  const number = (cell) => {
    if (typeof cell !== "string") return cell;
    const hit = /^\s*(\()?(-)?[$€£₹¥]?\s?(-)?((?:0|[1-9]\d{0,14}|[1-9]\d{0,2}(?:,\d{2,3})+)(?:\.\d+)?)\s?\)?\s*$/.exec(cell);
    return hit ? Number(hit[4].replaceAll(",", "")) * (hit[1] || hit[2] || hit[3] ? -1 : 1) : cell.trim();
  };
  return rows.slice(1).filter((row) => row.some((cell) => cell !== "")).map((row) => Object.fromEntries(names.map((name, i) => [name, number(row[i] ?? "")])));
}

// ---- writing a workbook ----------------------------------------------------------------------------------------------------------------------
// Only plain maths and look-up functions become live formulas. Anything else that starts with "=" (links, web calls, other files) is stored as text.
const FUNCTIONS = new Set("SUM SUMIF SUMIFS SUMPRODUCT COUNT COUNTA COUNTIF COUNTIFS COUNTBLANK AVERAGE AVERAGEIF AVERAGEIFS MIN MAX MEDIAN MODE STDEV VAR LARGE SMALL RANK PERCENTILE QUARTILE ROUND ROUNDUP ROUNDDOWN INT ABS MOD POWER SQRT EXP LN LOG CEILING FLOOR IF IFS IFERROR AND OR NOT TRUE FALSE ISBLANK ISNUMBER VLOOKUP HLOOKUP XLOOKUP INDEX MATCH CHOOSE LEFT RIGHT MID LEN TRIM UPPER LOWER PROPER CONCATENATE CONCAT TEXT VALUE FIND SEARCH SUBSTITUTE DATE YEAR MONTH DAY TODAY EDATE EOMONTH DATEDIF NETWORKDAYS WORKDAY WEEKDAY PMT IPMT PPMT PV FV NPV IRR NPER RATE SUBTOTAL PI".split(" "));
export const safeFormula = (text) => typeof text === "string" && /^=[^[\]|{}\\\n]{1,500}$/.test(text) && !/:\/\//.test(text) && [...text.replace(/"[^"]*"/g, '""').matchAll(/([A-Za-z_][\w.]*)\s*\(/g)].every((hit) => FUNCTIONS.has(hit[1].toUpperCase()));
const letters = (n) => (n < 0 ? "" : letters(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));

// Styles by number: 0 plain, 1 heading, 2 money, 3 date, 4 percent.
function cellXml(value, ref, heading) {
  if (value === null || value === undefined || value === "") return "";
  const number = (n, style) => `<c r="${ref}" s="${style}"><v>${n}</v></c>`;
  if (typeof value === "boolean") return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
  if (typeof value === "number") return Number.isFinite(value) ? number(value, heading ? 1 : 0) : `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (!heading) {
    if (/^-?(0|[1-9]\d{0,14})(\.\d{1,12})?$/.test(text)) return number(Number(text), 0); // 00123 and long ids stay text
    if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text)) return number(Number(text.replaceAll(",", "")), 2);
    if (/^-?\d{1,6}(\.\d+)?%$/.test(text)) return number(Number(text.slice(0, -1)) / 100, 4);
    if (/^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text)) return number(Date.parse(text) / 86400000 + 25569, 3);
    if (safeFormula(text)) return `<c r="${ref}"><f>${escape(text.slice(1))}</f></c>`;
  }
  return `<c r="${ref}" t="inlineStr"${heading ? ' s="1"' : ""}><is><t xml:space="preserve">${escape(text.slice(0, 32_000))}</t></is></c>`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"; const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const relations = (items) => `${XML}<Relationships xmlns="${PACKAGE}/relationships">${items.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
const contentTypes = (items) => `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${items.map(([part, type]) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join("")}</Types>`;

// sheets = { Name: rows }, or rows alone.
export async function writeXlsx(sheets) {
  const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const used = new Set();
  const list = Object.entries(Array.isArray(sheets) ? { Sheet1: sheets } : sheets).slice(0, 50).map(([title, rows], i) => {
    const base = title.replace(/[\\/?*[\]:]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 28) || `Sheet${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    return [name, (Array.isArray(rows) ? rows : []).map((row) => (Array.isArray(row) ? row : row && typeof row === "object" ? Object.values(row) : [row]))];
  });
  if (!list.length) throw new Error("There are no rows to save.");
  const files = {
    "[Content_Types].xml": contentTypes([["/xl/workbook.xml", "spreadsheetml.sheet.main"], ["/xl/styles.xml", "spreadsheetml.styles"], ...list.map((_, i) => [`/xl/worksheets/sheet${i + 1}.xml`, "spreadsheetml.worksheet"])]),
    "_rels/.rels": relations([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${list.map(([name], i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    "xl/_rels/workbook.xml.rels": relations([...list.map((_, i) => ["worksheet", `worksheets/sheet${i + 1}.xml`]), ["styles", "styles.xml"]]),
    "xl/styles.xml": `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEECF2"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  list.forEach(([, rows], i) => {
    const widths = [];
    rows.slice(0, 200).forEach((row) => row.forEach((cell, c) => { widths[c] = Math.min(60, Math.max(widths[c] ?? 9, String(cell ?? "").length + 2)); }));
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0">${rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews>${widths.length ? `<cols>${Array.from(widths, (w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w ?? 9}" customWidth="1"/>`).join("")}</cols>` : ""}<sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => cellXml(cell, `${letters(c)}${r + 1}`, r === 0 && rows.length > 1)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  });
  return zip(files, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// CSV text, where a line "# Name" starts a new sheet.
export function csvToSheets(text) {
  const parts = String(text).replace(/\r\n/g, "\n").split(/^# (.+)$/m);
  const sheets = {};
  if (parts[0].trim()) sheets.Sheet1 = fromCsv(parts[0].trim());
  for (let i = 1; i < parts.length; i += 2) sheets[parts[i].trim()] = fromCsv(parts[i + 1].trim());
  return sheets;
}

// ---- writing a document ----------------------------------------------------------------------------------------------------------------------
function runs(text) {
  return text.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)").split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\w*])\*[^*\s][^*]*\*(?!\w))/).filter(Boolean).map((piece) => {
    const bold = /^\*\*[^*]+\*\*$/.test(piece); const code = /^`[^`]+`$/.test(piece); const italic = !bold && /^\*[^*]+\*$/.test(piece);
    const look = bold ? "<w:rPr><w:b/></w:rPr>" : italic ? "<w:rPr><w:i/></w:rPr>" : code ? '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/></w:rPr>' : "";
    return `<w:r>${look}<w:t xml:space="preserve">${escape(bold ? piece.slice(2, -2) : italic || code ? piece.slice(1, -1) : piece)}</w:t></w:r>`;
  }).join("");
}
export const tableCells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.replaceAll("\\|", "|").trim());

// Markdown → a real Word document: headings, lists, tables, bold, italic, code, quotes, page breaks (a line with only ---).
export async function writeDocx(markdown) {
  const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const p = (inside, style = "") => `<w:p>${style ? `<w:pPr>${style}</w:pPr>` : ""}${inside}</w:p>`;
  const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
  const body = []; let listNumber = 1; let inCode = false; let lastWasNumber = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]; let hit;
    if (/^\s*```/.test(line)) { inCode = !inCode; continue; }
    if (inCode) { body.push(p(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/></w:rPr><w:t xml:space="preserve">${escape(line)}</w:t></w:r>`, '<w:spacing w:after="0"/>')); continue; }
    if (!line.trim()) continue;
    const numbered = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
    if (!numbered && !/^\s+/.test(line)) lastWasNumber = false;
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { if (!/^[\s|:-]+$/.test(lines[i])) rows.push(tableCells(lines[i])); i += 1; }
      i -= 1;
      const wide = Math.max(...rows.map((row) => row.length));
      body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${"<w:gridCol/>".repeat(wide)}</w:tblGrid>${rows.map((row, r) => `<w:tr>${r === 0 ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${Array.from({ length: wide }, (_, c) => `<w:tc><w:tcPr>${r === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="EEECF2"/>' : ""}</w:tcPr>${p(r === 0 ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${escape((row[c] ?? "").replaceAll("**", ""))}</w:t></w:r>` : runs(row[c] ?? ""), '<w:spacing w:before="40" w:after="40"/>')}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>${p("")}`);
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) body.push(p('<w:r><w:br w:type="page"/></w:r>'));
    else if ((hit = /^(#{1,6})\s+(.*)$/.exec(line))) body.push(p(runs(hit[2].replaceAll("**", "")), `<w:pStyle w:val="Heading${Math.min(hit[1].length, 4)}"/>`));
    else if (numbered) {
      if (!lastWasNumber) listNumber += 1; // each new list starts again at 1
      lastWasNumber = true;
      body.push(p(runs(numbered[2]), `<w:numPr><w:ilvl w:val="${Math.min(2, Math.floor(numbered[1].length / 2))}"/><w:numId w:val="${listNumber}"/></w:numPr>`));
    } else if ((hit = /^(\s*)[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line))) body.push(p(runs(`${hit[2] ? (hit[2] === " " ? "\u2610 " : "\u2611 ") : ""}${hit[3]}`), `<w:numPr><w:ilvl w:val="${Math.min(2, Math.floor(hit[1].length / 2))}"/><w:numId w:val="1"/></w:numPr>`));
    else if ((hit = /^>\s?(.*)$/.exec(line))) body.push(p(runs(hit[1]), '<w:ind w:left="567"/>'));
    else body.push(p(runs(line.trim())));
  }
  const level = (i, format, text) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  const heading = (n, size) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 360 : 240}" w:after="100"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const edges = ["top", "left", "bottom", "right", "insideH", "insideV"].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="CAC6D6"/>`).join("");
  return zip({
    "[Content_Types].xml": contentTypes([["/word/document.xml", "wordprocessingml.document.main"], ["/word/styles.xml", "wordprocessingml.styles"], ["/word/numbering.xml", "wordprocessingml.numbering"]]),
    "_rels/.rels": relations([["officeDocument", "word/document.xml"]]),
    "word/_rels/document.xml.rels": relations([["styles", "styles.xml"], ["numbering", "numbering.xml"]]),
    "word/document.xml": `${XML}<w:document xmlns:w="${WORD}"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": `${XML}<w:styles xmlns:w="${WORD}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${heading(1, 34)}${heading(2, 28)}${heading(3, 24)}${heading(4, 22)}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${edges}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
    "word/numbering.xml": `${XML}<w:numbering xmlns:w="${WORD}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, "bullet", "\u2022")}${level(1, "bullet", "\u25e6")}${level(2, "bullet", "\u25aa")}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, "decimal", "%1.")}${level(1, "lowerLetter", "%2.")}${level(2, "lowerRoman", "%3.")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: listNumber - 1 }, (_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`,
  }, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}
