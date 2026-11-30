<?php
// ========================================================
// BOOKINGS & PENYEWAAN API - SINGGAH SANA MUSIK
// Transaksi Sewa Studio, Jadwal, Kwitansi, & Auto-Jurnal ERP
// ========================================================

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/auth_middleware.php';

$action = $_GET['action'] ?? ($_POST['action'] ?? 'list');

// 1. LIST TRANSAKSI BOOKING (Admin: Semua; Tamu: Wajib kata kunci minimal 6 karakter)
if ($action === 'list') {
    $status = $_GET['status'] ?? 'all';
    $search = trim($_GET['search'] ?? '');
    $date = trim($_GET['date'] ?? '');

    if (!isAdmin() && strlen($search) < 6) {
        http_response_code(401);
        echo json_encode([
            'status' => 'error',
            'message' => 'Masukkan minimal 6 karakter Kode Invoice / No. WhatsApp pada Cek Booking, atau login sebagai Admin.'
        ]);
        exit();
    }

    $sql = "SELECT b.*, i.tipe AS item_tipe FROM bookings b LEFT JOIN items i ON b.item_id = i.id WHERE 1=1";
    $params = [];

    if ($status !== 'all') {
        $sql .= " AND (b.booking_status = :status OR b.payment_status = :status)";
        $params[':status'] = $status;
    }

    if (!empty($date)) {
        $sql .= " AND b.booking_date = :date";
        $params[':date'] = $date;
    }

    if (!empty($search)) {
        $sql .= " AND (b.customer_name LIKE :search OR b.invoice_code LIKE :search OR b.customer_phone LIKE :search OR b.item_name LIKE :search)";
        $params[':search'] = '%' . $search . '%';
    }

    $sql .= " ORDER BY b.id DESC";

    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    $bookings = $stmt->fetchAll();

    if (!isAdmin()) {
        $bookings = array_map(function($b) {
            return [
                'invoice_code' => $b['invoice_code'],
                'item_name' => $b['item_name'],
                'booking_date' => $b['booking_date'],
                'start_time' => $b['start_time'],
                'end_time' => $b['end_time'],
                'duration_hours' => $b['duration_hours'],
                'total_price' => $b['total_price'],
                'payment_status' => $b['payment_status'],
                'booking_status' => $b['booking_status']
            ];
        }, $bookings);
    }

    echo json_encode([
        'status' => 'success',
        'data' => $bookings,
        'count' => count($bookings)
    ]);
    exit();
}

