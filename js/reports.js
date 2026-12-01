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

            let sumTotal = 0;
            let sumMasuk = 0;
            let sumSisa = 0;

            tbody.innerHTML = this.ledgerRows.map((r, idx) => {
                sumTotal += parseFloat(r.total_price);
                sumMasuk += parseFloat(r.uang_masuk);
                sumSisa += parseFloat(r.sisa_tagihan);

                return `
                    <tr>
                        <td style="color: var(--text-muted); font-size: 12px;">${idx + 1}</td>
                        <td>
                            <strong>${r.invoice_code}</strong><br>
                            <small style="color: var(--text-muted);">${r.booking_date} (${r.start_time} WIB)</small>
                        </td>
                        <td>
                            <strong>${r.customer_name}</strong><br>
                            <small style="color: var(--text-muted);">${r.customer_phone}</small>
                        </td>
                        <td>${r.item_name}</td>
                        <td style="text-align: right; font-family: monospace;">${this.formatRupiah(r.total_price)}</td>
                        <td style="text-align: right; font-family: monospace; color: var(--primary); font-weight: 700;">
                            ${this.formatRupiah(r.uang_masuk)}
                        </td>
                        <td style="text-align: right; font-family: monospace; color: ${r.sisa_tagihan > 0 ? '#ef4444' : 'var(--text-muted)'};">
                            ${this.formatRupiah(r.sisa_tagihan)}
                        </td>
                        <td>
                            <span class="badge ${r.payment_status === 'Lunas' ? 'badge-lunas' : (r.payment_status === 'DP' ? 'badge-dp' : 'badge-belum')}">
                                ${r.payment_status}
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
            btnPrint.addEventListener('click', () => window.print());
        }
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

    // 4. CETAK LAPORAN RESMI
    printReport() {
        window.print();
    }
};

window.ReportsApp = ReportsApp;

document.addEventListener('DOMContentLoaded', () => {
    ReportsApp.init();
});

