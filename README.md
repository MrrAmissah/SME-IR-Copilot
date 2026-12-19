# SME-IR-Copilot

Beside you, one step at a time. SME-IR-Copilot is an incident-response copilot for small businesses without a security team. When something goes wrong, it does not hand you a dashboard. It talks you through it: plain questions, an honest severity with reasons, one current step at a time, and a clean report at the end, while it keeps the record as you go.

**Live demo:** https://mrramissah.github.io/SME-IR-Copilot/

Built with Ghanaian SMEs in mind: MoMo and bank fraud, WhatsApp and email compromise, account takeovers, and the reporting steps that follow. It works just as well for a small business anywhere.

![The conversation: copilot opening, severity stated plainly, confirmation receipts, quiet facts rail](docs/screenshots/conversation-desktop.png)

## The voice is the interface

The identity is deliberately not a theme. No costume, no chat bubbles, no sparkle. The copilot speaks in editorial blocks on clean white, your confirmations come back as dark-green receipts, system events are quiet mono lines, and evidence files itself as attachments in the thread. Instrument Sans carries the copilot's voice and the working text, tight and quiet, with real italics when the copilot is speaking to you directly. IBM Plex Mono carries the times and facts. Deep green ink, orange only for the current action and the severity. The design says less: one step, one explanation, three replies, and everything else behind a quiet line until you ask for it. Orange appears only where it means something: the current action and the severity.

Every incident type opens in its own words. For MoMo fraud:

> I am here. Breathe small. We will take this one step at a time, and I will keep the record as we go.

For ransomware:

> I am here. Do not touch anything in a hurry. First we stop it spreading, then we see what we have.

For insider misuse:

> I am here. This one needs a cool head. We gather facts first, and we accuse nobody until the evidence speaks.

The voice never blames staff. The person who clicked, paid, or lost the phone is the person who can tell you exactly what happened, and the copilot says so.

## Who it is for

- Shop, office and online business owners who are their own IT department
- Managers who need one clear next step in the first hour of an incident, not fifteen at once
- Anyone who has to explain what happened afterwards to a bank, MoMo provider, insurer, or the authorities

## What it does

- **Triage as questions, one at a time.** What happened, whether it is still happening, money, data, customers, operations. Then the copilot states the severity (Low, Medium, High or Critical) plainly, with the reasons, and the first thing to do.
- **One current step, huge.** Each playbook step is presented on its own with a human explanation and quick replies: Done, I need help with this, Skip for now. Help reveals plainer guidance for that step. Skipped steps are kept on the list, never lost, and you can come back to them. A quiet Add a note action lets you tell the copilot what is happening in your own words; notes are filed in the conversation with their time.
- **Playbooks for seven incident types.** Phishing or account compromise, MoMo or bank fraud, ransomware or malware, business email compromise or invoice fraud, website or social account takeover, lost or stolen device, and insider misuse. Each is ordered in four phases: Contain, Preserve evidence, Eradicate and recover, Report and notify. The whole plan sits behind one quiet line below the conversation if you want to see ahead, tick out of order, set owners and due dates, or add your own steps.
- **Evidence as attachments and a register.** Chain-of-custody style entries: what it is, where it came from, who collected it, when, where it is stored, and a hash or reference note. With a standing warning to keep originals untouched.
- **Timeline.** Timestamped events appear as quiet lines in the conversation and in their own register, automatically sorted.
- **A quiet facts rail.** Severity, lead, progress and what is saved, nothing more. Who is with us, affected assets, reference numbers, status and delete sit behind one Incident details line. On a phone it becomes a compact facts strip above the conversation.
- **Report: the conversation, distilled.** What happened, in order, proof saved, what we did and when, still open, notes from the conversation, and the rule of the house for next time. Print it, or export Markdown or JSON.
- **Sample incident.** A fictional, clearly labelled MoMo fraud case (a fake reversal call at the shop counter) so you can see a worked conversation before you need it for real.

![One current step, with quick replies](docs/screenshots/current-step-desktop.png)

![Triage: the copilot asks one question at a time](docs/screenshots/triage-desktop.png)

![The report, distilled from the conversation](docs/screenshots/report-desktop.png)

<p align="center"><img src="docs/screenshots/conversation-mobile.png" alt="The conversation on a phone, facts strip on top" width="320"></p>

## Privacy

Incident data is sensitive, so this app is local-first by design:

- Everything is stored in your browser's local storage on your own device.
- There are no accounts, no analytics, no external calls and no AI API. The copilot's lines are written into the app, not generated by a service. The page makes zero network requests beyond loading its own files, fonts included.
- Export a JSON backup from the header before clearing browser data or changing devices, and import it on the new device.

## Quick start

No build step and no dependencies. You need any static file server, or just open the file.

```sh
git clone https://github.com/MrrAmissah/SME-IR-Copilot.git
cd SME-IR-Copilot
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly from disk also works in most browsers. Deploying is equally simple: publish the folder on any static host (GitHub Pages, Netlify, Cloudflare Pages, or your own server).

## How triage works

Severity is a transparent points model, not a black box. Points are added for an incident that is still ongoing, money lost or at risk, personal data involved, customers affected, operations disrupted, and category-specific risks such as ransomware spreading or payment fraud being time sensitive. The reasons are always shown next to the severity, in the conversation and in the report, so you can disagree with it intelligently. The logic lives in `js/core.mjs` and is covered by tests.

## Honest limits

- Single device, single browser. There is no sync, no multi-user collaboration, and no notifications. Back up by exporting JSON.
- Storage is your browser's local storage, not encrypted storage. Anyone with access to the unlocked device and browser profile can read it.
- Severity is a heuristic from your answers, not a forensic finding. It can be wrong if the answers are incomplete.
- The copilot's guidance is general. It is not legal advice, and it does not replace your bank, provider, police, or a professional investigator when the incident is serious.
- Print output is a clean stylesheet; check the preview before handing it to anyone.

## Tests

```sh
npm test
# or directly:
node --test "tests/*.test.mjs"
```

Tests cover severity scoring, playbook completeness and ordering, timeline and evidence sorting, report generation, and the sample incident. Node 18 or newer, no packages to install.

## Project structure

```
index.html          App shell
css/styles.css      The copilot beside you: clean white, deep green, orange, Instrument Sans, say less
assets/fonts/       Self-hosted typefaces (OFL, licences included)
js/core.mjs         Pure logic: categories, playbooks, triage, report builder, sample data
js/app.js           Voice, conversation rendering, routing, local storage, import and export
tests/              Node built-in test runner suites
docs/screenshots/   Real screenshots used in this README
```

## Important notes

- This tool gives guidance, not legal advice. Reporting prompts name organisations such as your bank or MoMo provider, the Ghana Police Service, the Ghana Cyber Security Authority and the Data Protection Commission. Check their current channels and requirements yourself.
- If money is moving right now, call your bank or MoMo provider first and ask them to freeze or recall the payment. Record keeping comes second.
- A report is a record of what was known at the time. Keep it factual, and separate what you know from what you suspect.

## Roadmap

- Printable one-page emergency card for the shop counter
- Twi and Ga language options for the copilot's questions
- Optional encrypted export for backups
- Playbook for SIM swap fraud as its own category

## Contributing

Issues and pull requests are welcome. Playbook improvements from real incident experience are especially valuable. Keep the language plain, keep steps in order, never blame the staff member, and do not add tracking or external calls. Run `npm test` before submitting.

## Licence

MIT. See [LICENSE](LICENSE). Fonts are under the SIL Open Font License; licence texts are in `assets/fonts/`.
