<?php
// ========================================================
// ITEMS & INVENTORY API - SINGGAH SANA MUSIK
// CRUD Studio Musik & Peralatan Musik (MySQL: items)
// ========================================================

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/auth_middleware.php';

$action = $_GET['action'] ?? ($_POST['action'] ?? 'list');

// Helper untuk menangani file foto item yang diunggah (Hanya gambar raster aman, tolak SVG/script)
function handleUploadedItemPhoto() {
    if (isset($_FILES['foto']) && $_FILES['foto']['error'] === UPLOAD_ERR_OK) {
        $file = $_FILES['foto'];
        if (($file['size'] ?? 0) > 5 * 1024 * 1024) {
            return null;
        }
        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        $allowed = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
        if (!in_array($ext, $allowed, true)) {
            return null;
        }
        $imgInfo = @getimagesize($file['tmp_name']);
        if ($imgInfo === false) {
            return null;
        }
        $uploadDir = __DIR__ . '/../uploads/';
        if (!is_dir($uploadDir)) {
            @mkdir($uploadDir, 0755, true);
        }
        $filename = 'item_' . time() . '_' . mt_rand(1000, 9999) . '.' . $ext;
        $dest = $uploadDir . $filename;
        if (move_uploaded_file($file['tmp_name'], $dest)) {
            return 'uploads/' . $filename;
        }
    }
    return null;
}

// 1. LIST ITEMS (STUDIO & ALAT)
if ($action === 'list') {
    $tipe = $_GET['tipe'] ?? 'all';
    $status = $_GET['status'] ?? 'all';
    $search = trim($_GET['search'] ?? '');

    $sql = "SELECT * FROM items WHERE 1=1";
    $params = [];

    if ($tipe !== 'all') {
        $sql .= " AND tipe = :tipe";
        $params[':tipe'] = $tipe;
    }

    if ($status !== 'all') {
        $sql .= " AND status = :status";
        $params[':status'] = $status;
    }

    if (!empty($search)) {
        $sql .= " AND (nama LIKE :search OR deskripsi LIKE :search)";
        $params[':search'] = '%' . $search . '%';
    }

    $sql .= " ORDER BY tipe ASC, id ASC";

    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    $items = $stmt->fetchAll();

    echo json_encode([
        'status' => 'success',
        'data' => $items,
        'count' => count($items)
    ]);
    exit();
}

// 2. DETAIL SATU ITEM
if ($action === 'get') {
    $id = intval($_GET['id'] ?? 0);
    $stmt = $conn->prepare("SELECT * FROM items WHERE id = :id LIMIT 1");
    $stmt->execute([':id' => $id]);
    $item = $stmt->fetch();

    if ($item) {
        echo json_encode(['status' => 'success', 'data' => $item]);
    } else {
        echo json_encode(['status' => 'error', 'message' => 'Item tidak ditemukan']);
    }
    exit();
}

// 3. TAMBAH ITEM BARU (KHUSUS ADMIN)
if ($action === 'add') {
    requireAdminApi();

    $tipe = trim($_POST['tipe'] ?? 'alat');
    $nama = trim($_POST['nama'] ?? '');
    $harga = floatval($_POST['harga'] ?? 0);
    $status = trim($_POST['status'] ?? 'tersedia');
    $deskripsi = trim($_POST['deskripsi'] ?? '');
    $gambar = trim($_POST['gambar'] ?? '');

    if (empty($nama)) {
        echo json_encode(['status' => 'error', 'message' => 'Nama item wajib diisi!']);
        exit();
    }

    $uploaded = handleUploadedItemPhoto();
    if ($uploaded) {
        $gambar = $uploaded;
    }

    if (empty($gambar)) {
        $gambar = $tipe === 'studio' 
            ? 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80'
            : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80';
    }

    $stmt = $conn->prepare("INSERT INTO items (tipe, nama, harga, status, deskripsi, gambar) VALUES (:tipe, :nama, :harga, :status, :deskripsi, :gambar)");
    $res = $stmt->execute([
        ':tipe' => $tipe,
        ':nama' => $nama,
        ':harga' => $harga,
        ':status' => $status,
        ':deskripsi' => $deskripsi,
        ':gambar' => $gambar
    ]);

    if ($res) {
        echo json_encode([
            'status' => 'success',
            'message' => 'Item ' . $nama . ' berhasil ditambahkan ke inventaris!',
            'id' => $conn->lastInsertId()
        ]);
    } else {
        echo json_encode(['status' => 'error', 'message' => 'Gagal menambahkan item']);
    }
    exit();
}

