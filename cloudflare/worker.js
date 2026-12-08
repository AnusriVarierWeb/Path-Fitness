/**
 * PATH membership board API
 * A dependency-free Cloudflare Worker that reads and writes a native Google
 * Sheet. Deploy it from the Cloudflare dashboard, then point the owner board at
 * its workers.dev URL.
 *
 * Required variables and secrets in the Worker settings:
 *   SHEET_ID             the native Google Sheet ID
 *   OWNER_PASSCODE       the passcode the owner types on the board
 *   GOOGLE_CLIENT_EMAIL  the service account email
 *   GOOGLE_PRIVATE_KEY   the service account private key (full PEM)
 *
 * Optional:
 *   MEMBERS_TAB          defaults to Members
 *   FOLLOWUPS_TAB        defaults to Follow-ups
 *   ALLOWED_ORIGINS      comma separated browser origins
 *
 * Routes:
 *   GET    /health
 *   GET    /members
 *   POST   /members
 *   PATCH  /members/:id
 *   DELETE /members/:id
 *   GET    /followups?memberId=1
 *   POST   /followups
 *
 * Every route except /health needs the passcode in X-Path-Key or as a Bearer
 * token. The Worker talks to Google with a service account, so no key ever
 * reaches the browser.
 */

const MEMBERS_DEFAULT = 'Members';
const FOLLOWUPS_DEFAULT = 'Follow-ups';
const MEMBER_HEADERS = [
  'Member ID', 'Member Name', 'Membership Type', 'Trainer / Coach',
  'Join Date', 'Expiry Date', 'Monthly Fee', 'Amount Paid', 'Balance Due',
  'Status', 'Days Left', 'Renewal', 'Payment', 'Mobile', 'Last Visit',
  'Notes', 'Email', 'Next Follow-up', 'Last Contact'
];
const FOLLOWUP_HEADERS = [
  'Follow-up ID', 'Member ID', 'Member Name', 'Date', 'Note', 'Next Follow-up'
];
const ERROR_VALUES = new Set(['#REF!', '#N/A', '#VALUE!', '#DIV/0!', '#NAME?', '#NUM!', '#NULL!']);

/* Column letters for the fields the dashboard writes. Derived columns such as
   Balance Due, Days Left, Renewal and Payment are left to the sheet. */
const COLUMN = {
  name: 'B', type: 'C', coach: 'D', joinDate: 'E', expiryDate: 'F',
  fee: 'G', paid: 'H', status: 'J', renewal: 'L', mobile: 'N',
  lastVisit: 'O', notes: 'P', email: 'Q', nextFollowUp: 'R', lastContact: 'S'
};

const DATE_FIELDS = new Set(['joinDate', 'expiryDate', 'lastVisit', 'nextFollowUp', 'lastContact']);
const NUMBER_FIELDS = new Set(['fee', 'paid', 'balance']);
const WRITABLE = Object.keys(COLUMN);

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';

      if (path === '/health') {
        return json({ ok: true, sheet: Boolean(env.SHEET_ID), configured: missingConfig(env).length === 0 }, 200, cors);
      }

      const missing = missingConfig(env);
      if (missing.length) {
        throw new ApiError(500, 'Worker is missing: ' + missing.join(', '));
      }

      requirePasscode(request, env);

      if (path === '/members' && request.method === 'GET') {
        const members = await readMembers(env);
        return json({ members, count: members.length }, 200, cors);
      }

      if (path === '/members' && request.method === 'POST') {
        const body = await readJson(request);
        const member = await createMember(env, body);
        return json({ member }, 201, cors);
      }

      const memberMatch = path.match(/^\/members\/(\d+)$/);
      if (memberMatch && request.method === 'PATCH') {
        const body = await readJson(request);
        const member = await updateMember(env, Number(memberMatch[1]), body);
        return json({ member }, 200, cors);
      }

      if (memberMatch && request.method === 'DELETE') {
        await deleteMember(env, Number(memberMatch[1]));
        return json({ ok: true }, 200, cors);
      }

      if (path === '/followups' && request.method === 'GET') {
        const memberId = Number(new URL(request.url).searchParams.get('memberId')) || null;
        const followups = await readFollowups(env, memberId);
        return json({ followups, count: followups.length }, 200, cors);
      }

      if (path === '/followups' && request.method === 'POST') {
        const body = await readJson(request);
        const result = await createFollowup(env, body);
        return json(result, 201, cors);
      }

      throw new ApiError(404, 'Not found');
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500;
      const message = error instanceof ApiError ? error.message : 'Unexpected error. Check the Worker logs.';
      if (!(error instanceof ApiError)) console.error(error);
      return json({ error: message }, status, cors);
    }
  }
};