// 2. CEK BENTROK JADWAL STUDIO
if ($action === 'check_conflict') {
    $item_id = intval($_GET['item_id'] ?? 0);
    $date = trim($_GET['date'] ?? '');
    $start_time = trim($_GET['start_time'] ?? '');
    $duration = intval($_GET['duration'] ?? 2);

    if ($item_id <= 0 || empty($date) || empty($start_time)) {
        echo json_encode(['status' => 'success', 'conflict' => false]);
        exit();
    }

    // Hitung jam selesai
    $startParts = explode(':', $start_time);
    $startHour = intval($startParts[0]);
    $startMinute = intval($startParts[1] ?? 0);
    if ($duration >= 24) {
        $end_time = '23:59';
    } else {
        $endHour = $startHour + $duration;
        $end_time = sprintf('%02d:%02d', $endHour, $startMinute);
    }

    $stmt = $conn->prepare("SELECT id, customer_name, start_time, end_time FROM bookings 
                           WHERE item_id = :item_id 
                           AND booking_date = :date 
                           AND booking_status NOT IN ('Batal')
                           AND (
                               (start_time < :end_time AND end_time > :start_time)
                           ) LIMIT 1");
    $stmt->execute([
        ':item_id' => $item_id,
        ':date' => $date,
        ':start_time' => $start_time,
        ':end_time' => $end_time
    ]);
    $conflict = $stmt->fetch();

    if ($conflict) {
        echo json_encode([
            'status' => 'success',
            'conflict' => true,
            'message' => 'Jadwal bentrok dengan ' . $conflict['customer_name'] . ' (' . $conflict['start_time'] . ' - ' . $conflict['end_time'] . ' WIB)',
            'data' => $conflict
        ]);
    } else {
        echo json_encode([
            'status' => 'success',
            'conflict' => false,
            'message' => 'Jadwal tersedia dan siap dipesan!'
        ]);
    }
    exit();
}

// 3. BUAT TRANSAKSI BOOKING BARU
if ($action === 'create') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        echo json_encode(['status' => 'error', 'message' => 'Metode permintaan tidak valid']);
        exit();
    }

    $customer_name = trim($_POST['customer_name'] ?? '');
    $customer_phone = trim($_POST['customer_phone'] ?? '');
    $item_id = intval($_POST['item_id'] ?? 0);
    $booking_date = trim($_POST['booking_date'] ?? '');
    $start_time = trim($_POST['start_time'] ?? '14:00');
    $duration_hours = intval($_POST['duration_hours'] ?? 2);
    $extra_items = trim($_POST['extra_items'] ?? '');
    $payment_method = trim($_POST['payment_method'] ?? 'QRIS');
    $payment_status = trim($_POST['payment_status'] ?? 'Lunas');
    $notes = trim($_POST['notes'] ?? '');

    if (empty($customer_name) || empty($customer_phone) || empty($booking_date)) {
        echo json_encode(['status' => 'error', 'message' => 'Nama, nomor WhatsApp, dan tanggal sewa wajib diisi!']);
        exit();
    }

    // Ambil info item dari database
    $item = null;
    if ($item_id > 0) {
        $stmtItem = $conn->prepare("SELECT * FROM items WHERE id = :id LIMIT 1");
        $stmtItem->execute([':id' => $item_id]);
        $item = $stmtItem->fetch();
    }

    $item_name = $item ? $item['nama'] : 'Sewa Studio Musik';
    $rate_per_hour = $item ? floatval($item['harga']) : 60000.00;
    
    // Validasi durasi & hitung total harga mutlak di sisi server (anti price tampering)
    $duration_hours = max(1, min(720, intval($_POST['duration_hours'] ?? 2)));
    $allowedMethods = ['QRIS', 'Transfer BNI', 'Tunai di Kasir'];
    if (!in_array($payment_method, $allowedMethods, true)) $payment_method = 'QRIS';
    $allowedPayStatuses = ['Lunas', 'DP', 'Belum Bayar'];
    if (!in_array($payment_status, $allowedPayStatuses, true)) $payment_status = 'Lunas';

    $addonPrices = [
        'double pedal drum' => 15000.0,
        'wireless mic shure' => 15000.0,
        'synthesizer roland' => 25000.0,
        'audio multi-track wav' => 50000.0
    ];
    $extraTotal = 0.0;
    if (!empty($extra_items)) {
        foreach (explode(',', $extra_items) as $ad) {
            $key = strtolower(trim($ad));
            if ($key !== '') {
                $extraTotal += $addonPrices[$key] ?? 15000.0;
            }
        }
    }
    $total_price = ($rate_per_hour * $duration_hours) + $extraTotal;

    // Hitung jam selesai
    $startParts = explode(':', $start_time);
    $startHour = intval($startParts[0]);
    $startMinute = intval($startParts[1] ?? 0);
    if ($duration_hours >= 24) {
        $remH = $duration_hours % 24;
        $endHour = ($startHour + $remH) % 24;
    } else {
        $endHour = $startHour + $duration_hours;
    }
    $end_time = sprintf('%02d:%02d', $endHour, $startMinute);

    // Generate Invoice Code: INV/SSM/YYYYMMDD/XXX
    $todayCode = date('Ymd');
    $countStmt = $conn->query("SELECT COUNT(*) AS total FROM bookings WHERE DATE(created_at) = CURDATE()");
    $cRow = $countStmt->fetch();
    $seq = intval($cRow['total'] ?? 0) + 1;
    $invoice_code = sprintf('INV/SSM/%s/%03d', $todayCode, $seq);

    $user_id = $_SESSION['user_id'] ?? null;

    $insertStmt = $conn->prepare("INSERT INTO bookings 
        (invoice_code, user_id, customer_name, customer_phone, item_id, item_name, booking_date, start_time, duration_hours, end_time, extra_items, total_price, payment_method, payment_status, booking_status, notes)
        VALUES 
        (:invoice_code, :user_id, :customer_name, :customer_phone, :item_id, :item_name, :booking_date, :start_time, :duration_hours, :end_time, :extra_items, :total_price, :payment_method, :payment_status, 'Aktif', :notes)");

    $res = $insertStmt->execute([
        ':invoice_code' => $invoice_code,
        ':user_id' => $user_id,
        ':customer_name' => $customer_name,
        ':customer_phone' => $customer_phone,
        ':item_id' => $item_id > 0 ? $item_id : null,
        ':item_name' => $item_name,
        ':booking_date' => $booking_date,
        ':start_time' => $start_time,
        ':duration_hours' => $duration_hours,
        ':end_time' => $end_time,
        ':extra_items' => $extra_items,
        ':total_price' => $total_price,
        ':payment_method' => $payment_method,
        ':payment_status' => $payment_status,
        ':notes' => $notes
    ]);

    $booking_id = $conn->lastInsertId();

    // OTOMATIS CATAT JURNAL UMUM BERPASANGAN (DOUBLE-ENTRY ERP)
    try {
        $jKeterangan = sprintf('Sewa Studio: %s (%s) - %s', $item_name, $invoice_code, $customer_name);
        $jStmt = $conn->prepare("INSERT INTO journals (booking_id, tanggal, keterangan) VALUES (:bid, :tgl, :ket)");
        $jStmt->execute([
            ':bid' => $booking_id,
            ':tgl' => $booking_date,
            ':ket' => $jKeterangan
        ]);
        $jId = $conn->lastInsertId();

        if ($payment_status === 'Lunas') {
            // Debit: Kas (111) = total_price
            // Kredit: Pendapatan Sewa Studio (411) = total_price
            $jlStmt = $conn->prepare("INSERT INTO journal_lines (journal_id, kode_akun, debit, kredit) VALUES (:jid, :coa, :deb, :kred)");
            $jlStmt->execute([':jid' => $jId, ':coa' => '111', ':deb' => $total_price, ':kred' => 0.00]);
            $jlStmt->execute([':jid' => $jId, ':coa' => '411', ':deb' => 0.00, ':kred' => $total_price]);
        } elseif ($payment_status === 'DP') {
            $dpAmount = round($total_price * 0.5);
            $sisaAmount = $total_price - $dpAmount;
            // Debit Kas 50%, Debit Piutang 50%, Kredit Pendapatan 100%
            $jlStmt = $conn->prepare("INSERT INTO journal_lines (journal_id, kode_akun, debit, kredit) VALUES (:jid, :coa, :deb, :kred)");
            $jlStmt->execute([':jid' => $jId, ':coa' => '111', ':deb' => $dpAmount, ':kred' => 0.00]);
            $jlStmt->execute([':jid' => $jId, ':coa' => '112', ':deb' => $sisaAmount, ':kred' => 0.00]);
            $jlStmt->execute([':jid' => $jId, ':coa' => '411', ':deb' => 0.00, ':kred' => $total_price]);
        }
    } catch(Exception $e) {
        // Journal logging optional failover
    }

    $durText = $duration_hours >= 24 
        ? (floor($duration_hours / 24) . " Hari" . ($duration_hours % 24 > 0 ? " " . ($duration_hours % 24) . " Jam" : " (" . $duration_hours . " Jam)"))
        : ($duration_hours . " Jam");

    // Format Pesan WhatsApp Resmi
    $waText = "Halo Admin Singgah Sana Musik,\nSaya ingin konfirmasi pemesanan sewa / peminjaman alat musik:\n\n"
            . "• No. Invoice: *" . $invoice_code . "*\n"
            . "• Nama: *" . $customer_name . "*\n"
            . "• Layanan: " . $item_name . "\n"
            . "• Tanggal: " . $booking_date . "\n"
            . "• Durasi & Jam: " . $start_time . " - " . $end_time . " WIB (" . $durText . ")\n"
            . "• Total Biaya: Rp " . number_format($total_price, 0, ',', '.') . "\n"
            . "• Status Bayar: " . $payment_status . " (" . $payment_method . ")\n"
            . "• Catatan: " . ($notes ?: '-') . "\n\n"
            . "Mohon konfirmasi ketersediaan jadwal. Terima kasih!";

    $waUrl = "https://wa.me/6281226759891?text=" . urlencode($waText);

    echo json_encode([
        'status' => 'success',
        'message' => 'Pemesanan berhasil dicatat di sistem!',
        'booking_id' => $booking_id,
        'invoice_code' => $invoice_code,
        'total_price' => $total_price,
        'wa_url' => $waUrl
    ]);
    exit();
}

