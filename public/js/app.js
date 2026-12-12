(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = s => new Date(s + "T00:00:00");
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  let currency = "$", feePct = 10;
  const money = n => currency + n.toLocaleString();
  const today = parse(iso(new Date()));
  const nights = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);

  const store = {
    get: k => { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} }
  };
  const API = "/api";
  const api = async (path, opts) => {
    const r = await fetch(API + path, { headers: { "Content-Type": "application/json" }, ...opts });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Request failed");
    return data;
  };
  const esc = v => typeof v === "string" ? v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
    : Array.isArray(v) ? v.map(esc) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, esc(x)])) : v;

  const state = { q: "", type: "All", maxPrice: 400, guests: 1, inD: "", outD: "", hotel: null, room: 0, month: null, time: "14:00", guest: { name: "", email: "", phone: "" }, busy: false };

  const WA_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.6 5.95L0 24l6.33-1.66a11.86 11.86 0 0 0 5.73 1.46h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42zM12.07 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.76.99 1-3.66-.23-.38a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.44 9.89-9.9 9.89zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35z"/></svg>`;

  // ---------- backend-ready WhatsApp helper ----------

  // Values saved in /admin override the defaults in js/data.js
  let siteConfig = SITE_CONFIG;
  const getActiveWhatsappConfig = () => siteConfig;

  async function loadSettings() {
    try {
      const { settings } = await api("/settings");
      const d = SITE_CONFIG.content, c = settings.content || {};
      const content = { ...d, ...c };
      for (const g of ["seo", "hero", "popup", "footer"]) content[g] = { ...d[g], ...c[g] };
      siteConfig = { ...SITE_CONFIG, ...settings, socialLinks: { ...SITE_CONFIG.socialLinks, ...settings.socialLinks }, content };
    } catch (_) { /* keep defaults */ }
  }

  // Page text edited in /admin → Page content. Text is inserted as text, never as HTML.
  function applyContent() {
    const c = siteConfig.content || SITE_CONFIG.content;
    currency = c.currency || "$";
    feePct = typeof c.serviceFeePercent === "number" ? c.serviceFeePercent : 10;
    document.querySelectorAll("[data-c]").forEach(el => {
      const v = el.dataset.c.split(".").reduce((o, k) => o && o[k], c);
      if (typeof v === "string" && v) el.textContent = v;
    });
    if (c.trust && c.trust.length) $("#trust").innerHTML = c.trust.map(t => `<li>✓ ${esc(t)}</li>`).join("");
    document.title = c.seo.title;
    [["meta[name=description]", c.seo.description], ["meta[property='og:title']", c.seo.title], ["meta[property='og:description']", c.seo.description]]
      .forEach(([sel, v]) => { const m = $(sel); if (m && v) m.setAttribute("content", v); });
  }

  function triggerWhatsApp(hotel = null) {
    const cfg = getActiveWhatsappConfig();
    const rawPhone = (hotel && hotel.whatsapp) ? hotel.whatsapp : cfg.defaultWhatsapp;
    const phone = String(rawPhone).replace(/\D/g, "");

    const dateInfo = (state.inD && state.outD) ? ` from ${state.inD} to ${state.outD}` : "";
    const guestInfo = ` for ${state.guests} guest${state.guests > 1 ? "s" : ""}`;
    const un = t => String(t).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    const message = hotel
      ? `Hi Staybook! I'm interested in ${un(hotel.name)} (${un(hotel.city)}, ${money(hotel.price)}/night)${dateInfo}${guestInfo}. Is it available?`
      : `${cfg.defaultWhatsappMessage}${dateInfo}${dateInfo ? guestInfo : ""}`;

    // Log WhatsApp click event for your upcoming Admin Panel analytics / CRM
    const leadRecord = {
      id: "WA-" + Date.now(),
      channel: "whatsapp",
      clickedAt: new Date().toISOString(),
      hotelId: hotel ? hotel.id : null,
      hotelName: hotel ? hotel.name : "General Concierge",
      city: hotel ? hotel.city : null,
      targetPhone: phone,
      checkIn: state.inD || null,
      checkOut: state.outD || null,
      guests: state.guests,
      prefilledMessage: message
    };

    api("/leads", { method: "POST", keepalive: true, body: JSON.stringify({ hotelId: leadRecord.hotelId, hotelName: leadRecord.hotelName, checkIn: leadRecord.checkIn, checkOut: leadRecord.checkOut, guests: leadRecord.guests }) }).catch(() => {});
    window.dispatchEvent(new CustomEvent("staybook:whatsapp-click", { detail: leadRecord }));

    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  // ---------- availability ----------
  const bookedSet = h => new Set(h.bookedDates || h.booked.map(o => iso(addDays(today, o))));
  const roomView = (h, i) => h.rooms[i].bookedDates ? { ...h, bookedDates: h.rooms[i].bookedDates } : h;
  const rangeFree = (h, a, b) => {
    const set = bookedSet(h);
    for (let d = parse(a); d < parse(b); d = addDays(d, 1)) if (set.has(iso(d))) return false;
    return true;
  };
  const fitsGuests = h => h.rooms.some(r => r.guests >= state.guests);
  const hotelAvailable = h => !(state.inD && state.outD) || h.rooms.some((r, i) => r.guests >= state.guests && rangeFree(roomView(h, i), state.inD, state.outD));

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
      return `<article class="card" data-id="${h.id}">
        <button type="button" class="card-trigger" data-open="${h.id}">
          <div class="ph" ${h.images && h.images[0] ? "" : `role="img" aria-label="Photo placeholder for ${h.name}"`}>${tag}
            ${h.images && h.images[0] ? `<img src="${h.images[0]}" alt="${h.name}" loading="lazy">` : '<span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="1.5"/><path d="m21 16-5-5-8 8"/></svg></span>'}</div>
          <div class="row"><span>${h.name}</span><span>★ ${h.rating}</span></div>
          <div class="meta">${h.city} · ${h.type}</div>
        </button>
        <div class="card-footer">
          <span class="card-price">${money(h.price)} <span class="meta" style="font-weight:400">/ night</span></span>
          <button type="button" class="card-wa" data-wa-hotel="${h.id}" aria-label="Enquire about ${h.name} on WhatsApp" title="Chat on WhatsApp about ${h.name}">
            ${WA_ICON}
          </button>
        </div>
      </article>`;
    }).join("") : '<div class="empty">No stays match these filters. Try a higher price or fewer guests.</div>';
  }

  // ---------- detail dialog ----------
  const dlg = $("#detail");
  function openDetail(id) {
    state.hotel = HOTELS.find(h => h.id === id);
    if (state.inD && state.outD && !hotelAvailable(state.hotel)) { state.inD = state.outD = ""; syncInputs(); toast("Your dates aren't free at this stay — please pick new ones."); }
    state.room = Math.max(0, state.hotel.rooms.findIndex((r, i) => r.guests >= state.guests && (!(state.inD && state.outD) || rangeFree(roomView(state.hotel, i), state.inD, state.outD))));
    const base = state.inD ? parse(state.inD) : today;
    state.month = new Date(base.getFullYear(), base.getMonth(), 1);
    renderDetail();
    dlg.showModal();
  }

  function galleryHTML(h) {
    const imgs = (h.images || []).slice(0, 3);
    if (!imgs.length) return '<div class="gallery" aria-label="Photo placeholders"><div class="ph">Photo</div><div class="ph">Photo</div><div class="ph">Photo</div></div>';
    return `<div class="gallery g${imgs.length}" aria-label="Photos of ${h.name}">${imgs.map(u => `<div class="ph"><img src="${u}" alt="${h.name}"></div>`).join("")}</div>`;
  }

  function renderDetail() {
    const h = state.hotel;
    dlg.innerHTML = `
      <div class="d-head"><h2>${h.name}</h2><button class="btn" id="close">Close</button></div>
      <div class="d-body">
        <div>
          ${galleryHTML(h)}
          <p class="meta" style="margin-top:14px">★ ${h.rating} (${h.reviews} reviews) · ${h.city} · ${h.type}</p>
          <p style="margin:10px 0 0;line-height:1.55">${h.about}</p>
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
    $("#rooms").onchange = e => { state.room = +e.target.value;
      if (state.inD && state.outD && !rangeFree(roomView(state.hotel, state.room), state.inD, state.outD)) { state.inD = state.outD = ""; syncInputs(); toast("This room isn't free on those dates."); }
      renderPanel(); };
  }

  function calendarHTML() {
    const h = state.hotel, set = bookedSet(roomView(h, state.room)), m = state.month;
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
    const sub = n * r.price, fee = Math.round(sub * feePct / 100);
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
        ${feePct > 0 ? `<div><span>Service fee</span><span>${money(fee)}</span></div>` : ""}
        <div class="total"><span>Total</span><span>${money(sub + fee)}</span></div>
      </div>
      <div class="guest-form" ${n ? "" : "hidden"}>
        <label class="field">Full name<input id="gName" autocomplete="name" value="${esc(state.guest.name)}" placeholder="Your name"></label>
        <label class="field">Email<input id="gEmail" type="email" autocomplete="email" value="${esc(state.guest.email)}" placeholder="you@example.com"></label>
        <label class="field">Phone<input id="gPhone" type="tel" autocomplete="tel" value="${esc(state.guest.phone)}" placeholder="+91 98765 43210"></label>
      </div>
      <button class="btn primary" id="book" ${n ? "" : "disabled"}>${n ? "Reserve" : "Pick your dates"}</button>`;
    $("#prev").onclick = () => { state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1); renderPanel(); };
    $("#next").onclick = () => { state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1); renderPanel(); };
    $("#time").onchange = e => { state.time = e.target.value; };
    $("#cal").onclick = e => { const b = e.target.closest(".day"); if (b) pickDate(b.dataset.d); };
    [["gName", "name"], ["gEmail", "email"], ["gPhone", "phone"]].forEach(([id, k]) => { const el = $("#" + id); if (el) el.oninput = e => { state.guest[k] = e.target.value; }; });
    $("#book").onclick = confirmBooking;
  }

  function pickDate(s) {
    if (!state.inD || state.outD || s <= state.inD) { state.inD = s; state.outD = ""; }
    else if (!rangeFree(roomView(state.hotel, state.room), state.inD, s)) { state.inD = s; state.outD = ""; toast("Some of those nights are booked. Choose a new check-in."); }
    else state.outD = s;
    syncInputs(); renderPanel(); renderResults();
  }

  async function confirmBooking() {
    if (state.busy) return;
    const btn = $("#book"), r = state.hotel.rooms[state.room];
    state.busy = true; btn.disabled = true; btn.textContent = "Reserving…";
    try {
      const res = await api("/bookings", { method: "POST", body: JSON.stringify({
        hotelId: state.hotel.id, roomIndex: r.idx != null ? r.idx : state.room, checkIn: state.inD, checkOut: state.outD, guests: state.guests,
        arrivalTime: state.time, guestName: state.guest.name, guestEmail: state.guest.email, guestPhone: state.guest.phone }) });
      $("#panel").innerHTML = `<div class="ok" role="status"><strong>Reservation confirmed ✓</strong><br>Ref <b>${esc(res.id)}</b><br>${r.name} at ${state.hotel.name}<br>${state.inD} → ${state.outD} (${res.nights} night${res.nights > 1 ? "s" : ""}), arriving ${state.time}<br>Total ${money(res.total)} · pay at the property.</div>`;
      await loadHotels(); renderResults();
    } catch (err) {
      toast(err.message); btn.disabled = false; btn.textContent = "Reserve";
      if (/taken/.test(err.message)) { await loadHotels(); state.hotel = HOTELS.find(h => h.id === state.hotel.id); state.inD = state.outD = ""; syncInputs(); renderPanel(); renderResults(); }
    } finally { state.busy = false; }
  }

  // ---------- 5-second timed enquiry modal (admin panel ready) ----------
  const ENQUIRY_DISMISSED_KEY = "staybook_enquiry_dismissed";
  const enquiryDlg = $("#enquiryModal");

  function initEnquiryPopup() {
    if (!enquiryDlg) return;

    const destSelect = $("#enqDestination");
    HOTELS.forEach(h => {
      const opt = document.createElement("option");
      opt.value = `${h.name} (${h.city})`;
      opt.textContent = `${h.name} – ${h.city}`;
      destSelect.appendChild(opt);
    });
    $("#enqCheckIn").min = iso(today);
    const pop = siteConfig.content.popup;

    const closePopup = (remember = true) => {
      if (remember) store.set(ENQUIRY_DISMISSED_KEY, "1");
      if (enquiryDlg.open) enquiryDlg.close();
    };

    $("#closeEnquiry").onclick = () => closePopup(true);
    $("#dismissEnquiry").onclick = () => closePopup(true);
    enquiryDlg.addEventListener("click", e => { if (e.target === enquiryDlg) closePopup(true); });
    enquiryDlg.addEventListener("cancel", () => store.set(ENQUIRY_DISMISSED_KEY, "1"));

    $("#enquiryForm").onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const enquiryRecord = {
        id: "ENQ-" + Date.now(),
        status: "new",
        submittedAt: new Date().toISOString(),
        fullName: fd.get("fullName").trim(),
        email: fd.get("email").trim(),
        phone: fd.get("phone").trim(),
        destination: fd.get("destination"),
        checkIn: fd.get("checkIn") || null,
        guests: fd.get("guests"),
        message: fd.get("message").trim()
      };
      const form = e.target, sb = $("#submitEnquiry"); sb.disabled = true; sb.textContent = "Sending…";
      api("/enquiries", { method: "POST", body: JSON.stringify(enquiryRecord) })
        .then(() => { form.reset(); closePopup(true); toast(pop.success); })
        .catch(err => toast(err instanceof TypeError ? "Couldn't send — check your connection or message us on WhatsApp." : err.message))
        .finally(() => { sb.disabled = false; sb.textContent = "Send Enquiry"; });
    };

    if (pop.enabled !== false && !store.get(ENQUIRY_DISMISSED_KEY)) {
      setTimeout(() => {
        if (!enquiryDlg.open && !dlg.open && !store.get(ENQUIRY_DISMISSED_KEY)) {
          enquiryDlg.showModal();
        }
      }, (Number.isFinite(pop.delaySeconds) ? pop.delaySeconds : 5) * 1000);
    }
  }

