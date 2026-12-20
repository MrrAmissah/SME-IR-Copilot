import {
  CATEGORIES, PHASES, categoryById, tasksFromPlaybook, triage,
  sortTimeline, sortEvidence, taskProgress, validateIntake,
  formatDateTime, buildReportMarkdown, sampleIncident, migrateIncident,
} from "./core.mjs";

/* SME-IR-Copilot, incident command.
   One current step large in the near-black command panel, the record in the
   white rail beside it: money at risk, timeline, evidence. The plain voice
   from the calm-copilot frame lives in the copy. Everything is derived from
   the incident record itself; core.mjs logic and the storage key are
   unchanged, so saved incidents survive the rebuild. */

const STORAGE_KEY = "sme-ir-copilot:v1";
const main = document.getElementById("main");
const toastEl = document.getElementById("toast");
const presenceEl = document.getElementById("presence");
const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const timeOf = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
};
const dayOf = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(d);
};
const icon = (name, cls = "") => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

let state = load();
let filters = { status: "all", query: "" };
let wizard = null;
let helpOpenFor = "";
let noteOpen = false;
let announce = "";

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.incidents)) return { incidents: parsed.incidents.map(migrateIncident) };
    }
  } catch { /* corrupted storage falls through to a fresh sample */ }
  return { incidents: [migrateIncident(sampleIncident(makeId))] };
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
save();

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastEl.classList.remove("show"), 3200);
}
function download(filename, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "incident";

document.getElementById("export-all").addEventListener("click", () => {
  download("sme-ir-copilot-backup.json", JSON.stringify(state, null, 2), "application/json");
  toast("Backup downloaded. Keep it somewhere safe.");
});
document.getElementById("import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const incidents = Array.isArray(parsed) ? parsed : parsed.incidents;
    if (!Array.isArray(incidents) || incidents.some((i) => !i.id || !i.title || !i.category)) throw new Error("bad shape");
    state = { incidents: incidents.map(migrateIncident) };
    save(); route();
    toast(`Imported ${incidents.length} incident${incidents.length === 1 ? "" : "s"}.`);
  } catch {
    toast("That file could not be imported. Choose a backup exported from this app.");
  }
  event.target.value = "";
});

/* ---------------- The voice ----------------
   Plain Ghanaian English. Warm, direct, no jargon, never blaming staff.
   An opening line per incident type, a line for each phase change, and
   plainer help for when a step feels hard. */

const OPENINGS = {
  phishing: {
    voice: "I am here. Somebody may have your password, so we move quietly and we move first.",
    plain: "Do not blame whoever clicked. These messages are built to fool busy people, and shame only slows us down. We will lock the account down, then look at what was touched.",
  },
  "momo-fraud": {
    voice: "I am here, and we take this one step at a time.",
    plain: "That reversal story is a known trick, planned by the caller. Whoever took the call did not cause this. Speed matters now, because a provider can sometimes freeze the money if we tell them quickly.",
  },
  ransomware: {
    voice: "I am here. Do not touch anything in a hurry. First we stop it spreading, then we see what we have.",
    plain: "Locked files are frightening, but paying quickly rarely ends well. We will separate the sick machines from the healthy ones and protect your backups before anybody wipes anything.",
  },
  bec: {
    voice: "I am here. A payment went to the wrong place because somebody faked an instruction. That is fraud, not carelessness.",
    plain: "These emails are written to look exactly like your supplier or your boss. We will call the bank first, then verify the real details by voice, never by replying to that thread.",
  },
  takeover: {
    voice: "I am here. Somebody is wearing your business name in public. We will warn your customers and take the account back.",
    plain: "Do not pay anybody who promises to recover it for you. That is a second scam riding on the first. We go through the platform itself, and we tell customers through channels you still control.",
  },
  "lost-device": {
    voice: "I am here. A phone is gone, but a phone can be locked, traced and replaced. Let us protect what was inside it.",
    plain: "Whoever lost it should say exactly what was on it, without fear. MoMo, contacts, records, signed in accounts. The honest list is what lets us close every door in order.",
  },
  insider: {
    voice: "I am here. This one needs a cool head. We gather facts first, and we accuse nobody until the evidence speaks.",
    plain: "Suspicion is not proof, and a wrong accusation can break a good team. We will quietly protect the records and the money while we check what actually happened.",
  },
};

const PHASE_SAY = {
  contain: "First, we stop it getting worse. Nothing else matters until the bleeding is held.",
  preserve: "Contain is finished. Now we protect the proof, while it is still fresh. Originals stay untouched; we work from copies.",
  recover: "The proof is safe. Now we remove the cause and bring things back, carefully, so this does not return next week.",
  report: "The business is standing again. Now we tell the people who need to know, plainly and in writing, so there is a record outside this room.",
};

const PHASE_HELP = {
  contain: "This step is about stopping further loss, not solving everything. If you are not sure how, do the smallest safe version now and write down what you did. A partial lock today beats a perfect one tomorrow.",
  preserve: "Take a screenshot that shows the sender, the time and the full message. Do not crop out the parts that look bad. Keep the original on the device it arrived on, and note who collected the copy and where it is stored.",
  recover: "Go slowly here. Change one thing, check the business still works, then change the next. If a step needs an IT person, that is fine; write their name beside the step and keep moving on the others.",
  report: "You are not filing a court case. You are leaving a clear record with the right people: what happened, when, what you did, and what you need. Keep every reference number they give you with this incident.",
};

const CATEGORY_HELP = {
  phishing: "Use a different phone or computer for password changes, not the one that clicked. If the account offers sign out all devices, use it; that throws out whoever is inside.",
  "momo-fraud": "Call the provider on a number you already trust, from the SIM pack, the app, or the back of your card. Never a number the caller gave you. Ask for a freeze or reversal and write the reference number down before you hang up.",
  ransomware: "Unplug the network cable or switch Wi-Fi off on affected machines. Leave them powered if you can, and photograph every screen. Do not connect backup drives to a sick machine.",
  bec: "Phone the supplier on a number from an old invoice, not from the suspicious email. Read the account details aloud together. If they differ, trust the voice you know.",
  takeover: "Start recovery from a device and email you still control. Warn customers on every channel left to you, and tell them plainly not to pay for orders from the compromised account.",
  "lost-device": "Call the provider and bank first, then lock the device remotely if you can. Change passwords for anything that was signed in, starting with email and MoMo.",
  insider: "Write facts and suspicions in two separate lists. Export records before anything changes, and take advice before any confrontation. Quiet and documented wins here.",
};

const leadName = (inc) => {
  if (inc.lead) return inc.lead.split(" ")[0];
  const first = (inc.contacts || [])[0];
  if (!first) return "";
  const name = first.split(",")[0].trim();
  return /^[A-Za-z][A-Za-z' -]{0,24}$/.test(name) ? name.split(" ")[0] : "";
};
const currentTask = (inc) => inc.tasks.find((t) => !t.done && !t.skipped) || null;
const skippedTasks = (inc) => inc.tasks.filter((t) => !t.done && t.skipped);
const phaseLabel = (id) => (PHASES.find((ph) => ph.id === id) || PHASES[0]).label;
const phaseHint = (id) => (PHASES.find((ph) => ph.id === id) || PHASES[0]).hint;

function splitStep(text) {
  const clean = String(text || "").trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g) || [clean];
  let title = sentences[0].trim();
  // Two short opening sentences make one headline: "Write down the codes.
  // Then we call together." Everything after is the plain explanation.
  if (sentences.length > 1 && (title + " " + sentences[1].trim()).length <= 64) {
    title = `${title} ${sentences[1].trim()}`;
    return { title, why: sentences.slice(2).join(" ").trim() };
  }
  return { title, why: sentences.slice(1).join(" ").trim() };
}
const shortStep = (text) => splitStep(text).title.replace(/\.$/, "");

