// ===== Settings =====
const ADMIN_GMAILS = [
  'ivymaeanggabas26@gmail.com',
  'lorenacero63@gmail.com',
  'ariessolania@gmail.com',
  'kristinealianic11@gmail.com',
];
const BUCKET = 'uploads';

// ===== Supabase client =====
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ===== Helpers =====
const $ = (sel) => document.querySelector(sel);
const app = document.getElementById('app');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function token() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); // 32 characters
}
function fmtSize(bytes) {
  let n = Number(bytes) || 0;
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}
function fmtDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString();
}
function folderUrl(tok) {
  return `${location.origin}${location.pathname}#/folder/${tok}`;
}
function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2 });
}
function flash(text, type) {
  const el = $('#msg');
  if (el) el.innerHTML = `<div class="alert alert-${type === 'ok' ? 'ok' : 'error'}">${esc(text)}</div>`;
}
// Sorts each folder's files by id so the order stays the same
function normalize(rows) {
  return (rows || []).map((r) => ({ ...r, files: (r.files || []).sort((a, b) => a.id - b.id) }));
}

// Only the logged-in user is kept in this browser
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};

function logout() {
  localStorage.removeItem('sfo_session');
  location.hash = '#/';
  route();
}

// ===== Router =====
function route() {
  const user = store.get('sfo_session', null);
  const m = location.hash.match(/^#\/folder\/([a-f0-9]{32})$/i);

  $('#userbox').innerHTML = user
    ? `<span>${esc(user.name)} · ${user.role === 'admin' ? 'Organizer' : 'Student'}</span><button class="btn btn-ghost" id="logout">Logout</button>`
    : '';
  const lo = $('#logout');
  if (lo) lo.onclick = logout;

  if (m) return renderPublic(m[1]);
  if (!user) return renderLogin();
  if (user.role === 'admin') return renderOrganizer();
  return renderStudent(user);
}
window.addEventListener('hashchange', route);

// ===== Login =====
function renderLogin() {
  app.innerHTML = `
    <div class="auth-shell">
      <aside class="auth-brand">
        <div class="auth-logo">📁</div>
        <h1>Student File Organizer</h1>
        <p>Submit your files in folders, track their status, and share each folder with a QR code.</p>
        <ul class="auth-points">
          <li>✔ Upload several files in one folder</li>
          <li>✔ Organizer review with one click</li>
          <li>✔ QR code opens the folder on any phone</li>
        </ul>
      </aside>
      <section class="auth-form-wrap">
        <form class="auth-form" id="login">
          <div>
            <h2>Sign in</h2>
            <p class="muted">Use your full name and Gmail. No password needed.</p>
          </div>
          <label>Full name <input id="name" autocomplete="name" placeholder="Juan Dela Cruz"></label>
          <label>Gmail <input id="gmail" type="email" placeholder="yourname@gmail.com"></label>
          <div id="msg"></div>
          <button class="btn btn-primary btn-block" id="login-btn" type="submit">Continue</button>
        </form>
      </section>
    </div>`;

  $('#login').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('#name').value.trim();
    const gmail = $('#gmail').value.trim().toLowerCase();
    if (!name) return flash('Please enter your full name.', 'error');
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(gmail)) return flash('Gmail must end with @gmail.com', 'error');

    const btn = $('#login-btn');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    const { data, error } = await sb.from('users')
      .upsert({ name, gmail }, { onConflict: 'gmail' })
      .select('id')
      .single();

    if (error) {
      btn.disabled = false;
      btn.textContent = 'Continue';
      return flash('Login failed: ' + error.message, 'error');
    }
    store.set('sfo_session', { id: data.id, name, gmail, role: ADMIN_GMAILS.includes(gmail) ? 'admin' : 'student' });
    location.hash = '#/';
    route();
  };
}

// ===== Dashboard header =====
function dashHeader(user, subtitle) {
  const label = user && user.role === 'admin' ? 'Organizer' : 'Student';
  return `
    <div class="dash-head">
      <div>
        <p class="eyebrow">${label} dashboard</p>
        <h2>Welcome, ${esc(user ? user.name : '')}</h2>
        <p>${subtitle}</p>
      </div>
    </div>`;
}

