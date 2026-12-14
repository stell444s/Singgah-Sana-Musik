/**
 * ========================================================
 * AUTH ROUTES - SINGGAH SANA MUSIK
 * Login, Registrasi, Cek Sesi JWT, & Logout
 * ========================================================
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { db } = require('../db/supabase');
const { generateToken, extractToken, getJwtSecret, setAuthCookie, clearAuthCookie } = require('../middleware/auth');
const jwt = require('jsonwebtoken');

// Pelacak kegagalan login per email (Anti Brute-Force terdistribusi di luar rate-limit IP)
const failedLoginMap = new Map();
const MAX_LOGIN_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

function getLoginLockRemainingMs(emailKey) {
  const entry = failedLoginMap.get(emailKey);
  if (!entry) return 0;
  const now = Date.now();
  if (entry.lockUntil && now < entry.lockUntil) {
    return entry.lockUntil - now;
  }
  if (now - entry.firstFailAt > LOGIN_LOCK_MS) {
    failedLoginMap.delete(emailKey);
    return 0;
  }
  return 0;
}

function recordLoginFailure(emailKey) {
  const now = Date.now();
  let entry = failedLoginMap.get(emailKey);
  if (!entry || (now - entry.firstFailAt > LOGIN_LOCK_MS)) {
    entry = { count: 0, firstFailAt: now, lockUntil: 0 };
  }
  entry.count += 1;
  if (entry.count >= MAX_LOGIN_FAILS) {
    entry.lockUntil = now + LOGIN_LOCK_MS;
  }
  failedLoginMap.set(emailKey, entry);
  if (failedLoginMap.size > 5000) {
    const firstKey = failedLoginMap.keys().next().value;
    failedLoginMap.delete(firstKey);
  }
}

function clearLoginFailures(emailKey) {
  failedLoginMap.delete(emailKey);
}

function hasUnsafeHtmlChars(str) {
  return /[<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(String(str || ''));
}

// Helper controller untuk Login
async function handleLogin(req, res) {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password.trim()) {
      return res.status(400).json({ status: 'error', message: 'Email dan kata sandi wajib diisi!' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();
    if (cleanEmail.length > 150 || cleanPass.length > 128) {
      return res.status(400).json({ status: 'error', message: 'Panjang email atau kata sandi tidak valid!' });
    }

    const lockRemMs = getLoginLockRemainingMs(cleanEmail);
    if (lockRemMs > 0) {
      const waitMin = Math.max(1, Math.ceil(lockRemMs / 60000));
      return res.status(429).json({
        status: 'error',
        message: `Terlalu banyak percobaan login gagal untuk akun ini. Silakan coba lagi dalam ${waitMin} menit.`
      });
    }

    let user = await db.findUserByEmail(cleanEmail);
    // Hanya izinkan fallback admin lokal saat mode in-memory (non-cloud)
    if (!user && !db.isCloud() && cleanEmail === 'admin@singgahsana.com') {
      const devAdminPass = process.env.ADMIN_DEFAULT_PASSWORD;
      if (devAdminPass) {
        user = {
          id: 1,
          nama: 'Admin Studio',
          email: 'admin@singgahsana.com',
          role: 'admin',
          password_hash: bcrypt.hashSync(devAdminPass, 10),
          no_hp: '081234567890'
        };
      }
    }

    if (!user) {
      recordLoginFailure(cleanEmail);
      return res.status(401).json({ status: 'error', message: 'Email atau kata sandi tidak cocok. Silakan periksa kembali!' });
    }

    let isValid = false;
    if (user.password_hash) {
      try {
        isValid = bcrypt.compareSync(cleanPass, user.password_hash);
      } catch (bErr) {
        isValid = false;
      }
    } else if (user.password_plain) {
      isValid = cleanPass === user.password_plain;
    }

    if (!isValid) {
      recordLoginFailure(cleanEmail);
      return res.status(401).json({ status: 'error', message: 'Email atau kata sandi tidak cocok. Silakan periksa kembali!' });
    }

    clearLoginFailures(cleanEmail);

    // Catat sesi login aktif untuk Administrator
    if (user.role === 'admin') {
      const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1').replace('::ffff:', '');
      const userAgent = req.headers['user-agent'] || 'Browser Console';
      await db.recordAdminSession(user, { ip, userAgent });
    }

    const adminRole = (user.id === 1 || user.email === 'admin@singgahsana.com' || user.admin_role === 'Super Admin')
      ? 'Super Admin'
      : (user.admin_role || 'Admin Operasional');
    const avatarUrl = await db.getUserAvatarUrl(user.id);
    const token = generateToken({ ...user, admin_role: adminRole });
    const safeUser = {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      admin_role: user.role === 'admin' ? adminRole : undefined,
      avatar_url: avatarUrl || '',
      no_hp: user.no_hp || ''
    };

    setAuthCookie(req, res, token);
    return res.json({
      status: 'success',
      message: `Login berhasil! Selamat datang, ${user.nama}`,
      token,
      role: user.role,
      admin_role: user.role === 'admin' ? adminRole : undefined,
      user: safeUser
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ status: 'error', message: 'Terjadi kesalahan server saat login: ' + err.message });
  }
}

// Helper controller untuk Registrasi
async function handleRegister(req, res) {
  try {
    const { nama, email, password, no_hp } = req.body || {};
    if (typeof nama !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !nama.trim() || !email.trim() || !password.trim()) {
      return res.status(400).json({ status: 'error', message: 'Nama, email, dan kata sandi wajib diisi!' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanNama = nama.trim();
    const cleanPass = password.trim();
    const cleanHp = typeof no_hp === 'string' && no_hp.trim() ? no_hp.trim() : '08123456789';
    if (cleanNama.length < 2 || cleanNama.length > 100 || cleanEmail.length > 150 || cleanPass.length > 128 || cleanHp.length > 25) {
      return res.status(400).json({ status: 'error', message: 'Panjang input melebihi batas karakter yang diizinkan!' });
    }
    if (hasUnsafeHtmlChars(cleanNama)) {
      return res.status(400).json({ status: 'error', message: 'Nama tidak boleh mengandung karakter HTML atau simbol kontrol berbahaya!' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ status: 'error', message: 'Format email tidak valid!' });
    }
    if (cleanPass.length < 6) {
      return res.status(400).json({ status: 'error', message: 'Kata sandi minimal harus 6 karakter!' });
    }
    if (no_hp && (typeof no_hp !== 'string' || !/^[\d+\-\s()]{7,25}$/.test(cleanHp))) {
      return res.status(400).json({ status: 'error', message: 'Format nomor WhatsApp tidak valid!' });
    }
    const existing = await db.findUserByEmail(cleanEmail);
    if (existing) {
      return res.status(400).json({ status: 'error', message: 'Email ini sudah terdaftar. Silakan gunakan email lain atau login!' });
    }

    const hash = bcrypt.hashSync(password.trim(), 10);
    const newUser = await db.createUser({
      nama: nama.trim(),
      email: cleanEmail,
      password_hash: hash,
      password_plain: password.trim(),
      no_hp: no_hp ? no_hp.trim() : '08123456789',
      role: 'user'
    });

    const token = generateToken(newUser);
    const safeUser = {
      id: newUser.id,
      nama: newUser.nama,
      email: newUser.email,
      role: newUser.role,
      no_hp: newUser.no_hp || ''
    };

    setAuthCookie(req, res, token);
    return res.json({
      status: 'success',
      message: 'Pendaftaran berhasil! Akun Anda siap digunakan.',
      token,
      role: 'user',
      user: safeUser
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ status: 'error', message: 'Terjadi kesalahan saat pendaftaran: ' + err.message });
  }
}

function getClientMeta(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1').replace('::ffff:', '');
  const userAgent = req.headers['user-agent'] || 'Browser Console';
  return { ip, userAgent };
}

// Helper verifikasi token sekaligus memeriksa daftar pencabutan (blacklist)
async function verifyTokenSafe(req) {
  const token = extractToken(req);
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (await db.isTokenRevokedAsync(token, decoded)) return null;
    return { token, decoded };
  } catch (err) {
    return null;
  }
}

// Helper controller untuk Cek Sesi JWT
async function handleCheck(req, res) {
  const verified = await verifyTokenSafe(req);
  if (!verified) {
    clearAuthCookie(req, res);
    return res.json({
      status: 'success',
      logged_in: false,
      user: null
    });
  }

  const { token, decoded } = verified;
  setAuthCookie(req, res, token);
  if (decoded && decoded.role === 'admin') {
    await db.touchAdminSession(decoded.id, getClientMeta(req));
  }
  const adminRole = (decoded.id === 1 || decoded.email === 'admin@singgahsana.com' || decoded.admin_role === 'Super Admin')
    ? 'Super Admin'
    : (decoded.admin_role || 'Admin Operasional');
  const avatarUrl = await db.getUserAvatarUrl(decoded.id);
  return res.json({
    status: 'success',
    logged_in: true,
    user: {
      id: decoded.id,
      nama: decoded.nama,
      email: decoded.email,
      role: decoded.role,
      admin_role: decoded.role === 'admin' ? adminRole : undefined,
      avatar_url: avatarUrl || '',
      no_hp: decoded.no_hp || ''
    }
  });
}

// Helper controller untuk Logout
async function handleLogout(req, res) {
  const token = extractToken(req);
  if (token) {
    db.revokeToken(token);
    try {
      const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
      if (decoded && decoded.id) {
        await db.revokeAdminUserSession(decoded.id);
      }
    } catch (e) {}
  }
  clearAuthCookie(req, res);
  return res.json({
    status: 'success',
    message: 'Anda telah berhasil keluar (logout).'
  });
}

// Handler: Heartbeat / Ping Sesi Aktif (Dipanggil tiap 15 detik saat tab terbuka)
async function handlePing(req, res) {
  const verified = await verifyTokenSafe(req);
  if (!verified) return res.status(401).json({ status: 'error', message: 'Token tidak valid atau telah dicabut' });
  const { decoded } = verified;
  if (decoded && decoded.role === 'admin') {
    await db.touchAdminSession(decoded.id, getClientMeta(req));
    return res.json({ status: 'success', is_online: true, user_id: decoded.id });
  }
  return res.json({ status: 'success', is_online: false });
}

// Handler: Admin Menutup Sesi / Tab (Dipanggil via sendBeacon saat tab/browser ditutup)
async function handleLeave(req, res) {
  let token = extractToken(req) || (req.body && typeof req.body.token === 'string' ? req.body.token : null);
  let userId = null;

  if (token) {
    try {
      const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
      if (decoded && decoded.role === 'admin' && !(await db.isTokenRevokedAsync(token, decoded))) {
        userId = decoded.id;
      }
    } catch (e) {}
  }

  if (userId) {
    await db.setAdminOffline(userId);
    return res.json({ status: 'success', message: 'Status admin diubah menjadi offline' });
  }
  return res.status(401).json({ status: 'error', message: 'Token tidak valid' });
}

// Helper untuk mengecek apakah user adalah Super Admin
function isSuperAdminUser(decoded) {
  if (!decoded) return false;
  if (decoded.role !== 'admin') return false;
  if (decoded.id === 1) return true;
  if (decoded.email === 'admin@singgahsana.com') return true;
  if (decoded.admin_role === 'Super Admin') return true;
  return false;
}

// Handler: Daftar Akun Administrator & Sesi Aktif
async function handleListAdmins(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Akses ditolak: Token tidak valid atau sesi dicabut' });
    const { decoded } = verified;
    if (decoded.role !== 'admin') {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya untuk Administrator' });
    }
    if (!isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hak akses Admin Operasional tidak diizinkan mengakses menu Kelola Admin & Sesi.' });
    }

    await db.touchAdminSession(decoded.id, getClientMeta(req));
    const admins = await db.getAdmins();
    const sessions = db.getAdminSessions();

    return res.json({
      status: 'success',
      data: admins,
      sessions: sessions,
      current_user_id: decoded.id,
      count: admins.length
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Handler: Buat Akun Khusus Admin Baru (Admin Only)
async function handleCreateAdmin(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Akses ditolak: Token tidak valid atau sesi dicabut' });
    const { decoded } = verified;
    if (decoded.role !== 'admin') {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Administrator yang dapat membuat akun admin baru!' });
    }
    if (!isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Super Admin yang berhak menambahkan admin baru.' });
    }

    const { nama, email, password, no_hp, admin_role } = req.body || {};
    if (typeof nama !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !nama.trim() || !email.trim() || !password.trim()) {
      return res.status(400).json({ status: 'error', message: 'Nama, email, dan kata sandi admin wajib diisi!' });
    }

    const cleanNama = nama.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();
    const cleanHp = typeof no_hp === 'string' ? no_hp.trim() : '';
    if (cleanNama.length < 2 || cleanNama.length > 100 || cleanEmail.length > 150 || cleanPass.length > 128 || cleanHp.length > 25) {
      return res.status(400).json({ status: 'error', message: 'Panjang input admin melebihi batas yang diizinkan!' });
    }
    if (hasUnsafeHtmlChars(cleanNama)) {
      return res.status(400).json({ status: 'error', message: 'Nama admin tidak boleh mengandung karakter HTML atau kontrol!' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ status: 'error', message: 'Format email admin tidak valid!' });
    }
    if (cleanPass.length < 6) {
      return res.status(400).json({ status: 'error', message: 'Kata sandi admin minimal harus 6 karakter!' });
    }
    if (cleanHp && !/^[\d+\-\s()]{7,25}$/.test(cleanHp)) {
      return res.status(400).json({ status: 'error', message: 'Format nomor WhatsApp admin tidak valid!' });
    }

    const existing = await db.findUserByEmail(cleanEmail);
    if (existing) {
      return res.status(400).json({ status: 'error', message: `Email ${cleanEmail} sudah terdaftar di sistem!` });
    }

    const hash = bcrypt.hashSync(cleanPass, 10);
    const newAdmin = await db.createAdminUser({
      nama: cleanNama,
      email: cleanEmail,
      password_hash: hash,
      password_plain: cleanPass,
      no_hp: cleanHp || '081226759891',
      admin_role: admin_role === 'Super Admin' ? 'Super Admin' : 'Admin Operasional'
    });

    return res.json({
      status: 'success',
      message: `Akun Administrator ${newAdmin.nama} (${cleanEmail}) berhasil dibuat!`,
      data: {
        id: newAdmin.id,
        nama: newAdmin.nama,
        email: newAdmin.email,
        role: newAdmin.role
      }
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Handler: Hapus Akun Admin
async function handleDeleteAdmin(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    const { decoded } = verified;
    if (decoded.role !== 'admin' || !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Super Admin yang berhak menghapus akun admin!' });
    }

    const rawId = (req.body && req.body.id) || req.query.id;
    const uid = Number(rawId);
    if (!Number.isInteger(uid) || uid <= 0) return res.status(400).json({ status: 'error', message: 'ID admin tidak valid' });

    await db.deleteAdminUser(uid, decoded.id);

    return res.json({
      status: 'success',
      message: 'Akun administrator berhasil dihapus dari sistem.'
    });
  } catch (err) {
    return res.status(400).json({ status: 'error', message: err.message });
  }
}

// Handler: Ubah Jabatan Admin Lain (Khusus Super Admin)
async function handleUpdateAdminRole(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    const { decoded } = verified;
    if (decoded.role !== 'admin' || !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Super Admin yang berhak mengubah jabatan administrator.' });
    }

    const rawId = (req.body && req.body.id) || req.params.id || req.query.id;
    const newRole = String((req.body && req.body.admin_role) || req.query.admin_role || '').trim();
    const uid = Number(rawId);

    if (!Number.isInteger(uid) || uid <= 0) {
      return res.status(400).json({ status: 'error', message: 'ID administrator tidak valid.' });
    }

    const updated = await db.updateAdminRole(uid, newRole, decoded.id);
    return res.json({
      status: 'success',
      message: `Jabatan "${updated.nama}" berhasil diubah menjadi ${updated.admin_role}.`,
      data: updated
    });
  } catch (err) {
    const msg = String(err.message || 'Gagal mengubah jabatan administrator.');
    const code = /tidak ditemukan/i.test(msg) ? 404 : 400;
    return res.status(code).json({ status: 'error', message: msg });
  }
}

// Handler: Ubah Kata Sandi Pengguna / Admin (Khusus Super Admin)
async function handleUpdateUserPassword(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    const { decoded } = verified;
    if (decoded.role !== 'admin' || !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Super Admin yang berhak mengubah kata sandi akun.' });
    }

    const rawId = (req.body && (req.body.id ?? req.body.user_id)) || req.params.id || req.query.id;
    const newPassword = String((req.body && (req.body.password || req.body.new_password)) || '').trim();
    const uid = Number(rawId);

    if (!Number.isInteger(uid) || uid <= 0) {
      return res.status(400).json({ status: 'error', message: 'ID akun tidak valid.' });
    }
    if (!newPassword) {
      return res.status(400).json({ status: 'error', message: 'Kata sandi baru wajib diisi!' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ status: 'error', message: 'Kata sandi baru minimal harus 6 karakter!' });
    }
    if (newPassword.length > 128) {
      return res.status(400).json({ status: 'error', message: 'Panjang kata sandi maksimal 128 karakter!' });
    }

    const hash = bcrypt.hashSync(newPassword, 10);
    const updated = await db.updateUserPassword(uid, {
      password_hash: hash,
      password_plain: newPassword
    }, decoded.id);

    return res.json({
      status: 'success',
      message: `Kata sandi untuk "${updated.nama}" berhasil diubah.`,
      data: {
        id: updated.id,
        nama: updated.nama,
        email: updated.email,
        role: updated.role
      }
    });
  } catch (err) {
    const msg = String(err.message || 'Gagal mengubah kata sandi akun.');
    const code = /tidak ditemukan/i.test(msg) ? 404 : 400;
    return res.status(code).json({ status: 'error', message: msg });
  }
}

// Handler: Cabut Sesi Login Admin (Force Logout)
async function handleRevokeSession(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized: Sesi tidak terautentikasi' });
    const { decoded } = verified;
    if (decoded.role !== 'admin' || !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Super Admin yang berhak mencabut sesi admin lain!' });
    }

    const sessionId = (req.body && req.body.session_id) || req.query.session_id;
    const userId = (req.body && req.body.user_id) || req.query.user_id;

    if (userId && Number(userId) === Number(decoded.id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Anda tidak dapat mencabut sesi Anda sendiri! Gunakan tombol Keluar.'
      });
    }

    let targetName = 'Administrator';
    if (userId) {
      const user = await db.findUserById(userId);
      if (user) targetName = user.nama;
      await db.setAdminOffline(userId);
      await db.revokeAdminUserSession(userId);
    }
    if (sessionId) {
      await db.revokeAdminSession(sessionId);
    }

    return res.json({
      status: 'success',
      message: `Sesi login ${targetName} berhasil diakhiri (Force Logout).`
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Handler: Daftar Seluruh Pengguna / Pelanggan (Khusus Super Admin)
async function handleListUsers(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    const { decoded } = verified;
    const isSuper = isSuperAdminUser(decoded);
    if (decoded.role !== 'admin' || !isSuper) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Menu Akun Pelanggan hanya dapat diakses oleh Super Admin.' });
    }
    const allUsers = await db.getAllUsers();
    const data = allUsers.map(u => {
      const obj = {
        id: u.id,
        nama: u.nama,
        email: u.email,
        no_hp: u.no_hp || '',
        role: u.role,
        created_at: u.created_at
      };
      if (isSuper) {
        obj.password_plain = u.password_plain || (u.role === 'admin' ? 'SinggahSana2026!' : 'MusisiStudio2026!');
      }
      return obj;
    });

    return res.json({
      status: 'success',
      data: data,
      is_super_admin: isSuper,
      count: data.length
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Handler: Hapus Akun Pelanggan Biasa (Khusus Super Admin, tidak dapat menghapus akun Admin)
async function handleDeleteUser(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    const { decoded } = verified;
    if (decoded.role !== 'admin' || !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Hanya Super Admin yang dapat menghapus akun pelanggan.' });
    }

    const rawId = (req.body && req.body.id) || req.params.id || req.query.id;
    const uid = Number(rawId);
    if (!Number.isInteger(uid) || uid <= 0) {
      return res.status(400).json({ status: 'error', message: 'ID akun pelanggan tidak valid!' });
    }

    const deleted = await db.deleteCustomerUser(uid);
    return res.json({
      status: 'success',
      message: `Akun pelanggan "${deleted ? deleted.nama : uid}" berhasil dihapus.`
    });
  } catch (err) {
    const msg = String(err.message || 'Gagal menghapus akun pelanggan.');
    const code = /tidak ditemukan/i.test(msg) ? 404 : (/hanya akun pelanggan|tidak valid/i.test(msg) ? 400 : 500);
    return res.status(code).json({ status: 'error', message: msg });
  }
}

function detectRasterImageExt(buffer) {
  if (!buffer || buffer.length < 4) return false;
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'png';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'gif';
  if (buffer.length >= 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return false;
}

// Handler: Upload Foto Profil Admin / User (Setiap Admin Bisa Mengatur Fotonya Sendiri)
async function handleUploadAvatar(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized: Sesi login tidak valid.' });
    const { decoded } = verified;

    const requestedId = req.body && req.body.user_id ? Number(req.body.user_id) : Number(decoded.id);
    const targetId = Number.isFinite(requestedId) && requestedId > 0 ? requestedId : Number(decoded.id);
    if (targetId !== Number(decoded.id) && !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Anda hanya dapat mengubah foto profil akun sendiri.' });
    }

    let imgBuffer = null;
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      const f = req.files.find(x => x.fieldname === 'avatar' || x.fieldname === 'foto' || (x.mimetype && x.mimetype.startsWith('image/'))) || req.files[0];
      if (f && f.buffer) imgBuffer = f.buffer;
    } else if (req.body && typeof req.body.avatar_data === 'string') {
      const match = req.body.avatar_data.match(/^data:image\/(?:jpeg|jpg|png|gif|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (match) {
        imgBuffer = Buffer.from(match[1], 'base64');
      }
    }

    if (!imgBuffer || imgBuffer.length === 0) {
      return res.status(400).json({ status: 'error', message: 'File foto tidak ditemukan. Pilih gambar JPG, PNG, atau WEBP.' });
    }
    if (imgBuffer.length > 900 * 1024) {
      return res.status(400).json({ status: 'error', message: 'Ukuran foto terlalu besar (maksimal 900 KB setelah kompresi).' });
    }

    const ext = detectRasterImageExt(imgBuffer);
    if (!ext) {
      return res.status(400).json({ status: 'error', message: 'Format foto tidak valid! Gunakan JPG, PNG, GIF, atau WEBP asli.' });
    }

    const avatarUrl = await db.uploadUserAvatar(targetId, imgBuffer, ext);
    return res.json({
      status: 'success',
      avatar_url: avatarUrl,
      user_id: targetId,
      message: 'Foto profil berhasil diperbarui!'
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Handler: Hapus Foto Profil Admin
async function handleDeleteAvatar(req, res) {
  try {
    const verified = await verifyTokenSafe(req);
    if (!verified) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    const { decoded } = verified;

    const requestedId = (req.body && req.body.user_id) || req.query.user_id;
    const targetId = requestedId ? Number(requestedId) : Number(decoded.id);
    if (targetId !== Number(decoded.id) && !isSuperAdminUser(decoded)) {
      return res.status(403).json({ status: 'error', message: 'Akses ditolak: Anda hanya dapat menghapus foto profil akun sendiri.' });
    }

    await db.removeUserAvatar(targetId);
    return res.json({
      status: 'success',
      avatar_url: '',
      user_id: targetId,
      message: 'Foto profil berhasil dihapus.'
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Router dispatcher (Mendukung path langsung & query param ?action=...)
router.all('/', (req, res) => {
  const action = req.query.action || req.body.action || 'check';
  if (action === 'login') return handleLogin(req, res);
  if (action === 'register') return handleRegister(req, res);
  if (action === 'logout') return handleLogout(req, res);
  if (action === 'ping' || action === 'heartbeat') return handlePing(req, res);
  if (action === 'leave' || action === 'offline') return handleLeave(req, res);
  if (action === 'admins' || action === 'list_admins') return handleListAdmins(req, res);
  if (action === 'create_admin') return handleCreateAdmin(req, res);
  if (action === 'update_admin_role') return handleUpdateAdminRole(req, res);
  if (action === 'delete_admin') return handleDeleteAdmin(req, res);
  if (action === 'revoke_session') return handleRevokeSession(req, res);
  if (action === 'upload_avatar') return handleUploadAvatar(req, res);
  if (action === 'delete_avatar') return handleDeleteAvatar(req, res);
  if (action === 'users') return handleListUsers(req, res);
  if (action === 'delete_user') return handleDeleteUser(req, res);
  if (action === 'update_password' || action === 'reset_password') return handleUpdateUserPassword(req, res);
  return handleCheck(req, res);
});

// RESTful endpoints
router.post('/login', handleLogin);
router.post('/register', handleRegister);
router.get('/check', handleCheck);
router.post('/check', handleCheck);
router.get('/me', handleCheck);
router.get('/logout', handleLogout);
router.post('/logout', handleLogout);
router.get('/ping', handlePing);
router.post('/ping', handlePing);
router.post('/heartbeat', handlePing);
router.post('/leave', handleLeave);

// Admin Management Endpoints
router.get('/admins', handleListAdmins);
router.post('/admins', handleCreateAdmin);
router.post('/admins/create', handleCreateAdmin);
router.post('/admins/role', handleUpdateAdminRole);
router.put('/admins/:id/role', handleUpdateAdminRole);
router.post('/admins/delete', handleDeleteAdmin);
router.post('/admins/revoke', handleRevokeSession);
router.post('/avatar', handleUploadAvatar);
router.post('/avatar/delete', handleDeleteAvatar);
router.get('/users', handleListUsers);
router.post('/users/password', handleUpdateUserPassword);
router.put('/users/:id/password', handleUpdateUserPassword);
router.post('/admins/password', handleUpdateUserPassword);
router.post('/users/delete', handleDeleteUser);
router.delete('/users/:id', handleDeleteUser);

module.exports = router;