/* ---------- CORS and auth ---------- */

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || [
    'https://anusrivarierweb.github.io',
    'http://localhost:4321',
    'http://localhost:8817',
    'http://127.0.0.1:4321',
    'http://127.0.0.1:8817'
  ].join(','))
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  const match = origin && (allowed.includes('*') || allowed.includes(origin));
  return {
    'Access-Control-Allow-Origin': match ? origin : allowed[0] || 'null',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Path-Key,Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function requirePasscode(request, env) {
  const header = request.headers.get('X-Path-Key') || '';
  const bearer = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const supplied = header || bearer;
  if (!supplied || !safeEqual(String(supplied), String(env.OWNER_PASSCODE))) {
    throw new ApiError(401, 'Wrong passcode.');
  }
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let index = 0; index < a.length; index += 1) {
    result |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return result === 0;
}

function missingConfig(env) {
  return ['SHEET_ID', 'OWNER_PASSCODE', 'GOOGLE_CLIENT_EMAIL', 'GOOGLE_PRIVATE_KEY']
    .filter((key) => !env[key] || !String(env[key]).trim());
}

/* ---------- Google auth ---------- */

let tokenCache = { key: '', token: '', expires: 0 };

async function getAccessToken(env) {
  const cacheKey = env.GOOGLE_CLIENT_EMAIL + '|' + String(env.GOOGLE_PRIVATE_KEY).slice(-24);
  if (tokenCache.key === cacheKey && tokenCache.token && Date.now() < tokenCache.expires) {
    return tokenCache.token;
  }

  const assertion = await signJwt(env);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });

  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (error) { /* keep the text */ }
  if (!response.ok || !data.access_token) {
    const detail = data.error_description || data.error || text || 'Token request failed';
    throw new ApiError(500, 'Google sign-in failed. Check GOOGLE_CLIENT_EMAIL and GOOGLE_PRIVATE_KEY. ' + detail);
  }

  const lifetime = Math.max(60, Number(data.expires_in) || 3600);
  tokenCache = {
    key: cacheKey,
    token: data.access_token,
    expires: Date.now() + (lifetime - 60) * 1000
  };
  return data.access_token;
}

async function signJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(JSON.stringify({
    iss: env.GOOGLE_CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const unsigned = header + '.' + claim;
  const key = await importPrivateKey(env.GOOGLE_PRIVATE_KEY);
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned)
  );
  return unsigned + '.' + base64Url(signature);
}

async function importPrivateKey(pem) {
  const body = String(pem)
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  if (!body) throw new ApiError(500, 'GOOGLE_PRIVATE_KEY is empty or malformed.');

  let binary;
  try {
    binary = atob(body);
  } catch (error) {
    throw new ApiError(500, 'GOOGLE_PRIVATE_KEY is not valid base64. Paste the full key including the BEGIN and END lines.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);

  try {
    return await crypto.subtle.importKey(
      'pkcs8',
      bytes,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
  } catch (error) {
    throw new ApiError(500, 'GOOGLE_PRIVATE_KEY could not be imported. Use the PKCS8 JSON key from Google.');
  }
}

function base64Url(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* ---------- Google Sheets helpers ---------- */

function metaKey(env) { return env.SHEET_ID; }
let metaCache = { key: '', sheets: [] };

async function getMeta(env) {
  if (metaCache.key === metaKey(env) && metaCache.sheets.length) return metaCache;
  const data = await googleFetch(
    env,
    `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}?fields=sheets.properties(sheetId,title)`
  );
  metaCache = {
    key: metaKey(env),
    sheets: (data.sheets || []).map((sheet) => sheet.properties)
  };
  return metaCache;
}

async function googleFetch(env, url, init = {}) {
  const token = await getAccessToken(env);
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {})
    }
  });

  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (error) { /* keep the text */ }

  if (!response.ok) {
    const detail = (data && data.error && data.error.message) || text || response.statusText;
    if (response.status === 403) {
      throw new ApiError(403, 'Google denied access. Share the native Google Sheet with the service account as Editor. ' + detail);
    }
    if (response.status === 404) {
      throw new ApiError(404, 'Google Sheet not found. Use the ID of a native Google Sheet, not an uploaded .xlsx file. ' + detail);
    }
    throw new ApiError(response.status, detail);
  }

  return data || {};
}

