// SME-IR-Copilot core logic. Pure functions, no DOM, no network.
// Everything here is unit tested in tests/core.test.mjs.

export const PHASES = [
  { id: "contain", label: "Contain", hint: "Stop it getting worse first." },
  { id: "preserve", label: "Preserve evidence", hint: "Keep originals untouched. Work from copies." },
  { id: "recover", label: "Eradicate and recover", hint: "Remove the cause, then restore safely." },
  { id: "report", label: "Report and notify", hint: "Tell the people who need to know." },
];

export const CATEGORIES = [
  { id: "phishing", label: "Phishing or account compromise", short: "Someone may have a password or access to an account.", examples: "A staff member entered a password on a fake page, or an email or WhatsApp account is behaving strangely." },
  { id: "momo-fraud", label: "MoMo or bank fraud", short: "Money has moved, or someone tried to move it.", examples: "An unauthorised MoMo transfer, a fake payment alert, or a caller who asked for a PIN or OTP code." },
  { id: "ransomware", label: "Ransomware or malware", short: "Files are locked, or a device is infected.", examples: "Files renamed or unreadable, a ransom note on screen, or security software raising repeated alerts." },
  { id: "bec", label: "Business email compromise or invoice fraud", short: "A payment instruction was faked or changed.", examples: "A supplier bank account quietly changed on an invoice, or a fake email from the boss asking for an urgent transfer." },
  { id: "takeover", label: "Website or social account takeover", short: "You no longer control a public account or site.", examples: "Instagram, Facebook, WhatsApp Business or the website now posts things you did not write." },
  { id: "lost-device", label: "Lost or stolen device", short: "A phone or laptop with business data is gone.", examples: "A staff phone with MoMo and customer contacts, or a laptop with records, is missing." },
  { id: "insider", label: "Insider misuse", short: "Someone inside may have misused access.", examples: "Records changed without explanation, stock or money missing, or data copied before someone left." },
];

export const categoryById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];

