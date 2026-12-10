/**
 * ========================================================
 * ACCOUNTING ERP CONTROLLER - SINGGAH SANA MUSIK
 * Double-Entry Bookkeeping, Jurnal Umum, COA & Neraca Saldo
 * ========================================================
 */

const AccountingApp = {
    currentTab: 'income_statement',
    coaList: [],
    journalRowCount: 0,
    journalSourceFilter: 'all',
    _latestStatements: null,
    _latestOverview: null,
    _allJournals: [],
    _selectedReceivables: new Map(),
    _selectableReceivables: new Map(),

    async init() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
            const isSuper = Auth.isSuperAdmin ? Auth.isSuperAdmin(user) : true;
            const addJournalBtn = document.getElementById('btnAddJournalTop');
            const coaBar = document.getElementById('coaActionBar');
            const expCard = document.getElementById('kpiExpenseCard');
            if (addJournalBtn) addJournalBtn.style.display = isSuper ? '' : 'none';
            if (coaBar) coaBar.style.display = isSuper ? '' : 'none';
            if (expCard && !isSuper) {
                expCard.onclick = null;
                expCard.style.cursor = 'default';
            }
        }
        await Promise.all([
            this.loadOverview(),
            this.loadCOA(),
            this.loadJournals(),
            this.loadStatements(),
            this.loadTrialBalance()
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

    openAddJournalModal() {
        return this.openJournalModal();
    },

    switchTab(tabId) {
        const normalizedTab = tabId === 'trial_balance' ? 'coa' : tabId;
        this.currentTab = normalizedTab;
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.acc-tab-content').forEach(c => c.style.display = 'none');

        const activeBtn = document.getElementById(`tabBtn-${normalizedTab}`);
        const activeContent = document.getElementById(`accTab-${normalizedTab}`);

        if (activeBtn) activeBtn.classList.add('active');
        if (activeContent) activeContent.style.display = 'block';

        if (normalizedTab === 'journals') this.loadJournals();
        if (normalizedTab === 'income_statement' || normalizedTab === 'cash_flow' || normalizedTab === 'balance_sheet') this.loadStatements();
        if (normalizedTab === 'ledger') this.loadAccountLedger();
        if (normalizedTab === 'coa') {
            this.loadCOA();
            this.loadTrialBalance();
        }
    },

    setJournalSourceFilter(src, btnEl) {
        this.journalSourceFilter = src || 'all';
        const wrap = btnEl ? btnEl.parentElement : null;
        if (wrap) wrap.querySelectorAll('.filter-pill-btn').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        this.loadJournals();
    },

    openAccountLedger(kodeAkun) {
        const sel = document.getElementById('ledgerAccountSelect');
        if (sel && kodeAkun) {
            sel.value = kodeAkun;
        }
        this.switchTab('ledger');
    },

    // 1. MEMUAT OVERVIEW STATS & BALANCE CHECK (Dengan Cockpit Ring & Insight)
    async loadOverview() {
        const applyOverview = (d) => {
            if (!d) return;
            this._latestOverview = d;
            const elKas = document.getElementById('statKasBank');
            const elPiutang = document.getElementById('statPiutang');
            const elRev = document.getElementById('statRevenue');
            const elExp = document.getElementById('statExpense');
            const elProfit = document.getElementById('statNetProfit');
            const elBal = document.getElementById('journalBalanceBadge');
            const elGuide = document.getElementById('accGuideText');
            const ringPctEl = document.getElementById('accMarginPct');
            const ringCircle = document.getElementById('accMarginRingCircle');
            const debMini = document.getElementById('statDebitMiniHint');
            const expRatio = document.getElementById('accExpenseRatioHint');

            const rev = Number(d.total_pendapatan || 0);
            const exp = Number(d.total_beban || 0);
            const profit = Number(d.laba_bersih || 0);
            const marginRaw = rev > 0 ? Math.max(-100, Math.min(100, (profit / rev) * 100)) : 0;
            const margin = Math.round(marginRaw * 10) / 10;
            const expPct = rev > 0 ? Math.round((exp / rev) * 1000) / 10 : 0;
            const fmtMargin = (val) => {
                const rounded = Math.round(val * 10) / 10;
                return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
            };

            if (elKas) elKas.textContent = this.formatRupiah(d.kas_bank);
            if (elPiutang) elPiutang.textContent = this.formatRupiah(d.piutang);
            if (elRev) elRev.textContent = this.formatRupiah(rev);
            if (elExp) elExp.textContent = this.formatRupiah(exp);
            if (elProfit) {
                elProfit.textContent = this.formatRupiah(profit);
                elProfit.style.color = profit >= 0 ? 'var(--palette-green)' : '#EF4444';
            }

            if (ringPctEl) {
                const startVal = typeof this._displayedMargin === 'number' ? this._displayedMargin : 0;
                const targetVal = margin;
                if (this._marginAnimRaf) cancelAnimationFrame(this._marginAnimRaf);
                if (Math.abs(startVal - targetVal) < 0.05) {
                    this._displayedMargin = targetVal;
                    ringPctEl.textContent = fmtMargin(targetVal);
                } else {
                    const startTs = performance.now();
                    const duration = 650;
                    const step = (now) => {
                        const t = Math.min(1, (now - startTs) / duration);
                        const eased = 1 - Math.pow(1 - t, 3);
                        const cur = startVal + (targetVal - startVal) * eased;
                        this._displayedMargin = cur;
                        ringPctEl.textContent = fmtMargin(cur);
                        if (t < 1) {
                            this._marginAnimRaf = requestAnimationFrame(step);
                        } else {
                            this._displayedMargin = targetVal;
                            ringPctEl.textContent = fmtMargin(targetVal);
                            this._marginAnimRaf = null;
                        }
                    };
                    this._marginAnimRaf = requestAnimationFrame(step);
                }
            }
            if (ringCircle) {
                const circumference = 219.9;
                const fillPct = Math.max(0, Math.min(100, margin)) / 100;
                ringCircle.style.strokeDashoffset = String(circumference * (1 - fillPct));
                ringCircle.setAttribute('stroke', profit >= 0 ? '#10B981' : '#EF4444');
            }

            if (debMini) {
                debMini.textContent = `Total Debit: ${this.formatRupiah(d.total_debit)}`;
            }
            if (expRatio) {
                expRatio.textContent = `${fmtMargin(expPct)} dari omzet`;
            }

            if (elBal) {
                if (d.is_balanced) {
                    elBal.className = 'badge badge-lunas';
                    elBal.textContent = 'Seimbang';
                } else {
                    elBal.className = 'badge badge-belum';
                    elBal.textContent = `Selisih ${this.formatRupiah(Math.abs(d.total_debit - d.total_kredit))}`;
                }
            }

            if (elGuide) {
                const piutangNote = (d.piutang || 0) > 0
                    ? ` &bull; Piutang belum lunas: <strong>${this.formatRupiah(d.piutang)}</strong>.`
                    : ' &bull; Semua tagihan lunas.';
                elGuide.innerHTML = `${d.is_balanced ? 'Pembukuan seimbang' : '<strong>Ada selisih jurnal</strong>'} &bull; Margin laba <strong>${fmtMargin(margin)}</strong>${piutangNote}`;
            }

            this.renderMixDonut(d);
        };

        const cached = window.SsmCache ? SsmCache.get('acc_overview') : null;
        if (cached) applyOverview(cached);

        try {
            const url = window.resolveApi ? window.resolveApi('api/accounting.php?action=overview') : '../api/accounting.php?action=overview';
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.set('acc_overview', result.data);
                applyOverview(result.data);
            }
        } catch (e) {
            console.error('Gagal load overview accounting:', e);
        }
    },

    // 2. MEMUAT JURNAL UMUM (JOURNALS & LINES)
    async loadJournals() {
        const container = document.getElementById('journalsContainer');
        const tbody = document.getElementById('journalsTableBody');
        if (!container && !tbody) return;

        const search = document.getElementById('searchJournalInput')?.value.trim() || '';
        const cacheKey = `acc_journals_${search || 'all'}`;
        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;

        const renderJournals = (rawRows) => {
            this._allJournals = rawRows || [];
            const keyword = (document.getElementById('searchJournalInput')?.value || '').trim().toLowerCase();
            const srcFilter = this.journalSourceFilter || 'all';
            const rows = this._allJournals.filter(j => {
                const isAuto = Boolean(j.booking_id);
                if (srcFilter === 'auto' && !isAuto) return false;
                if (srcFilter === 'manual' && isAuto) return false;
                if (keyword) {
                    const lineText = (j.lines || []).map(l => `${l.kode_akun} ${l.nama_akun}`).join(' ');
                    const hay = `${j.tanggal || ''} ${j.keterangan || ''} #${j.id || ''} ${lineText}`.toLowerCase();
                    if (!hay.includes(keyword)) return false;
                }
                return true;
            });

            const auditBadgeEl = document.getElementById('accAuditMetaBadge');
            if (auditBadgeEl) {
                auditBadgeEl.textContent = `${this._allJournals.length} Entri Jurnal`;
            }

            if (rows && rows.length > 0) {
                const journalCountEl = document.getElementById('statJournalCount');
                if (journalCountEl) {
                    journalCountEl.textContent = `${this._allJournals.length} Transaksi`;
                }

                if (tbody) {
                    tbody.innerHTML = rows.map(j => {
                        const lines = j.lines || [];
                        if (lines.length === 0) return '';
                        const isAuto = Boolean(j.booking_id);
                        
                        return lines.map((l, lIdx) => {
                            const isFirst = lIdx === 0;
                            const isCredit = parseFloat(l.kredit) > 0;
                            const esc = window.escapeHtml || (s => String(s || ''));
                            return `
                                <tr style="${lIdx === lines.length - 1 ? 'border-bottom: 2px solid var(--border-color);' : 'border-bottom: 1px dashed var(--border-color);'}">
                                    <td style="font-size: 12px; color: var(--text-muted); vertical-align: top; white-space: nowrap;">
                                        ${isFirst ? `<strong>${esc(j.tanggal)}</strong>` : ''}
                                    </td>
                                    <td style="vertical-align: top; min-width: 220px;">
                                        ${isFirst ? `
                                            <div style="font-weight: 700; color: var(--text-dark); line-height: 1.4;">${esc(j.keterangan)}</div>
                                            <div style="display: flex; gap: 6px; margin-top: 4px; flex-wrap: wrap;">
                                                <span class="badge ${isAuto ? 'badge-aktif' : 'badge-dp'}" style="font-size: 9.5px; padding: 2px 6px;">${isAuto ? 'AUTO BOOKING' : 'MANUAL'}</span>
                                                <span class="badge" style="font-family: monospace; font-size: 10px; padding: 2px 6px; background: var(--bg-subtle); color: var(--text-muted);">Ref #${Number(j.id)}</span>
                                            </div>
                                        ` : ''}
                                    </td>
                                    <td style="padding-left: ${isCredit ? '32px' : '16px'}; min-width: 210px;">
                                        <strong style="color: var(--primary); font-family: monospace;">[${esc(l.kode_akun)}]</strong> ${esc(l.nama_akun)}
                                    </td>
                                    <td style="text-align: right; font-family: monospace; color: var(--palette-green); font-weight: 700; white-space: nowrap;">
                                        ${parseFloat(l.debit) > 0 ? this.formatRupiah(l.debit) : '-'}
                                    </td>
                                    <td style="text-align: right; font-family: monospace; color: var(--palette-ruby); font-weight: 700; white-space: nowrap;">
                                        ${parseFloat(l.kredit) > 0 ? this.formatRupiah(l.kredit) : '-'}
                                    </td>
                                </tr>
                            `;
                        }).join('');
                    }).join('');
                }

                if (container) {
                    const esc = window.escapeHtml || (s => String(s || ''));
                    container.innerHTML = rows.map(j => {
                        const linesHtml = (j.lines || []).map(l => `
                            <tr style="border-bottom: 1px dashed var(--border-color); font-size: 13px;">
                                <td style="padding: 8px 12px; ${parseFloat(l.kredit) > 0 ? 'padding-left: 36px;' : ''}">
                                    <strong>[${esc(l.kode_akun)}]</strong> ${esc(l.nama_akun)}
                                </td>
                                <td style="padding: 8px 12px; text-align: right; font-family: monospace; color: var(--primary);">
                                    ${parseFloat(l.debit) > 0 ? this.formatRupiah(l.debit) : '-'}
                                </td>
                                <td style="padding: 8px 12px; text-align: right; font-family: monospace; color: #b91c1c;">
                                    ${parseFloat(l.kredit) > 0 ? this.formatRupiah(l.kredit) : '-'}
                                </td>
                            </tr>
                        `).join('');

                        return `
                            <div class="card" style="margin-bottom: 16px; padding: 18px;">
                                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; border-bottom: 1px solid var(--border-color); padding-bottom: 10px;">
                                    <div>
                                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">
                                            Tanggal: ${esc(j.tanggal)}
                                        </span>
                                        <h4 style="font-size: 15px; margin-top: 2px;">${esc(j.keterangan)}</h4>
                                    </div>
                                    <span class="badge badge-info" style="font-family: monospace;">Ref #${Number(j.id)}</span>
                                </div>
                                <table style="width: 100%; border-collapse: collapse;">
                                    <thead>
                                        <tr style="background: var(--bg-subtle); font-size: 11px; text-transform: uppercase; color: var(--text-muted);">
                                            <th style="padding: 6px 12px; text-align: left;">Akun Akuntansi</th>
                                            <th style="padding: 6px 12px; text-align: right;">Debit</th>
                                            <th style="padding: 6px 12px; text-align: right;">Kredit</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${linesHtml}
                                    </tbody>
                                </table>
                            </div>
                        `;
                    }).join('');
                }
            } else {
                if (tbody) {
                    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 32px;">Belum ada entri jurnal umum tercatat.</td></tr>';
                }
                if (container) {
                    container.innerHTML = '<p style="text-align: center; color: var(--text-muted); padding: 30px;">Belum ada entri jurnal umum.</p>';
                }
            }
        };

        if (cached) {
            renderJournals(cached);
        } else {
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 32px;">Memuat buku jurnal umum dari database...</td></tr>';
            }
            if (container) {
                container.innerHTML = '<p style="text-align: center; color: var(--text-muted); padding: 20px;">Memuat entri jurnal umum...</p>';
            }
        }

        try {
            const endpoint = `api/accounting.php?action=journals&search=${encodeURIComponent(search)}`;
            const url = window.resolveApi ? window.resolveApi(endpoint) : `../${endpoint}`;
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.set(cacheKey, result.data || []);
                renderJournals(result.data || []);
            }
        } catch (e) {
            if (!cached) {
                if (tbody) tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #ef4444; padding: 32px;">Gagal memuat jurnal dari database.</td></tr>';
                if (container) container.innerHTML = '<p style="text-align: center; color: #ef4444;">Gagal memuat jurnal dari database.</p>';
            }
        }
    },

    // 3. MEMUAT CHART OF ACCOUNTS (COA)
    async loadCOA() {
        const tbody = document.getElementById('coaTableBody');
        if (!tbody) return;

        const renderCoa = (list) => {
            this.coaList = list || [];
            const esc = window.escapeHtml || (s => String(s || ''));
            const ledgerSel = document.getElementById('ledgerAccountSelect');
            if (ledgerSel) {
                const prev = ledgerSel.value || '111';
                ledgerSel.innerHTML = this.coaList.map(acc => `
                    <option value="${esc(acc.kode_akun)}" ${String(acc.kode_akun) === String(prev) ? 'selected' : ''}>
                        [${esc(acc.kode_akun)}] ${esc(acc.nama_akun)}
                    </option>
                `).join('');
            }
            tbody.innerHTML = this.coaList.map(acc => `
                <tr>
                    <td style="white-space: nowrap;"><strong style="color: var(--primary); font-family: monospace;">${esc(acc.kode_akun)}</strong></td>
                    <td style="min-width: 190px;"><strong>${esc(acc.nama_akun)}</strong></td>
                    <td style="white-space: nowrap;"><span class="badge" style="text-transform: uppercase; font-size: 11px;">${esc(acc.tipe_akun)}</span></td>
                    <td style="text-transform: uppercase; font-size: 12px; font-weight: 700; white-space: nowrap;">${esc(acc.saldo_normal)}</td>
                    <td style="text-align: right; font-family: monospace; font-size: 12px; white-space: nowrap;">${this.formatRupiah(acc.mutasi_debit)} / ${this.formatRupiah(acc.mutasi_kredit)}</td>
                    <td style="text-align: right; font-family: monospace; font-weight: 700; white-space: nowrap; color: ${acc.saldo_akhir >= 0 ? 'var(--palette-green)' : '#ef4444'};">
                        ${this.formatRupiah(acc.saldo_akhir)}
                    </td>
                </tr>
            `).join('');
        };

        const cached = window.SsmCache ? SsmCache.get('acc_coa') : null;
        if (cached) {
            renderCoa(cached);
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 20px;">Memuat Chart of Accounts...</td></tr>';
        }

        try {
            const url = window.resolveApi ? window.resolveApi('api/accounting.php?action=coa') : '../api/accounting.php?action=coa';
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.set('acc_coa', result.data || []);
                renderCoa(result.data || []);
            }
        } catch (e) {
            if (!cached) tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #ef4444;">Gagal memuat COA.</td></tr>';
        }
    },

    // 4. MEMUAT TRIAL BALANCE (NERACA SALDO)
    async loadTrialBalance() {
        const tbody = document.getElementById('tbTableBody') || document.getElementById('trialBalanceTableBody');
        const tfoot = document.getElementById('trialBalanceTableFoot');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">Menghitung neraca saldo...</td></tr>';

        try {
            const url = window.resolveApi ? window.resolveApi('api/accounting.php?action=trial_balance') : '../api/accounting.php?action=trial_balance';
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success') {
                const list = result.data || result.trial_balance || [];
                const esc = window.escapeHtml || (s => String(s || ''));
                tbody.innerHTML = list.map(r => `
                    <tr>
                        <td style="font-family: monospace; white-space: nowrap;"><strong>${esc(r.kode_akun)}</strong></td>
                        <td style="min-width: 190px;"><strong>${esc(r.nama_akun)}</strong> <small style="color: var(--text-muted); text-transform: uppercase;">(${esc(r.tipe_akun)})</small></td>
                        <td style="text-align: right; font-family: monospace; font-weight: 700; white-space: nowrap; color: var(--palette-green);">
                            ${(r.final_debit || r.debit) > 0 ? this.formatRupiah(r.final_debit || r.debit) : '-'}
                        </td>
                        <td style="text-align: right; font-family: monospace; font-weight: 700; white-space: nowrap; color: var(--palette-ruby);">
                            ${(r.final_kredit || r.kredit) > 0 ? this.formatRupiah(r.final_kredit || r.kredit) : '-'}
                        </td>
                    </tr>
                `).join('');

                // Render Footer Row
                const grandDebit = result.grand_debit || 0;
                const grandKredit = result.grand_kredit || 0;
                const isBalanced = result.is_balanced;

                const summaryRow = document.createElement('tr');
                summaryRow.style.background = 'var(--bg-subtle)';
                summaryRow.style.fontWeight = '800';
                summaryRow.style.borderTop = '2px solid var(--border-color)';
                summaryRow.innerHTML = `
                    <td colspan="2" style="padding: 14px; text-align: right;">TOTAL NERACA SALDO:</td>
                    <td style="padding: 14px; text-align: right; font-family: monospace; color: var(--palette-green); font-size: 15px;">
                        ${this.formatRupiah(grandDebit)}
                    </td>
                    <td style="padding: 14px; text-align: right; font-family: monospace; color: var(--palette-ruby); font-size: 15px;">
                        ${this.formatRupiah(grandKredit)}
                    </td>
                `;
                tbody.appendChild(summaryRow);

                const badgeRow = document.createElement('tr');
                badgeRow.innerHTML = `
                    <td colspan="4" style="padding: 12px 14px; text-align: center; background: ${isBalanced ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)'}; color: ${isBalanced ? 'var(--palette-green)' : '#ef4444'}; font-weight: 800; border: 1.5px solid ${isBalanced ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'};">
                        <span style="display:inline-flex;align-items:center;gap:6px;">
                            ${isBalanced ? `${window.SsmIcons.checkCircle(14)} NERACA SALDO SEIMBANG` : `${window.SsmIcons.alertTriangle(14)} NERACA SALDO BELUM SEIMBANG`}
                        </span>
                    </td>
                `;
                tbody.appendChild(badgeRow);
            }
        } catch (e) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #ef4444;">Gagal memuat neraca saldo.</td></tr>';
        }
    },

    bindEvents() {
        const searchInput = document.getElementById('searchJournalInput');
        if (searchInput && !searchInput._bound) {
            searchInput._bound = true;
            searchInput.addEventListener('input', () => this.loadJournals());
        }

        const coaForm = document.getElementById('coaModalForm');
        if (coaForm && !coaForm._bound) {
            coaForm._bound = true;
        }

        if (!this._liveRefreshBound) {
            this._liveRefreshBound = true;
            const refreshOverviewSilent = () => {
                if (document.visibilityState === 'visible') {
                    this.loadOverview();
                }
            };
            document.addEventListener('visibilitychange', refreshOverviewSilent);
            window.addEventListener('focus', refreshOverviewSilent);
            this._liveRefreshTimer = setInterval(refreshOverviewSilent, 20000);
        }
    },

    // ========================================================
    // 4B. VISUAL CHARTS, LABA RUGI, ARUS KAS & NERACA KEUANGAN
    // ========================================================
    renderMixDonut(d) {
        const wrap = document.getElementById('accMixDonutWrap');
        if (!wrap || !d) return;
        const kas = Math.max(0, Number(d.kas_bank || 0));
        const piutang = Math.max(0, Number(d.piutang || 0));
        const beban = Math.max(0, Number(d.total_beban || 0));
        const segments = [
            { label: 'Saldo Kas Masuk (111)', value: kas, color: '#10B981' },
            { label: 'Piutang Belum Lunas (112)', value: piutang, color: '#F59E0B' },
            { label: 'Beban Operasional (5xx)', value: beban, color: '#E8226C' }
        ];
        const total = segments.reduce((s, x) => s + x.value, 0);
        if (total <= 0) {
            wrap.innerHTML = '<p style="font-size: 12px; color: var(--text-muted);">Belum ada data komposisi keuangan.</p>';
            return;
        }

        const radius = 38;
        const circ = 2 * Math.PI * radius;
        let offset = 0;
        const circlesHtml = segments.map(seg => {
            const pct = seg.value / total;
            const dash = pct * circ;
            const el = `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="${seg.color}" stroke-width="14" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 50 50)"></circle>`;
            offset += dash;
            return el;
        }).join('');

        wrap.innerHTML = `
            <div class="svg-donut-layout">
                <svg width="112" height="112" viewBox="0 0 100 100" style="flex-shrink: 0;">
                    <circle cx="50" cy="50" r="${radius}" fill="none" stroke="rgba(148,163,184,0.15)" stroke-width="14"></circle>
                    ${circlesHtml}
                </svg>
                <div class="svg-donut-legend">
                    ${segments.map(seg => {
                        const pct = Math.round((seg.value / total) * 1000) / 10;
                        return `
                            <div class="svg-legend-row">
                                <span style="display: inline-flex; align-items: center; gap: 7px;">
                                    <span style="width: 9px; height: 9px; border-radius: 50%; background: ${seg.color}; flex-shrink: 0;"></span>
                                    <span style="font-size: 12px; color: var(--text-dark);">${seg.label}</span>
                                </span>
                                <span style="font-family: monospace; font-size: 12px; font-weight: 700; color: var(--text-dark);">
                                    ${this.formatRupiah(seg.value)} <small style="color: var(--text-muted);">(${pct}%)</small>
                                </span>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    },

    renderDailyFlowChart(cf) {
        const wrap = document.getElementById('accDailyFlowWrap');
        if (!wrap) return;
        const days = (cf && Array.isArray(cf.daily_activity)) ? cf.daily_activity : [];
        if (days.length === 0) {
            wrap.innerHTML = '<p style="font-size: 12px; color: var(--text-muted);">Belum ada aktivitas mutasi harian pada periode ini.</p>';
            return;
        }
        const maxVal = Math.max(...days.map(d => Math.max(d.total_debit || 0, Math.abs(d.cash_net || 0))), 1);
        wrap.innerHTML = `
            <div class="mini-bars-grid">
                ${days.map(d => {
                    const volPct = Math.max(8, Math.round(((d.total_debit || 0) / maxVal) * 100));
                    const cashNet = d.cash_net || 0;
                    const cashColor = cashNet >= 0 ? '#10B981' : '#EF4444';
                    const esc = window.escapeHtml || (s => String(s || ''));
                    return `
                        <div class="mini-bar-col" title="${esc(d.tanggal)}: Mutasi ${this.formatRupiah(d.total_debit)} | Kas Bersih ${this.formatRupiah(cashNet)} (${d.entries} jurnal)">
                            <div class="mini-bar-track">
                                <div class="mini-bar-fill" style="height: ${volPct}%; background: ${cashColor};"></div>
                            </div>
                            <span class="mini-bar-val">${d.entries}x</span>
                            <span class="mini-bar-lbl">${esc(String(d.tanggal).slice(5))}</span>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    },

    async loadStatements() {
        const startDate = document.getElementById('stmtStartDate')?.value || '';
        const endDate = document.getElementById('stmtEndDate')?.value || '';
        const cacheKey = `acc_stmt_${startDate}_${endDate}`;

        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;
        if (cached) {
            this._latestStatements = cached;
            this.renderIncomeStatement(cached.income_statement);
            this.renderBalanceSheet(cached.balance_sheet);
            this.renderCashFlow(cached.cash_flow);
            this.renderDailyFlowChart(cached.cash_flow);
        }

        try {
            let endpoint = 'api/accounting.php?action=statements';
            if (startDate) endpoint += `&start_date=${encodeURIComponent(startDate)}`;
            if (endDate) endpoint += `&end_date=${encodeURIComponent(endDate)}`;
            const url = window.resolveApi ? window.resolveApi(endpoint) : `../${endpoint}`;
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();
            if (result.status === 'success' && result.data) {
                this._latestStatements = result.data;
                if (window.SsmCache) SsmCache.set(cacheKey, result.data);
                this.renderIncomeStatement(result.data.income_statement);
                this.renderBalanceSheet(result.data.balance_sheet);
                this.renderCashFlow(result.data.cash_flow);
                this.renderDailyFlowChart(result.data.cash_flow);
            }
        } catch (e) {
            console.error('Gagal memuat laporan akuntansi:', e);
        }
    },

    renderCashFlow(cf) {
        const wrap = document.getElementById('cashFlowBody');
        if (!wrap || !cf) return;
        const isPos = (cf.net_cash_change || 0) >= 0;
        wrap.innerHTML = `
            <div class="fin-stmt-grid">
                <div class="fin-stmt-box">
                    <div class="fin-stmt-head" style="color: var(--palette-green);">
                        <span>1. ARUS KAS AKTIVITAS OPERASIONAL</span>
                        <strong>${this.formatRupiah(cf.net_operating)}</strong>
                    </div>
                    <div class="fin-stmt-row">
                        <span>Kas Masuk dari Sewa Studio &amp; Pelunasan Piutang</span>
                        <strong style="font-family: monospace; color: var(--palette-green);">+ ${this.formatRupiah(cf.operating_inflows)}</strong>
                    </div>
                    <div class="fin-stmt-row">
                        <span>Kas Keluar untuk Beban Operasional &amp; Perawatan</span>
                        <strong style="font-family: monospace; color: var(--palette-ruby);">- ${this.formatRupiah(cf.operating_outflows)}</strong>
                    </div>
                </div>
                <div class="fin-stmt-box">
                    <div class="fin-stmt-head" style="color: var(--accent-cyan);">
                        <span>2. AKTIVITAS PENDANAAN &amp; POSISI SALDO KAS</span>
                        <strong>${this.formatRupiah(cf.net_financing)}</strong>
                    </div>
                    <div class="fin-stmt-row">
                        <span>Kas Masuk dari Setoran Modal / Kewajiban</span>
                        <strong style="font-family: monospace; color: var(--palette-green);">+ ${this.formatRupiah(cf.financing_inflows)}</strong>
                    </div>
                    <div class="fin-stmt-row">
                        <span>Kas Keluar untuk Pengambilan Modal / Prive / Utang</span>
                        <strong style="font-family: monospace; color: var(--palette-ruby);">- ${this.formatRupiah(cf.financing_outflows)}</strong>
                    </div>
                    <div class="fin-stmt-row">
                        <span>Saldo Kas Awal Periode</span>
                        <strong style="font-family: monospace;">${this.formatRupiah(cf.opening_cash)}</strong>
                    </div>
                </div>
            </div>
            <div class="fin-stmt-total-bar ${isPos ? 'fin-positive' : 'fin-negative'}">
                <div>
                    <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;">
                        SALDO KAS AKHIR PERIODE (AKUN 111)
                    </div>
                    <div style="font-size: 12.5px; margin-top: 3px;">
                        Perubahan Kas Bersih: <strong>${cf.net_cash_change >= 0 ? '+' : ''}${this.formatRupiah(cf.net_cash_change)}</strong> (Kas Awal ${this.formatRupiah(cf.opening_cash)} + Kenaikan/Penurunan Kas)
                    </div>
                </div>
                <div style="font-family: var(--font-heading); font-size: 26px; font-weight: 900; font-variant-numeric: tabular-nums;">
                    ${this.formatRupiah(cf.closing_cash)}
                </div>
            </div>
        `;
    },

    renderIncomeStatement(inc) {
        const wrap = document.getElementById('incomeStatementBody');
        if (!wrap || !inc) return;
        const esc = window.escapeHtml || (s => String(s || ''));
        const isProfit = (inc.net_profit || 0) >= 0;

        const revRows = (inc.revenue_items || []).length > 0
            ? inc.revenue_items.map(r => `
                <div class="fin-stmt-row">
                    <span><strong style="font-family: monospace; color: var(--primary);">[${esc(r.kode_akun)}]</strong> ${esc(r.nama_akun)}</span>
                    <strong style="font-family: monospace; color: var(--palette-green);">${this.formatRupiah(r.saldo)}</strong>
                </div>
            `).join('')
            : '<div class="fin-stmt-empty">Belum ada akun pendapatan tercatat pada periode ini.</div>';

        const expRows = (inc.expense_items || []).length > 0
            ? inc.expense_items.map(r => `
                <div class="fin-stmt-row">
                    <span><strong style="font-family: monospace; color: var(--primary);">[${esc(r.kode_akun)}]</strong> ${esc(r.nama_akun)}</span>
                    <strong style="font-family: monospace; color: var(--palette-ruby);">${this.formatRupiah(r.saldo)}</strong>
                </div>
            `).join('')
            : '<div class="fin-stmt-empty">Belum ada beban operasional dicatat (gunakan "+ Buat Jurnal / Catat Beban" untuk mencatat pengeluaran listrik, sewa, atau perawatan alat).</div>';

        wrap.innerHTML = `
            <div class="fin-stmt-grid">
                <div class="fin-stmt-box">
                    <div class="fin-stmt-head" style="color: var(--palette-green);">
                        <span>A. PENDAPATAN USAHA (REVENUE)</span>
                        <strong>${this.formatRupiah(inc.total_revenue)}</strong>
                    </div>
                    ${revRows}
                </div>
                <div class="fin-stmt-box">
                    <div class="fin-stmt-head" style="color: var(--palette-ruby);">
                        <span>B. BEBAN OPERASIONAL (EXPENSE)</span>
                        <strong>${this.formatRupiah(inc.total_expense)}</strong>
                    </div>
                    ${expRows}
                </div>
            </div>
            <div class="fin-stmt-total-bar ${isProfit ? 'fin-positive' : 'fin-negative'}">
                <div>
                    <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.85;">
                        ${isProfit ? 'LABA BERSIH OPERASIONAL (NET PROFIT)' : 'RUGI BERSIH OPERASIONAL'}
                    </div>
                    <div style="font-size: 12.5px; margin-top: 3px; opacity: 0.9;">
                        Margin Keuntungan: <strong>${inc.profit_margin_pct || 0}%</strong> &bull; Selisih antara Total Pendapatan dikurangi Total Beban.
                    </div>
                </div>
                <div style="font-family: var(--font-heading); font-size: 26px; font-weight: 900; font-variant-numeric: tabular-nums;">
                    ${this.formatRupiah(inc.net_profit)}
                </div>
            </div>
        `;
    },

    renderBalanceSheet(bs) {
        const wrap = document.getElementById('balanceSheetBody');
        if (!wrap || !bs) return;
        const esc = window.escapeHtml || (s => String(s || ''));

        const mapRows = (items, color) => (items && items.length > 0)
            ? items.map(r => `
                <div class="fin-stmt-row">
                    <span><strong style="font-family: monospace; color: var(--primary);">[${esc(r.kode_akun)}]</strong> ${esc(r.nama_akun)}</span>
                    <strong style="font-family: monospace; color: ${color};">${this.formatRupiah(r.saldo)}</strong>
                </div>
            `).join('')
            : '<div class="fin-stmt-empty">Tidak ada saldo aktif.</div>';

        wrap.innerHTML = `
            <div class="fin-stmt-grid">
                <div class="fin-stmt-box">
                    <div class="fin-stmt-head" style="color: var(--palette-green);">
                        <span>AKTIVA / HARTA STUDIO (ASET)</span>
                        <strong>${this.formatRupiah(bs.total_assets)}</strong>
                    </div>
                    ${mapRows(bs.asset_items, 'var(--text-dark)')}
                </div>
                <div class="fin-stmt-box">
                    <div class="fin-stmt-head" style="color: var(--accent-cyan);">
                        <span>PASIVA (KEWAJIBAN + MODAL)</span>
                        <strong>${this.formatRupiah(bs.total_liabilities_equity)}</strong>
                    </div>
                    <div style="font-size: 11px; font-weight: 800; color: var(--text-muted); margin: 6px 0;">1. Kewajiban / Utang Usaha</div>
                    ${mapRows(bs.liability_items, 'var(--palette-ruby)')}
                    <div style="font-size: 11px; font-weight: 800; color: var(--text-muted); margin: 12px 0 6px;">2. Ekuitas / Modal &amp; Laba Ditahan</div>
                    ${mapRows(bs.equity_items, 'var(--text-dark)')}
                    <div class="fin-stmt-row" style="background: var(--bg-subtle); border-radius: 8px; padding: 8px 10px; margin-top: 6px;">
                        <span><strong>Laba Tahun Berjalan (Otomatis dari Laba Rugi)</strong></span>
                        <strong style="font-family: monospace; color: ${bs.current_year_earnings >= 0 ? 'var(--palette-green)' : '#ef4444'};">${this.formatRupiah(bs.current_year_earnings)}</strong>
                    </div>
                </div>
            </div>
            <div class="fin-stmt-total-bar ${bs.is_balanced ? 'fin-positive' : 'fin-negative'}">
                <div>
                    <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;">
                        PERSAMAAN NERACA: ASET = KEWAJIBAN + EKUITAS (POSISI PER ${esc(bs.as_of_date)})
                    </div>
                    <div style="font-size: 12.5px; margin-top: 3px;">
                        Total Aset: <strong>${this.formatRupiah(bs.total_assets)}</strong> vs Total Pasiva: <strong>${this.formatRupiah(bs.total_liabilities_equity)}</strong>
                    </div>
                </div>
                <span class="badge ${bs.is_balanced ? 'badge-lunas' : 'badge-belum'}" style="font-size: 12px; padding: 6px 14px;">
                    ${bs.is_balanced ? 'NERACA SEIMBANG' : 'ADA SELISIH NERACA'}
                </span>
            </div>
        `;
    },

    async loadAccountLedger(kodeOverride) {
        const sel = document.getElementById('ledgerAccountSelect');
        const kode = kodeOverride || (sel ? sel.value : '111') || '111';
        const tbody = document.getElementById('accountLedgerTbody');
        const metaEl = document.getElementById('accountLedgerMeta');
        const recBar = document.getElementById('ledgerReceivableBar');
        const selHeader = document.getElementById('ledgerSelectHeaderCell');
        const isSuper = !(window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin());
        const isReceivableAccount = String(kode) === '112' && isSuper;
        if (!tbody) return;

        this._selectedReceivables.clear();
        this._selectableReceivables.clear();
        if (selHeader) selHeader.style.display = isReceivableAccount ? '' : 'none';
        if (recBar) recBar.style.display = isReceivableAccount ? 'flex' : 'none';

        tbody.innerHTML = `<tr><td colspan="${isReceivableAccount ? 7 : 6}" style="text-align: center; padding: 26px; color: var(--text-muted);">Memuat mutasi buku besar akun...</td></tr>`;
        try {
            const url = window.resolveApi
                ? window.resolveApi(`api/accounting.php?action=ledger&kode_akun=${encodeURIComponent(kode)}`)
                : `../api/accounting.php?action=ledger&kode_akun=${encodeURIComponent(kode)}`;
            const res = await fetch(url, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();
            if (result.status !== 'success' || !result.data) return;

            const d = result.data;
            const esc = window.escapeHtml || (s => String(s || ''));
            if (metaEl && d.account) {
                metaEl.innerHTML = `
                    <div><strong>Akun:</strong> [${esc(d.account.kode_akun)}] ${esc(d.account.nama_akun)} (<span style="text-transform: uppercase;">${esc(d.account.saldo_normal)}</span>)</div>
                    <div><strong>Total Debit:</strong> <span style="color: var(--palette-green); font-family: monospace;">${this.formatRupiah(d.total_debit)}</span></div>
                    <div><strong>Total Kredit:</strong> <span style="color: var(--palette-ruby); font-family: monospace;">${this.formatRupiah(d.total_kredit)}</span></div>
                    <div><strong>Saldo Akhir:</strong> <strong style="color: var(--primary); font-family: monospace;">${this.formatRupiah(d.saldo_akhir)}</strong></div>
                `;
            }

            if (!d.entries || d.entries.length === 0) {
                if (recBar && isReceivableAccount) recBar.style.display = 'none';
                tbody.innerHTML = `<tr><td colspan="${isReceivableAccount ? 7 : 6}" style="text-align: center; padding: 28px; color: var(--text-muted);">Belum ada mutasi transaksi pada akun ini.</td></tr>`;
                return;
            }

            let hasUnsettled = false;
            tbody.innerHTML = d.entries.map(row => {
                const jid = Number(row.journal_id);
                const rem = parseFloat(row.receivable_remaining || 0);
                const canSettle = isReceivableAccount && row.debit > 0 && !row.is_settled && rem > 0.01;
                if (canSettle) {
                    hasUnsettled = true;
                    this._selectableReceivables.set(jid, rem);
                }
                const statusTag = isReceivableAccount
                    ? (canSettle
                        ? ` <span class="badge badge-dp" style="font-size: 9.5px; padding: 1px 6px; margin-left: 4px;">Belum Lunas</span>`
                        : ` <span class="badge badge-lunas" style="font-size: 9.5px; padding: 1px 6px; margin-left: 4px;">Lunas</span>`)
                    : '';

                return `
                <tr>
                    ${isReceivableAccount ? `
                        <td style="text-align: center;">
                            ${canSettle
                                ? `<input type="checkbox" class="ledger-rec-cb" data-jid="${jid}" onchange="AccountingApp.toggleReceivableSelection(${jid}, this.checked)" aria-label="Pilih Ref #${jid}" style="width: 15px; height: 15px; accent-color: #E8226C; cursor: pointer;">`
                                : `<span style="color: var(--palette-green); font-size: 12px;">&#10003;</span>`}
                        </td>
                    ` : ''}
                    <td style="white-space: nowrap; font-size: 12px;">${esc(row.tanggal)}</td>
                    <td style="font-family: monospace; font-size: 11.5px;">#${jid}</td>
                    <td>${esc(row.keterangan)}${statusTag}</td>
                    <td style="text-align: right; font-family: monospace; color: var(--palette-green);">${row.debit > 0 ? this.formatRupiah(row.debit) : '-'}</td>
                    <td style="text-align: right; font-family: monospace; color: var(--palette-ruby);">${row.kredit > 0 ? this.formatRupiah(row.kredit) : '-'}</td>
                    <td style="text-align: right; font-family: monospace; font-weight: 800;">${this.formatRupiah(row.saldo_berjalan)}</td>
                </tr>
            `;
            }).join('');

            if (recBar && isReceivableAccount) {
                recBar.style.display = hasUnsettled ? 'flex' : 'none';
            }
            this.syncReceivableBulkBar();
        } catch (e) {
            tbody.innerHTML = `<tr><td colspan="${isReceivableAccount ? 7 : 6}" style="text-align: center; padding: 26px; color: #ef4444;">Gagal memuat buku besar akun.</td></tr>`;
        }
    },

    toggleReceivableSelection(journalId, checked) {
        const jid = Number(journalId);
        if (checked && this._selectableReceivables.has(jid)) {
            this._selectedReceivables.set(jid, this._selectableReceivables.get(jid));
        } else {
            this._selectedReceivables.delete(jid);
        }
        this.syncReceivableBulkBar();
    },

    toggleSelectAllReceivables(checked) {
        this._selectedReceivables.clear();
        if (checked) {
            for (const [jid, rem] of this._selectableReceivables.entries()) {
                this._selectedReceivables.set(jid, rem);
            }
        }
        document.querySelectorAll('.ledger-rec-cb').forEach(cb => {
            cb.checked = Boolean(checked);
        });
        this.syncReceivableBulkBar();
    },

    syncReceivableBulkBar() {
        const totalSelectable = this._selectableReceivables.size;
        const count = this._selectedReceivables.size;
        const allChecked = totalSelectable > 0 && count >= totalSelectable;

        const cbHead = document.getElementById('ledgerHeadSelectAllCb');
        const cbBar = document.getElementById('ledgerSelectAllCb');
        if (cbHead) cbHead.checked = allChecked;
        if (cbBar) cbBar.checked = allChecked;

        let totalAmt = 0;
        for (const v of this._selectedReceivables.values()) totalAmt += Number(v || 0);

        const countEl = document.getElementById('ledgerSelectedCount');
        const totEl = document.getElementById('ledgerSelectedTotal');
        const btnEl = document.getElementById('btnSettleReceivables');
        if (countEl) countEl.textContent = String(count);
        if (totEl) totEl.textContent = this.formatRupiah(totalAmt);
        if (btnEl) btnEl.disabled = count === 0;
    },

    async settleSelectedReceivables() {
        if (this._isSettlingReceivables) return;
        const ids = Array.from(this._selectedReceivables.keys());
        if (ids.length === 0) {
            alert('Pilih minimal satu transaksi piutang (DP) terlebih dahulu.');
            return;
        }
        let totalAmt = 0;
        for (const v of this._selectedReceivables.values()) totalAmt += Number(v || 0);

        const bookingStatus = document.getElementById('ledgerSettleBookingStatus')?.value || '';
        const statusNote = bookingStatus ? ` serta ubah status reservasi menjadi "${bookingStatus}"` : '';
        if (!confirm(`Lunasi ${ids.length} piutang DP terpilih senilai ${this.formatRupiah(totalAmt)} ke Kas Studio${statusNote}?`)) {
            return;
        }

        this._isSettlingReceivables = true;
        const btn = document.getElementById('btnSettleReceivables');
        const origText = btn ? btn.textContent : 'Lunasi ke Kas (Lunas)';
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Melunasi...';
        }

        try {
            const url = window.resolveApi ? window.resolveApi('api/accounting.php?action=settle_receivables') : '../api/accounting.php?action=settle_receivables';
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(window.Auth ? Auth.getAuthHeaders() : {})
                },
                body: JSON.stringify({
                    journal_ids: ids,
                    booking_status: bookingStatus || undefined
                })
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) {
                    SsmCache.clearPrefix('acc_');
                    SsmCache.clearPrefix('rep_');
                    SsmCache.clearPrefix('admin_');
                }
                alert(result.message || 'Piutang berhasil dilunasi ke Kas!');
                await Promise.all([
                    this.loadOverview(),
                    this.loadJournals(),
                    this.loadStatements(),
                    this.loadCOA(),
                    this.loadAccountLedger('112')
                ]);
            } else {
                alert(result.message || 'Gagal melunasi piutang.');
            }
        } catch (e) {
            alert('Kesalahan koneksi saat melunasi piutang.');
        } finally {
            this._isSettlingReceivables = false;
            if (btn) btn.textContent = origText;
            this.syncReceivableBulkBar();
        }
    },

    syncQuickNominal() {
        const nom = Math.max(0, parseFloat(document.getElementById('journalQuickNominal')?.value || 0));
        const rows = document.querySelectorAll('#journalLinesTbody tr');
        if (rows.length === 2) {
            rows[0].querySelector('.j-debit').value = nom;
            rows[0].querySelector('.j-kredit').value = 0;
            rows[1].querySelector('.j-debit').value = 0;
            rows[1].querySelector('.j-kredit').value = nom;
            this.calculateJournalBalance();
        }
    },

    applyJournalTemplate(kind) {
        const findAcc = (preferredCode, typeFallback, keyword) => {
            const byCode = this.coaList.find(c => String(c.kode_akun) === preferredCode);
            if (byCode) return byCode.kode_akun;
            const byKeyword = this.coaList.find(c => c.tipe_akun === typeFallback && (c.nama_akun || '').toLowerCase().includes(keyword));
            if (byKeyword) return byKeyword.kode_akun;
            const byType = this.coaList.find(c => c.tipe_akun === typeFallback);
            return byType ? byType.kode_akun : (this.coaList[0]?.kode_akun || '');
        };

        const quickInput = document.getElementById('journalQuickNominal');
        const userNom = quickInput ? parseFloat(quickInput.value || 0) : 0;

        const templates = {
            listrik: {
                ket: 'Pembayaran Tagihan Listrik & Internet Studio',
                debitCode: findAcc('511', 'expense', 'listrik'),
                creditCode: findAcc('111', 'asset', 'kas'),
                nominal: userNom > 0 ? userNom : 250000
            },
            servis: {
                ket: 'Pembelian Senar Gitar & Perawatan Alat Studio',
                debitCode: findAcc('512', 'expense', 'perawatan'),
                creditCode: findAcc('111', 'asset', 'kas'),
                nominal: userNom > 0 ? userNom : 150000
            },
            operator: {
                ket: 'Honor Operator Mixing / Soundman Harian',
                debitCode: findAcc('513', 'expense', 'gaji'),
                creditCode: findAcc('111', 'asset', 'kas'),
                nominal: userNom > 0 ? userNom : 200000
            },
            perlengkapan: {
                ket: 'Pembelian Kabel Jack, Stik Drum, & Perlengkapan Studio',
                debitCode: findAcc('512', 'expense', 'perlengkapan'),
                creditCode: findAcc('111', 'asset', 'kas'),
                nominal: userNom > 0 ? userNom : 175000
            },
            piutang: {
                ket: 'Penerimaan Pelunasan Piutang Sewa Pelanggan',
                debitCode: findAcc('111', 'asset', 'kas'),
                creditCode: findAcc('112', 'asset', 'piutang'),
                nominal: userNom > 0 ? userNom : 100000
            },
            modal: {
                ket: 'Setoran Modal Tambahan Pemilik Studio',
                debitCode: findAcc('111', 'asset', 'kas'),
                creditCode: findAcc('311', 'equity', 'modal'),
                nominal: userNom > 0 ? userNom : 1000000
            }
        };

        const tpl = templates[kind];
        if (!tpl) return;

        if (quickInput && (!userNom || userNom <= 0)) {
            quickInput.value = tpl.nominal;
        }
        const ketEl = document.getElementById('journalKeterangan');
        if (ketEl) ketEl.value = tpl.ket;

        const tbody = document.getElementById('journalLinesTbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        this.journalRowCount = 0;
        this.addJournalRow();
        this.addJournalRow();

        const rows = tbody.querySelectorAll('tr');
        if (rows[0]) {
            rows[0].querySelector('.j-coa').value = tpl.debitCode;
            rows[0].querySelector('.j-debit').value = tpl.nominal;
            rows[0].querySelector('.j-kredit').value = 0;
        }
        if (rows[1]) {
            rows[1].querySelector('.j-coa').value = tpl.creditCode;
            rows[1].querySelector('.j-debit').value = 0;
            rows[1].querySelector('.j-kredit').value = tpl.nominal;
        }
        this.calculateJournalBalance();
    },

    printStatementReport(mode = null) {
        const targetMode = mode || (this.currentTab === 'balance_sheet' ? 'balance_sheet' : (this.currentTab === 'cash_flow' ? 'cash_flow' : 'income_statement'));
        const st = this._latestStatements;
        const modal = document.getElementById('accPrintModal');
        const sheet = document.getElementById('accPrintSheet');
        const titleEl = document.getElementById('accPrintModalTitle');
        if (!modal || !sheet || !st) {
            alert('Data laporan akuntansi masih dimuat. Tunggu sebentar lalu coba lagi.');
            return;
        }

        const esc = window.escapeHtml || (s => String(s || ''));
        const fmtRp = window.formatInvoiceRupiah || (n => this.formatRupiah(n));
        const fmtDate = window.formatInvoiceDate || (d => d || '-');
        const nowStr = new Date().toISOString().slice(0, 10);
        const adminName = (window.Auth && Auth.currentUser && Auth.currentUser.nama) || 'Administrator Studio';

        if (targetMode === 'cash_flow') {
            const cf = st.cash_flow || {};
            sheet.innerHTML = window.renderCorporateReportHtml({
                docTitle: 'ARUS KAS',
                toLabel: 'LAPORAN:',
                toName: 'ARUS KAS METODE LANGSUNG',
                toLines: ['Ringkasan arus kas operasional & pendanaan studio'],
                metaRight: [
                    ['No. Dokumen', `CF/SSM/${nowStr.replace(/-/g, '')}`],
                    ['Tanggal Cetak', fmtDate(nowStr)],
                    ['Arus Bersih', fmtRp(cf.net_cash_change || 0), (cf.net_cash_change || 0) >= 0 ? 'inv-status-lunas' : 'inv-status-pending']
                ],
                headers: [
                    { label: 'AKTIVITAS ARUS KAS', align: 'left' },
                    { label: 'NOMINAL', align: 'right' }
                ],
                rows: [
                    ['Penerimaan Kas Pelanggan (Operasional)', `<span style="color:#059669;">+ ${fmtRp(cf.operating_inflows || 0)}</span>`],
                    ['Pengeluaran Kas Operasional &amp; Perawatan', `<span style="color:#B91C1C;">- ${fmtRp(cf.operating_outflows || 0)}</span>`],
                    ['Penerimaan Pendanaan / Setoran Modal', `<span style="color:#059669;">+ ${fmtRp(cf.financing_inflows || 0)}</span>`],
                    ['Pengeluaran Pendanaan / Utang', `<span style="color:#B91C1C;">- ${fmtRp(cf.financing_outflows || 0)}</span>`]
                ],
                subTotals: [
                    ['Saldo Kas Awal', fmtRp(cf.opening_cash || 0)],
                    ['Perubahan Kas', fmtRp(cf.net_cash_change || 0)]
                ],
                grandLabel: 'Kas Akhir:',
                grandValue: fmtRp(cf.closing_cash || 0),
                signerName: adminName
            });
            if (titleEl) titleEl.textContent = 'Pratinjau Cetak Laporan Arus Kas (PDF)';
            modal.classList.add('active');
            return;
        }

        if (targetMode === 'balance_sheet') {
            const bs = st.balance_sheet;
            const rows = [
                ...(bs.asset_items || []).map(r => ({ group: 'Aset', ...r })),
                ...(bs.liability_items || []).map(r => ({ group: 'Kewajiban', ...r })),
                ...(bs.equity_items || []).map(r => ({ group: 'Ekuitas', ...r })),
                { group: 'Laba Berjalan', kode_akun: '-', nama_akun: 'Laba Tahun Berjalan', saldo: bs.current_year_earnings }
            ];
            sheet.innerHTML = window.renderCorporateReportHtml({
                docTitle: 'NERACA KEUANGAN',
                toLabel: 'POSISI PER TANGGAL:',
                toName: fmtDate(bs.as_of_date),
                toLines: [`Status Neraca: ${bs.is_balanced ? 'Seimbang' : 'Ada Selisih'}`],
                metaRight: [
                    ['No. Dokumen', `BS/SSM/${nowStr.replace(/-/g, '')}`],
                    ['Tanggal Cetak', fmtDate(nowStr)],
                    ['Status', bs.is_balanced ? 'Seimbang' : 'Selisih', bs.is_balanced ? 'inv-status-lunas' : 'inv-status-pending']
                ],
                headers: [
                    { label: 'KELOMPOK', align: 'left' },
                    { label: 'KODE', align: 'left' },
                    { label: 'NAMA AKUN', align: 'left' },
                    { label: 'SALDO AKHIR', align: 'right' }
                ],
                rows: rows.map(r => [esc(r.group), esc(r.kode_akun), esc(r.nama_akun), fmtRp(r.saldo)]),
                subTotals: [
                    ['Kewajiban & Ekuitas', fmtRp(bs.total_liabilities_equity)]
                ],
                grandLabel: 'Total Aset:',
                grandValue: fmtRp(bs.total_assets),
                signerName: adminName
            });
            if (titleEl) titleEl.textContent = 'Pratinjau Cetak Neraca Keuangan (PDF)';
        } else {
            const inc = st.income_statement;
            const periode = (inc.start_date && inc.end_date) ? `${fmtDate(inc.start_date)} s/d ${fmtDate(inc.end_date)}` : 'Semua Periode';
            const rows = [
                ...(inc.revenue_items || []).map(r => ({ group: 'Pendapatan', ...r })),
                ...(inc.expense_items || []).map(r => ({ group: 'Beban', ...r }))
            ];
            sheet.innerHTML = window.renderCorporateReportHtml({
                docTitle: 'LABA RUGI',
                toLabel: 'PERIODE LAPORAN:',
                toName: periode,
                toLines: [`Margin Laba Bersih: ${inc.profit_margin_pct || 0}%`],
                metaRight: [
                    ['No. Dokumen', `PL/SSM/${nowStr.replace(/-/g, '')}`],
                    ['Tanggal Cetak', fmtDate(nowStr)],
                    ['Margin Laba', `${inc.profit_margin_pct || 0}%`, inc.net_profit >= 0 ? 'inv-status-lunas' : 'inv-status-pending']
                ],
                headers: [
                    { label: 'KATEGORI', align: 'left' },
                    { label: 'KODE', align: 'left' },
                    { label: 'NAMA AKUN', align: 'left' },
                    { label: 'NOMINAL', align: 'right' }
                ],
                rows: rows.map(r => [esc(r.group), esc(r.kode_akun), esc(r.nama_akun), fmtRp(r.saldo)]),
                emptyMessage: 'Belum ada transaksi pendapatan/beban pada periode ini.',
                subTotals: [
                    ['Total Pendapatan', fmtRp(inc.total_revenue)],
                    ['Total Beban', `- ${fmtRp(inc.total_expense)}`, '#B91C1C']
                ],
                grandLabel: 'Laba Bersih:',
                grandValue: fmtRp(inc.net_profit),
                signerName: adminName
            });
            if (titleEl) titleEl.textContent = 'Pratinjau Cetak Laporan Laba Rugi (PDF)';
        }
        modal.classList.add('active');
    },

    closePrintModal() {
        const modal = document.getElementById('accPrintModal');
        if (modal) modal.classList.remove('active');
    },

    // MODAL INPUT JURNAL MANUAL
    async openJournalModal() {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        if (!this.coaList || this.coaList.length === 0) {
            await this.loadCOA();
        }
        document.getElementById('journalTanggal').value = new Date().toISOString().slice(0, 10);
        document.getElementById('journalKeterangan').value = '';
        const tbody = document.getElementById('journalLinesTbody');
        if (tbody) tbody.innerHTML = '';
        this.journalRowCount = 0;

        // Tambahkan 2 baris awal
        this.addJournalRow();
        this.addJournalRow();

        const modal = document.getElementById('journalModal');
        if (modal) modal.classList.add('active');
    },

    closeJournalModal() {
        const modal = document.getElementById('journalModal');
        if (modal) modal.classList.remove('active');
    },

    addJournalRow() {
        const tbody = document.getElementById('journalLinesTbody');
        if (!tbody) return;

        this.journalRowCount++;
        const rowId = this.journalRowCount;

        const esc = window.escapeHtml || (s => String(s || ''));
        const optionsHtml = this.coaList.map(c => `
            <option value="${esc(c.kode_akun)}">[${esc(c.kode_akun)}] ${esc(c.nama_akun)}</option>
        `).join('');

        const tr = document.createElement('tr');
        tr.id = `jRow-${rowId}`;
        tr.innerHTML = `
            <td style="padding: 6px;">
                <select class="form-control j-coa" style="padding: 6px 10px; font-size: 13px;">
                    ${optionsHtml}
                </select>
            </td>
            <td style="padding: 6px;">
                <input type="number" step="any" min="0" value="0" class="form-control j-debit" oninput="AccountingApp.calculateJournalBalance()" style="padding: 6px 10px; text-align: right; font-family: monospace;">
            </td>
            <td style="padding: 6px;">
                <input type="number" step="any" min="0" value="0" class="form-control j-kredit" oninput="AccountingApp.calculateJournalBalance()" style="padding: 6px 10px; text-align: right; font-family: monospace;">
            </td>
            <td style="padding: 6px; text-align: center;">
                <button type="button" onclick="AccountingApp.removeJournalRow(${rowId})" class="btn btn-sm btn-danger" style="padding: 5px 8px; display:inline-flex; align-items:center;" title="Hapus baris">${window.SsmIcons.x(13)}</button>
            </td>
        `;

        tbody.appendChild(tr);
        this.calculateJournalBalance();
    },

    removeJournalRow(rowId) {
        const row = document.getElementById(`jRow-${rowId}`);
        if (row) row.remove();
        this.calculateJournalBalance();
    },

    calculateJournalBalance() {
        let sumD = 0;
        let sumK = 0;

        document.querySelectorAll('.j-debit').forEach(inp => sumD += parseFloat(inp.value || 0));
        document.querySelectorAll('.j-kredit').forEach(inp => sumK += parseFloat(inp.value || 0));

        const elD = document.getElementById('voucherSumDebit');
        const elK = document.getElementById('voucherSumKredit');
        const alertEl = document.getElementById('voucherBalanceNotice');

        if (elD) elD.textContent = this.formatRupiah(sumD);
        if (elK) elK.textContent = this.formatRupiah(sumK);

        if (alertEl) {
            const diff = Math.abs(sumD - sumK);
            if (diff < 0.01 && sumD > 0) {
                alertEl.style.display = 'block';
                alertEl.style.background = 'rgba(16, 185, 129, 0.16)';
                alertEl.style.color = '#10B981';
                alertEl.style.borderColor = 'rgba(16, 185, 129, 0.4)';
                alertEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${window.SsmIcons.checkCircle(14)} Jurnal seimbang! Siap disimpan.</span>`;
            } else {
                alertEl.style.display = 'block';
                alertEl.style.background = 'rgba(239, 68, 68, 0.16)';
                alertEl.style.color = '#EF4444';
                alertEl.style.borderColor = 'rgba(239, 68, 68, 0.4)';
                alertEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${window.SsmIcons.alertTriangle(14)} Jurnal belum seimbang. Selisih: ${this.formatRupiah(diff)}</span>`;
            }
        }
    },

    async saveJournal() {
        if (this._isSavingJournal) return;
        const tanggal = document.getElementById('journalTanggal').value;
        const keterangan = document.getElementById('journalKeterangan').value.trim();

        const rows = document.querySelectorAll('#journalLinesTbody tr');
        const lines = [];

        rows.forEach(r => {
            const kode = r.querySelector('.j-coa').value;
            const deb = parseFloat(r.querySelector('.j-debit').value || 0);
            const kred = parseFloat(r.querySelector('.j-kredit').value || 0);
            if (deb > 0 || kred > 0) {
                lines.push({ kode_akun: kode, debit: deb, kredit: kred });
            }
        });

        if (lines.length < 2) {
            alert('Jurnal minimal memiliki 2 baris akun!');
            return;
        }

        this._isSavingJournal = true;
        const btnSave = document.getElementById('btnSaveJournal');
        const origBtnText = btnSave ? btnSave.textContent : 'Simpan Entri Jurnal';
        if (btnSave) {
            btnSave.disabled = true;
            btnSave.textContent = 'Menyimpan...';
        }

        const formData = new FormData();
        formData.append('tanggal', tanggal);
        formData.append('keterangan', keterangan);
        formData.append('lines', JSON.stringify(lines));

        try {
            const url = window.resolveApi ? window.resolveApi('api/accounting.php?action=add_journal') : '../api/accounting.php?action=add_journal';
            const res = await fetch(url, {
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {},
                body: formData
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.clearPrefix('acc_');
                alert(result.message);
                this.closeJournalModal();
                await Promise.all([this.loadOverview(), this.loadJournals(), this.loadStatements(), this.loadCOA()]);
            } else {
                alert(result.message || 'Gagal menyimpan jurnal.');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        } finally {
            this._isSavingJournal = false;
            if (btnSave) {
                btnSave.disabled = false;
                btnSave.textContent = origBtnText;
            }
        }
    },

    // MODAL COA
    openCoaModal() {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        document.getElementById('coaKode').value = '';
        document.getElementById('coaNama').value = '';
        const modal = document.getElementById('coaModal');
        if (modal) modal.classList.add('active');
    },

    closeCoaModal() {
        const modal = document.getElementById('coaModal');
        if (modal) modal.classList.remove('active');
    },

    async saveCOA() {
        if (this._isSavingCoa) return;
        const kode = document.getElementById('coaKode').value.trim();
        const nama = document.getElementById('coaNama').value.trim();
        const tipe = document.getElementById('coaTipe').value;
        const saldo = document.getElementById('coaSaldo').value;

        if (!kode || !nama) {
            alert('Kode dan nama akun wajib diisi!');
            return;
        }

        this._isSavingCoa = true;
        const coaSubmit = document.querySelector('#coaModalForm button[type="submit"]');
        const origCoaText = coaSubmit ? coaSubmit.textContent : '';
        if (coaSubmit) {
            coaSubmit.disabled = true;
            coaSubmit.textContent = 'Menyimpan...';
        }

        const formData = new FormData();
        formData.append('kode_akun', kode);
        formData.append('nama_akun', nama);
        formData.append('tipe_akun', tipe);
        formData.append('saldo_normal', saldo);

        try {
            const url = window.resolveApi ? window.resolveApi('api/accounting.php?action=add_coa') : '../api/accounting.php?action=add_coa';
            const res = await fetch(url, {
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {},
                body: formData
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) SsmCache.clearPrefix('acc_');
                alert(result.message);
                this.closeCoaModal();
                await this.loadCOA();
            } else {
                alert(result.message || 'Gagal menyimpan COA.');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        } finally {
            this._isSavingCoa = false;
            if (coaSubmit) {
                coaSubmit.disabled = false;
                coaSubmit.textContent = origCoaText || 'Simpan Akun';
            }
        }
    },

    // -------------------------------------------------------------
    // FITUR EKSPOR, IMPOR & TEMPLATE BAGAN AKUN (COA) EXCEL (.XLS)
    // -------------------------------------------------------------
    parsedImportAccounts: [],

    // 1. UNDUH TEMPLATE EXCEL (.XLS)
    downloadCOATemplate() {
        const sampleData = [
            { "Kode": "111100011", "Nama Akun": "Kas", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "111100101", "Nama Akun": "Kas Kecil", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "111100201", "Nama Akun": "Kas Belum Disetor", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "111200011", "Nama Akun": "Bank Suspense", "Jenis": "Pasiva Terkini", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "111200021", "Nama Akun": "Tanda Terima Belum Lunas", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "111200031", "Nama Akun": "Pembayaran Belum Lunas", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "111200051", "Nama Akun": "Bank", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "111200061", "Nama Akun": "Bank Suspense Account", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "111200071", "Nama Akun": "Tanda Terima Belum Lunas", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "111200081", "Nama Akun": "Pembayaran Belum Lunas", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "112100101", "Nama Akun": "Piutang Usaha", "Jenis": "Piutang", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "112100111", "Nama Akun": "Piutang Usaha (PoS)", "Jenis": "Piutang", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "112100121", "Nama Akun": "Piutang Dagang", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "112100201", "Nama Akun": "Piutang Karyawan", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "TRUE" },
            { "Kode": "113001801", "Nama Akun": "PERSEDIAAN LAINNYA", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "113001811", "Nama Akun": "Persediaan Bahan Baku", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "113001821", "Nama Akun": "Persediaan bahan penolong", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "11400011",  "Nama Akun": "Penilaian Persediaan", "Jenis": "Pengeluaran Lainnya", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "114100101", "Nama Akun": "Sewa Bangunan", "Jenis": "Prabayar", "Aktifkan Rekonsiliasi": "FALSE" },
            { "Kode": "114100201", "Nama Akun": "Asuransi Dibayar Dimuka", "Jenis": "Prabayar", "Aktifkan Rekonsiliasi": "FALSE" }
        ];

        if (window.XLSX) {
            const ws = XLSX.utils.json_to_sheet(sampleData);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Bagan_Akun");
            XLSX.writeFile(wb, "Template_Bagan_Akun_Singgah_Sana.xls", { bookType: "biff8" });
        } else {
            this.fallbackDownloadExcel(sampleData, "Template_Bagan_Akun_Singgah_Sana.xls");
        }
    },

    // 2. EKSPOR COA KE EXCEL (.XLS)
    exportCOAtoExcel() {
        if (!this.coaList || this.coaList.length === 0) {
            alert('Belum ada data Bagan Akun untuk diekspor.');
            return;
        }

        const exportRows = this.coaList.map(acc => ({
            "Kode": acc.kode_akun,
            "Nama Akun": acc.nama_akun,
            "Jenis": acc.jenis || acc.tipe_akun,
            "Aktifkan Rekonsiliasi": acc.rekonsiliasi || 'FALSE'
        }));

        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const filename = `Bagan_Akun_Singgah_Sana_${dateStr}.xls`;

        if (window.XLSX) {
            const ws = XLSX.utils.json_to_sheet(exportRows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Bagan_Akun");
            XLSX.writeFile(wb, filename, { bookType: "biff8" });
        } else {
            this.fallbackDownloadExcel(exportRows, filename);
        }
    },

    // Fallback ekspor Excel berbasis HTML/XML Spreadsheet (membuka di Excel dengan sempurna)
    fallbackDownloadExcel(data, filename) {
        if (!data || data.length === 0) return;
        const headers = Object.keys(data[0]);
        let tableHtml = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">';
        tableHtml += '<head><meta charset="UTF-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Sheet1</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body>';
        tableHtml += '<table border="1"><thead><tr style="background:#4F46E5;color:#FFFFFF;font-weight:bold;">';
        headers.forEach(h => { tableHtml += `<th>${h}</th>`; });
        tableHtml += '</tr></thead><tbody>';
        data.forEach(row => {
            tableHtml += '<tr>';
            headers.forEach(h => {
                tableHtml += `<td>${row[h] !== undefined ? row[h] : ''}</td>`;
            });
            tableHtml += '</tr>';
        });
        tableHtml += '</tbody></table></body></html>';

        const blob = new Blob([tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    },

    // 3. MODAL IMPOR COA DARI EXCEL
    openCoaImportModal() {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        this.parsedImportAccounts = [];
        const fileInput = document.getElementById('coaFileInput');
        if (fileInput) fileInput.value = '';
        const previewArea = document.getElementById('coaImportPreviewArea');
        if (previewArea) previewArea.style.display = 'none';
        const submitBtn = document.getElementById('btnSubmitImportCoa');
        if (submitBtn) submitBtn.disabled = true;

        const modal = document.getElementById('coaImportModal');
        if (modal) modal.classList.add('active');
        this.initDropZone();
    },

    closeCoaImportModal() {
        const modal = document.getElementById('coaImportModal');
        if (modal) modal.classList.remove('active');
    },

    initDropZone() {
        const dropZone = document.getElementById('coaDropZone');
        if (!dropZone || dropZone._bound) return;
        dropZone._bound = true;

        ['dragenter', 'dragover'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropZone.classList.add('dragover');
            }, false);
        });

        ['dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropZone.classList.remove('dragover');
            }, false);
        });

        dropZone.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            const files = dt.files;
            if (files && files.length > 0) {
                this.handleImportFile(files[0]);
            }
        });
    },

    handleCoaFileSelect(event) {
        const file = event.target.files[0];
        if (file) {
            this.handleImportFile(file);
        }
    },

    handleImportFile(file) {
        if (!file) return;
        if (!file.name.match(/\.(xls|xlsx)$/i)) {
            alert('Format file tidak didukung! Harap pilih file spreadsheet Excel (.xls atau .xlsx).');
            return;
        }

        const infoEl = document.getElementById('coaSelectedFileInfo');
        if (infoEl) infoEl.textContent = `File: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                if (!window.XLSX) {
                    alert('Pustaka pemroses Excel belum siap. Silakan muat ulang halaman.');
                    return;
                }
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheetName = workbook.SheetNames[0];
                const sheet = workbook.Sheets[firstSheetName];
                const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

                this.parseExcelRows(rows);
            } catch (err) {
                console.error(err);
                alert('Gagal membaca file Excel. Pastikan file tidak terkunci atau rusak.');
            }
        };
        reader.readAsArrayBuffer(file);
    },

    parseExcelRows(rows) {
        if (!rows || rows.length === 0) {
            alert('File Excel kosong atau tidak memiliki baris data.');
            return;
        }

        this.parsedImportAccounts = [];
        const tbody = document.getElementById('coaPreviewTableBody');
        const previewArea = document.getElementById('coaImportPreviewArea');
        const badgeEl = document.getElementById('coaValidCountBadge');
        const submitBtn = document.getElementById('btnSubmitImportCoa');

        let validCount = 0;
        let htmlRows = '';

        rows.forEach((row, idx) => {
            // Kolom sesuai screenshot: Kode, Nama Akun, Jenis, Aktifkan Rekonsiliasi
            let kode = row['Kode'] !== undefined ? String(row['Kode']).trim() : '';
            let nama = row['Nama Akun'] !== undefined ? String(row['Nama Akun']).trim() : '';
            let jenis = row['Jenis'] !== undefined ? String(row['Jenis']).trim() : '';
            let rekonsiliasi = row['Aktifkan Rekonsiliasi'] !== undefined ? String(row['Aktifkan Rekonsiliasi']).trim() : 'FALSE';

            // Fleksibilitas untuk variasi nama kolom
            for (const key of Object.keys(row)) {
                const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
                const val = String(row[key]).trim();
                if (!kode && (k.includes('kode') || k === 'code')) kode = val;
                if (!nama && (k.includes('nama') || k === 'name' || k.includes('akun'))) nama = val;
                if (!jenis && (k.includes('jenis') || k.includes('tipe') || k.includes('kategori') || k === 'type')) jenis = val;
                if (k.includes('rekonsiliasi')) rekonsiliasi = val;
            }

            // Fallback jika tidak ada header
            const vals = Object.values(row);
            if (!kode && vals[0]) kode = String(vals[0]).trim();
            if (!nama && vals[1]) nama = String(vals[1]).trim();
            if (!jenis && vals[2]) jenis = String(vals[2]).trim();
            if (!rekonsiliasi && vals[3]) rekonsiliasi = String(vals[3]).trim();

            let tipe = 'asset';
            let saldo = 'debit';
            const kStr = String(kode);
            const jLower = (jenis || '').toLowerCase();

            // Klasifikasi berdasarkan awalan nomor akun standar
            if (kStr.startsWith('1')) {
                tipe = 'asset';
                saldo = 'debit';
            } else if (kStr.startsWith('2')) {
                tipe = 'liability';
                saldo = 'credit';
            } else if (kStr.startsWith('3')) {
                tipe = 'equity';
                saldo = 'credit';
            } else if (kStr.startsWith('4')) {
                tipe = 'revenue';
                saldo = 'credit';
            } else if (kStr.startsWith('5') || kStr.startsWith('6')) {
                tipe = 'expense';
                saldo = 'debit';
            }

            // Penyesuaian kata kunci Jenis
            if (jLower.includes('pasiva') || jLower.includes('kewajiban') || jLower.includes('utang') || jLower.includes('hutang')) {
                tipe = 'liability';
                saldo = 'credit';
            } else if (jLower.includes('piutang') || jLower.includes('kas') || jLower.includes('bank') || jLower.includes('prabayar') || jLower.includes('persediaan')) {
                tipe = 'asset';
                saldo = 'debit';
            } else if (jLower.includes('modal') || jLower.includes('ekuitas')) {
                tipe = 'equity';
                saldo = 'credit';
            } else if (jLower.includes('pendapatan') || jLower.includes('penjualan')) {
                tipe = 'revenue';
                saldo = 'credit';
            } else if (jLower.includes('beban') || (jLower.includes('pengeluaran') && !kStr.startsWith('1'))) {
                tipe = 'expense';
                saldo = 'debit';
            }

            const isValid = kode && nama;
            if (isValid) {
                validCount++;
                this.parsedImportAccounts.push({
                    kode_akun: kode,
                    nama_akun: nama,
                    tipe_akun: tipe,
                    saldo_normal: saldo,
                    jenis: jenis || (tipe === 'asset' ? 'Pengeluaran Lainnya' : tipe),
                    rekonsiliasi: rekonsiliasi.toUpperCase().includes('TRUE') ? 'TRUE' : 'FALSE'
                });
            }

            const esc = window.escapeHtml || (s => String(s || ''));
            htmlRows += `
                <tr style="${isValid ? '' : 'background: rgba(239, 68, 68, 0.08);'}">
                    <td><strong style="font-family: monospace;">${esc(kode || '-')}</strong></td>
                    <td><strong>${nama ? esc(nama) : '<span style="color:#ef4444;">(Wajib diisi)</span>'}</strong></td>
                    <td><span class="badge" style="font-size: 11px;">${esc(jenis || tipe)}</span></td>
                    <td><span class="badge ${rekonsiliasi.toUpperCase().includes('TRUE') ? 'badge-lunas' : 'badge-belum'}" style="font-size: 10px;">${esc(rekonsiliasi)}</span></td>
                    <td>
                        ${isValid 
                            ? `<span class="badge badge-lunas" style="font-size: 10px; display:inline-flex; align-items:center; gap:4px;">${window.SsmIcons.check(11)} Valid</span>` 
                            : `<span class="badge badge-belum" style="font-size: 10px; display:inline-flex; align-items:center; gap:4px;">${window.SsmIcons.alertTriangle(11)} Tidak Lengkap</span>`}
                    </td>
                </tr>
            `;
        });

        if (tbody) tbody.innerHTML = htmlRows;
        if (badgeEl) badgeEl.textContent = `${validCount} Akun Siap Diimpor`;
        if (previewArea) previewArea.style.display = 'block';
        if (submitBtn) submitBtn.disabled = validCount === 0;
    },

    async submitImportCOA() {
        if (!this.parsedImportAccounts || this.parsedImportAccounts.length === 0) {
            alert('Tidak ada akun valid untuk diimpor.');
            return;
        }

        const upsertOption = document.getElementById('coaUpsertOption');
        const upsert = upsertOption ? upsertOption.checked : true;
        const submitBtn = document.getElementById('btnSubmitImportCoa');

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Menyimpan ke Database...';
        }

        try {
            const url = window.resolveApi 
                ? window.resolveApi('api/accounting.php?action=import_coa') 
                : '../api/accounting.php?action=import_coa';

            const payload = {
                accounts: this.parsedImportAccounts,
                upsert: upsert
            };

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
                alert(result.message);
                this.closeCoaImportModal();
                await this.loadCOA();
                await this.loadTrialBalance();
                await this.loadOverview();
            } else {
                alert(`Gagal impor: ${result.message || 'Kesalahan server'}`);
            }
        } catch (e) {
            console.error(e);
            alert('Kesalahan koneksi ke server saat mengimpor Bagan Akun.');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Masukkan ke Bagan Akun';
            }
        }
    }
};

window.AccountingApp = AccountingApp;

document.addEventListener('DOMContentLoaded', () => {
    AccountingApp.init();
});

