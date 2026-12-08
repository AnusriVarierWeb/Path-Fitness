/* ==========================================================================
   PATH owner dashboard
   Local demo data layer. Members are seeded from members-seed.js and saved in
   localStorage. The same shape is ready for the Google Sheets connection.
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'pathfitness.members.v1';
  var SEED = Array.isArray(window.PATH_MEMBERS_SEED) ? window.PATH_MEMBERS_SEED : [];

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

  function saveMembers(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (error) {
      /* Private mode or a full store: keep working in memory. */
    }
  }

  function loadMembers() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed.map(normalise);
      }
    } catch (error) {
      /* Fall through to the seed. */
    }
    var seeded = SEED.map(normalise);
    saveMembers(seeded);
    return seeded;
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
          '<button type="button" class="member-action primary" data-action="follow" data-id="' + m.id + '">Follow up</button>' +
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

  function onSubmitMember(event) {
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

    if (editingId == null) {
      var id = members.reduce(function (max, m) { return Math.max(max, m.id); }, 0) + 1;
      members.push(normalise(Object.assign({ id: id, followUps: [] }, payload)));
      toast(name + ' added to the board.');
    } else {
      var existing = members.find(function (x) { return x.id === editingId; });
      if (!existing) return;
      Object.assign(existing, payload);
      toast(name + ' updated.');
    }

    saveMembers(members);
    closeModal('member-modal');
    render();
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

  function openFollowup(id) {
    var m = members.find(function (x) { return x.id === id; });
    if (!m) return;
    followupId = id;
    $('#followup-member').innerHTML =
      '<strong>' + esc(m.name) + '</strong>' +
      '<span>' + esc(m.type || 'No plan') + (m.mobile ? ' · ' + esc(m.mobile) : '') + '</span>';
    var form = $('#followup-form');
    form.reset();
    form.elements.nextFollowUp.value = addDays(localISO(), 7);
    renderHistory(m);
    openModal('followup-modal');
  }

  function onSubmitFollowup(event) {
    event.preventDefault();
    var m = members.find(function (x) { return x.id === followupId; });
    if (!m) return;
    var data = new FormData(event.currentTarget);
    var note = clean(data.get('note')) || 'Followed up';
    var next = data.get('nextFollowUp') || null;

    m.followUps = m.followUps || [];
    m.followUps.unshift({ date: localISO(), note: note, nextFollowUp: next });
    m.lastContact = localISO();
    m.nextFollowUp = next;

    saveMembers(members);
    closeModal('followup-modal');
    render();
    toast('Follow-up saved for ' + m.name + '.');
  }

  function renewMember(id) {
    var m = members.find(function (x) { return x.id === id; });
    if (!m) return;
    var base = m.expiryDate && m.expiryDate > localISO() ? m.expiryDate : localISO();
    m.expiryDate = addMonths(base, 1);
    m.status = 'Active';
    m.renewal = 'Renewed';
    m.followUps = m.followUps || [];
    m.followUps.unshift({
      date: localISO(),
      note: 'Renewed for one month. New expiry ' + formatDate(m.expiryDate) + '.',
      nextFollowUp: m.nextFollowUp || null
    });
    saveMembers(members);
    render();
    toast(m.name + ' renewed to ' + formatDate(m.expiryDate) + '.');
  }

  function deleteMember(id) {
    var m = members.find(function (x) { return x.id === id; });
    if (!m) return;
    if (!window.confirm('Remove ' + m.name + ' from the board? This only affects this browser demo.')) return;
    members = members.filter(function (x) { return x.id !== id; });
    saveMembers(members);
    render();
    toast(m.name + ' removed.');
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

  function importCsv(text) {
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

    var added = 0;
    var updated = 0;
    rows.slice(1).forEach(function (cells) {
      if (!cells.some(function (c) { return String(c).trim(); })) return;
      var obj = {};
      keys.forEach(function (key, index) {
        if (key) obj[key] = clean(cells[index]);
      });
      if (!obj.name) return;

      var id = obj.id ? Number(obj.id) : null;
      var payload = {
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
      };

      var existing = id ? members.find(function (m) { return m.id === id; }) : null;
      if (existing) {
        Object.keys(payload).forEach(function (key) {
          if (present[key]) existing[key] = payload[key];
        });
        updated += 1;
      } else {
        var newId = id && !members.some(function (m) { return m.id === id; })
          ? id
          : members.reduce(function (max, m) { return Math.max(max, m.id); }, 0) + 1;
        members.push(normalise(Object.assign({ id: newId, followUps: [] }, payload)));
        added += 1;
      }
    });

    saveMembers(members);
    render();
    toast('Imported ' + added + ' new and updated ' + updated + ' member' + (updated === 1 ? '' : 's') + '.');
  }

  /* ---------- Wiring ---------- */

  function init() {
    var today = $('#owner-today');
    if (today) {
      today.textContent = new Date().toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
      });
    }

    members = loadMembers();
    render();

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
    $('#export-btn').addEventListener('click', exportCsv);

    $('#import-input').addEventListener('change', function (event) {
      var file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (!file) return;
      file.text().then(importCsv).catch(function () { toast('Could not read that file.'); });
    });

    $('#reset-demo-btn').addEventListener('click', function () {
      if (!window.confirm('Reset the board to the original 39 members? This clears local changes.')) return;
      try { localStorage.removeItem(STORAGE_KEY); } catch (error) {}
      members = loadMembers();
      render();
      toast('Demo data reset to the sheet.');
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
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