function severityPill(inc) {
  const calm = inc.severity === "Low" || inc.severity === "Medium";
  return `<span class="sev-pill ${calm ? "calm" : ""}">${icon("alert", "sm")}${esc(inc.severity)} severity</span>`;
}

/* ---------------- Home: open incidents as quiet rows ---------------- */
function renderHome() {
  presenceEl.textContent = "beside you, one step at a time";
  const list = state.incidents.filter((i) =>
    (filters.status === "all" || (filters.status === "open" ? i.status !== "Closed" : i.status === "Closed")) &&
    (!filters.query || `${i.title} ${categoryById(i.category).label} ${i.status} ${i.severity}`.toLowerCase().includes(filters.query.toLowerCase())));
  const open = state.incidents.filter((i) => i.status !== "Closed");

  const intro = state.incidents.length === 0
    ? `<h1>Hello. I am your copilot for the bad days.</h1>
       <p>When money goes missing, an account is taken, or files lock up, tell me what happened.
       I will ask a few plain questions, tell you honestly how serious it is, and walk beside you
       one step at a time while I keep the record. Nothing you tell me leaves this device.</p>`
    : `<h1>${open.length ? "I am here. We pick up where we left off." : "All quiet for now. I am here if that changes."}</h1>
       <p>${open.length
         ? `${open.length} incident${open.length === 1 ? " is" : "s are"} still open. One step at a time, and the record writes itself as we go.`
         : "Every incident on this device is closed. The reports are still here when you need them."}</p>`;

  main.innerHTML = `<section class="page">
    <div class="home-intro rise">${intro}
      <div class="home-actions">
        <a class="btn btn-primary" href="#/new">Something happened${icon("arrow", "go")}</a>
        ${state.incidents.some((i) => i.sample) ? `<a class="btn" href="#/incident/sample-1">See the sample incident</a>` : ""}
        ${state.incidents.length === 0 ? `<button class="btn" id="restore-sample" type="button">Load the sample incident</button>` : ""}
      </div>
    </div>
    ${state.incidents.length ? `
    <div class="index-head"><h2>Incidents on this device</h2></div>
    ${state.incidents.length > 3 ? `<div class="filters">
      <div class="chips" role="group" aria-label="Show incidents">
        ${[["all", "All"], ["open", "Still open"], ["closed", "Closed"]].map(([v, label]) =>
          `<button class="chip" type="button" data-filter-status="${v}" aria-pressed="${filters.status === v}">${label}</button>`).join("")}
      </div>
      <label class="visually-hidden" for="f-query">Search incidents by title, type, status or severity</label>
      <input id="f-query" type="text" placeholder="Search title, type or severity" value="${esc(filters.query)}">
    </div>` : ""}
    ${list.length ? list.map(incidentRow).join("")
      : `<div class="empty"><h3>Nothing matches that search.</h3>
         <p>Try a shorter search, or show all incidents. I have not lost anything; it is all still here.</p>
         <button class="btn" id="clear-filters" type="button">Show all incidents</button></div>`}
    <details class="manage-records">
      <summary>Manage records on this device</summary>
      <p>
        <button class="text-link" id="reset-data" type="button">Reset to the sample incident</button> or
        <button class="text-link danger" id="clear-data" type="button">delete all incidents</button>.
        Export a backup first if you need your records.
      </p>
    </details>` : ""}
  </section>`;

  const bind = (id, key) => document.getElementById(id)?.addEventListener("input", (e) => {
    filters[key] = e.target.value;
    const pos = e.target.selectionStart;
    renderHome();
    const el = document.getElementById(id);
    el?.focus(); if (pos != null && el.setSelectionRange) el.setSelectionRange(pos, pos);
  });
  bind("f-query", "query");
  main.querySelectorAll("[data-filter-status]").forEach((chip) => chip.addEventListener("click", () => {
    filters.status = chip.dataset.filterStatus; renderHome();
    main.querySelector(`[data-filter-status="${filters.status}"]`)?.focus();
  }));
  document.getElementById("clear-filters")?.addEventListener("click", () => { filters = { status: "all", query: "" }; renderHome(); });
  document.getElementById("restore-sample")?.addEventListener("click", () => { state.incidents.push(migrateIncident(sampleIncident(makeId))); save(); renderHome(); });
  document.getElementById("reset-data")?.addEventListener("click", () => {
    if (confirm("Replace everything on this device with the sample incident? Export a backup first if you need your records.")) {
      state = { incidents: [migrateIncident(sampleIncident(makeId))] }; save(); renderHome(); toast("Reset to the sample incident.");
    }
  });
  document.getElementById("clear-data")?.addEventListener("click", () => {
    if (confirm("Delete all incidents stored on this device? This cannot be undone.")) {
      state = { incidents: [] }; save(); renderHome(); toast("All incidents deleted from this device.");
    }
  });
}

function incidentRow(i) {
  const p = taskProgress(i.tasks);
  const next = currentTask(i);
  return `<a class="incident-row" href="#/incident/${esc(i.id)}">
    <div class="row-top">
      <h3>${esc(i.title)}</h3>
      ${i.moneyAtRisk ? `<div class="money"><b>${esc(i.moneyAtRisk)}</b><span>money at risk</span></div>` : ""}
    </div>
    <p class="meta">${severityPill(i)}<span>${esc(i.status)}</span><span aria-hidden="true">·</span>
      <span>${esc(categoryById(i.category).label)}</span><span aria-hidden="true">·</span>
      <span>opened <span class="mono">${esc(timeOf(i.createdAt || i.discoveredAt))}</span> ${esc(dayOf(i.createdAt || i.discoveredAt))}</span>
      ${i.sample ? `<span class="sample-tag">Sample data</span>` : ""}</p>
    <p class="next">${next
      ? `<span>Next step:</span> ${esc(shortStep(next.text))}.`
      : p.done === p.total && p.total ? "Every step is done. The report is ready when you are." : `${p.done} of ${p.total} steps done.`}</p>
    <div class="progress-track" aria-hidden="true"><i style="width:${p.percent}%"></i></div>
  </a>`;
}

/* ---------------- Intake: one question per screen ---------------- */
const QUESTIONS = [
  { key: "ongoing", ask: "Is it still happening?", plain: "The attacker may still have access, money may still be moving, or files may still be locking. If you are not sure, say yes and we will be careful.",
    options: [["yes", "Yes, or I am not sure"], ["no", "No, it has stopped"]] },
  { key: "money", ask: "Is money lost, or at risk?", plain: "Count MoMo and bank transfers, and payments sent to a wrong account. Even a small test transfer counts.",
    options: [["confirmed", "Yes, money has moved"], ["possible", "Possibly"], ["none", "No money involved"]] },
  { key: "data", ask: "Is personal data involved?", plain: "Customer or staff names, phone numbers, Ghana Card details, records or documents. Think about what the other side could now see or use.",
    options: [["confirmed", "Yes, confirmed"], ["possible", "Possibly"], ["none", "No"]] },
  { key: "customers", ask: "Are your customers affected?", plain: "They may have lost money, received fake messages in your name, or be unable to reach you. We will warn them in your own voice if so.",
    options: [["yes", "Yes"], ["no", "No"]] },
  { key: "operations", ask: "Is normal business disrupted?", plain: "You cannot trade, reach your records, or use key systems or accounts. Be honest; it changes what we do first.",
    options: [["yes", "Yes"], ["no", "No, we can still trade"]] },
];

function freshWizard() {
  return { step: 0, category: "", ongoing: "", money: "", data: "", customers: "", operations: "",
    title: "", discoveredAt: nowLocal(), affected: "", description: "", errors: {} };
}
const answersOf = (w) => ({ category: w.category, ongoing: w.ongoing === "yes", money: w.money || "none",
  data: w.data || "none", customers: w.customers === "yes", operations: w.operations === "yes" });
const TOTAL_Q = 1 + QUESTIONS.length + 1;

