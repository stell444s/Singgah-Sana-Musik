<?php
// ========================================================
// STUDIO CONFIG API - SINGGAH SANA MUSIK
// ========================================================

header('Content-Type: application/json; charset=utf-8');

$config = [
    'name' => 'Singgah Sana Musik',
    'tagline' => 'Penyewaan Studio Latihan, Rekaman Audio & Rental Alat Musik',
    'address' => 'Jl. Kumudasmoro Tengah Raya No.400A',
    'maps_url' => 'https://maps.app.goo.gl/UoKvWK6iiRvqWeHq7',
    'phone' => '+62 812-2675-9891',
    'wa_number' => '6281226759891',
    'open_hours' => 'Buka: jam 09.00 - Tutup: jam 21.00 WIB'
];

echo json_encode([
    'status' => 'success',
    'data' => $config
]);
?>

