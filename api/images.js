// /api/images — hotel photos kept in Redis.
//   GET ?id=…          (public) the image, cached for a year (ids are never reused)
//   POST { dataUrl }   (admin)  store a jpeg/png/webp, returns { id, url }
//   DELETE ?id=…       (admin)  remove one
const crypto = require("crypto");
const { redis, key, body, send, requireAdmin, fail } = require("./_lib");

const ID = /^[a-f0-9]{24}$/;
const MAX_BYTES = 900 * 1024;
const TYPES = {
  "image/jpeg": b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": b => b.slice(0, 4).toString("hex") === "89504e47",
  "image/webp": b => b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP"
};

module.exports = async (req, res) => {
  try {
    const id = String(req.query.id || "");
    if (req.method === "GET") {
      if (!ID.test(id)) return send(res, 404, { error: "Not found" });
      const img = await (await redis()).hGetAll(key.image(id));
      if (!img.data) return send(res, 404, { error: "Not found" });
      res.setHeader("Content-Type", img.type);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.status(200).end(Buffer.from(img.data, "base64"));
    }
    if (!["POST", "DELETE"].includes(req.method)) return send(res, 405, { error: "Method not allowed" });
    if (!(await requireAdmin(req, res))) return;

    if (req.method === "DELETE") {
      if (!ID.test(id)) return send(res, 400, { error: "Invalid id." });
      await (await redis()).del(key.image(id));
      return send(res, 200, { ok: true });
    }
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(body(req).dataUrl || ""));
    if (!m) return send(res, 400, { error: "Upload a JPG, PNG or WebP image." });
    const bytes = Buffer.from(m[2], "base64");
    if (bytes.length > MAX_BYTES) return send(res, 413, { error: "Image is too large (max 900 KB after resizing)." });
    if (!TYPES[m[1]](bytes)) return send(res, 400, { error: "That file isn't a valid image." });
    const newId = crypto.randomBytes(12).toString("hex");
    await (await redis()).hSet(key.image(newId), { type: m[1], data: m[2] });
    send(res, 201, { ok: true, id: newId, url: `/api/images?id=${newId}` });
  } catch (e) { fail(res, e); }
};