function renderWizard() {
  if (!wizard) wizard = freshWizard();
  const w = wizard;
  presenceEl.textContent = "tell me what happened";
  let body = "";

  if (w.step === 0) {
    body = `<h1>Tell me what happened.</h1>
      <p class="lede">Pick the closest one; we will get the details after. Nobody here is in trouble. The honest answer is the useful one.</p>
      <div class="choice-list" role="radiogroup" aria-label="What happened">
        ${CATEGORIES.map((c) => `<button class="choice" type="button" role="radio" aria-checked="${w.category === c.id}" data-category="${c.id}">
          <strong>${esc(c.label)}</strong><span>${esc(c.short)}</span></button>`).join("")}
      </div>
      ${w.errors.category ? `<p class="error">${esc(w.errors.category)}</p>` : ""}`;
  } else if (w.step <= QUESTIONS.length) {
    const q = QUESTIONS[w.step - 1];
    body = `<h1>${esc(q.ask)}</h1>
      <p class="lede">${esc(q.plain)}</p>
      <div class="reply-row" role="radiogroup" aria-label="${esc(q.ask)}">
        ${q.options.map(([v, label], idx) =>
          `<button class="btn ${idx === 0 ? "btn-primary" : "btn-dark"}" type="button" role="radio" aria-checked="${w[q.key] === v}" data-answer="${q.key}:${v}">${esc(label)}</button>`).join("")}
      </div>`;
  } else {
    const result = triage(answersOf(w));
    body = `<h1>Almost there. Give it a name.</h1>
      <p class="lede">So we can talk about it plainly, and the report has a title the provider will understand.</p>
      ${Object.keys(w.errors).length ? `<div class="error-summary" tabindex="-1" id="error-summary" style="margin-top:32px"><h2>There is a problem</h2>
        <ul>${Object.values(w.errors).map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
      <form class="details-form" id="details-form" novalidate>
        <div class="field"><label for="w-title">Incident title</label>
          <input id="w-title" type="text" value="${esc(w.title)}" placeholder="Example: Fake MoMo reversal call at the shop counter" ${w.errors.title ? 'aria-invalid="true"' : ""}>
          ${w.errors.title ? `<p class="error">${esc(w.errors.title)}</p>` : ""}</div>
        <div class="grid-2">
          <div class="field"><label for="w-discovered">When did you first notice it?</label>
            <input id="w-discovered" type="datetime-local" value="${esc(w.discoveredAt)}" ${w.errors.discoveredAt ? 'aria-invalid="true"' : ""}>
            ${w.errors.discoveredAt ? `<p class="error">${esc(w.errors.discoveredAt)}</p>` : ""}</div>
          <div class="field"><label for="w-affected">Affected systems or accounts (optional)</label>
            <input id="w-affected" type="text" value="${esc(w.affected)}" placeholder="Example: Shop MoMo wallet, counter phone"></div>
        </div>
        <div class="field"><label for="w-description">What happened, in your own words (optional)</label>
          <textarea id="w-description" placeholder="Who noticed it, what they saw, and what has been done so far.">${esc(w.description)}</textarea></div>
        <div class="severity-say" aria-live="polite">
          <p class="voice">This is ${esc(result.level)}.</p>
          <p>${esc(result.reasons.join(" "))}</p>
          <p><strong>First thing:</strong> ${esc(result.doNow[0])}</p>
        </div>
        <div class="form-actions">
          <button class="btn btn-dark" type="button" id="w-back">Back</button>
          <button class="btn btn-primary" type="submit">Start, beside me${icon("arrow", "go")}</button>
        </div>
      </form>`;
  }

  main.innerHTML = `<section class="wizard">
    <p class="q-progress">Question <b>${w.step + 1}</b> of ${TOTAL_Q}</p>
    <div class="wizard-panel rise">${body}
      ${w.step > 0 && w.step <= QUESTIONS.length ? `<div class="form-actions"><button class="btn btn-dark" type="button" id="w-back">Back</button></div>` : ""}
      ${w.step === 0 ? `<div class="form-actions"><a class="btn btn-dark" href="#/">Not now</a></div>` : ""}
    </div>
  </section>`;
  document.getElementById("error-summary")?.focus();

  main.querySelectorAll("[data-category]").forEach((btn) => btn.addEventListener("click", () => {
    w.category = btn.dataset.category; w.errors = {}; w.step = 1; renderWizard();
  }));
  main.querySelectorAll("[data-answer]").forEach((btn) => btn.addEventListener("click", () => {
    const [key, value] = btn.dataset.answer.split(":");
    w[key] = value; w.step += 1; renderWizard();
  }));
  document.getElementById("w-back")?.addEventListener("click", () => {
    if (w.step === TOTAL_Q - 1) readDetails(w);
    w.step -= 1; w.errors = {}; renderWizard();
  });
  document.getElementById("details-form")?.addEventListener("submit", (e) => {
    e.preventDefault(); readDetails(w);
    w.errors = validateIntake(w);
    if (Object.keys(w.errors).length) return renderWizard();
    const answers = answersOf(w);
    const result = triage(answers);
    const incident = migrateIncident({
      id: makeId(), sample: false, title: w.title.trim(), category: w.category, status: "Open",
      discoveredAt: w.discoveredAt, description: w.description.trim(), affected: w.affected.trim(),
      answers, severity: result.level, severityReasons: result.reasons, doNow: result.doNow,
      tasks: tasksFromPlaybook(w.category, makeId),
      evidence: [], timeline: [{ id: makeId(), at: w.discoveredAt, text: "Incident discovered and recorded.", by: "" }],
      assets: [], contacts: [], notes: "", lessons: "", threadNotes: [], createdAt: nowLocal(),
    });
    state.incidents.unshift(incident); save(); wizard = null;
    announce = `Incident created. This is ${result.level}. First step is ready.`;
    location.hash = `#/incident/${incident.id}`;
    toast("I am beside you. Start with the first step.");
  });
}
function readDetails(w) {
  w.title = document.getElementById("w-title")?.value ?? w.title;
  w.discoveredAt = document.getElementById("w-discovered")?.value ?? w.discoveredAt;
  w.affected = document.getElementById("w-affected")?.value ?? w.affected;
  w.description = document.getElementById("w-description")?.value ?? w.description;
}

/* ---------------- Workspace shell ---------------- */
const findIncident = (id) => state.incidents.find((i) => i.id === id);

function renderWorkspace(id, tab = "command") {
  const inc = findIncident(id);
  if (!inc) {
    main.innerHTML = `<section class="page"><div class="empty">
      <h3>That incident is not on this device.</h3>
      <p>It may have been deleted, or the link came from another browser. Your records live only where you created them.</p>
      <a class="btn btn-primary" href="#/">Back to incidents</a></div></section>`;
    return;
  }
  if (tab === "conversation" || tab === "playbook") tab = "command";
  if (!["command", "evidence", "timeline", "report"].includes(tab)) tab = "command";
  const meta = [inc.business, categoryById(inc.category).label,
    `opened ${timeOf(inc.createdAt || inc.discoveredAt)}`].filter(Boolean).join(" · ");
  presenceEl.textContent = meta;
  const savedCount = inc.evidence.filter((e) => e.collectedAt).length;
  const tabs = [["command", "Command"], ["evidence", `Evidence ${savedCount} of ${inc.evidence.length}`],
    ["timeline", `Timeline ${inc.timeline.length}`], ["report", "Report"]];

  const bar = `<div class="incident-bar no-print">
      <nav class="tabs" aria-label="Incident sections">
        ${tabs.map(([key, label]) => `<a href="#/incident/${esc(inc.id)}/${key}" aria-selected="${tab === key}">${label}</a>`).join("")}
        <a href="#/">All incidents</a>
      </nav>
      <div class="bar-right">${inc.sample ? `<span class="sample-tag">Sample data</span>` : ""}${severityPill(inc)}</div>
    </div>
    <div aria-live="polite" class="visually-hidden">${esc(announce)}</div>`;
  announce = "";

  if (tab === "report") {
    main.innerHTML = bar + reportTab(inc);
    bindReport(inc); bindDetails(inc);
    return;
  }
  const body = tab === "command" ? commandTab(inc)
    : tab === "evidence" ? evidenceTab(inc) : timelineTab(inc);
  main.innerHTML = bar + `<div class="${tab === "command" ? "command-grid" : "sheet-grid"}">
      ${body}${railHtml(inc)}
    </div>` + (tab === "command" ? planSection(inc) : "");
  bindRail(inc);
  if (tab === "command") bindCommand(inc);
  else if (tab === "evidence") bindEvidence(inc);
  else bindTimeline(inc);
}

