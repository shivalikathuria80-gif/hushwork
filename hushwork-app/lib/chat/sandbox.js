// Runs the small programs the AI writes (maths, tables) where they can do no harm: a worker inside a sandboxed frame of its own. It has no page, no
// sign-in, no storage and NO NETWORK (the frame's rules forbid every connection), so a trick hidden in a file cannot send anything anywhere.
// Files go in as copies; what the program saves comes back here, and the page asks the person before it is written.
const MAX_MS = 15_000;
const WORKER = `
onmessage = async ({ data: { code, files } }) => {
  const logs = []; const saved = {};
  const show = (value) => { try { return typeof value === "string" ? value : JSON.stringify(value, (key, one) => (typeof one === "number" && !Number.isFinite(one) ? "NOT A NUMBER: a heading or a text was used as a number. Use files[path].records" : one)) ?? String(value); } catch { return String(value); } };
  self.console = { log: (...all) => { if (logs.length < 200) logs.push(all.map(show).join(" ").slice(0, 2000)); } };
  console.info = console.warn = console.error = console.table = console.log;
  const save = (path, value) => { if (Object.keys(saved).length >= 20) throw new Error("At most 20 files in one go."); saved[String(path)] = typeof value === "string" ? value : JSON.parse(JSON.stringify(value)); return "saved " + path; };
  const lost = (all, names) => new Proxy(all, { get: (from, name) => { if (typeof name === "string" && !(name in from) && name !== "then" && name !== "toJSON") throw new Error('files["' + name + '"] is not loaded. Loaded: ' + (names.join(", ") || "none") + ". Put it in the files list."); return from[name]; } });
  try {
    const Run = Object.getPrototypeOf(async function () {}).constructor;
    const all = lost(files, Object.keys(files));
    const value = /\\breturn\\b/.test(code) ? await new Run("files", "save", code)(all, save) : await new Run("files", "save", "code", "return eval(code)")(all, save, code); // no return: the last line is the answer
    postMessage({ logs, saved, value: value === undefined ? "" : show(value) });
  } catch (problem) { postMessage({ logs, saved: {}, error: String(problem?.message ?? problem).slice(0, 600) }); }
};`;
export const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"><script>
onmessage = (event) => {
  const worker = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER).replaceAll("<", "\\u003c")}], { type: "text/javascript" })));
  worker.onmessage = ({ data }) => parent.postMessage({ hushworkRun: event.data.id, ...data }, "*");
  worker.onerror = (problem) => parent.postMessage({ hushworkRun: event.data.id, error: problem.message || "The code could not start." }, "*");
  worker.postMessage(event.data);
};
parent.postMessage({ hushworkReady: true }, "*");
</script>`;

// Returns { logs, saved: { path: text or { Sheet: rows } }, value } or { error, logs }.
export function runCode(code, files = {}, { signal } = {}) {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    const id = crypto.randomUUID();
    frame.setAttribute("sandbox", "allow-scripts"); // no allow-same-origin: the frame is a stranger to this site
    frame.hidden = true; frame.title = "Hushwork calculator"; frame.srcdoc = FRAME;
    const finish = (answer) => { clearTimeout(timer); window.removeEventListener("message", hear); signal?.removeEventListener("abort", stop); frame.remove(); resolve(answer); };
    const hear = ({ source, data }) => {
      if (source !== frame.contentWindow) return;
      if (data?.hushworkReady) frame.contentWindow.postMessage({ id, code: String(code), files }, "*");
      else if (data?.hushworkRun === id) finish({ logs: Array.isArray(data.logs) ? data.logs.map(String) : [], saved: data.saved && typeof data.saved === "object" ? data.saved : {}, value: String(data.value ?? ""), ...(data.error ? { error: String(data.error) } : {}) });
    };
    const stop = () => finish({ error: "Stopped by the person.", logs: [], saved: {} });
    const timer = setTimeout(() => finish({ error: `The code ran for more than ${MAX_MS / 1000} seconds, so it was stopped. Use a faster way.`, logs: [], saved: {} }), MAX_MS);
    signal?.addEventListener("abort", stop);
    window.addEventListener("message", hear);
    document.body.append(frame);
  });
}
