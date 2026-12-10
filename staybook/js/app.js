(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = s => new Date(s + "T00:00:00");
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const money = n => "$" + n.toLocaleString();
  const today = parse(iso(new Date()));
  const nights = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);

  const state = { q: "", type: "All", maxPrice: 400, guests: 1, inD: "", outD: "", hotel: null, room: 0, month: null, time: "14:00" };

  // ---------- availability ----------
  const bookedSet = h => new Set(h.booked.map(o => iso(addDays(today, o))));
  const rangeFree = (h, a, b) => {
    const set = bookedSet(h);
    for (let d = parse(a); d < parse(b); d = addDays(d, 1)) if (set.has(iso(d))) return false;
    return true;
  };
  const fitsGuests = h => h.rooms.some(r => r.guests >= state.guests);
  const hotelAvailable = h => !(state.inD && state.outD) || rangeFree(h, state.inD, state.outD);

  // ---------- results ----------
  function renderResults() {
    const q = state.q.trim().toLowerCase();
    const list = HOTELS.filter(h =>
      (!q || (h.name + h.city).toLowerCase().includes(q)) &&
      (state.type === "All" || h.type === state.type) &&
      h.price <= state.maxPrice && fitsGuests(h));
    $("#count").textContent = `${list.length} stay${list.length === 1 ? "" : "s"} found`;
    $("#results").innerHTML = list.length ? list.map(h => {
      const ok = hotelAvailable(h);
      const low = Math.min(...h.rooms.map(r => r.left));
      const tag = !ok ? '<span class="tag full">Not available</span>' : low <= 2 ? `<span class="tag low">Only ${low} left</span>` : "";
      return `<button class="card" data-id="${h.id}">
        <div class="ph" role="img" aria-label="Photo placeholder for ${h.name}">${tag}
          <span><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="1.5"/><path d="m21 16-5-5-8 8"/></svg></span></div>
        <div class="row"><span>${h.name}</span><span>★ ${h.rating}</span></div>
        <div class="meta">${h.city} · ${h.type}</div>
        <div class="row"><span>${money(h.price)} <span class="meta" style="font-weight:400">/ night</span></span></div>
      </button>`;
    }).join("") : '<div class="empty">No stays match these filters. Try a higher price or fewer guests.</div>';
  }

  // ---------- detail dialog ----------
  const dlg = $("#detail");
  function openDetail(id) {
    state.hotel = HOTELS.find(h => h.id === id);
    state.room = Math.max(0, state.hotel.rooms.findIndex(r => r.guests >= state.guests));
    const base = state.inD ? parse(state.inD) : today;
    state.month = new Date(base.getFullYear(), base.getMonth(), 1);
    renderDetail();
    dlg.showModal();
  }

  function renderDetail() {
    const h = state.hotel;
    dlg.innerHTML = `
      <div class="d-head"><h2>${h.name}</h2><button class="btn" id="close">Close</button></div>
      <div class="d-body">
        <div>
          <div class="gallery" aria-label="Photo placeholders"><div class="ph">Photo</div><div class="ph">Photo</div><div class="ph">Photo</div></div>
          <p class="meta" style="margin-top:12px">★ ${h.rating} (${h.reviews} reviews) · ${h.city} · ${h.type}</p>
          <p>${h.about}</p>
          <ul class="chipline">${h.amenities.map(a => `<li>${a}</li>`).join("")}</ul>
          <h3>Room details</h3>
          <div id="rooms"></div>
        </div>
        <aside class="panel" id="panel"></aside>
      </div>`;
    $("#close").onclick = () => dlg.close();
    renderRooms(); renderPanel();
  }

  function renderRooms() {
    $("#rooms").innerHTML = state.hotel.rooms.map((r, i) => {
      const off = r.guests < state.guests;
      return `<label class="room ${off ? "off" : ""}">
        <input type="radio" name="room" value="${i}" ${i === state.room ? "checked" : ""} ${off ? "disabled" : ""}>
        <span><strong>${r.name}</strong><br><span class="meta">${r.beds} · ${r.size} m² · up to ${r.guests} guest${r.guests > 1 ? "s" : ""}<br>
        ${off ? `Too small for ${state.guests} guests` : `${r.left} room${r.left > 1 ? "s" : ""} left`}</span></span>
        <strong>${money(r.price)}</strong></label>`;
    }).join("");
    $("#rooms").onchange = e => { state.room = +e.target.value; renderPanel(); };
  }

  function calendarHTML() {
    const h = state.hotel, set = bookedSet(h), m = state.month;
    const first = m.getDay(), days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    let html = ["S", "M", "T", "W", "T", "F", "S"].map(d => `<span class="dow">${d}</span>`).join("") + "<span></span>".repeat(first);
    for (let n = 1; n <= days; n++) {
      const d = new Date(m.getFullYear(), m.getMonth(), n), s = iso(d);
      const past = d < today, booked = set.has(s);
      const edge = s === state.inD || s === state.outD;
      const inside = state.inD && state.outD && s > state.inD && s < state.outD;
      html += `<button class="day ${booked ? "booked" : ""} ${edge ? "edge" : inside ? "in" : ""}" data-d="${s}" ${past || booked ? "disabled" : ""}
        aria-label="${d.toDateString()}${booked ? ", fully booked" : ""}" ${edge ? 'aria-pressed="true"' : ""}>${n}</button>`;
    }
    return html;
  }

  function renderPanel() {
    const h = state.hotel, r = h.rooms[state.room], n = state.inD && state.outD ? nights(state.inD, state.outD) : 0;
    const sub = n * r.price, fee = Math.round(sub * 0.1);
    const times = ["12:00", "14:00", "16:00", "18:00", "20:00", "22:00"];
    $("#panel").innerHTML = `
      <div class="cal-head"><button id="prev" aria-label="Previous month">‹</button>
        <strong>${state.month.toLocaleString("en", { month: "long", year: "numeric" })}</strong>
        <button id="next" aria-label="Next month">›</button></div>
      <div class="cal" id="cal">${calendarHTML()}</div>
      <div class="legend"><span>Selected</span><span style="text-decoration:line-through">Booked</span></div>
      <label class="field">Check-in time
        <select id="time">${times.map(t => `<option ${t === state.time ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="sum">
        <div><span>${money(r.price)} × ${n} night${n === 1 ? "" : "s"}</span><span>${money(sub)}</span></div>
        <div><span>Service fee</span><span>${money(fee)}</span></div>
        <div class="total"><span>Total</span><span>${money(sub + fee)}</span></div>
      </div>
      <button class="btn primary" id="book" ${n ? "" : "disabled"}>${n ? "Reserve" : "Pick your dates"}</button>`;
    $("#prev").onclick = () => { state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1); renderPanel(); };
    $("#next").onclick = () => { state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1); renderPanel(); };
    $("#time").onchange = e => { state.time = e.target.value; };
    $("#cal").onclick = e => { const b = e.target.closest(".day"); if (b) pickDate(b.dataset.d); };
    $("#book").onclick = confirmBooking;
  }

  function pickDate(s) {
    if (!state.inD || state.outD || s <= state.inD) { state.inD = s; state.outD = ""; }
    else if (!rangeFree(state.hotel, state.inD, s)) { state.inD = s; state.outD = ""; toast("Some of those nights are booked. Choose a new check-in."); }
    else state.outD = s;
    syncInputs(); renderPanel();
  }

  function confirmBooking() {
    const r = state.hotel.rooms[state.room];
    $("#panel").insertAdjacentHTML("afterbegin",
      `<div class="ok" role="status"><strong>Reserved</strong><br>${r.name} at ${state.hotel.name}, ${state.inD} to ${state.outD}, arriving ${state.time}.</div>`);
    $("#book").disabled = true; $("#book").textContent = "Reserved";
  }

  // ---------- search bar & filters ----------
  const syncInputs = () => { $("#inDate").value = state.inD; $("#outDate").value = state.outD; };
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2600); }

  function init() {
    $("#guests").innerHTML = [1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n} guest${n > 1 ? "s" : ""}</option>`).join("");
    $("#inDate").min = $("#outDate").min = iso(today);
    const types = ["All", ...new Set(HOTELS.map(h => h.type))];
    $("#types").innerHTML = types.map(t => `<button class="chip" aria-pressed="${t === "All"}" data-t="${t}">${t}</button>`).join("");
    $("#types").onclick = e => {
      const b = e.target.closest(".chip"); if (!b) return;
      state.type = b.dataset.t;
      document.querySelectorAll(".chip").forEach(c => c.setAttribute("aria-pressed", c === b));
      renderResults();
    };
    $("#price").oninput = e => { state.maxPrice = +e.target.value; $("#priceOut").textContent = "$" + state.maxPrice; renderResults(); };
    $("#priceOut").textContent = "$400";
    $("#searchForm").onsubmit = e => {
      e.preventDefault();
      state.q = $("#q").value; state.guests = +$("#guests").value;
      state.inD = $("#inDate").value; state.outD = $("#outDate").value;
      if (state.inD && state.outD && state.outD <= state.inD) { state.outD = ""; syncInputs(); toast("Check-out must be after check-in."); }
      renderResults();
    };
    $("#results").onclick = e => { const c = e.target.closest(".card"); if (c) openDetail(+c.dataset.id); };
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    renderResults();
  }
  init();
})();
