/**
 * ========================================================
 * ITEMS & INVENTORY ROUTES - SINGGAH SANA MUSIK
 * CRUD Studio Musik & Peralatan Musik (Supabase / In-Memory)
 * ========================================================
 */

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { db } = require('../db/supabase');
const { requireAdmin, requireSuperAdmin, optionalAuth } = require('../middleware/auth');

// Helper validasi magic bytes gambar agar tidak bisa disisipi script/SVG berbahaya
function isValidRasterImage(buffer) {
  if (!buffer || buffer.length < 4) return false;
  // JPEG (FF D8 FF)
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpg';
  // PNG (89 50 4E 47)
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'png';
  // GIF (47 49 46 38)
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'gif';
  // WEBP (RIFF....WEBP)
  if (buffer.length >= 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return false;
}

// Helper untuk menyimpan file foto yang diunggah (Strictly raster images only, NO SVG/HTML)
function saveUploadedImage(files) {
  if (!files || !Array.isArray(files) || files.length === 0) return null;
  const file = files.find(f => f.fieldname === 'foto' || (f.mimetype && f.mimetype.startsWith('image/'))) || files[0];
  if (!file || !file.buffer) return null;

  const detectedExt = isValidRasterImage(file.buffer);
  if (!detectedExt) {
    throw new Error('File gambar tidak valid atau format tidak didukung! Gunakan JPG, PNG, GIF, atau WEBP asli.');
  }

  // Di Vercel Serverless filesystem bersifat read-only, simpan sebagai data URI aman
  if (process.env.VERCEL) {
    const mimeType = detectedExt === 'jpg' ? 'image/jpeg' : `image/${detectedExt}`;
    return `data:${mimeType};base64,${file.buffer.toString('base64')}`;
  }

  try {
    const filename = `item_${Date.now()}_${Math.floor(Math.random() * 10000)}.${detectedExt}`;
    const uploadDir = path.join(__dirname, '..', 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, file.buffer);
    return `uploads/${filename}`;
  } catch (fsErr) {
    const mimeType = detectedExt === 'jpg' ? 'image/jpeg' : `image/${detectedExt}`;
    return `data:${mimeType};base64,${file.buffer.toString('base64')}`;
  }
}

function sanitizeImageUrl(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (/^(javascript|vbscript|data:text\/html)/i.test(trimmed)) return '';
  if (/^(https?:\/\/|uploads\/|data:image\/(?:jpeg|jpg|png|gif|webp);base64,)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

// List Items
async function handleList(req, res) {
  try {
    const tipe = req.query.tipe || 'all';
    const status = req.query.status || 'all';
    const search = (req.query.search || '').trim();

    const items = await db.getItems({ tipe, status, search });
    return res.json({
      status: 'success',
      data: items,
      count: items.length
    });
  } catch (err) {
    console.error('List items error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Get Single Item
async function handleGet(req, res) {
  try {
    const id = req.params.id || req.query.id;
    if (!id) return res.status(400).json({ status: 'error', message: 'ID item wajib diisi' });

    const item = await db.getItemById(id);
    if (!item) return res.status(404).json({ status: 'error', message: 'Item tidak ditemukan' });

    return res.json({ status: 'success', data: item });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Add Item (Admin)
async function handleAdd(req, res) {
  try {
    const { tipe = 'alat', nama, harga = 0, status = 'tersedia', deskripsi = '', gambar = '' } = req.body;
    if (!nama || typeof nama !== 'string') return res.status(400).json({ status: 'error', message: 'Nama item wajib diisi!' });
    if (String(nama).trim().length > 120 || String(deskripsi || '').length > 600) {
      return res.status(400).json({ status: 'error', message: 'Nama atau deskripsi item melebihi batas karakter!' });
    }
    if (/[<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(String(nama)) || /[<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(String(deskripsi || ''))) {
      return res.status(400).json({ status: 'error', message: 'Nama atau deskripsi item mengandung karakter tidak diizinkan (< atau >).' });
    }

    const parsedHarga = Math.max(0, parseFloat(harga) || 0);
    const allowedTipe = ['studio', 'alat'].includes(tipe) ? tipe : 'alat';
    const allowedStatus = ['tersedia', 'disewa', 'perbaikan'].includes(status) ? status : 'tersedia';
    const cleanNama = String(nama).trim();

    // Proteksi idempotensi: cegah duplikasi item identik dalam rentang 10 detik (double submit / retry jaringan)
    const existingItems = await db.getItems({ tipe: allowedTipe });
    const nowMs = Date.now();
    const recentDup = (existingItems || []).find(it => {
      const createdMs = it.created_at ? new Date(it.created_at).getTime() : 0;
      const sameName = String(it.nama || '').trim().toLowerCase() === cleanNama.toLowerCase();
      const samePrice = Math.abs(parseFloat(it.harga || 0) - parsedHarga) < 0.01;
      return sameName && samePrice && createdMs > 0 && (nowMs - createdMs) <= 10000;
    });
    if (recentDup) {
      return res.json({
        status: 'success',
        duplicate_prevented: true,
        message: `Item ${recentDup.nama} berhasil ditambahkan ke inventaris!`,
        data: recentDup,
        id: recentDup.id
      });
    }

    const uploadedPath = saveUploadedImage(req.files);
    let finalImg = uploadedPath || sanitizeImageUrl(gambar);
    if (!finalImg) {
      finalImg = tipe === 'studio'
        ? 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80'
        : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80';
    }

    const newItem = await db.createItem({
      tipe: allowedTipe,
      nama: cleanNama,
      harga: parsedHarga,
      status: allowedStatus,
      deskripsi: (deskripsi || '').trim(),
      gambar: finalImg.trim()
    });

    return res.json({
      status: 'success',
      message: `Item ${newItem.nama} berhasil ditambahkan ke inventaris!`,
      data: newItem,
      id: newItem.id
    });
  } catch (err) {
    console.error('Add item error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Update Item (Admin)
async function handleUpdate(req, res) {
  try {
    const id = req.params.id || req.body.id;
    const { tipe = 'alat', nama, harga = 0, status = 'tersedia', deskripsi = '', gambar = '' } = req.body;

    if (!id || !nama || typeof nama !== 'string') {
      return res.status(400).json({ status: 'error', message: 'ID dan Nama item wajib diisi!' });
    }
    if (String(nama).trim().length > 120 || String(deskripsi || '').length > 600) {
      return res.status(400).json({ status: 'error', message: 'Nama atau deskripsi item melebihi batas karakter!' });
    }
    if (/[<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(String(nama)) || /[<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(String(deskripsi || ''))) {
      return res.status(400).json({ status: 'error', message: 'Nama atau deskripsi item mengandung karakter tidak diizinkan (< atau >).' });
    }

    const uploadedPath = saveUploadedImage(req.files);
    const updatePayload = {
      tipe: ['studio', 'alat'].includes(tipe) ? tipe : 'alat',
      nama: nama.trim(),
      harga: Math.max(0, parseFloat(harga) || 0),
      status: ['tersedia', 'disewa', 'perbaikan'].includes(status) ? status : 'tersedia',
      deskripsi: (deskripsi || '').trim()
    };

    if (uploadedPath) {
      updatePayload.gambar = uploadedPath;
    } else if (gambar) {
      const cleanUrl = sanitizeImageUrl(gambar);
      if (cleanUrl) updatePayload.gambar = cleanUrl;
    }

    const updated = await db.updateItem(id, updatePayload);

    if (!updated) return res.status(404).json({ status: 'error', message: 'Item tidak ditemukan untuk diperbarui' });

    return res.json({
      status: 'success',
      message: `Item ${updated.nama} berhasil diperbarui!`,
      data: updated
    });
  } catch (err) {
    console.error('Update item error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Delete Item (Admin)
async function handleDelete(req, res) {
  try {
    const id = req.params.id || req.body.id || req.query.id;
    if (!id) return res.status(400).json({ status: 'error', message: 'ID item wajib disertakan!' });

    const success = await db.deleteItem(id);
    if (!success) return res.status(404).json({ status: 'error', message: 'Item tidak ditemukan atau gagal dihapus' });

    return res.json({
      status: 'success',
      message: 'Item berhasil dihapus dari inventaris studio!'
    });
  } catch (err) {
    console.error('Delete item error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Toggle Status (Tersedia / Disewa)
async function handleToggleStatus(req, res) {
  try {
    const id = req.body.id || req.query.id;
    const status = String(req.body.status || 'tersedia').trim();

    if (!id) return res.status(400).json({ status: 'error', message: 'ID item wajib diisi!' });
    if (!['tersedia', 'disewa', 'perbaikan'].includes(status)) {
      return res.status(400).json({ status: 'error', message: 'Status item tidak valid!' });
    }

    const updated = await db.updateItem(id, { status });
    return res.json({
      status: 'success',
      message: `Status item berhasil diubah menjadi ${status}!`,
      data: updated
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
}

// Dispatcher untuk fleksibilitas (Query parameter ?action=...)
router.all('/', (req, res, next) => {
  const action = req.query.action || req.body.action || 'list';
  if (action === 'list') return handleList(req, res);
  if (action === 'get') return handleGet(req, res);
  if (action === 'add') return requireSuperAdmin(req, res, () => handleAdd(req, res));
  if (action === 'update') return requireSuperAdmin(req, res, () => handleUpdate(req, res));
  if (action === 'delete') return requireSuperAdmin(req, res, () => handleDelete(req, res));
  if (action === 'toggle_status') return requireSuperAdmin(req, res, () => handleToggleStatus(req, res));
  return handleList(req, res);
});

// RESTful routes (Publik hanya boleh GET; mutasi WAJIB Super Admin)
router.get('/list', handleList);
router.get('/:id', handleGet);
router.post('/add', requireSuperAdmin, handleAdd);
router.post('/update', requireSuperAdmin, handleUpdate);
router.post('/delete', requireSuperAdmin, handleDelete);
router.post('/toggle_status', requireSuperAdmin, handleToggleStatus);
router.post('/', requireSuperAdmin, handleAdd);
router.put('/:id', requireSuperAdmin, handleUpdate);
router.delete('/:id', requireSuperAdmin, handleDelete);

module.exports = router;

