(async () => {
  const { esc, money, fmtDate, today, addDays, STATUS_LABELS } = HB;
  const $ = (id) => document.getElementById(id);
  const cfg = await HB.hydrate().catch(() => ({}));
  if (cfg.demoLogin) {
    $('demo-login').innerHTML = `<b>Demo login</b><br>Email: ${esc(cfg.demoLogin.email)}<br>Password: ${esc(cfg.demoLogin.password)}`;
    $('demo-login').classList.remove('hidden');
    $('lg-email').value = cfg.demoLogin.email;
    $('lg-pass').value = cfg.demoLogin.password;
  }

  const api = (path, opts) => HB.api('/admin' + path, opts).catch((err) => {
    if (err.status === 401) showLogin();
    throw err;
  });
  const PAY = { paystack: 'Paystack', pay_at_hotel: 'Pay at hotel', cash: 'Cash', transfer: 'Transfer', pos: 'POS' };
  const badge = (s) => { const [l, c] = STATUS_LABELS[s] || [s, 'badge-neutral']; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const shortDate = (s) => new Date(s + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  // ---------- auth ----------
  function showLogin() { $('app-view').classList.add('hidden'); $('login-view').classList.remove('hidden'); }
  function showApp() { $('login-view').classList.add('hidden'); $('app-view').classList.remove('hidden'); openTab('dashboard'); }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-alert').innerHTML = '';
    try {
      await HB.api('/admin/login', { method: 'POST', body: { email: $('lg-email').value, password: $('lg-pass').value } });
      $('lg-pass').value = '';
      showApp();
    } catch (err) {
      $('login-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  });
  $('logout').addEventListener('click', async () => { await HB.api('/admin/logout', { method: 'POST' }); showLogin(); });

  // ---------- tabs ----------
  const loaders = { dashboard: loadDashboard, bookings: loadBookings, rooms: loadRooms, messages: loadMessages, new: initNew };
  function openTab(name) {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    document.querySelectorAll('section[id^="tab-"]').forEach((s) => s.classList.toggle('hidden', s.id !== 'tab-' + name));
    loaders[name]?.();
  }
  $('tabs').addEventListener('click', (e) => { const t = e.target.closest('.tab'); if (t) openTab(t.dataset.tab); });

  // ---------- dashboard ----------
  async function loadDashboard() {
    const s = await api('/stats');
    const cards = [
      ['Occupancy tonight', `${s.occupancyPct}%`, `${s.occupiedTonight} of ${s.totalRooms} rooms`],
      ['Arrivals today', s.arrivalsToday, 'Click to view', 'arrivals'],
      ['Departures today', s.departuresToday, 'Click to view', 'departures'],
      ['Guests in house', s.inHouse, 'Bookings checked in', 'inhouse'],
      ['Awaiting payment', s.pendingPayment, 'Online holds', 'pending_payment'],
      ['Revenue this month', money(s.revenueThisMonth), 'Paid bookings'],
      ['Outstanding balance', money(s.outstandingBalance), 'Confirmed but unpaid'],
      ['Unread messages', s.unreadMessages, 'From contact form', 'messages'],
    ];
    $('stats').innerHTML = cards.map(([l, v, sub, go]) =>
      `<div class="stat" ${go ? `data-go="${go}"` : ''}><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="small">${esc(sub)}</div></div>`).join('');
    $('stats').onclick = (e) => {
      const go = e.target.closest('[data-go]')?.dataset.go;
      if (!go) return;
      if (go === 'messages') return openTab('messages');
      $('bk-view').value = ['arrivals', 'departures', 'inhouse'].includes(go) ? go : '';
      $('bk-status').value = go === 'pending_payment' ? go : '';
      openTab('bookings');
    };
    $('forecast').innerHTML = s.forecast.map((d) => {
      const pct = d.total ? Math.round((d.occupied / d.total) * 100) : 0;
      return `<div class="bar-col" title="${d.occupied}/${d.total} rooms"><span class="pct">${pct}%</span><div class="bar" style="height:${Math.max(pct, 1)}%"></div><small>${shortDate(d.date)}</small></div>`;
    }).join('');
    setMsgCount(s.unreadMessages);

    const { bookings } = await api('/bookings?view=arrivals');
    $('today-arrivals').innerHTML = bookings.length
      ? `<div class="table-wrap"><table><tbody>${bookings.map(rowHtml).join('')}</tbody></table></div>`
      : '<p class="muted">No arrivals expected today.</p>';
  }

  function setMsgCount(n) { $('msg-count').textContent = n; $('msg-count').classList.toggle('hidden', !n); }

  // ---------- bookings ----------
  function rowHtml(b) {
    const acts = [];
    if (b.status === 'confirmed') acts.push(['checked_in', 'Check in']);
    if (b.status === 'checked_in') acts.push(['checked_out', 'Check out']);
    if (b.status === 'pending_payment') acts.push(['confirmed', 'Confirm']);
    if (['expired', 'cancelled'].includes(b.status)) acts.push(['confirmed', 'Restore']);
    const buttons = acts.map(([s, l]) => `<button class="btn btn-sm" data-act="status" data-id="${b.id}" data-v="${s}">${l}</button>`);
    if (b.payment_status !== 'paid' && !['cancelled', 'expired'].includes(b.status)) buttons.push(`<button class="btn btn-sm btn-accent" data-act="paid" data-id="${b.id}">Mark paid</button>`);
    if (['pending_payment', 'confirmed'].includes(b.status)) buttons.push(`<button class="btn btn-sm btn-ghost" data-act="status" data-id="${b.id}" data-v="cancelled">Cancel</button>`);
    const wa = `https://wa.me/${String(b.guest_phone).replace(/\D/g, '').replace(/^0/, '234')}`;
    return `<tr>
      <td><span class="ref">${esc(b.reference)}</span><br><b>${esc(b.guest_name)}</b><br>
        <span class="small"><a href="mailto:${esc(b.guest_email)}">${esc(b.guest_email)}</a><br>
        <a href="${esc(wa)}" target="_blank" rel="noopener">${esc(b.guest_phone)}</a> · ${b.source === 'walk_in' ? 'Walk-in' : 'Online'}</span>
        ${b.special_requests ? `<br><span class="small">📝 ${esc(b.special_requests)}</span>` : ''}
        ${b.admin_notes ? `<br><span class="small" style="color:var(--warn)">⚠ ${esc(b.admin_notes)}</span>` : ''}</td>
      <td>${esc(b.room_name)}${b.rooms > 1 ? ` × ${b.rooms}` : ''}<br><span class="small">${b.guests} guest(s)</span></td>
      <td>${fmtDate(b.check_in)}<br>→ ${fmtDate(b.check_out)}<br><span class="small">${b.nights} night(s)</span></td>
      <td><b>${money(b.total_amount)}</b><br><span class="small">${b.payment_status === 'paid' ? '✔ Paid' : 'Unpaid'} · ${esc(PAY[b.payment_method] || b.payment_method)}</span></td>
      <td>${badge(b.status)}</td>
      <td><div class="row-actions">${buttons.join('')}</div></td>
    </tr>`;
  }

  let bkTimer;
  async function loadBookings() {
    const q = new URLSearchParams({ q: $('bk-q').value, view: $('bk-view').value, status: $('bk-status').value });
    const { bookings } = await api('/bookings?' + q);
    $('bk-rows').innerHTML = bookings.length ? bookings.map(rowHtml).join('') : '<tr><td colspan="6" class="muted">No bookings found.</td></tr>';
  }
  $('bk-q').addEventListener('input', () => { clearTimeout(bkTimer); bkTimer = setTimeout(loadBookings, 250); });
  ['bk-view', 'bk-status'].forEach((id) => $(id).addEventListener('change', loadBookings));
  $('bk-refresh').addEventListener('click', loadBookings);

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    let body;
    if (btn.dataset.act === 'status') {
      if (btn.dataset.v === 'cancelled' && !confirm('Cancel this booking? The room will be released.')) return;
      body = { status: btn.dataset.v };
    } else if (btn.dataset.act === 'paid') {
      const method = prompt('Payment method: cash, pos, transfer or paystack', 'cash');
      if (!method) return;
      body = { paymentStatus: 'paid', paymentMethod: method.trim().toLowerCase() };
    } else return;
    btn.disabled = true;
    try {
      await api('/bookings/' + id, { method: 'PATCH', body });
      if (!$('tab-dashboard').classList.contains('hidden')) loadDashboard(); else loadBookings();
    } catch (err) { alert(err.message); btn.disabled = false; }
  });

  // ---------- new booking ----------
  const nf = $('new-form');
  function initNew() {
    if (!nf.checkIn.value) { nf.checkIn.value = today(); nf.checkOut.value = addDays(today(), 1); }
    refreshAvailability();
  }
  async function refreshAvailability() {
    const ci = nf.checkIn.value, co = nf.checkOut.value;
    if (!ci || !co || co <= ci) { $('new-room').innerHTML = '<option value="">Choose valid dates</option>'; return; }
    try {
      const { roomTypes } = await api(`/availability?checkIn=${ci}&checkOut=${co}`);
      const prev = nf.roomTypeId.value;
      $('new-room').innerHTML = roomTypes.map((r) =>
        `<option value="${r.id}" data-price="${r.price_per_night}" ${r.available ? '' : 'disabled'}>${esc(r.name)} · ${money(r.price_per_night)}/night · ${r.available} free</option>`).join('');
      if (prev) nf.roomTypeId.value = prev;
      updateNewTotal();
    } catch (err) { $('new-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`; }
  }
  function updateNewTotal() {
    const opt = $('new-room').selectedOptions[0];
    const nights = Math.round((new Date(nf.checkOut.value) - new Date(nf.checkIn.value)) / 86400000);
    if (!opt || !opt.dataset.price || nights < 1) { $('new-total').textContent = ''; return; }
    $('new-total').textContent = `Total: ${money(opt.dataset.price * nights * (Number(nf.rooms.value) || 1))} for ${nights} night(s)`;
  }
  nf.checkIn.addEventListener('change', () => { if (nf.checkOut.value <= nf.checkIn.value) nf.checkOut.value = addDays(nf.checkIn.value, 1); refreshAvailability(); });
  nf.checkOut.addEventListener('change', refreshAvailability);
  nf.roomTypeId.addEventListener('change', updateNewTotal);
  nf.rooms.addEventListener('input', updateNewTotal);
  nf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(nf));
    try {
      const { booking } = await api('/bookings', { method: 'POST', body });
      $('new-alert').innerHTML = `<div class="alert alert-ok">Booking <b>${esc(booking.reference)}</b> created for ${esc(booking.guest_name)}.</div>`;
      ['name', 'phone', 'email', 'specialRequests'].forEach((k) => { nf[k].value = ''; });
      refreshAvailability();
    } catch (err) {
      $('new-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  });

  // ---------- rooms ----------
  let roomTypes = [];
  async function loadRooms() {
    ({ roomTypes } = await api('/room-types'));
    $('room-rows').innerHTML = roomTypes.map((r) => `<tr>
      <td><b>${esc(r.name)}</b><br><span class="small">${esc(r.amenities.join(', '))}</span></td>
      <td>${money(r.price_per_night)}</td><td>${r.capacity}</td><td>${r.total_rooms}</td><td>${r.availableTonight}</td>
      <td>${r.active ? '✔' : '<span class="muted">Hidden</span>'}</td>
      <td><button class="btn btn-sm btn-ghost" data-edit="${r.id}">Edit</button></td></tr>`).join('')
      || '<tr><td colspan="7" class="muted">No room types yet.</td></tr>';
  }
  const rf = $('room-form');
  function openRoom(r) {
    $('room-alert').innerHTML = '';
    $('room-dlg-title').textContent = r ? `Edit ${r.name}` : 'New room type';
    rf.id.value = r?.id || '';
    rf.name.value = r?.name || '';
    rf.description.value = r?.description || '';
    rf.price_per_night.value = r?.price_per_night || '';
    rf.capacity.value = r?.capacity || 2;
    rf.total_rooms.value = r?.total_rooms ?? 1;
    rf.active.value = r && !r.active ? '0' : '1';
    rf.image_url.value = r?.image_url || '';
    rf.amenities.value = r?.amenities?.join(', ') || '';
    $('room-dlg').classList.remove('hidden');
  }
  $('room-add').addEventListener('click', () => openRoom(null));
  $('room-rows').addEventListener('click', (e) => { const id = e.target.closest('[data-edit]')?.dataset.edit; if (id) openRoom(roomTypes.find((r) => r.id === Number(id))); });
  $('room-cancel').addEventListener('click', () => $('room-dlg').classList.add('hidden'));
  rf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(rf));
    body.active = body.active === '1';
    try {
      await api(body.id ? `/room-types/${body.id}` : '/room-types', { method: body.id ? 'PUT' : 'POST', body });
      $('room-dlg').classList.add('hidden');
      loadRooms();
    } catch (err) { $('room-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`; }
  });

  // ---------- messages ----------
  async function loadMessages() {
    const { messages } = await api('/messages');
    setMsgCount(messages.filter((m) => !m.is_read).length);
    $('msg-rows').innerHTML = messages.map((m) => `<tr class="msg ${m.is_read ? '' : 'unread'}">
      <td>${esc(m.name)}<br><span class="small"><a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.phone ? `<br>${esc(m.phone)}` : ''}</span></td>
      <td style="white-space:pre-wrap;max-width:480px">${esc(m.message)}</td>
      <td class="small">${esc(m.created_at)} UTC</td>
      <td>${m.is_read ? '' : `<button class="btn btn-sm btn-ghost" data-read="${m.id}">Mark read</button>`}</td></tr>`).join('')
      || '<tr><td colspan="4" class="muted">No messages yet.</td></tr>';
  }
  $('msg-rows').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-read]')?.dataset.read;
    if (!id) return;
    await api('/messages/' + id, { method: 'PATCH', body: { isRead: true } });
    loadMessages();
  });

  // ---------- start ----------
  const me = await HB.api('/admin/me');
  if (me.loggedIn) showApp(); else showLogin();
})();