// Each playbook: ordered steps per phase. Written for a non-expert under stress.
// Plain language first, jargon explained where it appears.
export const PLAYBOOKS = {
  phishing: {
    contain: [
      "Change the password of the affected account from a different, trusted device. Do not use the device that clicked the link.",
      "Sign out all other sessions in the account security settings, so any stolen login stops working.",
      "Turn on two-step verification (a code sent to your phone as well as the password) if it is not already on.",
      "Warn staff not to open the same message, and ask who else received it.",
    ],
    preserve: [
      "Screenshot the suspicious message showing the sender address or number, without clicking anything in it.",
      "Save the original email or message. Do not delete it, even if it looks embarrassing.",
      "Note the exact time the link was clicked and what was typed, while memory is fresh.",
      "Check the account for sent messages, forwarding rules or new recovery details you do not recognise, and screenshot what you find.",
    ],
    recover: [
      "Change passwords anywhere the same password was reused, starting with email and MoMo related accounts.",
      "Run a full antivirus scan on the device that clicked, or have it checked before it rejoins normal work.",
      "Review recent account activity for changes you did not make and undo them.",
      "Brief the team on what the message looked like, so the next one is spotted earlier.",
    ],
    report: [
      "Tell customers or partners if messages were sent in your name, using a channel you still control.",
      "Consider reporting the incident to the Ghana Cyber Security Authority.",
      "If money or customer data is involved, consider informing your bank or MoMo provider and the Data Protection Commission.",
    ],
  },
  "momo-fraud": {
    contain: [
      "Write down the codes. Then we call together. Transaction ID, amount, receiving number and time, exactly as they appear. The provider will ask for these first, so having them ready keeps the call short.",
      "Call your MoMo provider or bank now. Ask them to freeze or reverse the transaction and flag the receiving number. Speed matters more than paperwork.",
      "Do not send any more money, even if the caller says a second payment will release the first.",
      "Change your MoMo PIN and any related passwords from a trusted device.",
    ],
    preserve: [
      "Screenshot the transaction alert, the chat and the caller number. Keep the originals on the phone.",
      "Save call logs and any SMS alerts. Do not delete the thread.",
      "Record exactly what was said and what codes, if any, were shared. Be honest; it helps the provider help you.",
      "Note who else had access to the phone or PIN at the time.",
    ],
    recover: [
      "Follow up with the provider in writing and keep the reference number they give you.",
      "Review recent transactions for smaller test transfers you may have missed.",
      "Agree a new rule for payments: confirm the receiver name and number out loud with a second person before sending above an amount you set.",
      "Brief staff on common tricks: fake reversal calls, fake payment alerts and requests for OTP codes. No provider will ask for your PIN.",
    ],
    report: [
      "Consider reporting to the Ghana Police Service and keeping the report reference with this incident.",
      "Consider reporting the incident to the Ghana Cyber Security Authority.",
      "Tell affected customers plainly if their payments or details are involved.",
    ],
  },
  ransomware: {
    contain: [
      "Disconnect affected computers from the network and Wi-Fi. Unplug the cable or turn Wi-Fi off. Do not switch them off yet if you can avoid it, as that can destroy useful evidence.",
      "Do not pay the ransom or reply to the attackers before taking advice. Payment does not guarantee your files back.",
      "Stop staff using shared drives until you know how far it has spread.",
      "Photograph the ransom note and any error screens with your phone.",
    ],
    preserve: [
      "Note which machines are affected, when symptoms started and what was last opened or installed.",
      "Keep one affected machine untouched for whoever helps you investigate.",
      "Save any suspicious emails or downloads that arrived before the problem, without opening them again.",
      "Record whether backups exist, where they are and when they last ran. Do not connect backup drives to infected machines.",
    ],
    recover: [
      "Get help from an IT professional or your software provider before wiping anything, if the data matters.",
      "Restore from a clean backup made before the infection, onto cleaned or rebuilt machines.",
      "Change passwords for email, banking and admin accounts from a clean device.",
      "Patch and update systems, and set up offline or cloud backups with a regular test restore.",
    ],
    report: [
      "Consider reporting the incident to the Ghana Cyber Security Authority.",
      "If customer or staff personal data may have been taken, consider informing the Data Protection Commission and the people affected.",
      "Tell customers honestly if orders or services will be delayed.",
    ],
  },
  bec: {
    contain: [
      "Call your bank or MoMo provider now and ask them to recall or freeze the payment. Use a number you already trust, not one from the suspicious email.",
      "Stop any further payments to the changed account details until verified.",
      "Verify the real supplier details by phoning a known contact, not by replying to the email thread.",
      "Warn finance staff that similar requests may already be in inboxes.",
    ],
    preserve: [
      "Save the original emails with full headers if you can, and do not delete the thread.",
      "Screenshot the invoice showing the changed account details next to a genuine earlier invoice.",
      "Record who approved the payment, when, and what checks were done.",
      "Check the mailbox for forwarding rules or filters you did not create, and screenshot them.",
    ],
    recover: [
      "Change mailbox passwords and turn on two-step verification for finance and management accounts.",
      "Set a rule: any change to supplier bank or MoMo details is confirmed by voice with a known number before payment.",
      "Review other recent payments for the same pattern.",
      "Agree approval limits so one person cannot release large payments alone.",
    ],
    report: [
      "Consider reporting to the Ghana Police Service and the Ghana Cyber Security Authority.",
      "Inform the real supplier, so they can warn their other customers.",
      "Tell your bank what happened in writing and keep their reference number.",
    ],
  },
  takeover: {
    contain: [
      "Try the platform account recovery process from a trusted device. Do not pay anyone who promises to get the account back.",
      "Warn customers through any channel you still control that the account is compromised and orders should not be paid for there.",
      "Change passwords and sign out other sessions on linked email and accounts.",
      "Remove unknown admins, linked apps and recovery details if you regain access.",
    ],
    preserve: [
      "Screenshot the account as it now appears, including fake posts, changed bio and contact details.",
      "Save customer messages about suspicious posts or payment requests.",
      "Note when you last had control and any password reset emails you received.",
      "Record the account handles, URLs and any reference numbers from the platform.",
    ],
    recover: [
      "Turn on two-step verification and use a unique password stored in a password manager.",
      "Review scheduled posts, ads and linked payment methods for anything you did not set up.",
      "Post a clear notice that the account is back under your control and what customers should check.",
      "Keep a written list of who has admin access, and review it when staff change.",
    ],
    report: [
      "Report the compromise inside the platform help centre and keep the case reference.",
      "Consider reporting the incident to the Ghana Cyber Security Authority.",
      "If customers lost money, support them to report to their bank or MoMo provider quickly.",
    ],
  },
  "lost-device": {
    contain: [
      "Call your MoMo provider and bank to restrict transactions from the lost number or device.",
      "Use Find My Device or the equivalent to lock the device and show a contact number, if available.",
      "Change passwords for email, MoMo, social and business accounts that were signed in on the device.",
      "Ask your network provider to suspend or replace the SIM if the phone is not recovered quickly.",
    ],
    preserve: [
      "Record the device make, model, serial or IMEI number if you have it, and when and where it was last seen.",
      "List what was on it: customer contacts, records, photos of documents, signed in accounts.",
      "Screenshot any location history or last known location.",
      "Note whether the device had a screen lock and encryption turned on.",
    ],
    recover: [
      "Sign the lost device out of accounts remotely where the service allows it.",
      "Restore data to a replacement device from backup, and check for gaps.",
      "Review account activity since the loss for anything you do not recognise.",
      "Set screen locks, automatic updates and backups as standard on all staff devices.",
    ],
    report: [
      "Consider reporting the loss to the Ghana Police Service, especially if theft is suspected.",
      "Tell customers if their contact details or records were on the device and could be misused.",
      "If personal data is involved, consider informing the Data Protection Commission.",
    ],
  },
  insider: {
    contain: [
      "Quietly limit the person access to sensitive systems while you check facts. Avoid accusations until you have evidence.",
      "Preserve normal business operations with a second person checking money and stock movements.",
      "Secure backups and logs so they cannot be altered or deleted.",
      "Take advice before confronting anyone, especially if employment or legal steps may follow.",
    ],
    preserve: [
      "Export or screenshot relevant records, logs and approvals before anything changes.",
      "Write a factual timeline of what is known, separate from what is suspected.",
      "Keep originals untouched and note who handled each piece of evidence and when.",
      "Record who had access to what, and when access was granted or removed.",
    ],
    recover: [
      "Remove or reset access for leavers and shared accounts, and change shared passwords.",
      "Introduce simple separation: the person who records a payment is not the only person who approves it.",
      "Review permissions so staff only have access they need for their role.",
      "Decide disciplinary, recovery or legal steps with proper advice, based on evidence.",
    ],
    report: [
      "Consider reporting suspected criminal conduct to the Ghana Police Service.",
      "If customer data was taken or misused, consider informing the Data Protection Commission and affected customers.",
      "Keep the report factual and avoid naming suspects publicly before facts are established.",
    ],
  },
};

