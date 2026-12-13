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

/**
 * Ekstrak token dari request header (Authorization / x-access-token)
 */
function extractToken(req) {
  const authHeader = req.headers['authorization'] || req.headers['x-access-token'];
  if (authHeader && typeof authHeader === 'string') {
    if (authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return authHeader.trim();
  }
  return null;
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
  getJwtSecret,
  generateToken,
  extractToken,
  optionalAuth,
  requireAuth,
  requireAdmin,
  requireSuperAdmin,
  isSuperAdmin
};

