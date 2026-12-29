// The chat's hands on files. It works on a FileSystemDirectoryHandle: the folder the person opened, or a private scratch folder the browser keeps for one
// chat (openScratch). Files stay on this computer; only the text the AI asks to read leaves it. Tests hand in a pretend handle.
//
// SAFETY: a path can never leave the folder; hidden files, keys and .env files are not listed or read; a file that is replaced or edited is copied to
// `.hushwork/backup` first, and "delete" only moves to `.hushwork/trash`. Asking the person first is the page's job (components/app/chat/useChat.js).
export const OWN = ".hushwork";
const SKILLS_DIR = `${OWN}/skills`;
const SKIP = new Set(["node_modules", "bin", "obj", "dist", "build", "__pycache__", "venv", "target", "$RECYCLE.BIN", "System Volume Information"]);
const PRIVATE = /(^|\/)(\.env|id_rsa|id_ed25519|credentials(\.json)?$|.*\.(pem|key|pfx|p12|kdbx|ppk)$)/i;
export const RISKY = /\.(exe|com|dll|scr|msi|bat|cmd|ps1|vbs|vbe|wsf|hta|lnk|reg|jar|scf|url)$/i; // can run when opened: always asks, even after "allow all"
const LIMITS = { list: 300, walk: 4000, backups: 30, bytes: 40_000_000 };

// "a/b.txt" → ["a","b.txt"]. Throws, in plain words, for anything that could leave the folder or that Windows cannot store.
export function splitPath(path) {
  const parts = String(path ?? "").trim().replace(/\\/g, "/").replace(/^\.\//, "").split("/").filter((part) => part && part !== ".");
  if (/^\s*([a-z]:|[\\/]{1,2})/i.test(String(path ?? "")) && parts.length) throw new Error("Use a path inside the open folder, like Reports/May.docx.");
  for (const part of parts) {
    if (part === ".." || /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part) || part.length > 200 || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)) throw new Error(`"${part.slice(0, 60)}" is not a name that can be used in a path here.`);
  }
  if (parts.length > 20) throw new Error("That path is too deep.");
  return parts;
}
const clean = (path) => splitPath(path).join("/");
export const isPlaybook = (path) => clean(path).toLowerCase().startsWith(`${SKILLS_DIR}/`) && /\.md$/i.test(path);
const hidden = (parts) => parts.some((part) => part.startsWith(".") || SKIP.has(part));

