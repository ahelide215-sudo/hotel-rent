// GET /api/settings (public) — WhatsApp, social links and the editable page text.
// PUT (admin) saves whichever sections are sent: contact fields, socialLinks and/or content.
const { getSettings, saveSettings, body, clean, send, requireAdmin, fail } = require("./_lib");

const phone = v => clean(v, 25).replace(/\D/g, "");
const validPhone = v => /^\d{8,15}$/.test(v);

class Invalid extends Error {}

// Blank fields are dropped so the site falls back to its built-in default text.
function cleanContent(c) {
  c = c && typeof c === "object" ? c : {};
  const out = {};
  const text = (group, field, max) => {
    const v = clean(group ? c[group] && c[group][field] : c[field], max);
    if (v) (group ? (out[group] = out[group] || {}) : out)[field] = v;
  };
  text(null, "brandName", 40); text(null, "currency", 4);
  text("seo", "title", 90); text("seo", "description", 200);
  text("hero", "title", 120); text("hero", "subtitle", 240);
  text("popup", "badge", 30); text("popup", "title", 90); text("popup", "intro", 300); text("popup", "success", 120);
  text("footer", "tagline", 100); text("footer", "note", 160);

  const trust = (Array.isArray(c.trust) ? c.trust : []).map(t => clean(t, 40)).filter(Boolean).slice(0, 6);
  if (trust.length) out.trust = trust;

  if (c.serviceFeePercent !== "" && c.serviceFeePercent != null) {
    const fee = Number(c.serviceFeePercent);
    if (!Number.isFinite(fee) || fee < 0 || fee > 50) throw new Invalid("Service fee must be a number from 0 to 50.");
    out.serviceFeePercent = Math.round(fee * 100) / 100;
  }
  const p = c.popup || {};
  if (typeof p.enabled === "boolean") (out.popup = out.popup || {}).enabled = p.enabled;
  if (p.delaySeconds !== "" && p.delaySeconds != null) {
    const d = Number(p.delaySeconds);
    if (!Number.isInteger(d) || d < 0 || d > 120) throw new Invalid("Popup delay must be a whole number of seconds, 0–120.");
    (out.popup = out.popup || {}).delaySeconds = d;
  }
  return out;
}

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") return send(res, 200, { settings: await getSettings() });
    if (req.method !== "PUT") return send(res, 405, { error: "Method not allowed" });
    if (!(await requireAdmin(req, res))) return;

    const b = body(req), out = { ...(await getSettings()) };
    if ("defaultWhatsapp" in b) {
      if (clean(b.defaultWhatsapp)) {
        out.defaultWhatsapp = phone(b.defaultWhatsapp);
        if (!validPhone(out.defaultWhatsapp)) return send(res, 400, { error: "Default WhatsApp number needs 8–15 digits, with country code." });
      } else delete out.defaultWhatsapp;
    }
    if ("defaultWhatsappMessage" in b) {
      if (clean(b.defaultWhatsappMessage)) out.defaultWhatsappMessage = clean(b.defaultWhatsappMessage, 300);
      else delete out.defaultWhatsappMessage;
    }
    if ("socialLinks" in b) {
      const links = {};
      for (const name of ["facebook", "instagram", "youtube"]) {
        const v = clean(b.socialLinks && b.socialLinks[name], 200);
        if (v && !/^https:\/\/\S+$/.test(v)) return send(res, 400, { error: `The ${name} link must start with https://` });
        links[name] = v; // blank = hide that icon on the site
      }
      out.socialLinks = links;
    }
    if ("content" in b) out.content = cleanContent(b.content);
    await saveSettings(out);
    send(res, 200, { ok: true, settings: out });
  } catch (e) {
    if (e instanceof Invalid) return send(res, 400, { error: e.message });
    fail(res, e);
  }
};
