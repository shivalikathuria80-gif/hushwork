import assert from "node:assert/strict";
import { test } from "node:test";
import { runPageTool } from "./page-tools.js";

// A pretend place with files, so the asking rules can be checked without a browser.
const pretend = (name, files = {}) => ({
  name, files, check: () => {}, exists: async (path) => path in files, list: async () => Object.keys(files),
  file: async (path) => { if (!(path in files)) throw new Error("no file"); return new File([files[path]], path); },
  write: async (path, data) => { files[path] = data; return ""; }, move: async (a, b) => { files[b] = files[a]; delete files[a]; }, trash: async (path) => { delete files[path]; },
});

test("nothing in the person's folder changes without a yes; the chat's own folder needs none", async () => {
  const folder = pretend("theirs", { "a.txt": "one two" }); const scratch = pretend("mine");
  const cards = []; const no = async (card) => { cards.push(card); return false; };
  const room = { folder, scratch, plan: () => {} };
  for (const [name, args] of [["write_file", { path: "b.txt", content: "x" }], ["edit_file", { path: "a.txt", find: "two", replace: "2" }], ["move_files", { moves: [{ from: "a.txt", to: "c.txt" }] }], ["delete_files", { paths: ["a.txt"] }]]) {
    const result = await runPageTool(name, args, room, no);
    assert.match(result.text, /said no/, name);
  }
  assert.equal(cards.length, 4);
  assert.deepEqual(folder.files, { "a.txt": "one two" });
  assert.equal(cards[1].items[0].before, "two");
  await runPageTool("write_file", { path: "run.bat", content: "x" }, room, no);
  assert.equal(cards[4].always, true); // asked even after "allow all"
  await runPageTool("edit_file", { path: "a.txt", find: "two", replace: "$& 2" }, room, async () => true);
  assert.equal(folder.files["a.txt"], "one $& 2");
  assert.deepEqual((await runPageTool("write_file", { path: "r.docx", content: "# Hi" }, { folder: null, scratch, plan: () => {} }, no)).files, ["r.docx"]);
  assert.equal(cards.length, 5);
  assert.deepEqual((await runPageTool("move_files", { moves: [{ from: "a.txt", to: "z.txt" }] }, room, async () => true)).moved, { "a.txt": "z.txt" });
  assert.match((await runPageTool("write_file", { path: "deck.pptx", content: "x" }, room, no)).text, /cannot make/);
  assert.equal((await runPageTool("read_file", { path: "nope.txt" }, room, no)).failed, true);
});
