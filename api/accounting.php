<?php
// ========================================================
// ACCOUNTING ERP API - SINGGAH SANA MUSIK
// COA, Jurnal Umum Double-Entry, Buku Besar & Neraca Saldo
// ========================================================

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/auth_middleware.php';

requireAdminApi();

$action = $_GET['action'] ?? ($_POST['action'] ?? 'overview');

// 1. RINGKASAN AKUNTANSI (OVERVIEW METRICS)
if ($action === 'overview') {
    // Total Kas (Akun 111)
    $stmtKas = $conn->query("SELECT (SUM(debit) - SUM(kredit)) AS saldo FROM journal_lines WHERE kode_akun = '111'");
    $kas = floatval($stmtKas->fetch()['saldo'] ?? 0);

    // Total Piutang (Akun 112)
    $stmtPiutang = $conn->query("SELECT (SUM(debit) - SUM(kredit)) AS saldo FROM journal_lines WHERE kode_akun = '112'");
    $piutang = floatval($stmtPiutang->fetch()['saldo'] ?? 0);

    // Total Pendapatan (Akun 4xx)
    $stmtRev = $conn->query("SELECT (SUM(kredit) - SUM(debit)) AS saldo FROM journal_lines jl JOIN coa c ON jl.kode_akun = c.kode_akun WHERE c.tipe_akun = 'revenue'");
    $revenue = floatval($stmtRev->fetch()['saldo'] ?? 0);

    // Total Beban (Akun 5xx)
    $stmtExp = $conn->query("SELECT (SUM(debit) - SUM(kredit)) AS saldo FROM journal_lines jl JOIN coa c ON jl.kode_akun = c.kode_akun WHERE c.tipe_akun = 'expense'");
    $expense = floatval($stmtExp->fetch()['saldo'] ?? 0);

    // Laba Bersih
    $netProfit = $revenue - $expense;

    // Keseimbangan Jurnal Total
    $stmtBal = $conn->query("SELECT SUM(debit) AS total_debit, SUM(kredit) AS total_kredit FROM journal_lines");
    $balRow = $stmtBal->fetch();
    $totalDebit = floatval($balRow['total_debit'] ?? 0);
    $totalKredit = floatval($balRow['total_kredit'] ?? 0);
    $isBalanced = abs($totalDebit - $totalKredit) < 0.01;

    echo json_encode([
        'status' => 'success',
        'data' => [
            'kas_bank' => $kas,
            'piutang' => $piutang,
            'total_pendapatan' => $revenue,
            'total_beban' => $expense,
            'laba_bersih' => $netProfit,
            'total_debit' => $totalDebit,
            'total_kredit' => $totalKredit,
            'is_balanced' => $isBalanced
        ]
    ]);
    exit();
}

// 2. DAFTAR CHART OF ACCOUNTS (COA)
if ($action === 'coa') {
    $stmt = $conn->query("SELECT * FROM coa ORDER BY kode_akun ASC");
    $accounts = $stmt->fetchAll();

    // Hitung saldo berjalan untuk masing-masing akun
    foreach ($accounts as &$acc) {
        $kode = $acc['kode_akun'];
        $mStmt = $conn->prepare("SELECT SUM(debit) AS total_debit, SUM(kredit) AS total_kredit FROM journal_lines WHERE kode_akun = :kode");
        $mStmt->execute([':kode' => $kode]);
        $mRow = $mStmt->fetch();

        $d = floatval($mRow['total_debit'] ?? 0);
        $k = floatval($mRow['total_kredit'] ?? 0);

        if ($acc['saldo_normal'] === 'debit') {
            $acc['saldo_akhir'] = $d - $k;
        } else {
            $acc['saldo_akhir'] = $k - $d;
        }
        $acc['mutasi_debit'] = $d;
        $acc['mutasi_kredit'] = $k;
    }

    echo json_encode(['status' => 'success', 'data' => $accounts]);
    exit();
}

