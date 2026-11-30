<?php
// ========================================================
// ACCOUNTING HELPERS - SINGGAH SANA MUSIK
// ========================================================

function formatRupiah($val) {
    return 'Rp ' . number_format(floatval($val), 0, ',', '.');
}

function checkJournalEquilibrium($lines) {
    $sumD = 0;
    $sumK = 0;
    foreach ($lines as $l) {
        $sumD += floatval($l['debit'] ?? 0);
        $sumK += floatval($l['kredit'] ?? 0);
    }
    return abs($sumD - $sumK) < 0.01 && $sumD > 0;
}
?>

