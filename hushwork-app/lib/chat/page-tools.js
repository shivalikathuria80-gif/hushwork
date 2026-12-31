// The chat's tools that run in the person's own browser. Each returns { text } for the AI, plus `files` (made or changed, for the page's file cards).
// `room` = { folder, scratch, plan(steps) }: `folder` is the opened folder or null, `scratch` the chat's private one. `ask(card)` shows the approval card
// and resolves true or false; it is only called for the person's own folder, because nothing of theirs is in the scratch folder.
import { CHAT_LIMITS } from "./brain.js";
import { RISKY, isPlaybook } from "./folder.js";
import { canRead, csvToSheets, extensionOf, fileText, fromCsv, readSheets, toCsv, toRecords, writeDocx, writeXlsx } from "./office.js";
import { runCode } from "./sandbox.js";
import { runInChrome } from "./chrome.js";

export const ATTACHED = "attached/";
const NO = "The person said no to this change. Do not try it again in another way; ask what they want instead, or go on without it.";
const read = new Map(); // text of files already opened: a PDF takes a while, and long files are read in parts

const place = (room, path) => (room.folder && !String(path).replace(/^\.\//, "").startsWith(ATTACHED) ? room.folder : room.scratch);

async function textOf(room, path) {
  const file = await place(room, path).file(path);
  const key = `${place(room, path).name}|${path}|${file.size}|${file.lastModified}`;
  if (!read.has(key)) { if (read.size > 30) read.clear(); read.set(key, await fileText(file, path)); }
  return read.get(key);
}

// What will really be written: Word and Excel files are built from the AI's Markdown and CSV.
async function build(path, content) {
  const kind = extensionOf(path);
  if (["pdf", "pptx", "doc", "xls", "ppt"].includes(kind)) throw new Error(`Hushwork cannot make .${kind} files. Use .docx for a document or .xlsx for a table${kind === "pptx" ? ", or do_in_app slides_create for Google Slides" : ""}.`);
  if (kind === "docx") return writeDocx(typeof content === "string" ? content : JSON.stringify(content, null, 2));
  if (kind === "xlsx") return writeXlsx(typeof content === "string" ? csvToSheets(content) : content);
  if (typeof content === "string") return content;
  return kind === "csv" ? toCsv(Array.isArray(content) ? content : Object.values(content)[0]) : JSON.stringify(content, null, 2);
}

// What the approval card shows for a file made by code: tables as rows, not as program text.
const table = (rows) => Array.isArray(rows) && rows.every(Array.isArray);
const readable = (content) => (typeof content === "string" ? content : table(content) ? toCsv(content) : content && typeof content === "object" && Object.values(content).every(table) ? Object.entries(content).map(([name, rows]) => `# ${name}\n${toCsv(rows)}`).join("\n\n") : JSON.stringify(content, null, 1));

// Asks once for a group of files, then writes them.
async function save(room, items, ask) {
  const theirs = [];
  for (const item of items) {
    const at = place(room, item.path);
    at.check(item.path);
    item.data = await build(item.path, item.content);
    if (at === room.folder) theirs.push({ path: item.path, replaces: await at.exists(item.path), before: item.before, text: item.shown ?? readable(item.content) });
  }
  if (theirs.length && !(await ask({ kind: "write", items: theirs, always: theirs.some((one) => RISKY.test(one.path) || isPlaybook(one.path)) }))) return { text: NO, refused: true };
  const said = [];
  for (const { path, data } of items) {
    const kept = await place(room, path).write(path, data);
    said.push(`Saved ${path}${kept ? ` (the old version is in ${kept})` : ""}.`);
  }
  return { text: said.join(" "), files: items.map((item) => item.path) };
}

const TOOLS = {
  async update_plan({ steps }, room) {
    const plan = (Array.isArray(steps) ? steps : []).slice(0, 15).map((step) => ({ text: String(step?.text ?? "").slice(0, 160), done: step?.done === true })).filter((step) => step.text);
    room.plan(plan);
    return { text: "Plan shown. Go on with the next step." };
  },
  async list_files({ path = "" }, room) {
    const rows = await place(room, path).list(path);
    const more = room.folder && !path ? await room.scratch.list("attached").catch(() => []) : [];
    return { text: [...rows, ...more.map((row) => `${ATTACHED}${row}`)].join("\n") || "(empty)" };
  },
  async search_files({ query }, room) {
    const words = String(query ?? "").trim().toLowerCase();
    if (words.length < 2) throw new Error("Give at least 2 letters to search for.");
    const hits = []; let skipped = 0; let opened = 0;
    for (const at of new Set([room.folder, room.scratch].filter(Boolean))) {
      for (const { path, handle } of await at.walk()) {
        if (hits.length >= 40) break;
        if (path.toLowerCase().includes(words)) hits.push(`${path} (name)`);
        if (!canRead(path)) continue;
        const file = await handle.getFile().catch(() => null);
        if (!file || file.size > 3_000_000 || opened >= 400) { skipped += 1; continue; } // ponytail: no index, reads files each time; add one if folders get big
        opened += 1;
        const text = await textOf(room, path).catch(() => "");
        const found = text.toLowerCase().indexOf(words);
        if (found >= 0) hits.push(`${path}: ...${text.slice(Math.max(0, found - 60), found + 120).replace(/\s+/g, " ")}...`);
      }
    }
    return { text: `${hits.join("\n") || "Nothing found."}${skipped ? `\n(${skipped} files were too big or too many to look inside.)` : ""}` };
  },
  async read_file({ path, from = 0 }, room) {
    const text = await textOf(room, path);
    const start = Math.max(0, Number(from) || 0); const size = CHAT_LIMITS.toolChars - 200;
    const part = text.slice(start, start + size);
    return { text: text.length <= size && !start ? text || "(empty file)" : `${part}\n[Characters ${start} to ${start + part.length} of ${text.length}.${start + part.length < text.length ? ` Read on with from: ${start + part.length}. For a table, use run_code instead.` : " End of file."}]` };
  },
  async write_file({ path, content = "", append, source_path: source }, room, ask) {
    let words = source ? await textOf(room, source) : String(content);
    if (!words) throw new Error("There is nothing to write: give content or source_path.");
    if (append && (await place(room, path).exists(path))) {
      if (["docx", "xlsx"].includes(extensionOf(path))) throw new Error("append only works on text files. Build the .md or .csv first, then make this file with source_path.");
      words = `${await textOf(room, path)}\n${words}`;
    }
    return save(room, [{ path, content: words }], ask);
  },
  async edit_file({ path, find, replace }, room, ask) {
    if (["docx", "xlsx", "pptx", "pdf"].includes(extensionOf(path))) throw new Error("edit_file only works on text files. Read this one and write a new version instead.");
    const text = (await textOf(room, path)); const old = String(find ?? "");
    const count = old ? text.split(old).length - 1 : 0;
    if (count !== 1) throw new Error(count ? `That text is there ${count} times. Copy a longer piece so it is found once.` : "That text is not in the file. Read it again and copy it exactly.");
    return save(room, [{ path, content: text.replace(old, () => String(replace ?? "")), before: old, shown: String(replace ?? "") }], ask);
  },
  async move_files({ moves }, room, ask) {
    const list = (Array.isArray(moves) ? moves : []).slice(0, 200).map((one) => ({ from: String(one?.from ?? ""), to: String(one?.to ?? "") }));
    if (!list.length) throw new Error("Give at least one move.");
    const at = room.folder ?? room.scratch;
    for (const one of list) { at.check(one.from); at.check(one.to); }
    if (room.folder && !(await ask({ kind: "move", moves: list, always: list.some((one) => RISKY.test(one.to)) }))) return { text: NO, refused: true };
    const failed = []; const moved = {};
    for (const one of list) await at.move(one.from, one.to).then(() => { moved[one.from] = one.to; }, (problem) => failed.push(`${one.from}: ${problem.message}`));
    return { text: `Moved ${list.length - failed.length} of ${list.length}.${failed.length ? ` Not moved: ${failed.join(" ")}` : ""}`, moved, failed: failed.length === list.length };
  },
  async delete_files({ paths }, room, ask) {
    const list = (Array.isArray(paths) ? paths : []).slice(0, 200).map(String);
    if (!list.length) throw new Error("Give at least one file.");
    const at = room.folder ?? room.scratch;
    for (const path of list) at.check(path);
    if (room.folder && !(await ask({ kind: "delete", paths: list }))) return { text: NO, refused: true };
    const failed = [];
    for (const path of list) await at.trash(path).catch((problem) => failed.push(`${path}: ${problem.message}`));
    return { text: `Moved ${list.length - failed.length} files to the Hushwork bin (.hushwork/trash).${failed.length ? ` Not moved: ${failed.join(" ")}` : ""}`, failed: failed.length === list.length };
  },
  // Hushwork for Chrome does the job; every risky step comes back to ask() as a card (lib/chat/chrome.js).
  async use_chrome(args, room, ask, signal) {
    return runInChrome(args, ask, signal);
  },
  async run_code({ code, files = [] }, room, ask, signal) {
    const loaded = {};
    // The AI often forgets the list: a file the code names is loaded anyway, if it exists.
    const named = [...String(code).matchAll(/files\s*\[\s*(["'`])([^"'`]+)\1/g)].map((hit) => hit[2]);
    const all = new Set(Array.isArray(files) ? files.map(String) : []);
    for (const path of named) if (await place(room, path).exists(path)) all.add(path);
    for (const path of [...all].slice(0, 20)) {
      const kind = extensionOf(path);
      if (kind === "xlsx" || kind === "xlsm") { const sheets = await readSheets(await (await place(room, path).file(path)).arrayBuffer()); const rows = Object.values(sheets)[0] ?? []; loaded[path] = { sheets, rows, records: toRecords(rows), text: "" }; }
      else { const text = await textOf(room, path); const rows = kind === "csv" || kind === "tsv" ? fromCsv(text) : []; loaded[path] = { text, rows, records: toRecords(rows), sheets: { Sheet1: rows } }; }
    }
    const ran = await runCode(code, loaded, { signal });
    const out = [...(ran.logs ?? []), ran.value ? `Returned: ${ran.value}` : ""].filter(Boolean).join("\n").slice(0, CHAT_LIMITS.toolChars - 600);
    if (ran.error) return { text: `The code failed: ${ran.error}${out ? `\n${out}` : ""}`, failed: true };
    const items = Object.entries(ran.saved).map(([path, content]) => ({ path, content }));
    if (!items.length) return { text: out || "The code ran but returned nothing. Use return to see a value." };
    const saved = await save(room, items, ask);
    return { ...saved, text: `${out}\n${saved.text}`.trim() };
  },
};

export async function runPageTool(name, args, room, ask, signal) {
  try {
    if (!TOOLS[name]) return { text: "There is no such tool.", failed: true };
    return await TOOLS[name](args, room, ask, signal);
  } catch (problem) {
    return { text: problem?.message || "That did not work.", failed: true };
  }
}
