(async () => {
  const { api, esc, money, fmtDate, waLink, STATUS_LABELS } = HB;
  const $ = (id) => document.getElementById(id);
  const cfg = await HB.hydrate().catch(() => ({ hotel: {} }));
  const q = new URLSearchParams(location.search);

  const PAY_LABELS = { paystack: 'Online (Paystack)', pay_at_hotel: 'Pay at hotel', cash: 'Cash', transfer: 'Bank transfer', pos: 'POS' };

  function showLookup(msg) {
    $('lookup').classList.remove('hidden');
    if (msg) $('lookup-alert').innerHTML = `<div class="alert alert-error">${esc(msg)}</div>`;
  }

  function render(b, { justBooked = false, justPaid = false } = {}) {
    const [label, cls] = STATUS_LABELS[b.status] || [b.status, 'badge-neutral'];
    const paid = b.paymentStatus === 'paid';
    let icon = '✅', title = 'Your booking is confirmed', sub = `We've emailed the details to ${b.guestEmail}.`;
    if (b.status === 'pending_payment') {
      icon = '⏳'; title = 'Complete your payment';
      const mins = b.holdExpiresAt ? Math.max(0, Math.round((new Date(b.holdExpiresAt) - Date.now()) / 60000)) : null;
      sub = `Your room is held${mins !== null ? ` for about ${mins} more minute${mins === 1 ? '' : 's'}` : ''}. Pay now to confirm it.`;
    } else if ((b.status === 'cancelled' || b.status === 'expired') && paid) {
      icon = '⚠️'; title = 'Payment received, but the room is no longer available';
      sub = 'Your payment arrived after the room hold ended. We will contact you to offer another room or a full refund.';
    } else if (b.status === 'cancelled' || b.status === 'expired') {
      icon = '⚠️'; title = b.status === 'expired' ? 'This booking expired before payment' : 'This booking was cancelled'; sub = 'Contact us if you think this is a mistake, or make a new booking.';
    } else if (b.status === 'checked_out') {
      icon = '🙏'; title = 'Thanks for staying with us'; sub = 'We hope to welcome you again soon.';
    } else if (justPaid) {
      title = 'Payment received, booking confirmed!';
    } else if (justBooked && !paid) {
      title = 'Reservation confirmed'; sub = `Please pay ${money(b.totalAmount)} on arrival. Details were sent to ${b.guestEmail}.`;
    }

    const waText = `Hello ${cfg.hotel.name}, I'm ${b.guestName}. My booking reference is ${b.reference} (${b.checkIn} to ${b.checkOut}).`;
    const canPay = !paid && ['pending_payment', 'confirmed'].includes(b.status);

    $('result').innerHTML = `
      <div class="status-hero">
        <div class="big">${icon}</div>
        <h1 style="font-size:30px">${esc(title)}</h1>
        <p class="muted">${esc(sub)}</p>
        <p>Booking reference: <span class="ref">${esc(b.reference)}</span> <span class="badge ${cls}">${esc(label)}</span></p>
      </div>
      <dl class="details">
        <div><dt>Guest</dt><dd>${esc(b.guestName)}</dd></div>
        <div><dt>Room</dt><dd>${esc(b.roomName)}${b.rooms > 1 ? ` × ${b.rooms}` : ''}</dd></div>
        <div><dt>Check-in</dt><dd>${fmtDate(b.checkIn)} · from ${esc(cfg.hotel.checkInTime)}</dd></div>
        <div><dt>Check-out</dt><dd>${fmtDate(b.checkOut)} · by ${esc(cfg.hotel.checkOutTime)}</dd></div>
        <div><dt>Nights / guests</dt><dd>${b.nights} night${b.nights > 1 ? 's' : ''} · ${b.guests} guest${b.guests > 1 ? 's' : ''}</dd></div>
        <div><dt>Total</dt><dd>${money(b.totalAmount)}</dd></div>
        <div><dt>Payment</dt><dd>${paid ? '✔ Paid' : 'Not paid yet'} · ${esc(PAY_LABELS[b.paymentMethod] || b.paymentMethod)}</dd></div>
        <div><dt>Phone</dt><dd>${esc(b.guestPhone)}</dd></div>
        ${b.specialRequests ? `<div style="grid-column:1/-1"><dt>Special requests</dt><dd>${esc(b.specialRequests)}</dd></div>` : ''}
      </dl>
      <div id="pay-alert"></div>
      <div class="actions">
        ${canPay ? `<button class="btn btn-accent" id="pay-now">Pay ${money(b.totalAmount)} now</button>` : ''}
        <a class="btn btn-wa" href="${esc(waLink(waText))}" target="_blank" rel="noopener">Chat about this booking</a>
        <a class="btn btn-ghost" href="mailto:${esc(cfg.hotel.email)}?subject=${encodeURIComponent('Booking ' + b.reference)}">Email us</a>
        <button class="btn btn-ghost" onclick="window.print()">Print</button>
      </div>
      <p class="muted no-print" style="font-size:13px;margin-top:18px">${esc(cfg.hotel.address || '')} · To change or cancel, message us on WhatsApp or email ${esc(cfg.hotel.email)} with your reference.</p>`;

    const payBtn = $('pay-now');
    if (payBtn) payBtn.addEventListener('click', async () => {
      payBtn.disabled = true; payBtn.textContent = 'Redirecting to Paystack...';
      try {
        const { paymentUrl } = await api(`/bookings/${encodeURIComponent(b.reference)}/pay`, { method: 'POST', body: { email: b.guestEmail } });
        location.href = paymentUrl;
      } catch (err) {
        $('pay-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
        payBtn.disabled = false; payBtn.textContent = 'Try payment again';
      }
    });
  }

  async function verify(reference) {
    $('result').innerHTML = '<p class="muted">Confirming your payment with Paystack...</p>';
    try {
      const { booking } = await api('/payments/verify?reference=' + encodeURIComponent(reference));
      $('sim-panel').classList.add('hidden');
      history.replaceState(null, '', `/booking?ref=${encodeURIComponent(booking.reference)}&email=${encodeURIComponent(booking.guestEmail)}`);
      render(booking, { justPaid: booking.paymentStatus === 'paid' });
    } catch (err) {
      if (err.data?.booking) {
        render(err.data.booking);
        $('pay-alert').innerHTML = `<div class="alert alert-error">${esc(err.message)} You can try again below.</div>`;
      } else {
        $('result').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div><p>If you were charged, please <a href="${esc(waLink('Hello, I paid but my booking did not confirm. Payment reference: ' + reference))}" target="_blank" rel="noopener">message us on WhatsApp</a> with reference <span class="ref">${esc(reference)}</span>.</p>`;
      }
    }
  }

  async function lookup(ref, email, opts) {
    try {
      const { booking } = await api(`/bookings/${encodeURIComponent(ref)}?email=${encodeURIComponent(email)}`);
      $('lookup').classList.add('hidden');
      $('result-panel').classList.remove('hidden');
      render(booking, opts);
      history.replaceState(null, '', `/booking?ref=${encodeURIComponent(booking.reference)}&email=${encodeURIComponent(booking.guestEmail)}`);
    } catch (err) {
      $('result-panel').classList.add('hidden');
      showLookup(err.message);
    }
  }

  $('lookup').addEventListener('submit', (e) => {
    e.preventDefault();
    $('lookup-alert').innerHTML = '';
    lookup($('l-ref').value.trim(), $('l-email').value.trim());
  });

  const psRef = q.get('reference') || q.get('trxref');
  if (psRef && q.get('simulated') === '1' && cfg.paymentSimulator) {
    $('sim-panel').classList.remove('hidden');
    $('result').innerHTML = `<p>Payment reference <span class="ref">${esc(psRef)}</span></p>`;
    $('sim-pay').addEventListener('click', () => verify(psRef));
  } else if (psRef) {
    verify(psRef);
  } else if (q.get('ref') && q.get('email')) {
    lookup(q.get('ref'), q.get('email'), { justBooked: q.get('new') === '1' });
  } else {
    $('result-panel').classList.add('hidden');
    showLookup();
  }
})();
