// The extension's own last check, on the element the page really has, just before a step runs. The Hushwork server checks first
// (hushwork-app/lib/ai/browser.js browserNeedsYes); this runs again here so that neither the AI nor the server alone can make Chrome
// send, buy, post, submit or delete without the person's yes, and so that a password or card field is never typed into.

export const RISKY = /\b(send|sent|repl[yi]|forward|delet|remov|eras|trash|discard|empty|uninstall|pay|buy|purchas|order|checkout|check out|place order|subscrib|donat|transfer|withdraw|post|publish|tweet|share|invit|submit|confirm|approv|accept|agree|sign up|install|upload|save|overwrit|replac|merg|deploy|book|reserve|close account|deactivat|unfollow|block|log ?out|sign ?out)\w{0,4}\b/i;
const CARD = /\b(?:\d[ -]?){13,19}\b/;
const KEYISH = /\b(sk|pk|rk|ghp|gho|xox[abp]|hw|hwa)[-_][A-Za-z0-9_-]{16,}\b|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const ALWAYS_ASK_KEYS = /^(ctrl\+enter|ctrl\+w|ctrl\+shift\+w|shift\+delete|ctrl\+shift\+delete|ctrl\+s|ctrl\+p)$/;

// action: the step from the server. elements: the page reading it was made from. Returns null, "blocked", or the reason for the card.
export function localCheck(action, elements) {
  if (!action) return "blocked";
  const el = action.id !== undefined ? elements.find((one) => one.id === action.id) : null;
  const label = el?.name || action.target || "this";
  const about = `${action.target ?? ""} ${action.say ?? ""} ${el?.name ?? ""}`;
  switch (action.action) {
    case "type":
      if (el?.secret || CARD.test(action.text) || KEYISH.test(action.text)) return "blocked";
      if (action.enter && (action.risky || el?.form === "form" || RISKY.test(about))) return `type “${action.text.slice(0, 60)}” into “${label}” and press Enter`;
      return action.risky ? `type “${action.text.slice(0, 60)}” into “${label}”` : null;
    case "click":
      if (el?.disabled) return null;
      return action.risky || el?.risky || (el?.submit && el?.form === "form") || RISKY.test(about) ? `click “${label}”` : null;
    case "select":
      return action.risky || el?.risky ? `choose “${action.option}” in “${label}”` : null;
    case "key":
      if (ALWAYS_ASK_KEYS.test(action.keys)) return `press ${action.keys}`;
      return action.risky || (action.keys === "enter" && RISKY.test(about)) ? `press ${action.keys}` : null;
    case "go":
    case "new_tab":
      if (action.url && !/^https?:\/\//i.test(action.url)) return "blocked";
      return action.risky ? `open ${action.url || "a new tab"}` : null;
    default:
      return null;
  }
}

// The stricter of the two answers: "blocked" beats a reason, a reason beats null.
export const stricter = (a, b) => (a === "blocked" || b === "blocked" ? "blocked" : a || b || null);
