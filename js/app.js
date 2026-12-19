import {
  CATEGORIES, PHASES, categoryById, tasksFromPlaybook, triage,
  sortTimeline, sortEvidence, taskProgress, validateIntake,
  formatDateTime, buildReportMarkdown, sampleIncident,
} from "./core.mjs";

/* SME-IR-Copilot, the copilot beside you.
   The conversation is derived from the incident record itself: timeline
   events, completed steps, evidence and notes. Nothing here invents a
   second source of truth, and core.mjs logic is untouched. */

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

let state = load();
let filters = { status: "all", severity: "all", query: "" };
let wizard = null;
let helpOpenFor = "";
let noteOpen = false;
let announce = "";

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.incidents)) return parsed;
    }
  } catch { /* corrupted storage falls through to a fresh sample */ }
  return { incidents: [sampleIncident(makeId)] };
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
    state = { incidents };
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
    voice: "I am here. Breathe small. We will take this one step at a time, and I will keep the record as we go.",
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

const severitySay = (inc) =>
  `First, the plain truth so we are not guessing: this is <strong>${esc(inc.severity)}</strong>. ${esc((inc.severityReasons || []).join(" "))}`;

const leadName = (inc) => {
  const first = (inc.contacts || [])[0];
  if (!first) return "";
  const name = first.split(",")[0].trim();
  return /^[A-Za-z][A-Za-z' -]{0,24}$/.test(name) ? name.split(" ")[0] : "";
};
const currentTask = (inc) => inc.tasks.find((t) => !t.done && !t.skipped) || null;
const skippedTasks = (inc) => inc.tasks.filter((t) => !t.done && t.skipped);

function splitStep(text) {
  const clean = String(text || "").trim();
  const match = clean.match(/^(.{12,}?[.!?])\s+(.+)$/s);
  if (!match) return { title: clean.replace(/\.$/, "") + ".", why: "" };
  return { title: match[1], why: match[2] };
}
const shortStep = (text) => splitStep(text).title.replace(/\.$/, "");

function segsHtml(inc) {
  const current = currentTask(inc);
  return `<div class="segs" aria-hidden="true">${inc.tasks.map((t) =>
    `<i class="${t.done ? "done" : current && t.id === current.id ? "current" : ""}"></i>`).join("")}</div>`;
}
const whoLine = (who, when) => `<div class="who"><b>${esc(who)}</b>${when ? ` &middot; ${esc(when)}` : ""}</div>`;
const copilotMsg = (when, inner) => `<section class="msg">${whoLine("Copilot", when)}${inner}</section>`;
const eventLine = (when, text) => `<div class="event"><span>${when ? `<b>${esc(when)}</b> &nbsp;` : ""}${esc(text)}</span></div>`;

/* ---------------- Home: conversations index ---------------- */
function renderHome() {
  presenceEl.textContent = "beside you, one step at a time";
  const list = state.incidents.filter((i) =>
    (filters.status === "all" || i.status === filters.status) &&
    (filters.severity === "all" || i.severity === filters.severity) &&
    (!filters.query || `${i.title} ${categoryById(i.category).label}`.toLowerCase().includes(filters.query.toLowerCase())));
  const open = state.incidents.filter((i) => i.status !== "Closed");

  const intro = state.incidents.length === 0
    ? copilotMsg("", `<p class="voice">Hello. I am your copilot for the bad days.</p>
        <p>When money goes missing, an account is taken, or files lock up, tell me what happened. I will ask a few plain questions, tell you honestly how serious it is, and walk beside you one step at a time while I keep the record.</p>
        <p>Nothing you tell me leaves this device.</p>`)
    : copilotMsg("", `<p class="voice">${open.length ? "I am here. We pick up where we left off." : "All quiet for now. I am here if that changes."}</p>
        <p>${open.length
          ? `${open.length} conversation${open.length === 1 ? " is" : "s are"} still open.`
          : "Every incident on this device is closed."}</p>`);

  main.innerHTML = `<section class="home">
    ${intro}
    <div class="home-actions">
      <a class="btn btn-orange" href="#/new">Tell me what happened</a>
      ${state.incidents.some((i) => i.sample) ? `<a class="btn" href="#/incident/sample-1">See the sample conversation</a>` : ""}
      ${state.incidents.length === 0 ? `<button class="btn" id="restore-sample" type="button">Load the sample incident</button>` : ""}
    </div>
    ${state.incidents.length ? `
    <div class="index-head"><h2>Our conversations</h2></div>
    ${state.incidents.length > 3 ? `<div class="filters">
      <label class="visually-hidden" for="f-query">Search incidents</label>
      <input id="f-query" type="text" placeholder="Search our conversations" value="${esc(filters.query)}">
      <label class="visually-hidden" for="f-status">Filter by status</label>
      <select id="f-status">${["all", "Open", "Contained", "Resolved", "Closed"].map((s) =>
        `<option value="${s}" ${filters.status === s ? "selected" : ""}>${s === "all" ? "All statuses" : s}</option>`).join("")}</select>
      <label class="visually-hidden" for="f-sev">Filter by severity</label>
      <select id="f-sev">${["all", "Low", "Medium", "High", "Critical"].map((s) =>
        `<option value="${s}" ${filters.severity === s ? "selected" : ""}>${s === "all" ? "All severities" : s}</option>`).join("")}</select>
    </div>` : ""}
    ${list.length ? list.map(convRow).join("")
      : `<div class="empty"><h3>Nothing matches that search.</h3>
         <p>Try clearing it, or choose a different status. I have not lost anything; it is all still here.</p>
         <button class="btn" id="clear-filters" type="button">Clear filters</button></div>`}
    <details class="manage-records">
      <summary>Manage records on this device</summary>
      <p class="home-foot" style="margin-top:16px">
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
  bind("f-query", "query"); bind("f-status", "status"); bind("f-sev", "severity");
  document.getElementById("clear-filters")?.addEventListener("click", () => { filters = { status: "all", severity: "all", query: "" }; renderHome(); });
  document.getElementById("restore-sample")?.addEventListener("click", () => { state.incidents.push(sampleIncident(makeId)); save(); renderHome(); });
  document.getElementById("reset-data")?.addEventListener("click", () => {
    if (confirm("Replace everything on this device with the sample incident? Export a backup first if you need your records.")) {
      state = { incidents: [sampleIncident(makeId)] }; save(); renderHome(); toast("Reset to the sample incident.");
    }
  });
  document.getElementById("clear-data")?.addEventListener("click", () => {
    if (confirm("Delete all incidents stored on this device? This cannot be undone.")) {
      state = { incidents: [] }; save(); renderHome(); toast("All incidents deleted from this device.");
    }
  });
}

function convRow(i) {
  const p = taskProgress(i.tasks);
  const next = currentTask(i);
  return `<a class="conv-row" href="#/incident/${esc(i.id)}">
    <h3>${esc(i.title)}</h3>
    <p class="meta"><b class="sev-${esc(i.severity.toLowerCase())}">${esc(i.severity)}</b> &middot; ${esc(i.status)} &middot; ${esc(categoryById(i.category).label)}
      &middot; beside you since ${esc(dayOf(i.createdAt || i.discoveredAt))} ${esc(timeOf(i.createdAt || i.discoveredAt))}${i.sample ? " &middot; sample data" : ""}</p>
    ${segsHtml(i)}
    <p class="next">${next
      ? `Next step: ${esc(shortStep(next.text))}.`
      : p.done === p.total && p.total ? "Every step is done. The report is ready when you are." : `${p.done} of ${p.total} steps done.`}</p>
  </a>`;
}

/* ---------------- Triage: copilot questions, one at a time ---------------- */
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
    body = `${copilotMsg("", `<p class="voice">Tell me what happened. Pick the closest one; we will get the details after.</p>
        <p>Nobody here is in trouble. The honest answer is the useful one.</p>`)}
      <div class="choice-list" role="radiogroup" aria-label="What happened">
        ${CATEGORIES.map((c) => `<button class="choice" type="button" role="radio" aria-checked="${w.category === c.id}" data-category="${c.id}">
          <strong>${esc(c.label)}</strong><span>${esc(c.short)}</span></button>`).join("")}
      </div>
      ${w.errors.category ? `<p class="error" style="margin:16px 0 0 32px">${esc(w.errors.category)}</p>` : ""}`;
  } else if (w.step <= QUESTIONS.length) {
    const q = QUESTIONS[w.step - 1];
    body = `${copilotMsg("", `<p class="voice">${esc(q.ask)}</p><p>${esc(q.plain)}</p>`)}
      <div class="reply-row" role="radiogroup" aria-label="${esc(q.ask)}">
        ${q.options.map(([v, label], idx) =>
          `<button class="btn ${idx === 0 ? "btn-orange" : ""}" type="button" role="radio" aria-checked="${w[q.key] === v}" data-answer="${q.key}:${v}">${esc(label)}</button>`).join("")}
      </div>`;
  } else {
    const result = triage(answersOf(w));
    body = `${copilotMsg("", `<p class="voice">Almost there. Give it a name, so we can talk about it plainly.</p>
`)}
      ${Object.keys(w.errors).length ? `<div class="error-summary" tabindex="-1" id="error-summary"><h2>There is a problem</h2>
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
          <button class="btn btn-quiet" type="button" id="w-back">Back</button>
          <button class="btn btn-orange" type="submit">Start, beside me</button>
        </div>
      </form>`;
  }

  main.innerHTML = `<section class="wizard">
    <p class="q-progress">Question <b>${w.step + 1}</b> of ${TOTAL_Q}</p>
    ${body}
    ${w.step > 0 && w.step <= QUESTIONS.length ? `<div class="form-actions"><button class="btn btn-quiet" type="button" id="w-back">Back</button></div>` : ""}
    ${w.step === 0 ? `<div class="form-actions"><a class="btn btn-quiet" href="#/">Not now</a></div>` : ""}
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
    const incident = {
      id: makeId(), sample: false, title: w.title.trim(), category: w.category, status: "Open",
      discoveredAt: w.discoveredAt, description: w.description.trim(), affected: w.affected.trim(),
      answers, severity: result.level, severityReasons: result.reasons, doNow: result.doNow,
      tasks: tasksFromPlaybook(w.category, makeId),
      evidence: [], timeline: [{ id: makeId(), at: w.discoveredAt, text: "Incident discovered and recorded.", by: "" }],
      assets: [], contacts: [], notes: "", lessons: "", threadNotes: [], createdAt: nowLocal(),
    };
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

/* ---------------- Workspace ---------------- */
const findIncident = (id) => state.incidents.find((i) => i.id === id);

function renderWorkspace(id, tab = "conversation") {
  const inc = findIncident(id);
  if (!inc) {
    main.innerHTML = `<section class="home"><div class="empty">
      <h3>That conversation is not on this device.</h3>
      <p>It may have been deleted, or the link came from another browser. Your records live only where you created them.</p>
      <a class="btn btn-orange" href="#/">Back to our conversations</a></div></section>`;
    return;
  }
  if (tab === "playbook") tab = "conversation";
  presenceEl.textContent = `beside you since ${timeOf(inc.createdAt || inc.discoveredAt)}`;
  const tabs = [["conversation", "Conversation"], ["evidence", `Evidence ${inc.evidence.length}`],
    ["timeline", `Timeline ${inc.timeline.length}`], ["report", "Report"]];
  const body = { conversation: conversationTab, evidence: evidenceTab, timeline: timelineTab, report: reportTab }[tab]
    ? { conversation: conversationTab, evidence: evidenceTab, timeline: timelineTab, report: reportTab }[tab](inc)
    : conversationTab(inc);

  main.innerHTML = `<div class="layout">
    <section class="thread">
      <nav class="tabs no-print" aria-label="Incident sections">
        ${tabs.map(([key, label]) => `<a href="#/incident/${esc(inc.id)}/${key}" aria-selected="${tab === key}">${label}</a>`).join("")}
        <a href="#/" style="margin-left:auto">All conversations</a>
      </nav>
      <div aria-live="polite" class="visually-hidden">${esc(announce)}</div>
      ${body}
    </section>
    ${railHtml(inc)}
  </div>`;
  announce = "";
  bindRail(inc);
  ({ conversation: bindConversation, evidence: bindEvidence, timeline: bindTimeline, report: bindReport }[tab] || bindConversation)(inc);
}

function railHtml(inc) {
  const p = taskProgress(inc.tasks);
  const lead = leadName(inc);
  return `<aside class="rail no-print" aria-label="Incident facts">
    <h2>${esc(inc.title)}</h2>
    <p class="sub">${esc(categoryById(inc.category).label)} &middot; discovered ${esc(dayOf(inc.discoveredAt))}, ${esc(timeOf(inc.discoveredAt))} &middot; ${esc(inc.status.toLowerCase())}</p>
    ${inc.sample ? `<span class="sample-tag">Sample incident, fictional</span>` : ""}
    <div class="facts">
      <div class="fact"><span class="k">Severity</span><span class="v sev-${esc(inc.severity.toLowerCase())}">${esc(inc.severity)}</span></div>
      ${lead ? `<div class="fact"><span class="k">Lead</span><span class="v">${esc(lead)}</span></div>` : ""}
      <div class="fact"><span class="k">Progress</span><span class="v">${p.done} of ${p.total}<small>steps done</small></span></div>
      <div class="fact"><span class="k">Saved</span><span class="v">${inc.evidence.length}<small>${inc.evidence.length === 1 ? "item filed" : "items filed"}</small></span></div>
    </div>
    ${segsHtml(inc)}
    ${inc.lessons ? `<p class="rail-note">&ldquo;${esc(inc.lessons)}&rdquo;</p>` : ""}
    <details class="incident-details">
      <summary>Incident details</summary>
      ${inc.affected ? `<div class="rail-block"><h3>Affected</h3><p>${esc(inc.affected)}</p></div>` : ""}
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
    </details>
  </aside>`;
}

function miniListBlock(inc, key, title, placeholder) {
  return `<div class="rail-block"><h3>${title}</h3>
    ${inc[key].length ? `<ul>${inc[key].map((item, i) =>
      `<li><span>${esc(item)}</span><button class="remove-btn" type="button" data-remove="${key}:${i}" aria-label="Remove ${esc(item)}">Remove</button></li>`).join("")}</ul>`
      : ``}
    <form class="inline-add" data-add="${key}">
      <label class="visually-hidden" for="add-${key}">${title}</label>
      <input type="text" id="add-${key}" placeholder="${placeholder}" required>
      <button class="btn btn-quiet btn-small" type="submit">Add</button>
    </form></div>`;
}

function bindRail(inc) {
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

/* ---------------- The conversation ---------------- */
function conversationTab(inc) {
  const opening = OPENINGS[inc.category] || OPENINGS.phishing;
  const lead = leadName(inc);
  const p = taskProgress(inc.tasks);
  const current = currentTask(inc);
  const skipped = skippedTasks(inc);
  const parts = [];

  for (const e of sortTimeline(inc.timeline)) {
    parts.push(eventLine(timeOf(e.at), e.text));
  }

  parts.push(copilotMsg(timeOf(inc.createdAt || inc.discoveredAt),
    `<p class="voice">${lead ? `${esc(lead)}, ` : ""}${esc(opening.voice)}</p>
     <p>${severitySay(inc)}</p>
     <p>${esc(opening.plain)}</p>`));


  for (const phase of PHASES) {
    const tasks = inc.tasks.filter((t) => t.phase === phase.id);
    const touched = tasks.some((t) => t.done || t.skipped);
    const isCurrentPhase = current && current.phase === phase.id;
    if (!touched && !isCurrentPhase) continue;
    if (touched || phase.id !== "contain") {
      parts.push(copilotMsg("", `<p>${esc(PHASE_SAY[phase.id])}</p>`));
    }
    for (const t of tasks) {
      if (t.done) {
        parts.push(`<div class="receipt">${whoLine(t.owner || "You", timeOf(t.completedAt))}
          <p><span class="tick">&#10003; Done.</span> ${esc(shortStep(t.text))}.</p></div>`);
      } else if (t.skipped) {
        parts.push(eventLine("", `Skipped for now: ${shortStep(t.text)}`));
      }
    }
    if (phase.id === "preserve" && inc.evidence.length) {
      parts.push(copilotMsg("", `<p>Here is the proof we have saved so far. Originals stay where they are; these are our copies, filed with times.</p>
        ${sortEvidence(inc.evidence).map((e) => `<div class="attach">
          <div class="tile">FILE</div>
          <div><div class="name">${esc(e.what)}</div>
          <div class="meta">${e.by ? `Added by ${esc(e.by)} &middot; ` : ""}${esc(dayOf(e.collectedAt))} ${esc(timeOf(e.collectedAt))}${e.stored ? ` &middot; ${esc(e.stored)}` : ""}</div></div>
        </div>`).join("")}`));
    }
  }

  for (const note of inc.threadNotes || []) {
    parts.push(`<div class="receipt">${whoLine(note.by || "You", timeOf(note.at))}<p>${esc(note.text)}</p></div>`);
  }


  if (current) {
    const { title, why } = splitStep(current.text);
    const stepNo = inc.tasks.indexOf(current) + 1;
    parts.push(`<section class="now" id="now">
      <div class="who"><b>Copilot</b> &middot; now &middot; step ${stepNo} of ${p.total} &middot; ${esc(PHASES.find((ph) => ph.id === current.phase).label)}</div>
      <h1 tabindex="-1" id="now-title">${esc(title)}</h1>
      ${why ? `<p class="why">${esc(why)}</p>` : `<p class="why">${esc(PHASES.find((ph) => ph.id === current.phase).hint)}</p>`}
      ${current.owner || current.due ? `<p class="owner-line">${current.owner ? `With <b>${esc(current.owner)}</b>` : ""}${current.due ? ` &middot; due ${esc(dayOf(current.due))}` : ""}</p>` : ""}
      ${helpOpenFor === current.id ? `<div class="help-box" id="help-box">
        <p><strong>Let me say it more plainly.</strong> ${esc(PHASE_HELP[current.phase])}</p>
        <p>${esc(CATEGORY_HELP[inc.category] || "")}</p>
        <p>If it still cannot be done now, skip it and tell me why with Add a note below. I will keep it on our list, not lose it.</p>
      </div>` : ""}
      <div class="replies">
        <button class="btn btn-orange" type="button" id="step-done">Done, it is finished</button>
        <button class="btn" type="button" id="step-help" aria-expanded="${helpOpenFor === current.id}">I need help with this</button>
        <button class="btn" type="button" id="step-skip">Skip for now</button>
      </div>
      ${noteHtml()}
    </section>`);
  } else if (skipped.length) {
    parts.push(`<section class="now" id="now">
      <div class="who"><b>Copilot</b> &middot; now</div>
      <h1 tabindex="-1" id="now-title">We skipped ${skipped.length} step${skipped.length === 1 ? "" : "s"}. Shall we come back to ${skipped.length === 1 ? "it" : "them"}?</h1>
      <p class="why">Nothing is lost; I kept ${skipped.length === 1 ? "it" : "them"} on our list. Pick one when you are ready, or go to the report and leave ${skipped.length === 1 ? "it" : "them"} honestly open.</p>
      <div class="replies">${skipped.map((t) =>
        `<button class="btn" type="button" data-unskip="${esc(t.id)}">Come back to: ${esc(shortStep(t.text))}</button>`).join("")}
        <a class="btn btn-orange" href="#/incident/${esc(inc.id)}/report">Go to the report</a></div>
      ${noteHtml()}
    </section>`);
  } else {
    parts.push(`<section class="now" id="now">
      <div class="who"><b>Copilot</b> &middot; now</div>
      <h1 tabindex="-1" id="now-title">That is the whole plan, finished.</h1>
      <p class="why">You did the hard part in the right order. I have kept every step, time and piece of proof. Let us turn it into the report, so the next person is covered too.</p>
      <div class="replies"><a class="btn btn-orange" href="#/incident/${esc(inc.id)}/report">Write the report with me</a></div>
      ${noteHtml()}
    </section>`);
  }

  parts.push(`<details class="plan-details">
    <summary><b>See the whole plan</b> &middot; ${p.done} of ${p.total} done</summary>
    ${planHtml(inc)}
  </details>`);
  return parts.join("");
}

const noteHtml = () => noteOpen
  ? `<form class="composer note-composer" id="composer">
      <label class="visually-hidden" for="composer-input">Tell the copilot what is happening</label>
      <input type="text" id="composer-input" placeholder="Tell me, in your own words" autocomplete="off">
      <button class="btn btn-ink" type="submit">Send</button></form>`
  : `<p class="quiet-actions"><button type="button" id="add-note">Add a note</button></p>`;

function planHtml(inc) {
  return `<section class="plan" aria-label="The whole plan">
    ${PHASES.map((phase) => {
      const tasks = inc.tasks.filter((t) => t.phase === phase.id);
      const done = tasks.filter((t) => t.done).length;
      return `<div class="phase">
        <div class="phase-head"><h3>${phase.label}</h3><span class="count">${done} of ${tasks.length} done</span></div>
        <p class="muted small" style="margin-top:8px">${phase.hint}</p>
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
            <button class="btn btn-quiet btn-small" type="submit">Add step</button>
          </form>
        </details>
      </div>`;
    }).join("")}
  </section>`;
}

function bindConversation(inc) {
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
    announce = "Noted, and filed in the conversation.";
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
    inc.tasks.push({ id: makeId(), phase: form.dataset.customTask, text: input.value.trim(), done: false, owner: "", due: "", completedAt: "" });
    save(); route();
  }));
}