function initSocialDock() {
    const cfg = getActiveWhatsappConfig();
    const links = cfg.socialLinks || {};
    document.querySelectorAll("[data-social]").forEach(el => {
      const key = el.dataset.social;
      if (links[key]) el.href = links[key]; else el.style.display = "none";
    });
  }

  // ---------- search bar & filters ----------
  const syncInputs = () => { $("#inDate").value = state.inD; $("#outDate").value = state.outD; };
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2600); }

  async function loadHotels() {
    try { const { hotels } = await api("/hotels"); HOTELS.splice(0, HOTELS.length, ...hotels.map(esc)); }
    catch (_) { /* offline / local file: keep bundled js/data.js */ }
  }
  async function init() {
    $("#results").setAttribute("aria-busy", "true");
    await Promise.all([loadHotels(), loadSettings()]);
    $("#results").removeAttribute("aria-busy");
    applyContent();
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
    // slider range follows the real prices, so a hotel edited in /admin never falls outside it
    const prices = HOTELS.map(h => h.price), lo = Math.floor(Math.min(...prices, 40) / 10) * 10, hi = Math.max(Math.ceil(Math.max(...prices, 40) / 10) * 10, lo + 10);
    Object.assign($("#price"), { min: lo, max: hi, value: hi });
    $("#price").setAttribute("aria-valuemin", lo); $("#price").setAttribute("aria-valuemax", hi);
    state.maxPrice = hi;
    $("#price").oninput = e => { state.maxPrice = +e.target.value; $("#priceOut").textContent = money(state.maxPrice); renderResults(); };
    $("#priceOut").textContent = money(hi);
    $("#searchForm").onsubmit = e => {
      e.preventDefault();
      state.q = $("#q").value; state.guests = +$("#guests").value;
      state.inD = $("#inDate").value; state.outD = $("#outDate").value;
      if (state.inD && state.outD && state.outD <= state.inD) { state.outD = ""; syncInputs(); toast("Check-out must be after check-in."); }
      renderResults();
    };

    // Card clicks: either open WhatsApp for that specific hotel OR open room detail modal
    $("#results").onclick = e => {
      const waBtn = e.target.closest("[data-wa-hotel]");
      if (waBtn) {
        const hotel = HOTELS.find(h => h.id === +waBtn.dataset.waHotel);
        if (hotel) triggerWhatsApp(hotel);
        return;
      }
      const openBtn = e.target.closest("[data-open]");
      if (openBtn) openDetail(+openBtn.dataset.open);
    };

    // Floating corner WhatsApp button
    const waFloat = $("#waFloatBtn");
    if (waFloat) waFloat.onclick = () => triggerWhatsApp(null);

    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    renderResults();
    initEnquiryPopup();
    initSocialDock();
  }
  init();
})();
