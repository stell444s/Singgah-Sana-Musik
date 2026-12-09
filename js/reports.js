/**
 * ========================================================
 * REPORTS CONTROLLER - SINGGAH SANA MUSIK
 * Laporan Keuangan, Buku Kas, Ekspor CSV & Cetak Resmi
 * ========================================================
 */

const ReportsApp = {
    ledgerRows: [],
    _allLedgerRows: [],
    _latestAnalytics: null,

    async init() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
        }
        await Promise.all([
            this.loadSummary(),
            this.loadLedger(),
            this.loadAnalytics()
        ]);
        this.bindEvents();
    },

    refreshPeriodData() {
        return Promise.all([
            this.loadLedger(),
            this.loadAnalytics()
        ]);
    },

    setQuickPeriod(preset, btnEl) {
        const startEl = document.getElementById('filterStartDate');
        const endEl = document.getElementById('filterEndDate');
        if (!startEl || !endEl) return;

        const nowWibMs = Date.now() + 7 * 3600 * 1000;
        const todayStr = new Date(nowWibMs).toISOString().slice(0, 10);

        if (preset === 'all') {
            startEl.value = '';
            endEl.value = '';
        } else if (preset === 'today') {
            startEl.value = todayStr;
            endEl.value = todayStr;
        } else if (preset === '7d') {
            const startStr = new Date(nowWibMs - 6 * 86400 * 1000).toISOString().slice(0, 10);
            startEl.value = startStr;
            endEl.value = todayStr;
        } else if (preset === 'month') {
            startEl.value = todayStr.slice(0, 7) + '-01';
            endEl.value = todayStr;
        }

        const pillGroup = btnEl ? btnEl.parentElement : null;
        if (pillGroup) {
            pillGroup.querySelectorAll('.filter-pill-btn').forEach(b => b.classList.remove('active'));
        }
        if (btnEl) btnEl.classList.add('active');

        this.refreshPeriodData();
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
            this._allLedgerRows = rows || [];
            this.applyLocalLedgerFilter();
        };

        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;
        if (cached) {
            renderLedger(cached);
        } else {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 20px;">Memuat data buku kas...</td></tr>';
        }

        let endpoint = `api/reports.php?action=ledger&payment_status=${encodeURIComponent(paymentStatus)}`;
        if (startDate && endDate) endpoint += `&start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`;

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

    applyLocalLedgerFilter() {
        const tbody = document.getElementById('ledgerTableBody');
        const tfoot = document.getElementById('ledgerTableFoot');
        if (!tbody) return;

        const methodFilter = document.getElementById('filterPayMethod')?.value || 'all';
        const q = (document.getElementById('filterLedgerSearch')?.value || '').trim().toLowerCase();

        this.ledgerRows = (this._allLedgerRows || []).filter(r => {
            if (methodFilter !== 'all' && (r.payment_method || '') !== methodFilter) return false;
            if (q) {
                const hay = `${r.invoice_code || ''} ${r.customer_name || ''} ${r.customer_phone || ''} ${r.item_name || ''} ${r.payment_method || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (this.ledgerRows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 30px;">Tidak ada data penerimaan sewa yang cocok dengan filter ini.</td></tr>';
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
                    <td>
                        <div>${esc(r.item_name)}</div>
                        <small style="color: var(--text-muted);">${esc(r.payment_method || 'QRIS')}</small>
                    </td>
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
                    <td colspan="4" style="padding: 14px; text-align: right;">TOTAL (${this.ledgerRows.length} transaksi):</td>
                    <td style="padding: 14px; text-align: right; font-family: monospace;">${this.formatRupiah(sumTotal)}</td>
                    <td style="padding: 14px; text-align: right; font-family: monospace; color: var(--primary);">${this.formatRupiah(sumMasuk)}</td>
                    <td style="padding: 14px; text-align: right; font-family: monospace; color: #ef4444;">${this.formatRupiah(sumSisa)}</td>
                    <td></td>
                </tr>
            `;
        }
    },

    // 2B. ANALITIK KOMPREHENSIF (PER LAYANAN, REKONSILIASI SHIFT, TREN, & PIUTANG)
    async loadAnalytics() {
        const startDate = document.getElementById('filterStartDate')?.value || '';
        const endDate = document.getElementById('filterEndDate')?.value || '';
        const cacheKey = `rep_analytics_${startDate}_${endDate}`;

        const applyAll = (data) => {
            if (!data) return;
            this._latestAnalytics = data;
            this.renderInsights(data);
            this.renderByItem(data.by_item || []);
            this.renderByPaymentMethod(data.by_payment_method || []);
            this.renderMonthlyTrend(data.monthly_trend || []);
            this.renderTopCustomers(data.top_customers || []);
            this.renderReceivables(data.unpaid_list || []);
        };

        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;
        if (cached) applyAll(cached);

        try {
            let endpoint = 'api/reports.php?action=analytics';
            if (startDate && endDate) endpoint += `&start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`;
            const url = window.resolveApi ? window.resolveApi(endpoint) : `../${endpoint}`;
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();
            if (result.status === 'success' && result.data) {
                if (window.SsmCache) SsmCache.set(cacheKey, result.data);
                applyAll(result.data);
            }
        } catch (e) {
            console.error('Gagal memuat analitik laporan:', e);
        }
    },

    renderInsights(data) {
        const s = data.summary || {};
        const topItem = (data.by_item && data.by_item[0]) ? data.by_item[0] : null;
        const topMethod = (data.by_payment_method && data.by_payment_method[0]) ? data.by_payment_method[0] : null;

        const rateEl = document.getElementById('repCollectionRate');
        const avgEl = document.getElementById('repAvgOrder');
        const tunaiEl = document.getElementById('repCashDrawerTunai');
        const digitalEl = document.getElementById('repDigitalIn');
        const textEl = document.getElementById('repInsightText');

        if (rateEl) {
            rateEl.textContent = `${s.collection_rate_pct || 0}%`;
            rateEl.style.color = (s.collection_rate_pct || 0) >= 85 ? 'var(--palette-green)' : 'var(--palette-orange)';
        }
        if (avgEl) avgEl.textContent = this.formatRupiah(s.avg_order_value || 0);
        if (tunaiEl) tunaiEl.textContent = this.formatRupiah(s.cash_drawer_tunai || 0);
        if (digitalEl) digitalEl.textContent = this.formatRupiah(s.digital_qris_bank || 0);

        if (textEl) {
            if (!s.total_sessions) {
                textEl.textContent = 'Belum ada transaksi sewa pada rentang tanggal yang dipilih.';
                return;
            }
            const esc = window.escapeHtml || (x => String(x || ''));
            const itemTxt = topItem ? ` Layanan terlaris: <strong>${esc(topItem.item_name)}</strong> (${topItem.share_pct}% omzet).` : '';
            const methodTxt = topMethod ? ` Kanal kas terbesar: <strong>${esc(topMethod.method)}</strong> (${this.formatRupiah(topMethod.cash_in)}).` : '';
            const piutangTxt = (s.receivables || 0) > 0
                ? ` Terdapat <strong>${(s.partial_sessions || 0) + (s.unpaid_sessions || 0)} tagihan</strong> belum lunas senilai <strong style="color: #EF4444;">${this.formatRupiah(s.receivables)}</strong>.`
                : ' Seluruh tagihan periode ini sudah lunas 100%.';
            textEl.innerHTML = `Dari <strong>${s.total_sessions} sesi</strong> (${this.formatRupiah(s.total_omzet)} total omzet), tingkat kas tertagih mencapai <strong>${s.collection_rate_pct}%</strong>.${itemTxt}${methodTxt}${piutangTxt}`;
        }
    },

    renderByItem(items) {
        const wrap = document.getElementById('repByItemWrap');
        if (!wrap) return;
        if (!items || items.length === 0) {
            wrap.innerHTML = '<p style="color: var(--text-muted); font-size: 12.5px;">Belum ada data layanan pada periode ini.</p>';
            return;
        }
        const esc = window.escapeHtml || (s => String(s || ''));
        wrap.innerHTML = items.map((it, idx) => `
            <div class="rep-bar-item">
                <div class="rep-bar-head">
                    <div>
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                            <strong style="font-size: 13px; color: var(--text-dark);">${esc(it.item_name)}</strong>
                            ${idx === 0 ? '<span class="badge badge-lunas" style="font-size: 9.5px; padding: 2px 6px;">#1 Terlaris</span>' : ''}
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                            ${it.sessions} sesi &bull; ${it.hours} jam (avg ${it.avg_hours || 0}j/sesi) &bull; ROI <strong style="color: var(--text-dark);">${this.formatRupiah(it.rev_per_hour || 0)}/jam</strong>
                        </div>
                    </div>
                    <div style="text-align: right;">
                        <strong style="font-family: monospace; color: var(--primary); font-size: 13px;">${this.formatRupiah(it.omzet)}</strong>
                        <div style="font-size: 11px; color: var(--text-muted);">${it.share_pct}%</div>
                    </div>
                </div>
                <div class="rep-progress-track">
                    <div class="rep-progress-fill" style="width: ${Math.min(100, Math.max(4, it.share_pct))}%;"></div>
                </div>
            </div>
        `).join('');
    },

    renderByPaymentMethod(methods) {
        const wrap = document.getElementById('repByMethodWrap');
        if (!wrap) return;
        if (!methods || methods.length === 0) {
            wrap.innerHTML = '<p style="color: var(--text-muted); font-size: 12.5px;">Belum ada data pembayaran pada periode ini.</p>';
            return;
        }
        const esc = window.escapeHtml || (s => String(s || ''));
        const colors = ['#E8226C', '#10B981', '#0284C7', '#F59E0B'];
        const totalIn = methods.reduce((s, m) => s + (m.cash_in || 0), 0);
        const radius = 36;
        const circ = 2 * Math.PI * radius;
        let offset = 0;

        const donutSvg = totalIn > 0
            ? `<svg width="98" height="98" viewBox="0 0 100 100" style="flex-shrink: 0;">
                    <circle cx="50" cy="50" r="${radius}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="14"></circle>
                    ${methods.map((m, idx) => {
                        const dash = ((m.cash_in || 0) / totalIn) * circ;
                        const el = `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="${colors[idx % colors.length]}" stroke-width="14" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 50 50)"></circle>`;
                        offset += dash;
                        return el;
                    }).join('')}
                </svg>`
            : '';

        wrap.innerHTML = `
            <div style="display: flex; align-items: center; gap: 16px; flex-wrap: wrap;">
                ${donutSvg}
                <div style="flex: 1; min-width: 210px; display: flex; flex-direction: column; gap: 8px;">
                    ${methods.map((m, idx) => `
                        <div class="rep-method-card" style="padding: 9px 12px;">
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <span style="width: 9px; height: 9px; border-radius: 50%; background: ${colors[idx % colors.length]}; flex-shrink: 0;"></span>
                                <div>
                                    <strong style="font-size: 12.5px; color: var(--text-dark);">${esc(m.method)}</strong>
                                    <div style="font-size: 11px; color: var(--text-muted);">${m.sessions} trx (${m.share_pct}%)</div>
                                </div>
                            </div>
                            <div style="text-align: right;">
                                <div style="font-family: monospace; font-weight: 800; color: var(--palette-green); font-size: 13px;">+${this.formatRupiah(m.cash_in)}</div>
                                ${m.receivables > 0 ? `<div style="font-size: 10.5px; color: #EF4444; font-family: monospace;">Piutang: ${this.formatRupiah(m.receivables)}</div>` : '<div style="font-size: 10.5px; color: var(--text-muted);">Semua Lunas</div>'}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    },

    renderMonthlyTrend(trend) {
        const wrap = document.getElementById('repTrendWrap');
        if (!wrap) return;
        if (!trend || trend.length === 0) {
            wrap.innerHTML = '<p style="color: var(--text-muted); font-size: 12.5px;">Belum ada riwayat tren bulanan.</p>';
            return;
        }
        const recent = trend.slice(-6);
        const maxVal = Math.max(...recent.map(t => t.omzet || 0), 1);
        const esc = window.escapeHtml || (s => String(s || ''));

        wrap.innerHTML = `
            <div style="display: flex; gap: 14px; font-size: 11px; color: var(--text-muted); margin-bottom: 12px; flex-wrap: wrap;">
                <span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 10px; height: 10px; border-radius: 3px; background: #10B981;"></span> Kas Masuk Riil</span>
                <span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 10px; height: 10px; border-radius: 3px; background: #EF4444;"></span> Sisa Piutang</span>
                <span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 10px; height: 10px; border-radius: 3px; background: rgba(232, 34, 108, 0.35);"></span> Total Omzet</span>
            </div>
            <div class="mini-bars-grid" style="min-height: 148px;">
                ${recent.map(t => {
                    const omzetH = Math.max(8, Math.round(((t.omzet || 0) / maxVal) * 100));
                    const cashH = Math.max(4, Math.round(((t.cash_in || 0) / maxVal) * 100));
                    const piutangH = (t.receivables || 0) > 0 ? Math.max(4, Math.round(((t.receivables || 0) / maxVal) * 100)) : 0;
                    return `
                        <div class="mini-bar-col" title="${esc(t.month)}: Omzet ${this.formatRupiah(t.omzet)} | Kas Masuk ${this.formatRupiah(t.cash_in)} | Piutang ${this.formatRupiah(t.receivables || 0)}">
                            <div class="mini-bar-dual-tracks">
                                <div class="mini-bar-track" style="width: 12px;"><div class="mini-bar-fill" style="height: ${omzetH}%; background: rgba(232, 34, 108, 0.45);"></div></div>
                                <div class="mini-bar-track" style="width: 12px;"><div class="mini-bar-fill" style="height: ${cashH}%; background: #10B981;"></div></div>
                                ${piutangH > 0 ? `<div class="mini-bar-track" style="width: 10px;"><div class="mini-bar-fill" style="height: ${piutangH}%; background: #EF4444;"></div></div>` : ''}
                            </div>
                            <span class="mini-bar-val" style="font-size: 10px;">${this.formatRupiah(t.cash_in)}</span>
                            <span class="mini-bar-lbl">${esc(t.month)} (${t.sessions}x)</span>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    },

    renderTopCustomers(customers) {
        const wrap = document.getElementById('repTopCustomersWrap');
        if (!wrap) return;
        if (!customers || customers.length === 0) {
            wrap.innerHTML = '<p style="color: var(--text-muted); font-size: 12.5px;">Belum ada data pelanggan pada periode ini.</p>';
            return;
        }
        const esc = window.escapeHtml || (s => String(s || ''));
        wrap.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 8px;">
                ${customers.map((c, idx) => `
                    <div class="rep-method-card" style="padding: 9px 12px;">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <div style="width: 26px; height: 26px; border-radius: 50%; background: ${idx === 0 ? '#E8226C' : 'var(--bg-card)'}; color: ${idx === 0 ? '#FFFFFF' : 'var(--text-dark)'}; border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; flex-shrink: 0;">
                                #${idx + 1}
                            </div>
                            <div>
                                <strong style="font-size: 13px; color: var(--text-dark);">${esc(c.customer_name)}</strong>
                                <div style="font-size: 11px; color: var(--text-muted);">${c.sessions} sesi &bull; ${c.total_hours} jam</div>
                            </div>
                        </div>
                        <div style="text-align: right;">
                            <strong style="font-family: monospace; font-size: 13px; color: var(--primary);">${this.formatRupiah(c.total_spend)}</strong>
                            <div>
                                ${c.unpaid_amount > 0
                                    ? `<span style="font-size: 10.5px; color: #EF4444; font-weight: 700;">Sisa ${this.formatRupiah(c.unpaid_amount)}</span>`
                                    : '<span style="font-size: 10.5px; color: var(--palette-green); font-weight: 700;">100% Lunas</span>'}
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    },

    renderReceivables(list) {
        const wrap = document.getElementById('repReceivablesWrap');
        const badgeCount = document.getElementById('repUnpaidBadgeCount');
        if (badgeCount) {
            badgeCount.textContent = `${(list || []).length} Tagihan Aktif`;
            badgeCount.className = `badge ${(list || []).length > 0 ? 'badge-belum' : 'badge-lunas'}`;
        }
        if (!wrap) return;
        if (!list || list.length === 0) {
            wrap.innerHTML = '<div style="padding: 16px; border-radius: 12px; background: rgba(16, 185, 129, 0.10); border: 1px solid rgba(16, 185, 129, 0.3); color: var(--palette-green); font-size: 12.5px; font-weight: 700; text-align: center;">Bagus! Tidak ada piutang yang tertunggak pada periode ini.</div>';
            return;
        }
        const esc = window.escapeHtml || (s => String(s || ''));
        wrap.innerHTML = `
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 10px;">
                ${list.slice(0, 12).map(r => {
                    let cleanPhone = String(r.customer_phone || '').replace(/\D/g, '');
                    if (cleanPhone.startsWith('0')) cleanPhone = '62' + cleanPhone.slice(1);
                    else if (cleanPhone.startsWith('8')) cleanPhone = '62' + cleanPhone;
                    const msg = `Halo kak ${r.customer_name || ''}, kami dari Singgah Sana Musik mengingatkan sisa pelunasan sewa *${r.item_name}* (Invoice *${r.invoice_code}*, jadwal ${r.booking_date} ${r.start_time} WIB) sebesar *${this.formatRupiah(r.sisa_tagihan)}* (${r.payment_status}). Terima kasih!`;
                    const waLink = cleanPhone.length >= 10 ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}` : '';
                    return `
                        <div class="rep-method-card" style="border-left: 3.5px solid #EF4444; align-items: flex-start;">
                            <div style="min-width: 0;">
                                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                    <strong style="font-size: 13px; color: var(--text-dark);">${esc(r.customer_name)}</strong>
                                    <span class="badge ${r.payment_status === 'DP' ? 'badge-dp' : 'badge-belum'}" style="font-size: 10px; padding: 2px 6px;">${esc(r.payment_status)}</span>
                                    ${r.is_expired ? '<span class="badge badge-belum" style="font-size: 9.5px; padding: 2px 6px;">Sesi Selesai</span>' : ''}
                                </div>
                                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 3px;">${esc(r.invoice_code)} &bull; ${esc(r.item_name)}</div>
                                <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${esc(r.booking_date)} (${esc(r.start_time)} WIB) &bull; Metode: ${esc(r.payment_method)}</div>
                            </div>
                            <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex-shrink: 0;">
                                <strong style="font-family: monospace; color: #EF4444; font-size: 13.5px;">Sisa ${this.formatRupiah(r.sisa_tagihan)}</strong>
                                <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
                                    <button type="button" onclick="ReportsApp.markPaidLunas(${Number(r.id)}, '${esc(r.customer_name)}', '${esc(r.booking_status)}', ${Number(r.sisa_tagihan)})" class="liquid-glass-pill rental-btn-finish" style="font-size: 11px; padding: 4px 10px; display:inline-flex; align-items:center; gap:4px;">
                                        ${window.SsmIcons ? window.SsmIcons.check(11) : ''} <span>Lunasi</span>
                                    </button>
                                    ${waLink ? `<a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn-wa-pill btn-wa-pill-sm" style="font-size: 11px; padding: 4px 9px;">Tagih WA</a>` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    },

    async markPaidLunas(bookingId, customerName, currentBookingStatus, sisaAmount) {
        if (!confirm(`Konfirmasi pelunasan tagihan atas nama "${customerName}" sebesar ${this.formatRupiah(sisaAmount)}? Status pembayaran akan diubah menjadi LUNAS.`)) {
            return;
        }
        const formData = new FormData();
        formData.append('id', bookingId);
        formData.append('payment_status', 'Lunas');
        if (currentBookingStatus) formData.append('booking_status', currentBookingStatus);

        try {
            const url = window.resolveApi ? window.resolveApi('api/bookings.php?action=update_status') : '../api/bookings.php?action=update_status';
            const res = await fetch(url, {
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {},
                body: formData
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) {
                    SsmCache.clearPrefix('rep_');
                    SsmCache.clearPrefix('admin_');
                    SsmCache.clearPrefix('acc_');
                }
                alert(`Pelunasan untuk ${customerName} berhasil disimpan!`);
                await Promise.all([this.loadSummary(), this.loadLedger(), this.loadAnalytics()]);
            } else {
                alert(result.message || 'Gagal memperbarui status pembayaran.');
            }
        } catch (e) {
            alert('Kesalahan jaringan saat memperbarui status pembayaran.');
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
        const methodTotals = {};

        rows.forEach((r) => {
            sumTagihan += parseFloat(r.total_price) || 0;
            const masuk = parseFloat(r.uang_masuk) || 0;
            sumKasMasuk += masuk;
            sumPiutang += parseFloat(r.sisa_tagihan) || 0;
            sumJam += parseFloat(r.duration_hours) || 0;
            if (r.payment_status === 'Lunas') lunasCount += 1;
            const mName = r.payment_method || 'Lainnya';
            methodTotals[mName] = (methodTotals[mName] || 0) + masuk;
        });

        const methodSummaryText = Object.keys(methodTotals).length > 0
            ? Object.entries(methodTotals).map(([k, v]) => `${esc(k)}: <strong>${fmtRp(v)}</strong>`).join(' &bull; ')
            : 'Belum ada penerimaan kas';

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
                <div class="inv-meta-label">Ringkasan Arus Kas &amp; Rekonsiliasi Metode Bayar</div>
                <div class="inv-recipient-name">${rows.length} Sesi Transaksi Sewa (${lunasCount} Lunas)</div>
                <div class="inv-recipient-sub">
                    Akumulasi Pemakaian: ${esc(totalJamDisplay)} &bull; Dicetak oleh: ${esc(adminName)}<br>
                    Kas per Kanal: ${methodSummaryText}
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

