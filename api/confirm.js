/**
 * Newsletter double opt-in, step 2.
 *
 * The /newsletter-confirm page POSTs the signed values from the confirm
 * email here when the visitor presses "Confirm". Only a POST counts, so
 * email security scanners that open every link can't confirm on their own.
 *
 * Valid + fresh token -> add to the Resend Audience, alert Daniel, send the
 * welcome email. Already subscribed -> just say ok (no duplicate emails).
 */

const {
  CONFIRM_TTL_MS,
  PHONE,
  addToAudience,
  confirmTokenValid,
  isSubscribed,
  newsletterNotify,
  newsletterWelcome,
  sendEmail,
} = require("./_newsletter");

function field(value, max) {
  return String(value || "").trim().slice(0, max);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY is not set");
    return res.status(500).json({ error: "Signup is temporarily unavailable. Please call or text " + PHONE + "." });
  }

  const body = req.body || {};
  const email = field(body.e, 200);
  const source = field(body.s, 40);
  const ts = field(body.ts, 20);
  const token = field(body.t, 64);

  const age = Date.now() - Number(ts);
  if (!email || !/^\d{10,16}$/.test(ts) || !confirmTokenValid(email, ts, source, token, apiKey)) {
    return res.status(400).json({ error: "This confirm link is incomplete. Please sign up again.", code: "invalid" });
  }
  if (!(age >= 0 && age <= CONFIRM_TTL_MS)) {
    return res.status(400).json({ error: "This confirm link has expired. Please sign up again.", code: "expired" });
  }

  if (await isSubscribed(email, apiKey)) {
    return res.status(200).json({ ok: true, already: true });
  }

  if (!(await addToAudience(email, apiKey))) {
    return res.status(502).json({ error: "We couldn't add you right now. Please try again, or call or text " + PHONE + "." });
  }

  // Both are best-effort: the subscriber is already on the list.
  const notify = await sendEmail(newsletterNotify({ email, source }), apiKey);
  if (!notify.ok) console.error("Resend notify failed:", notify.status, await notify.text().catch(() => ""));
  const welcome = await sendEmail(newsletterWelcome({ email }, apiKey), apiKey);
  if (!welcome.ok) console.error("Resend welcome failed:", welcome.status, await welcome.text().catch(() => ""));

  return res.status(200).json({ ok: true });
};