/* ---------------- Evidence: saved so far register ---------------- */
function evidenceTab(inc) {
  const items = sortEvidence(inc.evidence);
  return `<section class="register">
    <h1>Saved so far.</h1>
    <p class="lede"><strong>Keep originals untouched.</strong> Screenshot and copy; do not edit the originals.</p>
    ${items.length ? items.map((e, i) => `<div class="reg-row">
        <time datetime="${esc(e.collectedAt)}">${esc(dayOf(e.collectedAt))} ${esc(timeOf(e.collectedAt))}</time>
        <div class="grow"><p class="name">${i + 1}. ${esc(e.what)}</p>
          <p class="meta">${[e.source, e.by ? `collected by ${e.by}` : "", e.stored ? `stored: ${e.stored}` : "", e.reference].filter(Boolean).map(esc).join(" &middot; ")}</p></div>
        <button class="remove-btn" type="button" data-delete-evidence="${esc(e.id)}" aria-label="Delete evidence item ${i + 1}">Delete</button>
      </div>`).join("")
      : `<div class="empty"><h3>Nothing saved yet.</h3><p>Start with screenshots of the message, alert or screen that alerted you, showing sender details and times. Send me the details here and I will file them.</p></div>`}
    <form class="add-form" id="evidence-form">
      <h2>Add to the record</h2>
      <div class="field"><label for="ev-what">What is it?</label>
        <input id="ev-what" type="text" required placeholder="Example: Screenshot of MoMo debit alert with transaction ID"></div>
      <details class="more-detail"><summary>More detail, if you have it</summary>
      <div class="grid-2" style="margin-top:24px">
        <div class="field"><label for="ev-source">Source (optional)</label><input id="ev-source" type="text" placeholder="Example: Counter phone SMS"></div>
        <div class="field"><label for="ev-by">Collected by (optional)</label><input id="ev-by" type="text" placeholder="Name"></div>
        <div class="field"><label for="ev-at">Collected at</label><input id="ev-at" type="datetime-local" value="${nowLocal()}" required></div>
        <div class="field"><label for="ev-stored">Stored where (optional)</label><input id="ev-stored" type="text" placeholder="Example: Owner phone, original kept on counter phone"></div>
      </div>
      <div class="field"><label for="ev-ref">Hash or reference note (optional)</label>
        <input id="ev-ref" type="text"></div>
      </details>
      <button class="btn btn-orange" type="submit" style="margin-top:24px">File it</button>
    </form>
  </section>`;
}
function bindEvidence(inc) {
  document.getElementById("evidence-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const get = (id) => document.getElementById(id).value.trim();
    inc.evidence.push({ id: makeId(), what: get("ev-what"), source: get("ev-source"), by: get("ev-by"),
      collectedAt: get("ev-at"), stored: get("ev-stored"), reference: get("ev-ref") });
    save(); route(); toast("Filed. It is in the conversation too.");
  });
  main.querySelectorAll("[data-delete-evidence]").forEach((btn) => btn.addEventListener("click", () => {
    if (confirm("Delete this evidence entry from the log? The original item itself is not affected.")) {
      inc.evidence = inc.evidence.filter((e) => e.id !== btn.dataset.deleteEvidence); save(); route();
    }
  }));
}

