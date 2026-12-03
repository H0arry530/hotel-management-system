// Shared helpers for the guest-facing pages.
window.HB = (() => {
  let cfg = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Something went wrong. Please try again.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function config() {
    if (!cfg) cfg = await api('/config');
    return cfg;
  }

  function money(n) {
    const cur = cfg?.hotel?.currency || 'NGN';
    try {
      return new Intl.NumberFormat('en-NG', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n);
    } catch {
      return `${cur} ${Number(n).toLocaleString()}`;
    }
  }

  function waLink(text) {
    const num = cfg?.hotel?.whatsapp || '';
    return `https://wa.me/${num}${text ? '?text=' + encodeURIComponent(text) : ''}`;
  }

  const fmtDate = (s) => new Date(s + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  function isoDate(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return isoDate(d); };
  const today = () => isoDate(new Date());

  /** Fill elements marked with data-hotel="name|email|..." and contact links. */
  async function hydrate() {
    const c = await config();
    const h = c.hotel;
    document.querySelectorAll('[data-hotel]').forEach((el) => { el.textContent = h[el.dataset.hotel] ?? ''; });
    document.querySelectorAll('[data-mailto]').forEach((el) => { el.href = `mailto:${h.email}`; });
    document.querySelectorAll('[data-tel]').forEach((el) => { el.href = `tel:${h.phone.replace(/[^\d+]/g, '')}`; });
    document.querySelectorAll('[data-wa]').forEach((el) => {
      el.href = waLink(el.dataset.wa || `Hello ${h.name}, I'd like to make an enquiry.`);
      el.target = '_blank';
      el.rel = 'noopener';
    });
    document.querySelectorAll('[data-wa-display]').forEach((el) => { el.textContent = '+' + h.whatsapp; });
    if (document.title.includes('{hotel}')) document.title = document.title.replace('{hotel}', h.name);
    if (c.demo && !document.getElementById('demo-banner')) {
      const bar = document.createElement('div');
      bar.id = 'demo-banner';
      bar.className = 'demo-banner';
      bar.textContent = 'Demo site: bookings and payments are simulated, no emails are sent, and data resets from time to time.';
      document.body.prepend(bar);
    }
    const yr = document.getElementById('year');
    if (yr) yr.textContent = new Date().getFullYear();
    return c;
  }

  const STATUS_LABELS = {
    pending_payment: ['Awaiting payment', 'badge-warn'],
    confirmed: ['Confirmed', 'badge-ok'],
    checked_in: ['Checked in', 'badge-ok'],
    checked_out: ['Checked out', 'badge-neutral'],
    cancelled: ['Cancelled', 'badge-bad'],
    expired: ['Expired', 'badge-bad'],
  };

  return { api, config, esc, money, waLink, fmtDate, isoDate, addDays, today, hydrate, STATUS_LABELS };
})();