/* ---------------- Rail: money, timeline, evidence, details ---------------- */
function evidencePill(e) {
  if (e.collectedAt) {
    return `<span class="pill saved">${icon("check", "sm")}Saved <span class="mono">${esc(timeOf(e.collectedAt))}</span></span>`;
  }
  return `<button class="pill waiting" type="button" data-mark-saved="${esc(e.id)}" aria-pressed="false"
    aria-label="Mark ${esc(e.what)} as saved">${icon("clock", "sm")}<span>Still to save</span></button>`;
}
const evidenceIcon = (e) => /call log|caller|phone call/i.test(`${e.what} ${e.source}`) ? "phone" : "file";

function railHtml(inc) {
  const p = taskProgress(inc.tasks);
  const current = currentTask(inc);
  const events = sortTimeline(inc.timeline);
  const shownEvents = events.slice(-5);
  const evidence = sortEvidence(inc.evidence);

  const money = inc.moneyAtRisk
    ? `<section class="rise d2"><h2>Money at risk</h2>
        <p class="amount">${esc(inc.moneyAtRisk)}</p>
        <p class="amount-sub">${inc.destination ? `Sent to <span class="mono">${esc(inc.destination)}</span>` : esc(inc.status)}
          <span class="pill waiting">${icon("clock", "sm")}${esc(inc.moneyStatus || "Not yet frozen")}</span></p>
      </section>`
    : `<section class="rise d2"><h2>Where things stand</h2>
        <p class="amount">${p.done} of ${p.total}</p>
        <p class="amount-sub">steps done${current ? ` · now in ${esc(phaseLabel(current.phase))}` : ""}</p>
        <div class="progress-track" aria-hidden="true"><i style="width:${p.percent}%"></i></div>
      </section>`;

  const timeline = `<section class="tl rise d3"><h2>Timeline</h2>
    <ol>
      ${shownEvents.map((e) => { const parts = splitStep(e.text); const sub = parts.why || e.by || "";
        return `<li class="ev"><span class="dot"></span><span class="mono">${esc(timeOf(e.at))}</span>
        <p>${esc(parts.title.replace(/\.$/, ""))}${sub ? `<span>${esc(sub)}</span>` : ""}</p></li>`; }).join("")}
      ${current && inc.status !== "Closed" ? `<li class="ev now"><span class="dot"></span><span class="mono">now</span>
        <p>${esc(shortStep(current.text))}<span>Step ${inc.tasks.indexOf(current) + 1} of ${p.total}, ${esc(phaseLabel(current.phase))}</span></p></li>` : ""}
    </ol>
    ${events.length > shownEvents.length ? `<a class="rail-link" href="#/incident/${esc(inc.id)}/timeline">Full timeline${icon("arrow", "sm go")}</a>` : ""}
  </section>`;

  const evidenceHtml = `<section class="rise d4"><h2>Evidence</h2>
    ${evidence.length ? evidence.map((e) => `<div class="file">
        <span class="ficon">${icon(evidenceIcon(e))}</span>
        <span class="fmain"><b>${esc(e.what)}</b><span class="sub">${esc(e.sub || e.source || e.stored || "Original untouched")}</span></span>
        ${evidencePill(e)}
      </div>`).join("")
      : `<p class="small muted">Nothing saved yet. Screenshot first, tidy later. Do not delete messages.</p>`}
    <a class="rail-link" href="#/incident/${esc(inc.id)}/evidence">Add to the record${icon("arrow", "sm go")}</a>
    <p class="rail-foot">${icon("shield", "sm")}Saved on this device only. The report builds itself as we go.</p>
  </section>`;

  const notes = (inc.threadNotes || []).length
    ? `<section><h2>Notes</h2><ul class="rail-notes">
        ${inc.threadNotes.slice(-4).map((n) => `<li><b>${esc(n.by || "You")}</b> <span class="mono">${esc(timeOf(n.at))}</span> ${esc(n.text)}</li>`).join("")}
      </ul></section>` : "";

  return `<aside class="rail no-print" aria-label="Incident status">
    ${money}${timeline}${evidenceHtml}${notes}${detailsHtml(inc)}
  </aside>`;
}

function detailsHtml(inc) {
  const lead = leadName(inc);
  return `<details class="incident-details">
    <summary>Incident details</summary>
    <div class="rail-block"><h3>${esc(inc.title)}</h3>
      <p>${esc(categoryById(inc.category).label)} · discovered ${esc(dayOf(inc.discoveredAt))}, <span class="mono">${esc(timeOf(inc.discoveredAt))}</span> · ${esc(inc.status.toLowerCase())}${lead ? ` · ${esc(lead)} leading` : ""}</p>
      ${inc.sample ? `<p style="margin-top:8px"><span class="sample-tag">Sample incident, fictional</span></p>` : ""}
    </div>
    ${(inc.severityReasons || []).length ? `<div class="rail-block"><h3>Why ${esc(inc.severity.toLowerCase())} severity</h3>
      <p class="severity-reasons">${esc(inc.severityReasons.join(" "))}</p></div>` : ""}
    ${inc.affected ? `<div class="rail-block"><h3>Affected</h3><p>${esc(inc.affected)}</p></div>` : ""}
    ${inc.lessons ? `<div class="rail-block"><h3>Rule of the house</h3><p class="rail-note">&ldquo;${esc(inc.lessons)}&rdquo;</p></div>` : ""}
    ${miniListBlock(inc, "contacts", "Who is with us", "Example: Ama, owner, incident lead")}
    ${miniListBlock(inc, "assets", "Affected assets", "Example: Counter phone")}
    <div class="rail-block"><h3>Reference numbers and promises</h3>
      <label class="visually-hidden" for="notes">Incident notes</label>
      <textarea id="notes" placeholder="Who you spoke to, what they promised, reference numbers.">${esc(inc.notes)}</textarea>
    </div>
    <div class="rail-block"><h3>Incident status</h3>
      <label class="visually-hidden" for="status-select">Incident status</label>
      <select id="status-select">${["Open", "Contained", "Resolved", "Closed"].map((st) =>
        `<option ${inc.status === st ? "selected" : ""}>${st}</option>`).join("")}</select>
      <p style="margin-top:16px"><button class="text-link danger" id="delete-incident" type="button">Delete this incident</button></p>
    </div>
  </details>`;
}

function miniListBlock(inc, key, title, placeholder) {
  return `<div class="rail-block"><h3>${title}</h3>
    ${inc[key].length ? `<ul>${inc[key].map((item, i) =>
      `<li><span>${esc(item)}</span><button class="remove-btn" type="button" data-remove="${key}:${i}" aria-label="Remove ${esc(item)}">Remove</button></li>`).join("")}</ul>` : ``}
    <form class="inline-add" data-add="${key}">
      <label class="visually-hidden" for="add-${key}">${title}</label>
      <input type="text" id="add-${key}" placeholder="${placeholder}" required>
      <button class="btn btn-small" type="submit">Add</button>
    </form></div>`;
}