// 3. TAMBAH AKUN COA BARU (ADMIN)
if ($action === 'add_coa') {
    requireAdminApi();

    $kode = trim($_POST['kode_akun'] ?? '');
    $nama = trim($_POST['nama_akun'] ?? '');
    $tipe = trim($_POST['tipe_akun'] ?? 'asset');
    $saldo_normal = trim($_POST['saldo_normal'] ?? 'debit');

    if (empty($kode) || empty($nama)) {
        echo json_encode(['status' => 'error', 'message' => 'Kode dan nama akun wajib diisi!']);
        exit();
    }

    $check = $conn->prepare("SELECT kode_akun FROM coa WHERE kode_akun = :kode LIMIT 1");
    $check->execute([':kode' => $kode]);
    if ($check->fetch()) {
        echo json_encode(['status' => 'error', 'message' => 'Kode akun ' . $kode . ' sudah terdaftar!']);
        exit();
    }

    $stmt = $conn->prepare("INSERT INTO coa (kode_akun, nama_akun, tipe_akun, saldo_normal) VALUES (:kode, :nama, :tipe, :sn)");
    $stmt->execute([
        ':kode' => $kode,
        ':nama' => $nama,
        ':tipe' => $tipe,
        ':sn' => $saldo_normal
    ]);

    echo json_encode(['status' => 'success', 'message' => 'Akun COA ' . $nama . ' berhasil ditambahkan!']);
    exit();
}

// 3b. IMPOR BAGAN AKUN COA DARI EXCEL (ADMIN)
if ($action === 'import_coa') {
    requireAdminApi();

    $input = file_get_contents('php://input');
    $jsonData = json_decode($input, true);
    $accounts = $jsonData['accounts'] ?? $_POST['accounts'] ?? [];

    if (is_string($accounts)) {
        $accounts = json_decode($accounts, true);
    }

    if (!is_array($accounts) || empty($accounts)) {
        echo json_encode(['status' => 'error', 'message' => 'Data akun kosong atau tidak valid!']);
        exit();
    }

    $validTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'];
    $successCount = 0;

    $stmt = $conn->prepare("INSERT INTO coa (kode_akun, nama_akun, tipe_akun, saldo_normal) 
        VALUES (:kode, :nama, :tipe, :sn)
        ON DUPLICATE KEY UPDATE nama_akun = VALUES(nama_akun), tipe_akun = VALUES(tipe_akun), saldo_normal = VALUES(saldo_normal)");

    foreach ($accounts as $a) {
        $kode = trim($a['kode_akun'] ?? $a['kode'] ?? '');
        $nama = trim($a['nama_akun'] ?? $a['nama'] ?? '');
        $tipe = strtolower(trim($a['tipe_akun'] ?? $a['tipe'] ?? 'asset'));
        $sn = strtolower(trim($a['saldo_normal'] ?? $a['saldo'] ?? 'debit'));

        if (empty($kode) || empty($nama)) continue;

        if (strpos($tipe, 'aset') !== false || strpos($tipe, 'aktiva') !== false || strpos($tipe, 'harta') !== false) $tipe = 'asset';
        elseif (strpos($tipe, 'kewajiban') !== false || strpos($tipe, 'utang') !== false || strpos($tipe, 'hutang') !== false || strpos($tipe, 'liab') !== false) $tipe = 'liability';
        elseif (strpos($tipe, 'ekuitas') !== false || strpos($tipe, 'modal') !== false || strpos($tipe, 'equit') !== false) $tipe = 'equity';
        elseif (strpos($tipe, 'pendapatan') !== false || strpos($tipe, 'penjualan') !== false || strpos($tipe, 'revenu') !== false) $tipe = 'revenue';
        elseif (strpos($tipe, 'beban') !== false || strpos($tipe, 'biaya') !== false || strpos($tipe, 'expens') !== false) $tipe = 'expense';
        if (!in_array($tipe, $validTypes)) $tipe = 'asset';

        if (strpos($sn, 'k') === 0 || strpos($sn, 'c') === 0) $sn = 'credit';
        else $sn = 'debit';

        $stmt->execute([
            ':kode' => $kode,
            ':nama' => $nama,
            ':tipe' => $tipe,
            ':sn' => $sn
        ]);
        $successCount++;
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'Berhasil mengimpor ' . $successCount . ' akun ke Bagan Akun (COA)!',
        'count' => $successCount
    ]);
    exit();
}

// 4. DAFTAR JURNAL UMUM DENGAN DETAIL BARIS
if ($action === 'journals') {
    $search = trim($_GET['search'] ?? '');
    $sql = "SELECT j.* FROM journals j WHERE 1=1";
    $params = [];

    if (!empty($search)) {
        $sql .= " AND j.keterangan LIKE :search";
        $params[':search'] = '%' . $search . '%';
    }

    $sql .= " ORDER BY j.tanggal DESC, j.id DESC LIMIT 50";
    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    $journals = $stmt->fetchAll();

    foreach ($journals as &$j) {
        $linesStmt = $conn->prepare("SELECT jl.*, c.nama_akun FROM journal_lines jl JOIN coa c ON jl.kode_akun = c.kode_akun WHERE jl.journal_id = :jid ORDER BY jl.debit DESC");
        $linesStmt->execute([':jid' => $j['id']]);
        $j['lines'] = $linesStmt->fetchAll();
    }

    echo json_encode(['status' => 'success', 'data' => $journals]);
    exit();
}

