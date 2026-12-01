/**
 * ========================================================
 * ADMIN DASHBOARD CONTROLLER - SINGGAH SANA MUSIK
 * Menangani KPI Summary, Real-Time Clock, Filter & Search
 * ========================================================
 */

const AdminApp = {
    rawBookings: [],
    activeFilter: 'all',
    searchQuery: '',

    async init() {
        this.startLiveClock();
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
        }
        await Promise.all([
            this.loadKPI(),
            this.loadRecentBookings()
        ]);
    },

    formatRupiah(num) {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(num || 0);
    },

    // Helper Normalisasi Nomor WhatsApp Indonesia (E.164 tanpa +)
    normalizeWhatsAppNumber(phone) {
        if (!phone) return null;
        let clean = String(phone).replace(/\D/g, '');
        if (!clean) return null;

        if (clean.startsWith('0')) {
            clean = '62' + clean.slice(1);
        } else if (clean.startsWith('8')) {
            clean = '62' + clean;
        } else if (!clean.startsWith('62') && clean.length >= 9) {
            clean = '62' + clean;
        }

        if (clean.length < 10) return null;
        return clean;
    },

    // Helper Link WhatsApp Konfirmasi Booking Langsung
    getWhatsAppBookingUrl(b) {
        const cleanNumber = this.normalizeWhatsAppNumber(b.customer_phone);
        if (!cleanNumber) return null;

        const durText = b.duration_hours >= 24
            ? `${Math.floor(b.duration_hours / 24)} Hari` + (b.duration_hours % 24 > 0 ? ` ${b.duration_hours % 24} Jam` : '')
            : `${b.duration_hours || 2} Jam`;

        const msg = `Halo kak ${b.customer_name || ''}, kami dari Manajemen Singgah Sana Musik Studio ingin mengonfirmasi jadwal reservasi studio Anda:\n\n`
                  + `• No. Invoice: *${b.invoice_code || '-'}*\n`
                  + `• Studio / Alat: *${b.item_name || 'Studio Musik'}*\n`
                  + `• Jadwal: ${b.booking_date} (${b.start_time} - ${b.end_time} WIB, durasi ${durText})\n`
                  + `• Total Biaya: ${this.formatRupiah(b.total_price)}\n`
                  + `• Status Pembayaran: *${b.payment_status}* (${b.payment_method})\n\n`
                  + `Apakah ada kebutuhan alat tambahan atau operator recording? Terima kasih!`;

        return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(msg.trim())}`;
    },

    // Helper Format Tampilan Nomor Telepon
    formatDisplayPhone(phone) {
        if (!phone || phone.trim() === '' || phone.trim() === '-') {
            return '<span style="color: var(--text-muted); font-style: italic;">-</span>';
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

    startLiveClock() {
        const dateEl = document.getElementById('currentDateDisplay');
        const update = () => {
            if (!dateEl) return;
            const now = new Date();
            const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
            const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
            
            const dayName = days[now.getDay()];
            const date = now.getDate();
            const monthName = months[now.getMonth()];
            const year = now.getFullYear();
            const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

            dateEl.innerHTML = `${dayName}, ${date} ${monthName} ${year} &bull; <strong style="color: var(--accent-cyan);">${timeStr} WIB</strong>`;
        };
        update();
        setInterval(update, 1000);
    },

    // 1. MEMUAT KPI SUMMARY DARI DATABASE (Dengan Instant Cache + Parallel Fetch)
    async loadKPI() {
        const applyKpi = ({ repData, itemsData }) => {
            if (itemsData && itemsData.status === 'success') {
                const totalItemsEl = document.getElementById('kpiTotalItems');
                if (totalItemsEl) totalItemsEl.textContent = `${itemsData.count} Unit`;
            }

            if (repData && repData.status === 'success') {
                const d = repData.data || {};
                const todayCountEl = document.getElementById('kpiTodayBookings');
                const totalKasEl = document.getElementById('kpiTotalRevenue');
                const totalPiutangEl = document.getElementById('kpiTotalReceivables');

                const kasMasuk = d.kas_masuk !== undefined ? d.kas_masuk : (d.kpi && d.kpi.total_revenue ? d.kpi.total_revenue : 0);
                const piutang = d.piutang !== undefined ? d.piutang : (d.kpi && d.kpi.total_pending ? d.kpi.total_pending : 0);
                const todaySesi = d.today_count !== undefined ? d.today_count : (d.kpi && d.kpi.today_bookings ? d.kpi.today_bookings : 0);

                if (todayCountEl) todayCountEl.textContent = `${todaySesi} Sesi`;
                if (totalKasEl) totalKasEl.textContent = this.formatRupiah(kasMasuk);
                if (totalPiutangEl) totalPiutangEl.textContent = this.formatRupiah(piutang);

                const balEl = document.getElementById('kpiBalanceVal');
                if (balEl && kasMasuk > 0 && window.currencyMode === 'rupiah') {
                    balEl.textContent = this.formatRupiah(kasMasuk);
                }
                const salesEl = document.getElementById('kpiSalesVal');
                if (salesEl && todaySesi > 0 && window.currencyMode === 'rupiah') {
                    salesEl.textContent = `${todaySesi} Sesi`;
                }
            }
        };

        const cached = window.SsmCache ? SsmCache.get('admin_kpi') : null;
        if (cached) applyKpi(cached);

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/reports.php?action=summary') : '../api/reports.php?action=summary';
            const itemsUrl = window.resolveApi ? window.resolveApi('api/items.php?action=list') : '../api/items.php?action=list';
            const [resRep, resItems] = await Promise.all([
                fetch(apiUrl, { headers: window.Auth ? Auth.getAuthHeaders() : {} }),
                fetch(itemsUrl)
            ]);
            const [repData, itemsData] = await Promise.all([resRep.json(), resItems.json()]);
            const payload = { repData, itemsData };
            if (window.SsmCache) SsmCache.set('admin_kpi', payload);
            applyKpi(payload);
        } catch (e) {
            console.error('Gagal memuat KPI:', e);
        }
    },

    // 2. MEMUAT TABEL BOOKING TERBARU
    async loadRecentBookings() {
        const tbody = document.getElementById('recentBookingsBody');
        if (!tbody) return;

        const cached = window.SsmCache ? SsmCache.get('admin_bookings') : null;
        if (cached) {
            this.rawBookings = cached;
            this.renderFilteredBookings();
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 24px;">Memuat data transaksi dari database...</td></tr>';
        }

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=list') : '../api/bookings.php?action=list';
            const res = await fetch(apiUrl, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success') {
                this.rawBookings = result.data || [];
                if (window.SsmCache) SsmCache.set('admin_bookings', this.rawBookings);
                this.renderFilteredBookings();
            } else if (!cached) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #ef4444; padding: 20px;">Gagal memuat data transaksi.</td></tr>';
            }
        } catch (e) {
            if (!cached) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #ef4444; padding: 20px;">Kesalahan jaringan saat memuat data.</td></tr>';
            }
        }
    },

    setFilter(filterName, btnEl) {
        this.activeFilter = filterName;
        document.querySelectorAll('.filter-pill-btn').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        this.renderFilteredBookings();
    },

    goToBookingsFilter(filterName) {
        const btn = document.querySelector(`.filter-pill-btn[onclick*="${filterName}"]`);
        this.setFilter(filterName, btn);
        const targetSection = document.getElementById('recentBookingsTable') || document.querySelector('.table-filter-bar');
        if (targetSection) {
            targetSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    },

    handleSearch(query) {
        this.searchQuery = (query || '').toLowerCase().trim();
        this.renderFilteredBookings();
    },

    renderFilteredBookings() {
        const tbody = document.getElementById('recentBookingsBody');
        if (!tbody) return;

        const todayStr = new Date().toISOString().slice(0, 10);

        let filtered = this.rawBookings.filter(b => {
            // Filter Tabs
            if (this.activeFilter === 'today') {
                const bDate = (b.booking_date || '').slice(0, 10);
                if (bDate !== todayStr) return false;
            } else if (this.activeFilter === 'menunggu') {
                if (b.booking_status !== 'Menunggu') return false;
            } else if (this.activeFilter === 'lunas') {
                if (b.payment_status !== 'Lunas') return false;
            } else if (this.activeFilter === 'belum_bayar') {
                if (b.payment_status !== 'Belum Bayar' && b.payment_status !== 'DP') return false;
            }

            // Search Query
            if (this.searchQuery) {
                const hay = `${b.invoice_code || ''} ${b.customer_name || ''} ${b.customer_phone || ''} ${b.item_name || ''}`.toLowerCase();
                if (!hay.includes(this.searchQuery)) return false;
            }

            return true;
        });

        if (filtered.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 36px;">
                        <div style="font-size: 28px; margin-bottom: 8px;">🔍</div>
                        <div style="font-size: 14px; font-weight: 600;">Tidak ada transaksi yang cocok</div>
                        <small style="color: var(--text-light);">Coba ubah kata kunci pencarian atau tab filter di atas.</small>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = filtered.map(b => {
            const durText = b.duration_hours >= 24
                ? `${Math.floor(b.duration_hours / 24)} Hari` + (b.duration_hours % 24 > 0 ? ` ${b.duration_hours % 24} Jam` : '')
                : `${b.duration_hours || 2} Jam`;

            const waUrl = this.getWhatsAppBookingUrl(b);
            const formattedPhone = this.formatDisplayPhone(b.customer_phone);
            const esc = window.escapeHtml || (s => String(s || ''));

            return `
            <tr class="table-row-hover">
                <td>
                    <strong style="color: var(--primary); font-family: monospace;">${esc(b.invoice_code)}</strong><br>
                    <small style="color: var(--text-muted);">${b.created_at ? esc(b.created_at.slice(0, 10)) : '-'}</small>
                </td>
                <td>
                    <strong>${esc(b.customer_name)}</strong><br>
                    <small style="color: var(--text-muted); font-family: monospace;">${esc(formattedPhone)}</small>
                </td>
                <td>
                    <strong>${esc(b.item_name)}</strong><br>
                    <small style="color: var(--text-muted);">${esc(b.booking_date)} &bull; <span class="badge" style="padding: 2px 6px; font-size: 11px;">${esc(durText)}</span> (${esc(b.start_time)} - ${esc(b.end_time)} WIB)</small>
                </td>
                <td>
                    <strong style="color: var(--accent-cyan); font-family: monospace; font-size: 14px;">${this.formatRupiah(b.total_price)}</strong><br>
                    <small style="color: var(--text-muted);">${esc(b.payment_method)}</small>
                </td>
                <td>
                    <span class="badge ${b.payment_status === 'Lunas' ? 'badge-lunas' : (b.payment_status === 'DP' ? 'badge-dp' : 'badge-belum')}">
                        ${esc(b.payment_status)}
                    </span>
                </td>
                <td>
                    <span class="badge ${b.booking_status === 'Aktif' ? 'badge-aktif' : (b.booking_status === 'Selesai' ? 'badge-lunas' : 'badge-belum')}">
                        ${esc(b.booking_status)}
                    </span>
                </td>
                <td>
                    <div style="display: flex; gap: 6px; align-items: center;">
                        <button type="button" onclick="AdminApp.openStatusModal(${Number(b.id)}, '${esc(b.payment_status)}', '${esc(b.booking_status)}')" class="liquid-glass-pill" style="padding: 5px 12px; font-size: 12px;" title="Ubah Status">
                            ✏️ Status
                        </button>
                        ${waUrl ? `
                            <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-wa-pill btn-wa-pill-sm" title="Chat WhatsApp Pelanggan (${formattedPhone})">
                                <svg class="wa-icon-svg" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                                </svg>
                                <span>WA</span>
                            </a>
                        ` : ''}
                        <button type="button" onclick="AdminApp.deleteBooking(${b.id})" class="liquid-glass-pill" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4); padding: 5px 10px; font-size: 12px;" title="Hapus">
                            🗑️
                        </button>
                    </div>
                </td>
            </tr>
        `;
        }).join('');
    },

    // 3. MODAL UBAH STATUS
    openStatusModal(id, currentPayment, currentBooking) {
        document.getElementById('statusBookingId').value = id;
        document.getElementById('statusPaymentSelect').value = currentPayment;
        document.getElementById('statusBookingSelect').value = currentBooking;

        const modal = document.getElementById('statusModal');
        if (modal) modal.classList.add('active');
    },

    closeStatusModal() {
        const modal = document.getElementById('statusModal');
        if (modal) modal.classList.remove('active');
    },

    async saveStatus() {
        const id = document.getElementById('statusBookingId').value;
        const payment_status = document.getElementById('statusPaymentSelect').value;
        const booking_status = document.getElementById('statusBookingSelect').value;

        const formData = new FormData();
        formData.append('id', id);
        formData.append('payment_status', payment_status);
        formData.append('booking_status', booking_status);

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=update_status') : '../api/bookings.php?action=update_status';
            const res = await fetch(apiUrl, {
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {},
                body: formData
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) {
                    SsmCache.clearPrefix('admin_');
                    SsmCache.clearPrefix('acc_');
                    SsmCache.clearPrefix('rep_');
                }
                alert(result.message);
                this.closeStatusModal();
                await Promise.all([this.loadKPI(), this.loadRecentBookings()]);
            } else {
                alert(result.message || 'Gagal mengubah status');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        }
    },

    // 4. HAPUS BOOKING
    async deleteBooking(id) {
        if (!confirm('Apakah Anda yakin ingin menghapus data pemesanan ini?')) return;
        try {
            const apiUrl = window.resolveApi ? window.resolveApi(`api/bookings.php?action=delete&id=${id}`) : `../api/bookings.php?action=delete&id=${id}`;
            const res = await fetch(apiUrl, { 
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {}
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) {
                    SsmCache.clearPrefix('admin_');
                    SsmCache.clearPrefix('acc_');
                    SsmCache.clearPrefix('rep_');
                }
                alert(result.message);
                await Promise.all([this.loadKPI(), this.loadRecentBookings()]);
            } else {
                alert(result.message || 'Gagal menghapus');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        }
    }
};

window.AdminApp = AdminApp;

document.addEventListener('DOMContentLoaded', () => {
    AdminApp.init();
});
