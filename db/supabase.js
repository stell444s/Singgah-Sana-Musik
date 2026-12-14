/**
 * ========================================================
 * DATABASE LAYER - SUPABASE CLOUD & FALLBACK ADAPTER
 * Singgah Sana Musik (Kelompok Pemrograman)
 * ========================================================
 */

const { createClient } = require('@supabase/supabase-js');
const bcrypt = require('bcryptjs');

// Sanitasi input pencarian agar karakter operator PostgREST (, ( ) * \) dan wildcard (% _) tidak bisa dipakai injection filter
function sanitizePostgrestSearch(val) {
  return String(val || '')
    .replace(/[,()*\\;'"%_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

let supabase = null;
let isCloud = false;

const isPlaceholderUrl = !supabaseUrl || 
  supabaseUrl.includes('your-project-ref') || 
  !supabaseUrl.startsWith('http');

let WebSocketImpl;
try {
  WebSocketImpl = require('ws');
} catch (e) {}

if (!isPlaceholderUrl && supabaseKey) {
  try {
    const clientOptions = {
      auth: { persistSession: false }
    };
    if (WebSocketImpl) {
      clientOptions.realtime = { transport: WebSocketImpl };
    }
    supabase = createClient(supabaseUrl, supabaseKey, clientOptions);
    isCloud = true;
    console.log(`[Supabase] Terhubung ke Cloud Database: ${supabaseUrl}`);
  } catch (err) {
    console.warn(`[Supabase] Gagal inisialisasi client Supabase: ${err.message}. Beralih ke local in-memory fallback.`);
    isCloud = false;
  }
} else {
  console.log('[Supabase] Catatan: SUPABASE_URL berupa placeholder di .env.');
  console.log('[Supabase] Mode In-Memory aktif (Engine super cepat, respons instan & stabil).');
}

// ========================================================
// SEED DATA UNTUK IN-MEMORY FALLBACK (Jika Cloud Belum Diset)
// ========================================================
const hashAdmin = bcrypt.hashSync('SinggahSana2026!', 10);
const hashUser = bcrypt.hashSync('MusisiStudio2026!', 10);

// Active Admin Login Sessions Tracker (Real-Time In-Memory Store)
const revokedUserAfter = new Map();
const revokedTokens = new Set();

const activeAdminSessions = [];

const memoryDB = {
  users: [
    { id: 1, nama: 'Admin Studio', email: 'admin@singgahsana.com', password_hash: hashAdmin, password_plain: 'SinggahSana2026!', no_hp: '081234567890', role: 'admin', admin_role: 'Super Admin', created_at: new Date().toISOString() },
    { id: 2, nama: 'Rizki Musisi', email: 'user@singgahsana.com', password_hash: hashUser, password_plain: 'MusisiStudio2026!', no_hp: '089876543210', role: 'user', created_at: new Date().toISOString() },
    { id: 3, nama: 'naysilla', email: 'naysilla@gmail.com', password_hash: hashUser, password_plain: 'MusisiStudio2026!', no_hp: '085643537882', role: 'user', created_at: new Date().toISOString() },
    { id: 4, nama: 'Rafi Pratama', email: 'rafisuperadmin@gmail.com', password_hash: hashAdmin, password_plain: 'SinggahSana2026!', no_hp: '081226759891', role: 'admin', admin_role: 'Super Admin', created_at: new Date().toISOString() },
    { id: 5, nama: 'Alfariana', email: 'alfabempolines@gmail.com', password_hash: hashAdmin, password_plain: 'SinggahSana2026!', no_hp: '085150756090', role: 'admin', admin_role: 'Admin Operasional', created_at: new Date().toISOString() },
    { id: 6, nama: 'Rafi admin 2', email: 'rafiadmin2@gmail.com', password_hash: hashAdmin, password_plain: 'SinggahSana2026!', no_hp: '081226759891', role: 'admin', admin_role: 'Admin Operasional', created_at: new Date().toISOString() }
  ],
  items: [
    { id: 1, tipe: 'studio', nama: 'Studio 1 - VIP Rehearsal & Recording', harga: 60000, status: 'tersedia', deskripsi: 'Studio kedap suara ber-AC full akustik dengan drum Tama Silverstar, ampli Marshall & Ampeg, mic condenser & dyn.', gambar: 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80', created_at: new Date().toISOString() },
    { id: 2, tipe: 'studio', nama: 'Studio 2 - Regular Band Rehearsal', harga: 45000, status: 'tersedia', deskripsi: 'Ruang latihan band 4-6 musisi dengan drum Pearl Export, amplifier gitar Fender & Laney, bass cabinet.', gambar: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80', created_at: new Date().toISOString() },
    { id: 3, tipe: 'studio', nama: 'Studio 3 - Acoustic & Podcasting Space', harga: 35000, status: 'tersedia', deskripsi: 'Ruang rekaman akustik & podcast untuk solois/konten kreator dengan 4 mic Shure SM7B dan audio interface Rode.', gambar: 'https://images.unsplash.com/photo-1598653222000-6b7b7a552625?w=600&q=80', created_at: new Date().toISOString() },
    { id: 4, tipe: 'alat', nama: 'Drum Kit Tama Superstar Classic Maple', harga: 25000, status: 'tersedia', deskripsi: 'Full set 5-piece drum dengan cymbal Zildjian Planet Z set & double pedal Tama Iron Cobra.', gambar: 'https://images.unsplash.com/photo-1543443374-b6fe10a6ab7b?w=600&q=80', created_at: new Date().toISOString() },
    { id: 5, tipe: 'alat', nama: 'Gitar Head & Cabinet Marshall JCM 900', harga: 20000, status: 'tersedia', deskripsi: 'Head amp tabung legendaris dengan cabinet 4x12 Marshall 1960A untuk karakter distorsi tajam.', gambar: 'https://images.unsplash.com/photo-1558098329-a11cff621064?w=600&q=80', created_at: new Date().toISOString() },
    { id: 6, tipe: 'alat', nama: 'Bass Amplifier Ampeg BA-210 V2 450W', harga: 20000, status: 'tersedia', deskripsi: 'Ampli bass punchy berkarakter solid-state dengan teknologi Scrambler overdrive.', gambar: 'https://images.unsplash.com/photo-1516924962500-2b4b3b99ea02?w=600&q=80', created_at: new Date().toISOString() },
    { id: 7, tipe: 'alat', nama: 'Keyboard Synthesizer Roland XPS-10', harga: 25000, status: 'tersedia', deskripsi: 'Keyboard workstation panggung dengan ribuan sound akustik, string, synth, dan rhythm pads.', gambar: 'https://images.unsplash.com/photo-1514119412350-e174d90d280e?w=600&q=80', created_at: new Date().toISOString() },
    { id: 8, tipe: 'alat', nama: 'Mic Wireless Set Shure GLXD4 Dual', harga: 15000, status: 'tersedia', deskripsi: '2 unit mic wireless UHF anti-interferensi untuk vokal panggung dan MC studio.', gambar: 'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=600&q=80', created_at: new Date().toISOString() }
  ],
  coa: [
    { kode_akun: '111', nama_akun: 'Kas & Bank Operasional', tipe_akun: 'asset', saldo_normal: 'debit' },
    { kode_akun: '112', nama_akun: 'Piutang Pelanggan (DP/Tempo)', tipe_akun: 'asset', saldo_normal: 'debit' },
    { kode_akun: '121', nama_akun: 'Peralatan Studio & Instrumen Musik', tipe_akun: 'asset', saldo_normal: 'debit' },
    { kode_akun: '211', nama_akun: 'Utang Deposit & Uang Muka Sewa', tipe_akun: 'liability', saldo_normal: 'credit' },
    { kode_akun: '311', nama_akun: 'Modal Pemilik Studio', tipe_akun: 'equity', saldo_normal: 'credit' },
    { kode_akun: '411', nama_akun: 'Pendapatan Sewa Studio Musik', tipe_akun: 'revenue', saldo_normal: 'credit' },
    { kode_akun: '412', nama_akun: 'Pendapatan Sewa Peralatan Musik', tipe_akun: 'revenue', saldo_normal: 'credit' },
    { kode_akun: '511', nama_akun: 'Beban Operasional Listrik & WiFi', tipe_akun: 'expense', saldo_normal: 'debit' },
    { kode_akun: '512', nama_akun: 'Beban Servis & Senar Alat Musik', tipe_akun: 'expense', saldo_normal: 'debit' }
  ],
  bookings: [
    { id: 1, invoice_code: 'INV/SSM/20261013/001', user_id: 2, customer_name: 'Rizki Musisi (Band Distorsi)', customer_phone: '089876543210', item_id: 1, item_name: 'Studio 1 - VIP Rehearsal & Recording', booking_date: new Date().toISOString().split('T')[0], start_time: '14:00', duration_hours: 2, end_time: '16:00', extra_items: 'Gitar Head & Cabinet Marshall JCM 900', total_price: 160000, payment_method: 'QRIS', payment_status: 'Lunas', booking_status: 'Aktif', notes: 'Tolong setting drum kit dan mic vocal 2', created_at: new Date().toISOString() },
    { id: 2, invoice_code: 'INV/SSM/20261013/002', user_id: null, customer_name: 'Grup Harmoni Nada', customer_phone: '081299887766', item_id: 2, item_name: 'Studio 2 - Regular Band Rehearsal', booking_date: new Date().toISOString().split('T')[0], start_time: '16:30', duration_hours: 3, end_time: '19:30', extra_items: 'Keyboard Synthesizer Roland XPS-10', total_price: 210000, payment_method: 'Transfer BNI', payment_status: 'DP', booking_status: 'Aktif', notes: 'Sewa 3 jam persiapan festival musik kampus', created_at: new Date().toISOString() },
    { id: 3, invoice_code: 'INV/SSM/20261012/003', user_id: null, customer_name: 'Ahmad Fajar Trio', customer_phone: '085711223344', item_id: 3, item_name: 'Studio 3 - Acoustic & Podcasting Space', booking_date: new Date(Date.now() - 86400000).toISOString().split('T')[0], start_time: '10:00', duration_hours: 2, end_time: '12:00', extra_items: '', total_price: 70000, payment_method: 'Tunai di Kasir', payment_status: 'Lunas', booking_status: 'Selesai', notes: 'Rekaman podcast nada indie episode 4', created_at: new Date().toISOString() }
  ],
  journals: [
    { id: 1, booking_id: 1, tanggal: new Date().toISOString().split('T')[0], keterangan: 'Penerimaan sewa lunas Studio 1 (INV/SSM/20261013/001) - Band Distorsi', created_at: new Date().toISOString() },
    { id: 2, booking_id: 2, tanggal: new Date().toISOString().split('T')[0], keterangan: 'Penerimaan sewa DP 50% Studio 2 (INV/SSM/20261013/002) - Grup Harmoni Nada', created_at: new Date().toISOString() },
    { id: 3, booking_id: null, tanggal: new Date().toISOString().split('T')[0], keterangan: 'Pembayaran token listrik studio & langganan internet WiFi', created_at: new Date().toISOString() }
  ],
  journal_lines: [
    { id: 1, journal_id: 1, kode_akun: '111', debit: 160000, kredit: 0 },
    { id: 2, journal_id: 1, kode_akun: '411', debit: 0, kredit: 160000 },
    { id: 3, journal_id: 2, kode_akun: '111', debit: 105000, kredit: 0 },
    { id: 4, journal_id: 2, kode_akun: '112', debit: 105000, kredit: 0 },
    { id: 5, journal_id: 2, kode_akun: '411', debit: 0, kredit: 210000 },
    { id: 6, journal_id: 3, kode_akun: '511', debit: 150000, kredit: 0 },
    { id: 7, journal_id: 3, kode_akun: '111', debit: 0, kredit: 150000 }
  ]
};

// ========================================================
// UNIFIED DATA SERVICE (SUPABASE + MEMORY ADAPTER)
// ========================================================
const db = {
  isCloud() {
    return isCloud;
  },

  // --- USERS ---
  async findUserByEmail(email) {
    if (!email) return null;
    const cleanEmail = String(email).trim().toLowerCase();
    if (isCloud && supabase) {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', cleanEmail)
        .limit(1)
        .single();
      if (data) return data;
      if (error && error.code !== 'PGRST116') {
        console.warn('[Database] Supabase findUserByEmail error:', error.message);
        throw new Error(error.message);
      }
      return null;
    }
    return memoryDB.users.find(u => u.email.toLowerCase() === cleanEmail) || null;
  },

  async findUserById(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return null;
    if (isCloud && supabase) {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', uid)
        .limit(1)
        .single();
      if (data) return data;
      if (error && error.code !== 'PGRST116') {
        console.warn('[Database] Supabase findUserById error:', error.message);
        throw new Error(error.message);
      }
      return null;
    }
    return memoryDB.users.find(u => u.id === uid) || null;
  },

  async createUser(userData) {
    if (isCloud && supabase) {
      const { data, error } = await supabase
        .from('users')
        .insert([userData])
        .select()
        .single();
      if (error) {
        console.warn('[Database] Supabase createUser error:', error.message);
        throw new Error(error.message);
      }
      return data;
    }
    const newUser = {
      id: memoryDB.users.length > 0 ? Math.max(...memoryDB.users.map(u => u.id)) + 1 : 1,
      ...userData,
      password_plain: userData.password_plain || (userData.role === 'admin' ? 'SinggahSana2026!' : 'MusisiStudio2026!'),
      created_at: new Date().toISOString()
    };
    memoryDB.users.push(newUser);
    return newUser;
  },

  // --- ADMIN ACCOUNTS & ACTIVE SESSIONS MONITOR ---
  formatClientDevice(userAgent) {
    const ua = String(userAgent || '');
    if (!ua) return 'Desktop Web Console';
    let browser = 'Browser';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
    else if (/Chrome\//i.test(ua)) browser = 'Chrome';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Safari\//i.test(ua)) browser = 'Safari';

    let os = 'Desktop';
    if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    return `${browser} (${os})`;
  },

  cleanClientIp(ip) {
    const raw = String(ip || '127.0.0.1').split(',')[0].trim().replace('::ffff:', '');
    if (raw === '::1' || raw === '127.0.0.1') return '127.0.0.1 (Lokal)';
    return raw || '127.0.0.1';
  },

  async syncCloudPresence(userId, fields) {
    if (!isCloud || !supabase || !userId) return;
    try {
      const { error } = await supabase
        .from('users')
        .update(fields)
        .eq('id', Number(userId));
      if (error && !/(column .* does not exist|could not find the .* column)/i.test(error.message)) {
        console.warn('[Presence] Cloud update warning:', error.message);
      }
    } catch (e) {}
  },

  async recordAdminSession(user, { ip, userAgent } = {}) {
    const now = new Date();
    const nowIso = now.toISOString();
    const sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    const adminRole = user.email === 'admin@singgahsana.com' ? 'Super Admin' : (user.admin_role || 'Admin Operasional');
    const cleanIp = this.cleanClientIp(ip);
    const deviceLabel = this.formatClientDevice(userAgent);

    const sessionData = {
      id: sessionId,
      userId: Number(user.id),
      nama: user.nama,
      email: user.email,
      role: user.role,
      adminRole,
      ip: cleanIp,
      userAgent: deviceLabel,
      loginAt: nowIso,
      lastActive: nowIso,
      isOnline: true
    };

    const existingIdx = activeAdminSessions.findIndex(s => Number(s.userId) === Number(user.id));
    if (existingIdx !== -1) {
      activeAdminSessions[existingIdx] = sessionData;
    } else {
      activeAdminSessions.push(sessionData);
    }

    await this.syncCloudPresence(user.id, {
      is_online: true,
      last_seen_at: nowIso,
      session_ip: cleanIp,
      session_device: deviceLabel
    });

    return sessionData;
  },

  async touchAdminSession(userId, { ip, userAgent } = {}) {
    const nowIso = new Date().toISOString();
    const uid = Number(userId);
    const cleanIp = ip ? this.cleanClientIp(ip) : null;
    const deviceLabel = userAgent ? this.formatClientDevice(userAgent) : null;

    let sess = activeAdminSessions.find(s => Number(s.userId) === uid);
    if (sess) {
      sess.lastActive = nowIso;
      sess.isOnline = true;
      if (cleanIp) sess.ip = cleanIp;
      if (deviceLabel) sess.userAgent = deviceLabel;
    } else {
      activeAdminSessions.push({
        id: 'sess_' + uid + '_' + Date.now(),
        userId: uid,
        ip: cleanIp || '127.0.0.1',
        userAgent: deviceLabel || 'Desktop Web Console',
        loginAt: nowIso,
        lastActive: nowIso,
        isOnline: true
      });
    }

    const patch = { is_online: true, last_seen_at: nowIso };
    if (cleanIp) patch.session_ip = cleanIp;
    if (deviceLabel) patch.session_device = deviceLabel;
    await this.syncCloudPresence(uid, patch);
  },

  async setAdminOffline(userId) {
    const uid = Number(userId);
    const nowIso = new Date().toISOString();
    const sess = activeAdminSessions.find(s => Number(s.userId) === uid);
    if (sess) {
      sess.isOnline = false;
      sess.lastActive = nowIso;
    }
    await this.syncCloudPresence(uid, {
      is_online: false,
      last_seen_at: nowIso
    });
    return true;
  },

  getAdminSessions() {
    const now = Date.now();
    return activeAdminSessions.map(s => {
      const diffSec = (now - new Date(s.lastActive).getTime()) / 1000;
      // Admin dianggap online jika tidak diset offline dan heartbeat aktif dalam 40 detik terakhir
      const isOnline = Boolean(s.isOnline && diffSec < 40);
      return {
        ...s,
        isOnline,
        secondsAgo: Math.max(0, Math.round(diffSec))
      };
    });
  },

  revokeToken(token) {
    if (token) revokedTokens.add(token);
    if (revokedTokens.size > 5000) {
      const first = revokedTokens.values().next().value;
      revokedTokens.delete(first);
    }
  },

  async revokeUserTokensBefore(userId) {
    if (userId) {
      const uid = Number(userId);
      revokedUserAfter.set(uid, Date.now());
      await this.syncCloudPresence(uid, {
        is_online: false,
        revoked_before: new Date().toISOString()
      });
    }
  },

  isTokenRevoked(token, decoded) {
    if (token && revokedTokens.has(token)) return true;
    if (decoded && decoded.id && decoded.iat) {
      const revokedAt = revokedUserAfter.get(Number(decoded.id));
      if (revokedAt && (decoded.iat * 1000) < revokedAt) {
        return true;
      }
    }
    return false;
  },

  async isTokenRevokedAsync(token, decoded) {
    if (this.isTokenRevoked(token, decoded)) return true;
    if (isCloud && supabase && decoded && decoded.id && decoded.iat) {
      try {
        const { data, error } = await supabase
          .from('users')
          .select('revoked_before')
          .eq('id', Number(decoded.id))
          .limit(1)
          .single();
        if (!error && data && data.revoked_before) {
          const revokedMs = new Date(data.revoked_before).getTime();
          if (!Number.isNaN(revokedMs) && (decoded.iat * 1000) < revokedMs) {
            revokedUserAfter.set(Number(decoded.id), revokedMs);
            return true;
          }
        }
      } catch (e) {}
    }
    return false;
  },

  async revokeAdminSession(sessionId) {
    const idx = activeAdminSessions.findIndex(s => s.id === sessionId);
    if (idx !== -1) {
      const uid = activeAdminSessions[idx].userId;
      activeAdminSessions.splice(idx, 1);
      await this.revokeUserTokensBefore(uid);
      return true;
    }
    return false;
  },

  async revokeAdminUserSession(userId) {
    await this.revokeUserTokensBefore(userId);
    const idx = activeAdminSessions.findIndex(s => Number(s.userId) === Number(userId));
    if (idx !== -1) {
      activeAdminSessions.splice(idx, 1);
      return true;
    }
    return true;
  },

  async getAdmins() {
    let admins = [];
    if (isCloud && supabase) {
      let { data, error } = await supabase
        .from('users')
        .select('id, nama, email, no_hp, role, admin_role, created_at, password_plain, last_seen_at, session_ip, session_device, is_online')
        .eq('role', 'admin')
        .order('id', { ascending: true });
      if (error && /(column .* does not exist|could not find the .* column)/i.test(error.message)) {
        const fallback = await supabase
          .from('users')
          .select('id, nama, email, no_hp, role, admin_role, created_at, password_plain')
          .eq('role', 'admin')
          .order('id', { ascending: true });
        data = fallback.data;
        error = fallback.error;
      }
      if (error) {
        console.warn('[Database] Supabase getAdmins error:', error.message);
        throw new Error(error.message);
      }
      admins = data || [];
    } else {
      admins = memoryDB.users.filter(u => u.role === 'admin');
    }

    const avatarMap = await this.getAdminAvatarMap();
    const sessions = this.getAdminSessions();
    const nowMs = Date.now();

    return admins.map(a => {
      const sess = sessions.find(s => Number(s.userId) === Number(a.id));
      let isOnline = false;
      let lastActive = a.created_at || new Date().toISOString();
      let secondsAgo = 999999;
      let ip = '127.0.0.1';
      let deviceInfo = 'Desktop Web Console';

      if (a.last_seen_at) {
        const diffSec = (nowMs - new Date(a.last_seen_at).getTime()) / 1000;
        isOnline = Boolean(a.is_online && diffSec < 40);
        lastActive = a.last_seen_at;
        secondsAgo = Math.max(0, Math.round(diffSec));
        ip = a.session_ip || ip;
        deviceInfo = a.session_device || deviceInfo;
      } else if (sess) {
        isOnline = Boolean(sess.isOnline);
        lastActive = sess.lastActive;
        secondsAgo = sess.secondsAgo;
        ip = sess.ip;
        deviceInfo = sess.userAgent;
      }

      return {
        id: a.id,
        nama: a.nama,
        email: a.email,
        password_plain: a.password_plain || 'SinggahSana2026!',
        no_hp: a.no_hp || '',
        role: a.role,
        admin_role: a.id === 1 ? 'Super Admin' : (a.admin_role || 'Admin Operasional'),
        avatar_url: avatarMap[Number(a.id)] || '',
        created_at: a.created_at,
        is_online: isOnline,
        last_active: lastActive,
        seconds_ago: secondsAgo,
        session_id: sess ? sess.id : `cloud_${a.id}`,
        ip,
        device_info: deviceInfo
      };
    });
  },

  async ensureAvatarBucket() {
    if (!isCloud || !supabase) return false;
    try {
      const { data: buckets } = await supabase.storage.listBuckets();
      if (Array.isArray(buckets) && buckets.some(b => b.name === 'avatars')) return true;
      await supabase.storage.createBucket('avatars', { public: true });
      return true;
    } catch (e) {
      return false;
    }
  },

  async getAdminAvatarMap() {
    const map = {};
    if (isCloud && supabase) {
      try {
        const { data, error } = await supabase.storage.from('avatars').list('', { limit: 200 });
        if (!error && Array.isArray(data)) {
          data.forEach(item => {
            const m = String(item.name || '').match(/^admin_(\d+)\.(jpg|jpeg|png|gif|webp)$/i);
            if (!m) return;
            const uid = Number(m[1]);
            const { data: pub } = supabase.storage.from('avatars').getPublicUrl(item.name);
            if (pub && pub.publicUrl) {
              const ver = item.updated_at ? new Date(item.updated_at).getTime() : Date.now();
              map[uid] = `${pub.publicUrl}?v=${ver}`;
            }
          });
        }
      } catch (e) {}
    } else {
      memoryDB.users.forEach(u => {
        if (u.avatar_url) map[Number(u.id)] = u.avatar_url;
      });
    }
    return map;
  },

  async getUserAvatarUrl(userId) {
    if (!userId) return '';
    const map = await this.getAdminAvatarMap();
    return map[Number(userId)] || '';
  },

  async uploadUserAvatar(userId, buffer, detectedExt) {
    const uid = Number(userId);
    const ext = detectedExt === 'jpeg' ? 'jpg' : detectedExt;
    const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;

    if (isCloud && supabase) {
      await this.ensureAvatarBucket();
      try {
        const { data: existing } = await supabase.storage.from('avatars').list('', { limit: 200 });
        if (Array.isArray(existing)) {
          const toDelete = existing
            .map(f => f.name)
            .filter(name => new RegExp(`^admin_${uid}\\.`, 'i').test(name));
          if (toDelete.length > 0) {
            await supabase.storage.from('avatars').remove(toDelete);
          }
        }
      } catch (e) {}

      const fileName = `admin_${uid}.${ext}`;
      const { error } = await supabase.storage
        .from('avatars')
        .upload(fileName, buffer, { contentType: mimeType, upsert: true, cacheControl: '3600' });
      if (error) {
        throw new Error('Gagal mengunggah foto profil: ' + error.message);
      }
      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(fileName);
      return `${pub.publicUrl}?v=${Date.now()}`;
    }

    const dataUri = `data:${mimeType};base64,${buffer.toString('base64')}`;
    const u = memoryDB.users.find(x => Number(x.id) === uid);
    if (u) u.avatar_url = dataUri;
    return dataUri;
  },

  async removeUserAvatar(userId) {
    const uid = Number(userId);
    if (isCloud && supabase) {
      try {
        const { data: existing } = await supabase.storage.from('avatars').list('', { limit: 200 });
        if (Array.isArray(existing)) {
          const toDelete = existing
            .map(f => f.name)
            .filter(name => new RegExp(`^admin_${uid}\\.`, 'i').test(name));
          if (toDelete.length > 0) {
            await supabase.storage.from('avatars').remove(toDelete);
          }
        }
      } catch (e) {}
      return true;
    }
    const u = memoryDB.users.find(x => Number(x.id) === uid);
    if (u) u.avatar_url = '';
    return true;
  },

  async getAllUsers() {
    let users = [];
    if (isCloud && supabase) {
      const { data, error } = await supabase
        .from('users')
        .select('id, nama, email, no_hp, role, admin_role, created_at, password_plain')
        .order('id', { ascending: true });
      if (error) {
        console.warn('[Database] Supabase getAllUsers error:', error.message);
        throw new Error(error.message);
      }
      users = data || [];
    } else {
      users = memoryDB.users;
    }
    return users.map(u => ({
      ...u,
      password_plain: u.password_plain || (u.role === 'admin' ? 'SinggahSana2026!' : 'MusisiStudio2026!')
    }));
  },

  async createAdminUser({ nama, email, password_hash, password_plain, no_hp, admin_role }) {
    const newAdmin = {
      nama: nama.trim(),
      email: email.trim().toLowerCase(),
      password_hash,
      password_plain: password_plain || 'SinggahSana2026!',
      no_hp: no_hp ? no_hp.trim() : '081226759891',
      role: 'admin',
      admin_role: admin_role || 'Admin Operasional',
      created_at: new Date().toISOString()
    };
    return await this.createUser(newAdmin);
  },

  async updateAdminRole(id, newRole, currentUserId) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) {
      throw new Error('ID administrator tidak valid.');
    }
    if (uid === Number(currentUserId)) {
      throw new Error('Anda tidak dapat mengubah jabatan akun Anda sendiri.');
    }
    const allowedRoles = ['Super Admin', 'Admin Operasional'];
    if (!allowedRoles.includes(newRole)) {
      throw new Error('Jabatan admin tidak valid! Pilih Super Admin atau Admin Operasional.');
    }

    const target = await this.findUserById(uid);
    if (!target || target.role !== 'admin') {
      throw new Error('Akun administrator tidak ditemukan.');
    }
    if (Number(target.id) === 1 || String(target.email || '').toLowerCase() === 'admin@singgahsana.com') {
      throw new Error('Jabatan Super Admin Utama tidak dapat diubah.');
    }

    if (isCloud && supabase) {
      const { error } = await supabase
        .from('users')
        .update({ admin_role: newRole })
        .eq('id', uid)
        .eq('role', 'admin');
      if (error) throw error;
    } else {
      const targetMem = memoryDB.users.find(u => Number(u.id) === uid && u.role === 'admin');
      if (targetMem) targetMem.admin_role = newRole;
    }

    await this.revokeAdminUserSession(uid);
    return {
      id: uid,
      nama: target.nama,
      email: target.email,
      admin_role: newRole
    };
  },

  async updateUserPassword(id, { password_hash, password_plain }, currentUserId) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) {
      throw new Error('ID akun tidak valid.');
    }

    const target = await this.findUserById(uid);
    if (!target) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }

    const updatePayload = {
      password_hash,
      password_plain
    };

    if (isCloud && supabase) {
      let { error } = await supabase
        .from('users')
        .update(updatePayload)
        .eq('id', uid);
      if (error && /(column .* does not exist|could not find the .* column)/i.test(error.message)) {
        const fallback = await supabase
          .from('users')
          .update({ password_hash })
          .eq('id', uid);
        error = fallback.error;
      }
      if (error) throw error;
    }

    const targetMem = memoryDB.users.find(u => Number(u.id) === uid);
    if (targetMem) {
      targetMem.password_hash = password_hash;
      targetMem.password_plain = password_plain;
    }

    // Jika Super Admin mengubah kata sandi akun lain, putus sesi lama akun tersebut agar wajib login ulang
    if (Number(uid) !== Number(currentUserId)) {
      if (target.role === 'admin') {
        await this.revokeAdminUserSession(uid);
      } else {
        await this.revokeUserTokensBefore(uid);
      }
    }

    return {
      id: uid,
      nama: target.nama,
      email: target.email,
      role: target.role
    };
  },

  async deleteAdminUser(id, currentUserId) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) {
      throw new Error('ID administrator tidak valid.');
    }
    if (uid === Number(currentUserId)) {
      throw new Error('Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan!');
    }
    const target = await this.findUserById(uid);
    if (!target || target.role !== 'admin') {
      throw new Error('Akun administrator tidak ditemukan.');
    }
    if (uid === 1 || String(target.email || '').toLowerCase() === 'admin@singgahsana.com') {
      throw new Error('Akun Super Admin Utama tidak dapat dihapus!');
    }
    if (isCloud) {
      const { error } = await supabase.from('users').delete().eq('id', uid).eq('role', 'admin');
      if (error) throw error;
      this.revokeAdminUserSession(uid);
      return true;
    } else {
      const idx = memoryDB.users.findIndex(u => u.id === uid && u.role === 'admin');
      if (idx !== -1) {
        memoryDB.users.splice(idx, 1);
        this.revokeAdminUserSession(uid);
        return true;
      }
      return false;
    }
  },

  async deleteCustomerUser(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) {
      throw new Error('ID pelanggan tidak valid.');
    }
    const target = await this.findUserById(uid);
    if (!target) {
      throw new Error('Akun pelanggan tidak ditemukan.');
    }
    if (target.role !== 'user') {
      throw new Error('Hanya akun pelanggan biasa yang dapat dihapus dari menu ini.');
    }

    if (isCloud && supabase) {
      // Lepaskan relasi bookings.user_id terlebih dahulu agar tidak terblokir constraint FK
      await supabase.from('bookings').update({ user_id: null }).eq('user_id', uid);
      const { error } = await supabase.from('users').delete().eq('id', uid).eq('role', 'user');
      if (error) throw error;
      await this.revokeUserTokensBefore(uid);
      return target;
    } else {
      memoryDB.bookings.forEach(b => {
        if (Number(b.user_id) === uid) b.user_id = null;
      });
      const idx = memoryDB.users.findIndex(u => Number(u.id) === uid && u.role === 'user');
      if (idx !== -1) {
        memoryDB.users.splice(idx, 1);
        await this.revokeUserTokensBefore(uid);
        return target;
      }
      return null;
    }
  },

  // --- ITEMS (STUDIO & ALAT) ---
  _maintenanceMarker: '[[MAINTENANCE]]',

  _stripMaintenanceMarker(desc) {
    return String(desc || '').replace(/\s*\[\[MAINTENANCE\]\]\s*/g, '').trim();
  },

  _withMaintenanceMarker(desc) {
    const clean = this._stripMaintenanceMarker(desc);
    return clean ? `${clean}\n${this._maintenanceMarker}` : this._maintenanceMarker;
  },

  _normalizeItemRow(item) {
    if (!item || typeof item !== 'object') return item;
    const rawDesc = String(item.deskripsi || '');
    const hasMarker = rawDesc.includes(this._maintenanceMarker);
    const isMaint = item.status === 'perbaikan' || hasMarker;
    return {
      ...item,
      status: isMaint ? 'perbaikan' : (item.status || 'tersedia'),
      deskripsi: this._stripMaintenanceMarker(rawDesc)
    };
  },

  async getItems({ tipe, status, search } = {}) {
    const safeSearch = sanitizePostgrestSearch(search);
    if (isCloud) {
      let query = supabase.from('items').select('*').order('tipe', { ascending: true }).order('id', { ascending: true });
      if (tipe && tipe !== 'all') query = query.eq('tipe', String(tipe));
      if (safeSearch) query = query.or(`nama.ilike.%${safeSearch}%,deskripsi.ilike.%${safeSearch}%`);
      const { data, error } = await query;
      if (error) throw error;
      const normalized = (data || []).map(row => this._normalizeItemRow(row));
      if (status && status !== 'all') {
        return normalized.filter(row => row.status === String(status));
      }
      return normalized;
    } else {
      return memoryDB.items.map(row => this._normalizeItemRow(row)).filter(item => {
        if (tipe && tipe !== 'all' && item.tipe !== tipe) return false;
        if (status && status !== 'all' && item.status !== status) return false;
        if (safeSearch) {
          const s = safeSearch.toLowerCase();
          return item.nama.toLowerCase().includes(s) || (item.deskripsi && item.deskripsi.toLowerCase().includes(s));
        }
        return true;
      });
    }
  },

  async getItemById(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return null;
    if (isCloud) {
      const { data } = await supabase
        .from('items')
        .select('*')
        .eq('id', uid)
        .single();
      return data ? this._normalizeItemRow(data) : null;
    } else {
      const found = memoryDB.items.find(i => i.id === uid);
      return found ? this._normalizeItemRow(found) : null;
    }
  },

  async createItem(itemData) {
    const cleanPayload = {
      ...itemData,
      deskripsi: this._stripMaintenanceMarker(itemData.deskripsi)
    };
    if (isCloud) {
      const { data, error } = await supabase
        .from('items')
        .insert([cleanPayload])
        .select()
        .single();
      if (!error) return this._normalizeItemRow(data);
      // Fallback jika CHECK constraint di PostgreSQL hanya mengizinkan ('tersedia','disewa')
      if (cleanPayload.status === 'perbaikan' && (error.code === '23514' || String(error.message || '').includes('items_status_check'))) {
        const fallbackPayload = {
          ...cleanPayload,
          status: 'disewa',
          deskripsi: this._withMaintenanceMarker(cleanPayload.deskripsi)
        };
        const { data: fbData, error: fbErr } = await supabase
          .from('items')
          .insert([fallbackPayload])
          .select()
          .single();
        if (fbErr) throw fbErr;
        return this._normalizeItemRow(fbData);
      }
      throw error;
    } else {
      const newItem = {
        id: memoryDB.items.length > 0 ? Math.max(...memoryDB.items.map(i => i.id)) + 1 : 1,
        ...cleanPayload,
        created_at: new Date().toISOString()
      };
      memoryDB.items.push(newItem);
      return this._normalizeItemRow(newItem);
    }
  },

  async updateItem(id, itemData) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return null;
    if (isCloud) {
      const { data: existingRaw } = await supabase
        .from('items')
        .select('*')
        .eq('id', uid)
        .single();
      if (!existingRaw) return null;

      const baseDesc = itemData.deskripsi !== undefined
        ? this._stripMaintenanceMarker(itemData.deskripsi)
        : this._stripMaintenanceMarker(existingRaw.deskripsi);

      const cleanPayload = { ...itemData };
      if (itemData.deskripsi !== undefined || String(existingRaw.deskripsi || '').includes(this._maintenanceMarker)) {
        cleanPayload.deskripsi = baseDesc;
      }

      const { data, error } = await supabase
        .from('items')
        .update(cleanPayload)
        .eq('id', uid)
        .select()
        .single();
      if (!error) return this._normalizeItemRow(data);

      // Fallback jika CHECK constraint di PostgreSQL hanya mengizinkan ('tersedia','disewa')
      if (cleanPayload.status === 'perbaikan' && (error.code === '23514' || String(error.message || '').includes('items_status_check'))) {
        const fallbackPayload = {
          ...cleanPayload,
          status: 'disewa',
          deskripsi: this._withMaintenanceMarker(baseDesc)
        };
        const { data: fbData, error: fbErr } = await supabase
          .from('items')
          .update(fallbackPayload)
          .eq('id', uid)
          .select()
          .single();
        if (fbErr) throw fbErr;
        return this._normalizeItemRow(fbData);
      }
      throw error;
    } else {
      const idx = memoryDB.items.findIndex(i => i.id === uid);
      if (idx !== -1) {
        const cleanPayload = { ...itemData };
        if (cleanPayload.deskripsi !== undefined) {
          cleanPayload.deskripsi = this._stripMaintenanceMarker(cleanPayload.deskripsi);
        }
        memoryDB.items[idx] = { ...memoryDB.items[idx], ...cleanPayload };
        return this._normalizeItemRow(memoryDB.items[idx]);
      }
      return null;
    }
  },

  async deleteItem(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return false;
    if (isCloud) {
      const { error } = await supabase.from('items').delete().eq('id', uid);
      if (error) {
        // Jika masih ada FK dari bookings tanpa ON DELETE SET NULL, lepaskan item_id lalu hapus ulang
        if (error.code === '23503') {
          await supabase.from('bookings').update({ item_id: null }).eq('item_id', uid);
          const { error: retryErr } = await supabase.from('items').delete().eq('id', uid);
          if (retryErr) throw retryErr;
          return true;
        }
        throw error;
      }
      return true;
    } else {
      const initialLen = memoryDB.items.length;
      memoryDB.items = memoryDB.items.filter(i => i.id !== uid);
      return memoryDB.items.length < initialLen;
    }
  },

  // --- BOOKINGS & TIMING HELPERS (WIB UTC+7) ---
  computeBookingWindow(b) {
    if (!b || !b.booking_date) return { startMs: null, endMs: null, endDate: null };
    const dateStr = String(b.booking_date).slice(0, 10);
    const rawTime = String(b.start_time || '09:00').trim();
    const parts = rawTime.split(':');
    const hh = String(parseInt(parts[0], 10) || 0).padStart(2, '0');
    const mm = String(parseInt(parts[1], 10) || 0).padStart(2, '0');
    const durH = Math.max(1, parseFloat(b.duration_hours || 2));

    const startMs = Date.parse(`${dateStr}T${hh}:${mm}:00+07:00`);
    if (Number.isNaN(startMs)) return { startMs: null, endMs: null, endDate: null };

    const endMs = startMs + durH * 3600 * 1000;
    const endWib = new Date(endMs + 7 * 3600 * 1000);
    const endDate = endWib.toISOString().slice(0, 10);
    const endTimeWib = endWib.toISOString().slice(11, 16);

    return { startMs, endMs, endDate, endTimeWib };
  },

  enrichBookingTiming(b) {
    const { startMs, endMs, endDate, endTimeWib } = this.computeBookingWindow(b);
    const status = b.booking_status || 'Menunggu';
    const isClosed = status === 'Selesai' || status === 'Dibatalkan' || status === 'Batal';
    const now = Date.now();
    const isExpired = Boolean(!isClosed && endMs && now >= endMs);
    return {
      ...b,
      start_at_ms: startMs,
      end_at_ms: endMs,
      end_date: endDate,
      end_time_calculated: endTimeWib || b.end_time,
      is_expired: isExpired
    };
  },

  // Sinkronisasi otomatis status booking berdasarkan waktu jadwal main:
  // - Belum jam mulai -> 'Menunggu'
  // - Sudah masuk/melewati jam mulai -> 'Aktif'
  async syncScheduleBookingStatuses(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return rows;
    const now = Date.now();
    const toActiveIds = [];
    const toWaitingIds = [];

    for (let i = 0; i < rows.length; i++) {
      const b = rows[i];
      const st = b && b.booking_status ? b.booking_status : 'Menunggu';
      if (st !== 'Menunggu' && st !== 'Aktif') continue;
      const { startMs } = this.computeBookingWindow(b);
      if (!startMs) continue;

      if (st === 'Menunggu' && now >= startMs) {
        toActiveIds.push(b.id);
        rows[i] = { ...b, booking_status: 'Aktif' };
      } else if (st === 'Aktif' && now < startMs) {
        toWaitingIds.push(b.id);
        rows[i] = { ...b, booking_status: 'Menunggu' };
      }
    }

    if (toActiveIds.length > 0 || toWaitingIds.length > 0) {
      if (isCloud && supabase) {
        try {
          if (toActiveIds.length > 0) {
            await supabase.from('bookings').update({ booking_status: 'Aktif' }).in('id', toActiveIds);
          }
          if (toWaitingIds.length > 0) {
            await supabase.from('bookings').update({ booking_status: 'Menunggu' }).in('id', toWaitingIds);
          }
        } catch (syncErr) {
          console.warn('Schedule status sync error:', syncErr.message);
        }
      } else {
        memoryDB.bookings.forEach((b, idx) => {
          if (toActiveIds.includes(b.id)) memoryDB.bookings[idx] = { ...b, booking_status: 'Aktif' };
          else if (toWaitingIds.includes(b.id)) memoryDB.bookings[idx] = { ...b, booking_status: 'Menunggu' };
        });
      }
    }
    return rows;
  },

  async getBookings({ status, search, date } = {}) {
    const allowedStatuses = ['Menunggu', 'Aktif', 'Selesai', 'Dibatalkan', 'Batal', 'Lunas', 'DP', 'Belum Bayar'];
    const safeStatus = allowedStatuses.includes(status) ? status : 'all';
    const safeSearch = sanitizePostgrestSearch(search);
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '').trim()) ? String(date).trim() : '';

    if (isCloud) {
      // Jika filter meminta status Menunggu/Aktif secara spesifik, sinkronkan jadwal terlebih dahulu
      if (safeStatus === 'Menunggu' || safeStatus === 'Aktif') {
        const { data: pendingRows } = await supabase
          .from('bookings')
          .select('id, booking_date, start_time, duration_hours, booking_status')
          .in('booking_status', ['Menunggu', 'Aktif']);
        if (pendingRows && pendingRows.length > 0) {
          await this.syncScheduleBookingStatuses(pendingRows);
        }
      }

      let query = supabase.from('bookings').select('*, items:item_id(tipe)').order('id', { ascending: false });
      if (safeStatus !== 'all') {
        query = query.or(`booking_status.eq.${safeStatus},payment_status.eq.${safeStatus}`);
      }
      if (safeDate) query = query.eq('booking_date', safeDate);
      if (safeSearch) {
        query = query.or(`customer_name.ilike.%${safeSearch}%,invoice_code.ilike.%${safeSearch}%,customer_phone.ilike.%${safeSearch}%,item_name.ilike.%${safeSearch}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      const synced = await this.syncScheduleBookingStatuses(data || []);
      return synced.map(b => this.enrichBookingTiming({
        ...b,
        item_tipe: b.items ? b.items.tipe : 'studio'
      }));
    } else {
      await this.syncScheduleBookingStatuses(memoryDB.bookings);
      return memoryDB.bookings.filter(b => {
        if (safeStatus !== 'all' && b.booking_status !== safeStatus && b.payment_status !== safeStatus) return false;
        if (safeDate && b.booking_date !== safeDate) return false;
        if (safeSearch) {
          const s = safeSearch.toLowerCase();
          return b.customer_name.toLowerCase().includes(s) ||
            b.invoice_code.toLowerCase().includes(s) ||
            b.customer_phone.includes(s) ||
            b.item_name.toLowerCase().includes(s);
        }
        return true;
      }).sort((a, b) => b.id - a.id).map(b => this.enrichBookingTiming(b));
    }
  },

  async checkBookingConflict(itemId, bookingDate, startTime, durationHours) {
    const reqWin = this.computeBookingWindow({
      booking_date: bookingDate,
      start_time: startTime,
      duration_hours: durationHours
    });
    if (!reqWin.startMs || !reqWin.endMs) return null;

    let candidates = [];
    if (isCloud) {
      const { data, error } = await supabase
        .from('bookings')
        .select('id, item_id, customer_name, booking_date, start_time, end_time, duration_hours, booking_status')
        .eq('item_id', itemId)
        .not('booking_status', 'in', '("Batal","Dibatalkan","Selesai")');
      if (error) throw error;
      candidates = data || [];
    } else {
      candidates = memoryDB.bookings.filter(b =>
        b.item_id === Number(itemId) &&
        b.booking_status !== 'Batal' &&
        b.booking_status !== 'Dibatalkan' &&
        b.booking_status !== 'Selesai'
      );
    }

    const found = candidates.find(b => {
      const win = this.computeBookingWindow(b);
      if (!win.startMs || !win.endMs) return false;
      return win.startMs < reqWin.endMs && win.endMs > reqWin.startMs;
    });

    return found || null;
  },

  async completeExpiredBookings({ onlyPaid = false } = {}) {
    const all = await this.getBookings({ status: 'all' });
    const now = Date.now();
    const expired = all.filter(b => {
      const status = b.booking_status || 'Menunggu';
      if (status !== 'Aktif' && status !== 'Menunggu') return false;
      if (!b.end_at_ms || now < b.end_at_ms) return false;
      if (onlyPaid && b.payment_status !== 'Lunas') return false;
      return true;
    });

    if (expired.length === 0) return [];

    const ids = expired.map(b => b.id);
    if (isCloud) {
      const { data, error } = await supabase
        .from('bookings')
        .update({ booking_status: 'Selesai' })
        .in('id', ids)
        .select();
      if (error) throw error;
      return data || [];
    } else {
      const updated = [];
      memoryDB.bookings.forEach((b, idx) => {
        if (ids.includes(b.id)) {
          memoryDB.bookings[idx] = { ...b, booking_status: 'Selesai' };
          updated.push(memoryDB.bookings[idx]);
        }
      });
      return updated;
    }
  },

  async createBooking(bookingData) {
    // Generate Invoice Code INV/SSM/YYYYMMDD/XXX
    const today = new Date();
    const ymd = today.getFullYear() + String(today.getMonth() + 1).padStart(2, '0') + String(today.getDate()).padStart(2, '0');
    let seq = 1;

    if (isCloud) {
      const { count } = await supabase.from('bookings').select('*', { count: 'exact', head: true });
      seq = (count || 0) + 1;
    } else {
      seq = memoryDB.bookings.length + 1;
    }
    const invoice_code = `INV/SSM/${ymd}/${String(seq).padStart(3, '0')}`;

    const newBookingData = {
      ...bookingData,
      invoice_code
    };

    let savedBooking = null;
    if (isCloud) {
      const { data, error } = await supabase
        .from('bookings')
        .insert([newBookingData])
        .select()
        .single();
      if (error) throw error;
      savedBooking = data;
    } else {
      savedBooking = {
        id: memoryDB.bookings.length > 0 ? Math.max(...memoryDB.bookings.map(b => b.id)) + 1 : 1,
        ...newBookingData,
        created_at: new Date().toISOString()
      };
      memoryDB.bookings.unshift(savedBooking);
    }

    // Auto-create double-entry journal ERP
    try {
      const totalPrice = parseFloat(savedBooking.total_price || 0);
      const isLunas = savedBooking.payment_status === 'Lunas';
      const isDP = savedBooking.payment_status === 'DP';

      const journalHeader = {
        booking_id: savedBooking.id,
        tanggal: savedBooking.booking_date || new Date().toISOString().split('T')[0],
        keterangan: `Sewa ${savedBooking.item_name} (${savedBooking.invoice_code}) - ${savedBooking.customer_name}`
      };

      const lines = [];
      if (isLunas) {
        // Kas (D) = Total, Pendapatan (K) = Total
        lines.push({ kode_akun: '111', debit: totalPrice, kredit: 0 });
        lines.push({ kode_akun: '411', debit: 0, kredit: totalPrice });
      } else if (isDP) {
        // Kas (D) = 50%, Piutang (D) = 50%, Pendapatan (K) = Total
        const dp = totalPrice / 2;
        lines.push({ kode_akun: '111', debit: dp, kredit: 0 });
        lines.push({ kode_akun: '112', debit: dp, kredit: 0 });
        lines.push({ kode_akun: '411', debit: 0, kredit: totalPrice });
      } else {
        // Belum bayar: Piutang (D) = Total, Pendapatan (K) = Total
        lines.push({ kode_akun: '112', debit: totalPrice, kredit: 0 });
        lines.push({ kode_akun: '411', debit: 0, kredit: totalPrice });
      }

      await this.createJournal(journalHeader, lines);
    } catch (jErr) {
      console.warn('Auto journal error:', jErr.message);
    }

    return savedBooking;
  },

  async updateBookingStatus(id, { booking_status, payment_status }) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return null;

    let prev = null;
    if (isCloud && supabase) {
      const { data: existing, error: fetchErr } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', uid)
        .single();
      if (fetchErr || !existing) return null;
      prev = existing;
    } else {
      prev = memoryDB.bookings.find(b => Number(b.id) === uid) || null;
      if (!prev) return null;
    }

    const nextBooking = booking_status || prev.booking_status;
    const nextPayment = payment_status || prev.payment_status;
    const updatePayload = {};
    if (booking_status) updatePayload.booking_status = booking_status;
    if (payment_status) updatePayload.payment_status = payment_status;

    let updated = prev;
    if (Object.keys(updatePayload).length > 0) {
      if (isCloud && supabase) {
        const { data, error } = await supabase
          .from('bookings')
          .update(updatePayload)
          .eq('id', uid)
          .select()
          .single();
        if (error) throw error;
        updated = data;
      } else {
        const idx = memoryDB.bookings.findIndex(b => Number(b.id) === uid);
        if (idx !== -1) {
          memoryDB.bookings[idx] = { ...memoryDB.bookings[idx], ...updatePayload };
          updated = memoryDB.bookings[idx];
        }
      }
    }

    // Sinkronisasi Jurnal Akuntansi Otomatis (Kas 111, Piutang 112, Pendapatan 411)
    try {
      const totalPrice = parseFloat(prev.total_price || 0);
      if (totalPrice > 0) {
        const paidShare = (st) => (st === 'Lunas' ? totalPrice : (st === 'DP' ? Math.round(totalPrice * 0.5) : 0));
        const wasCancelled = prev.booking_status === 'Batal' || prev.booking_status === 'Dibatalkan';
        const nowCancelled = nextBooking === 'Batal' || nextBooking === 'Dibatalkan';
        const prevPaid = paidShare(prev.payment_status);
        const nextPaid = paidShare(nextPayment);
        const wibDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

        let lines = [];
        let keterangan = '';

        if (!wasCancelled && nowCancelled) {
          lines.push({ kode_akun: '411', debit: totalPrice, kredit: 0 });
          if (prevPaid > 0) lines.push({ kode_akun: '111', debit: 0, kredit: prevPaid });
          const rem = totalPrice - prevPaid;
          if (rem > 0) lines.push({ kode_akun: '112', debit: 0, kredit: rem });
          keterangan = `Pembatalan sewa ${prev.item_name} (${prev.invoice_code}) - ${prev.customer_name}`;
        } else if (wasCancelled && !nowCancelled) {
          if (nextPaid > 0) lines.push({ kode_akun: '111', debit: nextPaid, kredit: 0 });
          const rem = totalPrice - nextPaid;
          if (rem > 0) lines.push({ kode_akun: '112', debit: rem, kredit: 0 });
          lines.push({ kode_akun: '411', debit: 0, kredit: totalPrice });
          keterangan = `Aktivasi ulang sewa ${prev.item_name} (${prev.invoice_code}) - ${prev.customer_name}`;
        } else if (!wasCancelled && !nowCancelled && prev.payment_status !== nextPayment) {
          const delta = nextPaid - prevPaid;
          if (delta > 0) {
            lines = [
              { kode_akun: '111', debit: delta, kredit: 0 },
              { kode_akun: '112', debit: 0, kredit: delta }
            ];
            keterangan = `Pelunasan (${prev.payment_status} -> ${nextPayment}) ${prev.item_name} (${prev.invoice_code}) - ${prev.customer_name}`;
          } else if (delta < 0) {
            const absDelta = Math.abs(delta);
            lines = [
              { kode_akun: '112', debit: absDelta, kredit: 0 },
              { kode_akun: '111', debit: 0, kredit: absDelta }
            ];
            keterangan = `Penyesuaian bayar (${prev.payment_status} -> ${nextPayment}) ${prev.item_name} (${prev.invoice_code}) - ${prev.customer_name}`;
          }
        }

        if (lines.length >= 2) {
          await this.createJournal({
            booking_id: uid,
            tanggal: wibDate,
            keterangan
          }, lines);
        }
      }
    } catch (jErr) {
      console.warn('Auto settlement journal error:', jErr.message);
    }

    return updated;
  },

  async batchUpdateBookingStatus(ids, { booking_status, payment_status }) {
    const cleanIds = [...new Set((ids || []).map(x => Number(x)).filter(n => Number.isInteger(n) && n > 0))].slice(0, 100);
    const updatedList = [];
    for (const id of cleanIds) {
      const res = await this.updateBookingStatus(id, { booking_status, payment_status });
      if (res) updatedList.push(res);
    }
    return updatedList;
  },

  async deleteBooking(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return false;
    if (isCloud) {
      const { error } = await supabase.from('bookings').delete().eq('id', uid);
      if (error) throw error;
      return true;
    } else {
      const initLen = memoryDB.bookings.length;
      memoryDB.bookings = memoryDB.bookings.filter(b => b.id !== uid);
      return memoryDB.bookings.length < initLen;
    }
  },

  // --- ACCOUNTING / COA & JOURNALS ---
  async getCOA() {
    let coa = [];
    let lines = [];
    if (isCloud) {
      const { data, error } = await supabase.from('coa').select('*').order('kode_akun', { ascending: true });
      if (error) throw error;
      coa = data || [];
      const { data: lineData } = await supabase.from('journal_lines').select('kode_akun, debit, kredit');
      lines = lineData || [];
    } else {
      coa = [...memoryDB.coa].sort((a, b) => a.kode_akun.localeCompare(b.kode_akun));
      lines = memoryDB.journal_lines;
    }

    return coa.map(acc => {
      const accLines = lines.filter(l => l.kode_akun === acc.kode_akun);
      let sumD = 0;
      let sumK = 0;
      accLines.forEach(l => {
        sumD += parseFloat(l.debit || 0);
        sumK += parseFloat(l.kredit || 0);
      });
      let saldoAkhir = 0;
      if (acc.saldo_normal === 'debit') {
        saldoAkhir = sumD - sumK;
      } else {
        saldoAkhir = sumK - sumD;
      }
      return {
        ...acc,
        mutasi_debit: sumD,
        mutasi_kredit: sumK,
        saldo_akhir: saldoAkhir
      };
    });
  },

  async createCOA(coaData) {
    if (isCloud) {
      const { data, error } = await supabase.from('coa').insert([coaData]).select().single();
      if (error) throw error;
      return data;
    } else {
      memoryDB.coa.push(coaData);
      return coaData;
    }
  },

  async importCOA(accounts, upsert = true) {
    if (!Array.isArray(accounts) || accounts.length === 0 || accounts.length > 500) {
      throw new Error('Data akun tidak valid atau melebihi batas 500 baris');
    }

    const validAccounts = [];
    const validTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'];

    for (const a of accounts) {
      const kode = String(a.kode_akun || a.kode || '').trim();
      const nama = String(a.nama_akun || a.nama || '').replace(/[<>]/g, '').trim().slice(0, 120);
      let tipe = String(a.tipe_akun || a.tipe || 'asset').toLowerCase().trim();
      let normal = String(a.saldo_normal || a.saldo || 'debit').toLowerCase().trim();

      if (!/^[A-Za-z0-9.\-_]{1,20}$/.test(kode) || nama.length < 2) continue;

      if (tipe.includes('aset') || tipe.includes('aktiva') || tipe.includes('harta')) tipe = 'asset';
      else if (tipe.includes('kewajiban') || tipe.includes('utang') || tipe.includes('hutang') || tipe.includes('liab')) tipe = 'liability';
      else if (tipe.includes('ekuitas') || tipe.includes('modal') || tipe.includes('equit')) tipe = 'equity';
      else if (tipe.includes('pendapatan') || tipe.includes('penjualan') || tipe.includes('revenu') || tipe.includes('income')) tipe = 'revenue';
      else if (tipe.includes('beban') || tipe.includes('biaya') || tipe.includes('expens')) tipe = 'expense';
      if (!validTypes.includes(tipe)) tipe = 'asset';

      if (normal.startsWith('k') || normal.startsWith('c')) normal = 'credit';
      else normal = 'debit';

      validAccounts.push({
        kode_akun: kode,
        nama_akun: nama,
        tipe_akun: tipe,
        saldo_normal: normal
      });
    }

    if (validAccounts.length === 0) {
      throw new Error('Tidak ada baris akun yang valid untuk diimpor');
    }

    if (isCloud) {
      const { data, error } = await supabase
        .from('coa')
        .upsert(validAccounts, { onConflict: 'kode_akun' })
        .select();
      if (error) throw error;
      return { count: validAccounts.length, data: data || validAccounts };
    } else {
      for (const item of validAccounts) {
        const idx = memoryDB.coa.findIndex(c => String(c.kode_akun) === String(item.kode_akun));
        if (idx !== -1) {
          if (upsert) memoryDB.coa[idx] = { ...memoryDB.coa[idx], ...item };
        } else {
          memoryDB.coa.push(item);
        }
      }
      return { count: validAccounts.length, data: validAccounts };
    }
  },

  async getJournals() {
    if (isCloud) {
      const { data: journals, error: jErr } = await supabase
        .from('journals')
        .select('*')
        .order('id', { ascending: false });
      if (jErr) throw jErr;

      const { data: lines, error: lErr } = await supabase
        .from('journal_lines')
        .select('*, coa:kode_akun(nama_akun)');
      if (lErr) throw lErr;

      return (journals || []).map(j => {
        const jLines = (lines || []).filter(l => l.journal_id === j.id).map(l => ({
          ...l,
          nama_akun: l.coa ? l.coa.nama_akun : l.kode_akun
        }));
        return {
          ...j,
          lines: jLines
        };
      });
    } else {
      return memoryDB.journals.map(j => {
        const lines = memoryDB.journal_lines
          .filter(l => l.journal_id === j.id)
          .map(l => {
            const acc = memoryDB.coa.find(c => c.kode_akun === l.kode_akun);
            return {
              ...l,
              nama_akun: acc ? acc.nama_akun : l.kode_akun
            };
          });
        return {
          ...j,
          lines
        };
      }).sort((a, b) => b.id - a.id);
    }
  },

  async createJournal(header, lines) {
    let sumD = 0;
    let sumK = 0;
    lines.forEach(l => {
      const d = parseFloat(l.debit || 0);
      const k = parseFloat(l.kredit || 0);
      if (!Number.isFinite(d) || !Number.isFinite(k) || d < 0 || k < 0 || d > 1e12 || k > 1e12) {
        throw new Error('Nominal debit dan kredit jurnal harus berupa angka positif yang valid!');
      }
      if (!l.kode_akun || !/^[A-Za-z0-9.\-_]{1,20}$/.test(String(l.kode_akun).trim())) {
        throw new Error('Kode akun pada baris jurnal tidak valid!');
      }
      sumD += d;
      sumK += k;
    });

    if (Math.abs(sumD - sumK) > 0.01 || sumD <= 0) {
      throw new Error(`Jurnal tidak seimbang! Total Debit (Rp ${sumD.toLocaleString('id-ID')}) != Total Kredit (Rp ${sumK.toLocaleString('id-ID')})`);
    }

    if (isCloud) {
      const { data: newJ, error: jErr } = await supabase
        .from('journals')
        .insert([header])
        .select()
        .single();
      if (jErr) throw jErr;

      const linesPayload = lines.map(l => ({
        journal_id: newJ.id,
        kode_akun: l.kode_akun,
        debit: parseFloat(l.debit || 0),
        kredit: parseFloat(l.kredit || 0)
      }));

      const { error: lErr } = await supabase.from('journal_lines').insert(linesPayload);
      if (lErr) throw lErr;

      return newJ;
    } else {
      const newJ = {
        id: memoryDB.journals.length > 0 ? Math.max(...memoryDB.journals.map(j => j.id)) + 1 : 1,
        ...header,
        created_at: new Date().toISOString()
      };
      memoryDB.journals.unshift(newJ);

      lines.forEach(l => {
        const newLine = {
          id: memoryDB.journal_lines.length > 0 ? Math.max(...memoryDB.journal_lines.map(line => line.id)) + 1 : 1,
          journal_id: newJ.id,
          kode_akun: l.kode_akun,
          debit: parseFloat(l.debit || 0),
          kredit: parseFloat(l.kredit || 0)
        };
        memoryDB.journal_lines.push(newLine);
      });

      return newJ;
    }
  },

  async getTrialBalance() {
    const coaList = await this.getCOA();
    let lines = [];
    if (isCloud) {
      const { data, error } = await supabase.from('journal_lines').select('*');
      if (error) throw error;
      lines = data || [];
    } else {
      lines = memoryDB.journal_lines;
    }

    let grandDebit = 0;
    let grandKredit = 0;

    const trialBalance = coaList.map(acc => {
      const accLines = lines.filter(l => l.kode_akun === acc.kode_akun);
      let sumD = 0;
      let sumK = 0;
      accLines.forEach(l => {
        sumD += parseFloat(l.debit || 0);
        sumK += parseFloat(l.kredit || 0);
      });

      let saldoDebit = 0;
      let saldoKredit = 0;

      if (acc.saldo_normal === 'debit') {
        const net = sumD - sumK;
        if (net >= 0) saldoDebit = net;
        else saldoKredit = Math.abs(net);
      } else {
        const net = sumK - sumD;
        if (net >= 0) saldoKredit = net;
        else saldoDebit = Math.abs(net);
      }

      grandDebit += saldoDebit;
      grandKredit += saldoKredit;

      return {
        kode_akun: acc.kode_akun,
        nama_akun: acc.nama_akun,
        tipe_akun: acc.tipe_akun,
        saldo_normal: acc.saldo_normal,
        debit: saldoDebit,
        kredit: saldoKredit
      };
    });

    return {
      trial_balance: trialBalance,
      grand_debit: grandDebit,
      grand_kredit: grandKredit,
      is_balanced: Math.abs(grandDebit - grandKredit) < 0.01
    };
  },

  async getAccountingOverview() {
    const coaList = await this.getCOA();
    let lines = [];
    if (isCloud) {
      const { data, error } = await supabase.from('journal_lines').select('*');
      if (error) throw error;
      lines = data || [];
    } else {
      lines = memoryDB.journal_lines;
    }

    // Total Kas (Akun 111)
    const kasLines = lines.filter(l => l.kode_akun === '111');
    const kas = kasLines.reduce((acc, l) => acc + (parseFloat(l.debit || 0) - parseFloat(l.kredit || 0)), 0);

    // Total Piutang (Akun 112)
    const piutangLines = lines.filter(l => l.kode_akun === '112');
    const piutang = piutangLines.reduce((acc, l) => acc + (parseFloat(l.debit || 0) - parseFloat(l.kredit || 0)), 0);

    // Total Pendapatan (tipe_akun === 'revenue')
    const revCoa = new Set(coaList.filter(c => c.tipe_akun === 'revenue').map(c => c.kode_akun));
    const revenue = lines.filter(l => revCoa.has(l.kode_akun)).reduce((acc, l) => acc + (parseFloat(l.kredit || 0) - parseFloat(l.debit || 0)), 0);

    // Total Beban (tipe_akun === 'expense')
    const expCoa = new Set(coaList.filter(c => c.tipe_akun === 'expense').map(c => c.kode_akun));
    const expense = lines.filter(l => expCoa.has(l.kode_akun)).reduce((acc, l) => acc + (parseFloat(l.debit || 0) - parseFloat(l.kredit || 0)), 0);

    const netProfit = revenue - expense;

    let totalDebit = 0;
    let totalKredit = 0;
    lines.forEach(l => {
      totalDebit += parseFloat(l.debit || 0);
      totalKredit += parseFloat(l.kredit || 0);
    });

    return {
      kas_bank: kas,
      piutang: piutang,
      total_pendapatan: revenue,
      total_beban: expense,
      laba_bersih: netProfit,
      total_debit: totalDebit,
      total_kredit: totalKredit,
      is_balanced: Math.abs(totalDebit - totalKredit) < 0.01
    };
  },

  async getFinancialStatements({ startDate = '', endDate = '' } = {}) {
    const coaList = await this.getCOA();
    let journals = [];
    let lines = [];

    if (isCloud) {
      const [{ data: jData, error: jErr }, { data: lData, error: lErr }] = await Promise.all([
        supabase.from('journals').select('id, tanggal, keterangan').order('tanggal', { ascending: true }),
        supabase.from('journal_lines').select('id, journal_id, kode_akun, debit, kredit')
      ]);
      if (jErr) throw jErr;
      if (lErr) throw lErr;
      journals = jData || [];
      lines = lData || [];
    } else {
      journals = [...memoryDB.journals];
      lines = [...memoryDB.journal_lines];
    }

    const jMap = new Map();
    journals.forEach(j => jMap.set(j.id, j));

    const inPeriod = (tanggal) => {
      const d = String(tanggal || '').slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    };

    const upToEndDate = (tanggal) => {
      if (!endDate) return true;
      const d = String(tanggal || '').slice(0, 10);
      return d <= endDate;
    };

    const revenueItems = [];
    const expenseItems = [];
    const assetItems = [];
    const liabilityItems = [];
    const equityItems = [];

    let totalRevenue = 0;
    let totalExpense = 0;
    let cumulativeRevenue = 0;
    let cumulativeExpense = 0;
    let totalAssets = 0;
    let totalLiabilities = 0;
    let totalEquity = 0;

    coaList.forEach(acc => {
      const accLines = lines.filter(l => l.kode_akun === acc.kode_akun);

      // Periode (Laba Rugi)
      let pD = 0;
      let pK = 0;
      // Kumulatif s/d endDate (Neraca)
      let cD = 0;
      let cK = 0;

      accLines.forEach(l => {
        const j = jMap.get(l.journal_id);
        const tgl = j ? j.tanggal : '';
        const deb = parseFloat(l.debit || 0);
        const kre = parseFloat(l.kredit || 0);

        if (inPeriod(tgl)) {
          pD += deb;
          pK += kre;
        }
        if (upToEndDate(tgl)) {
          cD += deb;
          cK += kre;
        }
      });

      if (acc.tipe_akun === 'revenue') {
        const amt = acc.saldo_normal === 'credit' ? (pK - pD) : (pD - pK);
        const cumAmt = acc.saldo_normal === 'credit' ? (cK - cD) : (cD - cK);
        cumulativeRevenue += cumAmt;
        if (Math.abs(amt) > 0.001 || pD > 0 || pK > 0) {
          revenueItems.push({ kode_akun: acc.kode_akun, nama_akun: acc.nama_akun, saldo: amt });
        }
        totalRevenue += amt;
      } else if (acc.tipe_akun === 'expense') {
        const amt = acc.saldo_normal === 'debit' ? (pD - pK) : (pK - pD);
        const cumAmt = acc.saldo_normal === 'debit' ? (cD - cK) : (cK - cD);
        cumulativeExpense += cumAmt;
        if (Math.abs(amt) > 0.001 || pD > 0 || pK > 0) {
          expenseItems.push({ kode_akun: acc.kode_akun, nama_akun: acc.nama_akun, saldo: amt });
        }
        totalExpense += amt;
      } else if (acc.tipe_akun === 'asset') {
        const amt = acc.saldo_normal === 'debit' ? (cD - cK) : (cK - cD);
        if (Math.abs(amt) > 0.001 || cD > 0 || cK > 0) {
          assetItems.push({ kode_akun: acc.kode_akun, nama_akun: acc.nama_akun, saldo: amt });
        }
        totalAssets += amt;
      } else if (acc.tipe_akun === 'liability') {
        const amt = acc.saldo_normal === 'credit' ? (cK - cD) : (cD - cK);
        if (Math.abs(amt) > 0.001 || cD > 0 || cK > 0) {
          liabilityItems.push({ kode_akun: acc.kode_akun, nama_akun: acc.nama_akun, saldo: amt });
        }
        totalLiabilities += amt;
      } else if (acc.tipe_akun === 'equity') {
        const amt = acc.saldo_normal === 'credit' ? (cK - cD) : (cD - cK);
        if (Math.abs(amt) > 0.001 || cD > 0 || cK > 0) {
          equityItems.push({ kode_akun: acc.kode_akun, nama_akun: acc.nama_akun, saldo: amt });
        }
        totalEquity += amt;
      }
    });

    const netProfit = totalRevenue - totalExpense;
    const profitMarginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 1000) / 10 : 0;
    const currentYearEarnings = cumulativeRevenue - cumulativeExpense;
    const totalLiabilitiesEquity = totalLiabilities + totalEquity + currentYearEarnings;

    return {
      income_statement: {
        start_date: startDate || null,
        end_date: endDate || null,
        revenue_items: revenueItems,
        expense_items: expenseItems,
        total_revenue: totalRevenue,
        total_expense: totalExpense,
        net_profit: netProfit,
        profit_margin_pct: profitMarginPct
      },
      balance_sheet: {
        as_of_date: endDate || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10),
        asset_items: assetItems,
        liability_items: liabilityItems,
        equity_items: equityItems,
        current_year_earnings: currentYearEarnings,
        total_assets: totalAssets,
        total_liabilities: totalLiabilities,
        total_equity: totalEquity,
        total_liabilities_equity: totalLiabilitiesEquity,
        is_balanced: Math.abs(totalAssets - totalLiabilitiesEquity) < 0.01
      },
      cash_flow: (() => {
        const cashCodes = new Set(coaList.filter(c => String(c.kode_akun || '').startsWith('111')).map(c => c.kode_akun));
        if (cashCodes.size === 0) cashCodes.add('111');
        const coaTypeMap = new Map(coaList.map(c => [c.kode_akun, c.tipe_akun]));

        let openingCash = 0;
        let operatingIn = 0;
        let operatingOut = 0;
        let financingIn = 0;
        let financingOut = 0;
        const dailyMap = new Map();

        journals.forEach(j => {
          const tgl = String(j.tanggal || '').slice(0, 10);
          const jLines = lines.filter(l => l.journal_id === j.id);
          let jCashNet = 0;
          let hasEquityOrLiab = false;
          let jDebit = 0;
          let jKredit = 0;

          jLines.forEach(l => {
            const deb = parseFloat(l.debit || 0);
            const kre = parseFloat(l.kredit || 0);
            jDebit += deb;
            jKredit += kre;
            if (cashCodes.has(l.kode_akun)) {
              jCashNet += (deb - kre);
            } else {
              const t = coaTypeMap.get(l.kode_akun);
              if (t === 'equity' || t === 'liability') hasEquityOrLiab = true;
            }
          });

          if (startDate && tgl < startDate) {
            openingCash += jCashNet;
            return;
          }
          if (!inPeriod(tgl)) return;

          if (tgl) {
            const dSlot = dailyMap.get(tgl) || { tanggal: tgl, total_debit: 0, total_kredit: 0, cash_net: 0, entries: 0 };
            dSlot.total_debit += jDebit;
            dSlot.total_kredit += jKredit;
            dSlot.cash_net += jCashNet;
            dSlot.entries += 1;
            dailyMap.set(tgl, dSlot);
          }

          if (jCashNet > 0) {
            if (hasEquityOrLiab) financingIn += jCashNet;
            else operatingIn += jCashNet;
          } else if (jCashNet < 0) {
            if (hasEquityOrLiab) financingOut += Math.abs(jCashNet);
            else operatingOut += Math.abs(jCashNet);
          }
        });

        const netOperating = operatingIn - operatingOut;
        const netFinancing = financingIn - financingOut;
        const netCashChange = netOperating + netFinancing;
        const dailyActivity = Array.from(dailyMap.values())
          .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
          .slice(-8);

        return {
          opening_cash: openingCash,
          operating_inflows: operatingIn,
          operating_outflows: operatingOut,
          net_operating: netOperating,
          financing_inflows: financingIn,
          financing_outflows: financingOut,
          net_financing: netFinancing,
          net_cash_change: netCashChange,
          closing_cash: openingCash + netCashChange,
          daily_activity: dailyActivity
        };
      })()
    };
  },

  async getAccountLedger(kodeAkun, { startDate = '', endDate = '' } = {}) {
    const coaList = await this.getCOA();
    const account = coaList.find(c => String(c.kode_akun) === String(kodeAkun || '111')) || coaList[0];
    if (!account) {
      return { account: null, saldo_awal: 0, total_debit: 0, total_kredit: 0, saldo_akhir: 0, entries: [] };
    }

    let journals = [];
    let lines = [];
    if (isCloud) {
      const [{ data: jData, error: jErr }, { data: lData, error: lErr }] = await Promise.all([
        supabase.from('journals').select('id, booking_id, tanggal, keterangan'),
        supabase.from('journal_lines').select('*').eq('kode_akun', account.kode_akun)
      ]);
      if (jErr) throw jErr;
      if (lErr) throw lErr;
      journals = jData || [];
      lines = lData || [];
    } else {
      journals = memoryDB.journals;
      lines = memoryDB.journal_lines.filter(l => l.kode_akun === account.kode_akun);
    }

    const jMap = new Map();
    journals.forEach(j => jMap.set(j.id, j));

    const enriched = lines.map(l => {
      const j = jMap.get(l.journal_id) || {};
      return {
        line_id: l.id,
        journal_id: l.journal_id,
        booking_id: j.booking_id || null,
        tanggal: String(j.tanggal || '').slice(0, 10) || '-',
        keterangan: j.keterangan || 'Transaksi Jurnal',
        debit: parseFloat(l.debit || 0),
        kredit: parseFloat(l.kredit || 0)
      };
    }).sort((a, b) => {
      if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
      if (a.journal_id !== b.journal_id) return a.journal_id - b.journal_id;
      return a.line_id - b.line_id;
    });

    const isDebitNormal = account.saldo_normal === 'debit';
    let saldoAwal = 0;
    let running = 0;
    let totalDebit = 0;
    let totalKredit = 0;
    const entries = [];

    enriched.forEach(row => {
      const delta = isDebitNormal ? (row.debit - row.kredit) : (row.kredit - row.debit);
      if (startDate && row.tanggal < startDate) {
        saldoAwal += delta;
        running += delta;
        return;
      }
      if (endDate && row.tanggal > endDate) {
        return;
      }
      running += delta;
      totalDebit += row.debit;
      totalKredit += row.kredit;
      entries.push({
        ...row,
        saldo_berjalan: running
      });
    });

    // Untuk akun 112 (Piutang), tandai setiap baris debit mana yang belum dilunasi
    if (String(account.kode_akun) === '112') {
      const creditByRef = new Map();
      const creditByBooking = new Map();
      const creditByInv = new Map();
      const extractInv = (txt) => {
        const m = String(txt || '').match(/INV\/[A-Z0-9]+\/\d+\/\d+/i);
        return m ? m[0].toUpperCase() : '';
      };

      enriched.forEach(r => {
        if (r.kredit <= 0) return;
        const refMatch = String(r.keterangan || '').match(/Ref\s*#(\d+)/i);
        if (refMatch) {
          const refId = Number(refMatch[1]);
          creditByRef.set(refId, (creditByRef.get(refId) || 0) + r.kredit);
          return;
        }
        if (r.booking_id) {
          const bid = Number(r.booking_id);
          creditByBooking.set(bid, (creditByBooking.get(bid) || 0) + r.kredit);
          return;
        }
        const inv = extractInv(r.keterangan);
        if (inv) {
          creditByInv.set(inv, (creditByInv.get(inv) || 0) + r.kredit);
        }
      });

      const netZeroAccount = running <= 0.01;
      entries.forEach(row => {
        row.invoice_code = extractInv(row.keterangan);
        if (row.debit <= 0 || netZeroAccount) {
          row.receivable_remaining = 0;
          row.is_settled = true;
          return;
        }
        let covered = 0;
        const refPool = creditByRef.get(Number(row.journal_id)) || 0;
        if (refPool > 0) {
          const take = Math.min(row.debit - covered, refPool);
          covered += take;
          creditByRef.set(Number(row.journal_id), refPool - take);
        }
        if (covered < row.debit && row.booking_id) {
          const bPool = creditByBooking.get(Number(row.booking_id)) || 0;
          if (bPool > 0) {
            const take = Math.min(row.debit - covered, bPool);
            covered += take;
            creditByBooking.set(Number(row.booking_id), bPool - take);
          }
        }
        if (covered < row.debit && row.invoice_code) {
          const invPool = creditByInv.get(row.invoice_code) || 0;
          if (invPool > 0) {
            const take = Math.min(row.debit - covered, invPool);
            covered += take;
            creditByInv.set(row.invoice_code, invPool - take);
          }
        }
        const rem = Math.max(0, Math.round((row.debit - covered) * 100) / 100);
        row.receivable_remaining = rem;
        row.is_settled = rem <= 0.01;
      });
    }

    return {
      account,
      saldo_awal: saldoAwal,
      total_debit: totalDebit,
      total_kredit: totalKredit,
      saldo_akhir: running,
      entries
    };
  },

  async settleReceivableJournals(journalIds, { bookingStatus = '' } = {}) {
    const cleanIds = [...new Set((journalIds || []).map(x => Number(x)).filter(n => Number.isInteger(n) && n > 0))].slice(0, 100);
    if (cleanIds.length === 0) {
      throw new Error('Pilih minimal satu transaksi piutang (DP) terlebih dahulu.');
    }

    const ledger112 = await this.getAccountLedger('112');
    const unsettledMap = new Map();
    (ledger112.entries || []).forEach(e => {
      if (e.debit > 0 && (e.receivable_remaining || 0) > 0.01) {
        unsettledMap.set(Number(e.journal_id), e);
      }
    });

    const bookings = await this.getBookings({ status: 'all' });
    const bookingById = new Map(bookings.map(b => [Number(b.id), b]));
    const bookingByInv = new Map(bookings.map(b => [String(b.invoice_code || '').toUpperCase(), b]));

    const wibDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const settledItems = [];
    let totalSettledAmount = 0;

    for (const jid of cleanIds) {
      const entry = unsettledMap.get(jid);
      if (!entry) continue;

      const amount = parseFloat(entry.receivable_remaining || 0);
      if (amount <= 0) continue;

      const inv = entry.invoice_code || '';
      const matchedBooking = (entry.booking_id && bookingById.get(Number(entry.booking_id))) || (inv && bookingByInv.get(inv)) || null;

      await this.createJournal({
        booking_id: matchedBooking ? Number(matchedBooking.id) : (entry.booking_id || null),
        tanggal: wibDate,
        keterangan: `Pelunasan Piutang Ref #${jid}${inv ? ` (${inv})` : ''} - ${matchedBooking ? matchedBooking.customer_name : entry.keterangan}`.slice(0, 250)
      }, [
        { kode_akun: '111', debit: amount, kredit: 0 },
        { kode_akun: '112', debit: 0, kredit: amount }
      ]);

      // Sinkronkan status booking ke Lunas (tanpa memicu jurnal duplikat)
      if (matchedBooking) {
        const updateFields = {};
        if (matchedBooking.payment_status !== 'Lunas') updateFields.payment_status = 'Lunas';
        if (bookingStatus && ['Menunggu', 'Aktif', 'Selesai', 'Dibatalkan'].includes(bookingStatus)) {
          updateFields.booking_status = bookingStatus;
        }
        if (Object.keys(updateFields).length > 0) {
          if (isCloud && supabase) {
            await supabase.from('bookings').update(updateFields).eq('id', Number(matchedBooking.id));
          } else {
            const mIdx = memoryDB.bookings.findIndex(b => Number(b.id) === Number(matchedBooking.id));
            if (mIdx !== -1) memoryDB.bookings[mIdx] = { ...memoryDB.bookings[mIdx], ...updateFields };
          }
        }
      }

      totalSettledAmount += amount;
      settledItems.push({ journal_id: jid, amount, invoice_code: inv || null });
    }

    return {
      settled_count: settledItems.length,
      total_settled: totalSettledAmount,
      items: settledItems
    };
  },

  // --- REPORTS ---
  async getReportsSummary() {
    const bookings = await this.getBookings();
    const items = await this.getItems();
    const todayStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    let totalRevenue = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let totalHours = 0;
    let completedCount = 0;
    let activeCount = 0;
    let todayCount = 0;
    let todayOmzet = 0;

    bookings.forEach(b => {
      if (b.booking_status === 'Batal' || b.booking_status === 'Dibatalkan') return;

      const price = parseFloat(b.total_price || 0);
      const hours = parseInt(b.duration_hours || 0, 10);
      totalHours += hours;

      if (b.payment_status === 'Lunas') {
        totalRevenue += price;
        totalPaid += price;
      } else if (b.payment_status === 'DP') {
        totalRevenue += price * 0.5;
        totalPaid += price * 0.5;
        totalPending += price * 0.5;
      } else {
        totalPending += price;
      }

      if (b.booking_date === todayStr) {
        todayCount++;
        todayOmzet += price;
      }

      if (b.booking_status === 'Selesai') completedCount++;
      if (b.booking_status === 'Aktif') activeCount++;
    });

    const validBookingsCount = bookings.filter(b => b.booking_status !== 'Batal' && b.booking_status !== 'Dibatalkan').length;

    return {
      kas_masuk: totalPaid,
      piutang: totalPending,
      total_transaksi: validBookingsCount,
      total_jam: totalHours,
      today_count: todayCount,
      today_omzet: todayOmzet,
      kpi: {
        total_revenue: totalRevenue,
        total_paid: totalPaid,
        total_pending: totalPending,
        total_bookings: validBookingsCount,
        active_bookings: activeCount,
        completed_bookings: completedCount,
        total_studios: items.filter(i => i.tipe === 'studio').length,
        total_gears: items.filter(i => i.tipe === 'alat').length
      }
    };
  },

  async getReportsAnalytics({ startDate = '', endDate = '' } = {}) {
    const allBookings = await this.getBookings();
    const validAll = allBookings.filter(b => b.booking_status !== 'Batal' && b.booking_status !== 'Dibatalkan');

    const periodRows = validAll.filter(b => {
      const d = String(b.booking_date || '').slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });

    let totalOmzet = 0;
    let cashIn = 0;
    let receivables = 0;
    let totalHours = 0;
    let paidSessions = 0;
    let partialSessions = 0;
    let unpaidSessions = 0;

    const itemMap = new Map();
    const methodMap = new Map();
    const unpaidList = [];

    periodRows.forEach(b => {
      const price = parseFloat(b.total_price || 0);
      const hours = parseFloat(b.duration_hours || 0);
      let paid = 0;
      let rem = price;

      if (b.payment_status === 'Lunas') {
        paid = price;
        rem = 0;
        paidSessions += 1;
      } else if (b.payment_status === 'DP') {
        paid = Math.round(price * 0.5);
        rem = price - paid;
        partialSessions += 1;
      } else {
        unpaidSessions += 1;
      }

      totalOmzet += price;
      cashIn += paid;
      receivables += rem;
      totalHours += hours;

      // Per item
      const itemName = b.item_name || 'Lainnya';
      const itemSlot = itemMap.get(itemName) || { item_name: itemName, sessions: 0, hours: 0, omzet: 0, cash_in: 0, receivables: 0 };
      itemSlot.sessions += 1;
      itemSlot.hours += hours;
      itemSlot.omzet += price;
      itemSlot.cash_in += paid;
      itemSlot.receivables += rem;
      itemMap.set(itemName, itemSlot);

      // Per payment method
      const method = b.payment_method || 'Lainnya';
      const mSlot = methodMap.get(method) || { method, sessions: 0, omzet: 0, cash_in: 0, receivables: 0 };
      mSlot.sessions += 1;
      mSlot.omzet += price;
      mSlot.cash_in += paid;
      mSlot.receivables += rem;
      methodMap.set(method, mSlot);

      if (rem > 0) {
        unpaidList.push({
          id: b.id,
          invoice_code: b.invoice_code,
          booking_date: b.booking_date,
          start_time: b.start_time,
          end_time: b.end_time_calculated || b.end_time,
          customer_name: b.customer_name,
          customer_phone: b.customer_phone,
          item_name: itemName,
          payment_method: method,
          payment_status: b.payment_status,
          booking_status: b.booking_status,
          total_price: price,
          uang_masuk: paid,
          sisa_tagihan: rem,
          is_expired: Boolean(b.is_expired)
        });
      }
    });

    const byItem = Array.from(itemMap.values())
      .map(row => ({
        ...row,
        rev_per_hour: row.hours > 0 ? Math.round(row.omzet / row.hours) : 0,
        avg_hours: row.sessions > 0 ? Math.round((row.hours / row.sessions) * 10) / 10 : 0,
        share_pct: totalOmzet > 0 ? Math.round((row.omzet / totalOmzet) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.omzet - a.omzet);

    const byPaymentMethod = Array.from(methodMap.values())
      .map(row => ({
        ...row,
        share_pct: cashIn > 0 ? Math.round((row.cash_in / cashIn) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.cash_in - a.cash_in);

    // Top Customers (Peringkat Pelanggan / Band Teratas)
    const customerMap = new Map();
    periodRows.forEach(b => {
      const phoneKey = String(b.customer_phone || '').replace(/\D/g, '') || String(b.customer_name || 'pelanggan').toLowerCase().trim();
      const price = parseFloat(b.total_price || 0);
      const paid = b.payment_status === 'Lunas' ? price : (b.payment_status === 'DP' ? Math.round(price * 0.5) : 0);
      const rem = Math.max(0, price - paid);
      const hours = parseFloat(b.duration_hours || 0);
      const cSlot = customerMap.get(phoneKey) || {
        customer_name: b.customer_name || 'Pelanggan',
        customer_phone: b.customer_phone || '-',
        sessions: 0,
        total_hours: 0,
        total_spend: 0,
        paid_amount: 0,
        unpaid_amount: 0
      };
      cSlot.sessions += 1;
      cSlot.total_hours += hours;
      cSlot.total_spend += price;
      cSlot.paid_amount += paid;
      cSlot.unpaid_amount += rem;
      customerMap.set(phoneKey, cSlot);
    });
    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.total_spend - a.total_spend)
      .slice(0, 6);

    unpaidList.sort((a, b) => b.sisa_tagihan - a.sisa_tagihan);

    // Monthly trend (keseluruhan histori non-batal)
    const monthMap = new Map();
    validAll.forEach(b => {
      const m = String(b.booking_date || b.created_at || '').slice(0, 7);
      if (!m) return;
      const price = parseFloat(b.total_price || 0);
      const paid = b.payment_status === 'Lunas' ? price : (b.payment_status === 'DP' ? Math.round(price * 0.5) : 0);
      const slot = monthMap.get(m) || { month: m, sessions: 0, omzet: 0, cash_in: 0, receivables: 0 };
      slot.sessions += 1;
      slot.omzet += price;
      slot.cash_in += paid;
      slot.receivables += Math.max(0, price - paid);
      monthMap.set(m, slot);
    });
    const monthlyTrend = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    const tunaiIn = byPaymentMethod.filter(m => m.method.toLowerCase().includes('tunai')).reduce((s, m) => s + m.cash_in, 0);
    const digitalIn = Math.max(0, cashIn - tunaiIn);

    const totalSessions = periodRows.length;
    const collectionRatePct = totalOmzet > 0 ? Math.round((cashIn / totalOmzet) * 1000) / 10 : 0;
    const avgOrderValue = totalSessions > 0 ? Math.round(totalOmzet / totalSessions) : 0;

    return {
      summary: {
        total_sessions: totalSessions,
        paid_sessions: paidSessions,
        partial_sessions: partialSessions,
        unpaid_sessions: unpaidSessions,
        total_omzet: totalOmzet,
        cash_in: cashIn,
        receivables,
        cash_drawer_tunai: tunaiIn,
        digital_qris_bank: digitalIn,
        collection_rate_pct: collectionRatePct,
        avg_order_value: avgOrderValue,
        total_hours: totalHours
      },
      by_item: byItem,
      by_payment_method: byPaymentMethod,
      top_customers: topCustomers,
      unpaid_list: unpaidList,
      monthly_trend: monthlyTrend
    };
  }
};

module.exports = {
  supabase,
  db
};
