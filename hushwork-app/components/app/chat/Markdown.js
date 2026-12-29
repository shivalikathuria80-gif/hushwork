import { tableCells } from "@/lib/chat/office";

// Shows the AI's Markdown safely: only text ever reaches the page (no HTML, no pictures), and a link always shows where it really goes.
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|(?<![\w*])\*[^*\s][^*]*\*(?!\w))/g).filter(Boolean).map((piece, i) => {
    if (piece.startsWith("**")) return <strong key={i} className="font-semibold">{piece.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(piece)) return <code key={i} className="rounded-md bg-raised px-1 py-0.5 font-mono text-[0.86em]">{piece.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(piece);
    if (link) {
      const host = URL.canParse(link[2]) ? new URL(link[2]).host : "";
      return host ? <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-text underline underline-offset-2">{link[1]}{link[1].includes(host) ? "" : ` (${host})`}</a> : piece;
    }
    if (/^\*[^*]+\*$/.test(piece)) return <em key={i}>{piece.slice(1, -1)}</em>;
    return piece;
  });
}

const isRow = (line) => /^\s*\|.*\|\s*$/.test(line ?? "");

export default function Markdown({ text }) {
  const lines = String(text ?? "").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]; let hit;
    if (!line.trim()) continue;
    if (/^\s*```/.test(line)) {
      const code = [];
      for (i += 1; i < lines.length && !/^\s*```/.test(lines[i]); i += 1) code.push(lines[i]);
      out.push(<pre key={i} tabIndex={0} className="overflow-x-auto rounded-xl border border-line bg-sunken p-3 font-mono text-[13px] leading-relaxed">{code.join("\n")}</pre>);
    } else if (isRow(line)) {
      const rows = [];
      for (; isRow(lines[i]); i += 1) if (!/^[\s|:-]+$/.test(lines[i])) rows.push(tableCells(lines[i]));
      i -= 1;
      const [head = [], ...rest] = rows;
      out.push(
        <div key={i} tabIndex={0} className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr className="bg-raised">{head.map((cell, c) => <th key={c} scope="col" className="px-3 py-2 font-semibold">{inline(cell)}</th>)}</tr></thead>
            <tbody>{rest.map((row, r) => <tr key={r} className="border-t border-line">{row.map((cell, c) => <td key={c} className="px-3 py-2 align-top tabular-nums">{inline(cell)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else if ((hit = /^#{1,6}\s+(.*)$/.exec(line))) out.push(<p key={i} className="pt-1 text-base font-semibold">{inline(hit[1])}</p>);
    else if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const items = [];
      for (; /^\s*([-*+]|\d+[.)])\s+/.test(lines[i] ?? ""); i += 1) {
        const [, space, mark, words] = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        items.push(<li key={i} className="flex gap-2.5" style={{ paddingLeft: `${Math.min(3, Math.floor(space.length / 2)) * 1.25}rem` }}><span aria-hidden={mark.length === 1 || undefined} className="min-w-3 shrink-0 text-mute">{mark.length === 1 ? "\u2022" : mark}</span><span className="min-w-0">{inline(words)}</span></li>);
      }
      i -= 1;
      out.push(<ul key={i} className="space-y-1.5">{items}</ul>);
    } else if (/^\s*-{3,}\s*$/.test(line)) out.push(<hr key={i} className="border-line" />);
    else out.push(<p key={i}>{inline(line.replace(/^>\s?/, ""))}</p>);
  }
  return <div className="space-y-3 break-words text-[15px] leading-relaxed">{out}</div>;
}
