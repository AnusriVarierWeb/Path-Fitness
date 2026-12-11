/* ==========================================================================
   PATH owner dashboard
   The board signs in with the owner passcode and reads and writes the Google
   Sheet through a Cloudflare Worker. Member data is never stored in this
   repository. There is no local sample data.
   ========================================================================== */

(function () {
  'use strict';

  var PASS_KEY = 'pathfitness.passcode';
  var API = String(window.PATH_OWNER_API || '').replace(/\/+$/, '');
  var passcode = '';
  var remoteReady = false;

  var COLUMNS = [
    { key: 'lead', label: 'New & trials', statuses: ['Lead', 'Trial'], always: true },
    { key: 'active', label: 'Active', statuses: ['Active'], always: true },
    { key: 'expiring', label: 'Expiring soon', statuses: ['Expiring Soon'], always: true },
    { key: 'paused', label: 'Paused', statuses: ['Paused'], always: false },
    { key: 'expired', label: 'Expired', statuses: ['Expired'], always: true }
  ];

  var CSV_HEADERS = [
    'Member ID', 'Member Name', 'Membership Type', 'Trainer / Coach',
    'Join Date', 'Expiry Date', 'Monthly Fee', 'Amount Paid', 'Balance Due',
    'Status', 'Renewal', 'Payment', 'Mobile', 'Last Visit', 'Notes',
    'Email', 'Next Follow-up', 'Last Contact'
  ];

  var state = { filter: 'all', search: '', sort: 'name' };
  var editingId = null;
  var followupId = null;
  var members = [];

  var inr = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  });

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- Dates ---------- */

  function localISO(date) {
    var d = date || new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function toUTC(value) {
    if (!value) return null;
    var parts = String(value).split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  }

  function daysFromToday(value) {
    var target = toUTC(value);
    if (target === null) return null;
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - today) / 86400000);
  }

  function addDays(value, amount) {
    var base = toUTC(value);
    if (base === null) return localISO();
    return new Date(base + amount * 86400000).toISOString().slice(0, 10);
  }

  function addMonths(value, amount) {
    var base = toUTC(value);
    if (base === null) return localISO();
    var d = new Date(base);
    var day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + amount);
    var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.toISOString().slice(0, 10);
  }

  function formatDate(value) {
    var t = toUTC(value);
    if (t === null) return 'Not set';
    return new Date(t).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    });
  }

  function normaliseDate(value) {
    if (!value) return null;
    var s = String(value).trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return null;
  }

  /* ---------- Model ---------- */

  function normalise(raw) {
    var m = raw || {};
    return {
      id: Number(m.id) || 0,
      name: String(m.name || '').trim(),
      mobile: String(m.mobile || '').trim(),
      email: String(m.email || '').trim(),
      type: String(m.type || '').trim(),
      coach: String(m.coach || '').trim(),
      status: String(m.status || '').trim(),
      joinDate: m.joinDate || null,
      expiryDate: m.expiryDate || null,
      fee: numberOrNull(m.fee),
      paid: numberOrNull(m.paid),
      balance: numberOrNull(m.balance),
      renewal: String(m.renewal || '').trim(),
      payment: String(m.payment || '').trim(),
      lastVisit: m.lastVisit || null,
      notes: String(m.notes || '').trim(),
      nextFollowUp: m.nextFollowUp || null,
      lastContact: m.lastContact || null,
      followUps: Array.isArray(m.followUps) ? m.followUps : []
    };
  }

  function clean(value) { return String(value == null ? '' : value).trim(); }

  function numberOrNull(value) {
    if (value == null) return null;
    var s = String(value).trim();
    if (s === '') return null;
    var n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function money(value) {
    if (value == null || value === '') return 'Not set';
    var n = Number(value);
    return Number.isFinite(n) ? inr.format(n) : 'Not set';
  }

  var MANUAL_STATUS = { Lead: true, Trial: true, Paused: true };

  function displayStatus(m) {
    var raw = (m.status || '').trim();
    if (MANUAL_STATUS[raw]) return raw;
    if (!m.expiryDate) return 'Active';
    var days = daysFromToday(m.expiryDate);
    if (days === null) return 'Active';
    if (days < 0) return 'Expired';
    if (days <= 14) return 'Expiring Soon';
    return 'Active';
  }

  function statusSlug(status) {
    return status === 'Expiring Soon' ? 'expiring' : status.toLowerCase();
  }

  function isDue(m) {
    return !!m.nextFollowUp && m.nextFollowUp <= localISO();
  }

  /* ---------- WhatsApp messages ---------- */

  var NEW_MEMBER_DAYS = 14;

  var MESSAGE_ACTIONS = {
    welcome: 'Welcome message',
    expiring: 'Renewal message',
    expired: 'Win-back message',
    lead: 'Follow up',
    trial: 'Follow up',
    paused: 'Reconnect'
  };

  function firstName(name) {
    return clean(name).split(/\s+/)[0] || 'there';
  }

  function isNewMember(m) {
    var days = daysFromToday(m.joinDate);
    return days !== null && days <= 0 && days >= -NEW_MEMBER_DAYS;
  }

  function messageKind(m) {
    var status = displayStatus(m);
    if (status === 'Expired') return 'expired';
    if (status === 'Expiring Soon') return 'expiring';
    if (status === 'Lead') return 'lead';
    if (status === 'Trial') return 'trial';
    if (status === 'Paused') return 'paused';
    if (isNewMember(m)) return 'welcome';
    return 'active';
  }

  function membershipMessage(m) {
    var kind = messageKind(m);
    var name = firstName(m.name);
    var plan = m.type ? ' ' + m.type : '';
    var expiry = formatDate(m.expiryDate);

    if (kind === 'expired') {
      return 'Hi ' + name + ', this is PATH Fitness. Your' + plan + ' membership expired on ' + expiry +
        '. We would love to have you back. Are you planning to rejoin? Reply here and we will help you restart with a plan that fits.';
    }
    if (kind === 'expiring') {
      return 'Hi ' + name + ', this is PATH Fitness. Your' + plan + ' membership is expiring on ' + expiry +
        '. Would you like to renew and keep your training going? Reply here and we will hold your slot.';
    }
    if (kind === 'lead') {
      return 'Hi ' + name + ', this is PATH Fitness. Thanks for your interest. Would you like to book a trial or a first session? Tell us a time that works and we will set it up.';
    }
    if (kind === 'trial') {
      return 'Hi ' + name + ', this is PATH Fitness. How was your trial? If you would like to continue, we can help you pick a plan and keep your preferred time slot.';
    }
    if (kind === 'paused') {
      return 'Hi ' + name + ', this is PATH Fitness. Your membership is on pause. Whenever you are ready to restart, reply here and we will get you back on the board.';
    }
    if (kind === 'welcome') {
      return 'Hi ' + name + ', welcome to PATH Fitness! We are glad to have you with us. Your coach will help you settle in. If you need anything, just reply here.';
    }
    return '';
  }

  function whatsappNumber(mobile) {
    var digits = String(mobile || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 11 && digits.charAt(0) === '0') return '91' + digits.slice(1);
    if (digits.length === 10) return '91' + digits;
    return digits;
  }

  function whatsappUrl(m, text) {
    var number = whatsappNumber(m.mobile);
    if (!number) return '';
    return 'https://wa.me/' + number + '?text=' + encodeURIComponent(text);
  }

  /* ---------- Cloudflare Worker API ---------- */

  function apiRequest(path, options) {
    if (!API) {
      var missing = new Error('The owner board is not connected. Add the Cloudflare Worker URL to assets/js/owner-config.js.');
      missing.status = 0;
      return Promise.reject(missing);
    }

    options = options || {};
    var headers = Object.assign({
      'Content-Type': 'application/json',
      'X-Path-Key': passcode
    }, options.headers || {});

    return fetch(API + path, Object.assign({}, options, { headers: headers }))
      .then(function (response) {
        return response.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (error) { /* keep the text */ }
          if (!response.ok) {
            var message = (data && data.error) || ('Request failed (' + response.status + ').');
            var error = new Error(message);
            error.status = response.status;
            throw error;
          }
          return data || {};
        });
      }, function () {
        var error = new Error('Could not reach the Cloudflare Worker. Check the URL and your connection.');
        error.status = 0;
        throw error;
      });
  }

  async function refreshRemote() {
    var data = await apiRequest('/members', { method: 'GET' });
    var list = Array.isArray(data.members) ? data.members : [];
    members = list.map(normalise);
    remoteReady = true;
    updateModeUI();
    render();
    return members;
  }

  function showBoardMessage(message) {
    var board = $('#owner-board');
    if (board) board.innerHTML = '<p class="owner-no-results">' + esc(message) + '</p>';
  }

  function readPasscode() {
    try { return sessionStorage.getItem(PASS_KEY) || ''; } catch (error) { return ''; }
  }

  function storePasscode(value) {
    try {
      if (value) sessionStorage.setItem(PASS_KEY, value);
      else sessionStorage.removeItem(PASS_KEY);
    } catch (error) { /* Private mode: keep the passcode in memory. */ }
  }

  function updateModeUI() {
    var text = $('#mode-text');
    var button = $('#lock-btn');
    if (!text || !button) return;

    if (!API) {
      text.innerHTML = '<strong>Not connected.</strong> Add the Cloudflare Worker URL to <code>assets/js/owner-config.js</code>.';
      button.hidden = true;
      return;
    }

    if (remoteReady) {
      text.innerHTML = '<strong>Connected.</strong> Changes save to the Google Sheet for everyone with the passcode.';
      button.textContent = 'Lock board';
    } else {
      text.innerHTML = '<strong>Owner board.</strong> Sign in with the passcode to load the live membership sheet.';
      button.textContent = 'Sign in';
    }
    button.hidden = false;
  }

  function openLogin(message) {
    var form = $('#login-form');
    if (!form) return;
    var error = $('#login-error');
    if (message) {
      error.textContent = message;
      error.hidden = false;
    } else {
      error.hidden = true;
    }
    form.elements.passcode.value = '';
    openModal('login-modal');
  }

  async function unlockWith(value) {
    var button = $('#login-btn');
    if (button) {
      button.disabled = true;
      button.textContent = 'Checking...';
    }
    passcode = value;
    try {
      await refreshRemote();
      storePasscode(value);
      closeModal('login-modal');
      return true;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Open board';
      }
    }
  }

  async function startRemote() {
    updateModeUI();

    if (!API) {
      showBoardMessage('This board is not connected. Add the Cloudflare Worker URL to assets/js/owner-config.js.');
      return;
    }

    showBoardMessage('Loading members from Google Sheets...');

    var saved = readPasscode();
    if (saved) {
      try {
        await unlockWith(saved);
        return;
      } catch (error) {
        passcode = '';
        storePasscode('');
        if (error.status !== 401) {
          openLogin(error.message || 'Could not connect to the Worker.');
          return;
        }
      }
    }
    openLogin('');
  }

  async function onSubmitLogin(event) {
    event.preventDefault();
    var value = clean(new FormData(event.currentTarget).get('passcode'));
    var error = $('#login-error');

    if (!value) {
      error.textContent = 'Enter the passcode.';
      error.hidden = false;
      return;
    }

    try {
      await unlockWith(value);
      toast('Board unlocked.');
    } catch (err) {
      passcode = '';
      storePasscode('');
      error.textContent = err.status === 401
        ? 'That passcode is not correct.'
        : (err.message || 'Could not connect to the Worker.');
      error.hidden = false;
      $('#login-form').elements.passcode.focus();
    }
  }

  function lockBoard() {
    passcode = '';
    remoteReady = false;
    storePasscode('');
    members = [];
    render();
    showBoardMessage('Locked. Enter the passcode to load the board.');
    updateModeUI();
    openLogin('');
  }

  /* ---------- Formatting ---------- */

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }

  function setText(selector, value) {
    var el = $(selector);
    if (el) el.textContent = value;
  }

  /* ---------- Rendering ---------- */

  function visibleMembers() {
    var list = members.slice();

    if (state.filter === 'due') {
      list = list.filter(isDue);
    } else if (state.filter === 'new') {
      list = list.filter(function (m) {
        var status = displayStatus(m);
        return status === 'Lead' || status === 'Trial';
      });
    } else if (state.filter !== 'all') {
      list = list.filter(function (m) { return displayStatus(m) === state.filter; });
    }

    if (state.search) {
      var q = state.search.toLowerCase();
      list = list.filter(function (m) {
        return [m.name, m.mobile, m.email, m.coach, m.type, m.notes]
          .join(' ').toLowerCase().indexOf(q) !== -1;
      });
    }

    var sorters = {
      name: function (a, b) { return a.name.localeCompare(b.name); },
      expiry: function (a, b) { return (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'); },
      fee: function (a, b) { return (b.fee || 0) - (a.fee || 0); },
      recent: function (a, b) { return b.id - a.id; }
    };
    list.sort(sorters[state.sort] || sorters.name);
    return list;
  }

  function renderStats() {
    var counts = { Active: 0, 'Expiring Soon': 0, Expired: 0 };
    members.forEach(function (m) {
      var status = displayStatus(m);
      if (counts[status] != null) counts[status] += 1;
    });
    var due = members.filter(isDue).length;
    var fees = members.reduce(function (sum, m) { return sum + (Number(m.fee) || 0); }, 0);

    setText('#stat-total', members.length);
    setText('#stat-active', counts.Active);
    setText('#stat-expiring', counts['Expiring Soon']);
    setText('#stat-expired', counts.Expired);
    setText('#stat-due', due);
    setText('#stat-fees', money(fees));
  }

  function card(m) {
    var status = displayStatus(m);
    var days = daysFromToday(m.expiryDate);
    var due = isDue(m);
    var kind = messageKind(m);
    var actionLabel = MESSAGE_ACTIONS[kind];
    var daysClass = days === null ? '' : (days < 0 ? 'is-overdue' : (days <= 14 ? 'is-soon' : ''));
    var daysText = days === null ? '' : (days < 0 ? Math.abs(days) + 'd ago' : (days === 0 ? 'today' : days + 'd left'));
    var canRenew = days !== null && days <= 14;

    return '' +
      '<article class="member-card' + (due ? ' is-due' : '') + '">' +
        '<div class="member-card-top">' +
          '<div class="member-card-name">' +
            '<h3>' + esc(m.name || 'Unnamed member') + '</h3>' +
            '<p>' + esc(m.type || 'No plan') + (m.coach ? ' · ' + esc(m.coach) : '') + '</p>' +
          '</div>' +
          '<span class="status-chip status-' + statusSlug(status) + '">' + esc(status) + '</span>' +
        '</div>' +
        '<dl class="member-meta">' +
          '<div><dt>Expiry</dt><dd>' + formatDate(m.expiryDate) +
            (daysText ? ' <span class="days ' + daysClass + '">' + daysText + '</span>' : '') + '</dd></div>' +
          '<div><dt>Fee</dt><dd>' + money(m.fee) + '</dd></div>' +
          '<div><dt>Mobile</dt><dd>' +
            (m.mobile ? '<a href="tel:' + esc(m.mobile) + '">' + esc(m.mobile) + '</a>' : 'Not set') +
          '</dd></div>' +
          '<div><dt>Follow-up</dt><dd>' +
            (m.nextFollowUp ? formatDate(m.nextFollowUp) : 'Not set') +
            (due ? ' <span class="due-flag">Due</span>' : '') +
          '</dd></div>' +
        '</dl>' +
        (m.notes ? '<p class="member-note">' + esc(m.notes) + '</p>' : '') +
        '<div class="member-actions">' +
          (actionLabel
            ? '<button type="button" class="member-action primary" data-action="follow" data-id="' + m.id + '">' + actionLabel + '</button>'
            : '') +
          '<button type="button" class="member-action" data-action="edit" data-id="' + m.id + '">Edit</button>' +
          (canRenew ? '<button type="button" class="member-action" data-action="renew" data-id="' + m.id + '">Renew</button>' : '') +
          '<button type="button" class="member-action danger" data-action="delete" data-id="' + m.id + '" aria-label="Delete ' + esc(m.name) + '">Delete</button>' +
        '</div>' +
      '</article>';
  }

  function renderBoard() {
    var board = $('#owner-board');
    if (!board) return;
    var list = visibleMembers();

    if (!list.length) {
      board.innerHTML = '<p class="owner-no-results">No members match this filter. Try another tab or clear the search.</p>';
      return;
    }

    var columns = (state.filter === 'all' || state.filter === 'due')
      ? COLUMNS
      : state.filter === 'new'
        ? COLUMNS.filter(function (col) { return col.key === 'lead'; })
        : COLUMNS.filter(function (col) { return col.statuses.indexOf(state.filter) !== -1; });

    board.innerHTML = columns.map(function (col) {
      var cards = list.filter(function (m) { return col.statuses.indexOf(displayStatus(m)) !== -1; });
      if (!col.always && cards.length === 0) return '';
      var body = cards.length
        ? cards.map(card).join('')
        : '<p class="board-empty">Nothing here yet.</p>';
      return '' +
        '<section class="board-column" aria-label="' + esc(col.label) + '">' +
          '<header class="board-column-head"><h2>' + esc(col.label) + '</h2><span>' + cards.length + '</span></header>' +
          '<div class="board-column-body">' + body + '</div>' +
        '</section>';
    }).join('');
  }

  function render() {
    renderStats();
    renderBoard();
  }

  /* ---------- Modals ---------- */

  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    document.body.classList.add('owner-modal-open');
    var focusable = el.querySelector('input, select, textarea, button');
    if (focusable) setTimeout(function () { focusable.focus(); }, 0);
  }

  function closeModal(id) {
    if (id === 'login-modal' && !remoteReady) return;
    var el = document.getElementById(id);
    if (el) el.hidden = true;
    if (!$$('.owner-modal:not([hidden])').length) {
      document.body.classList.remove('owner-modal-open');
    }
  }

  var toastTimer = null;
  function toast(message) {
    var el = $('#owner-toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }

  /* ---------- Member form ---------- */

  function openMember(id) {
    editingId = id;
    var form = $('#member-form');
    if (!form) return;
    form.reset();
    $('#member-form-error').hidden = true;

    if (id == null) {
      $('#member-modal-title').textContent = 'Add member';
      $('#member-save-btn').textContent = 'Add to board';
      form.elements.status.value = 'Lead';
      form.elements.joinDate.value = localISO();
      form.elements.nextFollowUp.value = addDays(localISO(), 3);
    } else {
      var m = members.find(function (x) { return x.id === id; });
      if (!m) return;
      $('#member-modal-title').textContent = 'Edit member';
      $('#member-save-btn').textContent = 'Save changes';
      var fields = {
        name: m.name, mobile: m.mobile, email: m.email, type: m.type,
        coach: m.coach, status: m.status, joinDate: m.joinDate || '',
        expiryDate: m.expiryDate || '', fee: m.fee == null ? '' : m.fee,
        paid: m.paid == null ? '' : m.paid, nextFollowUp: m.nextFollowUp || '',
        notes: m.notes
      };
      Object.keys(fields).forEach(function (key) {
        if (form.elements[key]) form.elements[key].value = fields[key];
      });
    }
    openModal('member-modal');
  }

  async function onSubmitMember(event) {
    event.preventDefault();
    var form = event.currentTarget;
    var data = new FormData(form);
    var name = clean(data.get('name'));
    var error = $('#member-form-error');

    if (!name) {
      error.textContent = 'Add a name before saving.';
      error.hidden = false;
      form.elements.name.focus();
      return;
    }
    error.hidden = true;

    var payload = {
      name: name,
      mobile: clean(data.get('mobile')),
      email: clean(data.get('email')),
      type: clean(data.get('type')),
      coach: clean(data.get('coach')),
      status: clean(data.get('status')) || 'Active',
      joinDate: data.get('joinDate') || null,
      expiryDate: data.get('expiryDate') || null,
      fee: numberOrNull(data.get('fee')),
      paid: numberOrNull(data.get('paid')),
      nextFollowUp: data.get('nextFollowUp') || null,
      notes: clean(data.get('notes'))
    };

    var button = $('#member-save-btn');
    if (button) {
      button.disabled = true;
      button.textContent = 'Saving...';
    }
    try {
      if (editingId == null) {
        await apiRequest('/members', { method: 'POST', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/members/' + editingId, { method: 'PATCH', body: JSON.stringify(payload) });
      }
      await refreshRemote();
      closeModal('member-modal');
      toast(name + (editingId == null ? ' added to the sheet.' : ' updated.'));
    } catch (err) {
      error.textContent = err.message || 'Could not save to the Google Sheet.';
      error.hidden = false;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = editingId == null ? 'Add to board' : 'Save changes';
      }
    }
  }

  /* ---------- Follow-ups ---------- */

  function renderHistory(m) {
    var box = $('#followup-history');
    if (!box) return;
    var list = m.followUps || [];
    if (!list.length) {
      box.innerHTML = '<p class="owner-empty">No follow-ups logged yet.</p>';
      return;
    }
    box.innerHTML = '<ol class="history-list">' + list.map(function (f) {
      return '<li>' +
        '<time>' + formatDate(f.date) + '</time>' +
        '<p>' + esc(f.note || 'Followed up') + '</p>' +
        (f.nextFollowUp ? '<span>Next: ' + formatDate(f.nextFollowUp) + '</span>' : '') +
      '</li>';
    }).join('') + '</ol>';
  }

  async function openFollowup(id) {
    var m = members.find(function (x) { return x.id === id; });
    if (!m) return;
    followupId = id;
    $('#followup-member').innerHTML =
      '<strong>' + esc(m.name) + '</strong>' +
      '<span>' + esc(m.type || 'No plan') + (m.mobile ? ' · ' + esc(m.mobile) : '') + '</span>';
    var form = $('#followup-form');
    form.reset();
    form.elements.nextFollowUp.value = addDays(localISO(), 7);

    var text = membershipMessage(m);
    if (form.elements.message) form.elements.message.value = text;

    var number = whatsappNumber(m.mobile);
    var hint = $('#followup-message-hint');
    if (hint) {
      hint.textContent = number
        ? 'Review the message, send it on WhatsApp, then save the follow-up.'
        : 'Add a mobile number to this member to open WhatsApp.';
    }
    var waButton = $('#wa-send-btn');
    if (waButton) {
      waButton.disabled = !number;
      waButton.textContent = number ? 'Open WhatsApp' : 'No mobile number';
    }

    $('#followup-history').innerHTML = '<p class="owner-empty">Loading history...</p>';
    openModal('followup-modal');
    try {
      var data = await apiRequest('/followups?memberId=' + encodeURIComponent(id), { method: 'GET' });
      m.followUps = (data.followups || []).map(function (f) {
        return { date: f.date, note: f.note, nextFollowUp: f.nextFollowUp };
      });
    } catch (error) {
      $('#followup-history').innerHTML = '<p class="owner-empty">' + esc(error.message || 'Could not load history.') + '</p>';
      return;
    }
    renderHistory(m);
  }

  function sendFollowupWhatsApp() {
    var m = members.find(function (x) { return x.id === followupId; });
    if (!m) return;
    var form = $('#followup-form');
    var text = clean(form.elements.message && form.elements.message.value) || membershipMessage(m);
    var url = whatsappUrl(m, text);
    if (!url) {
      toast('Add a mobile number for ' + m.name + ' first.');
      return;
    }
    window.open(url, '_blank', 'noopener');
  }

  async function onSubmitFollowup(event) {
    event.preventDefault();
    var m = members.find(function (x) { return x.id === followupId; });
    if (!m) return;
    var data = new FormData(event.currentTarget);
    var note = clean(data.get('note')) || 'Followed up';
    var next = data.get('nextFollowUp') || null;

    var button = event.currentTarget.querySelector('button[type="submit"]');
    if (button) {
      button.disabled = true;
      button.textContent = 'Saving...';
    }
    try {
      await apiRequest('/followups', {
        method: 'POST',
        body: JSON.stringify({ memberId: followupId, note: note, nextFollowUp: next })
      });
      await refreshRemote();
      closeModal('followup-modal');
      toast('Follow-up saved for ' + m.name + '.');
    } catch (error) {
      toast(error.message || 'Could not save the follow-up.');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Save follow-up';
      }
    }
  }

  async function renewMember(id) {
    var m = members.find(function (x) { return x.id === id; });
    if (!m) return;
    var base = m.expiryDate && m.expiryDate > localISO() ? m.expiryDate : localISO();
    var newExpiry = addMonths(base, 1);

    try {
      await apiRequest('/members/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ expiryDate: newExpiry, status: 'Active', renewal: 'Renewed' })
      });
      await apiRequest('/followups', {
        method: 'POST',
        body: JSON.stringify({
          memberId: id,
          note: 'Renewed for one month. New expiry ' + formatDate(newExpiry) + '.',
          nextFollowUp: m.nextFollowUp || null
        })
      });
      await refreshRemote();
      toast(m.name + ' renewed to ' + formatDate(newExpiry) + '.');
    } catch (error) {
      toast(error.message || 'Could not renew this member.');
    }
  }

  async function deleteMember(id) {
    var m = members.find(function (x) { return x.id === id; });
    if (!m) return;
    if (!window.confirm('Remove ' + m.name + ' from the Google Sheet?')) return;
    try {
      await apiRequest('/members/' + id, { method: 'DELETE' });
      await refreshRemote();
      toast(m.name + ' removed.');
    } catch (error) {
      toast(error.message || 'Could not remove this member.');
    }
  }

  /* ---------- CSV ---------- */

  function csvCell(value) {
    var s = value == null ? '' : String(value);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function exportCsv() {
    var rows = members.map(function (m) {
      return [
        m.id, m.name, m.type, m.coach, m.joinDate, m.expiryDate, m.fee, m.paid,
        m.balance, displayStatus(m), m.renewal, m.payment, m.mobile, m.lastVisit,
        m.notes, m.email, m.nextFollowUp, m.lastContact
      ];
    });
    var csv = [CSV_HEADERS].concat(rows)
      .map(function (row) { return row.map(csvCell).join(','); })
      .join('\r\n');
    download('path-members-' + localISO() + '.csv', '\ufeff' + csv);
    toast('CSV exported. Open it in Excel to keep a backup.');
  }

  function parseCsv(text) {
    var rows = [];
    var row = [];
    var cell = '';
    var quoted = false;
    for (var i = 0; i < text.length; i += 1) {
      var c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i += 1; }
          else quoted = false;
        } else {
          cell += c;
        }
      } else if (c === '"') {
        quoted = true;
      } else if (c === ',') {
        row.push(cell); cell = '';
      } else if (c === '\n') {
        row.push(cell); rows.push(row); row = []; cell = '';
      } else if (c !== '\r') {
        cell += c;
      }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  async function importCsv(text) {
    var rows = parseCsv(String(text).replace(/^\ufeff/, ''));
    if (rows.length < 2) { toast('That CSV has no member rows.'); return; }

    var header = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var map = {
      'member id': 'id', 'member name': 'name', 'name': 'name',
      'membership type': 'type', 'trainer / coach': 'coach', 'coach': 'coach',
      'join date': 'joinDate', 'expiry date': 'expiryDate',
      'monthly fee': 'fee', 'amount paid': 'paid', 'balance due': 'balance',
      'status': 'status', 'renewal': 'renewal', 'payment': 'payment',
      'mobile': 'mobile', 'phone': 'mobile', 'last visit': 'lastVisit',
      'notes': 'notes', 'email': 'email', 'next follow-up': 'nextFollowUp',
      'last contact': 'lastContact'
    };
    var keys = header.map(function (h) { return map[h] || null; });
    if (keys.indexOf('name') === -1) {
      toast('Add a Name column to the CSV first.');
      return;
    }
    var present = {};
    keys.forEach(function (key) { if (key) present[key] = true; });

    var records = [];
    rows.slice(1).forEach(function (cells) {
      if (!cells.some(function (c) { return String(c).trim(); })) return;
      var obj = {};
      keys.forEach(function (key, index) {
        if (key) obj[key] = clean(cells[index]);
      });
      if (!obj.name) return;

      records.push({
        id: obj.id ? Number(obj.id) : null,
        payload: {
          name: obj.name,
          mobile: obj.mobile || '',
          email: obj.email || '',
          type: obj.type || '',
          coach: obj.coach || '',
          status: obj.status || 'Active',
          joinDate: normaliseDate(obj.joinDate),
          expiryDate: normaliseDate(obj.expiryDate),
          fee: numberOrNull(obj.fee),
          paid: numberOrNull(obj.paid),
          balance: numberOrNull(obj.balance),
          renewal: obj.renewal || '',
          payment: obj.payment || '',
          lastVisit: normaliseDate(obj.lastVisit),
          notes: obj.notes || '',
          nextFollowUp: normaliseDate(obj.nextFollowUp),
          lastContact: normaliseDate(obj.lastContact)
        }
      });
    });

    if (!records.length) { toast('That CSV has no member rows.'); return; }

    var added = 0;
    var updated = 0;

    for (var index = 0; index < records.length; index += 1) {
      var record = records[index];
      var body = {};
      Object.keys(record.payload).forEach(function (key) {
        if (present[key]) body[key] = record.payload[key];
      });

      try {
        if (record.id && members.some(function (m) { return m.id === record.id; })) {
          await apiRequest('/members/' + record.id, { method: 'PATCH', body: JSON.stringify(body) });
          updated += 1;
        } else {
          await apiRequest('/members', { method: 'POST', body: JSON.stringify(body) });
          added += 1;
        }
      } catch (error) {
        try { await refreshRemote(); } catch (refreshError) { /* keep the message */ }
        toast('Import stopped: ' + (error.message || 'request failed') + '. ' + added + ' added, ' + updated + ' updated so far.');
        return;
      }
    }

    await refreshRemote();
    toast('Imported ' + added + ' new and updated ' + updated + ' member' + (updated === 1 ? '' : 's') + '.');
  }

  /* ---------- Wiring ---------- */

  async function init() {
    var today = $('#owner-today');
    if (today) {
      today.textContent = new Date().toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
      });
    }

    showBoardMessage('Loading members from Google Sheets...');
    updateModeUI();

    $('#add-member-btn').addEventListener('click', function () { openMember(null); });

    $('#owner-board').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-action]');
      if (!btn) return;
      var id = Number(btn.dataset.id);
      var action = btn.dataset.action;
      if (action === 'follow') openFollowup(id);
      else if (action === 'edit') openMember(id);
      else if (action === 'renew') renewMember(id);
      else if (action === 'delete') deleteMember(id);
    });

    $$('.owner-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filter = btn.dataset.filter;
        $$('.owner-tab').forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderBoard();
      });
    });

    $('#owner-search').addEventListener('input', function (event) {
      state.search = event.target.value.trim();
      renderBoard();
    });

    $('#owner-sort').addEventListener('change', function (event) {
      state.sort = event.target.value;
      renderBoard();
    });

    $('#member-form').addEventListener('submit', onSubmitMember);
    $('#followup-form').addEventListener('submit', onSubmitFollowup);
    $('#wa-send-btn').addEventListener('click', sendFollowupWhatsApp);
    $('#login-form').addEventListener('submit', onSubmitLogin);
    $('#export-btn').addEventListener('click', exportCsv);

    $('#import-input').addEventListener('change', function (event) {
      var file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (!file) return;
      file.text().then(importCsv).catch(function () { toast('Could not read that file.'); });
    });

    $('#lock-btn').addEventListener('click', function () {
      if (!remoteReady) { openLogin(''); return; }
      lockBoard();
    });

    $$('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () { closeModal(btn.dataset.close); });
    });

    $$('.owner-modal').forEach(function (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal) closeModal(modal.id);
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        $$('.owner-modal:not([hidden])').forEach(function (m) { closeModal(m.id); });
      }
      if (event.key === 'Tab') {
        var modal = $('.owner-modal:not([hidden])');
        if (!modal) return;
        var focusables = $$('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', modal)
          .filter(function (el) { return el.offsetParent !== null; });
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }
    });

    await startRemote();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); });
  } else {
    init();
  }
})();
