import test from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIES, PHASES, PLAYBOOKS, playbookFor, tasksFromPlaybook, triage,
  sortTimeline, sortEvidence, taskProgress, validateIntake,
  buildReportMarkdown, sampleIncident, migrateIncident,
} from "../js/core.mjs";

let n = 0;
const makeId = () => `id-${++n}`;

test("every category has a complete playbook in phase order", () => {
  assert.equal(CATEGORIES.length, 7);
  for (const cat of CATEGORIES) {
    const book = playbookFor(cat.id);
    for (const phase of PHASES) {
      assert.ok(Array.isArray(book[phase.id]) && book[phase.id].length >= 3,
        `${cat.id} ${phase.id} needs at least 3 steps`);
      for (const step of book[phase.id]) assert.ok(step.length > 20, "steps are written out, not fragments");
    }
  }
});

test("unknown category falls back to a real playbook", () => {
  assert.equal(playbookFor("nope"), PLAYBOOKS.phishing);
});

test("tasksFromPlaybook preserves phase order and starts open", () => {
  const tasks = tasksFromPlaybook("ransomware", makeId);
  const phases = tasks.map((t) => t.phase);
  const order = PHASES.map((p) => p.id);
  const sorted = [...phases].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  assert.deepEqual(phases, sorted);
  assert.ok(tasks.every((t) => t.done === false && t.id));
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
});

test("triage: quiet incident is Low with a reason", () => {
  const r = triage({ category: "lost-device", ongoing: false, money: "none", data: "none", customers: false, operations: false });
  assert.equal(r.level, "Low");
  assert.ok(r.reasons.length >= 1);
});

test("triage: confirmed money loss plus ongoing is at least High", () => {
  const r = triage({ category: "momo-fraud", ongoing: true, money: "confirmed", data: "possible", customers: true, operations: false });
  assert.ok(["High", "Critical"].includes(r.level));
  assert.ok(r.reasons.some((x) => x.includes("Money has already")));
  assert.ok(r.doNow[0].includes("bank or MoMo provider"));
});

test("triage: worst case is Critical", () => {
  const r = triage({ category: "ransomware", ongoing: true, money: "confirmed", data: "confirmed", customers: true, operations: true });
  assert.equal(r.level, "Critical");
  assert.ok(r.doNow.some((x) => x.includes("Disconnect")));
});

test("triage: severity rises monotonically with risk factors", () => {
  const base = { category: "phishing", ongoing: false, money: "none", data: "none", customers: false, operations: false };
  const levels = ["Low", "Medium", "High", "Critical"];
  let prev = -1;
  for (const patch of [{}, { ongoing: true }, { ongoing: true, data: "confirmed" },
    { ongoing: true, data: "confirmed", money: "confirmed", customers: true, operations: true }]) {
    const idx = levels.indexOf(triage({ ...base, ...patch }).level);
    assert.ok(idx >= prev);
    prev = idx;
  }
});

test("timeline and evidence sort by time without mutating input", () => {
  const events = [{ at: "2026-01-02T10:00", text: "b" }, { at: "2026-01-01T09:00", text: "a" }];
  assert.deepEqual(sortTimeline(events).map((e) => e.text), ["a", "b"]);
  assert.equal(events[0].text, "b");
  const ev = [{ collectedAt: "2026-01-03T00:00", what: "c" }, { collectedAt: "2026-01-01T00:00", what: "a" }];
  assert.deepEqual(sortEvidence(ev).map((e) => e.what), ["a", "c"]);
});

test("taskProgress counts and percentages", () => {
  assert.deepEqual(taskProgress([]), { done: 0, total: 0, percent: 0 });
  assert.deepEqual(taskProgress([{ done: true }, { done: false }, { done: true }, { done: false }]),
    { done: 2, total: 4, percent: 50 });
});

test("validateIntake flags missing title, category and time", () => {
  const errors = validateIntake({});
  assert.ok(errors.title && errors.category && errors.discoveredAt);
  assert.deepEqual(validateIntake({ title: "x", category: "bec", discoveredAt: "2026-01-01T10:00" }), {});
});

test("report markdown contains summary, sorted timeline, evidence and actions", () => {
  const inc = sampleIncident(makeId, new Date("2026-12-19T12:00:00"));
  inc.timeline.reverse();
  const md = buildReportMarkdown(inc);
  assert.ok(md.startsWith("# Incident report: Fake MoMo reversal"));
  assert.ok(md.includes("Sample data"));
  assert.ok(md.includes("## Timeline") && md.includes("## Evidence index"));
  assert.ok(md.includes("## Outstanding actions") && md.includes("## Lessons learned"));
  assert.ok(md.includes("not legal advice"));
  const first = md.indexOf("Call received");
  const last = md.indexOf("Incident opened");
  assert.ok(first > -1 && last > first, "timeline is chronological in the report");
  assert.ok(!md.includes("\u2014"), "no em dashes in the report");
});

test("sample incident is labelled and internally consistent", () => {
  const inc = sampleIncident(makeId, new Date("2026-12-19T12:00:00"));
  assert.equal(inc.sample, true);
  assert.ok(inc.description.includes("Sample data"));
  assert.ok(inc.tasks.length >= 12);
  assert.ok(inc.evidence.length >= 3 && inc.timeline.length >= 3);
  assert.ok(["Medium", "High", "Critical"].includes(inc.severity));
});

test("sample incident carries the approved facts and a pending evidence item", () => {
  const inc = sampleIncident(makeId, new Date("2026-12-20T14:56:00"));
  assert.equal(inc.business, "Adom Provisions");
  assert.equal(inc.moneyAtRisk, "GH\u20B54,850");
  assert.equal(inc.facts.transactionId, "88291047365");
  assert.equal(inc.facts.callerNumber, "024 418 2218");
  assert.equal(inc.destination, "024 418 2218");
  assert.equal(inc.severity, "High");
  assert.ok(inc.tasks[0].text.startsWith("Write down the codes. Then we call together."));
  assert.ok(inc.tasks.every((t) => !t.done), "sample starts at step 1");
  const pending = inc.evidence.filter((e) => e.status === "pending");
  assert.equal(pending.length, 1);
  assert.equal(sortEvidence(inc.evidence).at(-1).what, "Counter CCTV clip", "still to save sorts last");
  const md = buildReportMarkdown(inc);
  assert.ok(md.includes("88291047365") && md.includes("Still to save"));
});

test("migrateIncident fills new fields without deleting old data", () => {
  const old = {
    id: "x1", title: "Old incident", category: "phishing", status: "Open",
    tasks: [{ id: "t1", phase: "contain", text: "Do a thing", done: true }],
    evidence: [{ id: "e1", what: "Screenshot", collectedAt: "2026-01-01T09:00" }],
    timeline: [], notes: "keep me",
  };
  const inc = migrateIncident(old);
  assert.equal(inc.notes, "keep me");
  assert.equal(inc.tasks[0].done, true);
  assert.equal(inc.tasks[0].skipped, false);
  assert.deepEqual(inc.facts, { transactionId: "", callerNumber: "", amount: "", transferTime: "" });
  assert.equal(inc.evidence[0].status, "saved");
  assert.deepEqual(inc.threadNotes, []);
  assert.deepEqual(inc.assets, []);
});