function bindDetails(inc) {
  document.getElementById("status-select")?.addEventListener("change", (e) => {
    inc.status = e.target.value; save(); route(); toast(`Status set to ${inc.status}.`);
  });
  document.getElementById("delete-incident")?.addEventListener("click", () => {
    if (confirm(`Delete "${inc.title}" from this device? Export a backup first if you need the record.`)) {
      state.incidents = state.incidents.filter((i) => i.id !== inc.id); save();
      location.hash = "#/"; toast("Incident deleted.");
    }
  });
  document.getElementById("notes")?.addEventListener("input", (e) => { inc.notes = e.target.value; save(); });
  main.querySelectorAll("[data-add]").forEach((form) => form.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = form.querySelector("input");
    if (input.value.trim()) { inc[form.dataset.add].push(input.value.trim()); save(); route(); }
  }));
  main.querySelectorAll("[data-remove]").forEach((btn) => btn.addEventListener("click", () => {
    const [key, idx] = btn.dataset.remove.split(":");
    inc[key].splice(Number(idx), 1); save(); route();
  }));
}

function bindRail(inc) {
  bindDetails(inc);
  main.querySelectorAll("[data-mark-saved]").forEach((btn) => btn.addEventListener("click", () => {
    const item = inc.evidence.find((e) => e.id === btn.dataset.markSaved);
    if (!item) return;
    item.collectedAt = nowLocal();
    item.status = "saved";
    if (!item.by) item.by = leadName(inc);
    save(); route();
    toast("Saved. It is in the report too.");
  }));
}

/* ---------------- Command: one current step, large ---------------- */
const plainFact = (v, max = 72) => {
  const t = String(v || "").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t;
};

function factsCard(inc) {
  const f = inc.facts || {};
  const cells = [];
  if (f.transactionId) cells.push(["file", "Transaction ID", `<b class="mono">${esc(f.transactionId)}</b>`]);
  if (f.callerNumber) cells.push(["phone", "Caller number", `<b class="mono">${esc(f.callerNumber)}</b>`]);
  if (f.amount || inc.moneyAtRisk) cells.push(["alert", "Amount", `<b>${esc(f.amount || inc.moneyAtRisk)}</b>`]);
  if (f.transferTime) cells.push(["clock", "Time of transfer", `<b class="mono">${esc(timeOf(f.transferTime))}</b> <b>${dayOf(f.transferTime) === dayOf(new Date().toISOString()) ? "today" : esc(dayOf(f.transferTime))}</b>`]);
  // No codes to read out (or only some): say plainly what this incident is,
  // not generic counts the rail and tab bar already show.
  const lead = leadName(inc);
  const fillers = [
    ["alert", "What happened", `<b class="plain">${esc(categoryById(inc.category).label)}</b>`],
    ["file", "Affected", `<b class="plain">${esc(plainFact(inc.affected) || "Not named yet")}</b>`],
    ["clock", "First noticed", `<b class="plain"><span class="mono">${esc(timeOf(inc.discoveredAt))}</span> ${esc(dayOf(inc.discoveredAt))}</b>`],
    ["shield", "Leading", `<b class="plain">${esc(lead || "Not named yet")}</b>`],
  ];
  for (const cell of fillers) {
    if (cells.length >= 4) break;
    if (!cells.some((c) => c[1] === cell[1])) cells.push(cell);
  }
  return `<div class="codes rise d3">${cells.slice(0, 4).map(([ic, label, value]) =>
    `<div><span class="label">${icon(ic, "sm")}${label}</span>${value}</div>`).join("")}</div>`;
}

const noteHtml = () => noteOpen
  ? `<form class="composer" id="composer">
      <label class="visually-hidden" for="composer-input">Tell the copilot what is happening</label>
      <input type="text" id="composer-input" placeholder="Tell me, in your own words" autocomplete="off">
      <button class="btn btn-primary" type="submit">Send</button></form>`
  : `<p class="quiet-actions"><button type="button" id="add-note">Add a note</button></p>`;

function nextCard(inc, current) {
  const after = current
    ? inc.tasks.slice(inc.tasks.indexOf(current) + 1).find((t) => !t.done && !t.skipped)
    : null;
  if (after) {
    const ic = /call|phone|provider|bank/i.test(after.text) ? "phone" : "file";
    const { why } = splitStep(after.text);
    return `<div class="next rise d5"><div class="next-card">
      <span class="ring">${icon(ic)}</span>
      <p><b>Next, together: ${esc(shortStep(after.text).charAt(0).toLowerCase() + shortStep(after.text).slice(1))}</b>
      ${esc((why ? splitStep(why).title : "") || phaseHint(after.phase))}</p>
      ${icon("arrow", "go")}
    </div></div>`;
  }
  return `<div class="next rise d5"><a class="next-card" href="#/incident/${esc(inc.id)}/report">
    <span class="ring">${icon("file")}</span>
    <p><b>Next, together: the report</b>The record is ready to hand to the provider, bank or police.</p>
    ${icon("arrow", "go")}
  </a></div>`;
}

function commandTab(inc) {
  const opening = OPENINGS[inc.category] || OPENINGS.phishing;
  const p = taskProgress(inc.tasks);
  const current = currentTask(inc);
  const skipped = skippedTasks(inc);
  const lead = leadName(inc);

  if (inc.status === "Closed") {
    return `<section class="command" aria-label="Closed incident">
      <p class="crumb rise"><span>${esc(categoryById(inc.category).label)}</span><span aria-hidden="true">·</span><b>Closed</b></p>
      <h1 class="rise d1" tabindex="-1" id="now-title">This incident is closed.</h1>
      <p class="why rise d2">What was done is in the report, with every step, time and piece of proof.
      Watch for the same trick wearing a new face, and open a new incident the moment anything feels off.
      The report stays exportable whenever you need it.</p>
      ${factsCard(inc)}
      <div class="actions rise d4">
        <a class="btn btn-primary" href="#/incident/${esc(inc.id)}/report">${icon("file")}Open the report</a>
        <button class="btn" type="button" id="reopen">Reopen this incident</button>
      </div>
      ${noteHtml()}
      ${nextCard(inc, null)}
    </section>`;
  }

  if (!current && skipped.length) {
    return `<section class="command" aria-label="Skipped steps">
      <p class="crumb rise"><span>Nearly there</span><span aria-hidden="true">·</span><b>${p.done} of ${p.total} done</b></p>
      <div class="progress rise d1" role="progressbar" aria-label="${p.done} of ${p.total} steps done"
        aria-valuenow="${p.done}" aria-valuemin="0" aria-valuemax="${p.total}"><i style="width:${p.percent}%"></i></div>
      <h1 class="rise d1" tabindex="-1" id="now-title">We skipped ${skipped.length} step${skipped.length === 1 ? "" : "s"}. Shall we come back to ${skipped.length === 1 ? "it" : "them"}?</h1>
      <p class="why rise d2">Nothing is lost; I kept ${skipped.length === 1 ? "it" : "them"} on our list.
      Pick one when you are ready, or go to the report and leave ${skipped.length === 1 ? "it" : "them"} honestly open.</p>
      <div class="actions rise d4">
        ${skipped.map((t) => `<button class="btn" type="button" data-unskip="${esc(t.id)}">Come back to: ${esc(shortStep(t.text))}</button>`).join("")}
        <a class="btn btn-primary" href="#/incident/${esc(inc.id)}/report">Go to the report${icon("arrow", "go")}</a>
      </div>
      ${noteHtml()}
      ${nextCard(inc, null)}
    </section>`;
  }

  if (!current) {
    return `<section class="command" aria-label="All steps done">
      <p class="crumb rise"><span>Report and notify</span><span aria-hidden="true">·</span><b>All ${p.total} steps done</b></p>
      <div class="progress rise d1" role="progressbar" aria-label="All steps done"
        aria-valuenow="${p.total}" aria-valuemin="0" aria-valuemax="${p.total}"><i style="width:100%"></i></div>
      <h1 class="rise d1" tabindex="-1" id="now-title">That is the whole plan, finished.</h1>
      <p class="why rise d2">You did the hard part in the right order. I have kept every step, time and piece of proof.
      Let us turn it into the report, so the next person is covered too.</p>
      ${factsCard(inc)}
      <div class="actions rise d4">
        <a class="btn btn-primary" href="#/incident/${esc(inc.id)}/report">${icon("file")}Write the report with me</a>
      </div>
      ${noteHtml()}
      ${nextCard(inc, null)}
    </section>`;
  }

  const { title, why } = splitStep(current.text);
  const stepNo = inc.tasks.indexOf(current) + 1;
  const isCodesStep = /^Write down the codes/.test(current.text);
  const firstStep = p.done === 0 && stepNo === 1;
  const whyText = isCodesStep && inc.facts?.transactionId
    ? `${opening.voice} The provider will ask for these four facts first, so having them ready keeps the call short.`
    : firstStep
      ? `${lead ? `${lead}, ` : ""}${opening.voice} ${why || opening.plain}`
      : (why || phaseHint(current.phase));
  const keepText = inc.category === "momo-fraud" || inc.category === "bec"
    ? `<b>Keep the MoMo SMS and the call log exactly as they are.</b> Do not delete or edit anything. They are your proof.`
    : `<b>Keep originals exactly as they are.</b> Do not delete or edit anything, even the parts that feel embarrassing. They are your proof.`;

  return `<section class="command" aria-label="Current step">
    <p class="crumb rise"><span>${esc(phaseLabel(current.phase))}</span><span aria-hidden="true">·</span>
      <b>Step ${stepNo} of ${p.total}</b>
      <span class="clock">${icon("clock", "sm")}one step at a time</span></p>
    <div class="progress rise d1" role="progressbar" aria-label="Step ${stepNo} of ${p.total}"
      aria-valuenow="${stepNo}" aria-valuemin="1" aria-valuemax="${p.total}"><i style="width:${Math.round((stepNo / p.total) * 100)}%"></i></div>
    <h1 class="rise d1 ${title.length > 110 ? "xlong" : title.length > 70 ? "long" : ""}" tabindex="-1" id="now-title">${esc(title)}</h1>
    <p class="why rise d2">${esc(whyText)}</p>
    ${current.due ? `<p class="owner-line">Due ${esc(dayOf(current.due))}${current.owner ? ` · with <b>${esc(current.owner)}</b>` : ""}</p>` : ""}
    ${factsCard(inc)}
    ${helpOpenFor === current.id ? `<div class="help-box" id="help-box">
      <p><strong>Let me say it more plainly.</strong> ${esc(PHASE_HELP[current.phase])}</p>
      <p>${esc(CATEGORY_HELP[inc.category] || "")}</p>
      <p>If it still cannot be done now, skip it and tell me why with Add a note below. I will keep it on our list, not lose it.</p>
    </div>` : ""}
    <div class="actions rise d4">
      <button class="btn btn-primary" type="button" id="step-done">${icon("check")}${isCodesStep ? "Codes recorded" : "Done, it is finished"}</button>
      <button class="btn" type="button" id="step-help" aria-expanded="${helpOpenFor === current.id}">${isCodesStep ? "I cannot find the ID" : "I need help with this"}</button>
      <button class="btn" type="button" id="step-skip">Skip for now${icon("arrow", "go")}</button>
    </div>
    <p class="keep rise d4">${icon("shield")}<span>${keepText}</span></p>
    ${noteHtml()}
    ${nextCard(inc, current)}
  </section>`;
}

