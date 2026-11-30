<?php
// ========================================================
// KONEKSI DATABASE PDO - SINGGAH SANA MUSIK
// ========================================================

$host = 'localhost';
$db_name = 'singgah_sana_db';
$username = 'root';
$password = '';

try {
    $conn = new PDO("mysql:host={$host};dbname={$db_name};charset=utf8mb4", $username, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false
    ]);
} catch(PDOException $e) {
    error_log('Database connection error: ' . $e->getMessage());
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Koneksi database sedang bermasalah. Silakan coba beberapa saat lagi.'
    ]);
    exit();
}
?>