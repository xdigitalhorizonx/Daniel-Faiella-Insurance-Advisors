/**
 * Shared newsletter helpers for /api/contact (signup) and /api/confirm
 * (double opt-in). The leading underscore keeps Vercel from exposing this
 * file as its own endpoint.
 *
 * Flow: signup -> "confirm your email" message with a signed link ->
 * /newsletter-confirm page -> visitor presses the button -> /api/confirm
 * adds them to the Resend Audience, alerts Daniel and sends the welcome.
 * Bots that type strangers' addresses into the form never get anyone added.
 */

const crypto = require("crypto");

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const RESEND_AUDIENCES = "https://api.resend.com/audiences";
const AUDIENCE_ID = process.env.RESEND_AUDIENCE_ID || "6f12a47e-8aad-4e30-a28a-6dfab62ccabf";
const TO_EMAIL = process.env.CONTACT_TO_EMAIL || "daniel@faiellainsurance.com";
const FROM = "Daniel Faiella Insurance <noreply@faiellainsurance.com>";
const PHONE = "775-315-5572";
const SITE = "https://faiellainsurance.com";
// How long a confirm link stays valid.
const CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

const wrap = (inner) =>
  `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px">${inner}</div>`;

// Signed unsubscribe link so only the recipient can unsubscribe themselves.
// Must match api/unsubscribe.js.
function unsubToken(email, key) {
  return crypto.createHmac("sha256", key).update(email.toLowerCase()).digest("hex").slice(0, 32);
}

function unsubUrl(email, key) {
  return SITE + "/api/unsubscribe?e=" + encodeURIComponent(email) + "&t=" + unsubToken(email, key);
}

// Confirm token covers email + timestamp + source, so none can be swapped.
// The "confirm|" prefix keeps it from ever matching an unsubscribe token.
function confirmToken(email, ts, source, key) {
  return crypto
    .createHmac("sha256", key)
    .update(`confirm|${email.toLowerCase()}|${ts}|${source}`)
    .digest("hex")
    .slice(0, 32);
}

function confirmTokenValid(email, ts, source, token, key) {
  const expected = confirmToken(email, ts, source, key);
  return (
    typeof token === "string" &&
    token.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))
  );
}

function sendEmail(payload, apiKey) {
  return fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

// Returns true only when the address is already an active subscriber.
async function isSubscribed(email, apiKey) {
  try {
    const r = await fetch(`${RESEND_AUDIENCES}/${AUDIENCE_ID}/contacts/${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!r.ok) return false;
    const c = await r.json().catch(() => ({}));
    return !!c && !!c.email && c.unsubscribed === false;
  } catch (e) {
    console.error("Audience lookup crashed:", e);
    return false;
  }
}

// Store the subscriber in the Resend Audience (create, then un-unsubscribe in
// case they signed up before). Returns false if neither call worked.
async function addToAudience(email, apiKey) {
  const H = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  let ok = false;
  try {
    const create = await fetch(`${RESEND_AUDIENCES}/${AUDIENCE_ID}/contacts`, {
      method: "POST",
      headers: H,
      body: JSON.stringify({ email, unsubscribed: false }),
    });
    if (create.ok) ok = true;
    else console.error("Audience create failed:", create.status, await create.text().catch(() => ""));
    const update = await fetch(`${RESEND_AUDIENCES}/${AUDIENCE_ID}/contacts/${encodeURIComponent(email)}`, {
      method: "PATCH",
      headers: H,
      body: JSON.stringify({ unsubscribed: false }),
    });
    if (update.ok) ok = true;
    else console.error("Audience update failed:", update.status, await update.text().catch(() => ""));
  } catch (e) {
    console.error("Audience call crashed:", e);
  }
  return ok;
}

function confirmRequestEmail({ email, link }) {
  return {
    from: FROM,
    to: [email],
    subject: "Please confirm your subscription — Daniel Faiella's newsletter",
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 12px">One click to confirm.</h2>` +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:0 0 18px">Someone (hopefully you) asked to get Daniel Faiella's free monthly newsletter at this address. Press the button to confirm and you're in.</p>` +
        `<p style="margin:0 0 18px"><a href="${link}" style="display:inline-block;background:#14213d;color:#fbfaf6;font-weight:bold;font-size:15px;padding:13px 22px;border-radius:10px;text-decoration:none">Yes, sign me up</a></p>` +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:0 0 18px"><strong>Didn't ask for this?</strong> Just ignore this email. You won't be added and won't hear from us again.</p>` +
        `<p style="color:#64748b;font-size:13px;line-height:1.5;margin:0">Daniel J. Faiella · Insurance Advisors · Carson City, Nevada<br>` +
        `This link works for 7 days. This is an automated message from an unmonitored address — please don't reply to it.</p>`
    ),
    text:
      `One click to confirm.\n\n` +
      `Someone (hopefully you) asked to get Daniel Faiella's free monthly newsletter at this address. Open this link to confirm:\n${link}\n\n` +
      `Didn't ask for this? Just ignore this email. You won't be added and won't hear from us again.\n\n` +
      `Daniel J. Faiella · Insurance Advisors · Carson City, Nevada\n` +
      `This link works for 7 days.`,
  };
}

function newsletterNotify({ email, source }) {
  const via = source || "the homepage";
  return {
    from: FROM,
    to: [TO_EMAIL],
    reply_to: [email],
    subject: "New newsletter signup — faiellainsurance.com",
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 12px">New newsletter signup</h2>` +
        `<p style="color:#0f172a;font-size:15px;margin:0"><strong>${esc(email)}</strong> subscribed via ${esc(via)} and confirmed their email.</p>`
    ),
    text: `New newsletter signup on faiellainsurance.com: ${email} (via ${via}), email confirmed.`,
  };
}