function planSection(inc) {
  const p = taskProgress(inc.tasks);
  return `<section class="plan-wrap no-print">
    <details class="plan-details">
      <summary><b>See the whole plan</b> · ${p.done} of ${p.total} done</summary>
      <div class="plan" aria-label="The whole plan">
      ${PHASES.map((phase) => {
        const tasks = inc.tasks.filter((t) => t.phase === phase.id);
        const done = tasks.filter((t) => t.done).length;
        return `<div class="phase">
          <div class="phase-head"><h3>${phase.label}</h3><span class="count">${done} of ${tasks.length} done</span></div>
          <p class="hint">${phase.hint}</p>
          ${tasks.map((t) => `<div class="task ${t.done ? "done" : ""}">
            <input type="checkbox" id="task-${esc(t.id)}" data-task="${esc(t.id)}" ${t.done ? "checked" : ""}>
            <div style="flex:1">
              <label class="task-text" for="task-${esc(t.id)}">${esc(t.text)}</label>
              ${t.done
                ? `<p class="task-meta">${[t.owner ? esc(t.owner) : "", t.completedAt ? `done ${esc(formatDateTime(t.completedAt))}` : "done"].filter(Boolean).join(" · ")}</p>`
                : `${t.skipped ? `<p class="task-meta">Skipped for now. <button class="text-link" type="button" data-unskip="${esc(t.id)}">Come back to it</button></p>` : ""}
                   <div class="task-fields">
                     <label>Owner<input type="text" data-owner="${esc(t.id)}" value="${esc(t.owner)}" placeholder="Who is doing this"></label>
                     <label>Due<input type="date" data-due="${esc(t.id)}" value="${esc(t.due)}"></label>
                   </div>`}
            </div></div>`).join("") || `<p class="muted" style="padding:16px 0">No steps in this phase.</p>`}
          <details class="add-step"><summary>Add your own step</summary>
            <form class="inline-add" data-custom-task="${phase.id}">
              <label class="visually-hidden" for="custom-${phase.id}">Add your own step to ${phase.label}</label>
              <input type="text" id="custom-${phase.id}" placeholder="Your step, in plain words" required>
              <button class="btn btn-small" type="submit">Add step</button>
            </form>
          </details>
        </div>`;
      }).join("")}
      </div>
    </details>
  </section>`;
}

function bindCommand(inc) {
  const current = currentTask(inc);
  const focusNow = () => document.getElementById("now-title")?.focus({ preventScroll: false });

  document.getElementById("step-done")?.addEventListener("click", () => {
    if (!current) return;
    current.done = true; current.skipped = false; current.completedAt = nowLocal();
    helpOpenFor = "";
    const next = currentTask(inc);
    announce = next ? `Done. Next step: ${shortStep(next.text)}.` : "Done. That was the last step.";
    save(); route(); focusNow();
    toast(next ? "Good. That one is filed. Next step is ready." : "That is the whole plan, finished.");
  });
  document.getElementById("step-skip")?.addEventListener("click", () => {
    if (!current) return;
    current.skipped = true; helpOpenFor = "";
    const next = currentTask(inc);
    announce = next ? `Skipped for now. Next step: ${shortStep(next.text)}.` : "Skipped. No steps left unskipped.";
    save(); route(); focusNow();
    toast("Skipped, not lost. I will keep it on our list.");
  });
  document.getElementById("step-help")?.addEventListener("click", () => {
    helpOpenFor = helpOpenFor === current?.id ? "" : current?.id;
    route();
    document.getElementById("step-help")?.focus();
  });
  document.getElementById("reopen")?.addEventListener("click", () => {
    inc.status = "Open"; save(); route(); toast("Reopened. We pick up where we left off.");
  });
  document.getElementById("add-note")?.addEventListener("click", () => {
    noteOpen = true; route();
    document.getElementById("composer-input")?.focus();
  });
  document.getElementById("composer")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("composer-input");
    const text = input.value.trim();
    if (!text) return;
    if (!Array.isArray(inc.threadNotes)) inc.threadNotes = [];
    inc.threadNotes.push({ id: makeId(), at: nowLocal(), text, by: leadName(inc) || "You" });
    announce = "Noted, and filed with its time.";
    noteOpen = false;
    save(); route();
    document.getElementById("add-note")?.focus();
    toast("Noted. I have filed that with its time.");
  });
  main.querySelectorAll("[data-unskip]").forEach((btn) => btn.addEventListener("click", () => {
    const task = inc.tasks.find((t) => t.id === btn.dataset.unskip);
    if (task) { task.skipped = false; announce = `Back to: ${shortStep(task.text)}.`; save(); route(); focusNow(); }
  }));
  main.querySelectorAll("[data-task]").forEach((box) => box.addEventListener("change", () => {
    const task = inc.tasks.find((t) => t.id === box.dataset.task);
    task.done = box.checked;
    if (box.checked) task.skipped = false;
    task.completedAt = box.checked ? nowLocal() : "";
    save(); route();
  }));
  main.querySelectorAll("[data-owner]").forEach((input) => input.addEventListener("change", () => {
    inc.tasks.find((t) => t.id === input.dataset.owner).owner = input.value.trim(); save(); toast("Owner saved.");
  }));
  main.querySelectorAll("[data-due]").forEach((input) => input.addEventListener("change", () => {
    inc.tasks.find((t) => t.id === input.dataset.due).due = input.value; save(); toast("Due date saved.");
  }));
  main.querySelectorAll("[data-custom-task]").forEach((form) => form.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = form.querySelector("input");
    if (!input.value.trim()) return;
    inc.tasks.push({ id: makeId(), phase: form.dataset.customTask, text: input.value.trim(), done: false, skipped: false, owner: "", due: "", completedAt: "" });
    save(); route();
  }));
}