// 4. PERBARUI ITEM (KHUSUS ADMIN)
if ($action === 'update') {
    requireAdminApi();

    $id = intval($_POST['id'] ?? 0);
    $tipe = trim($_POST['tipe'] ?? 'alat');
    $nama = trim($_POST['nama'] ?? '');
    $harga = floatval($_POST['harga'] ?? 0);
    $status = trim($_POST['status'] ?? 'tersedia');
    $deskripsi = trim($_POST['deskripsi'] ?? '');
    $gambar = trim($_POST['gambar'] ?? '');

    if ($id <= 0 || empty($nama)) {
        echo json_encode(['status' => 'error', 'message' => 'ID dan Nama item wajib diisi!']);
        exit();
    }

    $uploaded = handleUploadedItemPhoto();
    if ($uploaded) {
        $gambar = $uploaded;
    } elseif (empty($gambar)) {
        // Pertahankan foto lama jika tidak diunggah baru dan input URL kosong
        $oldStmt = $conn->prepare("SELECT gambar FROM items WHERE id = :id LIMIT 1");
        $oldStmt->execute([':id' => $id]);
        $oldRow = $oldStmt->fetch();
        if ($oldRow && !empty($oldRow['gambar'])) {
            $gambar = $oldRow['gambar'];
        }
    }

    $stmt = $conn->prepare("UPDATE items SET tipe = :tipe, nama = :nama, harga = :harga, status = :status, deskripsi = :deskripsi, gambar = :gambar WHERE id = :id");
    $res = $stmt->execute([
        ':tipe' => $tipe,
        ':nama' => $nama,
        ':harga' => $harga,
        ':status' => $status,
        ':deskripsi' => $deskripsi,
        ':gambar' => $gambar,
        ':id' => $id
    ]);

    if ($res) {
        echo json_encode([
            'status' => 'success',
            'message' => 'Data item berhasil diperbarui!'
        ]);
    } else {
        echo json_encode(['status' => 'error', 'message' => 'Gagal memperbarui item']);
    }
    exit();
}

// 5. HAPUS ITEM (KHUSUS ADMIN)
if ($action === 'delete') {
    requireAdminApi();

    $id = intval($_POST['id'] ?? ($_GET['id'] ?? 0));
    if ($id <= 0) {
        echo json_encode(['status' => 'error', 'message' => 'ID item tidak valid!']);
        exit();
    }

    $stmt = $conn->prepare("DELETE FROM items WHERE id = :id");
    $res = $stmt->execute([':id' => $id]);

    if ($res) {
        echo json_encode([
            'status' => 'success',
            'message' => 'Item berhasil dihapus dari inventaris.'
        ]);
    } else {
        echo json_encode(['status' => 'error', 'message' => 'Gagal menghapus item']);
    }
    exit();
}

// 6. UBAH STATUS CEPAT (TERSEDIA / DISEWA)
if ($action === 'toggle_status') {
    requireAdminApi();

    $id = intval($_POST['id'] ?? 0);
    $status = trim($_POST['status'] ?? 'tersedia');

    $stmt = $conn->prepare("UPDATE items SET status = :status WHERE id = :id");
    $stmt->execute([':status' => $status, ':id' => $id]);

    echo json_encode([
        'status' => 'success',
        'message' => 'Status berhasil diubah menjadi: ' . $status
    ]);
    exit();
}

echo json_encode(['status' => 'error', 'message' => 'Aksi items tidak dikenali']);
?>

