// /api/catalog — admin only. Hotels, rooms and photos shown on the site.
//   GET                          -> { rev, hotels, types }      (includes unpublished hotels)
//   PUT    { rev, hotel }        -> add (no id) or update one hotel
//   PUT    { rev, order: [ids] } -> change the order hotels appear in
//   DELETE { rev, id }           -> remove a hotel that has never been booked
// `rev` must match the stored revision, otherwise 409 (someone else saved first).
const { redis, key, list, getCatalog, saveCatalog, body, clean, send, requireAdmin, fail } = require("./_lib");

const IMG_ID = /^[a-f0-9]{24}$/;
const digits = v => clean(v, 25).replace(/\D/g, "");
const int = (v, min, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : null; };

class Invalid extends Error {}
const need = (cond, msg) => { if (!cond) throw new Invalid(msg); };

function cleanRoom(r, n) {
  r = r && typeof r === "object" ? r : {};
  const room = {
    name: clean(r.name, 60), beds: clean(r.beds, 60),
    size: int(r.size, 1, 500), guests: int(r.guests, 1, 20),
    price: int(r.price, 1, 1e6), left: int(r.left, 1, 500)
  };
  need(room.name, `Room ${n}: give the room a name.`);
  need(room.size, `${room.name}: size must be 1–500 m².`);
  need(room.guests, `${room.name}: max guests must be 1–20.`);
  need(room.price, `${room.name}: price must be a whole number above 0.`);
  need(room.left, `${room.name}: number of rooms must be 1–500.`);
  if (r.hidden === true) room.hidden = true;
  return room;
}

function cleanHotel(b, prev) {
  b = b && typeof b === "object" ? b : {};
  const h = {
    name: clean(b.name, 80), city: clean(b.city, 60), type: clean(b.type, 30),
    rating: Math.round(Math.min(5, Math.max(0, Number(b.rating) || 0)) * 10) / 10,
    reviews: int(b.reviews || 0, 0, 1e6) || 0,
    whatsapp: digits(b.whatsapp),
    about: clean(b.about, 600),
    amenities: (Array.isArray(b.amenities) ? b.amenities : []).map(a => clean(a, 30)).filter((a, i, all) => a && all.findIndex(x => x.toLowerCase() === a.toLowerCase()) === i).slice(0, 12),
    images: (Array.isArray(b.images) ? b.images : []).filter(id => IMG_ID.test(id)).slice(0, 6),
    published: b.published !== false
  };
  need(h.name, "Hotel name is required.");
  need(h.city, "City is required.");
  need(h.type, "Property type is required (e.g. Boutique).");
  need(!h.whatsapp || /^\d{8,15}$/.test(h.whatsapp), "WhatsApp number needs 8–15 digits, with country code.");

  const rooms = Array.isArray(b.rooms) ? b.rooms : [];
  need(rooms.length >= 1 && rooms.length <= 12, "Add between 1 and 12 room types.");
  // Bookings point at rooms by position, so room types can be hidden but never removed or reordered.
  if (prev) need(rooms.length >= prev.rooms.length, "Room types that already exist can be hidden, but not removed.");
  h.rooms = rooms.map((r, i) => cleanRoom(r, i + 1));
  const visible = h.rooms.filter(r => !r.hidden);
  need(!h.published || visible.length, "A published hotel needs at least one visible room type.");
  h.price = Math.min(...(visible.length ? visible : h.rooms).map(r => r.price)); // "from" price shown on the card
  h.booked = [];
  return h;
}

const dropImages = async ids => { if (ids.length) await (await redis()).del(ids.map(key.image)); };

module.exports = async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const cat = await getCatalog();
    if (req.method === "GET") {
      const types = [...new Set(cat.hotels.map(h => h.type))].sort();
      return send(res, 200, { rev: cat.rev, hotels: cat.hotels, types });
    }
    if (!["PUT", "DELETE"].includes(req.method)) return send(res, 405, { error: "Method not allowed" });

    const b = body(req);
    if (Number(b.rev) !== cat.rev) return send(res, 409, { error: "Hotels were changed somewhere else. Reload this page to get the latest, then try again." });
    let hotels = cat.hotels.slice(), nextId = cat.nextId, removedImages = [], saved = null;

    if (req.method === "DELETE") {
      const id = Number(b.id), hotel = hotels.find(h => h.id === id);
      if (!hotel) return send(res, 404, { error: "Hotel not found." });
      if ((await list("bookings", 5000)).some(x => x.hotel_id === id))
        return send(res, 409, { error: "This hotel has bookings, so it can't be deleted. Untick “Published” to take it off the site instead." });
      hotels = hotels.filter(h => h.id !== id);
      removedImages = hotel.images || [];
    } else if (Array.isArray(b.order)) {
      const ids = b.order.map(Number);
      need(ids.length === hotels.length && hotels.every(h => ids.includes(h.id)), "Invalid order.");
      hotels = ids.map(id => hotels.find(h => h.id === id));
    } else {
      const prev = b.hotel && b.hotel.id != null ? hotels.find(h => h.id === Number(b.hotel.id)) : null;
      need(!(b.hotel && b.hotel.id != null) || prev, "Hotel not found.");
      saved = { id: prev ? prev.id : nextId, ...cleanHotel(b.hotel, prev) };
      if (prev) { hotels[hotels.indexOf(prev)] = saved; removedImages = (prev.images || []).filter(i => !saved.images.includes(i)); }
      else { hotels.push(saved); nextId++; }
    }

    const next = await saveCatalog(cat.rev, nextId, hotels);
    if (!next) return send(res, 409, { error: "Hotels were changed somewhere else. Reload this page to get the latest, then try again." });
    await dropImages(removedImages);
    send(res, 200, { ok: true, rev: next.rev, hotel: saved, hotels: next.hotels });
  } catch (e) {
    if (e instanceof Invalid) return send(res, 400, { error: e.message });
    fail(res, e);
  }
};
