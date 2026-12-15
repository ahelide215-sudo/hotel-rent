// Shared helpers: Redis storage, validation, admin auth and rate limiting.
const crypto = require("crypto");
const { createClient } = require("redis");
const { HOTELS: SEED } = require("./_hotels");

const redisUrl = () => process.env.REDIS_URL || process.env.KV_URL;

// One connection per warm serverless instance.
let connecting = null;
function redis() {
  if (!redisUrl()) return Promise.reject(new Error("REDIS_URL is not set"));
  if (!connecting) {
    const client = createClient({
      url: redisUrl(),
      disableOfflineQueue: true,
      socket: { connectTimeout: 5000, reconnectStrategy: n => (n > 3 ? new Error("Redis unreachable") : n * 200) }
    });
    client.on("error", e => console.error("redis:", e.message));
    client.on("end", () => { connecting = null; });
    connecting = client.connect().then(() => client).catch(e => { connecting = null; throw e; });
  }
  return connecting;
}

const PREFIX = "staybook:";
const key = {
  record: (kind, id) => `${PREFIX}${kind}:${id}`,
  index: kind => `${PREFIX}${kind}:index`,
  nights: (hotelId, roomIndex) => `${PREFIX}nights:${hotelId}:${roomIndex}`, // hash: date -> rooms sold
  settings: `${PREFIX}settings`,
  hotels: `${PREFIX}hotels`, // { rev, nextId, hotels } — edited from /admin; falls back to _hotels.js until first save
  image: id => `${PREFIX}img:${id}`
};

const newRecord = (kind, data) => ({
  id: kind.slice(0, 3).toUpperCase() + "-" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString("hex").toUpperCase(),
  created_at: new Date().toISOString(),
  ...data
});

async function insert(kind, data) {
  const db = await redis(), row = newRecord(kind, data);
  await db.multi()
    .set(key.record(kind, row.id), JSON.stringify(row))
    .zAdd(key.index(kind), { score: Date.now(), value: row.id })
    .exec();
  return row;
}

// Newest first.
async function list(kind, limit = 500) {
  const db = await redis();
  const ids = await db.zRange(key.index(kind), 0, limit - 1, { REV: true });
  if (!ids.length) return [];
  return (await db.mGet(ids.map(id => key.record(kind, id)))).filter(Boolean).map(s => JSON.parse(s));
}

// Checks availability and saves the booking in one atomic step, so two guests can't take the last room.
const BOOK = `
for i = 4, #ARGV do
  if tonumber(redis.call('HGET', KEYS[1], ARGV[i]) or '0') >= tonumber(ARGV[1]) then return 0 end
end
for i = 4, #ARGV do redis.call('HINCRBY', KEYS[1], ARGV[i], 1) end
redis.call('SET', KEYS[2], ARGV[2])
redis.call('ZADD', KEYS[3], ARGV[3], cjson.decode(ARGV[2]).id)
return 1`;

async function book(data, capacity, nights) {
  const db = await redis(), row = newRecord("bookings", data);
  const ok = await db.eval(BOOK, {
    keys: [key.nights(row.hotel_id, row.room_index), key.record("bookings", row.id), key.index("bookings")],
    arguments: [String(capacity), JSON.stringify(row), String(Date.now()), ...nights]
  });
  return ok === 1 ? row : null;
}

// Changes a status; cancelling releases the nights, re-confirming takes them again (if still free).
const STATUS = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 'missing' end
local row = cjson.decode(raw)
if KEYS[2] then
  local was = row.status == 'cancelled'
  local will = ARGV[1] == 'cancelled'
  if was and not will then
    for i = 3, #ARGV do
      if tonumber(redis.call('HGET', KEYS[2], ARGV[i]) or '0') >= tonumber(ARGV[2]) then return 'full' end
    end
    for i = 3, #ARGV do redis.call('HINCRBY', KEYS[2], ARGV[i], 1) end
  elseif will and not was then
    for i = 3, #ARGV do redis.call('HINCRBY', KEYS[2], ARGV[i], -1) end
  end
