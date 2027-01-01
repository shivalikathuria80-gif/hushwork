// Hushwork for Chrome: the part that lives inside the web page while a task runs (put there by worker.js, only on sites the person allowed).
// It reads the page as text (numbered buttons, links and fields, plus the visible words), does ONE step when the worker asks, shows the
// "Hushwork is working in this tab" frame with its Stop button, and tells the worker when the person uses the page themselves.
//
// It runs in Chrome's separate world for extensions: the page's own scripts cannot see or call anything here. The frame lives in a closed
// shadow root, and its Stop button only answers a real click (event.isTrusted), so a page cannot press it, or anything else of ours.
(() => {
  if (globalThis.__hushworkPage) return;
  globalThis.__hushworkPage = true;

  const RISKY = /\b(send|sent|repl[yi]|forward|delet|remov|eras|trash|discard|empty|uninstall|pay|buy|purchas|order|checkout|check out|place order|subscrib|donat|transfer|withdraw|post|publish|tweet|share|invit|submit|confirm|approv|accept|agree|sign up|install|upload|save|overwrit|replac|merg|deploy|book|reserve|close account|deactivat|unfollow|block|log ?out|sign ?out)\w{0,4}\b/i;
  const SECRET_NAME = /pass(word|code)?|pwd|card.?(num|no)|cc-?(num|csc|exp)|cvc|cvv|csc|iban|routing|account.?num|otp|one.?time|2fa|totp|\bpin\b|security.?code|ssn|social.?security/i;
  const PICK = "a[href], button, input, select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=checkbox], [role=radio], [role=switch], [role=option], [role=combobox], [role=textbox], [role=searchbox], [role=slider], [contenteditable=''], [contenteditable=true], [tabindex]:not([tabindex='-1'])";
  const MAX = 220;
  let found = new Map(); // id -> element, from the newest reading
  let working = false;

  const clip = (text, max) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

  // ---- reading the page ---------------------------------------------------------------------------------------------------------------
  function allMatches(root, out = []) {
    for (const el of root.querySelectorAll(PICK)) out.push(el);
    for (const host of root.querySelectorAll("*")) if (host.shadowRoot && host !== frameHost) allMatches(host.shadowRoot, out); // open shadow roots only
    return out;
  }
  function visible(el) {
    if (el === frameHost || frameHost?.contains(el)) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return el.tagName === "INPUT" && ["checkbox", "radio"].includes(el.type) && el.labels?.length > 0;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
  }
  function textOfIds(ids) {
    return ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
  }
  function nameOf(el) {
    const aria = el.getAttribute("aria-label") || (el.getAttribute("aria-labelledby") ? textOfIds(el.getAttribute("aria-labelledby")) : "");
    if (aria.trim()) return clip(aria, 120);
    if (el.labels?.length) return clip([...el.labels].map((label) => label.innerText).join(" "), 120);
    if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) {
      if (["submit", "button", "reset"].includes(el.type)) return clip(el.value, 120);
      return clip(el.placeholder || el.title || el.name || "", 120);
    }
    const inner = el.innerText || el.textContent || "";
    if (inner.trim()) return clip(inner, 120);
    const img = el.querySelector?.("img[alt], svg[aria-label]");
    return clip(el.title || img?.getAttribute("alt") || img?.getAttribute("aria-label") || "", 120);
  }
  function roleOf(el) {
    const role = el.getAttribute("role");
    if (role) return role;
    const tag = el.tagName;
    if (tag === "A") return "link";
    if (tag === "BUTTON" || tag === "SUMMARY") return "button";
    if (tag === "SELECT") return "list";
    if (tag === "TEXTAREA" || el.isContentEditable) return "textbox";
    if (tag === "INPUT") {
      const type = el.type;
      if (["submit", "button", "reset", "image"].includes(type)) return "button";
      if (["checkbox", "radio", "range", "file", "color"].includes(type)) return type === "range" ? "slider" : type;
      return type === "search" ? "searchbox" : "textbox";
    }
    return "button";
  }
  const typable = (el) => el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !["submit", "button", "reset", "image", "checkbox", "radio", "range", "file", "color", "hidden"].includes(el.type));
  function secretOf(el) {
    if (!typable(el)) return false;
    if (el.type === "password") return true;
    const auto = (el.getAttribute("autocomplete") || "").toLowerCase();
    if (/cc-|one-time-code|password/.test(auto)) return true;
    return SECRET_NAME.test(`${el.name || ""} ${el.id || ""} ${el.getAttribute("aria-label") || ""} ${el.placeholder || ""} ${el.labels?.[0]?.innerText || ""}`);
  }
  function formKind(el) {
    const form = el.form || el.closest("form");
    if (!form) return "";
    if (form.getAttribute("role") === "search" || form.closest("[role=search]") || form.querySelector("input[type=search]")) return "search";
    const fields = [...form.elements].filter((one) => typable(one) && one.type !== "hidden");
    if (fields.length === 1 && /search|query|^q$|find/i.test(`${fields[0].name} ${fields[0].id} ${fields[0].placeholder} ${form.action}`)) return "search";
    return "form";
  }
  function hintOf(el) {
    if (el.tagName === "A") {
      try {
        const url = new URL(el.href, location.href);
        if (url.host !== location.host) return url.host;
      } catch { /* not an address */ }
      return "";
    }
    if (el.tagName === "SELECT") return clip(`options: ${[...el.options].slice(0, 8).map((one) => one.text).join(" | ")}${el.options.length > 8 ? " ..." : ""}`, 80);
    if (el.tagName === "INPUT" && ["email", "date", "number", "tel", "url", "file", "time"].includes(el.type)) return el.type;
    return "";
  }
  function valueOf(el) {
    if (el.tagName === "SELECT") return clip(el.selectedOptions?.[0]?.text, 120);
    if (el.tagName === "INPUT" && ["checkbox", "radio", "submit", "button", "reset", "image", "file"].includes(el.type)) return "";
    if (typable(el)) return clip(el.isContentEditable ? el.innerText : el.value, 120);
    return "";
  }

  function visibleText() {
    const top = -innerHeight * 0.3;
    const bottom = innerHeight * 1.8;
    const parts = [];
    let size = 0;
    const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || !node.nodeValue.trim() || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName) || frameHost?.contains(parent)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let last = null;
    while (walker.nextNode() && size < 5200) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      const rect = parent.getBoundingClientRect();
      if (rect.bottom < top || rect.top > bottom || rect.width === 0) continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const bit = node.nodeValue.replace(/\s+/g, " ").trim();
      const block = parent.closest("p, li, h1, h2, h3, h4, h5, h6, tr, td, th, div, section, article, label, dd, dt");
      parts.push(block !== last && parts.length ? `\n${bit}` : bit);
      last = block;
      size += bit.length + 1;
    }
    return parts.join(" ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").slice(0, 5000);
  }

  function read() {
    const seen = new Set();
    const items = [];
    for (const el of allMatches(document)) {
      if (seen.has(el) || (el.tagName === "INPUT" && el.type === "hidden") || !visible(el)) continue;
      // A link wrapped around a button (or the other way round) is one thing to press: keep the outer one.
      if (el.parentElement?.closest(PICK) && seen.has(el.parentElement.closest(PICK)) && !typable(el)) continue;
      seen.add(el);
      const rect = el.getBoundingClientRect();
      items.push({ el, rect, off: rect.bottom < 0 || rect.top > innerHeight });
    }
    // On screen first, then the nearest ones below and above, up to MAX; then back into page order.
    const distance = (item) => (item.off ? Math.min(Math.abs(item.rect.top - innerHeight), Math.abs(item.rect.bottom)) : -1);
    const kept = items.map((item, index) => ({ ...item, index })).sort((a, b) => distance(a) - distance(b)).slice(0, MAX).sort((a, b) => a.index - b.index);
    found = new Map();
    const elements = [];
    kept.forEach((item, i) => { try { elements.push(describe(item, i + 1)); } catch { /* one odd element must not spoil the reading */ } });
    let text = "";
    try { text = visibleText(); } catch { text = clip(document.body?.innerText, 5000); }
    return { url: location.href, title: document.title, elements, text, loading: document.readyState === "loading" };
  }
  function safeRead() {
    try { return read(); } catch (problem) { return { url: location.href, title: document.title, elements: [], text: clip(document.body?.innerText, 5000), loading: document.readyState === "loading", problem: clip(problem?.message, 100) }; }
  }
  function describe(item, id) {
    const { el } = item;
    found.set(id, el);
    const secret = secretOf(el);
    const one = { id, role: roleOf(el), name: nameOf(el) };
    const value = secret ? "" : valueOf(el);
    if (value) one.value = value;
    const hint = hintOf(el);
    if (hint) one.hint = hint;
    if (secret) one.secret = true;
    const form = formKind(el);
    if (form) one.form = form;
    if ((el.tagName === "BUTTON" && (el.type === "submit" || !el.getAttribute("type")) && (el.form || el.closest("form"))) || (el.tagName === "INPUT" && ["submit", "image"].includes(el.type))) one.submit = true;
    if (RISKY.test(one.name)) one.risky = true;
    if (el.checked || el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-selected") === "true") one.checked = true;
    if (el.disabled || el.getAttribute("aria-disabled") === "true") one.disabled = true;
    if (item.off) one.off = true;
    return one;
  }

  // Ready enough to read: the page's HTML is in (not every picture and tracker, which on many sites never finish), and nothing has changed
  // on it for a moment. At most `max` milliseconds.
  function settleDown(max = 2500, quiet = 350) {
    return new Promise((resolve) => {
      const start = Date.now();
      let last = Date.now();
      const watch = new MutationObserver(() => { last = Date.now(); });
      watch.observe(document.documentElement, { subtree: true, childList: true, attributes: false, characterData: true });
      const tick = () => {
        const now = Date.now();
        if ((document.readyState !== "loading" && now - last >= quiet) || now - start >= max) { watch.disconnect(); resolve({ ready: document.readyState, waited: now - start }); return; }
        setTimeout(tick, 100);
      };
      tick();
    });
  }

  // ---- doing one step -----------------------------------------------------------------------------------------------------------------
  const settle = () => new Promise((done) => setTimeout(done, 120));
  function mouse(el, type) {
    const rect = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, button: 0 };
    el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, { ...at, pointerId: 1, pointerType: "mouse", isPrimary: true }) : new MouseEvent(type, at));
  }
  function setValue(el, text) {
    if (el.isContentEditable) {
      el.focus();
      document.getSelection()?.selectAllChildren(el);
      if (!document.execCommand("insertText", false, text)) el.textContent = text;
      return;
    }
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set; // the real setter, so React and friends notice the change
    el.focus();
    setter ? setter.call(el, text) : (el.value = text);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: text }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const KEY_CODES = { enter: ["Enter", 13], tab: ["Tab", 9], esc: ["Escape", 27], backspace: ["Backspace", 8], delete: ["Delete", 46], space: [" ", 32], up: ["ArrowUp", 38], down: ["ArrowDown", 40], left: ["ArrowLeft", 37], right: ["ArrowRight", 39], home: ["Home", 36], end: ["End", 35], pageup: ["PageUp", 33], pagedown: ["PageDown", 34] };
  function press(target, keys) {
    const parts = keys.split("+");
    const main = parts.pop();
    const [key, keyCode] = KEY_CODES[main] ?? [main.length === 1 ? main : main, main.length === 1 ? main.toUpperCase().charCodeAt(0) : 0];
    const mods = { ctrlKey: parts.includes("ctrl"), altKey: parts.includes("alt"), shiftKey: parts.includes("shift"), metaKey: parts.includes("win") };
    const init = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true, ...mods };
    const down = target.dispatchEvent(new KeyboardEvent("keydown", init));
    if (key.length === 1 || key === "Enter") target.dispatchEvent(new KeyboardEvent("keypress", init));
    target.dispatchEvent(new KeyboardEvent("keyup", init));
    return down; // false when the page handled it itself
  }
  function enterOn(el) {
    const handled = !press(el, "enter");
    const form = el.form || el.closest?.("form");
    if (!handled && form && el.tagName !== "TEXTAREA") {
      try { form.requestSubmit(); } catch { form.submit(); }
      return "pressed Enter (the form was sent)";
    }
    return "pressed Enter";
  }
  function scroller() {
    const page = document.scrollingElement ?? document.documentElement;
    if (page.scrollHeight > innerHeight + 20) return null;
    // Some apps scroll an inner box instead of the page: use the biggest one that can.
    let best = null;
    for (const el of document.querySelectorAll("main, [role=main], div, section")) {
      if (el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(el).overflowY) && (!best || el.clientHeight * el.clientWidth > best.clientHeight * best.clientWidth)) best = el;
    }
    return best;
  }

  async function act(step) {
    const needs = ["click", "type", "select"].includes(step.action);
    const el = needs ? found.get(step.id) : null;
    if (needs && (!el || !el.isConnected)) return { ok: false, result: "that element is gone; read the page again" };
    switch (step.action) {
      case "click": {
        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        await settle();
        for (const type of ["pointerover", "pointerenter", "mouseover", "pointerdown", "mousedown"]) mouse(el, type);
        el.focus?.({ preventScroll: true });
        for (const type of ["pointerup", "mouseup"]) mouse(el, type);
        el.click();
        return { ok: true, result: "clicked" };
      }
      case "type": {
        if (secretOf(el)) return { ok: false, result: "blocked: that is a password or payment field, the person types it" };
        if (!typable(el)) return { ok: false, result: "that is not a text field; click a field first" };
        el.scrollIntoView({ block: "center", behavior: "instant" });
        await settle();
        mouse(el, "mousedown");
        setValue(el, step.text);
        mouse(el, "mouseup");
        await settle();
        return { ok: true, result: step.enter ? `typed, then ${enterOn(el)}` : "typed" };
      }
      case "select": {
        if (el.tagName !== "SELECT") return { ok: false, result: "that is not a plain list; click it to open it instead" };
        const want = step.option.toLowerCase();
        const option = [...el.options].find((one) => one.text.trim().toLowerCase() === want) ?? [...el.options].find((one) => one.text.toLowerCase().includes(want) || one.value.toLowerCase() === want);
        if (!option) return { ok: false, result: `no option called "${step.option}"` };
        setValue(el, option.value);
        return { ok: true, result: `chose "${option.text.trim()}"` };
      }
      case "key": {
        const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
        if (step.keys === "enter") return { ok: true, result: enterOn(target) };
        if (["pagedown", "pageup"].includes(step.keys)) { (scroller() ?? window).scrollBy({ top: (step.keys === "pagedown" ? 0.8 : -0.8) * innerHeight, behavior: "instant" }); return { ok: true, result: "scrolled" }; }
        if (step.keys === "tab" || step.keys === "shift+tab") {
          const all = [...document.querySelectorAll(PICK)].filter((one) => visible(one) && !one.disabled);
          const at = all.indexOf(target);
          const next = all[(at + (step.keys === "tab" ? 1 : all.length - 1)) % all.length];
          press(target, step.keys);
          next?.focus();
          return { ok: true, result: "moved to the next field" };
        }
        press(target, step.keys);
        return { ok: true, result: `pressed ${step.keys}` };
      }
      case "scroll": {
        const box = scroller();
        const before = box ? box.scrollTop : scrollY;
        (box ?? window).scrollBy({ top: step.amount * innerHeight / 3, behavior: "instant" });
        await settle();
        const after = box ? box.scrollTop : scrollY;
        return { ok: true, result: after === before ? "the page did not move (it is at the end)" : "scrolled" };
      }
      default:
        return { ok: false, result: "unknown step" };
    }
  }

  // ---- the frame that says "Hushwork is working here" --------------------------------------------------------------------------------
  let frameHost = null;
  let frameLabel = null;
  let frameState = null;
  let frameResume = null;
  let frameEdge = null;
  let frameDot = null;
  let pausedNow = false;
  function frame(on, label, paused = false) {
    working = on && !paused;
    pausedNow = on && paused;
    if (!on) { frameHost?.remove(); frameHost = null; return; }
    if (!frameHost || !frameHost.isConnected) {
      frameHost = document.createElement("hushwork-frame");
      const root = frameHost.attachShadow({ mode: "closed" });
      root.innerHTML = `<style>
        :host { all: initial; }
        .edge { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; box-shadow: inset 0 0 0 3px rgba(124, 58, 237, 0.85), inset 0 0 28px rgba(124, 58, 237, 0.28); border-radius: 0; }
        .pill { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 2147483647; display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 14px; border-radius: 999px; background: #1c1926; color: #f7f6f9; font: 500 13px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 16px 40px rgba(28, 25, 38, 0.28), 0 2px 8px rgba(28, 25, 38, 0.16); max-width: min(560px, calc(100vw - 32px)); }
        .dot { width: 8px; height: 8px; border-radius: 50%; background: #a476ff; flex: none; animation: breathe 2.4s ease-in-out infinite; }
        .words { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .words b { font-weight: 600; }
        button[hidden] { display: none; }
        button.resume { background: #7c3aed; }
        button.resume:hover { background: #6d28d9; }
        button { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); color: #fff; font: 600 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; }
        button:hover { background: rgba(255, 255, 255, 0.2); }
        button:focus-visible { outline: 2px solid #a476ff; outline-offset: 2px; }
        @keyframes breathe { 50% { opacity: 0.35; } }
        @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
      </style><div class="edge"></div><div class="pill" role="status"><span class="dot"></span><span class="words"><b>Hushwork</b> <span class="state">is working in this tab</span><span class="what"></span></span><button type="button" class="resume" hidden>Resume</button><button type="button" class="stop">Stop</button></div>`;
      frameLabel = root.querySelector(".what");
      frameState = root.querySelector(".state");
      frameResume = root.querySelector(".resume");
      frameEdge = root.querySelector(".edge");
      frameDot = root.querySelector(".dot");
      root.querySelector(".stop").addEventListener("click", (event) => { if (event.isTrusted) chrome.runtime.sendMessage({ hw: "stop_from_page" }); });
      frameResume.addEventListener("click", (event) => { if (event.isTrusted) chrome.runtime.sendMessage({ hw: "resume_from_page" }); });
      (document.body ?? document.documentElement).appendChild(frameHost);
    }
    frameLabel.textContent = label ? ` · ${label}` : "";
    frameState.textContent = paused ? "is paused: the page is yours" : "is working in this tab";
    frameResume.hidden = !paused;
    frameEdge.style.opacity = paused ? "0.35" : "1";
    frameDot.style.animationPlayState = paused ? "paused" : "running";
    frameDot.style.background = paused ? "#fbbf24" : "#a476ff";
  }

  // The person touched the page while Hushwork was working: Hushwork pauses, so the two never fight over it.
  const touched = (event) => {
    if (!working || !event.isTrusted || event.composedPath().includes(frameHost)) return;
    if (event.type === "keydown" && ["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
    chrome.runtime.sendMessage({ hw: "touched" });
  };
  addEventListener("pointerdown", touched, true);
  addEventListener("keydown", touched, true);

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (message?.hw === "read") { reply(safeRead()); return false; }
    if (message?.hw === "settle") { settleDown(message.max, message.quiet).then(reply); return true; }
    if (message?.hw === "frame") { frame(message.on, message.label, message.paused); reply(true); return false; }
    if (message?.hw === "act") { act(message.step).then(reply, (problem) => reply({ ok: false, result: `failed: ${clip(problem?.message, 100)}` })); return true; }
    return false;
  });
})();
