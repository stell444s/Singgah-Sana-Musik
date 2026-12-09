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

window.renderBookingInvoiceHtml = function(b) {
    const esc = window.escapeHtml;
    const fmtRp = window.formatInvoiceRupiah;
    const rData = window.buildBookingReceiptData(b);
    const raw = rData.raw;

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
                <div class="inv-doc-number">${esc(rData.invCode)}</div>
            </div>
        </div>

        <div class="inv-meta-grid">
            <div>
                <div class="inv-meta-label">Tanggal Terbit</div>
                <div class="inv-meta-val">${esc(rData.issueDate)}</div>
            </div>
            <div>
                <div class="inv-meta-label">Jadwal Sesi</div>
                <div class="inv-meta-val">${esc(rData.sessionDate)}</div>
            </div>
            <div>
                <div class="inv-meta-label">Status</div>
                <div class="inv-meta-val ${rData.statusClass}">${esc(rData.statusLabel)}</div>
            </div>
        </div>

        <div class="inv-recipient-box">
            <div class="inv-meta-label">Ditagihkan Kepada</div>
            <div class="inv-recipient-name">${esc(raw.customer_name || 'Pelanggan Studio')}</div>
            <div class="inv-recipient-sub">
                WhatsApp: ${esc(raw.customer_phone || '-')}
                ${raw.notes ? ` &bull; Catatan: ${esc(raw.notes)}` : ''}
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
                    ${rData.lineRows.map(r => `
                        <tr>
                            <td style="font-weight: 600;">${esc(r.fullDesc)}</td>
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
                <span style="font-family: monospace; font-weight: 600;">${fmtRp(rData.total)}</span>
            </div>
            ${rData.paidAmount > 0 ? `
                <div class="inv-total-row" style="color: #059669;">
                    <span>Pembayaran Diterima (${esc(rData.statusLabel)})</span>
                    <span style="font-family: monospace; font-weight: 700;">- ${fmtRp(rData.paidAmount)}</span>
                </div>
            ` : ''}
            <div class="inv-total-row" style="color: ${rData.remaining > 0 ? '#B91C1C' : '#6E634D'};">
                <span>Sisa Tagihan di Kasir Studio</span>
                <span style="font-family: monospace; font-weight: 700;">${fmtRp(rData.remaining)}</span>
            </div>

            <div class="inv-grand-divider"></div>

            <div class="inv-grand-row">
                <div class="inv-grand-label">${rData.remaining > 0 ? 'Sisa Yang Harus Dibayar' : 'Total Tagihan'}</div>
                <div class="inv-grand-amount">${fmtRp(rData.remaining > 0 ? rData.remaining : rData.total)}</div>
            </div>
        </div>

        <div class="inv-footer-note">
            <strong>Informasi Pembayaran</strong><br>
            Metode Dipilih: ${esc(raw.payment_method || 'QRIS')} &bull; QRIS / Transfer Bank Studio &bull; a.n. Singgah Sana Musik<br>
            Mohon cantumkan nomor invoice <strong>${esc(rData.invCode)}</strong> sebagai keterangan transfer atau konfirmasi WhatsApp.
        </div>
    `;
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