/* ---------------- Timeline ---------------- */
function timelineTab(inc) {
  const events = sortTimeline(inc.timeline);
  return `<section class="register">
    <h1>What happened, in order.</h1>
    <p class="lede">Facts, in order. Separate what you know from what you suspect.</p>
    ${events.length ? events.map((e) => `<div class="reg-row">
        <time datetime="${esc(e.at)}">${esc(dayOf(e.at))} ${esc(timeOf(e.at))}</time>
        <div class="grow"><p>${esc(e.text)}</p>${e.by ? `<p class="meta">reported by ${esc(e.by)}</p>` : ""}</div>
        <button class="remove-btn" type="button" data-delete-event="${esc(e.id)}" aria-label="Delete timeline event">Delete</button>
      </div>`).join("")
      : `<div class="empty"><h3>No events yet.</h3><p>Add the moment you first noticed the problem, then work backwards and forwards from there.</p></div>`}
    <form class="add-form" id="timeline-form">
      <h2>Add what happened</h2>
      <div class="grid-2">
        <div class="field"><label for="tl-at">When</label><input id="tl-at" type="datetime-local" value="${nowLocal()}" required></div>
        <div class="field"><label for="tl-by">Reported by (optional)</label><input id="tl-by" type="text" placeholder="Name"></div>
      </div>
      <div class="field"><label for="tl-text">What happened?</label>
        <input id="tl-text" type="text" required placeholder="Example: Provider contacted and asked to freeze the receiving wallet"></div>
      <button class="btn btn-orange" type="submit">Add to the record</button>
    </form>
  </section>`;
}
function bindTimeline(inc) {
  document.getElementById("timeline-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    inc.timeline.push({ id: makeId(), at: document.getElementById("tl-at").value,
      text: document.getElementById("tl-text").value.trim(), by: document.getElementById("tl-by").value.trim() });
    save(); route(); toast("Added. It is in the conversation too.");
  });
  main.querySelectorAll("[data-delete-event]").forEach((btn) => btn.addEventListener("click", () => {
    inc.timeline = inc.timeline.filter((e) => e.id !== btn.dataset.deleteEvent); save(); route();
  }));
}

