/**
 * Estate plan score: the 16 questions behind /estate-plan-score, and the two
 * emails /api/contact sends when a visitor emails their results to Daniel
 * (type "estate_score"). The leading underscore keeps Vercel from exposing
 * this file as its own endpoint.
 *
 * The browser sends only the 16 answers (y / n / u). The score, verdict and
 * "missing" list are rebuilt here from this fixed list, so the only
 * visitor-typed text in either email is their name and address.
 *
 * Keep QUESTIONS in the same order and wording as the fieldsets on
 * estate-plan-score.html (a = with a digital estate plan, b = typical plan).
 */

const { FROM, PHONE, SITE, TO_EMAIL, esc, wrap } = require("./_newsletter");

const QUESTIONS = [
  { g: "What it costs", q: "Did you pay one flat fee for your documents, with no ongoing fees?", a: "One-time flat fee for docs", b: "Ongoing fees" },
  { g: "What it costs", q: "Do updates cost a flat yearly fee instead of hourly attorney billing?", a: "$97/yr unlimited changes", b: "Usually billed by the hour" },
  { g: "What it costs", q: "Do you control what your plan costs you?", a: "Full cost control", b: "No cost control" },
  { g: "Changes & control", q: "Can you change anything in your plan yourself, from anywhere?", a: "Change anything anytime, from anywhere", b: "Must contact attorney" },
  { g: "Changes & control", q: "Can you make unlimited changes without waiting on anyone’s schedule?", a: "Unlimited changes — anywhere, anytime", b: "Bound by attorney’s schedule" },
  { g: "Changes & control", q: "Are you in full control of your plan?", a: "100% client control", b: "Changes go through your attorney" },
  { g: "Changes & control", q: "Are changes instant and easy, with no re-signing on paper?", a: "Changes are instant and easy", b: "Can’t white-out, initial, or write in margins" },
  { g: "Changes & control", q: "Can you manage your plan without depending on an attorney?", a: "Not dependent on attorney", b: "Depends on an attorney to manage" },
  { g: "Safety & speed", q: "Are you kept up to date on law changes at no additional fee?", a: "Real-time legislative updates — no additional fee", b: "Hope the law firm updates you; they may charge" },
  { g: "Safety & speed", q: "Is your plan safe from being lost in a fire, theft, or disaster?", a: "Documents cannot be lost in disaster, theft, or fire", b: "Documents could be lost in disaster, stolen, or fire" },
  { g: "Safety & speed", q: "Can your assets be assigned to your trust in a single day?", a: "Assets electronically assigned in one day", b: "Could take 4–12 weeks to fund; may not complete" },
  { g: "For your family", q: "Can you leave video messages for your loved ones inside your plan?", a: "eVault System — leave video messages to loved ones", b: "Not usually included" },
  { g: "For your family", q: "Do you carry a medical ID card for emergencies?", a: "Interactive Medical ID card for emergencies", b: "Not usually included" },
  { g: "For your family", q: "Is every change to your plan time- and date-stamped for good?", a: "Notepad — all changes time/date stamped forever", b: "Not usually included" },
  { g: "For your family", q: "Will your successor trustee have a trust company to guide them?", a: "Strategic relationship with Trust Company", b: "Will successor trustee know what to do and when?" },
  { g: "For your family", q: "Does your plan include an IRA beneficiary trust?", a: "IRA beneficiary trust — protection from lawsuits, divorce, bankruptcy", b: "Usually an additional charge, if offered at all" },
];
const N = QUESTIONS.length;

// Same tiers and wording as the page.
function verdict(yes, noplan) {
  if (noplan)
    return [
      "Without a plan, your family has none of these 16 protections.",
      "With no estate plan, Nevada law decides who inherits, and your family may have to go through probate court. A digital estate plan puts you in charge of all 16.",
    ];
  if (yes === N)
    return [
      "Your plan has every protection on this list.",
      "Nice work. It’s still worth a yearly check to confirm beneficiaries and documents match your wishes.",
    ];
  const s = `Your plan has ${yes} of the ${N} protections a digital estate plan includes. The other ${N - yes} are things your family would go without if something happened today.`;
  if (yes >= 12) return ["Your plan is strong, with a few gaps.", s];
  if (yes >= 6) return ["Your plan covers some basics, but has real gaps.", s];
  if (yes >= 1) return ["Your plan is missing most of these protections.", s];
  return [
    "Your plan is missing all 16 protections.",
    "None of the protections on this list are in your plan today. A digital estate plan includes all 16.",
  ];
}