/* ---------------- Evidence register ---------------- */
function evidenceTab(inc) {
  const items = sortEvidence(inc.evidence);
  return `<section class="sheet">
    <h1>Saved so far.</h1>
    <p class="lede"><strong>Keep originals untouched.</strong> Screenshot and copy; do not edit the originals.
    Tap Still to save when an item is safe, and I will file it with its time.</p>
    <div class="register">
    ${items.length ? items.map((e, i) => `<div class="reg-row">
        <time class="mono" datetime="${esc(e.collectedAt)}">${e.collectedAt ? `${esc(dayOf(e.collectedAt))} ${esc(timeOf(e.collectedAt))}` : "still to save"}</time>
        <div class="grow"><p class="name">${i + 1}. ${esc(e.what)}</p>
          <p class="meta">${[e.sub, e.source, e.by ? `collected by ${e.by}` : "", e.stored ? `stored: ${e.stored}` : "", e.reference].filter(Boolean).map(esc).join(" · ")}</p></div>
        ${evidencePill(e)}
        <button class="remove-btn" type="button" data-delete-evidence="${esc(e.id)}" aria-label="Delete evidence item ${i + 1}">Delete</button>
      </div>`).join("")
      : `<div class="empty"><h3>Nothing saved yet.</h3><p>Start with screenshots of the message, alert or screen that alerted you, showing sender details and times. Send me the details here and I will file them.</p></div>`}
    </div>
    <form class="add-form" id="evidence-form">
      <h2>Add to the record</h2>
      <div class="field"><label for="ev-what">What is it?</label>
        <input id="ev-what" type="text" required placeholder="Example: Screenshot of MoMo debit alert with transaction ID"></div>
      <details class="more-detail"><summary>More detail, if you have it</summary>
      <div class="grid-2">
        <div class="field"><label for="ev-source">Source (optional)</label><input id="ev-source" type="text" placeholder="Example: Counter phone SMS"></div>
        <div class="field"><label for="ev-by">Collected by (optional)</label><input id="ev-by" type="text" placeholder="Name"></div>
        <div class="field"><label for="ev-at">Collected at</label><input id="ev-at" type="datetime-local" value="${nowLocal()}" required></div>
        <div class="field"><label for="ev-stored">Stored where (optional)</label><input id="ev-stored" type="text" placeholder="Example: Owner phone, original kept on counter phone"></div>
      </div>
      <div class="field"><label for="ev-ref">Hash or reference note (optional)</label>
        <input id="ev-ref" type="text"></div>
      </details>
      <button class="btn btn-primary" type="submit" style="margin-top:24px">File it</button>
    </form>
  </section>`;
}
function bindEvidence(inc) {
  document.getElementById("evidence-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const get = (id) => document.getElementById(id).value.trim();
    inc.evidence.push({ id: makeId(), what: get("ev-what"), sub: "", source: get("ev-source"), by: get("ev-by"),
      collectedAt: get("ev-at"), status: "saved", stored: get("ev-stored"), reference: get("ev-ref") });
    save(); route(); toast("Filed. It is in the report too.");
  });
  main.querySelectorAll("[data-delete-evidence]").forEach((btn) => btn.addEventListener("click", () => {
    if (confirm("Delete this evidence entry from the log? The original item itself is not affected.")) {
      inc.evidence = inc.evidence.filter((e) => e.id !== btn.dataset.deleteEvidence); save(); route();
    }
  }));
}

/* ---------------- Timeline register ---------------- */
function timelineTab(inc) {
  const events = sortTimeline(inc.timeline);
  return `<section class="sheet">
    <h1>What happened, in order.</h1>
    <p class="lede">Facts, in order. Separate what you know from what you suspect.</p>
    <div class="register">
    ${events.length ? events.map((e) => `<div class="reg-row">
        <time class="mono" datetime="${esc(e.at)}">${esc(dayOf(e.at))} ${esc(timeOf(e.at))}</time>
        <div class="grow"><p>${esc(e.text)}</p>${e.by ? `<p class="meta">reported by ${esc(e.by)}</p>` : ""}</div>
        <button class="remove-btn" type="button" data-delete-event="${esc(e.id)}" aria-label="Delete timeline event">Delete</button>
      </div>`).join("")
      : `<div class="empty"><h3>No events yet.</h3><p>Add the moment you first noticed the problem, then work backwards and forwards from there.</p></div>`}
    </div>
    <form class="add-form" id="timeline-form">
      <h2>Add what happened</h2>
      <div class="grid-2">
        <div class="field"><label for="tl-at">When</label><input id="tl-at" type="datetime-local" value="${nowLocal()}" required></div>
        <div class="field"><label for="tl-by">Reported by (optional)</label><input id="tl-by" type="text" placeholder="Name"></div>
      </div>
      <div class="field"><label for="tl-text">What happened?</label>
        <input id="tl-text" type="text" required placeholder="Example: Provider contacted and asked to freeze the receiving wallet"></div>
      <button class="btn btn-primary" type="submit">Add to the record</button>
    </form>
  </section>`;
}
function bindTimeline(inc) {
  document.getElementById("timeline-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    inc.timeline.push({ id: makeId(), at: document.getElementById("tl-at").value,
      text: document.getElementById("tl-text").value.trim(), by: document.getElementById("tl-by").value.trim() });
    save(); route(); toast("Added. It is in the report too.");
  });
  main.querySelectorAll("[data-delete-event]").forEach((btn) => btn.addEventListener("click", () => {
    inc.timeline = inc.timeline.filter((e) => e.id !== btn.dataset.deleteEvent); save(); route();
  }));
}