function quoteTab(name) {
  return "'" + String(name).replace(/'/g, "''") + "'";
}

function membersTab(env) { return env.MEMBERS_TAB || MEMBERS_DEFAULT; }
function followupsTab(env) { return env.FOLLOWUPS_TAB || FOLLOWUPS_DEFAULT; }

function valuesUrl(env, range) {
  return `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}/values/${encodeURIComponent(range)}`;
}

async function readRange(env, range) {
  const data = await googleFetch(env, valuesUrl(env, range) + '?valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS');
  return data.values || [];
}

async function updateRange(env, range, values) {
  return googleFetch(env, valuesUrl(env, range) + '?valueInputOption=USER_ENTERED', {
    method: 'PUT',
    body: JSON.stringify({ range, majorDimension: 'ROWS', values })
  });
}

async function appendRange(env, range, values) {
  return googleFetch(
    env,
    valuesUrl(env, range) + ':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS',
    { method: 'POST', body: JSON.stringify({ range, majorDimension: 'ROWS', values }) }
  );
}

async function batchUpdateValues(env, data) {
  return googleFetch(env, `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data })
  });
}

async function sheetBatchUpdate(env, requests) {
  return googleFetch(env, `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests })
  });
}

/* ---------- Members ---------- */

async function readMembers(env) {
  const tab = quoteTab(membersTab(env));
  const rows = await readRange(env, `${tab}!A1:S`);

  if (!rows.length) {
    throw new ApiError(500, `The ${membersTab(env)} tab is empty. Add the header row from the PATH workbook.`);
  }

  await ensureMemberHeaders(env, rows[0]);

  return rows
    .slice(1)
    .filter((row) => row && row.some((cell) => cellText(cell) !== ''))
    .map(rowToMember)
    .filter((member) => member.id);
}

async function ensureMemberHeaders(env, headerRow) {
  const tab = quoteTab(membersTab(env));
  const writes = [];
  const expected = [
    [16, 'Email'],
    [17, 'Next Follow-up'],
    [18, 'Last Contact']
  ];
  expected.forEach(([index, title]) => {
    if (!cellText(headerRow[index])) {
      const column = String.fromCharCode(65 + index);
      writes.push({ range: `${tab}!${column}1`, values: [[title]] });
    }
  });
  if (writes.length) {
    try {
      await batchUpdateValues(env, writes);
    } catch (error) {
      /* Reading still works if the service account only has view access. */
    }
  }
}

function rowToMember(row) {
  const cells = Array.from(row || []);
  const get = (index) => (index < cells.length ? cells[index] : null);
  return {
    id: toInteger(get(0)),
    name: cellText(get(1)),
    type: cellText(get(2)),
    coach: cellText(get(3)),
    joinDate: cellDate(get(4)),
    expiryDate: cellDate(get(5)),
    fee: cellNumber(get(6)),
    paid: cellNumber(get(7)),
    balance: cellNumber(get(8)),
    status: cellText(get(9)),
    renewal: cellText(get(11)),
    payment: cellText(get(12)),
    mobile: cellText(get(13)),
    lastVisit: cellDate(get(14)),
    notes: cellText(get(15)),
    email: cellText(get(16)),
    nextFollowUp: cellDate(get(17)),
    lastContact: cellDate(get(18)),
    followUps: []
  };
}

