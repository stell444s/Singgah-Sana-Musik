/**
 * ========================================================
 * BOOKINGS & PENYEWAAN ROUTES - SINGGAH SANA MUSIK
 * Transaksi Sewa Studio, Jadwal, Kwitansi, & Auto-Jurnal ERP
 * ========================================================
 */

const express = require('express');
const router = express.Router();
const { db } = require('../db/supabase');
const { optionalAuth, requireAdmin, requireSuperAdmin } = require('../middleware/auth');

// Harga addons resmi di sisi server (mencegah manipulasi harga dari client)
const ADDON_PRICES = {
  'double pedal drum': 15000,
  'wireless mic shure': 15000,
  'synthesizer roland': 25000,
  'audio multi-track wav': 50000
};

// Validasi jam operasional studio (Buka 09:00 WIB, Last Order 20:00 WIB, Tutup 21:00 WIB)
function validateOperatingHours(startTime, durHours) {
  const parts = String(startTime || '').trim().split(':');
  if (parts.length < 2) {
    return 'Format jam mulai tidak valid.';
  }
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return 'Format jam mulai tidak valid.';
  }
  const startMin = (h * 60) + m;
  const OPEN_MIN = 9 * 60;       // 09:00 WIB
  const LAST_ORDER_MIN = 20 * 60; // 20:00 WIB
  const CLOSE_MIN = 21 * 60;      // 21:00 WIB

  if (startMin < OPEN_MIN || startMin > LAST_ORDER_MIN) {
    return 'Studio hanya menerima pemesanan pukul 09.00 - 20.00 WIB. Last order jam 20.00 WIB karena studio tutup pukul 21.00 WIB.';
  }

  const durH = Math.max(1, parseInt(durHours, 10) || 1);
  if (durH < 24) {
    const endMin = startMin + (durH * 60);
    if (endMin > CLOSE_MIN) {
      const endH = Math.floor(endMin / 60) % 24;
      const endM = endMin % 60;
      const endFormatted = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
      return `Sesi berakhir pukul ${endFormatted} WIB (melewati jam tutup studio pukul 21.00 WIB). Last order jam 20.00 WIB hanya untuk maksimal 1 jam — silakan majukan jam mulai atau kurangi durasi.`;
    }
  }
  return null;
}

// Helper normalisasi digit HP (untuk pencocokan persis Cek Booking publik)
function normalizePhoneDigits(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('62')) d = '0' + d.slice(2);
  else if (d.startsWith('8')) d = '0' + d;
  return d;
}

function hasDangerousMarkup(str, allowNewlines = false) {
  const s = String(str || '');
  const ctrlRe = allowNewlines ? /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/ : /[\x00-\x1F\x7F]/;
  return /[<>]/.test(s) || ctrlRe.test(s);
}