end
row.status = ARGV[1]
redis.call('SET', KEYS[1], cjson.encode(row))
return 'ok'`;

async function setStatus(kind, id, status, { capacity = 0, nights = [], room } = {}) {
  const db = await redis();
  const keys = [key.record(kind, id)];
  if (room) keys.push(key.nights(room.hotelId, room.roomIndex));
  return db.eval(STATUS, { keys, arguments: [status, String(capacity), ...nights] });
}

async function getRecord(kind, id) {
  const raw = await (await redis()).get(key.record(kind, id));
  return raw ? JSON.parse(raw) : null;
}

async function getSettings() {
  const raw = await (await redis()).get(key.settings);
  return raw ? JSON.parse(raw) : {};
}
const saveSettings = async s => (await redis()).set(key.settings, JSON.stringify(s));

// ---------- hotel catalog (editable in /admin) ----------
// Until the first save in /admin the built-in hotels from _hotels.js are used.
async function getCatalog() {
  const raw = await (await redis()).get(key.hotels);
  if (raw) return JSON.parse(raw);
  const legacy = (await getSettings()).hotelWhatsapp || {};
  const hotels = SEED.map(h => ({ ...h, whatsapp: legacy[h.id] || h.whatsapp, published: true, images: [] }));
  return { rev: 0, nextId: Math.max(0, ...hotels.map(h => h.id)) + 1, hotels };
}
const getHotels = async () => (await getCatalog()).hotels;

// Compare-and-set on `rev`, so two admins can't silently overwrite each other.
const CAS = `
local cur = redis.call('GET', KEYS[1])
local rev = 0
if cur then rev = cjson.decode(cur).rev end
if rev ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;
async function saveCatalog(prevRev, nextId, hotels) {
  const next = { rev: prevRev + 1, nextId, hotels };
  const ok = await (await redis()).eval(CAS, { keys: [key.hotels], arguments: [String(prevRev), JSON.stringify(next)] });
  return ok === 1 ? next : null;
}

const DEFAULT_FEE_PERCENT = 10;
const feePercent = settings => {
  const v = settings && settings.content && settings.content.serviceFeePercent;
  return typeof v === "number" && v >= 0 && v <= 50 ? v : DEFAULT_FEE_PERCENT;
};

// ---------- dates (hotels are in India, so "today" is India time) ----------
const todayISO = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isoDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00Z")) && addDays(s, 0) === s;
const eachNight = (a, b) => { const out = []; for (let d = a; d < b; d = addDays(d, 1)) out.push(d); return out; };

// ---------- requests ----------
const body = req => {
  try { const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body; return b && typeof b === "object" ? b : {}; }
  catch (_) { return {}; } // malformed JSON
};
const clean = (v, max = 500) => String(v == null ? "" : v).replace(/[<>]/g, "").trim().slice(0, max);
const send = (res, code, data) => { res.status(code).setHeader("Cache-Control", "no-store"); res.json(data); };

const ip = req => String(req.headers["x-forwarded-for"] || "anon").split(",")[0].trim();
const hash = s => crypto.createHash("sha256").update(s).digest();

// Fixed-window counter shared by all serverless instances.
async function limited(req, bucket, max, windowSec = 60) {
  const db = await redis(), k = `${PREFIX}rate:${bucket}:${hash(ip(req)).toString("hex").slice(0, 24)}`;
  const [, count] = await db.multi().set(k, "0", { NX: true, EX: windowSec }).incr(k).exec();
  return Number(count) > max;
}

// Returns true if the request is an authenticated admin; otherwise it has already replied.
async function requireAdmin(req, res) {
  const expId = process.env.ADMIN_ID, expPass = process.env.ADMIN_PASSWORD;
  const failKey = `${PREFIX}rate:adminfail:${hash(ip(req)).toString("hex").slice(0, 24)}`;
  const db = await redis();
  if (Number(await db.get(failKey)) >= 10) { send(res, 429, { error: "Too many attempts. Try again in 15 minutes." }); return false; }
  const idOk = !!expId && crypto.timingSafeEqual(hash(expId), hash(String(req.headers["x-admin-id"] || "")));
  const passOk = !!expPass && crypto.timingSafeEqual(hash(expPass), hash(String(req.headers["x-admin-password"] || "")));
  const ok = idOk && passOk;
  if (!ok) {
    await db.multi().set(failKey, "0", { NX: true, EX: 900 }).incr(failKey).exec();
    send(res, 401, { error: "Unauthorized" });
  }
  return ok;
}

const fail = (res, e) => {
  console.error(e);
  send(res, 503, { error: "Service temporarily unavailable. Please try again or chat with us on WhatsApp." });
};

module.exports = { redis, key, insert, list, book, setStatus, getRecord, getSettings, saveSettings, getCatalog, getHotels, saveCatalog, feePercent, todayISO, isoDate, eachNight, body, clean, send, limited, requireAdmin, fail };