async function createMember(env, body) {
  const name = cellText(body && body.name);
  if (!name) throw new ApiError(400, 'A member name is required.');

  const members = await readMembers(env);
  const id = members.reduce((max, member) => Math.max(max, member.id || 0), 0) + 1;
  const member = normalisePayload(body, id);
  const tab = quoteTab(membersTab(env));

  await appendRange(env, `${tab}!A1:S1`, [memberToRow(member)]);
  return member;
}

async function updateMember(env, id, body) {
  const tab = quoteTab(membersTab(env));
  const rows = await readRange(env, `${tab}!A1:A`);
  const index = rows.findIndex((row, rowIndex) => rowIndex > 0 && toInteger(row && row[0]) === id);
  if (index < 0) throw new ApiError(404, `Member ${id} was not found on the sheet.`);

  const updates = [];
  WRITABLE.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(body || {}, field)) return;
    const value = field === 'name' ? cellText(body[field]) : toSheetValue(field, body[field]);
    if (field === 'name' && !value) throw new ApiError(400, 'A member name cannot be empty.');
    updates.push({
      range: `${tab}!${COLUMN[field]}${index + 1}`,
      values: [[value]]
    });
  });

  if (!updates.length) throw new ApiError(400, 'Nothing to update.');
  await batchUpdateValues(env, updates);

  const refreshed = await readRange(env, `${tab}!A${index + 1}:S${index + 1}`);
  return rowToMember(refreshed[0] || []);
}

async function deleteMember(env, id) {
  const tab = quoteTab(membersTab(env));
  const rows = await readRange(env, `${tab}!A1:A`);
  const index = rows.findIndex((row, rowIndex) => rowIndex > 0 && toInteger(row && row[0]) === id);
  if (index < 0) throw new ApiError(404, `Member ${id} was not found on the sheet.`);

  const meta = await getMeta(env);
  const sheet = meta.sheets.find((item) => item.title === membersTab(env));
  if (!sheet) throw new ApiError(500, `The ${membersTab(env)} tab was not found.`);

  await sheetBatchUpdate(env, [{
    deleteDimension: {
      range: {
        sheetId: sheet.sheetId,
        dimension: 'ROWS',
        startIndex: index,
        endIndex: index + 1
      }
    }
  }]);
  return { ok: true };
}

function normalisePayload(body, id) {
  const source = body || {};
  const member = {
    id,
    name: cellText(source.name),
    type: cellText(source.type),
    coach: cellText(source.coach),
    joinDate: cellDate(source.joinDate),
    expiryDate: cellDate(source.expiryDate),
    fee: cellNumber(source.fee),
    paid: cellNumber(source.paid),
    balance: null,
    status: cellText(source.status) || 'Active',
    renewal: cellText(source.renewal),
    payment: cellText(source.payment),
    mobile: cellText(source.mobile),
    lastVisit: cellDate(source.lastVisit),
    notes: cellText(source.notes),
    email: cellText(source.email),
    nextFollowUp: cellDate(source.nextFollowUp),
    lastContact: cellDate(source.lastContact),
    followUps: []
  };
  return member;
}

function memberToRow(member) {
  return [
    member.id,
    member.name,
    member.type,
    member.coach,
    member.joinDate || '',
    member.expiryDate || '',
    member.fee == null ? '' : member.fee,
    member.paid == null ? '' : member.paid,
    '',
    member.status || 'Active',
    '',
    member.renewal || '',
    member.payment || '',
    member.mobile || '',
    member.lastVisit || '',
    member.notes || '',
    member.email || '',
    member.nextFollowUp || '',
    member.lastContact || ''
  ];
}

/* ---------- Follow-ups ---------- */

async function ensureFollowups(env) {
  const title = followupsTab(env);
  let meta = await getMeta(env);
  let sheet = meta.sheets.find((item) => item.title === title);

  if (!sheet) {
    await sheetBatchUpdate(env, [{ addSheet: { properties: { title } } }]);
    metaCache = { key: '', sheets: [] };
    meta = await getMeta(env);
    sheet = meta.sheets.find((item) => item.title === title);
    if (!sheet) throw new ApiError(500, 'Could not create the ' + title + ' tab.');
  }

  const tab = quoteTab(title);
  const header = await readRange(env, `${tab}!A1:F1`);
  if (!header.length || !cellText(header[0] && header[0][0])) {
    await updateRange(env, `${tab}!A1:F1`, [FOLLOWUP_HEADERS]);
  }

  return { title, tab, sheetId: sheet.sheetId };
}

