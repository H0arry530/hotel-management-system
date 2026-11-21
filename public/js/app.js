(async () => {
  const { api, esc, money, fmtDate, addDays, today } = HB;
  const $ = (id) => document.getElementById(id);

  let cfg;
  try { cfg = await HB.hydrate(); } catch { cfg = { hotel: {}, allowPayAtHotel: true }; }
  if (!cfg.allowPayAtHotel) $('pay-hotel-opt').remove();

  // ---------- search ----------
  const sIn = $('s-in'), sOut = $('s-out'), sGuests = $('s-guests');
  const params = new URLSearchParams(location.search);
  sIn.min = today();
  sIn.value = params.get('checkIn') || today();
  sOut.value = params.get('checkOut') || addDays(sIn.value, 1);
  sOut.min = addDays(sIn.value, 1);
  if (params.get('guests')) sGuests.value = params.get('guests');

  sIn.addEventListener('change', () => {
    sOut.min = addDays(sIn.value, 1);
    if (!sOut.value || sOut.value <= sIn.value) sOut.value = addDays(sIn.value, 1);
  });

  let rooms = [];
  let searched = { checkIn: sIn.value, checkOut: sOut.value, guests: Number(sGuests.value) };

  async function loadRooms() {
    const q = new URLSearchParams(searched);
    $('rooms-alert').innerHTML = '';
    try {
      const data = await api('/rooms?' + q);
      rooms = data.rooms;
      $('rooms-note').textContent = `${fmtDate(searched.checkIn)} → ${fmtDate(searched.checkOut)} · ${data.nights} night${data.nights > 1 ? 's' : ''} · ${searched.guests} guest${searched.guests > 1 ? 's' : ''}`;
      renderRooms();
    } catch (err) {
      $('rooms-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      $('rooms-grid').innerHTML = '';
    }
  }

  function renderRooms() {
    if (!rooms.length) {
      $('rooms-grid').innerHTML = '<p class="muted">No rooms are listed yet. Please contact us on WhatsApp.</p>';
      return;
    }
    $('rooms-grid').innerHTML = rooms.map((r) => {
      let badge;
      if (r.available === 0) badge = '<span class="badge badge-bad">Sold out</span>';
      else if (!r.canBook) badge = `<span class="badge badge-warn">Only ${r.available} left</span>`;
      else if (r.available <= 2) badge = `<span class="badge badge-warn">Only ${r.available} left!</span>`;
      else badge = '<span class="badge badge-ok">Available</span>';
      const img = r.imageUrl ? `<img src="${esc(r.imageUrl)}" alt="${esc(r.name)}" loading="lazy" onerror="this.remove()">` : '';
      return `
        <article class="room-card">
          <div class="room-img">${img}${badge}</div>
          <div class="room-body">
            <h3>${esc(r.name)}</h3>
            <p>${esc(r.description)}</p>
            <div class="chips">
              <span class="chip">👤 Up to ${r.capacity} guests</span>
              ${r.amenities.map((a) => `<span class="chip">${esc(a)}</span>`).join('')}
            </div>
            <div class="room-foot">
              <div>
                <div class="price">${money(r.pricePerNight)} <small>/ night</small></div>
                ${r.totalForStay ? `<div class="stay-total">${money(r.totalForStay)} total${r.roomsNeeded > 1 ? ` for ${r.roomsNeeded} rooms` : ''}</div>` : ''}
              </div>
              <button class="btn" data-book="${r.id}" ${r.available === 0 ? 'disabled' : ''}>${r.available === 0 ? 'Sold out' : 'Book now'}</button>
            </div>
          </div>
        </article>`;
    }).join('');
  }

  $('search').addEventListener('submit', (e) => {
    e.preventDefault();
    searched = { checkIn: sIn.value, checkOut: sOut.value, guests: Number(sGuests.value) };
    history.replaceState(null, '', '?' + new URLSearchParams(searched) + '#rooms');
    loadRooms().then(() => $('rooms').scrollIntoView({ behavior: 'smooth' }));
  });

  $('rooms-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-book]');
    if (btn) openBooking(Number(btn.dataset.book));
  });

  // ---------- booking modal ----------
  const modal = $('book-modal');
  let current = null;

  function openBooking(id) {
    current = rooms.find((r) => r.id === id);
    if (!current) return;
    $('bm-title').textContent = current.name;
    $('bm-img').src = current.imageUrl || '';
    $('bm-img').style.display = current.imageUrl ? '' : 'none';
    $('b-in').min = today();
    $('b-in').value = searched.checkIn;
    $('b-out').value = searched.checkOut;
    $('b-guests').value = searched.guests;
    $('b-rooms').value = current.roomsNeeded || 1;
    $('bm-alert').innerHTML = '';
    // Remember returning guests' details
    const saved = JSON.parse(localStorage.getItem('hb_guest') || '{}');
    ['name', 'email', 'phone'].forEach((k) => { if (saved[k] && !$('b-' + k).value) $('b-' + k).value = saved[k]; });
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    updateSummary();
    setTimeout(() => $('b-name').focus(), 50);
  }

  function closeBooking() {
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }
  $('bm-close').addEventListener('click', closeBooking);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeBooking(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeBooking(); });

  let quoteTimer;
  async function updateSummary() {
    const ci = $('b-in').value, co = $('b-out').value;
    const nRooms = Math.max(1, Number($('b-rooms').value) || 1);
    const guests = Math.max(1, Number($('b-guests').value) || 1);
    $('sum-room').textContent = current.name;
    $('sum-rate').textContent = money(current.pricePerNight);
    $('bm-submit').disabled = false;
    if (!ci || !co || co <= ci) {
      $('sum-dates').textContent = '-'; $('sum-qty').textContent = '-'; $('sum-total').textContent = '-';
      $('sum-avail').textContent = 'Check-out must be after check-in.';
      $('bm-submit').disabled = true;
      return;
    }
    $('sum-dates').textContent = `${fmtDate(ci)} → ${fmtDate(co)}`;
    clearTimeout(quoteTimer);
    quoteTimer = setTimeout(async () => {
      try {
        const q = await api(`/quote?${new URLSearchParams({ roomTypeId: current.id, checkIn: ci, checkOut: co, rooms: nRooms })}`);
        $('sum-qty').textContent = `${q.nights} × ${nRooms}`;
        $('sum-total').textContent = money(q.total);
        const notes = [];
        if (q.available < nRooms) { notes.push(q.available ? `Only ${q.available} room(s) left for these dates.` : 'Sold out for these dates.'); $('bm-submit').disabled = true; }
        else notes.push(`✓ Available (${q.available} left)`);
        if (guests > current.capacity * nRooms) { notes.push(`This room sleeps ${current.capacity} per room; add a room.`); $('bm-submit').disabled = true; }
        $('sum-avail').textContent = notes.join(' ');
      } catch (err) {
        $('sum-avail').textContent = err.message;
        $('bm-submit').disabled = true;
      }
    }, 200);
  }
  ['b-in', 'b-out', 'b-rooms', 'b-guests'].forEach((id) => $(id).addEventListener('input', updateSummary));
  $('b-in').addEventListener('change', () => {
    if ($('b-out').value <= $('b-in').value) $('b-out').value = addDays($('b-in').value, 1);
    updateSummary();
  });

  const payRadios = () => document.querySelectorAll('input[name="pay"]');
  const syncPayLabel = () => {
    const m = document.querySelector('input[name="pay"]:checked')?.value;
    $('bm-submit').textContent = m === 'paystack' ? 'Continue to secure payment' : 'Confirm reservation';
  };
  payRadios().forEach((r) => r.addEventListener('change', syncPayLabel));
  syncPayLabel();

  $('book-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('bm-submit');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Please wait...';
    $('bm-alert').innerHTML = '';
    const body = {
      roomTypeId: current.id,
      checkIn: $('b-in').value,
      checkOut: $('b-out').value,
      guests: Number($('b-guests').value),
      rooms: Number($('b-rooms').value),
      name: $('b-name').value,
      email: $('b-email').value,
      phone: $('b-phone').value,
      specialRequests: $('b-req').value,
      paymentMethod: document.querySelector('input[name="pay"]:checked').value,
    };
    localStorage.setItem('hb_guest', JSON.stringify({ name: body.name, email: body.email, phone: body.phone }));
    try {
      const { booking, paymentUrl } = await api('/bookings', { method: 'POST', body });
      if (paymentUrl) { location.href = paymentUrl; return; }
      location.href = `/booking?ref=${encodeURIComponent(booking.reference)}&email=${encodeURIComponent(booking.guestEmail)}&new=1`;
    } catch (err) {
      $('bm-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = label;
      if (err.status === 409) loadRooms();
    }
  });

  // ---------- contact form ----------
  $('contact-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      await api('/contact', { method: 'POST', body: { name: f.name.value, email: f.email.value, phone: f.phone.value, message: f.message.value } });
      $('contact-alert').innerHTML = '<div class="alert alert-ok">Thanks! We\'ve received your message and will reply soon.</div>';
      f.reset();
    } catch (err) {
      $('contact-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  loadRooms();
})();