// ===== Student =====
function renderStudent(user) {
  app.innerHTML = `${dashHeader(user, 'Submit folders and track their status.')}
    <div class="grid-2">
      <section class="card">
        <h2>Submit a new folder</h2>
        <form id="upload-form" class="stack">
          <label>Folder name <input id="folder" placeholder="e.g. Enrollment Documents"></label>
          <label>Notes <textarea id="notes" rows="3" placeholder="Optional notes for the organizer"></textarea></label>
          <label>Files (you can select several) <input id="files" type="file" multiple></label>
          <div id="msg"></div>
          <button class="btn btn-primary btn-block" id="submit-btn" type="submit">Submit folder</button>
        </form>
      </section>
      <section>
        <h2>My folders</h2>
        <div id="list" class="stack"></div>
      </section>
    </div>`;

  $('#upload-form').onsubmit = (e) => submitFolder(e, user);
  loadMyFolders(user);
}

async function loadMyFolders(user) {
  drawLoading();
  const { data, error } = await sb.from('requests')
    .select('*, files(*)')
    .eq('gmail', user.gmail)
    .order('created_at', { ascending: false });
  if (error) return showListError(error.message);
  drawList(normalize(data), false);
}

async function submitFolder(e, user) {
  e.preventDefault();
  const folder = $('#folder').value.trim();
  const notes = $('#notes').value.trim();
  const picked = [...$('#files').files];

  if (!folder) return flash('Folder name is required.', 'error');
  if (!picked.length) return flash('Please choose at least one file.', 'error');

  const btn = $('#submit-btn');
  btn.disabled = true;
  btn.textContent = 'Uploading...';
  let requestId = null;

  try {
    const { data: req, error } = await sb.from('requests')
      .insert({ user_id: user.id, name: user.name, gmail: user.gmail, folder_name: folder, notes, status: 'PENDING' })
      .select()
      .single();
    if (error) throw error;
    requestId = req.id;

    for (const f of picked) {
      const safe = f.name.replace(/[^A-Za-z0-9._-]/g, '_');
      const path = `${requestId}/${token()}_${safe}`;

      const up = await sb.storage.from(BUCKET).upload(path, f);
      if (up.error) throw up.error;

      const ins = await sb.from('files').insert({
        request_id: requestId,
        file_name: f.name,
        file_path: path,
        file_size: f.size,
      });
      if (ins.error) throw ins.error;
    }

    e.target.reset();
    flash('Submitted! Status: PENDING. Waiting for the organizer.', 'ok');
    loadMyFolders(user);
  } catch (err) {
    // Remove the half-created folder so it doesn't stay as an empty PENDING entry
    if (requestId) await sb.from('requests').delete().eq('id', requestId);
    flash('Upload failed: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit folder';
  }
}

// ===== Organizer =====
let orgFilter = 'ALL';
let orgSearch = '';
let allRows = [];

function renderOrganizer() {
  app.innerHTML = `
    ${dashHeader(store.get('sfo_session', null), 'Review folders and generate QR codes.')}
    <div class="page-head">
      <h2>All folders</h2>
      <button class="btn" data-refresh="1">Refresh</button>
    </div>
    <div class="stats">
      <div class="card stat"><span id="st-all">0</span>Total folders</div>
      <div class="card stat"><span id="st-pending">0</span>Pending</div>
      <div class="card stat"><span id="st-org">0</span>Organized</div>
    </div>
    <div class="toolbar">
      <div class="tabs">
        ${['ALL', 'PENDING', 'ORGANIZED'].map((t) =>
          `<button class="tab ${t === orgFilter ? 'tab-active' : ''}" data-filter="${t}">${t}</button>`).join('')}
      </div>
      <input class="search" id="search" placeholder="Search name, Gmail, folder..." value="${esc(orgSearch)}">
    </div>
    <div id="list" class="stack"></div>`;

  $('#search').oninput = (e) => { orgSearch = e.target.value; drawOrganizer(); };
  loadAll();
}

async function loadAll() {
  drawLoading();
  const { data, error } = await sb.from('requests')
    .select('*, files(*)')
    .order('created_at', { ascending: false });
  if (error) return showListError(error.message);
  allRows = normalize(data);
  drawOrganizer();
}

function drawOrganizer() {
  const q = orgSearch.trim().toLowerCase();
  const stAll = $('#st-all');
  if (!stAll) return;

  stAll.textContent = allRows.length;
  $('#st-pending').textContent = allRows.filter((r) => r.status !== 'ORGANIZED').length;
  $('#st-org').textContent = allRows.filter((r) => r.status === 'ORGANIZED').length;

  const rows = allRows.filter((r) => {
    const statusOk = orgFilter === 'ALL'
      || (orgFilter === 'PENDING' ? r.status !== 'ORGANIZED' : r.status === 'ORGANIZED');
    const searchOk = !q || [r.name, r.gmail, r.folder_name, r.notes || ''].some((v) => v.toLowerCase().includes(q));
    return statusOk && searchOk;
  });
  drawList(rows, true);
}

async function markOrganized(id) {
  const row = allRows.find((x) => String(x.id) === String(id));
  if (!row) return;
  const { error } = await sb.from('requests')
    .update({ status: 'ORGANIZED', qr_token: row.qr_token || token() })
    .eq('id', row.id);
  if (error) return alert('Could not update this folder: ' + error.message);
  loadAll();
}

// ===== Shared list and cards =====
function drawLoading() {
  const el = $('#list');
  if (el) el.innerHTML = '<p class="muted">Loading...</p>';
}

function showListError(message) {
  const el = $('#list');
  if (el) el.innerHTML = `<div class="alert alert-error">Could not load folders: ${esc(message)}</div>`;
}

function drawList(rows, isOrganizer) {
  const el = $('#list');
  if (!el) return;
  if (!rows.length) {
    el.innerHTML = `<p class="muted card">${isOrganizer ? 'No folders match.' : 'You have not submitted any folders yet.'}</p>`;
    return;
  }
  el.innerHTML = rows.map((r) => folderCard(r, isOrganizer)).join('');
}

function folderCard(r, isOrganizer) {
  const organized = r.status === 'ORGANIZED';
  const link = organized && r.qr_token ? folderUrl(r.qr_token) : '';
  return `
    <article class="card folder-card">
      <div class="folder-head">
        <div>
          <h3>📁 ${esc(r.folder_name)}</h3>
          <small class="muted">${fmtDate(r.created_at)}${isOrganizer ? ` · ${esc(r.name)} (${esc(r.gmail)})` : ''}</small>
        </div>
        <span class="badge ${organized ? 'badge-ok' : 'badge-pending'}">${esc(r.status)}</span>
      </div>
      ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
      <h4>Files (${r.files.length})</h4>
      <ul class="file-list">${r.files.map(fileRow).join('') || '<li class="muted">No files.</li>'}</ul>
      ${link ? `
        <div class="qr-box">
          <div class="qr">${qrSvg(link)}</div>
          <div class="qr-info">
            <strong>QR code for this folder</strong>
            <p class="muted small">Scanning opens this folder and shows all its files.</p>
            <a class="small break" href="${esc(link)}" target="_blank">${esc(link)}</a>
          </div>
        </div>` : ''}
      ${isOrganizer && !organized
        ? `<button class="btn btn-primary" data-organize="${esc(r.id)}">Mark as Organized & Generate QR</button>`
        : ''}
    </article>`;
}

function fileRow(f) {
  return `
    <li class="file-row">
      <span class="file-name">📄 ${esc(f.file_name)}</span>
      <span class="muted small">${fmtSize(f.file_size)}</span>
      <button class="btn btn-small" data-dl="${esc(f.file_path)}" data-name="${esc(f.file_name)}">Download</button>
    </li>`;
}

async function downloadFile(path, name) {
  const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
  try {
    const res = await fetch(data.publicUrl);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    alert('Download failed: ' + err.message);
  }
}

// ===== Public folder page (QR target) =====
async function renderPublic(tok) {
  app.innerHTML = '<p class="muted">Loading folder...</p>';

  const { data, error } = await sb.from('requests')
    .select('*, files(*)')
    .eq('qr_token', tok)
    .eq('status', 'ORGANIZED')
    .maybeSingle();

  if (error || !data) {
    app.innerHTML = `
      <div class="card login-card">
        <h2>Folder unavailable</h2>
        <p class="muted">Folder not found, or it has not been organized yet.</p>
      </div>`;
    return;
  }

  const r = normalize([data])[0];
  app.innerHTML = `
    <div class="public-wrap">
      <section class="card">
        <div class="folder-head">
          <div>
            <h2>📁 ${esc(r.folder_name)}</h2>
            <small class="muted">Student: ${esc(r.name)} · ${fmtDate(r.created_at)}</small>
          </div>
          <span class="badge badge-ok">${esc(r.status)}</span>
        </div>
        ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
      </section>
      <section class="card">
        <h3>Files (${r.files.length})</h3>
        <ul class="file-list">${r.files.map(fileRow).join('') || '<li class="muted">No files in this folder.</li>'}</ul>
      </section>
    </div>`;
}

// ===== Event handling =====
app.addEventListener('click', (e) => {
  const dl = e.target.closest('[data-dl]');
  if (dl) return downloadFile(dl.dataset.dl, dl.dataset.name);

  const org = e.target.closest('[data-organize]');
  if (org) return markOrganized(org.dataset.organize);

  const tab = e.target.closest('[data-filter]');
  if (tab) {
    orgFilter = tab.dataset.filter;
    renderOrganizer();
    return;
  }

  if (e.target.closest('[data-refresh]')) loadAll();
});

route();
