/**
 * ========================================================
 * ACCOUNTING & ERP ROUTES - SINGGAH SANA MUSIK
 * Double-Entry Bookkeeping, Jurnal Umum, COA, & Neraca Saldo
 * ========================================================
 */

const express = require('express');
const router = express.Router();
const { db } = require('../db/supabase');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth');

// Seluruh endpoint Keuangan & Akuntansi ERP HANYA untuk Administrator
router.use(requireAdmin);

// List Chart of Accounts (COA)
async function handleCOA(req, res) {
  try {
    const coaList = await db.getCOA();
    return res.json({
      status: 'success',
      data: coaList,
      count: coaList.length
    });
  } catch (err) {
    console.error('COA error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Tambah Akun COA Baru
async function handleAddCOA(req, res) {
  try {
    const { kode_akun, nama_akun, tipe_akun, saldo_normal } = req.body;
    if (!kode_akun || !nama_akun || !tipe_akun || !saldo_normal) {
      return res.status(400).json({ status: 'error', message: 'Semua kolom akun COA wajib diisi!' });
    }

    const cleanKode = String(kode_akun).trim();
    const cleanNama = String(nama_akun).trim();
    const cleanTipe = String(tipe_akun).trim().toLowerCase();
    const rawSaldo = String(saldo_normal).trim().toLowerCase();
    const cleanSaldo = rawSaldo === 'kredit' ? 'credit' : rawSaldo;

    if (!/^[A-Za-z0-9.\-_]{1,20}$/.test(cleanKode) || cleanNama.length < 2 || cleanNama.length > 120 || /[<>]/.test(cleanNama)) {
      return res.status(400).json({ status: 'error', message: 'Kode akun (maks 20 karakter alfanumerik) atau nama akun tidak valid!' });
    }
    if (!['asset', 'liability', 'equity', 'revenue', 'expense'].includes(cleanTipe)) {
      return res.status(400).json({ status: 'error', message: 'Tipe akun COA tidak valid!' });
    }
    if (!['debit', 'credit'].includes(cleanSaldo)) {
      return res.status(400).json({ status: 'error', message: 'Saldo normal akun harus debit atau credit!' });
    }

    const newCOA = await db.createCOA({
      kode_akun: cleanKode,
      nama_akun: cleanNama,
      tipe_akun: cleanTipe,
      saldo_normal: cleanSaldo
    });

    return res.json({
      status: 'success',
      message: `Akun ${newCOA.kode_akun} - ${newCOA.nama_akun} berhasil ditambahkan!`,
      data: newCOA
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Impor Bagan Akun (COA) dari Spreadsheet Excel / JSON
async function handleImportCOA(req, res) {
  try {
    let accounts = req.body.accounts;
    if (typeof accounts === 'string') {
      try { accounts = JSON.parse(accounts); } catch (e) {}
    }
    if (!accounts || !Array.isArray(accounts) || accounts.length === 0 || accounts.length > 500) {
      return res.status(400).json({ status: 'error', message: 'Data akun tidak valid, kosong, atau melebihi batas 500 baris!' });
    }

    const upsert = req.body.upsert !== false && req.body.upsert !== 'false';
    const result = await db.importCOA(accounts, upsert);

    return res.json({
      status: 'success',
      message: `Berhasil mengimpor ${result.count} akun ke Bagan Akun (COA)!`,
      count: result.count
    });
  } catch (err) {
    console.error('Import COA error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// List Jurnal Umum (Header & Baris Debit/Kredit)
async function handleJournals(req, res) {
  try {
    const journals = await db.getJournals();
    return res.json({
      status: 'success',
      data: journals,
      count: journals.length
    });
  } catch (err) {
    console.error('Journals error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Buat Entri Jurnal Umum Manual
async function handleCreateJournal(req, res) {
  try {
    let { tanggal, keterangan, lines } = req.body;
    if (!tanggal || !keterangan) {
      return res.status(400).json({ status: 'error', message: 'Tanggal dan keterangan jurnal wajib diisi!' });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal).trim())) {
      return res.status(400).json({ status: 'error', message: 'Format tanggal jurnal tidak valid (YYYY-MM-DD)!' });
    }
    if (typeof keterangan !== 'string' || String(keterangan).trim().length > 300 || /[<>]/.test(keterangan)) {
      return res.status(400).json({ status: 'error', message: 'Keterangan jurnal tidak valid (maksimal 300 karakter & tanpa tag HTML)!' });
    }

    if (typeof lines === 'string') {
      try {
        lines = JSON.parse(lines);
      } catch (e) {
        return res.status(400).json({ status: 'error', message: 'Format baris jurnal tidak valid' });
      }
    }

    if (!Array.isArray(lines) || lines.length < 2 || lines.length > 50) {
      return res.status(400).json({ status: 'error', message: 'Jurnal harus memiliki 2 sampai 50 baris (Debit & Kredit berpasangan)!' });
    }

    const newJournal = await db.createJournal({
      tanggal,
      keterangan: keterangan.trim(),
      booking_id: null
    }, lines);

    return res.json({
      status: 'success',
      message: 'Jurnal umum berhasil disimpan dan dibukukan ke buku besar!',
      data: newJournal
    });
  } catch (err) {
    console.error('Create journal error:', err);
    return res.status(400).json({ status: 'error', message: err.message });
  }
}

// Neraca Saldo (Trial Balance)
async function handleTrialBalance(req, res) {
  try {
    const tb = await db.getTrialBalance();
    const formatted = tb.trial_balance.map(r => ({
      ...r,
      final_debit: r.debit,
      final_kredit: r.kredit
    }));
    return res.json({
      status: 'success',
      data: formatted,
      trial_balance: formatted,
      grand_debit: tb.grand_debit,
      grand_kredit: tb.grand_kredit,
      is_balanced: tb.is_balanced
    });
  } catch (err) {
    console.error('Trial balance error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Ringkasan Akuntansi (Overview)
async function handleOverview(req, res) {
  try {
    const overview = await db.getAccountingOverview();
    return res.json({
      status: 'success',
      data: overview
    });
  } catch (err) {
    console.error('Accounting overview error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Laporan Laba Rugi & Neraca Posisi Keuangan
async function handleStatements(req, res) {
  try {
    const startDate = (req.query.start_date || '').trim();
    const endDate = (req.query.end_date || '').trim();
    const statements = await db.getFinancialStatements({ startDate, endDate });
    return res.json({
      status: 'success',
      data: statements
    });
  } catch (err) {
    console.error('Financial statements error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Buku Besar per Akun (General Ledger)
async function handleLedger(req, res) {
  try {
    const kodeAkun = (req.query.kode_akun || '111').trim();
    const startDate = (req.query.start_date || '').trim();
    const endDate = (req.query.end_date || '').trim();
    const ledger = await db.getAccountLedger(kodeAkun, { startDate, endDate });
    return res.json({
      status: 'success',
      data: ledger
    });
  } catch (err) {
    console.error('Account ledger error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Pelunasan Massal Piutang Sewa (Akun 112 -> Kas 111 + Sinkron Status Lunas)
async function handleSettleReceivables(req, res) {
  try {
    let { journal_ids, booking_status } = req.body || {};
    if (typeof journal_ids === 'string') {
      try { journal_ids = JSON.parse(journal_ids); } catch (e) { journal_ids = journal_ids.split(',').map(s => s.trim()); }
    }
    const cleanIds = [...new Set((Array.isArray(journal_ids) ? journal_ids : []).map(x => Number(x)).filter(n => Number.isInteger(n) && n > 0))];
    if (cleanIds.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Pilih minimal satu piutang DP untuk dilunasi.' });
    }
    const cleanBookingStatus = booking_status ? String(booking_status).trim() : '';
    if (cleanBookingStatus && !['Menunggu', 'Aktif', 'Selesai', 'Dibatalkan'].includes(cleanBookingStatus)) {
      return res.status(400).json({ status: 'error', message: 'Status reservasi tidak valid.' });
    }

    const result = await db.settleReceivableJournals(cleanIds, { bookingStatus: cleanBookingStatus });
    return res.json({
      status: 'success',
      message: result.settled_count > 0
        ? `${result.settled_count} piutang (total Rp ${result.total_settled.toLocaleString('id-ID')}) berhasil dilunasi ke Kas!`
        : 'Seluruh item yang dipilih sudah berstatus Lunas.',
      data: result
    });
  } catch (err) {
    return res.status(400).json({ status: 'error', message: err.message });
  }
}

// Dispatcher untuk fleksibilitas (?action=...)
router.all('/', (req, res) => {
  const action = req.query.action || req.body.action || 'overview';
  if (action === 'overview') return handleOverview(req, res);
  if (action === 'coa') return handleCOA(req, res);
  if (action === 'add_coa') return requireSuperAdmin(req, res, () => handleAddCOA(req, res));
  if (action === 'import_coa') return requireSuperAdmin(req, res, () => handleImportCOA(req, res));
  if (action === 'journals') return handleJournals(req, res);
  if (action === 'create_journal' || action === 'add_journal') return requireSuperAdmin(req, res, () => handleCreateJournal(req, res));
  if (action === 'trial_balance') return handleTrialBalance(req, res);
  if (action === 'statements') return handleStatements(req, res);
  if (action === 'ledger') return handleLedger(req, res);
  if (action === 'settle_receivables') return requireSuperAdmin(req, res, () => handleSettleReceivables(req, res));
  return handleOverview(req, res);
});

// RESTful routes (Admin Operasional hanya bisa membaca & mencetak; mutasi WAJIB Super Admin)
router.get('/overview', handleOverview);
router.get('/summary', handleOverview);
router.get('/coa', handleCOA);
router.post('/coa', requireSuperAdmin, handleAddCOA);
router.post('/coa/import', requireSuperAdmin, handleImportCOA);
router.post('/import_coa', requireSuperAdmin, handleImportCOA);
router.get('/journals', handleJournals);
router.post('/journals', requireSuperAdmin, handleCreateJournal);
router.post('/add_journal', requireSuperAdmin, handleCreateJournal);
router.get('/trial_balance', handleTrialBalance);
router.get('/trial-balance', handleTrialBalance);
router.get('/statements', handleStatements);
router.get('/ledger', handleLedger);
router.post('/settle_receivables', requireSuperAdmin, handleSettleReceivables);

module.exports = router;
