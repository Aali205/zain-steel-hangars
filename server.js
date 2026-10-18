'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const portArg = process.argv.find((a) => a.startsWith('--port='));
const PORT = Number(portArg ? portArg.slice(7) : process.env.PORT) || 3000;
const SESSION_HOURS = 12;
const ASSET_VERSION = Date.now().toString(36);

const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, 'data', 'db.json');
const SEED_FILE = path.join(ROOT, 'data', 'seed.json');
const VIEWS = path.join(ROOT, 'views');
const IMG_DIR = path.join(ROOT, 'uploads', 'images');
const FILE_DIR = path.join(ROOT, 'uploads', 'attachments');

fs.mkdirSync(IMG_DIR, { recursive: true });
fs.mkdirSync(FILE_DIR, { recursive: true });

/* Admin password: the ADMIN_PASSWORD environment variable, or (for local use only)
   a random one kept in data/.admin-password, which is never committed. */
const PASSWORD_FILE = path.join(ROOT, 'data', '.admin-password');

function resolveAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (process.env.NODE_ENV === 'production') {
    console.error('Set the ADMIN_PASSWORD environment variable before starting in production.');
    process.exit(1);
  }
  if (fs.existsSync(PASSWORD_FILE)) return fs.readFileSync(PASSWORD_FILE, 'utf8').trim();
  const generated = crypto.randomBytes(9).toString('base64url');
  fs.writeFileSync(PASSWORD_FILE, generated + '\n', { mode: 0o600 });
  console.log('A local admin password was created. Find it in data/.admin-password');
  return generated;
}

const ADMIN_PASSWORD = resolveAdminPassword();

/* ---------------- data store ---------------- */

function loadDb() {
  if (!fs.existsSync(DATA_FILE)) fs.copyFileSync(SEED_FILE, DATA_FILE);
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

let db = loadDb();

function saveDb() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

const newId = () => crypto.randomBytes(6).toString('hex');

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function removeUploadedImage(url) {
  if (typeof url === 'string' && url.startsWith('/uploads/images/')) {
    fs.rm(path.join(IMG_DIR, path.basename(url)), { force: true }, () => {});
  }
}

/* ---------------- uploads ---------------- */

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const ATTACH_EXT = ['.pdf', '.dwg', '.dxf', '.jpg', '.jpeg', '.png'];

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: IMG_DIR,
    filename: (req, file, cb) => cb(null, newId() + Date.now().toString(36) + IMAGE_TYPES[file.mimetype]),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(IMAGE_TYPES[file.mimetype])),
});

const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: FILE_DIR,
    filename: (req, file, cb) => cb(null, newId() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ATTACH_EXT.includes(path.extname(file.originalname).toLowerCase())),
});

/* ---------------- sessions ---------------- */

const sessions = new Map();

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((p) => p.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])
  );
}

function isAdmin(req) {
  const token = parseCookies(req.headers.cookie).zs_admin;
  const expires = token && sessions.get(token);
  if (!expires) return false;
  if (expires < Date.now()) { sessions.delete(token); return false; }
  return true;
}

function requireAdmin(req, res, next) {
  if (isAdmin(req)) return next();
  res.status(401).json({ error: 'Please log in again.' });
}

function passwordMatches(input) {
  const a = crypto.createHash('sha256').update(String(input)).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

/* ---------------- simple rate limit for public forms ---------------- */

const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip + req.path;
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    list.push(now);
    hits.set(key, list);
    next();
  };
}

/* ---------------- app ---------------- */

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use(express.json({ limit: '200kb' }));
app.use('/uploads/images', express.static(IMG_DIR, { maxAge: '30d' }));
app.use(express.static(path.join(ROOT, 'public'), {
  maxAge: '1h',
  index: false,
  // icons.svg is referenced without a version stamp, so make browsers revalidate it (cheap 304 when unchanged).
  setHeaders: (res, filePath) => { if (filePath.endsWith('icons.svg')) res.setHeader('Cache-Control', 'no-cache'); },
}));

/* ---------------- pages ---------------- */

