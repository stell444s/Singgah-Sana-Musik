<?php
// ========================================================
// REPORTS API - SINGGAH SANA MUSIK
// Laporan Keuangan, Omzet Kas, Rekapitulasi & Grafik Tren
// ========================================================

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/auth_middleware.php';

requireAdminApi();

$action = $_GET['action'] ?? 'summary';

// 1. RINGKASAN KPI KEUANGAN
if ($action === 'summary') {
    // Total Pemasukan Lunas
    $stmtRev = $conn->query("SELECT COALESCE(SUM(total_price), 0) AS total_omzet FROM bookings WHERE payment_status = 'Lunas' AND booking_status != 'Batal'");
    $omzetLunas = floatval($stmtRev->fetch()['total_omzet'] ?? 0);

    // Kas Masuk dari DP (50%)
    $stmtDp = $conn->query("SELECT COALESCE(SUM(total_price * 0.5), 0) AS total_dp FROM bookings WHERE payment_status = 'DP' AND booking_status != 'Batal'");
    $omzetDp = floatval($stmtDp->fetch()['total_dp'] ?? 0);

    $totalKasMasuk = $omzetLunas + $omzetDp;

    // Piutang Sisa DP & Belum Bayar
    $stmtPiutang = $conn->query("SELECT COALESCE(SUM(CASE WHEN payment_status = 'DP' THEN total_price * 0.5 WHEN payment_status = 'Belum Bayar' THEN total_price ELSE 0 END), 0) AS total_piutang FROM bookings WHERE booking_status != 'Batal'");
    $totalPiutang = floatval($stmtPiutang->fetch()['total_piutang'] ?? 0);

    // Total Transaksi
    $stmtCount = $conn->query("SELECT COUNT(*) AS total_transaksi FROM bookings WHERE booking_status != 'Batal'");
    $totalTransaksi = intval($stmtCount->fetch()['total_transaksi'] ?? 0);

    // Total Jam Sewa
    $stmtHours = $conn->query("SELECT COALESCE(SUM(duration_hours), 0) AS total_jam FROM bookings WHERE booking_status != 'Batal'");
    $totalJam = intval($stmtHours->fetch()['total_jam'] ?? 0);

    // Transaksi Hari Ini
    $stmtToday = $conn->query("SELECT COUNT(*) AS today_count, COALESCE(SUM(total_price), 0) AS today_omzet FROM bookings WHERE booking_date = CURDATE() AND booking_status != 'Batal'");
    $todayRow = $stmtToday->fetch();

    echo json_encode([
        'status' => 'success',
        'data' => [
            'kas_masuk' => $totalKasMasuk,
            'piutang' => $totalPiutang,
            'total_transaksi' => $totalTransaksi,
            'total_jam' => $totalJam,
            'today_count' => intval($todayRow['today_count'] ?? 0),
            'today_omzet' => floatval($todayRow['today_omzet'] ?? 0)
        ]
    ]);
    exit();
}

// 2. BUKU KAS / DATA REKAPITULASI PEMBAYARAN (UNTUK CSV & CETAK)
if ($action === 'ledger') {
    $startDate = trim($_GET['start_date'] ?? '');
    $endDate = trim($_GET['end_date'] ?? '');
    $paymentStatus = trim($_GET['payment_status'] ?? 'all');

    $sql = "SELECT id, invoice_code, customer_name, customer_phone, item_name, booking_date, start_time, duration_hours, total_price, payment_method, payment_status, booking_status 
            FROM bookings WHERE booking_status != 'Batal'";
    $params = [];

    if (!empty($startDate) && !empty($endDate)) {
        $sql .= " AND booking_date BETWEEN :start AND :end";
        $params[':start'] = $startDate;
        $params[':end'] = $endDate;
    }

    if ($paymentStatus !== 'all') {
        $sql .= " AND payment_status = :status";
        $params[':status'] = $paymentStatus;
    }

    $sql .= " ORDER BY booking_date DESC, id DESC";

    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    foreach ($rows as &$r) {
        $tot = floatval($r['total_price']);
        if ($r['payment_status'] === 'Lunas') {
            $r['uang_masuk'] = $tot;
            $r['sisa_tagihan'] = 0;
        } elseif ($r['payment_status'] === 'DP') {
            $r['uang_masuk'] = round($tot * 0.5);
            $r['sisa_tagihan'] = $tot - $r['uang_masuk'];
        } else {
            $r['uang_masuk'] = 0;
            $r['sisa_tagihan'] = $tot;
        }
    }

    echo json_encode(['status' => 'success', 'data' => $rows]);
    exit();
}

// 3. DATA GRAFIK OMZET HARIAN
if ($action === 'chart_data') {
    // 7 Hari Terakhir
    $stmtTrend = $conn->query("SELECT booking_date, SUM(total_price) AS omzet, COUNT(*) AS total_booking 
                               FROM bookings 
                               WHERE booking_date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) 
                               AND booking_status != 'Batal' 
                               GROUP BY booking_date 
                               ORDER BY booking_date ASC");
    $trends = $stmtTrend->fetchAll();

    // Pangsa Pendapatan per Studio / Item
    $stmtShare = $conn->query("SELECT item_name, SUM(total_price) AS omzet 
                               FROM bookings 
                               WHERE booking_status != 'Batal' 
                               GROUP BY item_name 
                               ORDER BY omzet DESC LIMIT 5");
    $shares = $stmtShare->fetchAll();

    echo json_encode([
        'status' => 'success',
        'trend' => $trends,
        'share' => $shares
    ]);
    exit();
}

echo json_encode(['status' => 'error', 'message' => 'Aksi laporan tidak dikenali']);
?>