// 4. UBAH STATUS BOOKING & PEMBAYARAN (ADMIN)
if ($action === 'update_status') {
    requireAdminApi();

    $id = intval($_POST['id'] ?? 0);
    $payment_status = trim($_POST['payment_status'] ?? '');
    $booking_status = trim($_POST['booking_status'] ?? '');

    if ($id <= 0) {
        echo json_encode(['status' => 'error', 'message' => 'ID pemesanan tidak valid']);
        exit();
    }

    $sql = "UPDATE bookings SET ";
    $updates = [];
    $params = [':id' => $id];

    if (!empty($payment_status)) {
        $updates[] = "payment_status = :payment_status";
        $params[':payment_status'] = $payment_status;
    }

    if (!empty($booking_status)) {
        $updates[] = "booking_status = :booking_status";
        $params[':booking_status'] = $booking_status;
    }

    if (empty($updates)) {
        echo json_encode(['status' => 'error', 'message' => 'Tidak ada perubahan status']);
        exit();
    }

    $sql .= implode(", ", $updates) . " WHERE id = :id";
    $stmt = $conn->prepare($sql);
    $stmt->execute($params);

    echo json_encode([
        'status' => 'success',
        'message' => 'Status pemesanan berhasil diperbarui!'
    ]);
    exit();
}

// 5. HAPUS BOOKING (ADMIN)
if ($action === 'delete') {
    requireAdminApi();

    $id = intval($_POST['id'] ?? ($_GET['id'] ?? 0));
    $stmt = $conn->prepare("DELETE FROM bookings WHERE id = :id");
    $stmt->execute([':id' => $id]);

    echo json_encode([
        'status' => 'success',
        'message' => 'Data pemesanan berhasil dihapus.'
    ]);
    exit();
}

echo json_encode(['status' => 'error', 'message' => 'Aksi bookings tidak dikenali']);
?>