async function readFollowups(env, memberId) {
  const { tab } = await ensureFollowups(env);
  const rows = await readRange(env, `${tab}!A1:F`);
  const followups = rows
    .slice(1)
    .filter((row) => row && row.some((cell) => cellText(cell) !== ''))
    .map(rowToFollowup)
    .filter((item) => item.id)
    .filter((item) => !memberId || item.memberId === memberId)
    .reverse();
  return followups;
}

function rowToFollowup(row) {
  const cells = Array.from(row || []);
  const get = (index) => (index < cells.length ? cells[index] : null);
  return {
    id: toInteger(get(0)),
    memberId: toInteger(get(1)),
    memberName: cellText(get(2)),
    date: cellDate(get(3)),
    note: cellText(get(4)),
    nextFollowUp: cellDate(get(5))
  };
}

async function createFollowup(env, body) {
  const memberId = toInteger(body && body.memberId);
  if (!memberId) throw new ApiError(400, 'A memberId is required.');

  const { tab } = await ensureFollowups(env);
  const rows = await readRange(env, `${tab}!A:F`);
  const nextId = rows
    .slice(1)
    .reduce((max, row) => Math.max(max, toInteger(row && row[0]) || 0), 0) + 1;

  const memberRows = await readRange(env, `${quoteTab(membersTab(env))}!A1:B`);
  const memberIndex = memberRows.findIndex(
    (row, index) => index > 0 && toInteger(row && row[0]) === memberId
  );
  const memberName = memberIndex > 0
    ? cellText(memberRows[memberIndex] && memberRows[memberIndex][1])
    : '';

  const today = todayISO();
  const followup = {
    id: nextId,
    memberId,
    memberName,
    date: cellDate(body && body.date) || today,
    note: cellText(body && body.note).slice(0, 4000) || 'Followed up',
    nextFollowUp: cellDate(body && body.nextFollowUp)
  };

  await appendRange(env, `${tab}!A1:F1`, [[
    followup.id,
    followup.memberId,
    followup.memberName,
    followup.date,
    followup.note,
    followup.nextFollowUp || ''
  ]]);

  if (memberIndex > 0) {
    const memberTab = quoteTab(membersTab(env));
    const updates = [{ range: `${memberTab}!S${memberIndex + 1}`, values: [[today]] }];
    if (followup.nextFollowUp) {
      updates.push({ range: `${memberTab}!R${memberIndex + 1}`, values: [[followup.nextFollowUp]] });
    }
    await batchUpdateValues(env, updates);
  }

  return { followup };
}

/* ---------- Values ---------- */

function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  const text = String(value).trim();
  return ERROR_VALUES.has(text) ? '' : text;
}

function cellNumber(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = cellText(value).replace(/[,\s₹]/g, '');
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function toInteger(value) {
  const parsed = cellNumber(value);
  return parsed == null ? null : Math.trunc(parsed);
}

function cellDate(value) {
  if (value == null || value === '') return null;

  if (typeof value === 'number') return serialToISO(value);

  const text = cellText(value);
  if (!text) return null;

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);

  const dmy = text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return null;
}

function serialToISO(serial) {
  if (!Number.isFinite(serial) || serial < 1) return null;
  const millis = Math.round((serial - 25569) * 86400 * 1000);
  const date = new Date(millis);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function toSheetValue(field, value) {
  if (DATE_FIELDS.has(field)) return cellDate(value) || '';
  if (NUMBER_FIELDS.has(field)) {
    const number = cellNumber(value);
    return number == null ? '' : number;
  }
  return cellText(value);
}

function todayISO() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

/* ---------- Request helpers ---------- */

async function readJson(request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('not an object');
    }
    return body;
  } catch (error) {
    throw new ApiError(400, 'Send a JSON object body.');
  }
}

function json(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(cors || {})
    }
  });
}