const PAGES = {
  '/': 'home',
  '/hangars': 'hangars',
  '/about': 'about',
  '/products': 'products',
  '/services': 'services',
  '/quality': 'quality',
  '/gallery': 'gallery',
  '/contact': 'contact',
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function render(page) {
  const read = (f) => fs.readFileSync(path.join(VIEWS, f), 'utf8');
  const s = db.settings;
  const tokens = {
    phone: s.phone,
    phoneHref: s.phone.replace(/[^\d+]/g, ''),
    whatsappHref: 'https://wa.me/' + s.whatsapp.replace(/\D/g, ''),
    email: s.email,
    address: s.address_en,
    hours: s.hours_en,
    mapQuery: encodeURIComponent(s.mapQuery),
    year: String(new Date().getFullYear()),
    v: ASSET_VERSION,
  };
  let html = read('layout.html')
    .replace('{{header}}', () => read('partials/header.html'))
    .replace('{{footer}}', () => read('partials/footer.html'))
    .replace('{{content}}', () => read(`pages/${page}.html`));
  const meta = html.match(/<!--meta title="([^"]*)" description="([^"]*)"-->/);
  html = html
    .replace('{{title}}', meta ? meta[1] : 'Zain Steel')
    .replace('{{description}}', meta ? meta[2] : '')
    .replace('{{page}}', page)
    .replace(`data-nav="${page}"`, `data-nav="${page}" aria-current="page"`)
    .replace('{{siteJson}}', () => JSON.stringify(publicSettings()).replace(/</g, '\\u003c'));
  return html
    .replace(/\{\{(\w+)\}\}/g, (m, k) => (k in tokens ? escapeHtml(tokens[k]) : m))
    // Stamp the icon sprite like the CSS/JS so browsers can't keep serving a stale copy after an update.
    .replace(/\/img\/icons\.svg(?=#)/g, `/img/icons.svg?v=${ASSET_VERSION}`);
}

function publicSettings() {
  return db.settings;
}

for (const [route, page] of Object.entries(PAGES)) {
  app.get(route, (req, res) => res.type('html').send(render(page)));
}

app.get('/admin', (req, res) => res.sendFile(path.join(VIEWS, 'admin.html')));

/* ---------------- public API ---------------- */

app.get('/api/settings', (req, res) => res.json(publicSettings()));
app.get('/api/products', (req, res) => res.json(db.products));
app.get('/api/gallery', (req, res) => res.json({ categories: db.galleryCategories, projects: db.projects }));

function saveMessage(msg) {
  db.messages.unshift({ id: newId(), createdAt: new Date().toISOString(), read: false, ...msg });
  saveDb();
}

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

app.post('/api/quote', rateLimit(5, 10 * 60 * 1000), attachmentUpload.single('attachment'), (req, res) => {
  const b = req.body || {};
  const msg = {
    type: 'quote',
    name: clean(b.name, 120),
    company: clean(b.company, 160),
    email: clean(b.email, 160),
    phone: clean(b.phone, 40),
    product: clean(b.product, 160),
    grade: clean(b.grade, 120),
    message: clean(b.message, 4000),
    attachment: req.file ? req.file.filename : null,
    attachmentName: req.file ? clean(req.file.originalname, 200) : null,
  };
  if (!msg.name || !msg.phone || !emailOk(msg.email) || !msg.message) {
    if (req.file) fs.rm(req.file.path, { force: true }, () => {});
    return res.status(400).json({ error: 'Please fill in all required fields.' });
  }
  saveMessage(msg);
  res.json({ ok: true });
});

app.post('/api/inquiry', rateLimit(5, 10 * 60 * 1000), (req, res) => {
  const b = req.body || {};
  const msg = {
    type: 'inquiry',
    name: clean(b.name, 120),
    email: clean(b.email, 160),
    subject: clean(b.subject, 160),
    message: clean(b.message, 4000),
  };
  if (!msg.name || !emailOk(msg.email) || !msg.message) return res.status(400).json({ error: 'Please fill in all required fields.' });
  saveMessage(msg);
  res.json({ ok: true });
});

/* ---------------- admin API ---------------- */

app.post('/api/admin/login', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  if (!passwordMatches(req.body?.password || '')) return res.status(401).json({ error: 'Wrong password.' });
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_HOURS * 3600 * 1000);
  res.setHeader('Set-Cookie', `zs_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${req.secure ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  sessions.delete(parseCookies(req.headers.cookie).zs_admin);
  res.setHeader('Set-Cookie', 'zs_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => res.json({ loggedIn: isAdmin(req) }));

app.get('/api/admin/data', requireAdmin, (req, res) => res.json(db));

app.get('/api/admin/attachments/:file', requireAdmin, (req, res) => {
  const file = path.join(FILE_DIR, path.basename(req.params.file));
  if (!fs.existsSync(file)) return res.sendStatus(404);
  res.download(file);
});

/* Generic CRUD for collections that carry an image. */
function imageCollection(route, key, fields, validate) {
  const pick = (body) => Object.fromEntries(fields.map(([f, max]) => [f, clean(body[f], max)]));

  app.post(`/api/admin/${route}`, requireAdmin, imageUpload.single('image'), (req, res) => {
    const item = { id: newId(), ...pick(req.body || {}) };
    const error = validate(item);
    if (error || !req.file) {
      if (req.file) fs.rm(req.file.path, { force: true }, () => {});
      return res.status(400).json({ error: error || 'Please choose a photo (JPG, PNG or WEBP, up to 8 MB).' });
    }
    item.image = '/uploads/images/' + req.file.filename;
    db[key].push(item);
    saveDb();
    res.json(item);
  });

  app.put(`/api/admin/${route}/:id`, requireAdmin, imageUpload.single('image'), (req, res) => {
    const item = db[key].find((x) => x.id === req.params.id);
    if (!item) return res.sendStatus(404);
    const next = { ...item, ...pick(req.body || {}) };
    const error = validate(next);
    if (error) {
      if (req.file) fs.rm(req.file.path, { force: true }, () => {});
      return res.status(400).json({ error });
    }
    if (req.file) {
      removeUploadedImage(item.image);
      next.image = '/uploads/images/' + req.file.filename;
    }
    Object.assign(item, next);
    saveDb();
    res.json(item);
  });

  app.delete(`/api/admin/${route}/:id`, requireAdmin, (req, res) => {
    const idx = db[key].findIndex((x) => x.id === req.params.id);
    if (idx < 0) return res.sendStatus(404);
    removeUploadedImage(db[key][idx].image);
    db[key].splice(idx, 1);
    saveDb();
    res.json({ ok: true });
  });
}

imageCollection(
  'products',
  'products',
  [['name_en', 120], ['name_ar', 120], ['desc_en', 400], ['desc_ar', 400]],
  (p) => (!p.name_en || !p.name_ar ? 'Please enter the product name in English and Arabic.' : null)
);

imageCollection(
  'projects',
  'projects',
  [['title_en', 140], ['title_ar', 140], ['categoryId', 40], ['location_en', 80], ['location_ar', 80]],
  (p) => {
    if (!p.title_en || !p.title_ar) return 'Please enter the project title in English and Arabic.';
    if (!db.galleryCategories.some((c) => c.id === p.categoryId)) return 'Please choose a gallery section.';
    return null;
  }
);

const ICONS = ['gate', 'roof', 'retractable', 'door', 'hangar', 'cold', 'elevator', 'stairs', 'garden', 'steel'];

function pickCategory(body) {
  return {
    name_en: clean(body.name_en, 80),
    name_ar: clean(body.name_ar, 80),
    icon: ICONS.includes(body.icon) ? body.icon : 'steel',
  };
}

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const c = pickCategory(req.body || {});
  if (!c.name_en || !c.name_ar) return res.status(400).json({ error: 'Please enter the section name in English and Arabic.' });
  const item = { id: newId(), ...c };
  db.galleryCategories.push(item);
  saveDb();
  res.json(item);
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const item = db.galleryCategories.find((x) => x.id === req.params.id);
  if (!item) return res.sendStatus(404);
  const c = pickCategory(req.body || {});
  if (!c.name_en || !c.name_ar) return res.status(400).json({ error: 'Please enter the section name in English and Arabic.' });
  Object.assign(item, c);
  saveDb();
  res.json(item);
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const used = db.projects.filter((p) => p.categoryId === req.params.id).length;
  if (used) return res.status(409).json({ error: `This section still has ${used} project(s). Move or delete them first.` });
  db.galleryCategories = db.galleryCategories.filter((x) => x.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const b = req.body || {};
  const keys = ['phone', 'whatsapp', 'email', 'address_en', 'address_ar', 'hours_en', 'hours_ar', 'mapQuery', 'linkedin', 'facebook', 'instagram', 'youtube'];
  const next = { ...db.settings };
  for (const k of keys) if (k in b) next[k] = clean(b[k], 300);
  if (!emailOk(next.email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  for (const k of ['linkedin', 'facebook', 'instagram', 'youtube']) {
    if (next[k] && !/^https:\/\/[^\s"'<>]+$/i.test(next[k])) return res.status(400).json({ error: `The ${k} link must start with https://` });
  }
  db.settings = next;
  saveDb();
  res.json(db.settings);
});

app.patch('/api/admin/messages/:id', requireAdmin, (req, res) => {
  const m = db.messages.find((x) => x.id === req.params.id);
  if (!m) return res.sendStatus(404);
  m.read = Boolean(req.body?.read);
  saveDb();
  res.json(m);
});

app.delete('/api/admin/messages/:id', requireAdmin, (req, res) => {
  const m = db.messages.find((x) => x.id === req.params.id);
  if (!m) return res.sendStatus(404);
  if (m.attachment) fs.rm(path.join(FILE_DIR, path.basename(m.attachment)), { force: true }, () => {});
  db.messages = db.messages.filter((x) => x !== m);
  saveDb();
  res.json({ ok: true });
});

/* ---------------- errors ---------------- */

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large.' : 'Upload failed.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

app.use((req, res) => res.status(404).type('html').send(render('notfound')));

app.listen(PORT, () => console.log(`Zain Steel website running on http://localhost:${PORT}`));
