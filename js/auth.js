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

// Helper Anti-Injeksi untuk string di dalam atribut JS inline seperti onclick="fn('...')"
window.escapeJsAttr = function(str) {
    if (str === null || str === undefined) return '';
    const jsSafe = String(str)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r/g, '')
        .replace(/\n/g, '\\n')
        .replace(/\u2028/g, '')
        .replace(/\u2029/g, '');
    return window.escapeHtml(jsSafe);
};

// Helper Validasi URL Gambar Aman (Mencegah javascript:, data:text/html, atau data:image/svg+xml)
window.sanitizeSafeImgUrl = function(url, fallback = '') {
    if (!url) return window.escapeHtml(fallback);
    const s = String(url).trim();
    if (/^(javascript|vbscript):/i.test(s)) return window.escapeHtml(fallback);
    if (s.startsWith('data:')) {
        if (!/^data:image\/(?:jpeg|jpg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
            return window.escapeHtml(fallback);
        }
        return s;
    }
    if (/^https?:\/\//i.test(s)) {
        return window.escapeHtml(s);
    }
    return window.escapeHtml(s.replace(/^\/+/, ''));
};

// Kumpulan Ikon SVG Profesional Global (Menggantikan emotikon di seluruh sistem)
window.SsmIcons = {
    svg(body, size = 14, extraStyle = '') {
        return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;vertical-align:-2px;${extraStyle}">${body}</svg>`;
    },
    zap(s = 14) { return this.svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>', s); },
    music(s = 14) { return this.svg('<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>', s); },
    menu(s = 18) { return this.svg('<line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line>', s); },
    x(s = 16) { return this.svg('<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>', s); },
    user(s = 14) { return this.svg('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>', s); },
    check(s = 14) { return this.svg('<polyline points="20 6 9 17 4 12"></polyline>', s); },
    checkCircle(s = 14) { return this.svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>', s); },
    alertTriangle(s = 14) { return this.svg('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>', s); },
    edit(s = 13) { return this.svg('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>', s); },
    trash(s = 13) { return this.svg('<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>', s); },
    eye(s = 14) { return this.svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>', s); },
    eyeOff(s = 14) { return this.svg('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>', s); },
    copy(s = 13) { return this.svg('<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>', s); },
    key(s = 13) { return this.svg('<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path>', s); },
    shield(s = 13) { return this.svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>', s); },
    smartphone(s = 13) { return this.svg('<rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line>', s); },
    calendar(s = 13) { return this.svg('<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line>', s); },
    wrench(s = 13) { return this.svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>', s); },
    building(s = 13) { return this.svg('<rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="9.01" y2="6"></line><line x1="15" y1="6" x2="15.01" y2="6"></line><line x1="9" y1="10" x2="9.01" y2="10"></line><line x1="15" y1="10" x2="15.01" y2="10"></line><line x1="9" y1="14" x2="9.01" y2="14"></line><line x1="15" y1="14" x2="15.01" y2="14"></line><path d="M9 22v-4h6v4"></path>', s); },
    arrowLeftRight(s = 13) { return this.svg('<polyline points="17 11 21 7 17 3"></polyline><line x1="21" y1="7" x2="9" y2="7"></line><polyline points="7 21 3 17 7 13"></polyline><line x1="15" y1="17" x2="3" y2="17"></line>', s); },
    camera(s = 13) { return this.svg('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle>', s); },
    bell(s = 16) { return this.svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>', s); },
    power(s = 13) { return this.svg('<path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line>', s); },
    moon(s = 20) { return this.svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>', s); },
    dot(color = '#10B981', size = 8) {
        return `<span style="display:inline-block;width:${size}px;height:${size}px;border-radius:50%;background:${color};flex-shrink:0;"></span>`;
    }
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
    setTimeout(cleanup, 3500);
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

window.buildBookingReceiptData = function(b) {
    const data = b || {};
    const total = Number(data.total_price || 0);
    const durH = Math.max(1, parseInt(data.duration_hours, 10) || 2);
    const addonPrices = {
        'double pedal drum': 15000,
        'wireless mic shure': 15000,
        'synthesizer roland': 25000,
        'audio multi-track wav': 50000
    };

    const addonRows = [];
    let extraTotal = 0;
    String(data.extra_items || '').split(',').map(s => s.trim()).filter(Boolean).forEach(name => {
        const price = addonPrices[name.toLowerCase()] || 15000;
        extraTotal += price;
        addonRows.push({ desc: name, fullDesc: `${name} (Add-on)`, qty: 1, unit: 'Paket', price, subtotal: price });
    });

    const baseSubtotal = Math.max(0, total - extraTotal);
    const isDaily = durH >= 24 && durH % 24 === 0;
    const qty = isDaily ? (durH / 24) : durH;
    const unit = isDaily ? 'Hari' : 'Jam';
    const durLabel = isDaily
        ? `${durH / 24} Hari`
        : (durH >= 24 ? `${Math.floor(durH / 24)} Hari ${durH % 24} Jam` : `${durH} Jam`);
    const unitPrice = qty > 0 ? Math.round(baseSubtotal / qty) : baseSubtotal;

    const timing = typeof window.getRentalTimingInfo === 'function' ? window.getRentalTimingInfo(data) : null;
    const endTime = (timing && timing.endTime) || data.end_time || '11:00';
    const isMultiDay = Boolean(timing && timing.isMultiDay);
    const scheduleShort = isMultiDay
        ? `${String(data.booking_date || '').slice(0, 10)} ${data.start_time || '09:00'} - ${timing.endDate} ${endTime} WIB`
        : `${String(data.booking_date || '').slice(0, 10)} (${data.start_time || '09:00'} - ${endTime} WIB)`;

    const itemName = data.item_name || 'Sewa Studio Musik';
    const lineRows = [
        {
            desc: `${itemName} (${durLabel})`,
            fullDesc: `${itemName} (${data.start_time || '09:00'} - ${endTime} WIB)`,
            qty,
            unit,
            price: unitPrice,
            subtotal: baseSubtotal
        },
        ...addonRows
    ];

    const payStatus = data.payment_status || 'Belum Bayar';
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
    const issueDate = window.formatInvoiceDate(data.created_at || data.booking_date);
    const sessionDate = window.formatInvoiceDate(data.booking_date);
    const invCode = data.invoice_code || '-';

    return {
        raw: data,
        invCode,
        issueDate,
        sessionDate,
        scheduleShort,
        durLabel,
        lineRows,
        total,
        paidAmount,
        remaining,
        payStatus,
        statusLabel,
        statusClass
    };
};

// Template Cetak A4 Biru Korporat (Digunakan seragam untuk Invoice, Laporan Kas, Laba Rugi, Arus Kas, & Neraca)
window.renderCorporateReportHtml = function(opts) {
    const esc = window.escapeHtml;
    const o = opts || {};
    const headers = Array.isArray(o.headers) ? o.headers : [];
    const rows = Array.isArray(o.rows) ? o.rows : [];
    const metaRight = Array.isArray(o.metaRight) ? o.metaRight : [];
    const subTotals = Array.isArray(o.subTotals) ? o.subTotals : [];
    const signerName = o.signerName || ((window.Auth && Auth.currentUser && Auth.currentUser.nama) ? Auth.currentUser.nama : 'Admin Studio');

    return `
        <div class="corp-inv-banner">
            <div class="corp-inv-brand">
                <div class="corp-inv-logo">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M9 18V5l12-2v13"></path>
                        <circle cx="6" cy="18" r="3"></circle>
                        <circle cx="18" cy="16" r="3"></circle>
                    </svg>
                </div>
                <div>
                    <div class="corp-inv-brand-name">SINGGAH SANA MUSIK</div>
                    <div class="corp-inv-brand-tag">STUDIO MUSIK &amp; RENTAL ALAT</div>
                </div>
            </div>
            <div class="corp-inv-doc-title">${esc(o.docTitle || 'INVOICE')}</div>
            <div class="corp-inv-notch"></div>
        </div>

        <div class="corp-inv-body">
            <div class="corp-inv-meta-split">
                <div>
                    <div class="corp-inv-to-label">${esc(o.toLabel || 'DITERBITKAN UNTUK:')}</div>
                    <div class="corp-inv-to-name">${esc(o.toName || 'SINGGAH SANA MUSIK')}</div>
                    <div class="corp-inv-to-meta">
                        ${(o.toLines || []).map(line => `<div>${line}</div>`).join('')}
                    </div>
                </div>

                <table class="corp-inv-kv-table">
                    <tbody>
                        ${metaRight.map(([k, v, cls]) => `
                            <tr>
                                <td>${esc(k)}</td>
                                <td class="${cls ? esc(cls) : ''}">${esc(v)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>

            <div class="inv-table-wrap">
                <table class="corp-inv-table">
                    <thead>
                        <tr>
                            <th>NO.</th>
                            ${headers.map(h => {
                            const safeAlign = ['left', 'right', 'center'].includes(h.align) ? h.align : 'left';
                            return `<th style="text-align: ${safeAlign};">${esc(h.label)}</th>`;
                        }).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.length > 0 ? rows.map((cells, idx) => `
                            <tr>
                                <td>${String(idx + 1).padStart(2, '0')}</td>
                                ${cells.map((cell, ci) => {
                                    const rawAlign = headers[ci] && headers[ci].align;
                                    const align = ['left', 'right', 'center'].includes(rawAlign) ? rawAlign : 'left';
                                    const isMono = align === 'right';
                                    return `<td style="text-align: ${align}; ${isMono ? 'font-family: monospace; font-weight: 700;' : ''}">${cell}</td>`;
                                }).join('')}
                            </tr>
                        `).join('') : `
                            <tr>
                                <td colspan="${headers.length + 1}" style="text-align: center; border-radius: 9999px; color: #64748B;">
                                    ${esc(o.emptyMessage || 'Belum ada data transaksi pada periode ini.')}
                                </td>
                            </tr>
                        `}
                    </tbody>
                </table>
            </div>

            <div class="corp-inv-bottom">
                <div class="corp-inv-pay-col">
                    <div class="corp-inv-pay-title">${esc(o.payTitle || 'Informasi Pembayaran')}</div>
                    <div class="corp-inv-pay-meta">
                        ${(o.payLines || [
                            'Metode: QRIS / Transfer BNI / Tunai Kasir',
                            'Atas Nama: Singgah Sana Musik',
                            'Alamat: Jl. Kumudasmoro Tengah Raya No.400A, Semarang'
                        ]).map(l => `<div>${l}</div>`).join('')}
                    </div>

                    <div class="corp-inv-thanks">Terima Kasih Atas Kepercayaan Anda</div>
                    <div class="corp-inv-terms-title">Syarat &amp; Ketentuan:</div>
                    <div class="corp-inv-terms-text">
                        ${esc(o.termsText || 'Dokumen resmi diterbitkan oleh sistem Singgah Sana Musik. Simpan nomor referensi sebagai bukti verifikasi transaksi.')}
                    </div>
                </div>

                <div class="corp-inv-sum-col">
                    <div class="corp-inv-sum-rows">
                        ${subTotals.map(([label, val, color]) => {
                            const safeColor = /^#[0-9a-fA-F]{3,8}$|^var\(--[a-z0-9-]+\)$/i.test(String(color || '').trim()) ? String(color).trim() : '';
                            return `
                            <div class="corp-inv-sum-line" style="${safeColor ? `color: ${safeColor};` : ''}">
                                <span>${esc(label)}</span>
                                <strong style="${safeColor ? `color: ${safeColor};` : ''}">${esc(val)}</strong>
                            </div>
                        `;
                        }).join('')}
                    </div>

                    <div class="corp-inv-total-pill">
                        <span>${esc(o.grandLabel || 'Total:')}</span>
                        <span style="font-family: 'IBM Plex Sans', monospace;">${esc(o.grandValue || 'Rp 0')}</span>
                    </div>

                    <div class="corp-inv-sign-box">
                        <svg width="110" height="38" viewBox="0 0 120 42" fill="none" style="display: block; margin: 0 auto 4px;">
                            <path d="M12 31 C22 10, 32 34, 42 18 C48 9, 54 29, 63 22 C73 14, 80 28, 92 20 C99 16, 106 23, 112 19" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
                        </svg>
                        <div class="corp-inv-sign-line">${esc(signerName)}</div>
                        <div class="corp-inv-sign-role">Penanggung Jawab Studio</div>
                    </div>
                </div>
            </div>
        </div>
    `;
};

window.renderBookingInvoiceHtml = function(b) {
    const esc = window.escapeHtml;
    const fmtRp = window.formatInvoiceRupiah;
    const rData = window.buildBookingReceiptData(b);
    const raw = rData.raw;

    return window.renderCorporateReportHtml({
        docTitle: 'INVOICE',
        toLabel: 'INVOICE UNTUK:',
        toName: raw.customer_name || 'Pelanggan Studio',
        toLines: [
            `WhatsApp: ${esc(raw.customer_phone || '-')}`,
            `Jadwal: ${esc(rData.sessionDate)} (${esc(rData.scheduleShort)})`,
            ...(raw.notes ? [`Catatan: ${esc(raw.notes)}`] : [])
        ],
        metaRight: [
            ['No. Invoice', rData.invCode],
            ['Pembayaran', raw.payment_method || 'QRIS'],
            ['Tanggal Terbit', rData.issueDate],
            ['Status Bayar', rData.statusLabel, rData.statusClass]
        ],
        headers: [
            { label: 'DESKRIPSI LAYANAN', align: 'left' },
            { label: 'HARGA', align: 'right' },
            { label: 'JUMLAH', align: 'center' },
            { label: 'TOTAL', align: 'right' }
        ],
        rows: rData.lineRows.map(r => [
            `<strong>${esc(r.fullDesc)}</strong>`,
            fmtRp(r.price),
            `${r.qty} ${esc(r.unit)}`,
            fmtRp(r.subtotal)
        ]),
        payTitle: 'Metode Pembayaran',
        payLines: [
            `Metode Dipilih: ${esc(raw.payment_method || 'QRIS')}`,
            'QRIS / Transfer Bank a.n. Singgah Sana Musik',
            'Jl. Kumudasmoro Tengah Raya No.400A, Semarang'
        ],
        termsText: `Cantumkan nomor invoice ${rData.invCode} saat konfirmasi pembayaran atau kedatangan di studio.`,
        subTotals: [
            ['Subtotal', fmtRp(rData.total)],
            ...(rData.paidAmount > 0 ? [[`Dibayar (${rData.statusLabel})`, `- ${fmtRp(rData.paidAmount)}`, '#059669']] : []),
            ['Sisa Tagihan', fmtRp(rData.remaining), rData.remaining > 0 ? '#B91C1C' : '']
        ],
        grandLabel: rData.remaining > 0 ? 'Sisa:' : 'Total:',
        grandValue: fmtRp(rData.remaining > 0 ? rData.remaining : rData.total)
    });
};

window.renderThermalReceiptHtml = function(b) {
    const esc = window.escapeHtml;
    const fmtRp = window.formatInvoiceRupiah;
    const rData = window.buildBookingReceiptData(b);
    const raw = rData.raw;

    return `
        <div class="thermal-receipt-paper">
            <div class="thermal-receipt-title">STRUK BOOKING STUDIO</div>
            <div class="thermal-receipt-brand">SINGGAH SANA MUSIK</div>
            <div class="thermal-receipt-sub">Jl. Kumudasmoro Tengah Raya No.400A &bull; +62 812-2675-9891</div>

            <div class="receipt-stars">************************************</div>

            <div class="receipt-kv-row"><span>No. Invoice:</span><strong>${esc(rData.invCode)}</strong></div>
            <div class="receipt-kv-row"><span>Tanggal Terbit:</span><span>${esc(rData.issueDate)}</span></div>
            <div class="receipt-kv-row"><span>Penyewa:</span><span>${esc(raw.customer_name || 'Pelanggan Studio')}</span></div>
            ${raw.customer_phone ? `<div class="receipt-kv-row"><span>WhatsApp:</span><span>${esc(raw.customer_phone)}</span></div>` : ''}
            <div class="receipt-kv-row"><span>Jadwal Sesi:</span><span>${esc(rData.scheduleShort)}</span></div>
            <div class="receipt-kv-row"><span>Status Bayar:</span><strong>${esc(rData.statusLabel)}</strong></div>

            <div class="receipt-dashes">------------------------------------</div>

            <div class="receipt-items-list">
                ${rData.lineRows.map(r => `
                    <div class="receipt-item-row">
                        <span class="receipt-item-desc">${esc(r.desc)}</span>
                        <span class="receipt-item-price">${fmtRp(r.subtotal)}</span>
                    </div>
                `).join('')}
                ${raw.notes ? `
                    <div style="font-size: 11.5px; color: #475569; margin-top: 6px; padding-top: 4px; border-top: 1px dotted #CBD5E1;">
                        Catatan: ${esc(raw.notes)}
                    </div>
                ` : ''}
            </div>

            <div class="receipt-dashes">------------------------------------</div>

            <div class="receipt-kv-row receipt-kv-strong"><span>Total Biaya</span><strong>${fmtRp(rData.total)}</strong></div>
            <div class="receipt-kv-row"><span>Metode</span><span>${esc(raw.payment_method || 'QRIS')}</span></div>
            <div class="receipt-kv-row"><span>Dibayar (${esc(rData.statusLabel)})</span><span>${fmtRp(rData.paidAmount)}</span></div>
            <div class="receipt-kv-row receipt-kv-strong"><span>Sisa di Kasir</span><strong>${fmtRp(rData.remaining)}</strong></div>

            <div class="receipt-stars">************************************</div>

            <div class="thermal-receipt-footer">
                <strong>Terima kasih telah memesan!</strong><br>
                Tunjukkan struk ini saat tiba di studio.
            </div>
        </div>
    `;
};

window.buildBookingReceiptCanvas = function(b) {
    const rData = window.buildBookingReceiptData(b);
    const raw = rData.raw;
    const fmtRp = (n) => window.formatInvoiceRupiah(n).replace(/\u00a0/g, ' ');

    const metaRows = [
        ['No. Invoice:', rData.invCode],
        ['Tanggal:', rData.issueDate],
        ['Penyewa:', raw.customer_name || 'Pelanggan Studio']
    ];
    if (raw.customer_phone) metaRows.push(['WhatsApp:', raw.customer_phone]);
    metaRows.push(['Jadwal:', rData.scheduleShort]);
    metaRows.push(['Status:', rData.statusLabel]);

    const itemRows = rData.lineRows.map(r => [r.desc, fmtRp(r.subtotal)]);
    const totalRows = [
        ['Total Biaya', fmtRp(rData.total), true],
        ['Metode', raw.payment_method || 'QRIS', false],
        [`Dibayar (${rData.statusLabel})`, fmtRp(rData.paidAmount), false],
        ['Sisa di Kasir', fmtRp(rData.remaining), true]
    ];

    const W = 720;
    const padX = 52;
    const cardX = 34;
    const cardW = W - cardX * 2;
    const toothSize = 14;
    const headerH = 112;
    const lineH = 34;
    const notesH = raw.notes ? 44 : 0;
    const bodyH = headerH
        + 36
        + (metaRows.length * lineH)
        + 42
        + (itemRows.length * lineH) + notesH
        + 42
        + (totalRows.length * lineH)
        + 46
        + 90;
    const H = bodyH + 68;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Latar luar lembut seperti kertas struk kasir
    ctx.fillStyle = '#D9E5F0';
    ctx.fillRect(0, 0, W, H);

    const topY = 34;
    const bottomY = topY + bodyH;

    // Bayangan kertas
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(cardX + 6, topY + 8, cardW, bodyH);
    ctx.restore();

    // Gambar kertas struk dengan pinggir zig-zag atas & bawah
    ctx.beginPath();
    ctx.moveTo(cardX, topY + toothSize);
    for (let x = cardX; x < cardX + cardW; x += toothSize * 2) {
        const mid = Math.min(x + toothSize, cardX + cardW);
        const end = Math.min(x + toothSize * 2, cardX + cardW);
        ctx.lineTo(mid, topY);
        ctx.lineTo(end, topY + toothSize);
    }
    ctx.lineTo(cardX + cardW, bottomY - toothSize);
    for (let x = cardX + cardW; x > cardX; x -= toothSize * 2) {
        const mid = Math.max(x - toothSize, cardX);
        const end = Math.max(x - toothSize * 2, cardX);
        ctx.lineTo(mid, bottomY);
        ctx.lineTo(end, bottomY - toothSize);
    }
    ctx.closePath();
    ctx.fillStyle = '#F7FAFC';
    ctx.fill();

    let y = topY + 54;
    ctx.fillStyle = '#1E293B';
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.fillText('STRUK BOOKING STUDIO', W / 2, y);
    y += 28;
    ctx.font = 'bold 17px "Courier New", monospace';
    ctx.fillStyle = '#475569';
    ctx.fillText('SINGGAH SANA MUSIK', W / 2, y);
    y += 22;
    ctx.font = '13px "Courier New", monospace';
    ctx.fillText('Jl. Kumudasmoro Tengah Raya No.400A', W / 2, y);

    const drawStars = (yy) => {
        ctx.fillStyle = '#64748B';
        ctx.textAlign = 'center';
        ctx.font = '15px "Courier New", monospace';
        ctx.fillText('* * * * * * * * * * * * * * * * * * * * * *', W / 2, yy);
    };
    const drawDashes = (yy) => {
        ctx.fillStyle = '#94A3B8';
        ctx.textAlign = 'center';
        ctx.font = '15px "Courier New", monospace';
        ctx.fillText('-------------------------------------------', W / 2, yy);
    };
    const drawPair = (leftTxt, rightTxt, yy, bold = false) => {
        const maxLeft = 36;
        const lText = String(leftTxt || '').length > maxLeft ? String(leftTxt).slice(0, maxLeft - 1) + '…' : String(leftTxt || '');
        ctx.font = `${bold ? 'bold ' : ''}17px "Courier New", monospace`;
        ctx.fillStyle = bold ? '#0F172A' : '#334155';
        ctx.textAlign = 'left';
        ctx.fillText(lText, cardX + padX - 14, yy);
        ctx.textAlign = 'right';
        ctx.fillText(String(rightTxt || ''), cardX + cardW - padX + 14, yy);
    };

    y += 32;
    drawStars(y);
    y += 34;

    metaRows.forEach(([k, v]) => {
        drawPair(k, v, y, k === 'No. Invoice:' || k === 'Status:');
        y += lineH;
    });

    y += 6;
    drawDashes(y);
    y += 32;

    itemRows.forEach(([desc, price]) => {
        drawPair(desc, price, y, false);
        y += lineH;
    });

    if (raw.notes) {
        ctx.font = '14px "Courier New", monospace';
        ctx.fillStyle = '#475569';
        ctx.textAlign = 'left';
        ctx.fillText(`Catatan: ${String(raw.notes).slice(0, 48)}`, cardX + padX - 14, y + 6);
        y += 36;
    }

    y += 6;
    drawDashes(y);
    y += 34;

    totalRows.forEach(([k, v, isBold]) => {
        drawPair(k, v, y, isBold);
        y += lineH;
    });

    y += 10;
    drawStars(y);
    y += 36;

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 17px "Courier New", monospace';
    ctx.fillText('Terima kasih telah memesan!', W / 2, y);
    y += 22;
    ctx.font = '13.5px "Courier New", monospace';
    ctx.fillStyle = '#475569';
    ctx.fillText('Tunjukkan struk ini saat tiba di studio.', W / 2, y);

    return { canvas, rData };
};

window.buildBookingReceiptPngBlob = function(b) {
    return new Promise((resolve) => {
        const built = window.buildBookingReceiptCanvas(b);
        if (!built || !built.canvas) {
            resolve(null);
            return;
        }
        if (built.canvas.toBlob) {
            built.canvas.toBlob((blob) => resolve(blob), 'image/png');
        } else {
            resolve(null);
        }
    });
};

window.copyBookingReceiptImage = async function(b) {
    if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
        return false;
    }
    try {
        const blob = await window.buildBookingReceiptPngBlob(b);
        if (!blob) return false;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return true;
    } catch (e) {
        return false;
    }
};

window.downloadBookingReceiptPng = function(b) {
    const built = window.buildBookingReceiptCanvas(b);
    if (!built || !built.canvas) return;
    const { canvas, rData } = built;

    const safeFile = String(rData.invCode || 'Booking').replace(/[^a-zA-Z0-9_-]/g, '_');
    const triggerDownload = (href) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = `Struk_${safeFile}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    if (canvas.toBlob) {
        canvas.toBlob((blob) => {
            if (!blob) {
                triggerDownload(canvas.toDataURL('image/png'));
                return;
            }
            const url = URL.createObjectURL(blob);
            triggerDownload(url);
            setTimeout(() => URL.revokeObjectURL(url), 4000);
        }, 'image/png');
    } else {
        triggerDownload(canvas.toDataURL('image/png'));
    }
};

// Pure-JS Thermal Cash Receipt PDF 1.4 Generator (Zero External Dependency)
window.buildBookingReceiptPdfBlob = function(b) {
    const fmtRp = window.formatInvoiceRupiah;
    const rData = window.buildBookingReceiptData(b);
    const raw = rData.raw;

    const toAscii = (str) => String(str || '')
        .replace(/[^\x20-\x7E]/g, (ch) => (ch === '\u2022' || ch === '\u00b7' ? '-' : ' '))
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');

    const safeStr = (str, maxLen = 46) => {
        const s = String(str || '').replace(/[^\x20-\x7E]/g, ' ').trim();
        return s.length > maxLen ? s.slice(0, maxLen - 3) + '...' : s;
    };

    const COLS = 44;
    const padPair = (left, right) => {
        const l = String(left || '').replace(/[^\x20-\x7E]/g, ' ');
        const r = String(right || '').replace(/[^\x20-\x7E]/g, ' ');
        const maxL = Math.max(8, COLS - r.length - 1);
        const lTrim = l.length > maxL ? l.slice(0, maxL - 2) + '..' : l;
        const spaces = Math.max(1, COLS - lTrim.length - r.length);
        return lTrim + ' '.repeat(spaces) + r;
    };

    const metaRows = [
        ['No. Invoice:', rData.invCode],
        ['Tanggal Terbit:', rData.issueDate],
        ['Penyewa:', safeStr(raw.customer_name || 'Pelanggan Studio', 26)],
        ...(raw.customer_phone ? [['WhatsApp:', safeStr(raw.customer_phone, 24)]] : []),
        ['Jadwal Sesi:', safeStr(rData.scheduleShort, 26)],
        ['Metode Bayar:', safeStr(raw.payment_method || 'QRIS', 24)],
        ['Status Bayar:', rData.statusLabel]
    ];

    const lines = [];
    lines.push({ font: 'F2', size: 13, align: 'center', text: 'STRUK BOOKING STUDIO', gap: 16 });
    lines.push({ font: 'F2', size: 10, align: 'center', text: 'SINGGAH SANA MUSIK', gap: 13 });
    lines.push({ font: 'F1', size: 8, align: 'center', text: 'Jl. Kumudasmoro Tengah Raya No.400A', gap: 11 });
    lines.push({ font: 'F1', size: 8, align: 'center', text: '+62 812-2675-9891', gap: 15 });
    lines.push({ font: 'F1', size: 9.5, align: 'left', text: '*'.repeat(COLS), gap: 15 });

    metaRows.forEach(([k, v]) => {
        const isBold = k === 'No. Invoice:' || k === 'Status Bayar:';
        lines.push({ font: isBold ? 'F2' : 'F1', size: 9, align: 'left', text: padPair(k, v), gap: 14 });
    });

    lines.push({ font: 'F1', size: 9.5, align: 'left', text: '-'.repeat(COLS), gap: 14 });

    rData.lineRows.forEach((row) => {
        lines.push({ font: 'F1', size: 9, align: 'left', text: padPair(row.desc, fmtRp(row.subtotal)), gap: 14 });
    });

    if (raw.notes) {
        lines.push({ font: 'F1', size: 8.5, align: 'left', text: 'Catatan: ' + safeStr(raw.notes, 34), gap: 14 });
    }

    lines.push({ font: 'F1', size: 9.5, align: 'left', text: '-'.repeat(COLS), gap: 15 });
    lines.push({ font: 'F2', size: 10, align: 'left', text: padPair('Total Biaya', fmtRp(rData.total)), gap: 15 });
    lines.push({ font: 'F1', size: 9, align: 'left', text: padPair('Sudah Dibayar', fmtRp(rData.paidAmount)), gap: 14 });
    lines.push({ font: 'F2', size: 9, align: 'left', text: padPair('Sisa di Kasir', fmtRp(rData.remaining)), gap: 16 });

    lines.push({ font: 'F1', size: 9.5, align: 'left', text: '*'.repeat(COLS), gap: 16 });
    lines.push({ font: 'F2', size: 9.5, align: 'center', text: 'Terima kasih telah memesan!', gap: 13 });
    lines.push({ font: 'F1', size: 8, align: 'center', text: 'Tunjukkan struk PDF ini saat tiba di studio.', gap: 12 });

    const pageW = 300;
    const contentHeight = lines.reduce((sum, item) => sum + item.gap, 0);
    const padTop = 36;
    const padBottom = 28;
    const pageH = Math.max(420, padTop + contentHeight + padBottom);
    const marginX = 20;
    const tooth = 6;

    const ops = [];
    // Background thermal paper (#F7FAFC) with zig-zag top & bottom edges
    ops.push('0.969 0.980 0.988 rg');
    ops.push(`0 ${(pageH - tooth).toFixed(2)} m`);
    for (let x = 0; x < pageW; x += tooth * 2) {
        const mid = Math.min(x + tooth, pageW);
        const end = Math.min(x + tooth * 2, pageW);
        ops.push(`${mid.toFixed(2)} ${pageH.toFixed(2)} l`);
        ops.push(`${end.toFixed(2)} ${(pageH - tooth).toFixed(2)} l`);
    }
    ops.push(`${pageW.toFixed(2)} ${tooth.toFixed(2)} l`);
    for (let x = pageW; x > 0; x -= tooth * 2) {
        const mid = Math.max(x - tooth, 0);
        const end = Math.max(x - tooth * 2, 0);
        ops.push(`${mid.toFixed(2)} 0.00 l`);
        ops.push(`${end.toFixed(2)} ${tooth.toFixed(2)} l`);
    }
    ops.push('h f');

    // Text blocks
    ops.push('0.09 0.13 0.21 rg');
    let curY = pageH - padTop;
    lines.forEach((line) => {
        const charW = line.size * 0.6;
        const textW = line.text.length * charW;
        const drawX = line.align === 'center'
            ? Math.max(marginX, (pageW - textW) / 2)
            : marginX;
        ops.push(`BT /${line.font} ${line.size} Tf ${drawX.toFixed(2)} ${curY.toFixed(2)} Td (${toAscii(line.text)}) Tj ET`);
        curY -= line.gap;
    });

    const streamStr = ops.join('\n');
    const objs = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
        '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n',
        `6 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream\nendobj\n`
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objs.forEach((obj) => {
        offsets.push(pdf.length);
        pdf += obj;
    });
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i++) {
        pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) {
        bytes[i] = pdf.charCodeAt(i) & 0xFF;
    }
    return new Blob([bytes], { type: 'application/pdf' });
};

window.getBookingReceiptPdfFilename = function(b) {
    const rData = window.buildBookingReceiptData(b);
    const safeFile = String(rData.invCode || 'Booking').replace(/[^a-zA-Z0-9_-]/g, '_');
    return `Struk_${safeFile}.pdf`;
};

window.downloadBookingReceiptPdf = function(b) {
    const blob = window.buildBookingReceiptPdfBlob(b);
    const fileName = window.getBookingReceiptPdfFilename(b);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return fileName;
};

window.shareBookingReceiptPdf = async function(b, waUrl) {
    const blob = window.buildBookingReceiptPdfBlob(b);
    const fileName = window.getBookingReceiptPdfFilename(b);
    const rData = window.buildBookingReceiptData(b);

    if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.canShare) {
        try {
            const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
            if (navigator.canShare({ files: [pdfFile] })) {
                await navigator.share({
                    title: `Struk Booking ${rData.invCode}`,
                    text: `Konfirmasi Booking Singgah Sana Musik (${rData.invCode})`,
                    files: [pdfFile]
                });
                return { sharedNative: true, fileName };
            }
        } catch (err) {
            if (err && err.name === 'AbortError') {
                return { sharedNative: false, aborted: true, fileName };
            }
        }
    }

    // Fallback Desktop / non-WebShare: unduh PDF otomatis lalu buka WhatsApp
    window.downloadBookingReceiptPdf(b);
    if (waUrl) {
        window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
    return { sharedNative: false, fileName };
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
        const esc = window.escapeHtml || (s => String(s || ''));
        const nameEl = document.getElementById('adminGreetingName');
        if (nameEl && user.nama) nameEl.textContent = user.nama;

        // Render Avatar Foto Profil atau Inisial, dan izinkan klik untuk upload/ubah foto masing-masing admin
        const avatarEl = document.getElementById('adminAvatarInitial');
        if (avatarEl && user.nama) {
            const initials = user.nama.trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
            avatarEl.style.position = 'relative';
            avatarEl.style.overflow = 'hidden';
            avatarEl.style.cursor = 'pointer';
            avatarEl.style.flexShrink = '0';
            avatarEl.title = 'Klik untuk mengatur foto profil Anda';

            if (user.avatar_url) {
                avatarEl.innerHTML = `<img src="${esc(user.avatar_url)}" alt="${esc(user.nama)}" style="width: 100%; height: 100%; object-fit: cover; display: block;">`;
            } else {
                avatarEl.textContent = initials || 'AD';
            }

            if (!avatarEl.dataset.avatarBound) {
                avatarEl.dataset.avatarBound = '1';
                avatarEl.addEventListener('click', () => this.openAdminAvatarModal());
            }
        }

        // Badge Peran Hak Akses di Sidebar Footer + tombol cepat Ubah Foto
        const roleEl = document.getElementById('adminRoleBadge');
        const roleName = user.admin_role || ((user.id === 1 || user.email === 'admin@singgahsana.com') ? 'Super Admin' : 'Admin Operasional');
        if (roleEl) {
            roleEl.innerHTML = `
                <span style="width: 5px; height: 5px; border-radius: 50%; background: #10B981; display: inline-block;"></span>
                ${esc(roleName)}
            `;
            const footerParent = roleEl.parentElement;
            if (footerParent && !footerParent.querySelector('.admin-edit-avatar-link')) {
                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'admin-edit-avatar-link';
                editBtn.style.cssText = 'margin-top:4px;background:none;border:none;padding:0;color:#94A3B8;font-size:11px;font-weight:600;display:inline-flex;align-items:center;gap:4px;cursor:pointer;text-decoration:none;';
                editBtn.innerHTML = `${window.SsmIcons.camera(11)} <span>Foto Profil</span>`;
                editBtn.addEventListener('click', () => this.openAdminAvatarModal());
                footerParent.appendChild(editBtn);
            }
        }

        // HAK AKSES KHUSUS: Admin Operasional (Kasir) hanya mengakses Dashboard s/d Keuangan (Cetak)
        const isOperasional = roleName === 'Admin Operasional' || roleName.toLowerCase().includes('operasional');
        const navAdmins = document.getElementById('navItemAdmins');
        const navCustomers = document.getElementById('navItemCustomers');
        if (navAdmins) navAdmins.style.display = isOperasional ? 'none' : '';
        if (navCustomers) navCustomers.style.display = isOperasional ? 'none' : '';

        if (isOperasional && typeof window !== 'undefined' && window.location) {
            const path = String(window.location.pathname || '').toLowerCase();
            if (path.endsWith('/admin/admins.html') || path.endsWith('/admin/customers.html')) {
                window.location.replace('index.html');
            }
        }
    },

    isSuperAdmin(user = null) {
        const u = user || this.currentUser;
        if (!u || u.role !== 'admin') return false;
        if (Number(u.id) === 1 || String(u.email || '').toLowerCase() === 'admin@singgahsana.com') return true;
        const roleName = String(u.admin_role || '');
        if (!roleName) return false;
        return roleName === 'Super Admin' && !roleName.toLowerCase().includes('operasional');
    },

    // Modal Global Upload Foto Profil untuk Semua Akun Admin
    ensureAdminAvatarModal() {
        let modal = document.getElementById('ssmAdminAvatarModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'ssmAdminAvatarModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-card" style="max-width: 460px;">
                <div class="modal-header" style="padding: 18px 22px;">
                    <div style="min-width: 0;">
                        <h3 style="margin: 0; font-size: 16.5px; color: var(--text-dark); display: flex; align-items: center; gap: 8px;">
                            ${window.SsmIcons.camera(17)} <span>Foto Profil Admin</span>
                        </h3>
                        <p id="ssmAvatarModalSubtitle" style="margin: 3px 0 0 0; font-size: 12px; color: var(--text-muted);">Atur foto profil akun administrator</p>
                    </div>
                    <button type="button" id="ssmAvatarCloseBtn" aria-label="Tutup modal foto profil" style="border: 1px solid var(--border-color); background: var(--bg-subtle); color: var(--text-dark); border-radius: 8px; width: 32px; height: 32px; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">${window.SsmIcons.x(15)}</button>
                </div>

                <div class="modal-body" style="padding: 20px 22px;">
                    <div style="display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 18px 16px; background: var(--bg-subtle); border: 1px solid var(--border-color); border-radius: 12px;">
                        <div id="ssmAvatarPreviewCircle" style="width: 116px; height: 116px; border-radius: 50%; background: #E8226C; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 32px; overflow: hidden; border: 3px solid #E8226C; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22); flex-shrink: 0;">AD</div>
                        <label style="display: inline-flex; align-items: center; gap: 7px; padding: 9px 16px; border-radius: 9px; background: var(--bg-card); border: 1px solid var(--border-color); color: var(--text-dark); font-size: 12.5px; font-weight: 700; cursor: pointer;">
                            ${window.SsmIcons.camera(14)} <span>Pilih Foto (JPG / PNG / WEBP)</span>
                            <input type="file" id="ssmAvatarFileInput" accept="image/jpeg,image/png,image/webp,image/gif" style="display: none;">
                        </label>

                        <div id="ssmAvatarCropControls" style="display: none; width: 100%; border-top: 1px dashed var(--border-color); padding-top: 12px; margin-top: 2px;">
                            <div style="display: grid; grid-template-columns: 1fr; gap: 10px; font-size: 12px; color: var(--text-muted);">
                                <label style="display: flex; flex-direction: column; gap: 4px;">
                                    <div style="display: flex; justify-content: space-between;"><span>Zoom Foto</span><strong id="ssmAvatarZoomVal" style="color: var(--text-dark);">1.0x</strong></div>
                                    <input type="range" id="ssmAvatarZoomRange" min="1" max="2.4" step="0.05" value="1" style="width: 100%; accent-color: #E8226C; cursor: pointer;">
                                </label>
                                <label style="display: flex; flex-direction: column; gap: 4px;">
                                    <div style="display: flex; justify-content: space-between;"><span>Geser Atas / Bawah</span><strong id="ssmAvatarPosYVal" style="color: var(--text-dark);">Atas</strong></div>
                                    <input type="range" id="ssmAvatarPosYRange" min="-100" max="100" step="2" value="-35" style="width: 100%; accent-color: #E8226C; cursor: pointer;">
                                </label>
                                <label style="display: flex; flex-direction: column; gap: 4px;">
                                    <div style="display: flex; justify-content: space-between;"><span>Geser Kiri / Kanan</span><strong id="ssmAvatarPosXVal" style="color: var(--text-dark);">Tengah</strong></div>
                                    <input type="range" id="ssmAvatarPosXRange" min="-100" max="100" step="2" value="0" style="width: 100%; accent-color: #E8226C; cursor: pointer;">
                                </label>
                            </div>
                        </div>

                        <small style="font-size: 11px; color: var(--text-muted); text-align: center; line-height: 1.4;">Sesuaikan zoom &amp; posisi agar wajah tidak terpotong (otomatis disimpan 256&times;256 px).</small>
                    </div>
                </div>

                <div class="modal-footer" style="padding: 14px 22px; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <button type="button" id="ssmAvatarDeleteBtn" style="border: 1px solid rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.1); color: #ef4444; border-radius: 9px; padding: 8px 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 5px;">
                        ${window.SsmIcons.trash(13)} <span>Hapus Foto</span>
                    </button>
                    <div style="display: flex; gap: 8px; margin-left: auto;">
                        <button type="button" id="ssmAvatarCancelBtn" class="btn btn-outline btn-sm">Batal</button>
                        <button type="button" id="ssmAvatarSaveBtn" class="btn btn-sm" style="background: #E8226C; color: #fff;" disabled>Simpan Foto</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('active'); });
        modal.querySelector('#ssmAvatarCloseBtn').addEventListener('click', () => modal.classList.remove('active'));
        modal.querySelector('#ssmAvatarCancelBtn').addEventListener('click', () => modal.classList.remove('active'));
        modal.querySelector('#ssmAvatarFileInput').addEventListener('change', (e) => this.handleAvatarFilePick(e));
        modal.querySelector('#ssmAvatarZoomRange').addEventListener('input', () => this.renderCroppedAvatarPreview());
        modal.querySelector('#ssmAvatarPosYRange').addEventListener('input', () => this.renderCroppedAvatarPreview());
        modal.querySelector('#ssmAvatarPosXRange').addEventListener('input', () => this.renderCroppedAvatarPreview());
        modal.querySelector('#ssmAvatarSaveBtn').addEventListener('click', () => this.savePickedAvatar());
        modal.querySelector('#ssmAvatarDeleteBtn').addEventListener('click', () => this.deleteCurrentAvatar());
        return modal;
    },

    _avatarModalTarget: null,
    _avatarPendingDataUrl: '',
    _avatarSourceImage: null,

    openAdminAvatarModal(targetUserId = null, targetUserName = null, currentAvatarUrl = null) {
        const self = this.currentUser || {};
        const uid = targetUserId || self.id;
        const uname = targetUserName || self.nama || 'Admin';
        const curUrl = currentAvatarUrl !== null ? currentAvatarUrl : (Number(uid) === Number(self.id) ? (self.avatar_url || '') : '');

        this._avatarModalTarget = { id: uid, nama: uname, avatar_url: curUrl };
        this._avatarPendingDataUrl = '';
        this._avatarSourceImage = null;

        const modal = this.ensureAdminAvatarModal();
        const esc = window.escapeHtml || (s => String(s || ''));
        modal.querySelector('#ssmAvatarModalSubtitle').textContent = `Akun: ${uname}`;

        const preview = modal.querySelector('#ssmAvatarPreviewCircle');
        if (curUrl) {
            preview.innerHTML = `<img src="${esc(curUrl)}" alt="${esc(uname)}" style="width:100%;height:100%;object-fit:cover;display:block;">`;
        } else {
            const initials = uname.trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'AD';
            preview.textContent = initials;
        }

        const fileInput = modal.querySelector('#ssmAvatarFileInput');
        if (fileInput) fileInput.value = '';
        const cropControls = modal.querySelector('#ssmAvatarCropControls');
        if (cropControls) cropControls.style.display = 'none';
        modal.querySelector('#ssmAvatarSaveBtn').disabled = true;
        modal.querySelector('#ssmAvatarDeleteBtn').style.display = curUrl ? 'inline-flex' : 'none';
        modal.classList.add('active');
    },

    handleAvatarFilePick(e) {
        const file = e.target && e.target.files ? e.target.files[0] : null;
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                this._avatarSourceImage = img;
                const modal = document.getElementById('ssmAdminAvatarModal');
                if (modal) {
                    const zoomInp = modal.querySelector('#ssmAvatarZoomRange');
                    const yInp = modal.querySelector('#ssmAvatarPosYRange');
                    const xInp = modal.querySelector('#ssmAvatarPosXRange');
                    if (zoomInp) zoomInp.value = '1';
                    // Bias ke atas (-40%) untuk foto portrait agar kepala tidak terpotong
                    if (yInp) yInp.value = img.height > img.width ? '-45' : '0';
                    if (xInp) xInp.value = '0';
                    const cropControls = modal.querySelector('#ssmAvatarCropControls');
                    if (cropControls) cropControls.style.display = 'block';
                }
                this.renderCroppedAvatarPreview();
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    },

    renderCroppedAvatarPreview() {
        const img = this._avatarSourceImage;
        const modal = document.getElementById('ssmAdminAvatarModal');
        if (!img || !modal) return;

        const zoom = Math.max(1, parseFloat(modal.querySelector('#ssmAvatarZoomRange')?.value || '1'));
        const posY = parseFloat(modal.querySelector('#ssmAvatarPosYRange')?.value || '0');
        const posX = parseFloat(modal.querySelector('#ssmAvatarPosXRange')?.value || '0');

        const zoomLabel = modal.querySelector('#ssmAvatarZoomVal');
        const yLabel = modal.querySelector('#ssmAvatarPosYVal');
        const xLabel = modal.querySelector('#ssmAvatarPosXVal');
        if (zoomLabel) zoomLabel.textContent = `${zoom.toFixed(2).replace(/\.00$/, '.0')}x`;
        if (yLabel) yLabel.textContent = posY < -10 ? 'Atas' : (posY > 10 ? 'Bawah' : 'Tengah');
        if (xLabel) xLabel.textContent = posX < -10 ? 'Kiri' : (posX > 10 ? 'Kanan' : 'Tengah');

        const SIZE = 256;
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, SIZE, SIZE);

        const baseScale = Math.max(SIZE / img.width, SIZE / img.height);
        const drawW = img.width * baseScale * zoom;
        const drawH = img.height * baseScale * zoom;
        const overflowX = Math.max(0, drawW - SIZE);
        const overflowY = Math.max(0, drawH - SIZE);
        const dx = (SIZE - drawW) / 2 - (posX / 100) * (overflowX / 2);
        const dy = (SIZE - drawH) / 2 - (posY / 100) * (overflowY / 2);

        ctx.drawImage(img, dx, dy, drawW, drawH);
        const compressed = canvas.toDataURL('image/jpeg', 0.90);
        this._avatarPendingDataUrl = compressed;

        modal.querySelector('#ssmAvatarPreviewCircle').innerHTML = `<img src="${compressed}" alt="Preview" style="width:100%;height:100%;object-fit:cover;display:block;">`;
        modal.querySelector('#ssmAvatarSaveBtn').disabled = false;
    },

    async savePickedAvatar() {
        if (!this._avatarPendingDataUrl || !this._avatarModalTarget) return;
        const modal = document.getElementById('ssmAdminAvatarModal');
        const saveBtn = modal ? modal.querySelector('#ssmAvatarSaveBtn') : null;
        if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Menyimpan...'; }

        try {
            const url = window.resolveApi ? window.resolveApi('api/auth.php?action=upload_avatar') : '../api/auth.php?action=upload_avatar';
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...this.getAuthHeaders() },
                body: JSON.stringify({
                    user_id: this._avatarModalTarget.id,
                    avatar_data: this._avatarPendingDataUrl
                })
            });
            const json = await res.json();
            if (json.status === 'success') {
                if (this.currentUser && Number(this.currentUser.id) === Number(this._avatarModalTarget.id)) {
                    this.currentUser.avatar_url = json.avatar_url;
                    localStorage.setItem('ssm_user', JSON.stringify(this.currentUser));
                    this.applyAdminUI(this.currentUser);
                    this.updateUI();
                }
                if (window.SsmCache) SsmCache.remove('admins_list');
                if (window.AdminsApp && typeof AdminsApp.loadAdmins === 'function') {
                    await AdminsApp.loadAdmins(true);
                }
                if (modal) modal.classList.remove('active');
            } else {
                alert(json.message || 'Gagal mengunggah foto profil.');
            }
        } catch (err) {
            alert('Terjadi kesalahan koneksi saat menyimpan foto.');
        } finally {
            if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Simpan Foto'; }
        }
    },

    async deleteCurrentAvatar() {
        if (!this._avatarModalTarget) return;
        if (!confirm('Hapus foto profil akun ini dan kembali ke inisial?')) return;
        const modal = document.getElementById('ssmAdminAvatarModal');
        try {
            const url = window.resolveApi ? window.resolveApi('api/auth.php?action=delete_avatar') : '../api/auth.php?action=delete_avatar';
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...this.getAuthHeaders() },
                body: JSON.stringify({ user_id: this._avatarModalTarget.id })
            });
            const json = await res.json();
            if (json.status === 'success') {
                if (this.currentUser && Number(this.currentUser.id) === Number(this._avatarModalTarget.id)) {
                    this.currentUser.avatar_url = '';
                    localStorage.setItem('ssm_user', JSON.stringify(this.currentUser));
                    this.applyAdminUI(this.currentUser);
                    this.updateUI();
                }
                if (window.SsmCache) SsmCache.remove('admins_list');
                if (window.AdminsApp && typeof AdminsApp.loadAdmins === 'function') {
                    await AdminsApp.loadAdmins(true);
                }
                if (modal) modal.classList.remove('active');
            } else {
                alert(json.message || 'Gagal menghapus foto.');
            }
        } catch (err) {
            alert('Gagal menghubungi server saat menghapus foto.');
        }
    },

    // Update elemen UI navigasi berdasarkan status login
    updateUI() {
        const userBadge = document.getElementById('userNavBadge');
        if (!userBadge) return;

        const esc = window.escapeHtml || (s => String(s || ''));
        if (this.currentUser) {
            const avatarThumb = this.currentUser.avatar_url
                ? `<img src="${esc(this.currentUser.avatar_url)}" alt="${esc(this.currentUser.nama)}" style="width:26px;height:26px;border-radius:50%;object-fit:cover;border:1.5px solid var(--primary);flex-shrink:0;">`
                : `<span style="width:26px;height:26px;border-radius:50%;background:var(--primary-soft);color:var(--primary);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${window.SsmIcons.user(13)}</span>`;
            userBadge.innerHTML = `
                <div class="nav-user-actions">
                    <span class="nav-greeting-text" title="${esc(this.currentUser.nama)}">
                        ${avatarThumb}
                        <span class="nav-greeting-label">Halo, <strong>${esc(this.currentUser.nama)}</strong></span>
                    </span>
                    ${this.currentUser.role === 'admin' ? '<a href="admin/index.html" class="btn btn-sm btn-primary" style="white-space: nowrap; background: #E8226C; color: #FFFFFF; flex-shrink: 0;"><span class="hide-xs">Dashboard </span>Admin</a>' : ''}
                    <button onclick="Auth.logout()" class="btn btn-sm btn-outline" style="color: #ef4444; border-color: #fca5a5; white-space: nowrap; flex-shrink: 0;">Keluar</button>
                </div>
            `;
        } else {
            userBadge.innerHTML = `
                <div style="display: flex; gap: 10px;">
                    <a href="login.html" class="btn btn-outline btn-sm">Masuk</a>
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
        const menuLabel = `${window.SsmIcons.menu(15)} <span>Menu</span>`;
        const closeLabel = `${window.SsmIcons.x(15)} <span>Tutup</span>`;
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'admin-mobile-toggle';
        toggleBtn.setAttribute('aria-label', 'Buka Menu Admin');
        toggleBtn.innerHTML = menuLabel;
        toggleBtn.addEventListener('click', () => {
            const isOpen = sidebar.classList.toggle('mobile-open');
            toggleBtn.innerHTML = isOpen ? closeLabel : menuLabel;
        });
        sidebarLogo.appendChild(toggleBtn);

        sidebar.querySelectorAll('.nav-item a').forEach(link => {
            link.addEventListener('click', () => {
                if (window.innerWidth <= 900) {
                    sidebar.classList.remove('mobile-open');
                    toggleBtn.innerHTML = menuLabel;
                }
            });
        });

        window.addEventListener('resize', () => {
            if (window.innerWidth > 900 && sidebar.classList.contains('mobile-open')) {
                sidebar.classList.remove('mobile-open');
                toggleBtn.innerHTML = menuLabel;
            }
        });
    }

    // Inject Mobile Scroll Hint pada seluruh tabel admin agar rapi dan mudah digeser di HP
    document.querySelectorAll('div[style*="overflow-x: auto"]').forEach(wrapper => {
        if (wrapper.classList.contains('table-wrap-bookings')) return;
        if (wrapper.querySelector('table') && (!wrapper.previousElementSibling || !wrapper.previousElementSibling.classList.contains('mobile-scroll-hint'))) {
            const hint = document.createElement('div');
            hint.className = 'mobile-scroll-hint';
            hint.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${window.SsmIcons.arrowLeftRight(13)} <span>Geser tabel ke kiri / kanan untuk melihat semua kolom</span></span>`;
            wrapper.parentNode.insertBefore(hint, wrapper);
        }
    });
});