// List Bookings (Admin: Semua Data; Publik: Wajib menyertakan Kode Invoice lengkap atau No HP minimal 9 digit)
async function handleList(req, res) {
  try {
    const isAdminUser = Boolean(req.user && req.user.role === 'admin');
    const status = req.query.status || 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    if (!isAdminUser) {
      const isFullInvoice = /^INV\/SSM\/\d{8}\/\d{2,6}$/i.test(search);
      const searchDigits = normalizePhoneDigits(search);
      const isFullPhone = searchDigits.length >= 9 && searchDigits.length <= 16;

      if (!isFullInvoice && !isFullPhone) {
        return res.status(401).json({
          status: 'error',
          message: 'Untuk privasi pelanggan, masukkan Kode Invoice lengkap (contoh: INV/SSM/20261210/001) atau Nomor WhatsApp lengkap (minimal 9 digit).'
        });
      }

      const allMatched = await db.getBookings({ status: 'all', search: isFullInvoice ? search : searchDigits.slice(-8), date: '' });
      const exactMatches = allMatched.filter(b => {
        if (isFullInvoice) {
          return String(b.invoice_code || '').trim().toUpperCase() === search.toUpperCase();
        }
        return normalizePhoneDigits(b.customer_phone) === searchDigits;
      });

      const exactOrSafe = exactMatches.map(b => ({
        invoice_code: b.invoice_code,
        customer_name: b.customer_name || '',
        customer_phone: isFullPhone ? (b.customer_phone || '') : '',
        item_name: b.item_name,
        booking_date: b.booking_date,
        start_time: b.start_time,
        end_time: b.end_time,
        duration_hours: b.duration_hours,
        extra_items: b.extra_items || '',
        extra_fee: b.extra_fee || 0,
        total_price: b.total_price,
        payment_method: b.payment_method || 'QRIS',
        payment_status: b.payment_status,
        booking_status: b.booking_status,
        notes: b.notes || ''
      }));
      return res.json({
        status: 'success',
        data: exactOrSafe,
        count: exactOrSafe.length
      });
    }

    const bookings = await db.getBookings({ status, search, date });
    return res.json({
      status: 'success',
      data: bookings,
      count: bookings.length
    });
  } catch (err) {
    console.error('List bookings error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Cek Bentrok Jadwal Studio
async function handleCheckConflict(req, res) {
  try {
    const item_id = parseInt(req.query.item_id || 0, 10);
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const start_time = typeof req.query.start_time === 'string' ? req.query.start_time.trim() : '';
    let duration = parseInt(req.query.duration || 2, 10);
    if (!Number.isInteger(duration) || duration < 1) duration = 1;
    if (duration > 720) duration = 720;

    if (!Number.isInteger(item_id) || item_id <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(start_time)) {
      return res.json({ status: 'success', conflict: false });
    }

    const targetItem = await db.getItemById(item_id);
    if (targetItem && targetItem.status === 'perbaikan') {
      return res.json({
        status: 'success',
        conflict: true,
        reason: 'maintenance',
        message: `${targetItem.nama} sedang dalam masa maintenance/perbaikan dan belum tersedia untuk dipesan.`
      });
    }

    const hoursError = validateOperatingHours(start_time, duration);
    if (hoursError) {
      return res.json({
        status: 'success',
        conflict: true,
        reason: 'closed_hours',
        message: hoursError
      });
    }

    const conflict = await db.checkBookingConflict(item_id, date, start_time, duration);
    if (conflict) {
      return res.json({
        status: 'success',
        conflict: true,
        message: `Jadwal bentrok dengan ${conflict.customer_name} (${conflict.start_time} - ${conflict.end_time} WIB)`,
        data: conflict
      });
    } else {
      return res.json({
        status: 'success',
        conflict: false,
        message: 'Jadwal tersedia dan siap dipesan!'
      });
    }
  } catch (err) {
    console.error('Conflict check error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Buat Booking Baru
async function handleCreate(req, res) {
  try {
    const {
      customer_name,
      customer_phone,
      item_id,
      booking_date,
      start_time = '14:00',
      duration_hours = 2,
      extra_items = '',
      payment_method = 'QRIS',
      payment_status = 'Lunas',
      notes = ''
    } = req.body || {};

    if (typeof customer_name !== 'string' || typeof customer_phone !== 'string' || typeof booking_date !== 'string' || !customer_name.trim() || !customer_phone.trim() || !booking_date.trim()) {
      return res.status(400).json({
        status: 'error',
        message: 'Nama lengkap, nomor WhatsApp, dan tanggal sewa wajib diisi!'
      });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(booking_date.trim())) {
      return res.status(400).json({
        status: 'error',
        message: 'Format tanggal sewa tidak valid (gunakan YYYY-MM-DD)!'
      });
    }
    const cleanPhoneInput = customer_phone.trim();
    if (!/^[\d+\-\s()]{7,25}$/.test(cleanPhoneInput)) {
      return res.status(400).json({
        status: 'error',
        message: 'Format nomor WhatsApp tidak valid (gunakan 7-25 digit angka)!'
      });
    }
    if (customer_name.trim().length > 120 || String(notes || '').length > 500 || String(extra_items || '').length > 250) {
      return res.status(400).json({
        status: 'error',
        message: 'Panjang nama, tambahan alat, atau catatan melebihi batas yang diperbolehkan!'
      });
    }
    if (hasDangerousMarkup(customer_name, false) || hasDangerousMarkup(notes, true) || hasDangerousMarkup(extra_items, false)) {
      return res.status(400).json({
        status: 'error',
        message: 'Input mengandung karakter tidak diizinkan (< atau >).'
      });
    }

    // Validasi item wajib ada di database
    const parsedItemId = parseInt(item_id || 0, 10);
    if (!Number.isInteger(parsedItemId) || parsedItemId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Pilihan studio atau alat tidak valid!' });
    }
    const item = await db.getItemById(parsedItemId);
    if (!item) {
      return res.status(404).json({ status: 'error', message: 'Studio atau alat yang dipilih tidak ditemukan!' });
    }
    if (item.status === 'perbaikan') {
      return res.status(409).json({
        status: 'error',
        message: `${item.nama} sedang dalam masa maintenance/perbaikan dan tidak dapat dipesan saat ini.`
      });
    }
    const itemName = item.nama;
    const ratePerHour = parseFloat(item.harga || 60000);

    // Validasi durasi & metode pembayaran
    let durH = parseInt(duration_hours, 10);
    if (isNaN(durH) || durH < 1) durH = 1;
    if (durH > 720) durH = 720; // Maksimal 30 hari per sekali booking

    const hoursError = validateOperatingHours(start_time, durH);
    if (hoursError) {
      return res.status(400).json({
        status: 'error',
        message: hoursError
      });
    }

    // Validasi bentrok jadwal di sisi server (cegah bypass UI / double booking)
    const conflict = await db.checkBookingConflict(parsedItemId, booking_date.trim(), String(start_time).trim(), durH);
    if (conflict) {
      return res.status(409).json({
        status: 'error',
        message: `Jadwal bentrok dengan sesi ${conflict.customer_name} (${conflict.start_time} - ${conflict.end_time} WIB). Silakan pilih jam atau studio lain.`
      });
    }

    const allowedMethods = ['QRIS', 'Transfer BNI', 'Tunai di Kasir'];
    const safePayMethod = allowedMethods.includes(payment_method) ? payment_method : 'QRIS';
    const allowedPayStatuses = ['Lunas', 'DP', 'Belum Bayar'];
    const safePayStatus = allowedPayStatuses.includes(payment_status) ? payment_status : 'Lunas';

    // Hitung total harga MUTLAK di server hanya dari addon resmi whitelist
    let extraTotal = 0;
    const cleanAddonNames = [];
    const seenAddons = new Set();
    String(extra_items || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 10).forEach(addon => {
      const key = addon.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(ADDON_PRICES, key) && !seenAddons.has(key)) {
        seenAddons.add(key);
        cleanAddonNames.push(addon);
        extraTotal += ADDON_PRICES[key];
      }
    });
    const finalTotal = (ratePerHour * durH) + extraTotal;

    // Hitung jam selesai (adaptif untuk sewa per jam maupun peminjaman harian)
    const startParts = start_time.split(':');
    const startH = parseInt(startParts[0], 10) || 9;
    const startM = parseInt(startParts[1] || '0', 10);
    let endTime = '';
    if (durH >= 24) {
      const remH = durH % 24;
      const endH = (startH + remH) % 24;
      endTime = `${String(endH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
    } else {
      const endH = startH + durH;
      endTime = `${String(endH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
    }

    const scheduleWin = db.computeBookingWindow({
      booking_date: booking_date.trim(),
      start_time: String(start_time).trim(),
      duration_hours: durH
    });
    const initialBookingStatus = (scheduleWin.startMs && Date.now() < scheduleWin.startMs) ? 'Menunggu' : 'Aktif';

    const newBooking = await db.createBooking({
      customer_name: customer_name.trim(),
      customer_phone: customer_phone.trim(),
      item_id: item_id ? parseInt(item_id, 10) : null,
      item_name: itemName,
      booking_date,
      start_time,
      duration_hours: durH,
      end_time: endTime,
      extra_items: cleanAddonNames.join(', '),
      total_price: finalTotal,
      payment_method: safePayMethod,
      payment_status: safePayStatus,
      booking_status: initialBookingStatus,
      notes: (notes || '').trim(),
      user_id: req.user ? req.user.id : null
    });

    const durationText = durH >= 24 
      ? `${Math.floor(durH / 24)} Hari` + (durH % 24 > 0 ? ` ${durH % 24} Jam` : ` (${durH} Jam)`)
      : `${durH} Jam`;

    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim().toLowerCase();
    const safeProto = rawProto === 'http' ? 'http' : 'https';
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost);
    const isCustomDomain = /^(www\.)?singgah-sana-musik\.my\.id$/i.test(rawHost);
    const safeOrigin = isLocalHost
      ? `${safeProto}://${rawHost}`
      : (isCustomDomain ? `https://${rawHost.replace(/^www\./i, '')}` : 'https://singgah-sana-musik.my.id');
    const receiptPublicUrl = `${safeOrigin}/struk.html?code=${encodeURIComponent(newBooking.invoice_code)}`;

    const waText = encodeURIComponent(
      `*KONFIRMASI BOOKING - SINGGAH SANA MUSIK*\n` +
      `--------------------------------------\n` +
      `- No. Invoice : ${newBooking.invoice_code}\n` +
      `- Nama Penyewa : ${newBooking.customer_name}\n` +
      `- WhatsApp : ${newBooking.customer_phone}\n` +
      `- Studio / Alat : ${newBooking.item_name}\n` +
      `- Tanggal : ${newBooking.booking_date}\n` +
      `- Durasi & Jam : ${newBooking.start_time} - ${newBooking.end_time} WIB (${durationText})\n` +
      (newBooking.extra_items ? `- Tambahan : ${newBooking.extra_items}\n` : '') +
      (newBooking.notes ? `- Catatan : ${newBooking.notes}\n` : '') +
      `- Total Biaya : Rp ${parseFloat(newBooking.total_price || 0).toLocaleString('id-ID')}\n` +
      `- Pembayaran : ${newBooking.payment_method} (${newBooking.payment_status})\n` +
      `--------------------------------------\n` +
      `Link Struk Nota & Unduh PDF:\n` +
      `${receiptPublicUrl}\n\n` +
      `Halo Admin, saya telah melakukan pemesanan studio/alat musik. Mohon konfirmasinya (file PDF struk juga terlampir / dapat diunduh dari tautan di atas). Terima kasih!`
    );
    const wa_url = `https://wa.me/6281226759891?text=${waText}`;

    return res.json({
      status: 'success',
      message: `Pemesanan berhasil dibuat! Kode Invoice: ${newBooking.invoice_code}`,
      data: newBooking,
      invoice_code: newBooking.invoice_code,
      total_price: newBooking.total_price,
      wa_url
    });
  } catch (err) {
    console.error('Create booking error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Update Status Booking (Admin)
async function handleUpdateStatus(req, res) {
  try {
    const id = req.body.id || req.params.id;
    const { booking_status, payment_status } = req.body;

    if (!id) return res.status(400).json({ status: 'error', message: 'ID transaksi wajib disertakan!' });

    const allowedBookingStatuses = ['Menunggu', 'Aktif', 'Selesai', 'Dibatalkan'];
    const allowedPaymentStatuses = ['Lunas', 'DP', 'Belum Bayar'];
    if (booking_status && !allowedBookingStatuses.includes(booking_status)) {
      return res.status(400).json({ status: 'error', message: 'Status booking tidak valid!' });
    }
    if (payment_status && !allowedPaymentStatuses.includes(payment_status)) {
      return res.status(400).json({ status: 'error', message: 'Status pembayaran tidak valid!' });
    }

    const updated = await db.updateBookingStatus(id, { booking_status, payment_status });
    if (!updated) return res.status(404).json({ status: 'error', message: 'Transaksi tidak ditemukan' });

    return res.json({
      status: 'success',
      message: `Status transaksi berhasil diperbarui!`,
      data: updated
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Update Status Banyak Booking Sekaligus (Admin)
async function handleBatchUpdateStatus(req, res) {
  try {
    let { ids, booking_status, payment_status } = req.body || {};
    if (typeof ids === 'string') {
      try { ids = JSON.parse(ids); } catch (e) { ids = ids.split(',').map(s => s.trim()); }
    }
    const cleanIds = [...new Set((Array.isArray(ids) ? ids : []).map(x => Number(x)).filter(n => Number.isInteger(n) && n > 0))];
    if (cleanIds.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Pilih minimal satu transaksi terlebih dahulu.' });
    }

    const allowedBookingStatuses = ['Menunggu', 'Aktif', 'Selesai', 'Dibatalkan'];
    const allowedPaymentStatuses = ['Lunas', 'DP', 'Belum Bayar'];
    const cleanPay = payment_status ? String(payment_status).trim() : '';
    const cleanBook = booking_status ? String(booking_status).trim() : '';

    if (!cleanPay && !cleanBook) {
      return res.status(400).json({ status: 'error', message: 'Pilih status pembayaran atau status reservasi yang ingin diterapkan.' });
    }
    if (cleanBook && !allowedBookingStatuses.includes(cleanBook)) {
      return res.status(400).json({ status: 'error', message: 'Status reservasi tidak valid!' });
    }
    if (cleanPay && !allowedPaymentStatuses.includes(cleanPay)) {
      return res.status(400).json({ status: 'error', message: 'Status pembayaran tidak valid!' });
    }

    const updated = await db.batchUpdateBookingStatus(cleanIds, {
      booking_status: cleanBook || undefined,
      payment_status: cleanPay || undefined
    });

    return res.json({
      status: 'success',
      updated_count: updated.length,
      message: `${updated.length} transaksi berhasil diperbarui!`,
      data: updated
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Delete Booking (Admin)
async function handleDelete(req, res) {
  try {
    const id = req.body.id || req.params.id || req.query.id;
    if (!id) return res.status(400).json({ status: 'error', message: 'ID transaksi wajib disertakan!' });

    const success = await db.deleteBooking(id);
    if (!success) return res.status(404).json({ status: 'error', message: 'Transaksi tidak ditemukan' });

    return res.json({
      status: 'success',
      message: 'Transaksi booking berhasil dihapus!'
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Status Real-Time Studio & Alat (Publik, tanpa PII pelanggan)
async function handleLiveStatus(req, res) {
  try {
    const bookings = await db.getBookings({ status: 'all' });
    const now = Date.now();
    const todayWib = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const byItem = {};

    bookings.forEach(b => {
      if (!b.item_id) return;
      const st = b.booking_status || 'Menunggu';
      if (st === 'Selesai' || st === 'Dibatalkan' || st === 'Batal') return;
      if (!b.start_at_ms || !b.end_at_ms) return;

      const key = String(b.item_id);
      if (!byItem[key]) {
        byItem[key] = {
          item_id: b.item_id,
          state: 'available',
          end_at_ms: null,
          end_date: null,
          end_time: null,
          overtime_count: 0,
          next_start_time: null
        };
      }

      const slot = byItem[key];
      if (now >= b.start_at_ms && now < b.end_at_ms) {
        slot.state = 'occupied';
        slot.end_at_ms = b.end_at_ms;
        slot.end_date = b.end_date;
        slot.end_time = b.end_time_calculated || b.end_time;
      } else if (now >= b.end_at_ms) {
        slot.overtime_count += 1;
        if (slot.state === 'available') {
          slot.state = 'overtime';
          slot.end_at_ms = b.end_at_ms;
          slot.end_date = b.end_date;
          slot.end_time = b.end_time_calculated || b.end_time;
        }
      } else if (b.booking_date === todayWib && (!slot.next_start_time || b.start_time < slot.next_start_time)) {
        slot.next_start_time = b.start_time;
      }
    });

    return res.json({
      status: 'success',
      server_now_ms: now,
      data: byItem
    });
  } catch (err) {
    console.error('Live status error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Tandai Semua Booking yang Masa Sewanya Sudah Lewat Menjadi Selesai (Admin)
async function handleCompleteExpired(req, res) {
  try {
    const onlyPaid = req.body?.only_paid === true || req.body?.only_paid === '1' || req.query?.only_paid === '1';
    const updated = await db.completeExpiredBookings({ onlyPaid });
    return res.json({
      status: 'success',
      updated_count: updated.length,
      message: updated.length > 0
        ? `${updated.length} sesi sewa yang waktunya habis telah ditandai Selesai.`
        : 'Tidak ada sesi sewa habis yang perlu diselesaikan.',
      data: updated
    });
  } catch (err) {
    console.error('Complete expired error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Dispatcher untuk fleksibilitas (?action=...)
router.all('/', optionalAuth, (req, res) => {
  const action = req.query.action || req.body.action || 'list';
  if (action === 'list') return handleList(req, res);
  if (action === 'live_status') return handleLiveStatus(req, res);
  if (action === 'check_conflict') return handleCheckConflict(req, res);
  if (action === 'create') return handleCreate(req, res);
  if (action === 'update_status') return requireAdmin(req, res, () => handleUpdateStatus(req, res));
  if (action === 'batch_update_status') return requireAdmin(req, res, () => handleBatchUpdateStatus(req, res));
  if (action === 'complete_expired') return requireAdmin(req, res, () => handleCompleteExpired(req, res));
  if (action === 'delete') return requireSuperAdmin(req, res, () => handleDelete(req, res));
  return handleList(req, res);
});

// RESTful routes
router.get('/list', optionalAuth, handleList);
router.get('/live_status', handleLiveStatus);
router.get('/check_conflict', handleCheckConflict);
router.post('/create', optionalAuth, handleCreate);
router.post('/update_status', requireAdmin, handleUpdateStatus);
router.post('/batch_update_status', requireAdmin, handleBatchUpdateStatus);
router.post('/complete_expired', requireAdmin, handleCompleteExpired);
router.post('/delete', requireSuperAdmin, handleDelete);
router.post('/', optionalAuth, handleCreate);
router.put('/:id/status', requireAdmin, handleUpdateStatus);
router.delete('/:id', requireSuperAdmin, handleDelete);

module.exports = router;

