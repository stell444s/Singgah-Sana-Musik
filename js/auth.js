/**
 * ========================================================
 * AUTH CONTROLLER - SINGGAH SANA MUSIK
 * Menangani Login, Registrasi, Cek Sesi JWT, & Logout
 * ========================================================
 */

// Resolusi URL API agar bekerja baik dibuka dari http://localhost:3000, Live Server, maupun file:///
window.API_BASE = (function() {
    if (typeof window !== 'undefined') {
        if (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '3000' && window.location.port !== '80' && window.location.port !== '')) {
            return 'http://localhost:3000';
        }
    }
    return '';
})();

window.resolveApi = function(url) {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const clean = url.replace(/^(\.\.\/)+/, '').replace(/^\//, '');

    if (window.API_BASE) {
        return `${window.API_BASE}/${clean}`;
    }

    if (typeof window !== 'undefined' && window.location.pathname) {
        const pathname = window.location.pathname;
        const adminIdx = pathname.indexOf('/admin/');
        if (adminIdx !== -1) {
            const baseDir = pathname.substring(0, adminIdx);
            return baseDir ? `${baseDir}/${clean}` : `/${clean}`;
        }
        if (pathname.endsWith('/admin') || pathname.endsWith('/admin/')) {
            const cleanPath = pathname.replace(/\/admin\/?$/, '');
            return cleanPath ? `${cleanPath}/${clean}` : `/${clean}`;
        }
        const lastSlash = pathname.lastIndexOf('/');
        if (lastSlash > 0) {
            const baseDir = pathname.substring(0, lastSlash);
            return `${baseDir}/${clean}`;
        }
    }
    return `/${clean}`;
};

// Helper Global Anti-XSS (Sanitasi HTML sebelum dirender ke innerHTML)
window.escapeHtml = function(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.formatInvoiceRupiah = function(num) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(Math.round(Number(num) || 0));
};

window.formatInvoiceDate = function(dateStr) {
    if (!dateStr) return new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
};

window.printEditorialInvoice = function() {
    document.body.classList.add('printing-editorial-invoice');
    const cleanup = () => {
        document.body.classList.remove('printing-editorial-invoice');
        window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1000);
};

// Helper Global Perhitungan Waktu & Status Selesai Masa Sewa (WIB UTC+7)
window.formatRentalDurationMs = function(ms, withSeconds = false) {
    const abs = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(abs / 86400);
    const hours = Math.floor((abs % 86400) / 3600);
    const mins = Math.floor((abs % 3600) / 60);
    const secs = abs % 60;
    const parts = [];
    if (days > 0) parts.push(`${days}h`);
    if (hours > 0) parts.push(`${hours}j`);
    if (mins > 0 || parts.length === 0) parts.push(`${mins}m`);
    if (withSeconds && days === 0 && hours === 0) {
        parts.push(`${String(secs).padStart(2, '0')}d`);
    }
    return parts.join(' ');
};

window.getRentalTimingInfo = function(b, nowMs = Date.now()) {
    const fallback = {
        phase: 'unknown',
        label: 'Jadwal Tidak Valid',
        badgeText: '-',
        startMs: null,
        endMs: null,
        endDate: b && b.booking_date ? String(b.booking_date).slice(0, 10) : '',
        endTime: (b && b.end_time) || '00:00',
        isMultiDay: false,
        remainingMs: 0,
        overtimeMs: 0
    };
    if (!b || !b.booking_date) return fallback;

    const dateStr = String(b.booking_date).slice(0, 10);
    const rawStart = String(b.start_time || '09:00').trim().split(':');
    const hh = String(parseInt(rawStart[0], 10) || 0).padStart(2, '0');
    const mm = String(parseInt(rawStart[1], 10) || 0).padStart(2, '0');
    const durH = Math.max(1, parseFloat(b.duration_hours || 2));

    const startMs = Date.parse(`${dateStr}T${hh}:${mm}:00+07:00`);
    if (Number.isNaN(startMs)) return fallback;

    const endMs = startMs + durH * 3600 * 1000;
    const endWib = new Date(endMs + 7 * 3600 * 1000);
    const endDate = endWib.toISOString().slice(0, 10);
    const endTime = endWib.toISOString().slice(11, 16);
    const isMultiDay = endDate !== dateStr;
    const status = b.booking_status || 'Menunggu';

    if (status === 'Selesai' || status === 'Dibatalkan' || status === 'Batal') {
        return {
            phase: 'closed',
            label: status === 'Selesai' ? 'Sesi Selesai' : 'Dibatalkan',
            badgeText: status === 'Selesai' ? 'Selesai' : 'Batal',
            startMs,
            endMs,
            endDate,
            endTime,
            isMultiDay,
            remainingMs: 0,
            overtimeMs: 0
        };
    }

    if (nowMs >= endMs) {
        const overtimeMs = nowMs - endMs;
        const overText = overtimeMs < 60000 ? 'Baru Saja' : `Lewat ${window.formatRentalDurationMs(overtimeMs)}`;
        return {
            phase: 'expired',
            label: `Masa Sewa Selesai (${overText})`,
            badgeText: `Waktu Habis • ${overText}`,
            startMs,
            endMs,
            endDate,
            endTime,
            isMultiDay,
            remainingMs: 0,
            overtimeMs
        };
    }

    if (nowMs >= startMs) {
        const remainingMs = endMs - nowMs;
        const isEndingSoon = remainingMs <= 15 * 60 * 1000;
        const remText = window.formatRentalDurationMs(remainingMs, true);
        return {
            phase: isEndingSoon ? 'ending_soon' : 'running',
            label: isEndingSoon ? `Hampir Habis (Sisa ${remText})` : `Berlangsung (Sisa ${remText})`,
            badgeText: isEndingSoon ? `Hampir Habis • ${remText}` : `Sisa ${remText}`,
            startMs,
            endMs,
            endDate,
            endTime,
            isMultiDay,
            remainingMs,
            overtimeMs: 0
        };
    }

    const untilStartMs = startMs - nowMs;
    const waitText = window.formatRentalDurationMs(untilStartMs);
    return {
        phase: 'upcoming',
        label: `Mulai dalam ${waitText}`,
        badgeText: `Mulai dlm ${waitText}`,
        startMs,
        endMs,
        endDate,
        endTime,
        isMultiDay,
        remainingMs: endMs - startMs,
        overtimeMs: 0
    };
};

window.playRentalAlertChime = function() {
    try {
        if (localStorage.getItem('ssm_rental_sound_muted') === '1') return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        [587.33, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + i * 0.16);
            gain.gain.setValueAtTime(0.001, now + i * 0.16);
            gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.16 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.42);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.16);
            osc.stop(now + i * 0.16 + 0.44);
        });
    } catch (e) {}
};

