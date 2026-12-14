/**
 * ========================================================
 * SERVER ENGINE - SINGGAH SANA MUSIK
 * Node.js + Express + Supabase Cloud + CORS + JWT
 * ========================================================
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { db } = require('./db/supabase');

const authRouter = require('./routes/auth');
const itemsRouter = require('./routes/items');
const bookingsRouter = require('./routes/bookings');
const accountingRouter = require('./routes/accounting');
const reportsRouter = require('./routes/reports');
const { verifyCookieSession, clearAuthCookie, isSuperAdmin } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

// Nonaktifkan header X-Powered-By agar tidak membocorkan teknologi server
app.disable('x-powered-by');

// 0. SECURITY HEADERS MIDDLEWARE (Anti-Clickjacking, Anti-Sniffing, XSS Shield)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (process.env.VERCEL || req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://wejwtgpqhttcpctudpkp.supabase.co https://*.vercel.app https://singgah-sana-musik.my.id https://www.singgah-sana-musik.my.id; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; frame-src 'none'; form-action 'self';"
  );
  next();
});

// 1. CORS MIDDLEWARE (Membatasi origin ke host lokal, jaringan terpercaya, & domain resmi)
app.use(cors({
  origin: (origin, callback) => {
    const allowedExtra = process.env.ALLOWED_ORIGIN;
    if (
      !origin ||
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(origin) ||
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
      /^https:\/\/(www\.)?singgah-sana-musik\.my\.id$/i.test(origin) ||
      (allowedExtra && origin === allowedExtra)
    ) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-access-token']
}));

const multer = require('multer');
const upload = multer({
  limits: {
    fileSize: 5 * 1024 * 1024, // Maksimal 5MB per file upload
    files: 2,
    fields: 30
  }
});

// 2. REWRITE AWAL (/admin/api/... -> /api/...) & BODY PARSERS (Dengan batasan ukuran untuk mencegah DoS payload besar)
app.use((req, res, next) => {
  if (req.url.startsWith('/admin/api/')) {
    req.url = req.url.replace('/admin/api/', '/api/');
  }
  next();
});
app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ extended: false, limit: '512kb' }));
app.use(['/api/items', '/api/items.php', '/api/inventory.php', '/api/studios.php', '/api/auth', '/api/auth.php'], (req, res, next) => {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.startsWith('multipart/form-data')) {
    return upload.any()(req, res, next);
  }
  return next();
});
app.use(['/api/bookings', '/api/bookings.php', '/api/accounting', '/api/accounting.php', '/api/reports', '/api/reports.php'], (req, res, next) => {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.startsWith('multipart/form-data')) {
    return upload.none()(req, res, next);
  }
  return next();
});

// 2a. SANITASI PROTOTYPE POLLUTION & NULL-BYTE INJECTION PADA INPUT REQUEST
function stripDangerousKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) obj[i] = stripDangerousKeys(obj[i]);
    return obj;
  }
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete obj[key];
    } else if (typeof obj[key] === 'string') {
      obj[key] = obj[key].replace(/\0/g, '');
    } else if (typeof obj[key] === 'object') {
      stripDangerousKeys(obj[key]);
    }
  }
  return obj;
}
app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') stripDangerousKeys(req.body);
  if (req.query && typeof req.query === 'object') stripDangerousKeys(req.query);
  next();
});

// 2b. IN-MEMORY RATE LIMITER (Anti Brute-Force Login & Spam Request)
const rateStore = new Map();
function getTrustedClientIp(req) {
  if (process.env.VERCEL) {
    const xff = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff.replace('::ffff:', '');
  }
  return String(req.socket?.remoteAddress || '127.0.0.1').replace('::ffff:', '');
}
function createRateLimiter({ windowMs, max, keyPrefix, message }) {
  return (req, res, next) => {
    const ip = getTrustedClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let entry = rateStore.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
    }
    entry.count += 1;
    rateStore.set(key, entry);

    if (rateStore.size > 10000) {
      for (const [k, v] of rateStore.entries()) {
        if (now > v.resetAt) rateStore.delete(k);
      }
    }

    if (entry.count > max) {
      return res.status(429).json({
        status: 'error',
        message: message || 'Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba lagi.'
      });
    }
    next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: 'auth',
  message: 'Terlalu banyak percobaan login/registrasi dari IP Anda. Silakan coba lagi dalam 15 menit.'
});
const bookingCreateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyPrefix: 'booking',
  message: 'Batas pembuatan pesanan sementara tercapai. Silakan tunggu beberapa menit.'
});
const apiGlobalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  keyPrefix: 'global',
  message: 'Terlalu banyak permintaan ke server. Harap perlambat aktivitas.'
});
const publicLookupLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 45,
  keyPrefix: 'lookup',
  message: 'Terlalu banyak pencarian jadwal/invoice. Silakan coba lagi beberapa menit lagi.'
});

app.use('/api', apiGlobalLimiter);
app.use(['/api/auth/login', '/api/auth/register', '/api/auth/admins', '/api/auth/users/password', '/api/auth/admins/password', '/api/auth.php/login', '/api/auth.php/register'], authLimiter);
app.use(['/api/auth', '/api/auth.php'], (req, res, next) => {
  const act = String(req.query.action || req.body?.action || '').toLowerCase();
  if (['login', 'register', 'create_admin', 'update_password', 'reset_password'].includes(act)) {
    return authLimiter(req, res, next);
  }
  next();
});
app.use(['/api/bookings/create', '/api/bookings.php/create'], bookingCreateLimiter);
app.use(['/api/bookings', '/api/bookings.php'], (req, res, next) => {
  const act = String(req.query.action || req.body?.action || '').toLowerCase();
  if (req.method === 'POST' && (act === 'create' || !act)) return bookingCreateLimiter(req, res, next);
  if (req.method === 'GET' && (!act || act === 'list' || act === 'check_conflict')) return publicLookupLimiter(req, res, next);
  next();
});

// 3. API LOGGER (Request & Latency)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (req.url.startsWith('/api')) {
      console.log(`[API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
    }
  });
  next();
});

// 4. API ROUTES (Mendukung Endpoint Modern & Alias .php untuk Kompatibilitas)
// Pastikan seluruh response API selalu fresh / real-time (tidak di-cache browser atau CDN)
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

app.use('/api/auth', authRouter);
app.use('/api/auth.php', authRouter);

app.use('/api/items', itemsRouter);
app.use('/api/items.php', itemsRouter);
app.use('/api/inventory.php', itemsRouter);
app.use('/api/studios.php', itemsRouter);

app.use('/api/bookings', bookingsRouter);
app.use('/api/bookings.php', bookingsRouter);

app.use('/api/accounting', accountingRouter);
app.use('/api/accounting.php', accountingRouter);

app.use('/api/reports', reportsRouter);
app.use('/api/reports.php', reportsRouter);

// 5. BLOKIR AKSES KE FILE SENSITIF & SOURCE CODE BACKEND + PROTEKSI SERVER-SIDE PANEL ADMIN
app.use(async (req, res, next) => {
  let decodedPath = '';
  try {
    decodedPath = path.posix.normalize(decodeURIComponent(req.path || '').replace(/\\/g, '/')).toLowerCase();
  } catch (e) {
    return res.status(400).send('400 Bad Request');
  }
  const forbiddenPrefixes = ['/db/', '/routes/', '/middleware/', '/config/', '/api/', '/node_modules/', '/.'];
  const forbiddenFiles = ['/server.js', '/package.json', '/package-lock.json', '/vercel.json', '/dev.cmd', '/database.sql', '/schema.sql'];
  const forbiddenExts = ['.env', '.sql', '.php', '.cmd', '.sh', '.bak', '.log', '.json', '.md', '.yml', '.yaml', '.ts', '.map', '.htaccess', '.vercelignore'];

  if (
    decodedPath.includes('..') ||
    forbiddenPrefixes.some(p => decodedPath.startsWith(p) || decodedPath.includes('/.')) ||
    forbiddenFiles.includes(decodedPath) ||
    forbiddenExts.some(ext => decodedPath.endsWith(ext))
  ) {
    return res.status(403).send('403 Forbidden - Akses ke berkas sistem dilindungi.');
  }

  // Proteksi Server-Side untuk seluruh halaman /admin & /admin/*.html sebelum express.static mengirim HTML apa pun
  if (decodedPath === '/admin' || decodedPath.startsWith('/admin/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Vary', 'Cookie');

    const sessionUser = await verifyCookieSession(req);
    if (!sessionUser) {
      clearAuthCookie(req, res);
      return res.redirect(302, '/login.html');
    }
    if (sessionUser.role !== 'admin') {
      return res.redirect(302, '/index.html');
    }
    if ((decodedPath === '/admin/customers.html' || decodedPath === '/admin/admins.html') && !isSuperAdmin(sessionUser)) {
      return res.redirect(302, '/admin/index.html');
    }
    if (decodedPath === '/admin' || decodedPath === '/admin/') {
      return res.sendFile(path.join(__dirname, 'admin', 'index.html'));
    }
  }

  next();
});

// Static Files (Hanya file publik HTML, CSS, JS, dan uploads gambar)
app.use(express.static(path.join(__dirname), {
  dotfiles: 'deny',
  index: ['index.html'],
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    const normalized = filePath.replace(/\\/g, '/').toLowerCase();
    if (normalized.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    } else if (normalized.endsWith('/js/xlsx.full.min.js')) {
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    } else if (!process.env.VERCEL && /\.(css|js)$/i.test(normalized)) {
      // Di localhost, nonaktifkan cache agresif agar update CSS/JS langsung terbaca
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (/\.(css|js|png|jpe?g|gif|webp|svg|ico|woff2?)$/i.test(normalized)) {
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    }
  }
}));

// Route root mengarah ke index.html
app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/struk.html', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'struk.html'));
});

// 6. GLOBAL ERROR HANDLER (Jangan membocorkan stack trace internal ke client)
app.use((err, req, res, next) => {
  console.error('[SERVER ERROR]', err);
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ status: 'error', message: 'Ukuran file terlalu besar! Maksimal 5MB.' });
  }
  if (err && (err.name === 'MulterError' || String(err.code || '').startsWith('LIMIT_'))) {
    return res.status(400).json({ status: 'error', message: 'Format formulir atau unggahan file tidak diperbolehkan.' });
  }
  res.status(err.status || 500).json({
    status: 'error',
    message: 'Terjadi kesalahan pada server. Silakan coba lagi.'
  });
});

// 7. START SERVER (Hanya listen port saat jalan lokal; di Vercel export Express app)
if (!process.env.VERCEL) {
  const server = app.listen(PORT, () => {
    console.log('========================================================');
    console.log(`  🎵 SINGGAH SANA MUSIK ENGINE BERJALAN DI PORT ${PORT}`);
    console.log('========================================================');
    console.log(`  🌐 Website Portal : http://localhost:${PORT}`);
    console.log(`  🔐 Halaman Login  : http://localhost:${PORT}/login.html`);
    console.log(`  📊 Admin Portal   : http://localhost:${PORT}/admin/index.html`);
    console.log('--------------------------------------------------------');
    console.log(`  ☁️  Database Mode  : ${db.isCloud() ? 'Supabase Cloud PostgreSQL' : 'In-Memory DB (Siap Sinkron Supabase)'}`);
    console.log('  🛡️  Security Shield: Rate Limit, Helmet Headers, Strict RBAC & Anti-Exposure Aktif');
    console.log('========================================================\n');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error('\n========================================================');
      console.error(`  ⚠️  PORT ${PORT} SUDAH DIGUNAKAN (EADDRINUSE)!`);
      console.error('========================================================');
      console.error(`  Server Singgah Sana Musik sebenarnya SUDAH BERJALAN di port ${PORT}.`);
      console.error(`  Silakan langsung buka browser di:`);
      console.error(`  👉 http://localhost:${PORT}`);
      console.error(`  👉 http://localhost:${PORT}/admin/index.html`);
      console.error('--------------------------------------------------------');
      console.error(`  Jika ingin me-restart server secara manual, matikan proses lama:`);
      console.error(`  Stop-Process -Name node -Force  (di PowerShell)`);
      console.error('========================================================\n');
    } else {
      console.error('Server error:', err);
    }
  });
}

module.exports = app;
