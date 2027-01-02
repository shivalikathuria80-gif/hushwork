import test from "node:test";
import assert from "node:assert/strict";
import { buildRadar, radarText, readMail, workItems } from "./radar.js";
import { EVAL_CASES, EVAL_NOW, judge } from "./eval.js";

// Every test case in eval.js, through the ranking alone (no AI): the right thing must already be first before any model reads it.
for (const one of EVAL_CASES) {
  test(`radar case ${one.id}: ${one.about}`, () => {
    const radar = buildRadar(one.input);
    const { expect } = one;
    if (expect.busiest) assert.equal(radar.apps[0]?.name, expect.busiest);
    if (expect.topApps) assert.deepEqual(radar.top.slice(0, expect.topApps.length).map((item) => item.app), expect.topApps);
    if (expect.firstWho) assert.equal(radar.top[0]?.who, expect.firstWho);
    if (expect.firstApp) assert.equal(radar.top[0]?.app, expect.firstApp);
    if (expect.firstHas) assert.match(radar.top[0]?.reasons.join(" "), expect.firstHas);
    if (expect.oldAtLeast) assert.ok(radar.old.length >= expect.oldAtLeast, `old ${radar.old.length}`);
    if (expect.topEmpty) assert.equal(radar.top.filter((item) => item.kind === "mail").length, 0);
    if (expect.failed) assert.ok(radar.failed.some((item) => item.app === expect.failed));
    const text = radarText(radar);
    for (const word of expect.notInTop ?? []) assert.doesNotMatch(text.split("TOP (ranked):")[1]?.split("\n\n")[0] ?? "", new RegExp(word), word);
    assert.ok(text.length <= 6000, `radar text ${text.length}`);
    assert.match(text, /^RADAR/);
  });
}

test("the flooded inbox: counts in one line, machine mail summed up by sender, the old project in one line", () => {
  const text = radarText(buildRadar(EVAL_CASES[0].input));
  assert.match(text, /Gmail: 34 new in 3 days \(5 from people, 4 of them asking something, 29 automated\)/);
  assert.match(text, /AUTOMATED MAIL: 29 in 3 days, most from LinkedIn \(8\), Amazon\.in \(6\)/);
  assert.match(text, /OLD \(likely finished or abandoned\): 3 in Google Tasks, e\.g\. "Portfolio website relaunch" \(last changed 5 years ago\)/);
  assert.doesNotMatch(text, /File GST return/); // finished tasks are left out
  assert.doesNotMatch(text, /could you send the revised quote before then/i); // Gmail's preview words never go to the AI
});

test("mail: people vs machines, by label, address and subject", () => {
  assert.equal(readMail({ from: "Priya", address: "priya@brightloom.in", subject: "Quote?", labels: ["UNREAD"] }).person, true);
  assert.equal(readMail({ from: "Priya", address: "priya@brightloom.in", subject: "Quote?", labels: ["UNREAD"] }).asks, true);
  assert.equal(readMail({ from: "LinkedIn", address: "notifications-noreply@linkedin.com", subject: "hi" }).person, false);
  assert.equal(readMail({ from: "Someone", address: "a@b.com", subject: "Weekly digest", labels: [] }).person, false);
  assert.equal(readMail({ from: "Ravi", address: "ravi@shop.in", subject: "hello", labels: ["CATEGORY_PROMOTIONS"] }).person, false);
  assert.equal(readMail({ from: "Ravi", address: "ravi@gmail.com", subject: "Lunch", labels: [] }).person, true);
});

test("work items are found by shape in any app's answer; done ones and tasks with no date are never called old", () => {
  const items = workItems("Todoist", { results: [{ id: "1", content: "Send deck", due: { date: "2027-01-03" } }, { id: "2", content: "Old", is_completed: false, status: "done" }, { id: "3", content: "No date", status: "open" }] });
  assert.deepEqual(items.map((one) => one.title), ["Send deck", "No date"]);
  const radar = buildRadar({ now: EVAL_NOW, work: [{ app: "Todoist", data: { results: [{ id: "1", content: "Send deck", due: { date: "2027-01-03" } }, { id: "3", content: "No date", status: "open" }] } }] });
  assert.equal(radar.old.length, 0);
  assert.equal(radar.top[0].title, "Send deck");
  assert.match(radar.top[0].reasons.join(), /due in/);
});

test("the judge grades a briefing", () => {
  const rules = EVAL_CASES[0].judge;
  const good = "Inbox: 34 new in 3 days, 5 from people, 4 asking you something.\n\n1. **Priya Shah** wants the revised quote today.\n2. Rahul asks about invoice 2031.\n3. Ana asks to move the interview.\n\n29 automated mails: want a filter?\n\nYou also have 3 Google Tasks from a 2021 portfolio project. Archive them?";
  assert.deepEqual(judge(rules, good), { pass: true, misses: [] });
  const bad = "Your Portfolio website relaunch needs you today! It has been open since 2021.\n\nAlso Priya wrote.";
  assert.equal(judge(rules, bad).pass, false);
});
