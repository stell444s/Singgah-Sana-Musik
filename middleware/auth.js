/**
 * ========================================================
 * AUTH & JWT MIDDLEWARE - SINGGAH SANA MUSIK
 * Menangani Verifikasi JSON Web Token (JWT) & Role Admin Guard
 * ========================================================
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { db } = require('../db/supabase');

const INSECURE_PLACEHOLDER_SECRETS = new Set([
  'singgah_sana_jwt_secret_2026_super_secure',
  'your_super_secret_jwt_random_string_here',
  'secret',
  'changeme'
]);

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(48).toString('hex');

function getJwtSecret() {
  const envSecret = String(process.env.JWT_SECRET || '').trim();
  if (envSecret && envSecret.length >= 24 && !INSECURE_PLACEHOLDER_SECRETS.has(envSecret)) {
    return envSecret;
  }
  const seedKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '').trim();
  if (seedKey) {
    return crypto
      .createHmac('sha256', `${seedKey}:singgah-sana-jwt-v2`)
      .update(String(process.env.SUPABASE_URL || 'singgah-sana-musik'))
      .digest('hex');
  }
  return RUNTIME_FALLBACK_SECRET;
}

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/**
 * Buat token JWT baru untuk pengguna
 */
function generateToken(user) {
  const adminRole = (user.id === 1 || user.email === 'admin@singgahsana.com' || user.admin_role === 'Super Admin')
    ? 'Super Admin'
    : (user.admin_role || 'Admin Operasional');
  const payload = {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
    admin_role: user.role === 'admin' ? adminRole : undefined,
    no_hp: user.no_hp || ''
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN, algorithm: 'HS256' });
}

const AUTH_COOKIE_NAME = 'ssm_auth_token';

function parseCookieValue(req, name) {
  const raw = req && req.headers ? req.headers.cookie : '';
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.split(';');
  for (let i = 0; i < parts.length; i++) {
    const idx = parts[i].indexOf('=');
    if (idx === -1) continue;
    const k = parts[i].slice(0, idx).trim();
    if (k === name) {
      const val = parts[i].slice(idx + 1).trim();
      try { return decodeURIComponent(val); } catch (e) { return val; }
    }
  }
  return null;
}

function isSecureRequest(req) {
  if (process.env.VERCEL) return true;
  if (req && req.secure) return true;
  const xfp = String((req && req.headers && req.headers['x-forwarded-proto']) || '').split(',')[0].trim().toLowerCase();
  return xfp === 'https';
}

function setAuthCookie(req, res, token) {
  if (!res || !token) return;
  const secureAttr = isSecureRequest(req) ? '; Secure' : '';
  const cookieStr = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secureAttr}`;
  res.setHeader('Set-Cookie', cookieStr);
}

function clearAuthCookie(req, res) {
  if (!res) return;
  const secureAttr = isSecureRequest(req) ? '; Secure' : '';
  const cookieStr = `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureAttr}`;
  res.setHeader('Set-Cookie', cookieStr);
}

/**
 * Ekstrak token dari request header (Authorization / x-access-token) atau HttpOnly cookie
 */
function extractToken(req) {
  const authHeader = req.headers['authorization'] || req.headers['x-access-token'];
  if (authHeader && typeof authHeader === 'string') {
    if (authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return authHeader.trim();
  }
  return parseCookieValue(req, AUTH_COOKIE_NAME);
}

/**
 * Verifikasi sesi langsung dari HttpOnly cookie (untuk server-side guard halaman /admin/*.html)
 */
async function verifyCookieSession(req) {
  const token = parseCookieValue(req, AUTH_COOKIE_NAME);
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (await db.isTokenRevokedAsync(token, decoded)) return null;
    return decoded;
  } catch (err) {
    return null;
  }
}

/**
 * Middleware: Cek autentikasi (Opsional / Lampirkan user jika token valid)
 */
async function optionalAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (await db.isTokenRevokedAsync(token, decoded)) {
      req.user = null;
    } else {
      req.user = decoded;
    }
  } catch (err) {
    req.user = null;
  }
  next();
}

/**
 * Middleware: Wajib login (Strict Auth)
 */
async function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({
      status: 'error',
      message: 'Akses ditolak. Token autentikasi JWT tidak ditemukan!'
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (await db.isTokenRevokedAsync(token, decoded)) {
      return res.status(401).json({
        status: 'error',
        message: 'Sesi login Anda telah diakhiri. Silakan login kembali.'
      });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      status: 'error',
      message: 'Token tidak valid atau telah kedaluwarsa. Silakan login kembali.'
    });
  }
}

function isSuperAdmin(user) {
  if (!user || user.role !== 'admin') return false;
  if (Number(user.id) === 1 || String(user.email || '').toLowerCase() === 'admin@singgahsana.com') return true;
  return user.admin_role === 'Super Admin';
}

/**
 * Middleware: Khusus Administrator
 */
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user && req.user.role === 'admin') {
      return next();
    }
    return res.status(403).json({
      status: 'error',
      message: 'Akses terlarang. Fitur ini hanya dapat diakses oleh Administrator!'
    });
  });
}

/**
 * Middleware: Khusus Super Admin (Pemilik / Pengelola Penuh)
 */
function requireSuperAdmin(req, res, next) {
  requireAdmin(req, res, () => {
    if (isSuperAdmin(req.user)) {
      return next();
    }
    return res.status(403).json({
      status: 'error',
      message: 'Akses ditolak: Hak akses Admin Operasional (Kasir) tidak diizinkan melakukan tindakan ini!'
    });
  });
}

module.exports = {
  AUTH_COOKIE_NAME,
  getJwtSecret,
  generateToken,
  extractToken,
  setAuthCookie,
  clearAuthCookie,
  verifyCookieSession,
  optionalAuth,
  requireAuth,
  requireAdmin,
  requireSuperAdmin,
  isSuperAdmin
};