window.renderBookingInvoiceHtml = function(b) {
    const esc = window.escapeHtml;
    const fmtRp = window.formatInvoiceRupiah;
    const fmtDate = window.formatInvoiceDate;

    const total = Number(b.total_price || 0);
    const durH = Math.max(1, parseInt(b.duration_hours, 10) || 2);
    const addonPrices = {
        'double pedal drum': 15000,
        'wireless mic shure': 15000,
        'synthesizer roland': 25000,
        'audio multi-track wav': 50000
    };

    const addonRows = [];
    let extraTotal = 0;
    String(b.extra_items || '').split(',').map(s => s.trim()).filter(Boolean).forEach(name => {
        const price = addonPrices[name.toLowerCase()] || 15000;
        extraTotal += price;
        addonRows.push({ desc: `${name} (Add-on)`, qty: 1, unit: 'Paket', price, subtotal: price });
    });

    const baseSubtotal = Math.max(0, total - extraTotal);
    const isDaily = durH >= 24 && durH % 24 === 0;
    const qty = isDaily ? (durH / 24) : durH;
    const unit = isDaily ? 'Hari' : 'Jam';
    const unitPrice = qty > 0 ? Math.round(baseSubtotal / qty) : baseSubtotal;

    const lineRows = [
        {
            desc: `${b.item_name || 'Sewa Studio Musik'} (${b.start_time || '09:00'} - ${b.end_time || '11:00'} WIB)`,
            qty,
            unit,
            price: unitPrice,
            subtotal: baseSubtotal
        },
        ...addonRows
    ];

    const payStatus = b.payment_status || 'Belum Bayar';
    let paidAmount = 0;
    let statusLabel = 'Belum Dibayar';
    let statusClass = 'inv-status-pending';

    if (payStatus === 'Lunas') {
        paidAmount = total;
        statusLabel = 'Lunas';
        statusClass = 'inv-status-lunas';
    } else if (payStatus === 'DP') {
        paidAmount = Math.round(total * 0.5);
        statusLabel = 'DP (50%)';
        statusClass = 'inv-status-pending';
    }
    const remaining = Math.max(0, total - paidAmount);
    const issueDate = fmtDate(b.created_at || b.booking_date);
    const sessionDate = fmtDate(b.booking_date);
    const invCode = b.invoice_code || '-';

    return `
        <div class="inv-header-row">
            <div>
                <h2 class="inv-brand-title">Singgah Sana Musik</h2>
                <div class="inv-brand-meta">
                    Jl. Kumudasmoro Tengah Raya No.400A, Semarang<br>
                    admin@singgahsana.com &bull; +62 812-2675-9891<br>
                    Operasional Studio: 09:00 - 21:00 WIB
                </div>
            </div>
            <div class="inv-badge-col">
                <div class="inv-badge-pill">INVOICE</div>
                <div class="inv-doc-number">${esc(invCode)}</div>
            </div>
        </div>

        <div class="inv-meta-grid">
            <div>
                <div class="inv-meta-label">Tanggal Terbit</div>
                <div class="inv-meta-val">${esc(issueDate)}</div>
            </div>
            <div>
                <div class="inv-meta-label">Jadwal Sesi</div>
                <div class="inv-meta-val">${esc(sessionDate)}</div>
            </div>
            <div>
                <div class="inv-meta-label">Status</div>
                <div class="inv-meta-val ${statusClass}">${esc(statusLabel)}</div>
            </div>
        </div>

        <div class="inv-recipient-box">
            <div class="inv-meta-label">Ditagihkan Kepada</div>
            <div class="inv-recipient-name">${esc(b.customer_name || 'Pelanggan Studio')}</div>
            <div class="inv-recipient-sub">
                WhatsApp: ${esc(b.customer_phone || '-')}
                ${b.notes ? ` &bull; Catatan: ${esc(b.notes)}` : ''}
            </div>
        </div>

        <div class="inv-table-wrap">
            <table class="inv-editorial-table">
                <thead>
                    <tr>
                        <th>Deskripsi</th>
                        <th style="text-align: center;">Qty</th>
                        <th style="text-align: center;">Satuan</th>
                        <th style="text-align: right;">Harga Satuan</th>
                        <th style="text-align: right;">Subtotal</th>
                    </tr>
                </thead>
                <tbody>
                    ${lineRows.map(r => `
                        <tr>
                            <td style="font-weight: 600;">${esc(r.desc)}</td>
                            <td style="text-align: center;">${r.qty}</td>
                            <td style="text-align: center;">${esc(r.unit)}</td>
                            <td style="text-align: right; font-family: monospace;">${fmtRp(r.price)}</td>
                            <td style="text-align: right; font-weight: 700; font-family: monospace;">${fmtRp(r.subtotal)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>

        <div class="inv-totals-block">
            <div class="inv-total-row">
                <span>Subtotal Layanan & Tambahan</span>
                <span style="font-family: monospace; font-weight: 600;">${fmtRp(total)}</span>
            </div>
            ${paidAmount > 0 ? `
                <div class="inv-total-row" style="color: #059669;">
                    <span>Pembayaran Diterima (${esc(statusLabel)})</span>
                    <span style="font-family: monospace; font-weight: 700;">- ${fmtRp(paidAmount)}</span>
                </div>
            ` : ''}
            <div class="inv-total-row" style="color: ${remaining > 0 ? '#B91C1C' : '#6E634D'};">
                <span>Sisa Tagihan di Kasir Studio</span>
                <span style="font-family: monospace; font-weight: 700;">${fmtRp(remaining)}</span>
            </div>

            <div class="inv-grand-divider"></div>

            <div class="inv-grand-row">
                <div class="inv-grand-label">${remaining > 0 ? 'Sisa Yang Harus Dibayar' : 'Total Tagihan'}</div>
                <div class="inv-grand-amount">${fmtRp(remaining > 0 ? remaining : total)}</div>
            </div>
        </div>

        <div class="inv-footer-note">
            <strong>Informasi Pembayaran</strong><br>
            Metode Dipilih: ${esc(b.payment_method || 'QRIS')} &bull; QRIS / Transfer Bank Studio &bull; a.n. Singgah Sana Musik<br>
            Mohon cantumkan nomor invoice <strong>${esc(invCode)}</strong> sebagai keterangan transfer atau konfirmasi WhatsApp.
        </div>
    `;
};

// Helper Global untuk Toggle Lihat / Sembunyikan Kata Sandi (View Password)
window.togglePasswordVisibility = function(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    if (btn) {
        btn.setAttribute('aria-label', isPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi');
        btn.setAttribute('title', isPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi');
        btn.innerHTML = isPassword 
            ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
            : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
        btn.style.color = isPassword ? 'var(--primary)' : 'var(--text-muted)';
    }
};

// Helper Cache Menu & API Sisi Klien (Stale-While-Revalidate via sessionStorage)
window.SsmCache = {
    prefix: 'ssm_cache_',
    defaultMaxAgeMs: 10 * 60 * 1000, // 10 menit

    get(key, maxAgeMs = this.defaultMaxAgeMs) {
        try {
            const raw = sessionStorage.getItem(this.prefix + key);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed.ts !== 'number') return null;
            if ((Date.now() - parsed.ts) > maxAgeMs) {
                sessionStorage.removeItem(this.prefix + key);
                return null;
            }
            return parsed.data;
        } catch (e) {
            return null;
        }
    },

    set(key, data) {
        try {
            sessionStorage.setItem(this.prefix + key, JSON.stringify({
                ts: Date.now(),
                data: data
            }));
        } catch (e) {}
    },

    remove(key) {
        try {
            sessionStorage.removeItem(this.prefix + key);
        } catch (e) {}
    },

    clearPrefix(prefix) {
        try {
            const fullPrefix = this.prefix + prefix;
            for (let i = sessionStorage.length - 1; i >= 0; i--) {
                const k = sessionStorage.key(i);
                if (k && k.startsWith(fullPrefix)) {
                    sessionStorage.removeItem(k);
                }
            }
        } catch (e) {}
    },

    clearAll() {
        this.clearPrefix('');
    },

    async swr(key, fetcher, onData, maxAgeMs = this.defaultMaxAgeMs) {
        const cached = this.get(key, maxAgeMs);
        if (cached !== null) {
            try {
                onData(cached, true);
            } catch (e) {}
        }
        try {
            const fresh = await fetcher();
            if (fresh !== undefined && fresh !== null) {
                this.set(key, fresh);
                onData(fresh, false);
            }
            return fresh;
        } catch (err) {
            if (cached !== null) return cached;
            throw err;
        }
    }
};

const Auth = {
    currentUser: null,

    getToken() {
        return localStorage.getItem('ssm_jwt_token') || '';
    },

    getAuthHeaders() {
        const token = this.getToken();
        return token ? { 'Authorization': `Bearer ${token}` } : {};
    },

    async fetchWithAuth(url, options = {}) {
        const finalUrl = window.resolveApi(url);
        options.headers = {
            ...this.getAuthHeaders(),
            ...(options.headers || {})
        };
        return fetch(finalUrl, options);
    },

    // Cek status sesi login dari API menggunakan JWT
    async checkSession() {
        try {
            const res = await fetch(window.resolveApi('api/auth.php?action=check'), {
                headers: this.getAuthHeaders()
            });
            const result = await res.json();
            if (result.status === 'success' && result.logged_in) {
                this.currentUser = result.user;
                localStorage.setItem('ssm_user', JSON.stringify(result.user));
                this.updateUI();
                return result.user;
            } else {
                this.currentUser = null;
                localStorage.removeItem('ssm_jwt_token');
                localStorage.removeItem('ssm_user');
                this.updateUI();
                return null;
            }
        } catch (e) {
            console.warn('Gagal memverifikasi sesi login:', e);
            return null;
        }
    },

    // Guard untuk halaman Admin (Instan dari sesi lokal + verifikasi background agar pindah menu cepat)
    async requireAdmin() {
        try {
            const token = this.getToken();
            let storedUser = null;
            try {
                storedUser = JSON.parse(localStorage.getItem('ssm_user') || 'null');
            } catch (err) {}

            if (!token && (!storedUser || storedUser.role !== 'admin')) {
                window.location.replace('../login.html?notice=admin_required');
                return null;
            }

            const checkUrl = window.resolveApi('api/auth.php?action=check');

            // Jika sesi admin sudah tersimpan lokal, langsung tampilkan halaman (0 ms) sambil validasi di background
            if (token && storedUser && storedUser.role === 'admin') {
                this.currentUser = storedUser;
                this.applyAdminUI(storedUser);
                this.startHeartbeat();

                fetch(checkUrl, { headers: this.getAuthHeaders() })
                    .then(async (res) => {
                        if (res.status === 401 || res.status === 403) {
                            throw new Error('Unauthorized');
                        }
                        if (!res.ok) return;
                        const result = await res.json();
                        if (!result.logged_in || result.user.role !== 'admin') {
                            throw new Error('Invalid session');
                        }
                        this.currentUser = result.user;
                        localStorage.setItem('ssm_user', JSON.stringify(result.user));
                        this.applyAdminUI(result.user);
                    })
                    .catch((err) => {
                        if (err && (err.message === 'Unauthorized' || err.message === 'Invalid session')) {
                            localStorage.removeItem('ssm_jwt_token');
                            localStorage.removeItem('ssm_user');
                            if (window.SsmCache) SsmCache.clearAll();
                            this.currentUser = null;
                            window.location.replace('../login.html?notice=admin_required');
                        }
                    });

                return storedUser;
            }

            const res = await fetch(checkUrl, {
                headers: this.getAuthHeaders()
            });

            if (!res.ok) {
                throw new Error('Gagal memverifikasi sesi admin');
            }

            const result = await res.json();
            if (!result.logged_in || result.user.role !== 'admin') {
                localStorage.removeItem('ssm_jwt_token');
                localStorage.removeItem('ssm_user');
                if (window.SsmCache) SsmCache.clearAll();
                this.currentUser = null;
                window.location.replace('../login.html?notice=admin_required');
                return null;
            }

            this.currentUser = result.user;
            localStorage.setItem('ssm_user', JSON.stringify(result.user));
            this.applyAdminUI(result.user);
            this.startHeartbeat();
            return result.user;
        } catch (e) {
            console.error('Guard admin error:', e);
            window.location.replace('../login.html?notice=admin_required');
            return null;
        }
    },

    // Sinkronisasi info profil & hak akses menu navigasi di panel admin
    applyAdminUI(user) {
        if (!user) return;
        const nameEl = document.getElementById('adminGreetingName');
        if (nameEl && user.nama) nameEl.textContent = user.nama;

        // Inisial Avatar
        const avatarEl = document.getElementById('adminAvatarInitial');
        if (avatarEl && user.nama) {
            const initials = user.nama.trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
            avatarEl.textContent = initials || 'AD';
        }

        // Badge Peran Hak Akses di Sidebar Footer
        const roleEl = document.getElementById('adminRoleBadge');
        const roleName = user.admin_role || ((user.id === 1 || user.email === 'admin@singgahsana.com') ? 'Super Admin' : 'Admin Operasional');
        if (roleEl) {
            roleEl.innerHTML = `
                <span style="width: 5px; height: 5px; border-radius: 50%; background: #10B981; display: inline-block;"></span>
                ${roleName}
            `;
        }

        // HAK AKSES KHUSUS: Admin Operasional DILARANG melihat / mengakses menu Kelola Admin & Sesi
        const isOperasional = roleName === 'Admin Operasional' || roleName.toLowerCase().includes('operasional');
        const navAdmins = document.getElementById('navItemAdmins');
        if (navAdmins) {
            if (isOperasional) {
                navAdmins.style.display = 'none';
            } else {
                navAdmins.style.display = '';
            }
        }
    },

    // Update elemen UI navigasi berdasarkan status login
    updateUI() {
        const userBadge = document.getElementById('userNavBadge');
        if (!userBadge) return;

        const esc = window.escapeHtml || (s => String(s || ''));
        if (this.currentUser) {
            userBadge.innerHTML = `
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: nowrap;">
                    <span class="nav-greeting-text" style="font-size: 13px; font-weight: 600; color: var(--text-dark); white-space: nowrap;">
                        👋 Halo, <strong>${esc(this.currentUser.nama)}</strong>
                    </span>
                    ${this.currentUser.role === 'admin' ? '<a href="admin/index.html" class="btn btn-sm btn-primary" style="white-space: nowrap; background: #E8226C; color: #FFFFFF; flex-shrink: 0;"><span class="hide-xs">Dashboard </span>Admin</a>' : ''}
                    <button onclick="Auth.logout()" class="btn btn-sm btn-outline" style="color: #ef4444; border-color: #fca5a5; white-space: nowrap; flex-shrink: 0;">Keluar</button>
                </div>
            `;
        } else {
            userBadge.innerHTML = `
                <div style="display: flex; gap: 10px;">
                    <a href="login.html" class="btn btn-outline btn-sm">Masuk / Login</a>
                    <a href="register.html" class="btn btn-sm">Daftar</a>
                </div>
            `;
        }
    },

    // Logout dan bersihkan token JWT
    async logout(isAdminArea = false) {
        if (!confirm('Apakah Anda yakin ingin keluar dari akun?')) return;
        try {
            this.sendLeaveBeacon();
            if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
            const apiUrl = window.resolveApi('api/auth.php?action=logout');
            await fetch(apiUrl, { headers: this.getAuthHeaders() });
        } catch (e) {
            // Ignore error
        } finally {
            localStorage.removeItem('ssm_jwt_token');
            localStorage.removeItem('ssm_user');
            if (window.SsmCache) SsmCache.clearAll();
            this.currentUser = null;
            window.location.href = isAdminArea ? '../login.html' : 'login.html';
        }
    },

    // --- REAL-TIME PRESENCE & HEARTBEAT SYSTEM ---
    heartbeatInterval: null,
    _unloadBound: false,

    startHeartbeat() {
        if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);

        // Ping perdana saat halaman dimuat
        this.sendPing();

        // Ping berkala tiap 5 detik untuk mempertahankan status online & deteksi Force Logout real-time
        this.heartbeatInterval = setInterval(() => {
            this.sendPing();
        }, 5000);

        // Pantau ketika admin menutup tab, browser, atau kembali ke tab aktif
        if (!this._unloadBound) {
            this._unloadBound = true;
            const handleUnload = () => {
                this.sendLeaveBeacon();
            };
            window.addEventListener('beforeunload', handleUnload);
            window.addEventListener('pagehide', handleUnload);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') {
                    this.sendPing();
                }
            });
            window.addEventListener('focus', () => {
                this.sendPing();
            });
        }
    },

    async sendPing() {
        const token = this.getToken();
        if (!token) return;
        try {
            const url = window.resolveApi('api/auth.php?action=ping');
            const res = await fetch(url, {
                method: 'POST',
                headers: this.getAuthHeaders()
            });
            if (res.status === 401) {
                if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
                localStorage.removeItem('ssm_jwt_token');
                localStorage.removeItem('ssm_user');
                if (window.SsmCache) SsmCache.clearAll();
                this.currentUser = null;
                if (window.location.pathname.includes('/admin')) {
                    alert('Sesi login Anda telah diakhiri dari sistem pusat oleh Super Admin. Silakan login kembali.');
                    window.location.replace('../login.html?notice=session_revoked');
                }
            }
        } catch (e) {}
    },

    sendLeaveBeacon() {
        const token = this.getToken();
        let user = null;
        try {
            user = JSON.parse(localStorage.getItem('ssm_user') || 'null');
        } catch (e) {}

        if (token && user && user.role === 'admin') {
            const leaveUrl = window.resolveApi('api/auth.php?action=leave');
            const payload = JSON.stringify({ token: token, user_id: user.id });
            if (navigator.sendBeacon) {
                const blob = new Blob([payload], { type: 'application/json' });
                navigator.sendBeacon(leaveUrl, blob);
            } else {
                fetch(leaveUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: payload,
                    keepalive: true
                }).catch(() => {});
            }
        }
    }
};

window.Auth = Auth;

// Inisialisasi binding form jika berada di halaman login / register
document.addEventListener('DOMContentLoaded', () => {
    // 1. FORM LOGIN
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btnSubmit = loginForm.querySelector('button[type="submit"]');
            const origText = btnSubmit.innerHTML;
            btnSubmit.innerHTML = 'Memproses...';
            btnSubmit.disabled = true;

            const formData = new FormData(loginForm);
            const payload = {};
            formData.forEach((value, key) => { payload[key] = (typeof value === 'string' ? value.trim() : value); });

            try {
                const res = await fetch(window.resolveApi('api/auth.php?action=login'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const result = await res.json();

                if (result.status === 'success') {
                    if (window.SsmCache) SsmCache.clearAll();
                    if (result.token) {
                        localStorage.setItem('ssm_jwt_token', result.token);
                    }
                    if (result.user) {
                        localStorage.setItem('ssm_user', JSON.stringify(result.user));
                    }
                    if (result.role === 'admin') {
                        window.location.href = 'admin/index.html';
                    } else {
                        window.location.href = 'index.html';
                    }
                } else {
                    alert(result.message || 'Login gagal!');
                    btnSubmit.innerHTML = origText;
                    btnSubmit.disabled = false;
                }
            } catch (err) {
                console.error(err);
                alert('Terjadi kesalahan koneksi ke server database.');
                btnSubmit.innerHTML = origText;
                btnSubmit.disabled = false;
            }
        });
    }

    // 2. FORM REGISTER
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btnSubmit = registerForm.querySelector('button[type="submit"]');
            const origText = btnSubmit.innerHTML;
            btnSubmit.innerHTML = 'Mendaftarkan...';
            btnSubmit.disabled = true;

            const pass1 = document.getElementById('regPass')?.value;
            const pass2 = document.getElementById('regPassConfirm')?.value;

            if (pass1 && pass2 && pass1 !== pass2) {
                alert('Konfirmasi kata sandi tidak cocok!');
                btnSubmit.innerHTML = origText;
                btnSubmit.disabled = false;
                return;
            }

            const formData = new FormData(registerForm);
            const payload = {};
            formData.forEach((value, key) => { payload[key] = value; });

            try {
                const res = await fetch(window.resolveApi('api/auth.php?action=register'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const result = await res.json();

                if (result.status === 'success') {
                    if (window.SsmCache) SsmCache.clearAll();
                    if (result.token) {
                        localStorage.setItem('ssm_jwt_token', result.token);
                    }
                    if (result.user) {
                        localStorage.setItem('ssm_user', JSON.stringify(result.user));
                    }
                    alert(result.message);
                    window.location.href = 'index.html';
                } else {
                    alert(result.message || 'Registrasi gagal.');
                    btnSubmit.innerHTML = origText;
                    btnSubmit.disabled = false;
                }
            } catch (err) {
                console.error(err);
                alert('Terjadi kesalahan koneksi database.');
                btnSubmit.innerHTML = origText;
                btnSubmit.disabled = false;
            }
        });
    }
});

// Instant sync hak akses & UI saat halaman admin dimuat + Mobile Drawer Toggle
document.addEventListener('DOMContentLoaded', () => {
    try {
        const u = JSON.parse(localStorage.getItem('ssm_user') || 'null');
        if (u && u.role === 'admin' && window.Auth) {
            Auth.applyAdminUI(u);
        }
    } catch (e) {}

    // Inject Mobile Hamburger Menu Toggle untuk Admin Sidebar di semua halaman admin
    const sidebar = document.querySelector('.sidebar');
    const sidebarLogo = sidebar ? sidebar.querySelector('.sidebar-logo') : null;
    if (sidebar && sidebarLogo && !sidebarLogo.querySelector('.admin-mobile-toggle')) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'admin-mobile-toggle';
        toggleBtn.setAttribute('aria-label', 'Buka Menu Admin');
        toggleBtn.innerHTML = '☰ Menu';
        toggleBtn.addEventListener('click', () => {
            const isOpen = sidebar.classList.toggle('mobile-open');
            toggleBtn.innerHTML = isOpen ? '✕ Tutup' : '☰ Menu';
        });
        sidebarLogo.appendChild(toggleBtn);

        sidebar.querySelectorAll('.nav-item a').forEach(link => {
            link.addEventListener('click', () => {
                if (window.innerWidth <= 900) {
                    sidebar.classList.remove('mobile-open');
                    toggleBtn.innerHTML = '☰ Menu';
                }
            });
        });

        window.addEventListener('resize', () => {
            if (window.innerWidth > 900 && sidebar.classList.contains('mobile-open')) {
                sidebar.classList.remove('mobile-open');
                toggleBtn.innerHTML = '☰ Menu';
            }
        });
    }

    // Inject Mobile Scroll Hint pada seluruh tabel admin agar rapi dan mudah digeser di HP
    document.querySelectorAll('div[style*="overflow-x: auto"]').forEach(wrapper => {
        if (wrapper.classList.contains('table-wrap-bookings')) return;
        if (wrapper.querySelector('table') && (!wrapper.previousElementSibling || !wrapper.previousElementSibling.classList.contains('mobile-scroll-hint'))) {
            const hint = document.createElement('div');
            hint.className = 'mobile-scroll-hint';
            hint.innerHTML = '<span>↔️ Geser tabel ke kiri / kanan untuk melihat semua kolom</span>';
            wrapper.parentNode.insertBefore(hint, wrapper);
        }
    });
});