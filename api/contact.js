/**
 * Form endpoint — sends email via Resend (https://resend.com).
 *
 * Handles two submission types:
 *   - contact (default): the /contact "Send a message" form. Bot-checked by
 *     Vercel BotID like the newsletter (see below), then notifies Daniel
 *     (reply-to set to the visitor) and sends the visitor a "message
 *     received" confirmation.
 *   - estate_score: the /estate-plan-score "email my results to Daniel"
 *     form. Bot-checked like the others. The browser sends only the 16
 *     answers; _estate_score.js rebuilds the score and sends the results to
 *     Daniel (reply-to the visitor) and to the visitor.
 *   - newsletter: the homepage / newsletter-page / card signups. Checked by
 *     Vercel BotID (invisible bot check), then double opt-in: we only send a
 *     "confirm your email" message. Nobody is added to the list, and Daniel
 *     isn't alerted, until they confirm via /api/confirm (see _newsletter.js).
 *
 * Accepts JSON (fetch) and application/x-www-form-urlencoded (no-JS
 * fallback — responds with a 303 redirect to /contact-thanks).
 *
 * Requires the RESEND_API_KEY environment variable (Vercel project settings).
 * The sending domain (faiellainsurance.com) must be verified in Resend.
 */

const {
  FROM,
  PHONE,
  SITE,
  TO_EMAIL,
  confirmRequestEmail,
  confirmToken,
  esc,
  isSubscribed,
  sendEmail,
  wrap,
} = require("./_newsletter");
const estate = require("./_estate_score");

const THANKS_URL = "/contact-thanks";

function field(value, max) {
  return String(value || "").trim().slice(0, max);
}

// Invisible bot check (Vercel BotID). The site loads /js/botid.js, which tags
// real browsers' requests to /api/contact. Fails open on errors: double opt-in
// still keeps bots off the list, so a BotID outage never blocks real people.
async function looksLikeBot(req) {
  try {
    const { checkBotId } = require("botid/server");
    const v = await checkBotId({ advancedOptions: { headers: req.headers } });
    return !!(v && v.isBot);
  } catch (e) {
    console.error("BotID check failed (allowing request):", e && e.message);
    return false;
  }
}

// Where confirm links point: the live site in production, otherwise the host
// that served this request (preview deployments, local testing).
function siteBase(req) {
  if (process.env.VERCEL_ENV === "production") return SITE;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  if (!host) return SITE;
  const proto = String(req.headers["x-forwarded-proto"] || (host.startsWith("localhost") ? "http" : "https"));
  return `${proto.split(",")[0]}://${host}`;
}

function contactNotify({ name, phone, email, message }) {
  const rows = [
    ["Name", name],
    ["Phone", phone || "—"],
    ["Email", email],
  ]
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 14px 6px 0;color:#64748b;font-size:13px;text-transform:uppercase;letter-spacing:.06em;vertical-align:top">${label}</td>` +
        `<td style="padding:6px 0;color:#0f172a;font-size:15px">${esc(value)}</td></tr>`
    )
    .join("");

  return {
    from: FROM,
    to: [TO_EMAIL],
    reply_to: [email],
    subject: `New website message from ${name}`,
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 4px">New message from your website</h2>` +
        `<p style="color:#64748b;margin:0 0 18px;font-size:14px">Someone filled out the contact form on faiellainsurance.com. Reply to this email to answer them directly.</p>` +
        `<table style="border-collapse:collapse">${rows}</table>` +
        `<p style="margin:18px 0 6px;color:#64748b;font-size:13px;text-transform:uppercase;letter-spacing:.06em">Message</p>` +
        `<p style="margin:0;padding:14px;background:#f8fafc;border-radius:8px;color:#0f172a;font-size:15px;line-height:1.6;white-space:pre-wrap">${esc(message)}</p>`
    ),
    text:
      `New message from faiellainsurance.com\n\n` +
      `Name: ${name}\nPhone: ${phone || "-"}\nEmail: ${email}\n\nMessage:\n${message}\n`,
  };
}

