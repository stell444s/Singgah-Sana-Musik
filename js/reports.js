/**
 * ========================================================
 * REPORTS CONTROLLER - SINGGAH SANA MUSIK
 * Laporan Keuangan, Buku Kas, Ekspor CSV & Cetak Resmi
 * ========================================================
 */

const ReportsApp = {
    ledgerRows: [],

    async init() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
        }
        await Promise.all([
            this.loadSummary(),
            this.loadLedger()
        ]);
        this.bindEvents();
    },

    formatRupiah(num) {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(num || 0);
    },

    // 1. RINGKASAN METRIK KEUANGAN (Dengan Instant Cache)
    async loadSummary() {
        const applySummary = (d) => {
            if (!d) return;
            const elKas = document.getElementById('repTotalKas');
            const elPiutang = document.getElementById('repTotalPiutang');
            const elCount = document.getElementById('repTotalTransaksi');
            const elHours = document.getElementById('repTotalHours');

            if (elKas) elKas.textContent = this.formatRupiah(d.kas_masuk);
            if (elPiutang) elPiutang.textContent = this.formatRupiah(d.piutang);
            if (elCount) elCount.textContent = `${d.total_transaksi} Sesi Sewa`;
            if (elHours) elHours.textContent = `${d.total_jam} Jam`;
        };

        const cached = window.SsmCache ? SsmCache.get('rep_summary') : null;
        if (cached) applySummary(cached);

        try {
            const url = window.resolveApi ? window.resolveApi('api/reports.php?action=summary') : '../api/reports.php?action=summary';
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.set('rep_summary', result.data);
                applySummary(result.data);
            }
        } catch (e) {
            console.error('Gagal memuat ringkasan laporan:', e);
        }
    },

    // 2. TABEL BUKU KAS PENERIMAAN SEWA
    async loadLedger() {
        const tbody = document.getElementById('ledgerTableBody');
        const tfoot = document.getElementById('ledgerTableFoot');
        if (!tbody) return;

        const startDate = document.getElementById('filterStartDate')?.value || '';
        const endDate = document.getElementById('filterEndDate')?.value || '';
        const paymentStatus = document.getElementById('filterPaymentStatus')?.value || 'all';
        const cacheKey = `rep_ledger_${paymentStatus}_${startDate}_${endDate}`;

        const renderLedger = (rows) => {
            this.ledgerRows = rows || [];

            if (this.ledgerRows.length === 0) {
                tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 30px;">Tidak ada data penerimaan sewa pada periode ini.</td></tr>';
                if (tfoot) tfoot.innerHTML = '';
                return;
            }

            const esc = window.escapeHtml || (s => String(s || ''));
            let sumTotal = 0;
            let sumMasuk = 0;
            let sumSisa = 0;

            tbody.innerHTML = this.ledgerRows.map((r, idx) => {
                sumTotal += parseFloat(r.total_price) || 0;
                sumMasuk += parseFloat(r.uang_masuk) || 0;
                sumSisa += parseFloat(r.sisa_tagihan) || 0;

                return `
                    <tr>
                        <td style="color: var(--text-muted); font-size: 12px;">${idx + 1}</td>
                        <td>
                            <strong>${esc(r.invoice_code)}</strong><br>
                            <small style="color: var(--text-muted);">${esc(r.booking_date)} (${esc(r.start_time)} WIB)</small><br>
                            <button type="button" onclick="ReportsApp.openSingleInvoice(${idx})" class="no-print" style="margin-top: 5px; padding: 2px 8px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-subtle); color: var(--primary); font-size: 11px; font-weight: 700; cursor: pointer;">
                                Lihat Invoice
                            </button>
                        </td>
                        <td>
                            <strong>${esc(r.customer_name)}</strong><br>
                            <small style="color: var(--text-muted);">${esc(r.customer_phone)}</small>
                        </td>
                        <td>${esc(r.item_name)}</td>
                        <td style="text-align: right; font-family: monospace;">${this.formatRupiah(r.total_price)}</td>
                        <td style="text-align: right; font-family: monospace; color: var(--primary); font-weight: 700;">
                            ${this.formatRupiah(r.uang_masuk)}
                        </td>
                        <td style="text-align: right; font-family: monospace; color: ${r.sisa_tagihan > 0 ? '#ef4444' : 'var(--text-muted)'};">
                            ${this.formatRupiah(r.sisa_tagihan)}
                        </td>
                        <td>
                            <span class="badge ${r.payment_status === 'Lunas' ? 'badge-lunas' : (r.payment_status === 'DP' ? 'badge-dp' : 'badge-belum')}">
                                ${esc(r.payment_status)}
                            </span>
                        </td>
                    </tr>
                `;
            }).join('');

            if (tfoot) {
                tfoot.innerHTML = `
                    <tr style="background: var(--bg-subtle); font-weight: 800; border-top: 2px solid var(--border-color);">
                        <td colspan="4" style="padding: 14px; text-align: right;">TOTAL:</td>
                        <td style="padding: 14px; text-align: right; font-family: monospace;">${this.formatRupiah(sumTotal)}</td>
                        <td style="padding: 14px; text-align: right; font-family: monospace; color: var(--primary);">${this.formatRupiah(sumMasuk)}</td>
                        <td style="padding: 14px; text-align: right; font-family: monospace; color: #ef4444;">${this.formatRupiah(sumSisa)}</td>
                        <td></td>
                    </tr>
                `;
            }
        };

        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;
        if (cached) {
            renderLedger(cached);
        } else {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 20px;">Memuat data buku kas...</td></tr>';
        }

        let endpoint = `api/reports.php?action=ledger&payment_status=${paymentStatus}`;
        if (startDate && endDate) endpoint += `&start_date=${startDate}&end_date=${endDate}`;

        try {
            const url = window.resolveApi ? window.resolveApi(endpoint) : `../${endpoint}`;
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.set(cacheKey, result.data || []);
                renderLedger(result.data || []);
            }
        } catch (e) {
            if (!cached) {
                tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #ef4444;">Gagal memuat buku kas dari database.</td></tr>';
            }
        }
    },

    bindEvents() {
        const btnFilter = document.getElementById('btnApplyFilter');
        if (btnFilter) {
            btnFilter.addEventListener('click', () => this.loadLedger());
        }

        const btnExport = document.getElementById('btnExportCSV');
        if (btnExport) {
            btnExport.addEventListener('click', () => this.exportCSV());
        }

        const btnPrint = document.getElementById('btnPrintReport');
        if (btnPrint) {
            btnPrint.addEventListener('click', () => this.printReport());
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeInvoiceModal();
            }
        });
    },

    // 3. EKSPOR KE CSV / EXCEL
    exportCSV() {
        if (!this.ledgerRows || this.ledgerRows.length === 0) {
            alert('Tidak ada data untuk diekspor!');
            return;
        }

        let csv = 'No,No Invoice,Tanggal,Pelanggan,Nomor HP,Layanan,Total Biaya,Uang Masuk,Sisa Tagihan,Status Bayar\n';

        this.ledgerRows.forEach((r, idx) => {
            const row = [
                idx + 1,
                `"${r.invoice_code}"`,
                `"${r.booking_date}"`,
                `"${r.customer_name}"`,
                `"${r.customer_phone}"`,
                `"${r.item_name}"`,
                r.total_price,
                r.uang_masuk,
                r.sisa_tagihan,
                `"${r.payment_status}"`
            ];
            csv += row.join(',') + '\n';
        });

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Laporan_Kas_SinggahSana_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    },

    // 4. CETAK LAPORAN KAS RESMI (EDITORIAL PAPER INVOICE)
    printReport() {
        const modal = document.getElementById('reportInvoiceModal');
        const sheet = document.getElementById('reportInvoiceSheet');
        const titleEl = document.getElementById('reportInvoiceModalTitle');

        if (!modal || !sheet) {
            window.print();
            return;
        }

        const esc = window.escapeHtml || (s => String(s || ''));
        const fmtRp = window.formatInvoiceRupiah || (num => this.formatRupiah(num));
        const fmtDate = window.formatInvoiceDate || (d => d || '-');

        const rows = Array.isArray(this.ledgerRows) ? this.ledgerRows : [];
        const startDate = document.getElementById('filterStartDate')?.value || '';
        const endDate = document.getElementById('filterEndDate')?.value || '';

        let periodeText = 'Semua Periode';
        if (startDate && endDate) {
            periodeText = `${fmtDate(startDate)} s/d ${fmtDate(endDate)}`;
        } else if (startDate) {
            periodeText = `Mulai ${fmtDate(startDate)}`;
        } else if (endDate) {
            periodeText = `Sampai ${fmtDate(endDate)}`;
        }

        const now = new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const docCode = `REP/SSM/${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
        const printDateLabel = fmtDate(now.toISOString().slice(0, 10));

        let sumTagihan = 0;
        let sumKasMasuk = 0;
        let sumPiutang = 0;
        let sumJam = 0;
        let lunasCount = 0;

        rows.forEach((r) => {
            sumTagihan += parseFloat(r.total_price) || 0;
            sumKasMasuk += parseFloat(r.uang_masuk) || 0;
            sumPiutang += parseFloat(r.sisa_tagihan) || 0;
            sumJam += parseFloat(r.duration_hours) || 0;
            if (r.payment_status === 'Lunas') lunasCount += 1;
        });

        const totalJamDisplay = sumJam > 0
            ? `${Number.isInteger(sumJam) ? sumJam : sumJam.toFixed(1)} Jam`
            : (document.getElementById('repTotalHours')?.textContent || '0 Jam');

        const adminName = (window.Auth && Auth.currentUser && Auth.currentUser.nama)
            || document.getElementById('adminGreetingName')?.textContent
            || 'Administrator Studio';

        const statusRekon = sumPiutang > 0 ? 'Sebagian Piutang' : (rows.length > 0 ? 'Terekonsiliasi' : 'Belum Ada Data');
        const statusClass = sumPiutang > 0 ? 'inv-status-pending' : 'inv-status-lunas';

        const tableRowsHtml = rows.length > 0
            ? rows.map((r) => {
                const durLabel = (parseFloat(r.duration_hours) || 0) >= 24
                    ? `${Math.max(1, Math.round((parseFloat(r.duration_hours) || 24) / 24))} Hari`
                    : `${parseFloat(r.duration_hours) || 1} Jam`;

                return `
                    <tr>
                        <td>
                            <div style="font-weight: 700; color: #171614;">${esc(r.invoice_code)}</div>
                            <div style="font-size: 11px; color: #6E634D;">${esc(r.booking_date)} &bull; ${esc(r.start_time || '-')} WIB</div>
                        </td>
                        <td>
                            <div style="font-weight: 600;">${esc(r.customer_name || '-')}</div>
                            <div style="font-size: 11px; color: #6E634D;">${esc(r.customer_phone || '-')}</div>
                        </td>
                        <td>
                            <div>${esc(r.item_name || '-')}</div>
                            <div style="font-size: 11px; color: #6E634D;">${esc(durLabel)} &bull; ${esc(r.payment_status || 'Belum Bayar')}</div>
                        </td>
                        <td style="text-align: right; font-family: monospace;">${fmtRp(r.total_price)}</td>
                        <td style="text-align: right; font-weight: 700; font-family: monospace; color: #059669;">${fmtRp(r.uang_masuk)}</td>
                    </tr>
                `;
            }).join('')
            : `
                <tr>
                    <td colspan="5" style="text-align: center; padding: 24px; color: #7C7058;">
                        Tidak ada transaksi kas pada periode filter yang dipilih.
                    </td>
                </tr>
            `;

        sheet.innerHTML = `
            <div class="inv-header-row">
                <div>
                    <h2 class="inv-brand-title">Singgah Sana Musik</h2>
                    <div class="inv-brand-meta">
                        Jl. Kumudasmoro Tengah Raya No.400A, Semarang<br>
                        admin@singgahsana.com &bull; +62 812-2675-9891<br>
                        Laporan Resmi Keuangan &amp; Buku Kas Studio
                    </div>
                </div>
                <div class="inv-badge-col">
                    <div class="inv-badge-pill">LAPORAN KAS</div>
                    <div class="inv-doc-number">${esc(docCode)}</div>
                </div>
            </div>

            <div class="inv-meta-grid">
                <div>
                    <div class="inv-meta-label">Tanggal Cetak</div>
                    <div class="inv-meta-val">${esc(printDateLabel)}</div>
                </div>
                <div>
                    <div class="inv-meta-label">Periode Data</div>
                    <div class="inv-meta-val">${esc(periodeText)}</div>
                </div>
                <div>
                    <div class="inv-meta-label">Status Rekonsiliasi</div>
                    <div class="inv-meta-val ${statusClass}">${esc(statusRekon)}</div>
                </div>
            </div>

            <div class="inv-recipient-box">
                <div class="inv-meta-label">Ringkasan Arus Kas &amp; Otorisasi</div>
                <div class="inv-recipient-name">${rows.length} Sesi Transaksi Sewa (${lunasCount} Lunas)</div>
                <div class="inv-recipient-sub">
                    Akumulasi Pemakaian: ${esc(totalJamDisplay)} &bull; Dicetak oleh: ${esc(adminName)}
                </div>
            </div>

            <div class="inv-table-wrap">
                <table class="inv-editorial-table">
                    <thead>
                        <tr>
                            <th>Invoice &amp; Jadwal</th>
                            <th>Pelanggan / Band</th>
                            <th>Layanan Studio / Alat</th>
                            <th style="text-align: right;">Tagihan</th>
                            <th style="text-align: right;">Kas Masuk</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRowsHtml}
                    </tbody>
                </table>
            </div>

            <div class="inv-totals-block">
                <div class="inv-total-row">
                    <span>Total Nilai Tagihan Sewa</span>
                    <span style="font-family: monospace; font-weight: 600;">${fmtRp(sumTagihan)}</span>
                </div>
                <div class="inv-total-row" style="color: ${sumPiutang > 0 ? '#B91C1C' : '#6E634D'};">
                    <span>Total Piutang Belum Lunas</span>
                    <span style="font-family: monospace; font-weight: 700;">- ${fmtRp(sumPiutang)}</span>
                </div>

                <div class="inv-grand-divider"></div>

                <div class="inv-grand-row">
                    <div class="inv-grand-label">TOTAL KAS MASUK TERVERIFIKASI</div>
                    <div class="inv-grand-amount">${fmtRp(sumKasMasuk)}</div>
                </div>
            </div>

            <div class="inv-footer-note">
                <strong>Catatan Administrasi Keuangan</strong><br>
                Dokumen rekapitulasi buku kas ini dibuat secara otomatis oleh sistem kasir Singgah Sana Musik.<br>
                Kode referensi dokumen <strong>${esc(docCode)}</strong> &bull; Penanggung jawab cetak: <strong>${esc(adminName)}</strong>.
            </div>
        `;

        if (titleEl) {
            titleEl.textContent = `Pratinjau Cetak Laporan Kas (${docCode})`;
        }
        modal.classList.add('active');
    },

    openSingleInvoice(idx) {
        const row = this.ledgerRows && this.ledgerRows[idx];
        const modal = document.getElementById('reportInvoiceModal');
        const sheet = document.getElementById('reportInvoiceSheet');
        const titleEl = document.getElementById('reportInvoiceModalTitle');

        if (!row || !modal || !sheet || typeof window.renderBookingInvoiceHtml !== 'function') return;

        sheet.innerHTML = window.renderBookingInvoiceHtml(row);
        if (titleEl) {
            titleEl.textContent = `Invoice Pemesanan (${row.invoice_code || '-'})`;
        }
        modal.classList.add('active');
    },

    closeInvoiceModal() {
        const modal = document.getElementById('reportInvoiceModal');
        if (modal) modal.classList.remove('active');
    }
};

window.ReportsApp = ReportsApp;

document.addEventListener('DOMContentLoaded', () => {
    ReportsApp.init();
});

