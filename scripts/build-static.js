'use strict';

/*
 * Builds a static copy of the public website into dist/ for GitHub Pages.
 * The admin panel and form uploads need the Node server, so they are left out;
 * on the static copy the quote form hands the request to WhatsApp instead.
 *
 * Usage: node scripts/build-static.js [basePath]    e.g. /zain-steel
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BASE = (process.argv[2] || '/zain-steel').replace(/\/$/, '');
const PORT = 3199;
const ORIGIN = `http://localhost:${PORT}`;

const PAGES = { '/': 'index', '/hangars': 'hangars', '/about': 'about', '/products': 'products', '/services': 'services', '/quality': 'quality', '/gallery': 'gallery', '/contact': 'contact', '/__missing__': '404' };
const SKIP = new Set(['css/admin.css', 'js/admin.js']);

function rewrite(html) {
  return html
    .replace('<html lang="en" dir="ltr">', `<html lang="en" dir="ltr" data-base="${BASE}" data-static>`)
    .replace(/(href|src|content)="\/(?!\/)/g, `$1="${BASE}/`);
}

function copyDir(from, to, rel = '') {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const relPath = rel ? `${rel}/${entry.name}` : entry.name;
    if (SKIP.has(relPath)) continue;
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(dest, { recursive: true });
      copyDir(src, dest, relPath);
    } else {
      fs.copyFileSync(src, dest);
    }
  }
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { await fetch(ORIGIN + '/api/settings'); return; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error('Server did not start');
}

async function main() {
  const server = spawn(process.execPath, [path.join(ROOT, 'server.js'), `--port=${PORT}`], { stdio: 'ignore' });
  try {
    await waitForServer();
    // Clear the previous build but keep dist/.git, which publishes to the GitHub Pages repository.
    fs.mkdirSync(DIST, { recursive: true });
    for (const entry of fs.readdirSync(DIST)) {
      if (entry !== '.git') fs.rmSync(path.join(DIST, entry), { recursive: true, force: true });
    }
    fs.mkdirSync(path.join(DIST, 'api'), { recursive: true });

    copyDir(path.join(ROOT, 'public'), DIST);
    const uploads = path.join(ROOT, 'uploads', 'images');
    if (fs.existsSync(uploads)) {
      fs.mkdirSync(path.join(DIST, 'uploads', 'images'), { recursive: true });
      copyDir(uploads, path.join(DIST, 'uploads', 'images'));
    }

    for (const [route, name] of Object.entries(PAGES)) {
      const html = await (await fetch(ORIGIN + route)).text();
      fs.writeFileSync(path.join(DIST, `${name}.html`), rewrite(html));
    }
    for (const name of ['products', 'gallery']) {
      const json = await (await fetch(`${ORIGIN}/api/${name}`)).text();
      fs.writeFileSync(path.join(DIST, 'api', `${name}.json`), json);
    }
    fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
    console.log(`Static site written to dist/ (base path ${BASE})`);
  } finally {
    server.kill();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
