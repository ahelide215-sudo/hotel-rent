// /api/bookings | /api/enquiries | /api/leads
// POST (public) creates. GET (admin) lists. PATCH (admin) changes a booking/enquiry status.
const { insert, list, book, setStatus, getRecord, getHotels, getSettings, feePercent, todayISO, isoDate, eachNight, body, clean, send, limited, requireAdmin, fail } = require("./_lib");

const KINDS = ["enquiries", "bookings", "leads"];
const STATUSES = { bookings: ["confirmed", "cancelled", "completed"], enquiries: ["new", "contacted", "closed"] };
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const validPhone = v => v.replace(/\D/g, "").length >= 7;

async function updateStatus(kind, req, res) {
  const b = body(req), id = clean(b.id, 40);
  if (!STATUSES[kind] || !STATUSES[kind].includes(b.status)) return send(res, 400, { error: "Invalid status." });
  const row = await getRecord(kind, id);
  if (!row) return send(res, 404, { error: "Record not found." });
  let options;
  if (kind === "bookings") {
    const hotel = (await getHotels()).find(h => h.id === row.hotel_id), room = hotel && hotel.rooms[row.room_index];
    options = { capacity: room ? room.left : 0, nights: eachNight(row.check_in, row.check_out), room: { hotelId: row.hotel_id, roomIndex: row.room_index } };
  }
  const result = await setStatus(kind, id, b.status, options);
  if (result === "full") return send(res, 409, { error: "Those dates are now sold out." });
  send(res, 200, { ok: true });
}

async function createEnquiry(b, res) {
  const row = { status: "new", full_name: clean(b.fullName, 80), email: clean(b.email, 120), phone: clean(b.phone, 25), destination: clean(b.destination, 120), check_in: isoDate(b.checkIn) ? b.checkIn : null, guests: clean(b.guests, 10), message: clean(b.message, 1000) };
  if (!row.full_name || !validEmail(row.email) || !validPhone(row.phone) || !row.message)
    return send(res, 400, { error: "Please fill in name, a valid email, phone and message." });
  send(res, 201, { ok: true, id: (await insert("enquiries", row)).id });
}

async function createLead(b, res) {
  const hotel = (await getHotels()).find(h => h.id === +b.hotelId);
  const row = { channel: "whatsapp", hotel_id: hotel ? hotel.id : null, hotel_name: hotel ? hotel.name : "General Concierge", check_in: isoDate(b.checkIn) ? b.checkIn : null, check_out: isoDate(b.checkOut) ? b.checkOut : null, guests: Math.min(50, Math.max(1, Math.floor(+b.guests || 1))) };
  send(res, 201, { ok: true, id: (await insert("leads", row)).id });
}

// Price, capacity and availability are all decided here, never taken from the browser.
async function createBooking(b, res) {
  const found = (await getHotels()).find(h => h.id === +b.hotelId);
  const hotel = found && found.published !== false ? found : null; // unpublished hotels can't be booked
  const roomIndex = Number(b.roomIndex);
  const room = hotel && Number.isInteger(roomIndex) && hotel.rooms[roomIndex];
  if (!room || room.hidden || !isoDate(b.checkIn) || !isoDate(b.checkOut)) return send(res, 400, { error: "Invalid booking details." });
  const today = todayISO();
  if (b.checkIn < today || b.checkOut <= b.checkIn) return send(res, 400, { error: "Choose valid dates." });
  const n = (Date.parse(b.checkOut) - Date.parse(b.checkIn)) / 864e5;
  if (n > 30) return send(res, 400, { error: "Online bookings are limited to 30 nights. Please contact us for longer stays." });
  if (Date.parse(b.checkIn) - Date.parse(today) > 540 * 864e5) return send(res, 400, { error: "Bookings open up to 18 months ahead." });
  const guests = Math.max(1, Math.floor(+b.guests || 1));
  if (guests > room.guests) return send(res, 400, { error: `This room fits up to ${room.guests} guests.` });
  const guest = { name: clean(b.guestName, 80), email: clean(b.guestEmail, 120), phone: clean(b.guestPhone, 25) };
  if (!guest.name || !validEmail(guest.email) || !validPhone(guest.phone))
    return send(res, 400, { error: "Please enter your name, a valid email and phone." });

  const sub = n * room.price, total = sub + Math.round(sub * feePercent(await getSettings()) / 100);
  const saved = await book({ status: "confirmed", hotel_id: hotel.id, hotel_name: hotel.name, room_index: roomIndex, room_name: room.name, check_in: b.checkIn, check_out: b.checkOut, arrival_time: clean(b.arrivalTime, 5), guests, guest_name: guest.name, guest_email: guest.email, guest_phone: guest.phone, nights: n, total }, room.left, eachNight(b.checkIn, b.checkOut));
  if (!saved) return send(res, 409, { error: "Sorry, those dates were just taken. Please pick different dates." });
  send(res, 201, { ok: true, id: saved.id, total, nights: n });
}

module.exports = async (req, res) => {
  const kind = req.query.kind;
  if (!KINDS.includes(kind)) return send(res, 404, { error: "Not found" });
  try {
    if (req.method === "GET" || req.method === "PATCH") {
      if (!(await requireAdmin(req, res))) return;
      if (req.method === "PATCH") return await updateStatus(kind, req, res);
      return send(res, 200, { items: await list(kind), statuses: STATUSES[kind] || [] });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
    if (await limited(req, kind, kind === "leads" ? 30 : 5)) return send(res, 429, { error: "Too many requests. Please wait a moment." });
    const create = { enquiries: createEnquiry, leads: createLead, bookings: createBooking }[kind];
    await create(body(req), res);
  } catch (e) { fail(res, e); }
};