/* ---------------- Report: the conversation, distilled ---------------- */
function reportTab(inc) {
  const p = taskProgress(inc.tasks);
  const done = inc.tasks.filter((t) => t.done);
  const open = inc.tasks.filter((t) => !t.done);
  const timeline = sortTimeline(inc.timeline);
  const evidence = sortEvidence(inc.evidence);
  return `<section class="report-wrap">
    <div class="report-toolbar no-print">
      <button class="btn btn-orange btn-small" id="print-report" type="button">Print report</button>
      <button class="btn btn-small" id="download-md" type="button">Download Markdown</button>
      <button class="btn btn-small" id="download-json" type="button">Download JSON</button>
    </div>
    <article class="report" aria-label="Incident report">
      <p class="r-who">Incident report &middot; the conversation, distilled</p>
      <h1>${esc(inc.title)}</h1>
      ${inc.sample ? `<p style="margin-top:16px"><strong>Sample data.</strong> This is a fictional example incident.</p>` : ""}
      <h2>What happened</h2>
      <p>${esc(inc.description || "No summary recorded yet. Tell me in the conversation and I will keep it here.")}</p>
      <div class="facts">
        <div class="fact"><span class="k">Category</span><span class="v">${esc(categoryById(inc.category).label)}</span></div>
        <div class="fact"><span class="k">Severity</span><span class="v sev-${esc(inc.severity.toLowerCase())}">${esc(inc.severity)}</span></div>
        <div class="fact"><span class="k">Status</span><span class="v">${esc(inc.status)}</span></div>
        <div class="fact"><span class="k">Discovered</span><span class="v">${esc(formatDateTime(inc.discoveredAt))}</span></div>
        <div class="fact"><span class="k">Affected</span><span class="v">${esc(inc.affected || "Not recorded")}</span></div>
      </div>
      <p style="margin-top:16px"><strong>Why this severity:</strong> ${esc((inc.severityReasons || []).join(" "))}</p>

      <h2>In order</h2>
      ${timeline.length ? `<ul>${timeline.map((e) => `<li><strong>${esc(formatDateTime(e.at))}</strong> ${esc(e.text)}${e.by ? ` (${esc(e.by)})` : ""}</li>`).join("")}</ul>` : "<p>No timeline events recorded.</p>"}

      <h2>Proof saved</h2>
      ${evidence.length ? `<table><thead><tr><th>#</th><th>Item</th><th>Source</th><th>Collected by</th><th>Collected at</th><th>Stored where</th></tr></thead>
        <tbody>${evidence.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.what)}</td><td>${esc(e.source)}</td><td>${esc(e.by)}</td><td>${esc(formatDateTime(e.collectedAt))}</td><td>${esc(e.stored)}</td></tr>`).join("")}</tbody></table>`
        : "<p>No evidence recorded.</p>"}

      <h2>What we did (${p.done} of ${p.total})</h2>
      ${done.length ? `<ul>${done.map((t) => `<li>${esc(t.text)}${t.owner ? ` (${esc(t.owner)}${t.completedAt ? `, ${esc(formatDateTime(t.completedAt))}` : ""})` : ""}</li>`).join("")}</ul>` : "<p>None marked complete yet.</p>"}

      <h2>Still open</h2>
      ${open.length ? `<ul>${open.map((t) => `<li>${esc(t.text)}${t.skipped ? " (skipped for now)" : ""}${t.owner ? ` (owner: ${esc(t.owner)})` : ""}${t.due ? ` (due: ${esc(t.due)})` : ""}</li>`).join("")}</ul>` : "<p>Nothing. Every step is complete.</p>"}

      ${(inc.threadNotes || []).length ? `<h2>Notes from the conversation</h2>
        <ul>${inc.threadNotes.map((n) => `<li><strong>${esc(formatDateTime(n.at))}</strong> ${esc(n.text)}${n.by ? ` (${esc(n.by)})` : ""}</li>`).join("")}</ul>` : ""}
      ${inc.assets.length ? `<h2>Affected assets</h2><ul>${inc.assets.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
      ${inc.contacts.length ? `<h2>People who were with us</h2><ul>${inc.contacts.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}

      <h2>What we learned</h2>
      ${inc.lessons ? `<p class="house-rule">${esc(inc.lessons)}</p>` : "<p>Not recorded yet.</p>"}
      <p class="sign-off">Kept locally with SME-IR-Copilot, beside you since ${esc(formatDateTime(inc.createdAt || inc.discoveredAt))}. This report is a record of what was known at the time, not legal advice.</p>
    </article>
    <form class="lessons-form no-print" onsubmit="return false">
      <div class="field"><label for="lessons">Rule of the house, for next time</label>
        <p class="hint">One sentence the next person on the counter can hold on to. It prints in the report above.</p>
        <textarea id="lessons" placeholder="Example: No payment leaves the shop on the word of a caller. Receiver name and number are read aloud and checked by a second person.">${esc(inc.lessons)}</textarea>
</div>
    </form>
  </section>`;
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
}

/* ---------------- Router ---------------- */
function route() {
  const hash = location.hash || "#/";
  const incidentMatch = hash.match(/^#\/incident\/([^/]+)(?:\/(\w+))?/);
  if (hash === "#/new") renderWizard();
  else if (incidentMatch) renderWorkspace(decodeURIComponent(incidentMatch[1]), incidentMatch[2] || "conversation");
  else renderHome();
}
window.addEventListener("hashchange", () => { route(); window.scrollTo({ top: 0 }); });
route();