export function makeFolder(root) {
  const dir = async (parts, create = false) => {
    let at = root;
    for (const part of parts) at = await at.getDirectoryHandle(part, { create });
    return at;
  };
  const plain = (problem, path) => (problem?.name === "NotFoundError" || problem?.name === "TypeMismatchError" ? new Error(`There is no "${path}" in the folder. Use list_files to see what is there.`)
    : problem?.name === "NotAllowedError" ? new Error("Hushwork no longer has permission for this folder. Ask the person to press Open folder again.")
    : problem?.name === "NoModificationAllowedError" ? new Error(`"${path}" is open in another program. Ask the person to close it.`) : problem);
  const guard = async (path, run) => { try { return await run(); } catch (problem) { throw plain(problem, path); } };
  const handleOf = async (parts, create = false) => (await dir(parts.slice(0, -1), create)).getFileHandle(parts.at(-1), { create });
  const put = async (parts, data) => {
    const stream = await (await handleOf(parts, true)).createWritable();
    try { await stream.write(data); await stream.close(); } catch (problem) { await stream.abort?.().catch(() => {}); throw problem; }
  };
  const exists = async (path) => { try { await handleOf(splitPath(path)); return true; } catch { return false; } };
  const checkWrite = (path) => {
    const parts = splitPath(path);
    if (!parts.length) throw new Error("Give a file name.");
    if ((hidden(parts) || PRIVATE.test(parts.join("/"))) && !isPlaybook(path)) throw new Error("Hushwork does not change hidden, system or key files.");
    return parts;
  };

  // Every normal file below `path`, up to a limit: [{ path, handle }].
  async function walk(path = "", max = LIMITS.walk) {
    const out = [];
    const visit = async (at, prefix) => {
      for await (const [name, handle] of at.entries()) {
        if (out.length >= max) return;
        if (name.startsWith(".") || SKIP.has(name) || name.startsWith("~$")) continue;
        if (handle.kind === "directory") await visit(handle, `${prefix}${name}/`).catch(() => {}); // a folder Windows will not open is skipped
        else if (!PRIVATE.test(name)) out.push({ path: `${prefix}${name}`, handle });
      }
    };
    const start = splitPath(path);
    await guard(path, async () => visit(await dir(start), start.length ? `${start.join("/")}/` : ""));
    return out;
  }

  // Copies the present file aside before it changes, and keeps only the newest copies.
  async function backUp(parts, kind = "backup") {
    const file = await (await handleOf(parts)).getFile();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const name = `${stamp}__${parts.join("__")}`.slice(-190);
    await put([OWN, kind, name], file);
    if (kind === "backup") {
      const folder = await dir([OWN, kind]);
      const names = [];
      for await (const [one] of folder.entries()) names.push(one);
      for (const old of names.sort().slice(0, -LIMITS.backups)) await folder.removeEntry(old).catch(() => {});
    }
    return `${OWN}/${kind}/${name}`;
  }

  return {
    name: root.name, exists, walk, check: checkWrite,
    async list(path = "") {
      const parts = splitPath(path);
      const items = await guard(path, async () => {
        const found = [];
        for await (const [name, handle] of (await dir(parts)).entries()) {
          if (hidden([name]) || PRIVATE.test(name) || name.startsWith("~$")) continue;
          found.push({ name, handle });
          if (found.length >= LIMITS.list) break;
        }
        return found;
      });
      const rows = await Promise.all(items.map(async ({ name, handle }) => {
        if (handle.kind === "directory") return `${name}/`;
        const file = await handle.getFile().catch(() => null);
        return file ? `${name}  ${file.size < 1024 ? `${file.size} B` : `${Math.round(file.size / 1024)} KB`}  ${new Date(file.lastModified).toISOString().slice(0, 10)}` : name;
      }));
      return rows.sort((a, b) => Number(b.endsWith("/")) - Number(a.endsWith("/")) || a.localeCompare(b, undefined, { numeric: true }));
    },
    async file(path) {
      const parts = splitPath(path);
      if (!parts.length) throw new Error("Give a file name.");
      if (PRIVATE.test(parts.join("/")) || (hidden(parts) && !isPlaybook(path))) throw new Error("That file is hidden or holds keys, so Hushwork does not read it.");
      const file = await guard(path, async () => (await handleOf(parts)).getFile());
      if (file.size > LIMITS.bytes) throw new Error(`"${path}" is ${Math.round(file.size / 1e6)} MB. The most is ${LIMITS.bytes / 1e6} MB.`);
      return file;
    },
    // Returns where the old version went, or "" for a new file.
    async write(path, data) {
      const parts = checkWrite(path);
      const kept = (await exists(path)) ? await guard(path, () => backUp(parts)) : "";
      await guard(path, () => put(parts, data));
      return kept;
    },
    async move(from, to) {
      const a = checkWrite(from); const b = checkWrite(to);
      if (a.join("/") === b.join("/")) return;
      const onlyCase = a.join("/").toLowerCase() === b.join("/").toLowerCase(); // Windows sees Report.txt and report.txt as one file: copying would then delete it
      if (onlyCase) throw new Error("Changing only capital letters in a name does not work here. Pick a different name.");
      if (await exists(to)) throw new Error(`"${to}" already exists, so nothing was moved onto it.`);
      await guard(from, async () => {
        const file = await (await handleOf(a)).getFile();
        await put(b, file);
        if ((await (await handleOf(b)).getFile()).size !== file.size) throw new Error(`"${from}" could not be copied safely, so it was left where it is.`);
        await (await dir(a.slice(0, -1))).removeEntry(a.at(-1));
      });
    },
    async trash(path) {
      const parts = checkWrite(path);
      return guard(path, async () => {
        const kept = await backUp(parts, "trash");
        await (await dir(parts.slice(0, -1))).removeEntry(parts.at(-1));
        return kept;
      });
    },
    // The person's own playbooks: .hushwork/skills/*.md
    async playbooks() {
      const names = [];
      try { for await (const [name] of (await dir(splitPath(SKILLS_DIR))).entries()) if (/\.md$/i.test(name)) names.push(`${SKILLS_DIR}/${name}`); } catch { /* none yet */ }
      return names.slice(0, 10);
    },
  };
}

// The private folder of one chat, inside the browser's own storage: for attached files, and for made files when no folder is open.
export async function openScratch(chatId) {
  const root = await navigator.storage.getDirectory();
  return makeFolder(await root.getDirectoryHandle(`chat-${chatId}`, { create: true }));
}
export async function dropScratch(chatId) {
  try { await (await navigator.storage.getDirectory()).removeEntry(`chat-${chatId}`, { recursive: true }); } catch { /* it had none */ }
}
