/**
 * ========================================================
 * ADMIN & ACTIVE SESSIONS CONTROLLER - SINGGAH SANA MUSIK
 * Manajemen Akun Administrator Khusus & Pemantau Sesi Aktif Real-Time
 * ========================================================
 */

const AdminsApp = {
    adminsList: [],
    usersList: [],
    currentUserId: null,
    isSuperAdminViewer: false,
    previousAdminsState: {},
    hasLoadedOnce: false,
    refreshTimer: null,
    sessionFilter: 'all', // 'all' atau 'online'

    async init() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
            const role = user.admin_role || ((user.id === 1 || user.email === 'admin@singgahsana.com') ? 'Super Admin' : 'Admin Operasional');
            if (role === 'Admin Operasional' || role.toLowerCase().includes('operasional')) {
                alert('Akses Ditolak: Hak akses Admin Operasional tidak diizinkan membuka menu Kelola Admin & Sesi. Mengalihkan ke Dashboard...');
                window.location.replace('index.html');
                return;
            }
            this.currentUserId = user.id;
            this.isSuperAdminViewer = true;
        }
        await Promise.all([
            this.loadAdmins(),
            this.loadUsers()
        ]);
        this.startAutoRefresh();
    },

    async initCustomers() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
            const role = user.admin_role || ((user.id === 1 || user.email === 'admin@singgahsana.com') ? 'Super Admin' : 'Admin Operasional');
            if (role === 'Admin Operasional' || role.toLowerCase().includes('operasional')) {
                alert('Akses Ditolak: Hak akses Admin Operasional (Kasir) hanya diperbolehkan sampai menu Keuangan.');
                window.location.replace('index.html');
                return;
            }
            this.currentUserId = user.id;
            this.isSuperAdminViewer = true;
        }
        await this.loadUsers(false);
    },

    // 1. INTERVAL AUTO-REFRESH REAL-TIME (Tiap 5 Detik)
    startAutoRefresh() {
        if (this.refreshTimer) clearInterval(this.refreshTimer);
        this.refreshTimer = setInterval(() => {
            this.loadAdmins(true);
        }, 5000);
    },

    // 2. FILTER SESI MONITOR (Semua Admin vs Sesi Online Saja)
    filterSessions(mode) {
        this.sessionFilter = mode;
        const btnAll = document.getElementById('filterBtnAll');
        const btnOnline = document.getElementById('filterBtnOnline');
        if (btnAll && btnOnline) {
            btnAll.classList.toggle('active', mode === 'all');
            btnOnline.classList.toggle('active', mode !== 'all');
        }
        this.renderActiveSessions();
    },

    // 3. REFRESH MANUAL INTERAKTIF DENGAN ANIMASI & NOTIFIKASI
    async manualRefresh(btn) {
        const icon = document.getElementById('refreshIcon');
        const text = document.getElementById('refreshText');
        if (btn) btn.disabled = true;
        if (icon) icon.style.transform = 'rotate(360deg)';
        if (text) text.textContent = 'Menyinkronkan...';

        try {
            await this.loadAdmins(false);
            await this.loadUsers();
            this.showToast('Data Berhasil Diperbarui', 'Status sesi administrator dan daftar pengguna berhasil disinkronkan ke server.', 'online');
        } catch (err) {
            console.error('Manual refresh error:', err);
            this.showToast('Gagal Sinkronisasi', 'Tidak dapat memperbarui data dari server: ' + err.message, 'offline');
        } finally {
            setTimeout(() => {
                if (icon) icon.style.transform = 'rotate(0deg)';
                if (text) text.textContent = 'Refresh Sesi';
                if (btn) btn.disabled = false;
            }, 500);
        }
    },

    // Helper sanitasi atribut HTML
    escapeAttr(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    // Helper: Intip / Sembunyikan Kata Sandi di Baris Tabel atau Kartu Sesi
    togglePasswordCell(elementId, btn) {
        const el = document.getElementById(elementId);
        if (!el) return;
        const isMasked = el.getAttribute('data-masked') === 'true';
        const realPass = el.getAttribute('data-real-pass') || '';

        if (isMasked) {
            el.textContent = realPass;
            el.setAttribute('data-masked', 'false');
            el.style.letterSpacing = 'normal';
            el.style.color = '#E8226C';
            if (btn) {
                btn.innerHTML = window.SsmIcons.eyeOff(13);
                btn.title = 'Sembunyikan kata sandi';
            }
        } else {
            el.textContent = '••••••••';
            el.setAttribute('data-masked', 'true');
            el.style.letterSpacing = '1.5px';
            el.style.color = 'var(--text-dark)';
            if (btn) {
                btn.innerHTML = window.SsmIcons.eye(13);
                btn.title = 'Lihat kata sandi';
            }
        }
    },

    // Helper: Salin Kata Sandi Langsung ke Clipboard
    async copyPasswordCell(elementId, btn) {
        const el = document.getElementById(elementId);
        if (!el) return;
        const realPass = el.getAttribute('data-real-pass') || '';
        if (!realPass) return;

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(realPass);
            } else {
                const tempInput = document.createElement('input');
                tempInput.value = realPass;
                document.body.appendChild(tempInput);
                tempInput.select();
                document.execCommand('copy');
                document.body.removeChild(tempInput);
            }

            const origHtml = btn ? btn.innerHTML : window.SsmIcons.copy(13);
            if (btn) btn.innerHTML = window.SsmIcons.check(13);
            this.showToast('Kata Sandi Tersalin', `Kata sandi "${realPass}" telah disalin ke clipboard!`, 'online');
            setTimeout(() => {
                if (btn) btn.innerHTML = origHtml;
            }, 1500);
        } catch (err) {
            console.error('Copy password error:', err);
            prompt('Salin kata sandi berikut secara manual:', realPass);
        }
    },

    // 4. HELPER NORMALISASI & FORMAT NOMOR WHATSAPP LANGSUNG
    normalizeWhatsAppNumber(phone) {
        if (!phone) return null;
        let clean = String(phone).replace(/\D/g, '');
        if (!clean) return null;

        // Normalisasi standar seluler Indonesia (Format Internasional E.164 tanpa +)
        if (clean.startsWith('0')) {
            // Contoh: '085643537882' -> '6285643537882'
            clean = '62' + clean.slice(1);
        } else if (clean.startsWith('8')) {
            // Contoh: '85643537882' -> '6285643537882'
            clean = '62' + clean;
        } else if (!clean.startsWith('62') && clean.length >= 9) {
            clean = '62' + clean;
        }

        // Validasi panjang nomor standar seluler (10 - 15 digit)
        if (clean.length < 10) return null;
        return clean;
    },

    // Helper Pembuatan Tautan WhatsApp Resmi Langsung ke Obrolan
    getWhatsAppUrl(phone, recipientName = '', role = 'user') {
        const cleanNumber = this.normalizeWhatsAppNumber(phone);
        if (!cleanNumber) return null;

        let greeting = '';
        if (role === 'admin') {
            greeting = `Halo Admin ${recipientName || ''}, ini pesan koordinasi dari Manajemen Singgah Sana Musik Studio.`;
        } else {
            greeting = `Halo kak ${recipientName || ''}, salam dari Tim Singgah Sana Musik Studio! Apakah ada yang bisa kami bantu perihal jadwal sewa studio atau rental alat musik Anda?`;
        }

        // Menggunakan tautan resmi wa.me yang otomatis melempar langsung ke aplikasi WhatsApp di HP & Desktop
        return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(greeting.trim())}`;
    },

    // Helper Format Tampilan Nomor Telepon di Tabel agar Rapi
    formatDisplayPhone(phone) {
        if (!phone || phone.trim() === '' || phone.trim() === '-') {
            return '<span style="color: var(--text-muted); font-style: italic; font-size: 12px;">Tidak dicantumkan</span>';
        }
        let clean = String(phone).replace(/\D/g, '');
        if (clean.startsWith('62')) {
            clean = '0' + clean.slice(2);
        }
        if (clean.length >= 10 && clean.length <= 13) {
            return clean.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
        }
        return phone;
    },

    // 4b. HELPER FORMAT WAKTU "BERAPA LAMA LALU" & RIWAYAT LOGIN LOKAL
    formatTimeAgo(secondsAgo, lastActive) {
        if (secondsAgo === undefined || secondsAgo === null || secondsAgo >= 999999) {
            return 'Belum pernah login';
        }
        if (secondsAgo < 10) return 'Baru saja';
        if (secondsAgo < 60) return `${secondsAgo} detik yang lalu`;
        const min = Math.floor(secondsAgo / 60);
        if (min < 60) return `${min} menit yang lalu`;
        const hours = Math.floor(min / 60);
        if (hours < 24) return `${hours} jam yang lalu`;
        return this.formatLocalDateTime(lastActive) || 'Kemarin';
    },

    formatLocalDateTime(isoStr) {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return '-';
        return d.toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    },

    formatLoginHistory(secondsAgo, lastActive) {
        if (secondsAgo === undefined || secondsAgo === null || secondsAgo >= 999999 || !lastActive) {
            return 'Belum pernah login';
        }
        return `${this.formatLocalDateTime(lastActive)} (${this.formatTimeAgo(secondsAgo, lastActive)})`;
    },

    // 5. TOAST NOTIFIKASI REAL-TIME
    showToast(title, message, type = 'warning') {
        let container = document.getElementById('toastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toastContainer';
            container.style.cssText = 'position: fixed; top: 20px; right: 20px; z-index: 99999; display: flex; flex-direction: column; gap: 10px; max-width: 360px; pointer-events: none;';
            document.body.appendChild(container);
        }

        const toast = document.createElement('div');
        toast.className = 'session-toast';
        const isOffline = (type === 'offline');
        const isOnline = (type === 'online');

        toast.style.cssText = `
            pointer-events: auto;
            display: flex;
            align-items: flex-start;
            gap: 12px;
            padding: 14px 18px;
            border-radius: 12px;
            background: ${isOffline ? 'rgba(239, 68, 68, 0.95)' : (isOnline ? 'rgba(16, 185, 129, 0.95)' : 'rgba(245, 158, 11, 0.95)')};
            color: #ffffff;
            box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.6), 0 0 16px ${isOffline ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)'};
            backdrop-filter: blur(10px);
            font-size: 13px;
            border: 1px solid rgba(255, 255, 255, 0.3);
            animation: toastSlideIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            transition: all 0.3s ease;
        `;

        const icon = isOffline ? window.SsmIcons.alertTriangle(18) : (isOnline ? window.SsmIcons.dot('#FFFFFF', 10) : window.SsmIcons.bell(18));

        toast.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:center;line-height:1;">${icon}</div>
            <div style="flex: 1;">
                <div style="font-weight: 800; font-size: 13.5px; margin-bottom: 2px;">${title}</div>
                <div style="opacity: 0.95; font-size: 12px; line-height: 1.4;">${message}</div>
            </div>
            <button type="button" style="background: none; border: none; color: #fff; cursor: pointer; padding: 0 0 0 8px; opacity: 0.85; display:inline-flex; align-items:center;" onclick="this.parentElement.remove()">${window.SsmIcons.x(15)}</button>
        `;

        container.appendChild(toast);

        // Otomatis hilang setelah 5 detik
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(100%)';
            setTimeout(() => toast.remove(), 350);
        }, 5000);
    },

    // 6. MEMUAT DAFTAR ADMIN & SESI AKTIF SECARA REAL-TIME (Dengan Instant Cache)
    async loadAdmins(isSilent = false) {
        const tbody = document.getElementById('adminsTableBody');

        const cachedAdmins = !isSilent && this.adminsList.length === 0 && window.SsmCache ? SsmCache.get('admins_list') : null;
        if (cachedAdmins) {
            this.adminsList = cachedAdmins;
            this.renderKPI();
            this.renderActiveSessions();
            this.renderAdminsTable();
        } else if (!isSilent && tbody && this.adminsList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 24px;">Memuat data administrator...</td></tr>';
        }

        try {
            const url = window.resolveApi 
                ? window.resolveApi('api/auth.php?action=admins') 
                : '../api/auth.php?action=admins';

            const res = await fetch(url, {
                headers: window.Auth ? Auth.getAuthHeaders() : {}
            });
            const result = await res.json();

            if (result.status === 'success') {
                const newAdmins = result.data || [];
                this.currentUserId = result.current_user_id || this.currentUserId;
                if (window.SsmCache) SsmCache.set('admins_list', newAdmins);

                // DETEKSI PERUBAHAN STATUS REAL-TIME (ONLINE <-> OFFLINE)
                if (this.hasLoadedOnce && Array.isArray(newAdmins)) {
                    newAdmins.forEach(admin => {
                        const prev = this.previousAdminsState[admin.id];
                        if (prev) {
                            // Status berubah: Online -> Offline (Admin menutup tab/browser)
                            if (prev.is_online === true && admin.is_online === false) {
                                this.showToast(
                                    'Admin Telah Offline',
                                    `Admin <strong>${this.escapeAttr(admin.nama)}</strong> sudah menutup sesi panel (tidak aktif).`,
                                    'offline'
                                );
                            }
                            // Status berubah: Offline -> Online (Admin membuka sesi)
                            else if (prev.is_online === false && admin.is_online === true) {
                                this.showToast(
                                    'Admin Sedang Online',
                                    `Admin <strong>${this.escapeAttr(admin.nama)}</strong> baru saja membuka sesi panel.`,
                                    'online'
                                );
                            }
                        }
                        this.previousAdminsState[admin.id] = {
                            is_online: Boolean(admin.is_online),
                            nama: admin.nama
                        };
                    });
                } else if (Array.isArray(newAdmins)) {
                    // Inisialisasi awal
                    newAdmins.forEach(admin => {
                        this.previousAdminsState[admin.id] = {
                            is_online: Boolean(admin.is_online),
                            nama: admin.nama
                        };
                    });
                    this.hasLoadedOnce = true;
                }

                this.adminsList = newAdmins;
                this.renderKPI();
                this.renderActiveSessions();
                this.renderAdminsTable();
            } else {
                if (!isSilent && tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #ef4444; padding: 20px;">Gagal memuat data administrator.</td></tr>';
            }
        } catch (e) {
            console.error('Error loadAdmins:', e);
            if (!isSilent && tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #ef4444; padding: 20px;">Kesalahan jaringan saat memuat admin.</td></tr>';
        }
    },

    // 7. MEMUAT DAFTAR PENGGUNA TERDAFTAR DENGAN TAUTAN WHATSAPP LANGSUNG (Dengan Instant Cache)
    async loadUsers(showRefreshToast = false) {
        const tbody = document.getElementById('allUsersTableBody') || document.getElementById('usersTableBody');
        const userCountEl = document.getElementById('metricTotalCustomers') || document.getElementById('metricTotalUsers') || document.getElementById('kpiTotalUsers');
        if (!tbody && !userCountEl) return;

        const applyUsersPayload = (payload) => {
            if (!payload) return;
            this.usersList = payload.data || [];
            if (typeof payload.is_super_admin === 'boolean') {
                this.isSuperAdminViewer = payload.is_super_admin;
            }
            const regularUsers = this.usersList.filter(u => u.role !== 'admin');
            if (userCountEl) userCountEl.textContent = `${regularUsers.length} Akun`;

            const waCountEl = document.getElementById('metricCustomersWithWa');
            if (waCountEl) {
                const withWa = regularUsers.filter(u => Boolean(this.normalizeWhatsAppNumber(u.no_hp))).length;
                waCountEl.textContent = `${withWa} Akun`;
            }

            this.renderUsersTable();
            return regularUsers.length;
        };

        const cached = window.SsmCache ? SsmCache.get('users_list_payload') : null;
        if (cached) applyUsersPayload(cached);

        try {
            const url = window.resolveApi 
                ? window.resolveApi('api/auth.php?action=users') 
                : '../api/auth.php?action=users';

            const res = await fetch(url, {
                headers: window.Auth ? Auth.getAuthHeaders() : {}
            });
            const result = await res.json();

            if (result.status === 'success') {
                const payload = { data: result.data || [], is_super_admin: Boolean(result.is_super_admin) };
                if (window.SsmCache) SsmCache.set('users_list_payload', payload);
                const count = applyUsersPayload(payload);
                if (showRefreshToast) {
                    this.showToast('Data Pelanggan Diperbarui', `${count} akun musisi/pelanggan berhasil dimuat.`, 'online');
                }
            }
        } catch (e) {
            console.error('Error loadUsers:', e);
        }
    },

    renderUsersTable() {
        const tbody = document.getElementById('allUsersTableBody') || document.getElementById('usersTableBody');
        if (!tbody) return;

        const passHeader = document.getElementById('customerPassHeader');
        if (passHeader) {
            passHeader.style.display = this.isSuperAdminViewer ? '' : 'none';
        }

        const q = (document.getElementById('customerSearchInput')?.value || '').trim().toLowerCase();
        const regularUsers = this.usersList.filter(u => {
            if (u.role === 'admin') return false;
            if (!q) return true;
            return (
                (u.nama || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                (u.no_hp || '').toLowerCase().includes(q)
            );
        });

        const colCount = this.isSuperAdminViewer ? 6 : 5;
        tbody.innerHTML = regularUsers.length > 0 ? regularUsers.map((u, idx) => {
            const waUrl = this.getWhatsAppUrl(u.no_hp, u.nama, 'user');
            const initial = (u.nama || 'M').charAt(0).toUpperCase();
            const formattedPhone = this.formatDisplayPhone(u.no_hp);
            const cleanPhone = this.normalizeWhatsAppNumber(u.no_hp);
            const dateFormatted = u.created_at ? u.created_at.slice(0, 10) : '-';
            const userPass = this.escapeAttr(u.password_plain || 'MusisiStudio2026!');
            const jsNamaUser = window.escapeJsAttr ? window.escapeJsAttr(u.nama) : this.escapeAttr(u.nama);
            const jsEmailUser = window.escapeJsAttr ? window.escapeJsAttr(u.email) : this.escapeAttr(u.email);

            const avatarStyles = [
                'background: rgba(82, 69, 189, 0.15); color: #5245BD; border-color: rgba(82, 69, 189, 0.4);',
                'background: rgba(252, 183, 72, 0.15); color: #FCB748; border-color: rgba(252, 183, 72, 0.4);',
                'background: rgba(133, 214, 252, 0.20); color: #0284C7; border-color: rgba(133, 214, 252, 0.5);',
                'background: rgba(23, 22, 20, 0.12); color: #171614; border-color: rgba(23, 22, 20, 0.35);',
                'background: rgba(99, 85, 212, 0.15); color: #6355D4; border-color: rgba(99, 85, 212, 0.4);'
            ];
            const chosenStyle = avatarStyles[idx % avatarStyles.length];

            return `
                <tr class="table-row-hover">
                    <td style="font-family: monospace; font-weight: 700; color: var(--text-light); text-align: center; white-space: nowrap;">#${idx + 1}</td>
                    <td>
                        <div style="display: flex; align-items: center; gap: 11px;">
                            <div style="width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; border: 1.5px solid; flex-shrink: 0; ${chosenStyle}">
                                ${initial}
                            </div>
                            <div style="min-width: 0;">
                                <div style="font-weight: 700; font-size: 13.5px; color: var(--text-dark); white-space: nowrap;">${this.escapeAttr(u.nama)}</div>
                                <div style="font-size: 12px; color: var(--text-muted); font-family: monospace;">${this.escapeAttr(u.email)}</div>
                            </div>
                        </div>
                    </td>
                    <td style="white-space: nowrap;">
                        <div style="display: inline-flex; align-items: center; gap: 6px; font-family: monospace; font-size: 12.5px; font-weight: 600; color: var(--text-dark); white-space: nowrap;">
                            ${window.SsmIcons.smartphone(13)}
                            <span>${formattedPhone}</span>
                        </div>
                    </td>
                    ${this.isSuperAdminViewer ? `
                    <td style="white-space: nowrap;">
                        <div style="display: inline-flex; align-items: center; gap: 6px; background: var(--bg-subtle); padding: 4px 8px; border-radius: 8px; border: 1px solid var(--border-color); font-family: monospace; font-size: 12px; white-space: nowrap;">
                            <span id="pass_user_${Number(u.id)}" data-real-pass="${userPass}" data-masked="true" style="color: var(--text-dark); letter-spacing: 1.5px; font-weight: 700;">••••••••</span>
                            <button type="button" onclick="AdminsApp.togglePasswordCell('pass_user_${Number(u.id)}', this)" title="Lihat kata sandi" style="background: none; border: none; cursor: pointer; padding: 2px 3px; color: var(--text-muted); display:inline-flex; align-items:center;">
                                ${window.SsmIcons.eye(13)}
                            </button>
                            <button type="button" onclick="AdminsApp.copyPasswordCell('pass_user_${Number(u.id)}', this)" title="Salin kata sandi" style="background: none; border: none; cursor: pointer; padding: 2px 3px; color: var(--text-muted); display:inline-flex; align-items:center;">
                                ${window.SsmIcons.copy(13)}
                            </button>
                            <button type="button" onclick="AdminsApp.openChangePasswordModal(${Number(u.id)}, '${jsNamaUser}', '${jsEmailUser}', 'user')" title="Ubah kata sandi" style="background: none; border: none; cursor: pointer; padding: 2px 3px; color: var(--primary); display:inline-flex; align-items:center;">
                                ${window.SsmIcons.key ? window.SsmIcons.key(13) : window.SsmIcons.edit(13)}
                            </button>
                        </div>
                    </td>` : ''}
                    <td style="white-space: nowrap;">
                        <div style="font-size: 12px; color: var(--text-muted); display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;">
                            ${window.SsmIcons.calendar(13)}
                            <span>${dateFormatted}</span>
                        </div>
                    </td>
                    <td style="text-align: center; white-space: nowrap;">
                        <div style="display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: nowrap; white-space: nowrap;">
                            ${waUrl ? `
                                <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-wa-pill btn-wa-pill-sm" title="Langsung Chat WhatsApp ke +${cleanPhone}">
                                    <svg class="wa-icon-svg" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                                    </svg>
                                    <span>WA</span>
                                </a>
                            ` : `
                                <button type="button" class="btn-wa-pill btn-wa-pill-sm disabled" onclick="alert('Pelanggan ${window.escapeJsAttr ? window.escapeJsAttr(u.nama) : this.escapeAttr(u.nama)} belum mencantumkan nomor WhatsApp yang valid.')" title="Nomor WhatsApp tidak tersedia">
                                    <span>No WA</span>
                                </button>
                            `}
                            <button type="button" onclick="AdminsApp.deleteCustomer(${Number(u.id)}, '${window.escapeJsAttr ? window.escapeJsAttr(u.nama) : this.escapeAttr(u.nama)}')" class="liquid-glass-pill" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4); padding: 5px 10px; font-size: 11.5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; line-height: 1;" title="Hapus Akun Pelanggan">
                                ${window.SsmIcons.trash(12)} <span>Hapus</span>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('') : `<tr><td colspan="${colCount}" style="text-align: center; color: var(--text-muted); padding: 30px;">${q ? 'Tidak ditemukan akun pelanggan yang cocok.' : 'Belum ada akun pelanggan terdaftar.'}</td></tr>`;
    },

    // 8. RENDER METRIK KPI DENGAN HITUNGAN REAL-TIME
    renderKPI() {
        const totalAdmins = this.adminsList.length;
        const onlineCount = this.adminsList.filter(a => a.is_online).length;
        const offlineCount = Math.max(0, totalAdmins - onlineCount);

        const totalAdminEl = document.getElementById('metricTotalAdmins') || document.getElementById('kpiTotalAdmins');
        if (totalAdminEl) totalAdminEl.textContent = `${totalAdmins} Akun`;

        const onlineAdminEl = document.getElementById('metricOnlineAdmins') || document.getElementById('kpiOnlineAdmins');
        if (onlineAdminEl) onlineAdminEl.textContent = `${onlineCount} Online`;

        const offlineAdminEl = document.getElementById('metricOfflineAdmins') || document.getElementById('kpiOfflineAdmins');
        if (offlineAdminEl) offlineAdminEl.textContent = `${offlineCount} Offline`;

        const userCountEl = document.getElementById('metricTotalCustomers') || document.getElementById('metricTotalUsers') || document.getElementById('kpiTotalUsers');
        if (userCountEl) userCountEl.textContent = `${this.usersList.length} Akun`;

        const countAll = document.getElementById('countAllAdmins');
        const countOnline = document.getElementById('countOnlineAdmins');
        if (countAll) countAll.textContent = totalAdmins;
        if (countOnline) countOnline.textContent = onlineCount;
    },

    // 9. RENDER WIDGET SESI AKTIF (LIVE SESSION MONITOR)
    renderActiveSessions() {
        const container = document.getElementById('adminCardsGrid') || document.getElementById('activeSessionsGrid');
        if (!container) return;

        let listToRender = [...this.adminsList];
        if (this.sessionFilter === 'online') {
            listToRender = listToRender.filter(a => a.is_online);
        }
        // Urutkan agar akun yang sedang Anda gunakan (SESI ANDA) selalu di posisi #1, diikuti admin lain yang ONLINE, lalu OFFLINE
        listToRender.sort((a, b) => {
            const selfA = Number(a.id) === Number(this.currentUserId) ? 0 : 1;
            const selfB = Number(b.id) === Number(this.currentUserId) ? 0 : 1;
            if (selfA !== selfB) return selfA - selfB;
            const onA = a.is_online ? 0 : 1;
            const onB = b.is_online ? 0 : 1;
            if (onA !== onB) return onA - onB;
            return Number(a.id) - Number(b.id);
        });

        if (listToRender.length === 0) {
            container.innerHTML = `
                <div class="card" style="grid-column: 1 / -1; padding: 36px 20px; text-align: center; color: var(--text-muted); border: 1.5px dashed var(--border-color); background: var(--bg-card); border-radius: var(--radius-lg);">
                    <div style="margin-bottom: 10px; color: var(--text-muted); display:flex; justify-content:center;">${window.SsmIcons.moon(28)}</div>
                    <strong style="color: var(--text-dark); font-size: 15px;">Tidak ada sesi administrator online saat ini.</strong>
                    <p style="font-size: 13px; margin: 6px 0 0 0; color: var(--text-muted);">Semua akun admin lainnya sedang offline. Klik tombol "Semua Admin" di atas untuk melihat seluruh status akun.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = listToRender.map(a => {
            const isSelf = Number(a.id) === Number(this.currentUserId);
            const initial = (a.nama || 'A').charAt(0).toUpperCase();
            const isOnline = Boolean(a.is_online);
            const waUrl = this.getWhatsAppUrl(a.no_hp, a.nama, 'admin');
            const adminPass = this.escapeAttr(a.password_plain || 'SinggahSana2026!');
            const safeAvatar = a.avatar_url ? (window.sanitizeSafeImgUrl ? window.sanitizeSafeImgUrl(a.avatar_url) : this.escapeAttr(a.avatar_url)) : '';
            const safeNama = this.escapeAttr(a.nama);
            const jsNama = window.escapeJsAttr ? window.escapeJsAttr(a.nama) : safeNama;
            const jsEmail = window.escapeJsAttr ? window.escapeJsAttr(a.email) : this.escapeAttr(a.email);
            const jsAvatar = window.escapeJsAttr ? window.escapeJsAttr(safeAvatar) : safeAvatar;
            const jsSessionId = window.escapeJsAttr ? window.escapeJsAttr(a.session_id || '') : '';

            const cardBorder = isOnline 
                ? 'border: 1.5px solid rgba(16, 185, 129, 0.45); border-top: 3.5px solid #10B981;' 
                : 'border: 1px solid var(--border-color); border-top: 3.5px solid var(--border-color);';
            const cardBg = isOnline 
                ? 'background: radial-gradient(circle at 90% 10%, rgba(16, 185, 129, 0.10) 0%, transparent 60%), var(--bg-card);' 
                : 'background: var(--bg-card); opacity: 0.92;';

            return `
                <div class="card" style="${cardBorder} ${cardBg} transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px; margin-bottom: 14px;">
                        <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
                            <div onclick="Auth.openAdminAvatarModal(${Number(a.id)}, '${jsNama}', '${jsAvatar}')" title="Klik untuk atur foto profil ${safeNama}" style="width: 44px; height: 44px; flex-shrink: 0; border-radius: 50%; overflow: hidden; cursor: pointer; background: ${isSelf ? 'var(--primary)' : (isOnline ? 'rgba(16, 185, 129, 0.15)' : 'rgba(148, 163, 184, 0.12)')}; color: ${isSelf ? '#fff' : (isOnline ? '#10B981' : 'var(--text-muted)')}; display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 800; border: 1.5px solid ${isSelf ? 'var(--primary-glow)' : (isOnline ? 'rgba(16, 185, 129, 0.4)' : 'var(--border-color)')}; box-shadow: ${isOnline ? '0 0 12px rgba(16, 185, 129, 0.25)' : 'none'};">
                                ${safeAvatar ? `<img src="${safeAvatar}" alt="${safeNama}" style="width:100%;height:100%;object-fit:cover;display:block;">` : initial}
                            </div>
                            <div style="min-width: 0; flex: 1;">
                                <div style="font-size: 15px; font-weight: 700; color: var(--text-dark); display: flex; align-items: center; flex-wrap: wrap; gap: 6px;">
                                    <span>${safeNama}</span>
                                    ${isSelf ? `<span class="badge badge-lunas" style="font-size: 10px; padding: 2px 7px; display:inline-flex; align-items:center; gap:4px;">${window.SsmIcons.check(10)} Sesi Anda</span>` : ''}
                                </div>
                                <div style="font-size: 12px; color: var(--text-muted); font-family: monospace; word-break: break-all;">${this.escapeAttr(a.email)}</div>
                            </div>
                        </div>
                        <span class="badge ${isOnline ? 'badge-lunas' : 'badge-belum'}" style="font-size: 10.5px; padding: 4px 10px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; flex-shrink: 0;">
                            ${isOnline ? '<span class="system-pulse" style="width: 6px; height: 6px;"></span> ONLINE' : `${window.SsmIcons.dot('#94A3B8', 6)} OFFLINE`}
                        </span>
                    </div>

                    <div style="background: var(--bg-subtle); border-radius: var(--radius-md); padding: 12px 14px; font-size: 12px; margin-bottom: 14px; border: 1px solid var(--border-color);">
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;">
                            <span style="color: var(--text-muted);">Peran Hak Akses:</span>
                            ${(() => {
                                const currentRole = a.admin_role === 'Super Admin' ? 'Super Admin' : 'Admin Operasional';
                                const isRootAdmin = Number(a.id) === 1 || String(a.email || '').toLowerCase() === 'admin@singgahsana.com';
                                if (isSelf || isRootAdmin) {
                                    return `<strong style="color: var(--primary);">${this.escapeAttr(a.admin_role || 'Super Admin')}${isRootAdmin ? ' (Utama)' : ''}</strong>`;
                                }
                                return `
                                    <select data-prev="${this.escapeAttr(currentRole)}"
                                            onchange="AdminsApp.changeAdminRole(${Number(a.id)}, this.value, '${jsNama}', this)"
                                            aria-label="Ubah jabatan ${safeNama}"
                                            style="padding: 4px 10px; font-size: 11.5px; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--primary); cursor: pointer;">
                                        <option value="Admin Operasional" ${currentRole === 'Admin Operasional' ? 'selected' : ''}>Admin Operasional</option>
                                        <option value="Super Admin" ${currentRole === 'Super Admin' ? 'selected' : ''}>Super Admin</option>
                                    </select>
                                `;
                            })()}
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;">
                            <span style="color: var(--text-muted);">Alamat IP:</span>
                            <span style="font-family: monospace; font-weight: 600; color: var(--text-dark); text-align: right;">${this.escapeAttr(a.ip || '127.0.0.1')}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;">
                            <span style="color: var(--text-muted);">Perangkat:</span>
                            <span style="font-weight: 600; color: var(--text-dark); text-align: right;">${a.seconds_ago < 999999 ? this.escapeAttr(a.device_info || 'Desktop Web Console') : '-'}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;">
                            <span style="color: var(--text-muted);">Kata Sandi:</span>
                            <span style="display: inline-flex; align-items: center; gap: 6px; font-family: monospace; font-weight: 700; color: var(--text-dark); background: var(--bg-hover); padding: 2px 8px; border-radius: 6px; border: 1px solid var(--border-color);">
                                <span id="pass_card_${Number(a.id)}" data-real-pass="${adminPass}" data-masked="true" style="letter-spacing: 1.5px; font-size: 12px;">••••••••</span>
                                <button type="button" onclick="AdminsApp.togglePasswordCell('pass_card_${Number(a.id)}', this)" title="Lihat kata sandi" style="background: none; border: none; cursor: pointer; padding: 0 2px; color: var(--text-muted); display:inline-flex; align-items:center;">${window.SsmIcons.eye(12)}</button>
                                <button type="button" onclick="AdminsApp.copyPasswordCell('pass_card_${Number(a.id)}', this)" title="Salin kata sandi" style="background: none; border: none; cursor: pointer; padding: 0 2px; color: var(--text-muted); display:inline-flex; align-items:center;">${window.SsmIcons.copy(12)}</button>
                                ${this.isSuperAdminViewer ? `<button type="button" onclick="AdminsApp.openChangePasswordModal(${Number(a.id)}, '${jsNama}', '${jsEmail}', 'admin')" title="Ubah kata sandi" style="background: none; border: none; cursor: pointer; padding: 0 2px; color: var(--primary); display:inline-flex; align-items:center;">${window.SsmIcons.key ? window.SsmIcons.key(12) : window.SsmIcons.edit(12)}</button>` : ''}
                            </span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;">
                            <span style="color: var(--text-muted);">Status Aktivitas:</span>
                            <span>${isOnline ? `<strong style="color: #10B981; display:inline-flex; align-items:center; gap:5px;">${window.SsmIcons.dot('#10B981', 7)} Membuka panel kontrol</strong>` : `<span style="color: var(--text-muted); display:inline-flex; align-items:center; gap:5px;">${window.SsmIcons.dot('#94A3B8', 7)} Tidak aktif (${this.formatTimeAgo(a.seconds_ago, a.last_active)})</span>`}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                            <span style="color: var(--text-muted);">Terakhir Login:</span>
                            <span style="font-size: 11.5px; font-weight: 600; color: var(--text-dark); text-align: right;">${this.formatLoginHistory(a.seconds_ago, a.last_active)}</span>
                        </div>
                    </div>

                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                            <button type="button" onclick="Auth.openAdminAvatarModal(${Number(a.id)}, '${jsNama}', '${jsAvatar}')" class="btn btn-sm btn-outline" style="padding: 4px 10px; font-size: 11.5px; cursor: pointer; display:inline-flex; align-items:center; gap:5px;" title="Upload atau ubah foto profil admin">
                                ${window.SsmIcons.camera(12)} <span>Foto</span>
                            </button>
                            ${waUrl ? `
                                <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-wa-pill btn-wa-pill-sm" title="Chat WhatsApp Admin ${safeNama}">
                                    <svg class="wa-icon-svg" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>
                                    <span>WA</span>
                                </a>
                            ` : ''}
                            ${!isSelf ? `
                                <button type="button" onclick="AdminsApp.deleteAdmin(${Number(a.id)}, '${jsNama}')" class="btn btn-sm btn-outline" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.35); padding: 4px 10px; font-size: 11.5px; cursor: pointer; display:inline-flex; align-items:center; gap:4px;" title="Hapus Akun Admin">
                                    ${window.SsmIcons.trash(12)} <span>Hapus</span>
                                </button>
                            ` : ''}
                        </div>

                        <div>
                            ${isSelf ? `
                                <span style="font-size: 11.5px; color: var(--text-muted); align-self: center;">Sesi login aktif di browser ini</span>
                            ` : (isOnline ? `
                                <button type="button" onclick="AdminsApp.revokeSession('${jsSessionId}', ${Number(a.id)}, '${jsNama}')" class="btn btn-sm btn-outline" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.45); font-weight: 700; font-size: 11.5px; padding: 5px 12px; cursor: pointer; display:inline-flex; align-items:center; gap:5px;" title="Paksa logout admin ini sekarang">
                                    ${window.SsmIcons.power(12)} <span>Akhiri / Cabut Sesi</span>
                                </button>
                            ` : `
                                <span style="font-size: 11.5px; color: var(--text-muted); background: var(--bg-hover); padding: 5px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); display: inline-flex; align-items: center; gap: 6px;">
                                    ${window.SsmIcons.dot('#94A3B8', 6)} Tidak Ada Sesi Aktif
                                </span>
                            `)}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    },

    // 10. RENDER TABEL DAFTAR ADMIN
    renderAdminsTable() {
        const tbody = document.getElementById('adminsTableBody');
        if (!tbody) return;

        tbody.innerHTML = this.adminsList.map((a, idx) => {
            const isSelf = Number(a.id) === Number(this.currentUserId);
            const isOnline = Boolean(a.is_online);
            const initial = (a.nama || 'A').charAt(0).toUpperCase();
            const formattedPhone = this.formatDisplayPhone(a.no_hp);
            const waUrl = this.getWhatsAppUrl(a.no_hp, a.nama, 'admin');
            const adminPass = this.escapeAttr(a.password_plain || 'SinggahSana2026!');
            const safeAvatarTbl = a.avatar_url ? (window.sanitizeSafeImgUrl ? window.sanitizeSafeImgUrl(a.avatar_url) : this.escapeAttr(a.avatar_url)) : '';
            const safeNamaTbl = this.escapeAttr(a.nama);
            const jsNamaTbl = window.escapeJsAttr ? window.escapeJsAttr(a.nama) : safeNamaTbl;
            const jsEmailTbl = window.escapeJsAttr ? window.escapeJsAttr(a.email) : this.escapeAttr(a.email);
            const jsAvatarTbl = window.escapeJsAttr ? window.escapeJsAttr(safeAvatarTbl) : safeAvatarTbl;

            return `
                <tr class="table-row-hover">
                    <td style="font-family: monospace; font-weight: 700; color: var(--text-light); text-align: center;">#${idx + 1}</td>
                    <td>
                        <div style="display: flex; align-items: center; gap: 12px;">
                            <div onclick="Auth.openAdminAvatarModal(${Number(a.id)}, '${jsNamaTbl}', '${jsAvatarTbl}')" title="Atur foto profil ${safeNamaTbl}" style="width: 38px; height: 38px; border-radius: 50%; overflow: hidden; cursor: pointer; background: ${isSelf ? 'var(--primary)' : 'var(--primary-soft)'}; color: ${isSelf ? '#ffffff' : 'var(--primary)'}; border: 1.5px solid ${isSelf ? 'var(--primary)' : 'var(--primary-soft)'}; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 15px; flex-shrink: 0;">
                                ${safeAvatarTbl ? `<img src="${safeAvatarTbl}" alt="${safeNamaTbl}" style="width:100%;height:100%;object-fit:cover;display:block;">` : initial}
                            </div>
                            <div>
                                <div style="font-weight: 700; font-size: 14px; color: var(--text-dark); display: flex; align-items: center; gap: 6px;">
                                    ${safeNamaTbl}
                                    ${isSelf ? '<span class="badge badge-lunas" style="font-size: 10px; padding: 2px 7px;">Anda</span>' : ''}
                                </div>
                                <div style="font-size: 12px; color: var(--text-muted); font-family: monospace;">${this.escapeAttr(a.email)}</div>
                            </div>
                        </div>
                    </td>
                    <td>
                        <span class="badge" style="background: var(--primary-soft); color: var(--primary); font-weight: 700; border: 1px solid var(--primary-soft); font-size: 11.5px; padding: 4px 10px; display:inline-flex; align-items:center; gap:5px;">
                            ${window.SsmIcons.shield(12)} ${this.escapeAttr(a.admin_role || 'Super Admin')}
                        </span>
                    </td>
                    <td>
                        <div style="display: inline-flex; align-items: center; gap: 6px; background: var(--bg-subtle); padding: 5px 9px; border-radius: 8px; border: 1px solid var(--border-color); font-family: monospace; font-size: 12.5px;">
                            <span id="pass_admin_${Number(a.id)}" data-real-pass="${adminPass}" data-masked="true" style="color: var(--text-dark); letter-spacing: 1.5px; font-weight: 700;">••••••••</span>
                            <button type="button" onclick="AdminsApp.togglePasswordCell('pass_admin_${Number(a.id)}', this)" title="Lihat kata sandi" style="background: none; border: none; cursor: pointer; padding: 2px 4px; color: var(--text-muted); display:inline-flex; align-items:center;">
                                ${window.SsmIcons.eye(13)}
                            </button>
                            <button type="button" onclick="AdminsApp.copyPasswordCell('pass_admin_${Number(a.id)}', this)" title="Salin kata sandi" style="background: none; border: none; cursor: pointer; padding: 2px 4px; color: var(--text-muted); display:inline-flex; align-items:center;">
                                ${window.SsmIcons.copy(13)}
                            </button>
                            ${this.isSuperAdminViewer ? `
                            <button type="button" onclick="AdminsApp.openChangePasswordModal(${Number(a.id)}, '${jsNamaTbl}', '${jsEmailTbl}', 'admin')" title="Ubah kata sandi" style="background: none; border: none; cursor: pointer; padding: 2px 4px; color: var(--primary); display:inline-flex; align-items:center;">
                                ${window.SsmIcons.key ? window.SsmIcons.key(13) : window.SsmIcons.edit(13)}
                            </button>` : ''}
                        </div>
                    </td>
                    <td>
                        <div style="display: flex; flex-direction: column; gap: 3px; align-items: flex-start;">
                            <span class="badge ${isOnline ? 'badge-lunas' : 'badge-belum'}" style="font-size: 11px; padding: 4px 10px; font-weight: 700; display:inline-flex; align-items:center; gap:5px;">
                                ${isOnline ? `${window.SsmIcons.dot('#10B981', 7)} Online` : `${window.SsmIcons.dot('#94A3B8', 7)} Offline`}
                            </span>
                            <span style="font-size: 11px; color: var(--text-muted);">${a.seconds_ago < 999999 ? `${this.escapeAttr(a.device_info || '')} &bull; ${this.formatTimeAgo(a.seconds_ago, a.last_active)}` : 'Belum pernah login'}</span>
                        </div>
                    </td>
                    <td>
                        <div style="display: inline-flex; align-items: center; gap: 6px; font-family: monospace; font-size: 13px; font-weight: 600; color: var(--text-dark);">
                            <span>${formattedPhone}</span>
                        </div>
                    </td>
                    <td>
                        <div style="display: flex; gap: 6px; align-items: center;">
                            ${waUrl ? `
                                <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-wa-pill btn-wa-pill-sm" title="Chat WhatsApp Admin ${safeNamaTbl}">
                                    <svg class="wa-icon-svg" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                                    </svg>
                                    <span>Chat WA</span>
                                </a>
                            ` : ''}
                            ${!isSelf ? `
                                <button type="button" onclick="AdminsApp.deleteAdmin(${Number(a.id)}, '${jsNamaTbl}')" class="btn btn-sm btn-outline" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.35); padding: 4px 10px; display:inline-flex; align-items:center; gap:4px;" title="Hapus Akun Admin">
                                    ${window.SsmIcons.trash(12)} <span>Hapus</span>
                                </button>
                            ` : '<span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">(Akun Login)</span>'}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    },

    // 11. MODAL BUAT ADMIN BARU
    openCreateModal() {
        const namaEl = document.getElementById('newAdminNama');
        const emailEl = document.getElementById('newAdminEmail');
        const passEl = document.getElementById('newAdminPass') || document.getElementById('newAdminPassword');
        const phoneEl = document.getElementById('newAdminPhone') || document.getElementById('newAdminHp');
        const roleEl = document.getElementById('newAdminRole');

        if (namaEl) namaEl.value = '';
        if (emailEl) emailEl.value = '';
        if (passEl) passEl.value = '';
        if (phoneEl) phoneEl.value = '';
        if (roleEl) roleEl.value = 'Admin Operasional';

        const modal = document.getElementById('newAdminModal') || document.getElementById('createAdminModal');
        if (modal) modal.classList.add('active');
    },

    closeCreateModal() {
        const modal = document.getElementById('newAdminModal') || document.getElementById('createAdminModal');
        if (modal) modal.classList.remove('active');
    },

    async submitCreateAdmin() {
        if (this._isCreatingAdmin) return;
        const nama = (document.getElementById('newAdminNama')?.value || '').trim();
        const email = (document.getElementById('newAdminEmail')?.value || '').trim();
        const passEl = document.getElementById('newAdminPass') || document.getElementById('newAdminPassword');
        const password = passEl ? passEl.value : '';
        const phoneEl = document.getElementById('newAdminPhone') || document.getElementById('newAdminHp');
        const no_hp = (phoneEl ? phoneEl.value : '').trim();
        const admin_role = document.getElementById('newAdminRole')?.value || 'Admin Operasional';

        if (!nama || !email || !password) {
            alert('Nama lengkap, email, dan kata sandi wajib diisi!');
            return;
        }

        if (password.length < 6) {
            alert('Kata sandi admin minimal harus 6 karakter demi keamanan!');
            return;
        }

        this._isCreatingAdmin = true;
        const submitBtn = document.getElementById('btnSubmitAdmin');
        const origText = submitBtn ? submitBtn.textContent : '';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Menyimpan...';
        }

        try {
            const url = window.resolveApi 
                ? window.resolveApi('api/auth.php?action=create_admin') 
                : '../api/auth.php?action=create_admin';

            const payload = { nama, email, password, no_hp, admin_role };
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify(payload)
            });

            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) { SsmCache.remove('admins_list'); SsmCache.remove('users_list_payload'); }
                alert(result.message);
                this.closeCreateModal();
                await Promise.all([this.loadAdmins(), this.loadUsers()]);
            } else {
                alert(`Gagal membuat akun: ${result.message || 'Kesalahan server'}`);
            }
        } catch (e) {
            console.error('Error submitCreateAdmin:', e);
            alert('Kesalahan koneksi ke server.');
        } finally {
            this._isCreatingAdmin = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = origText || 'Buat Akun Admin';
            }
        }
    },

    // 12. CABUT / AKHIRI SESI LOGIN (FORCE LOGOUT)
    async revokeSession(sessionId, userId, adminName = 'Administrator') {
        if (!confirm(`Apakah Anda yakin ingin mengakhiri sesi login "${adminName}"?\nAkun ini akan langsung keluar (force logout) dari sistem.`)) return;

        try {
            const url = window.resolveApi 
                ? window.resolveApi('api/auth.php?action=revoke_session') 
                : '../api/auth.php?action=revoke_session';

            const payload = { session_id: sessionId, user_id: userId };
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify(payload)
            });

            const result = await res.json();
            if (result.status === 'success') {
                this.showToast('Sesi Berhasil Diakhiri', `Sesi login ${adminName} telah diputus oleh Super Admin.`, 'warning');
                
                // Segera update status lokal agar UI instan berubah
                const target = this.adminsList.find(a => a.id == userId);
                if (target) {
                    target.is_online = false;
                    target.seconds_ago = 1;
                }
                this.renderKPI();
                this.renderActiveSessions();
                this.renderAdminsTable();

                // Muat ulang dari server
                await this.loadAdmins(true);
            } else {
                alert(result.message || 'Gagal mencabut sesi.');
            }
        } catch (e) {
            console.error('Revoke session error:', e);
            alert('Kesalahan koneksi ke server.');
        }
    },

    // 13. HAPUS AKUN ADMIN
    async deleteAdmin(adminId, adminName) {
        if (!confirm(`Apakah Anda yakin ingin menghapus akun administrator "${adminName}"? Tindakan ini tidak dapat dibatalkan.`)) return;

        try {
            const url = window.resolveApi 
                ? window.resolveApi(`api/auth.php?action=delete_admin&id=${adminId}`) 
                : `../api/auth.php?action=delete_admin&id=${adminId}`;

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify({ id: adminId })
            });

            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) { SsmCache.remove('admins_list'); SsmCache.remove('users_list_payload'); }
                alert(result.message);
                await this.loadAdmins();
            } else {
                alert(result.message || 'Gagal menghapus admin.');
            }
        } catch (e) {
            alert('Kesalahan koneksi ke server.');
        }
    },

    // 14. HAPUS AKUN PELANGGAN
    async deleteCustomer(userId, customerName) {
        if (!confirm(`Apakah Anda yakin ingin menghapus akun pelanggan "${customerName}"? Tindakan ini tidak dapat dibatalkan.`)) return;

        try {
            const url = window.resolveApi
                ? window.resolveApi(`api/auth.php?action=delete_user&id=${Number(userId)}`)
                : `../api/auth.php?action=delete_user&id=${Number(userId)}`;

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify({ id: Number(userId) })
            });

            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.remove('users_list_payload');
                this.showToast('Akun Pelanggan Dihapus', result.message || `Akun "${customerName}" telah dihapus.`, 'warning');
                await this.loadUsers(false);
            } else {
                alert(result.message || 'Gagal menghapus akun pelanggan.');
            }
        } catch (e) {
            console.error('Delete customer error:', e);
            alert('Kesalahan koneksi ke server.');
        }
    },

    // 15. UBAH JABATAN ADMIN LAIN (KHUSUS SUPER ADMIN)
    async changeAdminRole(adminId, newRole, adminName, selectEl) {
        const prevRole = selectEl ? (selectEl.getAttribute('data-prev') || 'Admin Operasional') : '';
        if (prevRole === newRole) return;

        if (!confirm(`Ubah jabatan "${adminName}" dari "${prevRole}" menjadi "${newRole}"?\nSesi login admin ini akan disegarkan sehingga perlu masuk ulang.`)) {
            if (selectEl) selectEl.value = prevRole;
            return;
        }

        if (selectEl) selectEl.disabled = true;
        try {
            const url = window.resolveApi
                ? window.resolveApi('api/auth.php?action=update_admin_role')
                : '../api/auth.php?action=update_admin_role';

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify({ id: Number(adminId), admin_role: newRole })
            });

            const result = await res.json();
            if (result.status === 'success') {
                if (selectEl) selectEl.setAttribute('data-prev', newRole);
                if (window.SsmCache) SsmCache.remove('admins_list');
                const target = this.adminsList.find(a => Number(a.id) === Number(adminId));
                if (target) {
                    target.admin_role = newRole;
                    target.is_online = false;
                }
                this.showToast('Jabatan Diperbarui', result.message || `Jabatan ${adminName} diubah menjadi ${newRole}.`, 'online');
                await this.loadAdmins(true);
            } else {
                if (selectEl) selectEl.value = prevRole;
                alert(result.message || 'Gagal mengubah jabatan administrator.');
            }
        } catch (e) {
            if (selectEl) selectEl.value = prevRole;
            console.error('Change admin role error:', e);
            alert('Kesalahan koneksi ke server.');
        } finally {
            if (selectEl) selectEl.disabled = false;
        }
    },

    // 16. UBAH KATA SANDI PELANGGAN / ADMIN (KHUSUS SUPER ADMIN)
    _passwordModalTarget: null,
    _isUpdatingPassword: false,

    ensurePasswordModal() {
        let modal = document.getElementById('ssmChangePasswordModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'ssmChangePasswordModal';
        modal.className = 'modal-overlay';
        const keyIcon = window.SsmIcons && window.SsmIcons.key ? window.SsmIcons.key(16) : (window.SsmIcons ? window.SsmIcons.shield(16) : '');
        const closeIcon = window.SsmIcons ? window.SsmIcons.x(15) : '&times;';
        const eyeIcon = window.SsmIcons ? window.SsmIcons.eye(16) : '';

        modal.innerHTML = `
            <div class="modal-card" style="max-width: 440px;">
                <div class="modal-header" style="padding: 18px 22px;">
                    <div style="min-width: 0;">
                        <h3 style="margin: 0; font-size: 16.5px; color: var(--text-dark); display: flex; align-items: center; gap: 8px;">
                            ${keyIcon} <span>Ubah Kata Sandi</span>
                        </h3>
                        <p id="ssmPassModalSubtitle" style="margin: 3px 0 0 0; font-size: 12px; color: var(--text-muted); word-break: break-word;">Atur kata sandi baru untuk akun</p>
                    </div>
                    <button type="button" id="ssmPassCloseBtn" aria-label="Tutup modal ubah kata sandi" style="border: 1px solid var(--border-color); background: var(--bg-subtle); color: var(--text-dark); border-radius: 8px; width: 32px; height: 32px; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">${closeIcon}</button>
                </div>

                <form id="ssmChangePasswordForm">
                    <div class="modal-body" style="padding: 20px 22px; display: flex; flex-direction: column; gap: 14px;">
                        <div class="form-group" style="margin-bottom: 0;">
                            <label class="form-label" style="font-weight: 700;">Kata Sandi Baru <span style="color: #ef4444;">*</span></label>
                            <div class="password-input-group">
                                <input type="password" id="ssmNewPassInput" class="form-control" placeholder="Minimal 6 karakter" minlength="6" maxlength="128" required autocomplete="new-password" style="border-radius: 10px;">
                                <button type="button" class="password-toggle-btn" onclick="togglePasswordVisibility('ssmNewPassInput', this)" title="Lihat kata sandi" aria-label="Lihat kata sandi">${eyeIcon}</button>
                            </div>
                        </div>

                        <div class="form-group" style="margin-bottom: 0;">
                            <label class="form-label" style="font-weight: 700;">Konfirmasi Kata Sandi Baru <span style="color: #ef4444;">*</span></label>
                            <div class="password-input-group">
                                <input type="password" id="ssmConfirmPassInput" class="form-control" placeholder="Ulangi kata sandi baru" minlength="6" maxlength="128" required autocomplete="new-password" style="border-radius: 10px;">
                                <button type="button" class="password-toggle-btn" onclick="togglePasswordVisibility('ssmConfirmPassInput', this)" title="Lihat kata sandi" aria-label="Lihat kata sandi">${eyeIcon}</button>
                            </div>
                        </div>

                        <div id="ssmPassErrorMsg" style="display: none; font-size: 12px; font-weight: 600; color: #ef4444; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 8px; padding: 8px 11px;"></div>

                        <small style="font-size: 11.5px; color: var(--text-muted); line-height: 1.45;">Minimal 6 karakter. Jika mengubah sandi akun lain, sesi login lama akun tersebut otomatis direset.</small>
                    </div>

                    <div class="modal-footer" style="padding: 14px 22px; justify-content: flex-end; gap: 8px;">
                        <button type="button" id="ssmPassCancelBtn" class="btn btn-outline btn-sm">Batal</button>
                        <button type="submit" id="ssmPassSubmitBtn" class="btn btn-sm" style="background: #E8226C; color: #fff;">Simpan Kata Sandi</button>
                    </div>
                </form>
            </div>
        `;
        document.body.appendChild(modal);

        modal.addEventListener('click', (e) => {
            if (e.target === modal) this.closeChangePasswordModal();
        });
        modal.querySelector('#ssmPassCloseBtn').addEventListener('click', () => this.closeChangePasswordModal());
        modal.querySelector('#ssmPassCancelBtn').addEventListener('click', () => this.closeChangePasswordModal());
        modal.querySelector('#ssmChangePasswordForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.submitChangePassword();
        });
        return modal;
    },

    openChangePasswordModal(userId, userName = '', userEmail = '', accountType = 'user') {
        if (!this.isSuperAdminViewer) {
            alert('Akses Ditolak: Hanya Super Admin yang berhak mengubah kata sandi akun.');
            return;
        }
        const modal = this.ensurePasswordModal();
        this._passwordModalTarget = {
            id: Number(userId),
            nama: userName || 'Pengguna',
            email: userEmail || '',
            type: accountType === 'admin' ? 'admin' : 'user'
        };

        const subtitleEl = document.getElementById('ssmPassModalSubtitle');
        if (subtitleEl) {
            const label = this._passwordModalTarget.type === 'admin' ? 'Administrator' : 'Pelanggan';
            subtitleEl.textContent = `${label}: ${this._passwordModalTarget.nama}${this._passwordModalTarget.email ? ` (${this._passwordModalTarget.email})` : ''}`;
        }

        const newPassEl = document.getElementById('ssmNewPassInput');
        const confirmPassEl = document.getElementById('ssmConfirmPassInput');
        const errEl = document.getElementById('ssmPassErrorMsg');
        if (newPassEl) {
            newPassEl.value = '';
            newPassEl.type = 'password';
        }
        if (confirmPassEl) {
            confirmPassEl.value = '';
            confirmPassEl.type = 'password';
        }
        if (errEl) {
            errEl.style.display = 'none';
            errEl.textContent = '';
        }

        modal.classList.add('active');
        setTimeout(() => { if (newPassEl) newPassEl.focus(); }, 60);
    },

    closeChangePasswordModal() {
        const modal = document.getElementById('ssmChangePasswordModal');
        if (modal) modal.classList.remove('active');
        this._passwordModalTarget = null;
    },

    async submitChangePassword() {
        if (this._isUpdatingPassword || !this._passwordModalTarget) return;

        const target = this._passwordModalTarget;
        const newPass = String(document.getElementById('ssmNewPassInput')?.value || '').trim();
        const confirmPass = String(document.getElementById('ssmConfirmPassInput')?.value || '').trim();
        const errEl = document.getElementById('ssmPassErrorMsg');
        const showInlineErr = (msg) => {
            if (errEl) {
                errEl.textContent = msg;
                errEl.style.display = 'block';
            } else {
                alert(msg);
            }
        };

        if (!newPass || newPass.length < 6) {
            showInlineErr('Kata sandi baru minimal harus 6 karakter!');
            return;
        }
        if (newPass.length > 128) {
            showInlineErr('Panjang kata sandi maksimal 128 karakter!');
            return;
        }
        if (newPass !== confirmPass) {
            showInlineErr('Konfirmasi kata sandi tidak cocok!');
            return;
        }
        if (errEl) {
            errEl.style.display = 'none';
            errEl.textContent = '';
        }

        this._isUpdatingPassword = true;
        const submitBtn = document.getElementById('ssmPassSubmitBtn');
        const origText = submitBtn ? submitBtn.textContent : 'Simpan Kata Sandi';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Menyimpan...';
        }

        try {
            const url = window.resolveApi
                ? window.resolveApi('api/auth.php?action=update_password')
                : '../api/auth.php?action=update_password';

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify({ id: target.id, password: newPass })
            });

            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) {
                    SsmCache.remove('admins_list');
                    SsmCache.remove('users_list_payload');
                }
                const targetAdmin = this.adminsList.find(a => Number(a.id) === target.id);
                if (targetAdmin) {
                    targetAdmin.password_plain = newPass;
                    if (Number(target.id) !== Number(this.currentUserId)) targetAdmin.is_online = false;
                }
                const targetUser = this.usersList.find(u => Number(u.id) === target.id);
                if (targetUser) targetUser.password_plain = newPass;

                this.closeChangePasswordModal();
                this.showToast('Kata Sandi Diperbarui', result.message || `Kata sandi "${target.nama}" berhasil diubah.`, 'online');

                this.renderUsersTable();
                if (this.adminsList.length > 0) {
                    this.renderActiveSessions();
                    this.renderAdminsTable();
                }
            } else {
                showInlineErr(result.message || 'Gagal mengubah kata sandi akun.');
            }
        } catch (e) {
            console.error('Update password error:', e);
            showInlineErr('Kesalahan koneksi ke server.');
        } finally {
            this._isUpdatingPassword = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = origText;
            }
        }
    }
};

window.AdminsApp = AdminsApp;

document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('adminCardsGrid')) {
        AdminsApp.init();
    }
});