function contactConfirmation({ name, email }) {
  const first = name.split(" ")[0];
  return {
    from: FROM,
    to: [email],
    subject: "We received your message — Daniel Faiella Insurance",
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 12px">Thanks, ${esc(first)} — your message has been received.</h2>` +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:0 0 12px">Daniel will personally review it and reach out shortly — usually the same day.</p>` +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:0 0 18px">Need to talk sooner? Call or text <a href="tel:+17753155572" style="color:#0e2a47;font-weight:bold">${PHONE}</a>.</p>` +
        `<p style="color:#64748b;font-size:13px;line-height:1.5;margin:0">Daniel J. Faiella · Insurance Advisors · Carson City, Nevada<br>` +
        `This is an automated confirmation from an unmonitored address — please don't reply to it.</p>`
    ),
    text:
      `Thanks, ${first} — your message has been received.\n\n` +
      `Daniel will personally review it and reach out shortly — usually the same day.\n` +
      `Need to talk sooner? Call or text ${PHONE}.\n\n` +
      `Daniel J. Faiella · Insurance Advisors · Carson City, Nevada\n` +
      `This is an automated confirmation from an unmonitored address — please don't reply to it.`,
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  // No-JS <form> posts are urlencoded and expect a redirect, not JSON.
  const isFormPost = String(req.headers["content-type"] || "").includes("application/x-www-form-urlencoded");
  const done = (status, payload) => {
    if (isFormPost) {
      res.statusCode = 303;
      res.setHeader("Location", status === 200 ? THANKS_URL : "/contact");
      return res.end();
    }
    return res.status(status).json(payload);
  };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY is not set");
    return done(500, { error: "Email service is not configured. Please call or text " + PHONE + "." });
  }

  const body = req.body || {};

  // Honeypot: hidden field real visitors never fill. Pretend success for bots.
  if (field(body._honey, 200) || field(body.company, 200)) {
    return done(200, { ok: true });
  }

  const rawType = field(body.type, 20);
  const type = rawType === "newsletter" || rawType === "estate_score" ? rawType : "contact";
  const data = {
    name: field(body.name, 200),
    phone: field(body.phone, 50),
    email: field(body.email, 200),
    message: field(body.message, 5000),
    source: field(body.source, 40),
  };

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email);
  if (type === "estate_score" && !emailOk) {
    return done(400, { error: "Please enter a valid email address." });
  }
  if (!emailOk || (type === "contact" && !data.name)) {
    return done(400, { error: "Please provide your name and a valid email address." });
  }
  const result = type === "estate_score" ? estate.score(body.answers, body.noplan === true) : null;
  if (type === "estate_score" && !result) {
    return done(400, { error: "Please answer all 16 questions, then try again." });
  }

  // Both forms: flagged as a bot -> say so plainly, with a human fallback, in
  // case a real person was misjudged. A bot learns nothing it can use from this.
  if (await looksLikeBot(req)) {
    console.warn(`${type === "newsletter" ? "Newsletter signup" : type === "estate_score" ? "Estate score" : "Contact message"} blocked by BotID:`, data.email);
    return done(403, { error: "We couldn't verify your browser. Please refresh and try again, or call or text " + PHONE + "." });
  }

  if (type === "newsletter") {
    // Already on the list? Say "ok" and send nothing, so the form can't be
    // used to spam existing subscribers.
    if (await isSubscribed(data.email, apiKey)) {
      return done(200, { ok: true });
    }
    const ts = String(Date.now());
    const source = data.source;
    const link =
      `${siteBase(req)}/newsletter-confirm?e=${encodeURIComponent(data.email)}` +
      `&s=${encodeURIComponent(source)}&ts=${ts}&t=${confirmToken(data.email, ts, source, apiKey)}`;
    const r = await sendEmail(confirmRequestEmail({ email: data.email, link }), apiKey);
    if (!r.ok) {
      console.error("Resend confirm-request failed:", r.status, await r.text().catch(() => ""));
      return done(502, { error: "We couldn't sign you up right now. Please call or text " + PHONE + "." });
    }
    return done(200, { ok: true, confirm: true });
  }

  const send = (payload) => sendEmail(payload, apiKey);

  if (type === "estate_score") {
    const [toDaniel, toVisitor] = await Promise.all([
      send(estate.danielEmail(data, result)),
      send(estate.customerEmail(data, result)),
    ]);
    if (!toDaniel.ok) {
      console.error("Resend estate-score notification failed:", toDaniel.status, await toDaniel.text().catch(() => ""));
      return done(502, { error: "We couldn't send your results. Please call or text " + PHONE + "." });
    }
    // Daniel has it; say plainly if the visitor's own copy didn't go out.
    if (!toVisitor.ok) {
      console.error("Resend estate-score copy failed:", toVisitor.status, await toVisitor.text().catch(() => ""));
      return done(200, { ok: true, copy: false });
    }
    return done(200, { ok: true, copy: true });
  }

  const notify = await send(contactNotify(data));
  if (!notify.ok) {
    const detail = await notify.text().catch(() => "");
    console.error("Resend notification failed:", notify.status, detail);
    return done(502, { error: "We couldn't send your message. Please call or text " + PHONE + "." });
  }

  // Confirmation is best-effort: the submission already reached Daniel.
  const confirm = await send(contactConfirmation(data));
  if (!confirm.ok) {
    const detail = await confirm.text().catch(() => "");
    console.error("Resend confirmation failed:", confirm.status, detail);
  }

  return done(200, { ok: true });
};