export function playbookFor(categoryId) {
  return PLAYBOOKS[categoryId] || PLAYBOOKS.phishing;
}

export function tasksFromPlaybook(categoryId, makeId) {
  const book = playbookFor(categoryId);
  const tasks = [];
  for (const phase of PHASES) {
    for (const text of book[phase.id] || []) {
      tasks.push({ id: makeId(), phase: phase.id, text, done: false, owner: "", due: "", completedAt: "" });
    }
  }
  return tasks;
}

// Triage. answers: { category, ongoing, money, data, customers, operations }
// money/data: "none" | "possible" | "confirmed". customers/operations: boolean.
export function triage(answers = {}) {
  const reasons = [];
  let score = 0;
  const add = (points, reason) => { if (points > 0) { score += points; reasons.push(reason); } };

  if (answers.ongoing) add(3, "It may still be happening, so containment comes first.");
  if (answers.money === "confirmed") add(4, "Money has already moved or been lost.");
  else if (answers.money === "possible") add(2, "Money may be at risk.");
  if (answers.data === "confirmed") add(3, "Customer or staff personal data is involved.");
  else if (answers.data === "possible") add(2, "Personal data may be involved.");
  if (answers.customers) add(2, "Customers are affected or may be misled.");
  if (answers.operations) add(2, "Normal business operations are disrupted.");

  const cat = answers.category;
  if (cat === "ransomware") add(2, "Ransomware can spread to other machines and backups.");
  if (cat === "momo-fraud" || cat === "bec") add(1, "Payment fraud is time sensitive. Providers can sometimes freeze funds if told quickly.");
  if (cat === "takeover") add(1, "A public account can be used to defraud your customers.");

  let level = "Low";
  if (score >= 10) level = "Critical";
  else if (score >= 6) level = "High";
  else if (score >= 3) level = "Medium";
  if (reasons.length === 0) reasons.push("No major risk factors were selected. Keep recording facts in case that changes.");

  const doNow = [];
  if (answers.money === "confirmed" || answers.money === "possible" || cat === "momo-fraud" || cat === "bec") {
    doNow.push("Call your bank or MoMo provider now and ask them to freeze or recall the payment.");
  }
  if (answers.ongoing && cat === "ransomware") doNow.push("Disconnect affected computers from the network and Wi-Fi now.");
  else if (answers.ongoing) doNow.push("Secure the affected account or device now: change passwords from a trusted device and sign out other sessions.");
  if (cat === "takeover" || answers.customers) doNow.push("Warn customers through a channel you still control.");
  doNow.push("Start the evidence log. Screenshot first, tidy later. Do not delete messages.");
  doNow.push("Write down times while memory is fresh. Add them to the timeline.");

  return { score, level, reasons, doNow: [...new Set(doNow)] };
}