// answers: array of 16 "y" | "n" | "u". Returns null when malformed.
function score(answers, noplan) {
  if (!Array.isArray(answers) || answers.length !== N) return null;
  const a = answers.map((v) => String(v));
  if (!a.every((v) => v === "y" || v === "n" || v === "u")) return null;
  if (noplan && !a.every((v) => v === "n")) return null;
  const yes = a.filter((v) => v === "y").length;
  const unsure = a.filter((v) => v === "u").length;
  const groups = [];
  QUESTIONS.forEach((q, i) => {
    let g = groups.find((x) => x.name === q.g);
    if (!g) groups.push((g = { name: q.g, yes: 0, total: 0 }));
    g.total++;
    if (a[i] === "y") g.yes++;
  });
  const [head, body] = verdict(yes, !!noplan);
  return { answers: a, yes, unsure, noplan: !!noplan, groups, head, body };
}

const LABEL = { y: "Yes", n: "No", u: "Not sure" };
const CELL = "padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:14px;line-height:1.45;vertical-align:top";
const HEAD = "padding:8px 10px;border-bottom:2px solid #0e2a47;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#64748b;text-align:left";
const DISCLAIMER =
  "Comparison based on the features of the digital estate plan Daniel offers versus a traditional attorney-drafted plan. Attorney fees are approximate. Educational only; not legal or tax advice.";

function missingRows(r) {
  return QUESTIONS.map((q, i) => ({ q, v: r.answers[i] })).filter((x) => x.v !== "y");
}

function scoreBlock(r) {
  return (
    `<div style="background:#0e2a47;color:#ffffff;border-radius:12px;padding:20px 22px;margin:0 0 18px">` +
    `<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#d4a94a;font-weight:bold">Estate plan score</div>` +
    `<div style="font-size:40px;font-weight:bold;margin:6px 0 2px">${r.yes} <span style="font-size:18px;opacity:.7">of ${N}</span></div>` +
    `<div style="font-size:17px;font-weight:bold;margin-top:6px">${esc(r.head)}</div>` +
    `<div style="font-size:14px;line-height:1.55;opacity:.85;margin-top:6px">${esc(r.body)}</div></div>` +
    `<table style="border-collapse:collapse;width:100%;margin:0 0 18px">` +
    r.groups
      .map(
        (g) =>
          `<tr><td style="${CELL}">${esc(g.name)}</td><td style="${CELL};text-align:right;font-weight:bold;white-space:nowrap">${g.yes} / ${g.total}</td></tr>`
      )
      .join("") +
    `</table>`
  );
}

function missingTable(r) {
  const rows = missingRows(r);
  if (!rows.length) return "";
  return (
    `<h3 style="color:#0e2a47;font-size:16px;margin:22px 0 8px">What your plan is missing (${rows.length})</h3>` +
    `<table style="border-collapse:collapse;width:100%"><tr><th style="${HEAD}">Your plan today</th><th style="${HEAD}">With a digital estate plan</th></tr>` +
    rows
      .map(
        ({ q, v }) =>
          `<tr><td style="${CELL};color:#64748b">${esc(q.b)}${v === "u" ? ' <em style="color:#a5452f">(not sure)</em>' : ""}</td><td style="${CELL};color:#0f172a">${esc(q.a)}</td></tr>`
      )
      .join("") +
    `</table>`
  );
}

function textSummary(r) {
  const miss = missingRows(r);
  return (
    `Estate plan score: ${r.yes} of ${N}\n${r.head}\n${r.body}\n\n` +
    r.groups.map((g) => `${g.name}: ${g.yes} / ${g.total}`).join("\n") +
    (miss.length
      ? `\n\nWhat your plan is missing (${miss.length}):\n` +
        miss.map(({ q, v }) => `- ${q.a}${v === "u" ? " (not sure)" : ""}`).join("\n")
      : "")
  );
}

