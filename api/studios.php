<?php
// ========================================================
// STUDIOS API ALIAS - SINGGAH SANA MUSIK
// Mengambil daftar studio dari MySQL tabel items
// ========================================================

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/database.php';

$stmt = $conn->query("SELECT * FROM items WHERE tipe = 'studio' ORDER BY id ASC");
$studios = $stmt->fetchAll();

echo json_encode([
    'status' => 'success',
    'data' => $studios,
    'count' => count($studios)
]);
?>

