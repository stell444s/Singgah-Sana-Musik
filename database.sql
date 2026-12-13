-- ========================================================
-- DATABASE: singgah_sana_db
-- Sistem Informasi Penyewaan Studio & Alat Musik + Akuntansi ERP
-- Singgah Sana Musik (Kelompok Pemrograman)
-- ========================================================

CREATE DATABASE IF NOT EXISTS `singgah_sana_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `singgah_sana_db`;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `journal_lines`;
DROP TABLE IF EXISTS `journals`;
DROP TABLE IF EXISTS `coa`;
DROP TABLE IF EXISTS `bookings`;
DROP TABLE IF EXISTS `items`;
DROP TABLE IF EXISTS `users`;

-- 1. TABEL PENGGUNA (USERS & ROLE)
CREATE TABLE `users` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `nama` VARCHAR(100) NOT NULL,
    `email` VARCHAR(100) NOT NULL UNIQUE,
    `password_hash` VARCHAR(255) NOT NULL,
    `no_hp` VARCHAR(30) NULL DEFAULT '08123456789',
    `role` ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. TABEL STUDIO & ALAT MUSIK (ITEMS)
CREATE TABLE `items` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `tipe` ENUM('studio', 'alat') NOT NULL,
    `nama` VARCHAR(100) NOT NULL,
    `harga` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `status` ENUM('tersedia', 'disewa', 'perbaikan') NOT NULL DEFAULT 'tersedia',
    `deskripsi` TEXT NULL,
    `gambar` VARCHAR(255) NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. TABEL TRANSAKSI PENYEWAAN (BOOKINGS)
CREATE TABLE `bookings` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `invoice_code` VARCHAR(50) NOT NULL UNIQUE,
    `user_id` INT NULL,
    `customer_name` VARCHAR(100) NOT NULL,
    `customer_phone` VARCHAR(30) NOT NULL,
    `item_id` INT NULL,
    `item_name` VARCHAR(100) NOT NULL,
    `booking_date` DATE NOT NULL,
    `start_time` VARCHAR(10) NOT NULL,
    `duration_hours` INT NOT NULL DEFAULT 2,
    `end_time` VARCHAR(10) NOT NULL,
    `extra_items` TEXT NULL,
    `total_price` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    `payment_method` VARCHAR(50) NOT NULL DEFAULT 'QRIS',
    `payment_status` ENUM('Lunas', 'DP', 'Belum Bayar') NOT NULL DEFAULT 'Lunas',
    `booking_status` ENUM('Menunggu', 'Aktif', 'Selesai', 'Batal') NOT NULL DEFAULT 'Aktif',
    `notes` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_booking_date` (`booking_date`),
    INDEX `idx_payment_status` (`payment_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. TABEL BAGAN AKUN AKUNTANSI (CHART OF ACCOUNTS / COA)
CREATE TABLE `coa` (
    `kode_akun` VARCHAR(20) PRIMARY KEY,
    `nama_akun` VARCHAR(100) NOT NULL,
    `tipe_akun` ENUM('asset', 'liability', 'equity', 'revenue', 'expense') NOT NULL,
    `saldo_normal` ENUM('debit', 'credit') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. TABEL JURNAL UMUM HEADER (JOURNALS)
CREATE TABLE `journals` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `booking_id` INT NULL,
    `tanggal` DATE NOT NULL,
    `keterangan` VARCHAR(255) NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. TABEL BARIS JURNAL BERPASANGAN (JOURNAL_LINES)
CREATE TABLE `journal_lines` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `journal_id` INT NOT NULL,
    `kode_akun` VARCHAR(20) NOT NULL,
    `debit` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    `kredit` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    INDEX `idx_journal_id` (`journal_id`),
    INDEX `idx_kode_akun` (`kode_akun`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ========================================================
-- DATA SEED (DATA AWAL / DEMO)
-- ========================================================

-- A. USERS (Admin & User)
-- Password Default: 'SinggahSana2026!' untuk admin & 'MusisiStudio2026!' untuk user
INSERT INTO `users` (`id`, `nama`, `email`, `password_hash`, `no_hp`, `role`) VALUES
(1, 'Admin Studio', 'admin@singgahsana.com', '$2y$10$LA5PG7kVaZBgx/X8.XE4tOmJYRWDW8atzEbiBY7QcxImCZR9uU1vi', '081234567890', 'admin'),
(2, 'Rizki Musisi', 'user@singgahsana.com', '$2y$10$wT4n4N3k2A8yW4uP9I8sQeW5k5T5v6w7x8y9z0a1b2c3d4e5f6g7h', '089876543210', 'user');

-- B. ITEMS (Studio & Alat Musik)
INSERT INTO `items` (`id`, `tipe`, `nama`, `harga`, `status`, `deskripsi`, `gambar`) VALUES
(1, 'studio', 'Studio 1 - VIP Rehearsal & Recording', 60000.00, 'tersedia', 'Studio kedap suara ber-AC full akustik dengan drum Tama Silverstar, ampli Marshall & Ampeg, mic condenser & dyn.', 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80'),
(2, 'studio', 'Studio 2 - Regular Band Rehearsal', 45000.00, 'tersedia', 'Ruang latihan band 4-6 musisi dengan drum Pearl Export, amplifier gitar Fender & Laney, bass cabinet.', 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80'),
(3, 'studio', 'Studio 3 - Acoustic & Podcasting Space', 35000.00, 'tersedia', 'Ruang rekaman akustik & podcast untuk solois/konten kreator dengan 4 mic Shure SM7B dan audio interface Rode.', 'https://images.unsplash.com/photo-1598653222000-6b7b7a552625?w=600&q=80'),
(4, 'alat', 'Drum Kit Tama Superstar Classic Maple', 25000.00, 'tersedia', 'Full set 5-piece drum dengan cymbal Zildjian Planet Z set & double pedal Tama Iron Cobra.', 'https://images.unsplash.com/photo-1543443374-b6fe10a6ab7b?w=600&q=80'),
(5, 'alat', 'Gitar Head & Cabinet Marshall JCM 900', 20000.00, 'tersedia', 'Head amp tabung legendaris dengan cabinet 4x12 Marshall 1960A untuk karakter distorsi tajam.', 'https://images.unsplash.com/photo-1558098329-a11cff621064?w=600&q=80'),
(6, 'alat', 'Bass Amplifier Ampeg BA-210 V2 450W', 20000.00, 'tersedia', 'Ampli bass punchy berkarakter solid-state dengan teknologi Scrambler overdrive.', 'https://images.unsplash.com/photo-1516924962500-2b4b3b99ea02?w=600&q=80'),
(7, 'alat', 'Keyboard Synthesizer Roland XPS-10', 25000.00, 'tersedia', 'Keyboard workstation panggung dengan ribuan sound akustik, string, synth, dan rhythm pads.', 'https://images.unsplash.com/photo-1514119412350-e174d90d280e?w=600&q=80'),
(8, 'alat', 'Mic Wireless Set Shure GLXD4 Dual', 15000.00, 'tersedia', '2 unit mic wireless UHF anti-interferensi untuk vokal panggung dan MC studio.', 'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=600&q=80');

-- C. CHART OF ACCOUNTS (COA STANDAR AKUNTANSI ERP)
INSERT INTO `coa` (`kode_akun`, `nama_akun`, `tipe_akun`, `saldo_normal`) VALUES
('111', 'Kas & Bank Operasional', 'asset', 'debit'),
('112', 'Piutang Pelanggan (DP/Tempo)', 'asset', 'debit'),
('121', 'Peralatan Studio & Instrumen Musik', 'asset', 'debit'),
('211', 'Utang Deposit & Uang Muka Sewa', 'liability', 'credit'),
('311', 'Modal Pemilik Studio', 'equity', 'credit'),
('411', 'Pendapatan Sewa Studio Musik', 'revenue', 'credit'),
('412', 'Pendapatan Sewa Peralatan Musik', 'revenue', 'credit'),
('511', 'Beban Operasional Listrik & WiFi', 'expense', 'debit'),
('512', 'Beban Servis & Senar Alat Musik', 'expense', 'debit');

-- D. BOOKINGS CONTOH
INSERT INTO `bookings` (`id`, `invoice_code`, `user_id`, `customer_name`, `customer_phone`, `item_id`, `item_name`, `booking_date`, `start_time`, `duration_hours`, `end_time`, `extra_items`, `total_price`, `payment_method`, `payment_status`, `booking_status`, `notes`) VALUES
(1, 'INV/SSM/20261013/001', 2, 'Rizki Musisi (Band Distorsi)', '089876543210', 1, 'Studio 1 - VIP Rehearsal & Recording', CURDATE(), '14:00', 2, '16:00', 'Gitar Head & Cabinet Marshall JCM 900', 160000.00, 'QRIS', 'Lunas', 'Aktif', 'Tolong setting drum kit dan mic vocal 2'),
(2, 'INV/SSM/20261013/002', NULL, 'Grup Harmoni Nada', '081299887766', 2, 'Studio 2 - Regular Band Rehearsal', CURDATE(), '16:30', 3, '19:30', 'Keyboard Synthesizer Roland XPS-10', 210000.00, 'Transfer BNI', 'DP', 'Aktif', 'Sewa 3 jam persiapan festival musik kampus'),
(3, 'INV/SSM/20261012/003', NULL, 'Ahmad Fajar Trio', '085711223344', 3, 'Studio 3 - Acoustic & Podcasting Space', DATE_SUB(CURDATE(), INTERVAL 1 DAY), '10:00', 2, '12:00', NULL, 70000.00, 'Tunai di Kasir', 'Lunas', 'Selesai', 'Rekaman podcast nada indie episode 4');

-- E. JURNAL UMUM AWAL
INSERT INTO `journals` (`id`, `booking_id`, `tanggal`, `keterangan`) VALUES
(1, 1, CURDATE(), 'Penerimaan sewa lunas Studio 1 (INV/SSM/20261013/001) - Band Distorsi'),
(2, 2, CURDATE(), 'Penerimaan sewa DP 50% Studio 2 (INV/SSM/20261013/002) - Grup Harmoni Nada'),
(3, NULL, CURDATE(), 'Pembayaran token listrik studio & langganan internet WiFi');

-- F. BARIS JURNAL BERPASANGAN (DEBIT & KREDIT SEIMBANG)
-- Jurnal 1: Kas bertambah (Debit 160.000), Pendapatan Studio (Kredit 160.000)
INSERT INTO `journal_lines` (`journal_id`, `kode_akun`, `debit`, `kredit`) VALUES
(1, '111', 160000.00, 0.00),
(1, '411', 0.00, 160000.00);

-- Jurnal 2: Kas DP diterima (Debit 105.000), Piutang (Debit 105.000), Pendapatan Studio (Kredit 210.000)
INSERT INTO `journal_lines` (`journal_id`, `kode_akun`, `debit`, `kredit`) VALUES
(2, '111', 105000.00, 0.00),
(2, '112', 105000.00, 0.00),
(2, '411', 0.00, 210000.00);

-- Jurnal 3: Beban Operasional (Debit 150.000), Kas Berkurang (Kredit 150.000)
INSERT INTO `journal_lines` (`journal_id`, `kode_akun`, `debit`, `kredit`) VALUES
(3, '511', 150000.00, 0.00),
(3, '111', 0.00, 150000.00);
