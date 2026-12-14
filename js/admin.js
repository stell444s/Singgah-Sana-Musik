/**
 * ========================================================
 * ADMIN DASHBOARD CONTROLLER - SINGGAH SANA MUSIK
 * Menangani KPI Summary, Real-Time Clock, Filter & Search
 * ========================================================
 */

const AdminApp = {
    rawBookings: [],
    itemsList: [],
    activeFilter: 'all',
    searchQuery: '',
    selectedBookingIds: new Set(),
    visibleBookingIds: [],
    _monitorStarted: false,
    _monitorTickCount: 0,
    _lastBannerSignature: '',
    _knownExpiredIds: new Set(),

    async init() {
        this.startLiveClock();
        this.startRentalMonitor();
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
            if (Auth.isSuperAdmin && !Auth.isSuperAdmin(user)) {
                const topInvBtn = document.getElementById('btnTopManageItems');
                if (topInvBtn) topInvBtn.style.display = 'none';
                const itemHint = document.getElementById('kpiItemsActionHint');
                if (itemHint) itemHint.innerHTML = 'Lihat &rarr;';
            }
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
        const esc = window.escapeHtml || (s => String(s || ''));
        if (!phone || phone.trim() === '' || phone.trim() === '-') {
            return '-';
        }
        let clean = String(phone).replace(/\D/g, '');
        if (clean.startsWith('62')) {
            clean = '0' + clean.slice(2);
        }
        if (clean.length >= 10 && clean.length <= 13) {
            return clean.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
        }
        return esc(phone);
    },

    startLiveClock() {
        if (this._clockTimer) return;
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
        this._clockTimer = setInterval(update, 1000);
    },

    // 1. MEMUAT KPI SUMMARY DARI DATABASE (Dengan Instant Cache + Parallel Fetch)
    async loadKPI() {
        const applyKpi = ({ repData, itemsData }) => {
            if (itemsData && itemsData.status === 'success') {
                this.itemsList = Array.isArray(itemsData.data) ? itemsData.data : [];
                const totalItemsEl = document.getElementById('kpiTotalItems');
                if (totalItemsEl) totalItemsEl.textContent = `${itemsData.count} Unit`;
                this.updateStudioDeck();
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
            this._seedKnownExpired(this.rawBookings);
            this.renderFilteredBookings();
            this.updateRentalMonitors(true);
        } else {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 24px;">Memuat data transaksi dari database...</td></tr>';
        }

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=list') : '../api/bookings.php?action=list';
            const res = await fetch(apiUrl, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success') {
                this.rawBookings = result.data || [];
                if (window.SsmCache) SsmCache.set('admin_bookings', this.rawBookings);
                this._seedKnownExpired(this.rawBookings);
                this.renderFilteredBookings();
                this.updateRentalMonitors(true);
            } else if (!cached) {
                tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #ef4444; padding: 20px;">Gagal memuat data transaksi.</td></tr>';
            }
        } catch (e) {
            if (!cached) {
                tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #ef4444; padding: 20px;">Kesalahan jaringan saat memuat data.</td></tr>';
            }
        }
    },

    setFilter(filterName, btnEl) {
        this.activeFilter = filterName;
        this.selectedBookingIds.clear();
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

    getEffectiveBookingStatus(b, timingObj = null) {
        const raw = (b && b.booking_status) || 'Menunggu';
        if (raw === 'Selesai' || raw === 'Dibatalkan' || raw === 'Batal') return raw;
        const timing = timingObj || (typeof window.getRentalTimingInfo === 'function' ? window.getRentalTimingInfo(b) : null);
        if (timing && timing.phase === 'upcoming') return 'Menunggu';
        if (timing && (timing.phase === 'running' || timing.phase === 'ending_soon' || timing.phase === 'expired')) return 'Aktif';
        return raw;
    },

    formatBookingStatusMeta(status) {
        if (status === 'Aktif') return { cls: 'badge-aktif', label: 'Aktif (Sedang Main)' };
        if (status === 'Menunggu') return { cls: 'badge-dp', label: 'Menunggu' };
        if (status === 'Selesai') return { cls: 'badge-lunas', label: 'Selesai' };
        return { cls: 'badge-belum', label: status || 'Dibatalkan' };
    },

    renderFilteredBookings() {
        const tbody = document.getElementById('recentBookingsBody');
        if (!tbody) return;

        const nowMs = Date.now();
        const todayStr = new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
        const getTiming = window.getRentalTimingInfo || (() => ({ phase: 'unknown', badgeText: '-', endDate: '', endTime: '', isMultiDay: false }));

        const dpBadge = document.getElementById('filterDpBadge');
        if (dpBadge) {
            const dpCount = this.rawBookings.filter(b => b.payment_status === 'DP' && b.booking_status !== 'Batal' && b.booking_status !== 'Dibatalkan').length;
            dpBadge.textContent = dpCount;
            dpBadge.style.display = dpCount > 0 ? 'inline-flex' : 'none';
        }

        let filtered = this.rawBookings.filter(b => {
            const timing = getTiming(b, nowMs);
            const effStatus = this.getEffectiveBookingStatus(b, timing);

            // Filter Tabs
            if (this.activeFilter === 'today') {
                const bDate = (b.booking_date || '').slice(0, 10);
                if (bDate !== todayStr) return false;
            } else if (this.activeFilter === 'berjalan') {
                if (timing.phase !== 'running' && timing.phase !== 'ending_soon') return false;
            } else if (this.activeFilter === 'habis') {
                if (timing.phase !== 'expired') return false;
            } else if (this.activeFilter === 'menunggu') {
                if (effStatus !== 'Menunggu') return false;
            } else if (this.activeFilter === 'lunas') {
                if (b.payment_status !== 'Lunas') return false;
            } else if (this.activeFilter === 'dp') {
                if (b.payment_status !== 'DP') return false;
            } else if (this.activeFilter === 'belum_bayar') {
                if (b.payment_status !== 'Belum Bayar' && b.payment_status !== 'DP') return false;
            } else if (this.activeFilter === 'selesai') {
                if (b.booking_status !== 'Selesai') return false;
            }

            // Search Query
            if (this.searchQuery) {
                const hay = `${b.invoice_code || ''} ${b.customer_name || ''} ${b.customer_phone || ''} ${b.item_name || ''}`.toLowerCase();
                if (!hay.includes(this.searchQuery)) return false;
            }

            return true;
        });

        this.visibleBookingIds = filtered.map(b => Number(b.id));
        const visibleSet = new Set(this.visibleBookingIds);
        for (const sid of Array.from(this.selectedBookingIds)) {
            if (!visibleSet.has(sid)) this.selectedBookingIds.delete(sid);
        }

        if (filtered.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 36px;">
                        <div style="font-size: 14px; font-weight: 600;">Tidak ada transaksi yang cocok</div>
                        <small style="color: var(--text-light);">Coba ubah kata kunci pencarian atau tab filter di atas.</small>
                    </td>
                </tr>
            `;
            this.syncBulkControlsState();
            return;
        }

        tbody.innerHTML = filtered.map(b => {
            const bid = Number(b.id);
            const isChecked = this.selectedBookingIds.has(bid);
            const durText = b.duration_hours >= 24
                ? `${Math.floor(b.duration_hours / 24)} Hari` + (b.duration_hours % 24 > 0 ? ` ${b.duration_hours % 24} Jam` : '')
                : `${b.duration_hours || 2} Jam`;

            const timing = getTiming(b, nowMs);
            const effStatus = this.getEffectiveBookingStatus(b, timing);
            const statusMeta = this.formatBookingStatusMeta(effStatus);
            const waUrl = this.getWhatsAppBookingUrl(b);
            const formattedPhone = this.formatDisplayPhone(b.customer_phone);
            const esc = window.escapeHtml || (s => String(s || ''));
            const endShort = timing.isMultiDay
                ? `${b.start_time} - ${timing.endTime} (${timing.endDate.slice(5)}) WIB`
                : `${b.start_time} - ${timing.endTime || b.end_time} WIB`;

            const timerBadgeClass = timing.phase === 'expired'
                ? 'rental-chip-expired'
                : (timing.phase === 'ending_soon'
                    ? 'rental-chip-warning'
                    : (timing.phase === 'running'
                        ? 'rental-chip-running'
                        : (timing.phase === 'upcoming' ? 'rental-chip-upcoming' : 'rental-chip-closed')));

            const isExpired = timing.phase === 'expired';
            const canDeleteBooking = !(window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin());
            const strukHref = b.invoice_code ? `../struk.html?code=${encodeURIComponent(b.invoice_code)}` : '';

            return `
            <tr class="table-row-hover ${isExpired ? 'rental-row-expired' : ''}" data-booking-row="${bid}">
                <td data-label="Pilih" style="text-align: center;">
                    <input type="checkbox" class="booking-row-cb" ${isChecked ? 'checked' : ''} onchange="AdminApp.toggleBookingSelection(${bid}, this.checked)" aria-label="Pilih ${esc(b.invoice_code)}" style="width: 15px; height: 15px; accent-color: #E8226C; cursor: pointer;">
                </td>
                <td data-label="No. Invoice">
                    <div class="booking-cell-val">
                        <strong style="color: var(--primary); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12.5px; white-space: nowrap;">${esc(b.invoice_code)}</strong>
                        <small style="color: var(--text-muted); font-size: 11.5px;">${b.created_at ? esc(b.created_at.slice(0, 10)) : '-'}</small>
                    </div>
                </td>
                <td data-label="Pelanggan / Band">
                    <div class="booking-cell-val">
                        <strong style="font-size: 13.5px; color: var(--text-dark);">${esc(b.customer_name)}</strong>
                        <small style="color: var(--text-muted); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 11.5px;">${formattedPhone}</small>
                    </div>
                </td>
                <td data-label="Studio &amp; Jadwal" class="td-booking-schedule">
                    <div class="booking-cell-val booking-cell-val-left">
                        <strong style="display: block; font-size: 13.5px; line-height: 1.35; color: var(--text-dark);">${esc(b.item_name)}</strong>
                        <small style="color: var(--text-muted); display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11.5px; line-height: 1.4;">
                            <span>${esc(b.booking_date)}</span>
                            <span class="badge" style="padding: 1px 6px; font-size: 10.5px;">${esc(durText)}</span>
                            <span>${esc(endShort)}</span>
                        </small>
                        <div style="margin-top: 4px;">
                            <span class="rental-timing-chip ${timerBadgeClass}" data-booking-timer="${Number(b.id)}">${esc(timing.badgeText)}</span>
                        </div>
                    </div>
                </td>
                <td data-label="Total Biaya">
                    <div class="booking-cell-val">
                        <strong style="color: var(--accent-cyan); font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 13.5px; white-space: nowrap;">${this.formatRupiah(b.total_price)}</strong>
                        <small style="color: var(--text-muted); white-space: nowrap; font-size: 11.5px;">${esc(b.payment_method)}</small>
                    </div>
                </td>
                <td data-label="Status Bayar">
                    <span class="badge ${b.payment_status === 'Lunas' ? 'badge-lunas' : (b.payment_status === 'DP' ? 'badge-dp' : 'badge-belum')}">
                        ${esc(b.payment_status)}
                    </span>
                </td>
                <td data-label="Status Booking">
                    <span class="badge ${statusMeta.cls}" data-booking-status-badge="${bid}">
                        ${esc(statusMeta.label)}
                    </span>
                </td>
                <td data-label="Tindakan" class="td-actions-cell">
                    <div class="booking-actions-row">
                        ${isExpired ? `
                            <button type="button" onclick="AdminApp.markBookingDone(${Number(b.id)}, '${window.escapeJsAttr ? window.escapeJsAttr(b.payment_status) : esc(b.payment_status)}', '${window.escapeJsAttr ? window.escapeJsAttr(b.customer_name) : esc(b.customer_name)}')" class="liquid-glass-pill rental-btn-finish" style="padding: 5px 10px; font-size: 11.5px; white-space: nowrap; display:inline-flex; align-items:center; gap:4px;" title="Tandai Masa Sewa Sudah Selesai">
                                ${window.SsmIcons ? window.SsmIcons.check(12) : ''} <span>Selesai</span>
                            </button>
                        ` : ''}
                        <button type="button" onclick="AdminApp.openStatusModal(${Number(b.id)}, '${window.escapeJsAttr ? window.escapeJsAttr(b.payment_status) : esc(b.payment_status)}', '${window.escapeJsAttr ? window.escapeJsAttr(effStatus) : esc(effStatus)}')" class="liquid-glass-pill" style="padding: 5px 10px; font-size: 11.5px; white-space: nowrap;" title="Ubah Status">
                            Status
                        </button>
                        ${strukHref ? `
                            <a href="${strukHref}" target="_blank" rel="noopener noreferrer" class="liquid-glass-pill" style="padding: 5px 10px; font-size: 11.5px; white-space: nowrap; text-decoration: none;" title="Lihat & Cetak Struk Invoice">
                                Struk
                            </a>
                        ` : ''}
                        ${waUrl ? `
                            <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-wa-pill btn-wa-pill-sm" title="Chat WhatsApp Pelanggan (${esc(formattedPhone)})">
                                <svg class="wa-icon-svg" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                                </svg>
                                <span>WA</span>
                            </a>
                        ` : ''}
                        ${canDeleteBooking ? `
                        <button type="button" onclick="AdminApp.deleteBooking(${Number(b.id)})" class="liquid-glass-pill" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4); padding: 5px 10px; font-size: 11.5px; white-space: nowrap;" title="Hapus">
                            Hapus
                        </button>` : ''}
                    </div>
                </td>
            </tr>
        `;
        }).join('');
        this.syncBulkControlsState();
    },

    toggleBookingSelection(id, checked) {
        const bid = Number(id);
        if (checked) {
            this.selectedBookingIds.add(bid);
        } else {
            this.selectedBookingIds.delete(bid);
        }
        this.syncBulkControlsState();
    },

    toggleSelectAllBookings(checked) {
        if (checked) {
            (this.visibleBookingIds || []).forEach(id => this.selectedBookingIds.add(Number(id)));
        } else {
            this.selectedBookingIds.clear();
        }
        document.querySelectorAll('.booking-row-cb').forEach(cb => {
            cb.checked = Boolean(checked);
        });
        this.syncBulkControlsState();
    },

    syncBulkControlsState() {
        const totalVis = (this.visibleBookingIds || []).length;
        const selectedCount = this.selectedBookingIds.size;
        const allChecked = totalVis > 0 && selectedCount >= totalVis;

        const cbHead = document.getElementById('selectAllBookingsCb');
        const cbBar = document.getElementById('bulkSelectAllCb');
        if (cbHead) cbHead.checked = allChecked;
        if (cbBar) cbBar.checked = allChecked;

        const countEl = document.getElementById('selectedBookingCount');
        if (countEl) countEl.textContent = String(selectedCount);

        const paySel = document.getElementById('bulkPaymentStatusSelect');
        const bookSel = document.getElementById('bulkBookingStatusSelect');
        const btnApply = document.getElementById('btnApplyBulkStatus');
        const hasAction = Boolean((paySel && paySel.value) || (bookSel && bookSel.value));
        if (btnApply) {
            btnApply.disabled = selectedCount === 0 || !hasAction;
        }
    },

    async applyBulkStatus() {
        if (this._isApplyingBulk) return;
        const ids = Array.from(this.selectedBookingIds);
        const payVal = document.getElementById('bulkPaymentStatusSelect')?.value || '';
        const bookVal = document.getElementById('bulkBookingStatusSelect')?.value || '';

        if (ids.length === 0) {
            alert('Pilih minimal satu pesanan terlebih dahulu.');
            return;
        }
        if (!payVal && !bookVal) {
            alert('Pilih status pembayaran atau status reservasi yang ingin diterapkan.');
            return;
        }

        const changes = [];
        if (payVal) changes.push(`Pembayaran -> ${payVal}`);
        if (bookVal) changes.push(`Reservasi -> ${bookVal}`);
        if (!confirm(`Terapkan perubahan (${changes.join(' & ')}) pada ${ids.length} pesanan terpilih?`)) {
            return;
        }

        this._isApplyingBulk = true;
        const btnApply = document.getElementById('btnApplyBulkStatus');
        const origText = btnApply ? btnApply.textContent : 'Terapkan Status';
        if (btnApply) {
            btnApply.disabled = true;
            btnApply.textContent = 'Menyimpan...';
        }

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=batch_update_status') : '../api/bookings.php?action=batch_update_status';
            const res = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify({
                    ids,
                    payment_status: payVal || undefined,
                    booking_status: bookVal || undefined
                })
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) {
                    SsmCache.clearPrefix('admin_');
                    SsmCache.clearPrefix('acc_');
                    SsmCache.clearPrefix('rep_');
                }
                this.selectedBookingIds.clear();
                const paySel = document.getElementById('bulkPaymentStatusSelect');
                const bookSel = document.getElementById('bulkBookingStatusSelect');
                if (paySel) paySel.value = '';
                if (bookSel) bookSel.value = '';
                alert(result.message || `${ids.length} pesanan berhasil diperbarui!`);
                await Promise.all([this.loadKPI(), this.loadRecentBookings()]);
            } else {
                alert(result.message || 'Gagal menerapkan perubahan massal.');
            }
        } catch (e) {
            alert('Kesalahan koneksi database saat memperbarui massal.');
        } finally {
            this._isApplyingBulk = false;
            if (btnApply) btnApply.textContent = origText;
            this.syncBulkControlsState();
        }
    },

    // 3. MODAL UBAH STATUS
    openStatusModal(id, currentPayment, currentBooking) {
        const liveRow = (this.rawBookings || []).find(r => Number(r.id) === Number(id));
        const liveBookingStatus = liveRow ? this.getEffectiveBookingStatus(liveRow) : currentBooking;
        const livePaymentStatus = liveRow ? (liveRow.payment_status || currentPayment) : currentPayment;

        document.getElementById('statusBookingId').value = id;
        document.getElementById('statusPaymentSelect').value = livePaymentStatus;
        document.getElementById('statusBookingSelect').value = liveBookingStatus;

        const modal = document.getElementById('statusModal');
        if (modal) modal.classList.add('active');
    },

    closeStatusModal() {
        const modal = document.getElementById('statusModal');
        if (modal) modal.classList.remove('active');
    },

    async saveStatus() {
        if (this._isSavingStatus) return;
        this._isSavingStatus = true;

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
        } finally {
            this._isSavingStatus = false;
        }
    },

    // 4. HAPUS BOOKING
    async deleteBooking(id) {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) {
            alert('Akses ditolak: Hanya Super Admin yang dapat menghapus data reservasi.');
            return;
        }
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
    },

    // ========================================================
    // 5. SISTEM PEMANTAU MASA SEWA SELESAI REAL-TIME
    // ========================================================
    _seedKnownExpired(bookings) {
        if (this._knownExpiredSeeded || !Array.isArray(bookings)) return;
        const nowMs = Date.now();
        const getTiming = window.getRentalTimingInfo;
        if (!getTiming) return;
        bookings.forEach(b => {
            if (getTiming(b, nowMs).phase === 'expired') {
                this._knownExpiredIds.add(Number(b.id));
            }
        });
        this._knownExpiredSeeded = true;
    },

    startRentalMonitor() {
        if (this._monitorStarted) return;
        this._monitorStarted = true;
        setInterval(() => {
            this._monitorTickCount += 1;
            this.updateRentalMonitors(false);
        }, 1000);
    },

    updateRentalMonitors(forceBanner = false) {
        if (!Array.isArray(this.rawBookings) || typeof window.getRentalTimingInfo !== 'function') return;
        const nowMs = Date.now();
        const expiredList = [];
        const endingSoonList = [];
        let scheduleTransitioned = false;

        this.rawBookings.forEach(b => {
            const t = window.getRentalTimingInfo(b, nowMs);
            const effStatus = this.getEffectiveBookingStatus(b, t);
            if (effStatus !== b.booking_status && (b.booking_status === 'Menunggu' || b.booking_status === 'Aktif')) {
                b.booking_status = effStatus;
                scheduleTransitioned = true;
            }

            const statusBadge = document.querySelector(`[data-booking-status-badge="${Number(b.id)}"]`);
            if (statusBadge) {
                const meta = this.formatBookingStatusMeta(effStatus);
                if (statusBadge.textContent !== meta.label || !statusBadge.classList.contains(meta.cls)) {
                    statusBadge.className = `badge ${meta.cls}`;
                    statusBadge.textContent = meta.label;
                }
            }

            if (t.phase === 'expired') {
                expiredList.push({ booking: b, timing: t });
                if (!this._knownExpiredIds.has(Number(b.id))) {
                    this._knownExpiredIds.add(Number(b.id));
                    if (typeof window.playRentalAlertChime === 'function') {
                        window.playRentalAlertChime();
                    }
                    this.showRentalToast(b, t);
                }
            } else if (t.phase === 'ending_soon') {
                endingSoonList.push({ booking: b, timing: t });
            }

            // Update live countdown chip directly in DOM
            const chip = document.querySelector(`[data-booking-timer="${Number(b.id)}"]`);
            if (chip) {
                chip.textContent = t.badgeText;
                const nextCls = t.phase === 'expired'
                    ? 'rental-chip-expired'
                    : (t.phase === 'ending_soon'
                        ? 'rental-chip-warning'
                        : (t.phase === 'running'
                            ? 'rental-chip-running'
                            : (t.phase === 'upcoming' ? 'rental-chip-upcoming' : 'rental-chip-closed')));
                chip.className = `rental-timing-chip ${nextCls}`;

                const row = chip.closest('tr');
                if (row && t.phase === 'expired' && !row.classList.contains('rental-row-expired')) {
                    row.classList.add('rental-row-expired');
                }
            }
        });

        if (scheduleTransitioned) {
            if (window.SsmCache) {
                SsmCache.remove('admin_bookings');
                SsmCache.remove('admin_kpi');
            }
            if (this.activeFilter === 'menunggu' || this.activeFilter === 'berjalan') {
                this.renderFilteredBookings();
            }
            const lastSync = this._lastScheduleSyncAt || 0;
            if (nowMs - lastSync > 5000) {
                this._lastScheduleSyncAt = nowMs;
                const syncUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=list') : '../api/bookings.php?action=list';
                fetch(syncUrl, { headers: window.Auth ? Auth.getAuthHeaders() : {} }).catch(() => {});
            }
        }

        // Filter pill count badge
        const countBadge = document.getElementById('filterExpiredBadge');
        if (countBadge) {
            if (expiredList.length > 0) {
                countBadge.textContent = String(expiredList.length);
                countBadge.style.display = 'inline-flex';
            } else {
                countBadge.style.display = 'none';
            }
        }

        // Update Studio Availability Deck setiap detik
        this.updateStudioDeck(nowMs);

        // Update Alert Banner (tiap ada perubahan daftar atau setiap 30 detik agar tombol tidak berkedip)
        const bannerSig = expiredList.map(x => `${x.booking.id}:${x.booking.payment_status}`).join(',')
            + '|' + endingSoonList.map(x => `${x.booking.id}`).join(',')
            + '|' + (localStorage.getItem('ssm_rental_sound_muted') || '0');
        if (forceBanner || bannerSig !== this._lastBannerSignature || (this._monitorTickCount % 30 === 0)) {
            this._lastBannerSignature = bannerSig;
            this.renderExpiredBanner(expiredList, endingSoonList);
        }
    },

    renderExpiredBanner(expiredList, endingSoonList) {
        const container = document.getElementById('expiredBookingsAlert');
        if (!container) return;

        if (expiredList.length === 0 && endingSoonList.length === 0) {
            container.style.display = 'none';
            container.innerHTML = '';
            return;
        }

        const esc = window.escapeHtml || (s => String(s || ''));
        const isMuted = localStorage.getItem('ssm_rental_sound_muted') === '1';

        const expiredItemsHtml = expiredList.slice(0, 6).map(({ booking, timing }) => {
            const unpaidTag = booking.payment_status !== 'Lunas'
                ? `<span class="badge badge-belum" style="font-size: 10px; padding: 2px 7px;">${esc(booking.payment_status)}</span>`
                : `<span class="badge badge-lunas" style="font-size: 10px; padding: 2px 7px;">Lunas</span>`;
            const endInfo = timing.isMultiDay ? `${timing.endDate} ${timing.endTime}` : `${timing.endTime}`;
            return `
                <div class="rental-expiry-item">
                    <div>
                        <div style="font-weight: 700; font-size: 13px; color: var(--text-dark);">
                            ${esc(booking.customer_name)} &bull; <span style="color: var(--primary);">${esc(booking.item_name)}</span>
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                            Selesai pukul <strong>${esc(endInfo)} WIB</strong> (${esc(timing.badgeText)}) &bull; ${esc(booking.invoice_code)} ${unpaidTag}
                        </div>
                    </div>
                    <button type="button" onclick="AdminApp.markBookingDone(${Number(booking.id)}, '${window.escapeJsAttr ? window.escapeJsAttr(booking.payment_status) : esc(booking.payment_status)}', '${window.escapeJsAttr ? window.escapeJsAttr(booking.customer_name) : esc(booking.customer_name)}')" class="liquid-glass-pill rental-btn-finish" style="padding: 5px 12px; font-size: 11.5px; white-space: nowrap; display:inline-flex; align-items:center; gap:5px;">
                        ${window.SsmIcons ? window.SsmIcons.check(12) : ''} <span>Tandai Selesai</span>
                    </button>
                </div>
            `;
        }).join('');

        const soonHtml = endingSoonList.length > 0 ? `
            <div style="margin-top: ${expiredList.length > 0 ? '10px' : '0'}; padding-top: ${expiredList.length > 0 ? '10px' : '0'}; ${expiredList.length > 0 ? 'border-top: 1px dashed var(--border-color);' : ''} font-size: 12px; color: var(--accent-orange); font-weight: 600;">
                Hampir Habis (&le; 15 menit):
                ${endingSoonList.map(({ booking, timing }) => `<span><strong>${esc(booking.customer_name)}</strong> (${esc(booking.item_name)} &bull; ${esc(timing.badgeText)})</span>`).join(' &bull; ')}
            </div>
        ` : '';

        container.style.display = 'block';
        container.innerHTML = `
            <div class="rental-expiry-header">
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <span class="rental-alert-dot"></span>
                    <div>
                        <strong style="font-family: var(--font-heading); font-size: 14.5px; color: var(--text-dark);">
                            ${expiredList.length > 0
                                ? `${expiredList.length} Masa Sewa Sudah Selesai`
                                : `${endingSoonList.length} Sesi Sewa Hampir Habis`}
                        </strong>
                        <div style="font-size: 12px; color: var(--text-muted);">
                            ${expiredList.length > 0
                                ? 'Segera cek kelengkapan studio/alat, pelunasan kasir, lalu konfirmasi selesai.'
                                : 'Persiapkan transisi ruangan sebelum waktu sesi berakhir.'}
                        </div>
                    </div>
                </div>
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <button type="button" onclick="AdminApp.toggleSoundAlert()" class="liquid-glass-pill" style="padding: 5px 12px; font-size: 11.5px;" title="Aktifkan/Matikan Bunyi Peringatan">
                        ${isMuted ? 'Suara: Mati' : 'Suara: Aktif'}
                    </button>
                    ${expiredList.length > 0 ? `
                        <button type="button" onclick="AdminApp.completeAllExpired()" class="liquid-glass-pill active" style="padding: 5px 13px; font-size: 11.5px;">
                            Selesaikan Semua (${expiredList.length})
                        </button>
                    ` : ''}
                </div>
            </div>
            ${expiredItemsHtml ? `<div class="rental-expiry-list">${expiredItemsHtml}</div>` : ''}
            ${soonHtml}
        `;
    },

    updateStudioDeck(nowMs = Date.now()) {
        if (typeof window.getRentalTimingInfo !== 'function') return;
        const esc = window.escapeHtml || (s => String(s || ''));
        const overallEl = document.getElementById('studioStatusOverallBadge');
        let occupiedCount = 0;
        let expiredRoomCount = 0;
        let maintenanceCount = 0;

        const defaultDescs = {
            1: 'Drum Tama Silverstar, Marshall JCM 900, Ampeg',
            2: 'Pearl Export Series, Fender Twin, Roland Synth',
            3: 'Shure SM7B 4 mic set, Rode Audio Interface'
        };

        [1, 2, 3].forEach(num => {
            const badge = document.getElementById(`studioChipBadge${num}`);
            const desc = document.getElementById(`studioChipDesc${num}`);
            if (!badge || !desc) return;

            const studioItem = (this.itemsList || []).find(it =>
                it.tipe === 'studio' && (Number(it.id) === num || String(it.nama || '').toLowerCase().includes(`studio ${num}`))
            );
            if (studioItem && studioItem.status === 'perbaikan') {
                maintenanceCount += 1;
                badge.className = 'badge badge-dp';
                badge.textContent = 'Maintenance';
                desc.innerHTML = `<span style="color: #F59E0B; font-weight: 600;">Sedang dalam perawatan / servis</span>`;
                return;
            }

            const roomBookings = this.rawBookings.filter(b => {
                const name = String(b.item_name || '').toLowerCase();
                return Number(b.item_id) === num || name.includes(`studio ${num}`);
            });

            let currentMatch = null;
            let expiredMatch = null;

            roomBookings.forEach(b => {
                const t = window.getRentalTimingInfo(b, nowMs);
                if ((t.phase === 'running' || t.phase === 'ending_soon') && !currentMatch) {
                    currentMatch = { b, t };
                } else if (t.phase === 'expired' && !expiredMatch) {
                    expiredMatch = { b, t };
                }
            });

            if (expiredMatch) {
                expiredRoomCount += 1;
                badge.className = 'badge badge-belum';
                badge.textContent = 'Waktu Habis';
                desc.innerHTML = `<strong style="color: #EF4444;">${esc(expiredMatch.b.customer_name)}</strong> &bull; ${esc(expiredMatch.t.badgeText)}`;
            } else if (currentMatch) {
                occupiedCount += 1;
                badge.className = currentMatch.t.phase === 'ending_soon' ? 'badge badge-dp' : 'badge badge-aktif';
                badge.textContent = currentMatch.t.phase === 'ending_soon' ? 'Hampir Habis' : 'Sedang Dipakai';
                desc.innerHTML = `<strong>${esc(currentMatch.b.customer_name)}</strong> &bull; Selesai ${esc(currentMatch.t.endTime)} WIB (${esc(currentMatch.t.badgeText)})`;
            } else {
                badge.className = 'badge badge-lunas';
                badge.textContent = 'Tersedia';
                desc.textContent = defaultDescs[num];
            }
        });

        if (overallEl) {
            if (expiredRoomCount > 0) {
                overallEl.className = 'badge badge-belum';
                overallEl.textContent = `${expiredRoomCount} Studio Waktu Habis`;
            } else if (occupiedCount > 0) {
                overallEl.className = 'badge badge-aktif';
                overallEl.textContent = `${occupiedCount} Studio Sedang Digunakan`;
            } else if (maintenanceCount > 0) {
                overallEl.className = 'badge badge-dp';
                overallEl.textContent = `${maintenanceCount} Studio Maintenance`;
            } else {
                overallEl.className = 'badge badge-lunas';
                overallEl.textContent = 'Studio Siap Digunakan';
            }
        }
    },

    async markBookingDone(id, currentPayment, customerName) {
        if (currentPayment !== 'Lunas') {
            const ok = confirm(`Pelanggan "${customerName || 'Penyewa'}" masih berstatus ${currentPayment}. Tetap tandai masa sewa ini Selesai sekarang?`);
            if (!ok) return;
        }

        const formData = new FormData();
        formData.append('id', id);
        formData.append('booking_status', 'Selesai');
        if (currentPayment) formData.append('payment_status', currentPayment);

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
                this.showRentalToast({ customer_name: customerName || 'Sesi', item_name: 'Ditandai Selesai' }, { badgeText: 'Status diperbarui' }, true);
                await Promise.all([this.loadKPI(), this.loadRecentBookings()]);
            } else {
                alert(result.message || 'Gagal menyelesaikan sesi');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        }
    },

    async completeAllExpired() {
        const unpaidExpired = this.rawBookings.filter(b =>
            window.getRentalTimingInfo && window.getRentalTimingInfo(b).phase === 'expired' && b.payment_status !== 'Lunas'
        );
        if (unpaidExpired.length > 0) {
            const ok = confirm(`Ada ${unpaidExpired.length} sesi yang belum Lunas. Tandai semua sesi yang waktunya habis menjadi Selesai sekarang?`);
            if (!ok) return;
        }

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=complete_expired') : '../api/bookings.php?action=complete_expired';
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
                alert(result.message || 'Semua sesi yang habis telah ditandai selesai.');
                await Promise.all([this.loadKPI(), this.loadRecentBookings()]);
            } else {
                alert(result.message || 'Gagal memperbarui status sesi habis.');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        }
    },

    toggleSoundAlert() {
        const cur = localStorage.getItem('ssm_rental_sound_muted') === '1';
        localStorage.setItem('ssm_rental_sound_muted', cur ? '0' : '1');
        if (cur && typeof window.playRentalAlertChime === 'function') {
            window.playRentalAlertChime();
        }
        this.updateRentalMonitors(true);
    },

    showRentalToast(booking, timing, isInfo = false) {
        const esc = window.escapeHtml || (s => String(s || ''));
        let wrap = document.getElementById('rentalToastWrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'rentalToastWrap';
            wrap.className = 'rental-toast-wrap';
            document.body.appendChild(wrap);
        }

        const toast = document.createElement('div');
        toast.className = `session-toast ${isInfo ? 'rental-toast-done' : 'rental-toast-expired'}`;
        toast.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;">
                <div>
                    <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: ${isInfo ? '#10B981' : '#EF4444'};">
                        ${isInfo ? 'Status Diperbarui' : 'Masa Sewa Selesai'}
                    </div>
                    <div style="font-size: 13px; font-weight: 700; color: var(--text-dark); margin-top: 2px;">
                        ${esc(booking.customer_name || '')} &bull; ${esc(booking.item_name || '')}
                    </div>
                    <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                        ${esc(timing.badgeText || '')}
                    </div>
                </div>
                <button type="button" onclick="this.closest('.session-toast').remove()" style="border: none; background: transparent; color: var(--text-muted); cursor: pointer; display:inline-flex; align-items:center;" title="Tutup">${window.SsmIcons ? window.SsmIcons.x(14) : '&times;'}</button>
            </div>
        `;
        wrap.appendChild(toast);
        setTimeout(() => {
            if (toast.parentNode) toast.remove();
        }, 7000);
    }
};

window.AdminApp = AdminApp;

document.addEventListener('DOMContentLoaded', () => {
    AdminApp.init();
});