// 5. INPUT JURNAL UMUM MANUAL BERPASANGAN (ADMIN)
if ($action === 'add_journal') {
    requireAdminApi();

    $tanggal = trim($_POST['tanggal'] ?? date('Y-m-d'));
    $keterangan = trim($_POST['keterangan'] ?? '');
    $linesJson = $_POST['lines'] ?? '[]';

    $lines = is_array($linesJson) ? $linesJson : json_decode($linesJson, true);

    if (empty($keterangan) || empty($lines) || count($lines) < 2) {
        echo json_encode(['status' => 'error', 'message' => 'Jurnal harus memiliki keterangan dan minimal 2 baris akun (Debit & Kredit)!']);
        exit();
    }

    // Hitung keseimbangan Debit & Kredit
    $sumDebit = 0;
    $sumKredit = 0;
    foreach ($lines as $line) {
        $sumDebit += floatval($line['debit'] ?? 0);
        $sumKredit += floatval($line['kredit'] ?? 0);
    }

    if (abs($sumDebit - $sumKredit) > 0.01 || $sumDebit <= 0) {
        echo json_encode(['status' => 'error', 'message' => 'Jurnal tidak seimbang! Total Debit (Rp ' . number_format($sumDebit) . ') harus sama dengan Total Kredit (Rp ' . number_format($sumKredit) . ')']);
        exit();
    }

    $conn->beginTransaction();
    try {
        $stmtJ = $conn->prepare("INSERT INTO journals (tanggal, keterangan) VALUES (:tgl, :ket)");
        $stmtJ->execute([':tgl' => $tanggal, ':ket' => $keterangan]);
        $jId = $conn->lastInsertId();

        $stmtL = $conn->prepare("INSERT INTO journal_lines (journal_id, kode_akun, debit, kredit) VALUES (:jid, :coa, :deb, :kred)");
        foreach ($lines as $line) {
            $stmtL->execute([
                ':jid' => $jId,
                ':coa' => $line['kode_akun'],
                ':deb' => floatval($line['debit'] ?? 0),
                ':kred' => floatval($line['kredit'] ?? 0)
            ]);
        }

        $conn->commit();
        echo json_encode(['status' => 'success', 'message' => 'Entri jurnal umum berhasil dibukukan!']);
    } catch(Exception $e) {
        $conn->rollBack();
        echo json_encode(['status' => 'error', 'message' => 'Gagal menyimpan jurnal: ' . $e->getMessage()]);
    }
    exit();
}

// 6. NERACA SALDO (TRIAL BALANCE)
if ($action === 'trial_balance') {
    $stmt = $conn->query("SELECT c.kode_akun, c.nama_akun, c.tipe_akun, c.saldo_normal,
                          COALESCE(SUM(jl.debit), 0) AS total_debit,
                          COALESCE(SUM(jl.kredit), 0) AS total_kredit
                          FROM coa c
                          LEFT JOIN journal_lines jl ON c.kode_akun = jl.kode_akun
                          GROUP BY c.kode_akun, c.nama_akun, c.tipe_akun, c.saldo_normal
                          ORDER BY c.kode_akun ASC");
    $rows = $stmt->fetchAll();

    $grandDebit = 0;
    $grandKredit = 0;

    foreach ($rows as &$r) {
        $d = floatval($r['total_debit']);
        $k = floatval($r['total_kredit']);

        if ($r['saldo_normal'] === 'debit') {
            $balance = $d - $k;
            $r['final_debit'] = max(0, $balance);
            $r['final_kredit'] = min(0, $balance) * -1;
        } else {
            $balance = $k - $d;
            $r['final_debit'] = min(0, $balance) * -1;
            $r['final_kredit'] = max(0, $balance);
        }

        $grandDebit += $r['final_debit'];
        $grandKredit += $r['final_kredit'];
    }

    echo json_encode([
        'status' => 'success',
        'data' => $rows,
        'grand_debit' => $grandDebit,
        'grand_kredit' => $grandKredit,
        'is_balanced' => abs($grandDebit - $grandKredit) < 0.01
    ]);
    exit();
}

echo json_encode(['status' => 'error', 'message' => 'Aksi accounting tidak dikenali']);
?>