function newsletterWelcome({ email }, apiKey) {
  const unsub = unsubUrl(email, apiKey);
  return {
    from: FROM,
    to: [email],
    subject: "You're opted in — Daniel's monthly newsletter",
    headers: {
      "List-Unsubscribe": `<${unsub}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    html: wrap(
      `<h2 style="color:#0e2a47;margin:0 0 12px">You're opted in — talk soon.</h2>` +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:0 0 12px">You've been added to Daniel's newsletter. It arrives <strong>once a month, on the 1st</strong> — one plain-English email with Medicare deadlines, long-term-care tips, and retirement-income moves for Northern Nevada families. No spam, ever.</p>` +
        `<p style="color:#0f172a;font-size:15px;line-height:1.6;margin:0 0 18px"><strong>Want out?</strong> <a href="${unsub}" style="color:#0e2a47;font-weight:bold">Unsubscribe with one click</a>, or email <a href="mailto:hello@faiellainsurance.com" style="color:#0e2a47">hello@faiellainsurance.com</a> and we'll remove you right away.</p>` +
        `<p style="color:#64748b;font-size:13px;line-height:1.5;margin:0">Daniel J. Faiella · Insurance Advisors · Carson City, Nevada<br>` +
        `This is an automated confirmation from an unmonitored address — please don't reply to it.</p>`
    ),
    text:
      `You're opted in — talk soon.\n\n` +
      `You've been added to Daniel's newsletter. It arrives once a month, on the 1st — one plain-English email with Medicare deadlines, long-term-care tips, and retirement-income moves for Northern Nevada families. No spam, ever.\n\n` +
      `Want out? Unsubscribe here: ${unsub}\n` +
      `Or email hello@faiellainsurance.com and we'll remove you right away.\n\n` +
      `Daniel J. Faiella · Insurance Advisors · Carson City, Nevada\n` +
      `This is an automated confirmation from an unmonitored address — please don't reply to it.`,
  };
}

module.exports = {
  AUDIENCE_ID,
  CONFIRM_TTL_MS,
  FROM,
  PHONE,
  SITE,
  TO_EMAIL,
  addToAudience,
  confirmRequestEmail,
  confirmToken,
  confirmTokenValid,
  esc,
  isSubscribed,
  newsletterNotify,
  newsletterWelcome,
  sendEmail,
  wrap,
};