/* ---------------- Report: the evidence file ---------------- */
function reportTab(inc) {
  const p = taskProgress(inc.tasks);
  const done = inc.tasks.filter((t) => t.done);
  const open = inc.tasks.filter((t) => !t.done);
  const timeline = sortTimeline(inc.timeline);
  const evidence = sortEvidence(inc.evidence);
  const saved = evidence.filter((e) => e.collectedAt).length;
  const completeness = evidence.length ? Math.round((saved / evidence.length) * 100) : 0;
  const lead = leadName(inc);
  const f = inc.facts || {};
  const facts = [];
  if (f.amount || inc.moneyAtRisk) facts.push(["Amount", esc(f.amount || inc.moneyAtRisk)]);
  if (f.transactionId) facts.push(["Transaction ID", `<span class="mono">${esc(f.transactionId)}</span>`]);
  if (f.callerNumber || inc.destination) facts.push(["Caller", `<span class="mono">${esc(f.callerNumber || inc.destination)}</span>`]);
  if (f.transferTime) facts.push(["Transfer time", `<span class="mono">${esc(timeOf(f.transferTime))} ${esc(dayOf(f.transferTime))}</span>`]);
  for (const cell of [
    ["What happened", esc(categoryById(inc.category).label)],
    ["Affected", esc(inc.affected || "Not named yet")],
    ["First noticed", esc(formatDateTime(inc.discoveredAt))],
    ["Leading", esc(lead || "Not named yet")],
  ]) {
    if (facts.length >= 4) break;
    facts.push(cell);
  }

  return `<div class="report-grid">
    <nav class="report-index no-print" aria-label="Incident file">
      <h2>Incident file</h2>
      <a class="on" href="#/incident/${esc(inc.id)}/report">Summary <span>now</span></a>
      <a href="#/incident/${esc(inc.id)}/timeline">Timeline <span>${timeline.length}</span></a>
      <a href="#/incident/${esc(inc.id)}/evidence">Evidence <span>${saved} of ${evidence.length}</span></a>
      <a href="#/incident/${esc(inc.id)}/command">Actions <span>${p.done} of ${p.total}</span></a>
      <div class="meta">
        <p>Opened <span class="mono">${esc(timeOf(inc.createdAt || inc.discoveredAt))}</span> ${esc(dayOf(inc.createdAt || inc.discoveredAt))}</p>
        ${lead ? `<p>Lead: ${esc(lead)}</p>` : ""}
        <p>Severity: ${esc(inc.severity)}</p>
        <p>Status: ${esc(inc.status)}</p>
        <p>Saved on this device</p>
      </div>
    </nav>
    <article class="paper" aria-label="Incident report">
      <p class="ref">${esc(categoryById(inc.category).label)} · incident file
        ${inc.sample ? `<span class="sample-tag">Sample data, fictional</span>` : ""}</p>
      <h1>${esc(inc.title)}</h1>
      <p class="summary">${esc(inc.description || "No summary recorded yet. Tell me in a note and I will keep it here.")}
      This file is the record the provider, bank or police will ask for.</p>
      <div class="facts">
        ${facts.map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join("")}
      </div>
      <p><strong>Why this severity:</strong> ${esc((inc.severityReasons || []).join(" "))}</p>
      ${inc.affected ? `<p style="margin-top:12px"><strong>Affected:</strong> ${esc(inc.affected)}</p>` : ""}

      <h2>What happened, in order</h2>
      ${timeline.length ? timeline.map((e) => `<div class="tl-row">
          <span class="mono">${esc(dayOf(e.at))} ${esc(timeOf(e.at))}</span>
          <p>${esc(e.text)}${e.by ? `<span>Reported by ${esc(e.by)}</span>` : ""}</p></div>`).join("")
        : "<p>No timeline events recorded.</p>"}

      <h2>Proof saved</h2>
      ${evidence.length ? `<table><thead><tr><th>#</th><th>Item</th><th>Source</th><th>Collected by</th><th>Collected at</th><th>Stored where</th></tr></thead>
        <tbody>${evidence.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.what)}</td><td>${esc(e.source)}</td><td>${esc(e.by)}</td>
          <td>${e.collectedAt ? esc(formatDateTime(e.collectedAt)) : "Still to save"}</td><td>${esc(e.stored)}</td></tr>`).join("")}</tbody></table>`
        : "<p>No evidence recorded.</p>"}

      <h2>What we did (${p.done} of ${p.total})</h2>
      ${done.length ? `<ul>${done.map((t) => `<li>${esc(t.text)}${t.owner ? ` (${esc(t.owner)}${t.completedAt ? `, ${esc(formatDateTime(t.completedAt))}` : ""})` : ""}</li>`).join("")}</ul>` : "<p>None marked complete yet.</p>"}

      <h2>Still open</h2>
      ${open.length ? `<ul>${open.map((t) => `<li>${esc(t.text)}${t.skipped ? " (skipped for now)" : ""}${t.owner ? ` (owner: ${esc(t.owner)})` : ""}${t.due ? ` (due: ${esc(t.due)})` : ""}</li>`).join("")}</ul>` : "<p>Nothing. Every step is complete.</p>"}

      ${(inc.threadNotes || []).length ? `<h2>Notes</h2>
        <ul>${inc.threadNotes.map((n) => `<li><strong>${esc(formatDateTime(n.at))}</strong> ${esc(n.text)}${n.by ? ` (${esc(n.by)})` : ""}</li>`).join("")}</ul>` : ""}
      ${inc.assets.length ? `<h2>Affected assets</h2><ul>${inc.assets.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
      ${inc.contacts.length ? `<h2>People who were with us</h2><ul>${inc.contacts.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}

      <h2>What we learned</h2>
      ${inc.lessons ? `<p class="house-rule">${esc(inc.lessons)}</p>` : "<p>Not recorded yet.</p>"}
      <p class="sign-off">Kept locally with SME-IR-Copilot, beside you since ${esc(formatDateTime(inc.createdAt || inc.discoveredAt))}.
      This report is a record of what was known at the time, not legal advice.</p>
    </article>
    <aside class="report-side no-print">
      <section class="check-card" aria-label="Evidence completeness">
        <h2>Evidence completeness</h2>
        <p class="ready">${completeness}%<small>${evidence.length && saved === evidence.length
          ? "Ready to hand to the provider" : "Tick an item only when the original is saved somewhere safe"}</small></p>
        <div class="check-bar" aria-hidden="true"><i style="width:${completeness}%"></i></div>
        ${evidence.length ? evidence.map((e) => `<div class="check-item ${e.collectedAt ? "" : "missing"}">
            <span class="ficon">${icon(evidenceIcon(e))}</span>
            <span class="cmain"><b>${esc(e.what)}</b><span class="sub">${esc(e.sub || "Original untouched")}</span></span>
            ${evidencePill(e)}
          </div>`).join("")
          : `<p class="small muted">No evidence yet. Add the first screenshot and it files itself here.</p>`}
        <div class="export-stack">
          <button class="btn btn-primary" id="print-report" type="button">${icon("file")}Print report</button>
          <button class="btn" id="download-md" type="button">Download Markdown</button>
          <button class="btn" id="download-json" type="button">Download JSON</button>
        </div>
        <form class="lessons-form" onsubmit="return false">
          <div class="field"><label for="lessons">Rule of the house, for next time</label>
            <p class="hint">One sentence the next person on the counter can hold on to. It prints in the report.</p>
            <textarea id="lessons" placeholder="Example: No payment leaves the shop on the word of a caller. Receiver name and number are read aloud and checked by a second person.">${esc(inc.lessons)}</textarea>
          </div>
        </form>
      </section>
      ${detailsHtml(inc)}
    </aside>
  </div>`;
}
function bindReport(inc) {
  document.getElementById("print-report")?.addEventListener("click", () => window.print());
  document.getElementById("download-md")?.addEventListener("click", () =>
    download(`${slug(inc.title)}-report.md`, buildReportMarkdown(inc), "text/markdown"));
  document.getElementById("download-json")?.addEventListener("click", () =>
    download(`${slug(inc.title)}.json`, JSON.stringify(inc, null, 2), "application/json"));
  document.getElementById("lessons")?.addEventListener("input", (e) => {
    inc.lessons = e.target.value; save();
    const el = main.querySelector(".house-rule");
    if (el) el.textContent = inc.lessons;
  });
  main.querySelectorAll("[data-mark-saved]").forEach((btn) => btn.addEventListener("click", () => {
    const item = inc.evidence.find((e) => e.id === btn.dataset.markSaved);
    if (!item) return;
    item.collectedAt = nowLocal();
    item.status = "saved";
    if (!item.by) item.by = leadName(inc);
    save(); route();
    toast("Saved. The report updates itself.");
  }));
}

/* ---------------- Router ---------------- */
function route() {
  const hash = location.hash || "#/";
  const incidentMatch = hash.match(/^#\/incident\/([^/]+)(?:\/(\w+))?/);
  if (hash === "#/new") renderWizard();
  else if (incidentMatch) renderWorkspace(decodeURIComponent(incidentMatch[1]), incidentMatch[2] || "command");
  else renderHome();
}
window.addEventListener("hashchange", () => { route(); window.scrollTo({ top: 0 }); });
route();
