(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const store = {
    get: k => { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} },
    del: k => { try { sessionStorage.removeItem(k); } catch (_) {} }
  };

  const DEF = SITE_CONFIG.content;
  const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10); // hotels are in India
  const fmtDate = s => s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
  const fmtTime = s => s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

  let KEY = store.get("sb_admin_key") || "", UID = store.get("sb_admin_id") || "";
  const S = { tab: "overview", authed: false, cat: null, settings: {}, lists: {}, statuses: {}, form: null, edit: null, baseImages: [], dirty: false, f: { q: "", status: "" } };

  const cur = () => (S.settings.content && S.settings.content.currency) || DEF.currency;
  const money = n => cur() + Number(n || 0).toLocaleString("en-IN");

  // ---------- plumbing ----------
  async function api(path, opts = {}) {
    const r = await fetch("/api/" + path, {
      ...opts,
      body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body,
      headers: { "Content-Type": "application/json", "x-admin-id": UID, "x-admin-password": KEY }
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && S.authed) signOut("Your session ended. Please sign in again.");
    if (!r.ok) throw Object.assign(new Error(d.error || "Request failed"), { status: r.status });
    return d;
  }
  let toastTimer;
  function toast(msg, bad) {
    const t = $("#toast"); t.textContent = msg; t.classList.toggle("bad", !!bad); t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), bad ? 5000 : 2600);
  }
  const fail = e => toast(e instanceof TypeError ? "Couldn't reach the server. Check your connection." : e.message, true);

  const setPath = (obj, path, v) => {
    const keys = path.split(".");
    keys.slice(0, -1).reduce((o, k) => (o[k] == null || typeof o[k] !== "object" ? (o[k] = {}) : o[k]), obj)[keys[keys.length - 1]] = v;
  };
  const getPath = (obj, path) => path.split(".").reduce((o, k) => o && o[k], obj);

  // ---------- sign in / out ----------
  async function boot() {
    const [cat, set] = await Promise.all([api("catalog"), api("settings")]);
    S.cat = cat; S.settings = set.settings || {};
    S.authed = true;
    $("#login").hidden = true; $("#app").hidden = false;
    api("enquiries").then(d => { S.lists.enquiries = d.items; S.statuses.enquiries = d.statuses; nav(); }).catch(() => {});
    show(S.tab);
  }
  function signOut(msg) {
    S.authed = false; KEY = ""; UID = ""; store.del("sb_admin_key"); store.del("sb_admin_id");
    $("#app").hidden = true; $("#login").hidden = false; $("#keyIn").value = ""; $("#idIn").value = "";
    $("#loginErr").textContent = msg || "";
  }
  $("#loginForm").onsubmit = async e => {
    e.preventDefault();
    const btn = $("#loginBtn"); btn.disabled = true; btn.textContent = "Signing in…"; $("#loginErr").textContent = "";
    UID = $("#idIn").value.trim(); KEY = $("#keyIn").value;
    try { await boot(); store.set("sb_admin_key", KEY); store.set("sb_admin_id", UID); }
    catch (err) { $("#loginErr").textContent = err.status === 401 ? "Wrong admin ID or password." : err.status === 429 ? err.message : err instanceof TypeError ? "Couldn't reach the server." : err.message; KEY = ""; UID = ""; }
    finally { btn.disabled = false; btn.textContent = "Sign in"; }
  };
  $("#signOut").onclick = () => leave() && signOut();

  // ---------- navigation ----------
  const ICON = {
    overview: '<path d="M3 12 12 3l9 9"/><path d="M5 10v10h14V10"/>',
    hotels: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 10h4a1 1 0 0 1 1 1v10"/><path d="M8 8h3M8 12h3M8 16h3M2 21h20"/>',
    content: '<path d="M4 6h16M4 12h10M4 18h14"/>',
    contact: '<path d="M21 12a8 8 0 0 1-11.8 7L3 21l2-6.1A8 8 0 1 1 21 12z"/>',
    bookings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    enquiries: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    leads: '<path d="M7 17 17 7M8 7h9v9"/>'
  };
  const TABS = [
    ["Dashboard"], ["overview", "Overview"],
    ["Site content"], ["hotels", "Hotels & rooms"], ["content", "Page text"], ["contact", "WhatsApp & social"],
    ["Guests"], ["bookings", "Bookings"], ["enquiries", "Enquiries"], ["leads", "WhatsApp clicks"]
  ];
  function nav() {
    const newEnq = (S.lists.enquiries || []).filter(x => x.status === "new").length;
    $("#nav").innerHTML = TABS.map(([k, label]) => label
      ? `<button type="button" data-tab="${k}" ${k === S.tab ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${label}${k === "enquiries" && newEnq ? `<span class="n">${newEnq}</span>` : ""}</button>`
      : `<div class="sec">${k}</div>`).join("");
  }
  $("#nav").onclick = e => { const b = e.target.closest("[data-tab]"); if (b && leave()) show(b.dataset.tab); };
  const leave = () => !S.dirty || confirm("You have unsaved changes. Leave without saving?") && !(S.dirty = false);
  window.addEventListener("beforeunload", e => { if (S.dirty) { e.preventDefault(); e.returnValue = ""; } });

  const VIEWS = { overview: vOverview, hotels: vHotels, content: vContent, contact: vContact, bookings: vTable, enquiries: vTable, leads: vTable };
  async function show(tab, keep) {
    S.tab = tab; if (!keep) { S.edit = null; S.form = null; S.f = { q: "", status: "" }; }
    nav();
    const view = $("#view"); view.innerHTML = '<p class="mut">Loading…</p>';
    window.scrollTo(0, 0);
    try { const html = await VIEWS[tab](tab); if (S.tab === tab) { view.innerHTML = html; AFTER[tab] && AFTER[tab](); } }
    catch (e) { view.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  const AFTER = {};
  const head = (title, sub, actions = "") => `<div class="head"><h1>${title}</h1><div class="grow"></div>${actions}${sub ? `<p class="sub">${sub}</p>` : ""}</div>`;

  async function list(kind, force) {
    if (S.lists[kind] && !force) return S.lists[kind];
    const d = await api(kind); S.lists[kind] = d.items; S.statuses[kind] = d.statuses; return d.items;
  }

  // ---------- overview ----------
  async function vOverview() {
    const [bookings, enquiries, leads] = await Promise.all(["bookings", "enquiries", "leads"].map(k => list(k, true)));
    nav();
    const t = today(), live = S.cat.hotels.filter(h => h.published !== false).length;
    const upcoming = bookings.filter(b => b.status === "confirmed" && b.check_in >= t).sort((a, b) => a.check_in.localeCompare(b.check_in));
    const revenue = bookings.filter(b => b.status !== "cancelled").reduce((s, b) => s + (b.total || 0), 0);
    const fresh = enquiries.filter(e => e.status === "new");
    const week = leads.filter(l => Date.now() - Date.parse(l.created_at) < 7 * 864e5).length;
    const stat = (label, v) => `<div class="stat"><span>${label}</span><b>${v}</b></div>`;
    return head("Overview", "What's happening on your site.") + `
      <div class="quick">
        <button class="btn primary" data-go="hotels" data-new>+ Add a hotel</button>
        <button class="btn" data-go="content">Edit page text</button>
        <button class="btn" data-go="contact">WhatsApp & social</button>
      </div>
      <div class="stats">
        ${stat("Hotels live on site", `${live}<small class="mut"> / ${S.cat.hotels.length}</small>`)}
        ${stat("Upcoming bookings", upcoming.length)}
        ${stat("Booked value (excl. cancelled)", money(revenue))}
        ${stat("New enquiries", fresh.length)}
        ${stat("WhatsApp clicks, 7 days", week)}
      </div>
      <div class="two">
        <section class="panel-s"><h2>Arriving soon <button class="btn sm" data-go="bookings">All bookings</button></h2>
          ${upcoming.length ? `<ul class="mini">${upcoming.slice(0, 6).map(b => `<li><span><b>${esc(b.guest_name)}</b><br><span class="mut">${esc(b.hotel_name)} · ${esc(b.room_name)}</span></span><span style="text-align:right">${fmtDate(b.check_in)}<br><span class="mut">${b.nights} night${b.nights > 1 ? "s" : ""}</span></span></li>`).join("")}</ul>` : '<p class="mut">No upcoming bookings yet.</p>'}
        </section>
        <section class="panel-s"><h2>New enquiries <button class="btn sm" data-go="enquiries">All enquiries</button></h2>
          ${fresh.length ? `<ul class="mini">${fresh.slice(0, 6).map(x => `<li><span><b>${esc(x.full_name)}</b><br><span class="mut">${esc((x.message || "").slice(0, 70))}${(x.message || "").length > 70 ? "…" : ""}</span></span><span class="mut">${fmtTime(x.created_at).split(",")[0]}</span></li>`).join("")}</ul>` : '<p class="mut">Nothing waiting. 🎉</p>'}
        </section>
      </div>`;
  }

  // ---------- hotels ----------
  const initial = h => esc((h.name || "?").trim().charAt(0).toUpperCase());
  async function vHotels() {
    if (S.edit) return vEditor();
    const hs = S.cat.hotels;
    return head("Hotels & rooms", "What guests see on the site. Changes go live as soon as you save.", '<button class="btn primary" data-act="newHotel">+ Add hotel</button>') +
      (S.cat.rev === 0 ? '<div class="banner"><b>These are the sample hotels that came with the site.</b> Edit them, add your own, or untick “Published” on the ones you don\'t need. Your first save moves them into the database.</div>' : "") +
      `<div class="hl">${hs.map((h, i) => {
        const rooms = h.rooms.length, hidden = h.rooms.filter(r => r.hidden).length, off = h.published === false;
        return `<div class="hrow ${off ? "off" : ""}">
          <div class="hthumb">${h.images && h.images[0] ? `<img src="/api/images?id=${esc(h.images[0])}" alt="">` : initial(h)}</div>
          <div class="hinfo"><strong>${esc(h.name)}</strong>${off ? '<span class="pill warn">Hidden</span>' : '<span class="pill ok">Live</span>'}
            <div class="mut">${esc(h.city)} · ${esc(h.type)} · from ${money(h.price)}/night · ${rooms} room type${rooms > 1 ? "s" : ""}${hidden ? ` (${hidden} hidden)` : ""}</div></div>
          <div class="hact">
            <button class="btn sm" data-act="up" data-id="${h.id}" ${i ? "" : "disabled"} aria-label="Move up">↑</button>
            <button class="btn sm" data-act="down" data-id="${h.id}" ${i < hs.length - 1 ? "" : "disabled"} aria-label="Move down">↓</button>
            <button class="btn sm primary" data-act="edit" data-id="${h.id}">Edit</button>
          </div></div>`;
      }).join("")}</div>`;
  }

  const blankHotel = () => ({ name: "", city: "", type: "", rating: 4.5, reviews: 0, whatsapp: "", about: "", amenities: [], images: [], published: true, rooms: [blankRoom()] });
  const blankRoom = () => ({ name: "", beds: "", size: 20, guests: 2, price: 100, left: 1, _new: true });
  function openEditor(h) {
    S.edit = h; S.form = h; S.baseImages = [...(h.images || [])]; S.dirty = false; S.uploaded = [];
    show("hotels", true);
  }

  const fld = (label, path, o = {}) => `<label class="f">${label}<input data-p="${path}" type="${o.type || "text"}" value="${esc(getPath(S.form, path))}" ${["min", "max", "step", "maxlength", "placeholder", "list"].filter(k => o[k] != null).map(k => `${k}="${esc(o[k])}"`).join(" ")} ${o.req ? "required" : ""}>${o.hint ? `<small>${o.hint}</small>` : ""}</label>`;
  const COMMON = ["Wi-Fi", "Breakfast", "Pool", "Gym", "Spa", "Parking", "Air conditioning", "Airport shuttle", "Sea view", "Mountain view", "Lake view", "Fireplace", "Courtyard", "Restaurant", "Pet friendly"];

  function vEditor() {
    const h = S.edit, isNew = h.id == null;
    const types = (S.cat.hotels.map(x => x.type)).filter((t, i, a) => a.indexOf(t) === i);
    return `<div class="head"><button class="btn sm" data-act="back">← All hotels</button><h1>${isNew ? "New hotel" : esc(h.name || "Edit hotel")}</h1><div class="grow"></div>
        <label class="sw"><input type="checkbox" data-p="published" ${h.published !== false ? "checked" : ""}> Published on site</label>
        <button class="btn primary" data-act="save">Save hotel</button></div>
      <datalist id="types">${types.map(t => `<option value="${esc(t)}">`).join("")}</datalist>
      <datalist id="amenOpts">${COMMON.map(a => `<option value="${a}">`).join("")}</datalist>
      <section class="panel-s"><h2>Basics</h2>
        <div class="grid2">
          ${fld("Hotel name *", "name", { req: 1, maxlength: 80 })}
          ${fld("City *", "city", { req: 1, maxlength: 60 })}
          ${fld("Property type *", "type", { req: 1, list: "types", maxlength: 30, hint: "Each type becomes a filter button on the site, e.g. Boutique, Heritage, Budget." })}
          ${fld("WhatsApp number for this hotel", "whatsapp", { hint: "Country code, no “+”. Leave blank to use your main number.", placeholder: "e.g. 919876543210" })}
          ${fld("Rating (0–5)", "rating", { type: "number", min: 0, max: 5, step: 0.1 })}
          ${fld("Number of reviews", "reviews", { type: "number", min: 0 })}
        </div>
        <label class="f">About<textarea data-p="about" rows="3" maxlength="600" placeholder="A sentence or two about the property">${esc(h.about)}</textarea></label>
      </section>
      <section class="panel-s"><h2>Photos</h2><p class="lead">The first photo is the cover on the hotel card; the detail view shows the first three. Up to 6 — large images are resized automatically to keep the site fast.</p>
        <div id="photos">${photosHTML()}</div><p class="hint" id="photoMsg"></p></section>
      <section class="panel-s"><h2>Amenities</h2>
        <div class="tags" id="amen">${amenHTML()}</div>
        <label class="f" style="margin:0"><input id="amenIn" list="amenOpts" placeholder="Type an amenity and press Enter" maxlength="30"></label></section>
      <section class="panel-s"><h2>Room types <button class="btn sm" data-act="addRoom" type="button">+ Add room type</button></h2>
        <p class="lead">Prices are per night. “Rooms of this type” is how many you have in total — that's how availability is worked out. The card's “from” price is the cheapest visible room.</p>
        <div id="rooms">${roomsHTML()}</div>
        <p class="hint">Rooms that already exist can be hidden but not deleted, so existing bookings stay correct.</p></section>
      <div class="savebar">${!isNew ? '<button class="btn danger" data-act="del" type="button">Delete hotel</button><div class="grow"></div>' : ""}<button class="btn" data-act="back">Cancel</button><button class="btn primary" data-act="save">Save hotel</button></div>`;
  }
  const photosHTML = () => {
    const imgs = S.edit.images;
    return `<div class="thumbs">${imgs.map((id, i) => `<figure class="th"><img src="/api/images?id=${esc(id)}" alt=""><figcaption>${i ? "" : "Cover"}</figcaption>
      <div class="th-a">${i ? `<button type="button" data-act="cover" data-i="${i}" title="Make cover" aria-label="Make cover">★</button>` : ""}<button type="button" data-act="rmImg" data-i="${i}" title="Remove" aria-label="Remove photo">✕</button></div></figure>`).join("")}
      ${imgs.length < 6 ? '<label class="th add">＋ Add photos<input type="file" id="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label>' : ""}</div>`;
  };
  const amenHTML = () => S.edit.amenities.map((a, i) => `<span class="tg">${esc(a)}<button type="button" data-act="rmAmen" data-i="${i}" aria-label="Remove ${esc(a)}">✕</button></span>`).join("");
  const roomsHTML = () => S.edit.rooms.map((r, i) => `<div class="room-ed ${r.hidden ? "off" : ""}">
      <div class="re-head"><strong>Room type ${i + 1}</strong><div class="grow"></div>
        <label class="sw"><input type="checkbox" data-p="rooms.${i}.hidden" data-inv ${r.hidden ? "" : "checked"}> Show on site</label>
        ${r._new ? `<button type="button" class="btn sm danger" data-act="rmRoom" data-i="${i}">Remove</button>` : ""}</div>
      <div class="grid3">
        ${fld("Name *", `rooms.${i}.name`, { maxlength: 60, placeholder: "e.g. Sea-view suite" })}
        ${fld("Beds", `rooms.${i}.beds`, { maxlength: 60, placeholder: "e.g. 1 king bed" })}
        ${fld("Size (m²)", `rooms.${i}.size`, { type: "number", min: 1 })}
        ${fld("Max guests", `rooms.${i}.guests`, { type: "number", min: 1, max: 20 })}
        ${fld(`Price per night (${esc(cur())})`, `rooms.${i}.price`, { type: "number", min: 1 })}
        ${fld("Rooms of this type", `rooms.${i}.left`, { type: "number", min: 1 })}
      </div></div>`).join("");

  async function saveHotel() {
    const h = S.edit;
    if (!h.name.trim() || !h.city.trim() || !h.type.trim()) return toast("Please fill in name, city and property type.", true);
    const payload = { ...h, rooms: h.rooms.map(({ _new, ...r }) => r) };
    document.querySelectorAll("[data-act=save]").forEach(b => { b.disabled = true; });
    try {
      const d = await api("catalog", { method: "PUT", body: { rev: S.cat.rev, hotel: payload } });
      S.cat = { ...S.cat, rev: d.rev, hotels: d.hotels };
      S.dirty = false; S.uploaded = [];
      toast("Saved — it's live on the site ✓");
      S.edit = null; S.form = null; show("hotels");
    } catch (e) { fail(e); document.querySelectorAll("[data-act=save]").forEach(b => { b.disabled = false; }); }
  }
  async function deleteHotel() {
    const h = S.edit;
    if (!confirm(`Delete “${h.name}” permanently? This can't be undone.\n\n(To just take it off the site, untick “Published” instead.)`)) return;
    try {
      const d = await api("catalog", { method: "DELETE", body: { rev: S.cat.rev, id: h.id } });
      S.cat = { ...S.cat, rev: d.rev, hotels: d.hotels }; S.dirty = false; S.edit = null; S.form = null;
      toast("Hotel deleted."); show("hotels");
    } catch (e) { fail(e); }
  }
  async function reorder(id, dir) {
    const ids = S.cat.hotels.map(h => h.id), i = ids.indexOf(id), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      const d = await api("catalog", { method: "PUT", body: { rev: S.cat.rev, order: ids } });
      S.cat = { ...S.cat, rev: d.rev, hotels: d.hotels }; show("hotels");
    } catch (e) { fail(e); }
  }

  async function shrink(file) {
    const bmp = await createImageBitmap(file), sc = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    let q = 0.8, url = c.toDataURL("image/jpeg", q);
    while (url.length * 0.75 > 850 * 1024 && q > 0.4) { q -= 0.1; url = c.toDataURL("image/jpeg", q); }
    return url;
  }
  async function uploadPhotos(files) {
    const msg = $("#photoMsg"); let n = 0;
    for (const f of files) {
      if (S.edit.images.length >= 6) { msg.textContent = "Maximum 6 photos."; break; }
      msg.textContent = `Uploading ${++n} of ${files.length}…`;
      try {
        const d = await api("images", { method: "POST", body: { dataUrl: await shrink(f) } });
        S.edit.images.push(d.id); S.uploaded.push(d.id); S.dirty = true; $("#photos").innerHTML = photosHTML();
      } catch (e) { msg.textContent = ""; return fail(new Error(`${f.name}: ${e.message}`)); }
    }
    msg.textContent = "Photos are saved with the hotel — press “Save hotel” to publish them.";
  }
  async function discardEdit() {
    if (!leave()) return;
    // photos uploaded during this edit but never saved would otherwise sit in the database unused
    for (const id of (S.uploaded || []).filter(i => !S.baseImages.includes(i))) api("images?id=" + id, { method: "DELETE" }).catch(() => {});
    S.edit = null; S.form = null; show("hotels");
  }

  AFTER.hotels = () => {
    const file = $("#file"); if (file) file.onchange = e => { uploadPhotos([...e.target.files]); e.target.value = ""; };
    const a = $("#amenIn"); if (a) a.onkeydown = e => {
      if (e.key !== "Enter" && e.key !== ",") return;
      e.preventDefault(); const v = a.value.replace(/,/g, "").trim();
      if (v && !S.edit.amenities.some(x => x.toLowerCase() === v.toLowerCase()) && S.edit.amenities.length < 12) { S.edit.amenities.push(v); S.dirty = true; $("#amen").innerHTML = amenHTML(); }
      a.value = "";
    };
  };

  // ---------- page text ----------
  const deep = (d, s) => { const o = Array.isArray(d) ? [...d] : { ...d }; for (const k in s || {}) o[k] = s[k] && typeof s[k] === "object" && !Array.isArray(s[k]) ? deep(d[k] || {}, s[k]) : s[k]; return o; };
  async function vContent() {
    if (!S.form || S.form._kind !== "content") { S.form = deep(clone(DEF), S.settings.content || {}); S.form._kind = "content"; S.dirty = false; }
    const f = S.form, g = n => `<button type="button" class="btn sm" data-act="resetGroup" data-g="${n}">↺ Reset to default</button>`;
    return head("Page text", "Edit the words on your site. Reset puts the original text back.", '<a class="btn" href="/" target="_blank" rel="noopener">Open site ↗</a>') + `
      <section class="panel-s"><h2>Hero banner ${g("hero")}</h2><p class="lead">The big heading at the top of the home page.</p>
        ${fld("Heading", "hero.title", { maxlength: 120 })}
        <label class="f">Sub-heading<textarea data-p="hero.subtitle" rows="2" maxlength="240">${esc(f.hero.subtitle)}</textarea></label>
        <div class="f">Highlights under the heading <small>Short selling points, shown as ticks (up to 6)</small></div>
        <div id="trust">${trustHTML()}</div>
        <div class="f" style="margin-top:14px">Preview</div>
        <div class="hero-strip pv"><div><h1 id="pvT"></h1><p class="subtitle" id="pvS"></p><ul class="trust" id="pvL"></ul></div></div></section>
      <section class="panel-s"><h2>Enquiry pop-up ${g("popup")}</h2><p class="lead">The “Need help planning your stay?” form that opens on its own.</p>
        <div class="grid2" style="align-items:end"><label class="sw" style="margin-bottom:14px"><input type="checkbox" data-p="popup.enabled" ${f.popup.enabled !== false ? "checked" : ""}> Show the pop-up automatically</label>
          ${fld("Show after (seconds)", "popup.delaySeconds", { type: "number", min: 0, max: 120 })}</div>
        <div class="grid2">${fld("Small label", "popup.badge", { maxlength: 30 })}${fld("Heading", "popup.title", { maxlength: 90 })}</div>
        <label class="f">Intro text<textarea data-p="popup.intro" rows="2" maxlength="300">${esc(f.popup.intro)}</textarea></label>
        ${fld("Message after sending", "popup.success", { maxlength: 120 })}</section>
      <section class="panel-s"><h2>Footer ${g("footer")}</h2>
        <div class="grid2">${fld("Tagline", "footer.tagline", { maxlength: 100 })}${fld("Copyright line", "footer.note", { maxlength: 160, hint: "“© year” is added in front automatically." })}</div></section>
      <section class="panel-s"><h2>Brand, prices & search results ${g("brand")}</h2>
        <div class="grid3">${fld("Brand name", "brandName", { maxlength: 40, hint: "Header and footer" })}${fld("Currency symbol", "currency", { maxlength: 4, hint: "$, ₹, €…" })}
          ${fld("Service fee (%)", "serviceFeePercent", { type: "number", min: 0, max: 50, step: 0.5, hint: "Added to every booking. 0 hides it." })}</div>
        ${fld("Browser tab / Google title", "seo.title", { maxlength: 90 })}
        <label class="f">Google description<textarea data-p="seo.description" rows="2" maxlength="200">${esc(f.seo.description)}</textarea>
          <small>Search engines may show the original text for a while after you change this.</small></label></section>
      <div class="savebar"><button class="btn primary" data-act="saveContent">Save page text</button></div>`;
  }
  const trustHTML = () => {
    const t = S.form.trust;
    return t.map((x, i) => `<div style="display:flex;gap:8px;margin-bottom:8px"><label class="f" style="flex:1;margin:0"><input data-p="trust.${i}" value="${esc(x)}" maxlength="40" aria-label="Highlight ${i + 1}"></label><button type="button" class="btn sm" data-act="rmTrust" data-i="${i}" aria-label="Remove highlight">✕</button></div>`).join("")
      + (t.length < 6 ? '<button type="button" class="btn sm" data-act="addTrust">+ Add highlight</button>' : "");
  };
  function preview() {
    if (!$("#pvT")) return;
    $("#pvT").textContent = S.form.hero.title || DEF.hero.title; $("#pvS").textContent = S.form.hero.subtitle || DEF.hero.subtitle;
    $("#pvL").innerHTML = S.form.trust.filter(Boolean).map(t => `<li>✓ ${esc(t)}</li>`).join("");
  }
  AFTER.content = preview;
  async function saveContent() {
    const c = clone(S.form); delete c._kind; c.trust = c.trust.map(t => t.trim()).filter(Boolean);
    c.serviceFeePercent = c.serviceFeePercent === "" ? "" : Number(c.serviceFeePercent);
    try {
      const d = await api("settings", { method: "PUT", body: { content: c } });
      S.settings = d.settings; S.dirty = false; S.form = null; toast("Saved — your site now shows the new text ✓"); show("content");
    } catch (e) { fail(e); }
  }
  const GROUPS = { hero: ["hero", "trust"], popup: ["popup"], footer: ["footer"], brand: ["brandName", "currency", "serviceFeePercent", "seo"] };

  // ---------- whatsapp & social ----------
  async function vContact() {
    if (!S.form || S.form._kind !== "contact") {
      const s = S.settings, l = s.socialLinks || {}, d = SITE_CONFIG;
      S.form = { _kind: "contact", defaultWhatsapp: s.defaultWhatsapp || d.defaultWhatsapp, defaultWhatsappMessage: s.defaultWhatsappMessage || d.defaultWhatsappMessage,
        socialLinks: Object.fromEntries(["facebook", "instagram", "youtube"].map(n => [n, n in l ? l[n] : d.socialLinks[n]])) };
      S.dirty = false;
    }
    return head("WhatsApp & social", "Where the site's chat button and social icons send people.") + `
      <section class="panel-s"><h2>WhatsApp</h2><p class="lead">Used by the round button in the corner. Each hotel can have its own number under Hotels & rooms.</p>
        ${fld("Main WhatsApp number", "defaultWhatsapp", { hint: "Country code first, digits only — e.g. 919876543210", placeholder: "919876543210" })}
        <label class="f">First message guests send<textarea data-p="defaultWhatsappMessage" rows="2" maxlength="300">${esc(S.form.defaultWhatsappMessage)}</textarea></label></section>
      <section class="panel-s"><h2>Social links</h2><p class="lead">The icons on the left of the page. Clear a box to hide that icon.</p>
        <div class="grid3">${["facebook", "instagram", "youtube"].map(n => fld(n[0].toUpperCase() + n.slice(1), "socialLinks." + n, { type: "url", placeholder: "https://…" })).join("")}</div></section>
      <div class="savebar"><button class="btn primary" data-act="saveContact">Save</button></div>`;
  }
  async function saveContact() {
    const { _kind, ...b } = S.form;
    try { const d = await api("settings", { method: "PUT", body: b }); S.settings = d.settings; S.dirty = false; toast("Saved ✓"); }
    catch (e) { fail(e); }
  }

  // ---------- bookings / enquiries / leads ----------
  const contact = (email, phone) => `<span class="mut">${email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : ""}${email && phone ? "<br>" : ""}${phone ? `<a href="tel:${esc(String(phone).replace(/[^\d+]/g, ""))}">${esc(phone)}</a>` : ""}</span>`;
  const COLS = {
    bookings: { title: "Bookings", sub: "Cancelling a booking frees its dates on the site.", cols: [
      ["Ref", r => `<code>${esc(r.id)}</code>`],
      ["Guest", r => `<b>${esc(r.guest_name)}</b><br>${contact(r.guest_email, r.guest_phone)}`],
      ["Stay", r => `${esc(r.hotel_name)}<br><span class="mut">${esc(r.room_name)}<br>${fmtDate(r.check_in)} → ${fmtDate(r.check_out)} · ${r.nights} night${r.nights > 1 ? "s" : ""}${r.arrival_time ? ` · arrives ${esc(r.arrival_time)}` : ""}</span>`],
      ["Guests", r => esc(r.guests)], ["Total", r => `<b>${money(r.total)}</b>`], ["Booked", r => `<span class="mut">${fmtTime(r.created_at)}</span>`]] },
    enquiries: { title: "Enquiries", sub: "From the pop-up form on the site.", cols: [
      ["From", r => `<b>${esc(r.full_name)}</b><br>${contact(r.email, r.phone)}`],
      ["Interested in", r => `${esc(r.destination)}<br><span class="mut">${r.check_in ? "from " + fmtDate(r.check_in) + " · " : ""}${esc(r.guests)} guest${r.guests === "1" ? "" : "s"}</span>`],
      ["Message", r => esc(r.message), "msg"], ["Received", r => `<span class="mut">${fmtTime(r.created_at)}</span>`]] },
    leads: { title: "WhatsApp clicks", sub: "Every time a visitor tapped a WhatsApp button.", cols: [
      ["When", r => fmtTime(r.created_at)], ["About", r => esc(r.hotel_name)],
      ["Dates", r => r.check_in && r.check_out ? `${fmtDate(r.check_in)} → ${fmtDate(r.check_out)}` : '<span class="mut">not chosen</span>'], ["Guests", r => esc(r.guests)]] }
  };
  async function vTable(kind) {
    const rows = await list(kind, true); nav();
    const c = COLS[kind], sts = S.statuses[kind] || [];
    return head(c.title, c.sub, '<button class="btn" data-act="refresh">↻ Refresh</button><button class="btn" data-act="csv">Download CSV</button>') + `
      <div class="bar"><input id="q" type="search" placeholder="Search…" aria-label="Search" value="${esc(S.f.q)}">
        ${sts.length ? `<select id="stf" aria-label="Filter by status"><option value="">All statuses</option>${sts.map(s => `<option ${S.f.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>` : ""}
        <span class="mut" id="cnt"></span></div>
      <div class="twrap"><table><thead><tr>${c.cols.map(x => `<th>${x[0]}</th>`).join("")}${sts.length ? "<th>Status</th>" : ""}</tr></thead><tbody id="tb"></tbody></table></div>`;
  }
  const filtered = () => {
    const kind = S.tab, q = S.f.q.trim().toLowerCase();
    return (S.lists[kind] || []).filter(r => (!S.f.status || r.status === S.f.status) && (!q || JSON.stringify(Object.values(r)).toLowerCase().includes(q)));
  };
  function rows() {
    const kind = S.tab, c = COLS[kind], sts = S.statuses[kind] || [], data = filtered();
    $("#cnt").textContent = `${data.length} of ${(S.lists[kind] || []).length}`;
    $("#tb").innerHTML = data.length ? data.map(r => `<tr>${c.cols.map(x => `<td ${x[2] ? `class="${x[2]}"` : ""}>${x[1](r)}</td>`).join("")}${sts.length
      ? `<td><select class="st st-${esc(r.status)}" data-id="${esc(r.id)}" data-was="${esc(r.status)}" aria-label="Status">${sts.map(s => `<option ${s === r.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>` : ""}</tr>`).join("")
      : `<tr><td colspan="${c.cols.length + 1}" class="empty-s">Nothing here yet.</td></tr>`;
  }
  for (const k of ["bookings", "enquiries", "leads"]) AFTER[k] = rows;

  function downloadCsv() {
    const data = filtered(); if (!data.length) return toast("Nothing to export.", true);
    const cols = [...new Set(data.flatMap(Object.keys))];
    const q = v => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }; // stops spreadsheet formulas in guest-entered text
    const blob = new Blob(["\ufeff" + [cols.join(","), ...data.map(r => cols.map(c => q(r[c])).join(","))].join("\r\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `staybook-${S.tab}-${today()}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- events ----------
  const view = $("#view");
  view.addEventListener("input", e => {
    const t = e.target;
    if (t.id === "q") { S.f.q = t.value; return rows(); }
    if (!t.dataset.p || !S.form) return;
    const v = t.type === "checkbox" ? (t.dataset.inv !== undefined ? !t.checked : t.checked) : t.value;
    setPath(S.form, t.dataset.p, v); S.dirty = true;
    if (t.dataset.inv !== undefined) t.closest(".room-ed").classList.toggle("off", !t.checked);
    if (S.tab === "content") preview();
  });
  view.addEventListener("change", async e => {
    const t = e.target;
    if (t.id === "stf") { S.f.status = t.value; return rows(); }
    if (t.matches("td select[data-id]")) {
      const kind = S.tab;
      if (kind === "bookings" && t.value === "cancelled" && !confirm("Cancel this booking? Its dates will become available again on the site.")) { t.value = t.dataset.was; return; }
      try {
        await api(kind, { method: "PATCH", body: { id: t.dataset.id, status: t.value } });
        const r = S.lists[kind].find(x => x.id === t.dataset.id); if (r) r.status = t.value;
        t.dataset.was = t.value; t.className = "st st-" + t.value; toast("Status updated ✓"); nav();
      } catch (err) { t.value = t.dataset.was; fail(err); }
    }
  });
  view.addEventListener("click", e => {
    const go = e.target.closest("[data-go]");
    if (go) { if (!leave()) return; if (go.hasAttribute("data-new")) { S.tab = "hotels"; return openEditor(blankHotel()); } return show(go.dataset.go); }
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = +b.dataset.i, id = +b.dataset.id, act = b.dataset.act;
    const touch = () => { S.dirty = true; };
    switch (act) {
      case "newHotel": return openEditor(blankHotel());
      case "edit": return openEditor(clone(S.cat.hotels.find(h => h.id === id)));
      case "back": return discardEdit();
      case "up": return reorder(id, -1);
      case "down": return reorder(id, 1);
      case "save": return saveHotel();
      case "del": return deleteHotel();
      case "addRoom": S.edit.rooms.push(blankRoom()); touch(); $("#rooms").innerHTML = roomsHTML(); return;
      case "rmRoom": S.edit.rooms.splice(i, 1); touch(); $("#rooms").innerHTML = roomsHTML(); return;
      case "rmAmen": S.edit.amenities.splice(i, 1); touch(); $("#amen").innerHTML = amenHTML(); return;
      case "cover": S.edit.images.unshift(...S.edit.images.splice(i, 1)); touch(); $("#photos").innerHTML = photosHTML(); return;
      case "rmImg": S.edit.images.splice(i, 1); touch(); $("#photos").innerHTML = photosHTML(); AFTER.hotels(); return;
      case "addTrust": S.form.trust.push(""); touch(); $("#trust").innerHTML = trustHTML(); return;
      case "rmTrust": S.form.trust.splice(i, 1); touch(); $("#trust").innerHTML = trustHTML(); preview(); return;
      case "resetGroup": {
        for (const k of GROUPS[b.dataset.g]) S.form[k] = clone(DEF[k]);
        S.dirty = true; return show("content", true);
      }
      case "saveContent": return saveContent();
      case "saveContact": return saveContact();
      case "refresh": return show(S.tab, true);
      case "csv": return downloadCsv();
    }
  });

  // photo input needs re-binding after its container is re-rendered
  new MutationObserver(() => { const f = $("#file"); if (f && !f.onchange) AFTER.hotels(); }).observe(view, { childList: true, subtree: true });

  // already signed in on this tab? (refreshing the page shouldn't log you out)
  if (KEY && UID) boot().catch(() => signOut());
})();