export const SEVERITY_ORDER = { Low: 1, Medium: 2, High: 3, Critical: 4 };

export function sortTimeline(events = []) {
  return [...events].sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

export function sortEvidence(items = []) {
  // Saved items in time order first; items still to save (no collectedAt) last.
  return [...items].sort((a, b) => {
    if (!a.collectedAt && !b.collectedAt) return 0;
    if (!a.collectedAt) return 1;
    if (!b.collectedAt) return -1;
    return String(a.collectedAt).localeCompare(String(b.collectedAt));
  });
}

// Migration guard for incidents saved by earlier versions (same storage key).
// Fills new fields with defaults; never deletes or rewrites existing data.
export function migrateIncident(incident = {}) {
  const inc = { ...incident };
  inc.facts = { transactionId: "", callerNumber: "", amount: "", transferTime: "", ...(inc.facts || {}) };
  inc.moneyAtRisk = inc.moneyAtRisk || inc.facts.amount || "";
  inc.destination = inc.destination || inc.facts.callerNumber || "";
  inc.moneyStatus = inc.moneyStatus || "";
  inc.business = inc.business || "";
  inc.lead = inc.lead || "";
  for (const key of ["tasks", "evidence", "timeline", "assets", "contacts", "threadNotes", "severityReasons", "doNow"]) {
    if (!Array.isArray(inc[key])) inc[key] = [];
  }
  inc.tasks = inc.tasks.map((t) => ({ owner: "", due: "", completedAt: "", skipped: false, ...t }));
  inc.evidence = inc.evidence.map((e) => ({
    source: "", by: "", collectedAt: "", stored: "", reference: "", sub: "",
    ...e,
    status: e.status || (e.collectedAt ? "saved" : "pending"),
  }));
  inc.notes = inc.notes || "";
  inc.lessons = inc.lessons || "";
  inc.description = inc.description || "";
  inc.affected = inc.affected || "";
  return inc;
}

export function taskProgress(tasks = []) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

export function validateIntake(input = {}) {
  const errors = {};
  if (!String(input.title || "").trim()) errors.title = "Give the incident a short title, for example: Fake MoMo reversal call.";
  if (!CATEGORIES.some((c) => c.id === input.category)) errors.category = "Choose what happened. Pick the closest match.";
  if (!input.discoveredAt) errors.discoveredAt = "Add when you first noticed it. An approximate time is fine.";
  return errors;
}

export function formatDateTime(value) {
  if (!value) return "Not recorded";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(d);
}

const line = (label, value) => `- **${label}:** ${value || "Not recorded"}`;

export function buildReportMarkdown(incident) {
  const cat = categoryById(incident.category);
  const progress = taskProgress(incident.tasks);
  const done = (incident.tasks || []).filter((t) => t.done);
  const open = (incident.tasks || []).filter((t) => !t.done);
  const timeline = sortTimeline(incident.timeline);
  const evidence = sortEvidence(incident.evidence);
  const out = [];
  out.push(`# Incident report: ${incident.title}`);
  if (incident.sample) out.push("", "> Sample data. This is a fictional example incident.");
  out.push("", "## Summary", "");
  out.push(incident.description || "No summary recorded yet.");
  out.push("", line("Category", cat.label), line("Severity", incident.severity), line("Status", incident.status),
    line("Discovered", formatDateTime(incident.discoveredAt)), line("Affected systems or accounts", incident.affected));
  if (incident.moneyAtRisk) out.push(line("Money at risk", incident.moneyAtRisk));
  if (incident.facts?.transactionId) out.push(line("Transaction ID", incident.facts.transactionId));
  if (incident.destination || incident.facts?.callerNumber) out.push(line("Receiving number", incident.destination || incident.facts.callerNumber));
  if (incident.facts?.transferTime) out.push(line("Time of transfer", formatDateTime(incident.facts.transferTime)));
  if (incident.severityReasons?.length) {
    out.push("", "### Why this severity", "");
    for (const r of incident.severityReasons) out.push(`- ${r}`);
  }
  out.push("", "## Timeline", "");
  if (timeline.length) for (const e of timeline) out.push(`- **${formatDateTime(e.at)}** ${e.text}${e.by ? ` (${e.by})` : ""}`);
  else out.push("No timeline events recorded.");
  out.push("", "## Evidence index", "");
  if (evidence.length) {
    out.push("| # | Item | Source | Collected by | Collected at | Stored where | Reference |", "|---|---|---|---|---|---|---|");
    evidence.forEach((e, i) => out.push(`| ${i + 1} | ${e.what} | ${e.source || ""} | ${e.by || ""} | ${e.collectedAt ? formatDateTime(e.collectedAt) : "Still to save"} | ${e.stored || ""} | ${e.reference || ""} |`));
  } else out.push("No evidence recorded.");
  out.push("", `## Actions taken (${progress.done} of ${progress.total})`, "");
  if (done.length) for (const t of done) out.push(`- [x] ${t.text}${t.owner ? ` (owner: ${t.owner})` : ""}`);
  else out.push("None marked complete yet.");
  out.push("", "## Outstanding actions", "");
  if (open.length) for (const t of open) out.push(`- [ ] ${t.text}${t.owner ? ` (owner: ${t.owner})` : ""}${t.due ? ` (due: ${t.due})` : ""}`);
  else out.push("None. All playbook steps are complete.");
  if (incident.assets?.length) { out.push("", "## Affected assets", ""); for (const a of incident.assets) out.push(`- ${a}`); }
  if (incident.contacts?.length) { out.push("", "## People and contacts", ""); for (const c of incident.contacts) out.push(`- ${c}`); }
  out.push("", "## Lessons learned", "", incident.lessons || "Not recorded yet.");
  out.push("", "---", "", "Generated locally with SME-IR-Copilot. This report is a record of what was known at the time, not legal advice.");
  return out.join("\n") + "\n";
}

export function sampleIncident(makeId, now = new Date()) {
  // Approved sample facts (Prince, 2026-12-20): Adom Provisions, GH\u20B54,850,
  // transaction 88291047365, caller 024 418 2218. Times keep the frame's
  // intervals relative to opening: call 12 min before, transfer 9 min before,
  // SMS saved 3 min after, call log 4 min after.
  const at = (offsetMinutes) => new Date(now.getTime() + offsetMinutes * 60e3).toISOString().slice(0, 16);
  const opened = at(-15);
  const answers = { category: "momo-fraud", ongoing: false, money: "confirmed", data: "possible", customers: true, operations: false };
  const result = triage(answers);
  const tasks = tasksFromPlaybook("momo-fraud", makeId);
  if (tasks[0]) tasks[0].owner = "Efua";
  if (tasks[6]) { tasks[6].owner = "Kwame"; tasks[6].due = at(24 * 60).slice(0, 10); }
  return {
    id: "sample-1", sample: true,
    title: "Fake MoMo reversal call at the shop counter",
    category: "momo-fraud", status: "Open",
    business: "Adom Provisions", lead: "Efua",
    discoveredAt: opened,
    description: "Sample data. A caller claimed he had sent money to the Adom Provisions shop wallet by mistake and talked Efua through approving a prompt. The prompt sent GH\u20B54,850 to the caller. The provider has not been called yet; first we write down the codes, then we call together.",
    affected: "Adom Provisions shop MoMo wallet, counter phone",
    facts: { transactionId: "88291047365", callerNumber: "024 418 2218", amount: "GH\u20B54,850", transferTime: at(-24) },
    moneyAtRisk: "GH\u20B54,850", destination: "024 418 2218", moneyStatus: "Not yet frozen",
    answers, severity: result.level, severityReasons: result.reasons, doNow: result.doNow,
    tasks,
    evidence: [
      { id: makeId(), what: "MoMo SMS", sub: "Original untouched", source: "Counter phone SMS", by: "Efua", collectedAt: at(-12), status: "saved", stored: "Original kept on counter phone", reference: "Transaction 88291047365" },
      { id: makeId(), what: "Call log screenshot", sub: "Shows caller number", source: "Counter phone", by: "Efua", collectedAt: at(-11), status: "saved", stored: "Owner phone, original on counter phone", reference: "" },
      { id: makeId(), what: "Counter CCTV clip", sub: "Covers the counter at the time of the call", source: "Shop CCTV", by: "", collectedAt: "", status: "pending", stored: "", reference: "" },
    ],
    timeline: [
      { id: makeId(), at: at(-27), text: "Call received. Caller claimed a mistaken transfer and asked for a reversal.", by: "Efua" },
      { id: makeId(), at: at(-24), text: "Prompt approved, money sent. Fake reversal, GH\u20B54,850 out.", by: "Efua" },
      { id: makeId(), at: opened, text: "Incident opened. Efua leading, record started.", by: "Efua" },
    ],
    assets: ["Shop MoMo wallet", "Counter phone (Android)"],
    contacts: ["Efua, shop lead, incident lead", "Ama, owner", "MoMo provider fraud desk, reference number kept with paper file"],
    notes: "Provider not called yet. Write down the codes first, then call together and keep the reference number here.",
    lessons: "No payment leaves the shop on the word of a caller. Receiver name and number are read aloud and checked by a second person.",
    threadNotes: [],
    createdAt: opened,
  };
}
