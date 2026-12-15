// GET /api/hotels — published hotels with the dates that are sold out, per room type.
const { redis, key, getHotels, todayISO, send, fail } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  try {
    const db = await redis(), today = todayISO();
    const hotels = (await Promise.all((await getHotels()).filter(h => h.published !== false).map(async h => {
      // `idx` is the room's real position: bookings refer to it even when other room types are hidden
      const shown = h.rooms.map((r, idx) => ({ r, idx })).filter(x => !x.r.hidden);
      if (!shown.length) return null;
      const rooms = await Promise.all(shown.map(async ({ r, idx }) => {
        const sold = await db.hGetAll(key.nights(h.id, idx));
        const { hidden, ...room } = r;
        return { ...room, idx, bookedDates: Object.keys(sold).filter(d => d >= today && +sold[d] >= r.left).sort() };
      }));
      // a night is closed for the whole hotel only when every room type is sold out
      const bookedDates = rooms[0].bookedDates.filter(d => rooms.every(r => r.bookedDates.includes(d)));
      const { published, ...pub } = h;
      return { ...pub, price: Math.min(...rooms.map(r => r.price)), images: (h.images || []).map(id => `/api/images?id=${id}`), rooms, bookedDates };
    }))).filter(Boolean);
    send(res, 200, { hotels });
  } catch (e) { fail(res, e); }
};
