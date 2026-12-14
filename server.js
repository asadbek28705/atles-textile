// Atles Textile — tiny Node.js server (no dependencies), for a VPS without PHP.
// Serves the site and handles the contact form at POST /api/send.php (same URL as the PHP version).
//
// Run:  TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=123,456 PORT=3000 node server.js
// Put it behind nginx (proxy_pass http://127.0.0.1:3000) and keep it alive with pm2 or systemd.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
// load .env (KEY=value lines) if present — keeps the bot token out of the code
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {}
const PORT = +process.env.PORT || 3000;
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHATS = (process.env.TELEGRAM_CHAT_ID || '').split(',').map(s => s.trim()).filter(Boolean);
const API = process.env.TELEGRAM_API || 'https://api.telegram.org';

const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8'};
const BLOCKED = /^\/(server\.js|api\/|\.)|\/\./; // never serve code, api sources or dotfiles
const LANGS = {uz: "O'zbekcha", ru: 'Русский', en: 'English'};
const hits = new Map(); // ip -> last send time

const json = (res, code, data) => { res.writeHead(code, {'Content-Type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(data)); };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

async function handleSend(req, res) {
  if (!TOKEN || !CHATS.length) return json(res, 500, {ok: false, error: 'config'});
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 20000) return json(res, 413, {ok: false}); }
  let b = {}; try { b = JSON.parse(raw); } catch (e) {}
  if (b.website) return json(res, 200, {ok: true}); // honeypot

  const name = clip(b.name, 100), phone = clip(b.phone, 40), message = clip(b.message, 2000);
  if (name.length < 2 || phone.replace(/\D/g, '').length < 7) return json(res, 400, {ok: false, error: 'validation'});

  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (Date.now() - (hits.get(ip) || 0) < 20000) return json(res, 429, {ok: false, error: 'rate'});
  hits.set(ip, Date.now());

  const time = new Date().toLocaleString('ru-RU', {timeZone: 'Asia/Tashkent'});
  const text = ['🧵 Yangi ariza — atles saytidan', '', `👤 Ism: ${name}`, `📞 Telefon: ${phone}`,
    `💬 Xabar: ${message || '—'}`, '', `🌐 Til: ${LANGS[b.lang] || '—'}`, `🕒 ${time} (Toshkent)`].join('\n');
  try {
    const rs = await Promise.all(CHATS.map(chat_id => fetch(`${API}/bot${TOKEN}/sendMessage`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chat_id, text, disable_web_page_preview: true})
    }).then(r => r.json())));
    if (rs.some(r => !r.ok)) { console.error('Telegram error', rs); return json(res, 502, {ok: false, error: 'telegram'}); }
    json(res, 200, {ok: true});
  } catch (e) { console.error(e); json(res, 502, {ok: false, error: 'network'}); }
}

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/api/send.php') {
    if (req.method !== 'POST') return json(res, 405, {ok: false, error: 'method'});
    return handleSend(req, res);
  }
  if (BLOCKED.test(url)) { res.writeHead(404); return res.end('Not found'); }
  const file = path.join(ROOT, path.normalize(url === '/' ? '/index.html' : url));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=604800'});
    res.end(data);
  });
}).listen(PORT, () => console.log(`Atles site on http://localhost:${PORT}`));