// To the visitor: their results, and that Daniel has a copy to review.
function customerEmail({ name, email }, r) {
  const first = (name || "").split(" ")[0];
  const unsure =
    r.unsure && !r.noplan
      ? `<p style="color:#0f172a;font-size:14px;line-height:1.6;margin:14px 0 0">You weren’t sure about ${r.unsure} ${r.unsure === 1 ? "item, so it’s" : "items, so they’re"} counted as missing. Daniel can check your documents and tell you for certain.</p>`
      : "";
  return {
    from: FROM,
    to: [email],
    reply_to: [TO_EMAIL],
    subject: `Your estate plan score: ${r.yes} of ${N}`,
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 6px">${first ? `${esc(first)}, here` : "Here"} are your estate plan results.</h2>` +
        `<p style="color:#64748b;margin:0 0 18px;font-size:14px">You sent these to Daniel Faiella for a review from faiellainsurance.com. Daniel has a copy.</p>` +
        scoreBlock(r) +
        missingTable(r) +
        unsure +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:22px 0 6px"><strong>Next step:</strong> Daniel will review your results and reach out. Want to talk sooner? Call or text <a href="tel:+17753155572" style="color:#0e2a47;font-weight:bold">${PHONE}</a>, or reply to this email.</p>` +
        `<p style="margin:0 0 18px"><a href="${SITE}/estate-plan-score" style="color:#0e2a47;font-size:14px">Retake the estate plan score</a></p>` +
        `<p style="color:#64748b;font-size:12px;line-height:1.5;margin:0">${esc(DISCLAIMER)}<br>Daniel J. Faiella · Insurance Advisors · Carson City, Nevada · NV License #4184409</p>`
    ),
    text:
      `${first ? first + ", here" : "Here"} are your estate plan results.\n` +
      `You sent these to Daniel Faiella for a review from faiellainsurance.com. Daniel has a copy.\n\n` +
      textSummary(r) +
      `\n\nNext step: Daniel will review your results and reach out. Want to talk sooner? Call or text ${PHONE}, or reply to this email.\n\n` +
      `${DISCLAIMER}\nDaniel J. Faiella · Insurance Advisors · Carson City, Nevada`,
  };
}

// To Daniel: the review request, every answer, reply-to set to the visitor.
function danielEmail({ name, email }, r) {
  const who = name || email;
  const color = { y: "#15803d", u: "#a5452f", n: "#0f172a" };
  const all = QUESTIONS.map(
    (q, i) =>
      `<tr><td style="${CELL};color:#94a3b8;width:28px">${i + 1}</td><td style="${CELL}">${esc(q.q)}</td><td style="${CELL};font-weight:bold;white-space:nowrap;color:${color[r.answers[i]]}">${LABEL[r.answers[i]]}</td></tr>`
  ).join("");
  const info = [
    ["Name", name || "—"],
    ["Email", email],
    ["No plan yet", r.noplan ? "Yes (tapped “I don’t have an estate plan yet”)" : "No"],
    ["Not sure", String(r.unsure)],
  ]
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 14px 4px 0;color:#64748b;font-size:13px">${k}</td><td style="padding:4px 0;font-size:15px;color:#0f172a">${esc(v)}</td></tr>`
    )
    .join("");
  return {
    from: FROM,
    to: [TO_EMAIL],
    reply_to: [email],
    subject: `Estate plan review request: ${r.yes}/${N} from ${who}`,
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 4px">New estate plan score to review</h2>` +
        `<p style="color:#64748b;margin:0 0 16px;font-size:14px">Someone scored their estate plan on faiellainsurance.com and emailed you their results for a review. They received the same results. Reply to this email to answer them directly.</p>` +
        `<table style="border-collapse:collapse;margin:0 0 16px">${info}</table>` +
        scoreBlock(r) +
        `<h3 style="color:#0e2a47;font-size:16px;margin:22px 0 8px">All ${N} answers</h3>` +
        `<table style="border-collapse:collapse;width:100%">${all}</table>` +
        missingTable(r)
    ),
    text:
      `New estate plan score to review\n\nName: ${name || "-"}\nEmail: ${email}\nNo plan yet: ${r.noplan ? "yes" : "no"}\nNot sure: ${r.unsure}\n\n` +
      textSummary(r) +
      `\n\nAll answers:\n` +
      QUESTIONS.map((q, i) => `${i + 1}. ${q.q} ${LABEL[r.answers[i]]}`).join("\n"),
  };
}

module.exports = { QUESTIONS, N, score, customerEmail, danielEmail };
