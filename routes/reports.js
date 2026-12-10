/**
 * ========================================================
 * REPORTS & ANALYTICS ROUTES - SINGGAH SANA MUSIK
 * KPI Dashboard, Buku Besar Keuangan, & Export Ledger
 * ========================================================
 */

const express = require('express');
const router = express.Router();
const { db } = require('../db/supabase');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth');

// Seluruh endpoint Laporan Keuangan & Ledger Kas HANYA untuk Administrator
router.use(requireAdmin);

// KPI Summary
async function handleSummary(req, res) {
  try {
    const summary = await db.getReportsSummary();
    return res.json({
      status: 'success',
      data: summary
    });
  } catch (err) {
    console.error('Reports summary error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Ledger / Rekapitulasi Transaksi
async function handleLedger(req, res) {
  try {
    const paymentStatus = req.query.payment_status || req.query.status || 'all';
    const startDate = (req.query.start_date || '').trim();
    const endDate = (req.query.end_date || '').trim();
    const search = (req.query.search || '').trim();

    let bookings = await db.getBookings({ search });

    // Filter status pembayaran jika bukan 'all'
    if (paymentStatus !== 'all') {
      bookings = bookings.filter(b => b.payment_status === paymentStatus);
    }

    // Filter tanggal periode jika ada
    if (startDate && endDate) {
      bookings = bookings.filter(b => {
        const d = (b.booking_date || '').slice(0, 10);
        return d >= startDate && d <= endDate;
      });
    }

    // Exclude transaksi yang berstatus Batal / Dibatalkan
    bookings = bookings.filter(b => b.booking_status !== 'Batal' && b.booking_status !== 'Dibatalkan');

    // Hitung uang_masuk dan sisa_tagihan
    const mapped = bookings.map(r => {
      const tot = parseFloat(r.total_price || 0);
      let uangMasuk = 0;
      let sisaTagihan = tot;

      if (r.payment_status === 'Lunas') {
        uangMasuk = tot;
        sisaTagihan = 0;
      } else if (r.payment_status === 'DP') {
        uangMasuk = Math.round(tot * 0.5);
        sisaTagihan = tot - uangMasuk;
      } else {
        uangMasuk = 0;
        sisaTagihan = tot;
      }

      return {
        ...r,
        uang_masuk: uangMasuk,
        sisa_tagihan: sisaTagihan
      };
    });

    return res.json({
      status: 'success',
      data: mapped,
      count: mapped.length
    });
  } catch (err) {
    console.error('Reports ledger error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Trend Pendapatan
async function handleTrend(req, res) {
  try {
    const bookings = await db.getBookings();
    const monthlyMap = {};

    bookings.forEach(b => {
      if (b.booking_status === 'Batal' || b.booking_status === 'Dibatalkan') return;
      if (b.payment_status === 'Lunas' || b.payment_status === 'DP') {
        const m = (b.booking_date || '').slice(0, 7) || '2026-10';
        const val = parseFloat(b.total_price || 0) * (b.payment_status === 'DP' ? 0.5 : 1.0);
        monthlyMap[m] = (monthlyMap[m] || 0) + val;
      }
    });

    const trend = Object.keys(monthlyMap).sort().map(month => ({
      month,
      revenue: monthlyMap[month]
    }));

    return res.json({
      status: 'success',
      data: trend
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Analitik Lengkap (Per Layanan, Metode Bayar, Piutang Mendesak, & Tren Bulanan)
async function handleAnalytics(req, res) {
  try {
    const startDate = (req.query.start_date || '').trim();
    const endDate = (req.query.end_date || '').trim();
    const analytics = await db.getReportsAnalytics({ startDate, endDate });
    return res.json({
      status: 'success',
      data: analytics
    });
  } catch (err) {
    console.error('Reports analytics error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Dispatcher untuk fleksibilitas (?action=...)
router.all('/', (req, res) => {
  const action = req.query.action || req.body.action || 'summary';
  if (action === 'summary') return handleSummary(req, res);
  if (action === 'ledger') return handleLedger(req, res);
  if (action === 'trend') return requireSuperAdmin(req, res, () => handleTrend(req, res));
  if (action === 'analytics') return requireSuperAdmin(req, res, () => handleAnalytics(req, res));
  return handleSummary(req, res);
});

// RESTful routes
router.get('/summary', handleSummary);
router.get('/ledger', handleLedger);
router.get('/trend', requireSuperAdmin, handleTrend);
router.get('/analytics', requireSuperAdmin, handleAnalytics);

module.exports = router;

