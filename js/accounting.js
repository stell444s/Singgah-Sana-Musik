/**
 * ========================================================
 * ACCOUNTING ERP CONTROLLER - SINGGAH SANA MUSIK
 * Double-Entry Bookkeeping, Jurnal Umum, COA & Neraca Saldo
 * ========================================================
 */

const AccountingApp = {
    currentTab: 'journals',
    coaList: [],
    journalRowCount: 0,
    _latestStatements: null,
    _allJournals: [],

    async init() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
        }
        await Promise.all([
            this.loadOverview(),
            this.loadCOA(),
            this.loadJournals(),
            this.loadStatements()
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
        this.currentTab = tabId;
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.acc-tab-content').forEach(c => c.style.display = 'none');

        const activeBtn = document.getElementById(`tabBtn-${tabId}`);
        const activeContent = document.getElementById(`accTab-${tabId}`);

        if (activeBtn) activeBtn.classList.add('active');
        if (activeContent) activeContent.style.display = 'block';

        if (tabId === 'journals') this.loadJournals();
        if (tabId === 'income_statement' || tabId === 'balance_sheet') this.loadStatements();
        if (tabId === 'ledger') this.loadAccountLedger();
        if (tabId === 'coa') this.loadCOA();
        if (tabId === 'trial_balance') this.loadTrialBalance();
    },

    openAccountLedger(kodeAkun) {
        this.switchTab('ledger');
        const sel = document.getElementById('ledgerAccountSelect');
        if (sel && kodeAkun) {
            sel.value = kodeAkun;
        }
        this.loadAccountLedger(kodeAkun);
    },

    // 1. MEMUAT OVERVIEW STATS & BALANCE CHECK (Dengan Instant Cache)
    async loadOverview() {
        const applyOverview = (d) => {
            if (!d) return;
            const elKas = document.getElementById('statKasBank');
            const elPiutang = document.getElementById('statPiutang');
            const elRev = document.getElementById('statRevenue');
            const elExp = document.getElementById('statExpense');
            const elProfit = document.getElementById('statNetProfit');
            const elBal = document.getElementById('journalBalanceBadge');
            const elGuide = document.getElementById('accGuideText');

            if (elKas) elKas.textContent = this.formatRupiah(d.kas_bank);
            if (elPiutang) elPiutang.textContent = this.formatRupiah(d.piutang);
            if (elRev) elRev.textContent = this.formatRupiah(d.total_pendapatan);
            if (elExp) elExp.textContent = this.formatRupiah(d.total_beban);
            if (elProfit) {
                elProfit.textContent = this.formatRupiah(d.laba_bersih);
                elProfit.style.color = (d.laba_bersih || 0) >= 0 ? 'var(--palette-green)' : '#EF4444';
            }

            const statDebit = document.getElementById('statDebitTotal');
            const statCredit = document.getElementById('statCreditTotal');
            const statBalStatus = document.getElementById('statBalanceStatus');

            if (statDebit) statDebit.textContent = this.formatRupiah(d.total_debit);
            if (statCredit) statCredit.textContent = this.formatRupiah(d.total_kredit);
            if (statBalStatus) {
                if (d.is_balanced) {
                    statBalStatus.textContent = 'SEIMBANG';
                    statBalStatus.style.color = 'var(--palette-green)';
                } else {
                    statBalStatus.textContent = 'SELISIH ' + this.formatRupiah(Math.abs(d.total_debit - d.total_kredit));
                    statBalStatus.style.color = '#ef4444';
                }
            }

            if (elBal) {
                if (d.is_balanced) {
                    elBal.className = 'badge badge-lunas';
                    elBal.textContent = 'Jurnal Seimbang';
                } else {
                    elBal.className = 'badge badge-belum';
                    elBal.textContent = `Selisih ${this.formatRupiah(Math.abs(d.total_debit - d.total_kredit))}`;
                }
            }

            if (elGuide) {
                const margin = (d.total_pendapatan || 0) > 0
                    ? Math.round(((d.laba_bersih || 0) / d.total_pendapatan) * 100)
                    : 0;
                const piutangNote = (d.piutang || 0) > 0
                    ? ` Terdapat piutang usaha <strong>${this.formatRupiah(d.piutang)}</strong> yang masih menunggu pelunasan pelanggan.`
                    : ' Seluruh tagihan di buku besar sudah tertagih lunas.';
                const profitNote = (d.laba_bersih || 0) >= 0
                    ? `Studio mencatat laba bersih <strong>${this.formatRupiah(d.laba_bersih)}</strong> (margin ${margin}%).`
                    : `Beban operasional saat ini lebih tinggi dari pendapatan sebesar <strong>${this.formatRupiah(Math.abs(d.laba_bersih || 0))}</strong>.`;
                elGuide.innerHTML = `${d.is_balanced ? 'Buku besar <strong>seimbang (Debit = Kredit)</strong>.' : '<strong>Perhatian:</strong> ditemukan selisih Debit dan Kredit.'} ${profitNote}${piutangNote}`;
            }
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
            const rows = keyword
                ? this._allJournals.filter(j => {
                    const lineText = (j.lines || []).map(l => `${l.kode_akun} ${l.nama_akun}`).join(' ');
                    const hay = `${j.tanggal || ''} ${j.keterangan || ''} #${j.id || ''} ${lineText}`.toLowerCase();
                    return hay.includes(keyword);
                })
                : this._allJournals;

            if (rows && rows.length > 0) {
                const journalCountEl = document.getElementById('statJournalCount');
                if (journalCountEl) {
                    journalCountEl.textContent = `${this._allJournals.length} Transaksi`;
                }

                if (tbody) {
                    tbody.innerHTML = rows.map(j => {
                        const lines = j.lines || [];
                        if (lines.length === 0) return '';
                        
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
                                            <span class="badge badge-info" style="font-family: monospace; font-size: 10px; margin-top: 4px;">Ref #${Number(j.id)}</span>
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
                    container.innerHTML = rows.map(j => {
                        const linesHtml = (j.lines || []).map(l => `
                            <tr style="border-bottom: 1px dashed var(--border-color); font-size: 13px;">
                                <td style="padding: 8px 12px; ${parseFloat(l.kredit) > 0 ? 'padding-left: 36px;' : ''}">
                                    <strong>[${l.kode_akun}]</strong> ${l.nama_akun}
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
                                            Tanggal: ${j.tanggal}
                                        </span>
                                        <h4 style="font-size: 15px; margin-top: 2px;">${j.keterangan}</h4>
                                    </div>
                                    <span class="badge badge-info" style="font-family: monospace;">Ref #${j.id}</span>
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
                tbody.innerHTML = list.map(r => `
                    <tr>
                        <td style="font-family: monospace; white-space: nowrap;"><strong>${r.kode_akun}</strong></td>
                        <td style="min-width: 210px;"><strong>${r.nama_akun}</strong> <small style="color: var(--text-muted); text-transform: uppercase;">(${r.tipe_akun})</small></td>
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
                        ${isBalanced ? '✅ NERACA SALDO SEIMBANG (BALANCE EQUILIBRIUM OK)' : '⚠️ NERACA SALDO BELUM SEIMBANG'}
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
    },

    // ========================================================
    // 4B. LAPORAN LABA RUGI & NERACA KEUANGAN
    // ========================================================
    async loadStatements() {
        const startDate = document.getElementById('stmtStartDate')?.value || '';
        const endDate = document.getElementById('stmtEndDate')?.value || '';
        const cacheKey = `acc_stmt_${startDate}_${endDate}`;

        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;
        if (cached) {
            this._latestStatements = cached;
            this.renderIncomeStatement(cached.income_statement);
            this.renderBalanceSheet(cached.balance_sheet);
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
            }
        } catch (e) {
            console.error('Gagal memuat laporan akuntansi:', e);
        }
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
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 26px; color: var(--text-muted);">Memuat mutasi buku besar akun...</td></tr>';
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
                tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 28px; color: var(--text-muted);">Belum ada mutasi transaksi pada akun ini.</td></tr>';
                return;
            }

            tbody.innerHTML = d.entries.map(row => `
                <tr>
                    <td style="white-space: nowrap; font-size: 12px;">${esc(row.tanggal)}</td>
                    <td style="font-family: monospace; font-size: 11.5px;">#${Number(row.journal_id)}</td>
                    <td>${esc(row.keterangan)}</td>
                    <td style="text-align: right; font-family: monospace; color: var(--palette-green);">${row.debit > 0 ? this.formatRupiah(row.debit) : '-'}</td>
                    <td style="text-align: right; font-family: monospace; color: var(--palette-ruby);">${row.kredit > 0 ? this.formatRupiah(row.kredit) : '-'}</td>
                    <td style="text-align: right; font-family: monospace; font-weight: 800;">${this.formatRupiah(row.saldo_berjalan)}</td>
                </tr>
            `).join('');
        } catch (e) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 26px; color: #ef4444;">Gagal memuat buku besar akun.</td></tr>';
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

        const templates = {
            listrik: {
                ket: 'Pembayaran Tagihan Listrik & Internet Studio',
                debitCode: findAcc('511', 'expense', 'listrik'),
                creditCode: findAcc('111', 'asset', 'kas'),
                nominal: 250000
            },
            servis: {
                ket: 'Pembelian Senar Gitar & Perawatan Alat Studio',
                debitCode: findAcc('512', 'expense', 'perawatan'),
                creditCode: findAcc('111', 'asset', 'kas'),
                nominal: 150000
            },
            piutang: {
                ket: 'Penerimaan Pelunasan Piutang Sewa Pelanggan',
                debitCode: findAcc('111', 'asset', 'kas'),
                creditCode: findAcc('112', 'asset', 'piutang'),
                nominal: 100000
            },
            modal: {
                ket: 'Setoran Modal Tambahan Pemilik Studio',
                debitCode: findAcc('111', 'asset', 'kas'),
                creditCode: findAcc('311', 'equity', 'modal'),
                nominal: 1000000
            }
        };

        const tpl = templates[kind];
        if (!tpl) return;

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
        const targetMode = mode || (this.currentTab === 'balance_sheet' ? 'balance_sheet' : 'income_statement');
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

        if (targetMode === 'balance_sheet') {
            const bs = st.balance_sheet;
            const rows = [
                ...(bs.asset_items || []).map(r => ({ group: 'Aset', ...r })),
                ...(bs.liability_items || []).map(r => ({ group: 'Kewajiban', ...r })),
                ...(bs.equity_items || []).map(r => ({ group: 'Ekuitas', ...r })),
                { group: 'Laba Berjalan', kode_akun: '-', nama_akun: 'Laba Tahun Berjalan', saldo: bs.current_year_earnings }
            ];
            sheet.innerHTML = `
                <div class="inv-header-row">
                    <div>
                        <h2 class="inv-brand-title">Singgah Sana Musik</h2>
                        <div class="inv-brand-meta">Jl. Kumudasmoro Tengah Raya No.400A, Semarang<br>Laporan Neraca Keuangan Resmi (Balance Sheet)</div>
                    </div>
                    <div class="inv-badge-col">
                        <div class="inv-badge-pill">NERACA KEUANGAN</div>
                        <div class="inv-doc-number">BS/SSM/${nowStr.replace(/-/g, '')}</div>
                    </div>
                </div>
                <div class="inv-meta-grid">
                    <div><div class="inv-meta-label">Tanggal Cetak</div><div class="inv-meta-val">${esc(fmtDate(nowStr))}</div></div>
                    <div><div class="inv-meta-label">Posisi Per Tanggal</div><div class="inv-meta-val">${esc(fmtDate(bs.as_of_date))}</div></div>
                    <div><div class="inv-meta-label">Status Neraca</div><div class="inv-meta-val ${bs.is_balanced ? 'inv-status-lunas' : 'inv-status-pending'}">${bs.is_balanced ? 'Seimbang' : 'Ada Selisih'}</div></div>
                </div>
                <div class="inv-table-wrap">
                    <table class="inv-editorial-table">
                        <thead><tr><th>Kelompok</th><th>Kode</th><th>Nama Akun</th><th style="text-align: right;">Saldo Akhir</th></tr></thead>
                        <tbody>
                            ${rows.map(r => `<tr><td>${esc(r.group)}</td><td style="font-family: monospace;">${esc(r.kode_akun)}</td><td>${esc(r.nama_akun)}</td><td style="text-align: right; font-family: monospace; font-weight: 700;">${fmtRp(r.saldo)}</td></tr>`).join('')}
                        </tbody>
                    </table>
                </div>
                <div class="inv-totals-block">
                    <div class="inv-total-row"><span>Total Kewajiban &amp; Ekuitas (+ Laba Berjalan)</span><span style="font-family: monospace; font-weight: 700;">${fmtRp(bs.total_liabilities_equity)}</span></div>
                    <div class="inv-grand-divider"></div>
                    <div class="inv-grand-row"><div class="inv-grand-label">TOTAL HARTA / ASET STUDIO</div><div class="inv-grand-amount">${fmtRp(bs.total_assets)}</div></div>
                </div>
                <div class="inv-footer-note"><strong>Disusun otomatis oleh Sistem ERP Singgah Sana Musik</strong><br>Dicetak oleh: ${esc(adminName)}.</div>
            `;
            if (titleEl) titleEl.textContent = 'Pratinjau Cetak Neraca Keuangan (PDF)';
        } else {
            const inc = st.income_statement;
            const periode = (inc.start_date && inc.end_date) ? `${fmtDate(inc.start_date)} s/d ${fmtDate(inc.end_date)}` : 'Semua Periode';
            const rows = [
                ...(inc.revenue_items || []).map(r => ({ group: 'Pendapatan', ...r })),
                ...(inc.expense_items || []).map(r => ({ group: 'Beban', ...r }))
            ];
            sheet.innerHTML = `
                <div class="inv-header-row">
                    <div>
                        <h2 class="inv-brand-title">Singgah Sana Musik</h2>
                        <div class="inv-brand-meta">Jl. Kumudasmoro Tengah Raya No.400A, Semarang<br>Laporan Laba Rugi Resmi (Profit &amp; Loss)</div>
                    </div>
                    <div class="inv-badge-col">
                        <div class="inv-badge-pill">LABA RUGI</div>
                        <div class="inv-doc-number">PL/SSM/${nowStr.replace(/-/g, '')}</div>
                    </div>
                </div>
                <div class="inv-meta-grid">
                    <div><div class="inv-meta-label">Tanggal Cetak</div><div class="inv-meta-val">${esc(fmtDate(nowStr))}</div></div>
                    <div><div class="inv-meta-label">Periode</div><div class="inv-meta-val">${esc(periode)}</div></div>
                    <div><div class="inv-meta-label">Margin Laba</div><div class="inv-meta-val ${inc.net_profit >= 0 ? 'inv-status-lunas' : 'inv-status-pending'}">${inc.profit_margin_pct || 0}%</div></div>
                </div>
                <div class="inv-table-wrap">
                    <table class="inv-editorial-table">
                        <thead><tr><th>Kategori</th><th>Kode</th><th>Nama Akun</th><th style="text-align: right;">Nominal</th></tr></thead>
                        <tbody>
                            ${rows.length ? rows.map(r => `<tr><td>${esc(r.group)}</td><td style="font-family: monospace;">${esc(r.kode_akun)}</td><td>${esc(r.nama_akun)}</td><td style="text-align: right; font-family: monospace; font-weight: 700;">${fmtRp(r.saldo)}</td></tr>`).join('') : '<tr><td colspan="4" style="text-align:center;">Belum ada transaksi pendapatan/beban pada periode ini.</td></tr>'}
                        </tbody>
                    </table>
                </div>
                <div class="inv-totals-block">
                    <div class="inv-total-row"><span>Total Pendapatan Usaha</span><span style="font-family: monospace; font-weight: 600;">${fmtRp(inc.total_revenue)}</span></div>
                    <div class="inv-total-row" style="color: #B91C1C;"><span>Total Beban Operasional</span><span style="font-family: monospace; font-weight: 600;">- ${fmtRp(inc.total_expense)}</span></div>
                    <div class="inv-grand-divider"></div>
                    <div class="inv-grand-row"><div class="inv-grand-label">LABA / RUGI BERSIH</div><div class="inv-grand-amount">${fmtRp(inc.net_profit)}</div></div>
                </div>
                <div class="inv-footer-note"><strong>Disusun otomatis oleh Sistem ERP Singgah Sana Musik</strong><br>Dicetak oleh: ${esc(adminName)}.</div>
            `;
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

        const optionsHtml = this.coaList.map(c => `
            <option value="${c.kode_akun}">[${c.kode_akun}] ${c.nama_akun}</option>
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
                <button type="button" onclick="AccountingApp.removeJournalRow(${rowId})" class="btn btn-sm btn-danger" style="padding: 4px 8px;">✕</button>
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
                alertEl.innerHTML = '✅ Jurnal seimbang! Siap disimpan.';
            } else {
                alertEl.style.display = 'block';
                alertEl.style.background = 'rgba(239, 68, 68, 0.16)';
                alertEl.style.color = '#EF4444';
                alertEl.style.borderColor = 'rgba(239, 68, 68, 0.4)';
                alertEl.innerHTML = `⚠️ Jurnal belum seimbang. Selisih: ${this.formatRupiah(diff)}`;
            }
        }
    },

    async saveJournal() {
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
        }
    },

    // MODAL COA
    openCoaModal() {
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
        const kode = document.getElementById('coaKode').value.trim();
        const nama = document.getElementById('coaNama').value.trim();
        const tipe = document.getElementById('coaTipe').value;
        const saldo = document.getElementById('coaSaldo').value;

        if (!kode || !nama) {
            alert('Kode dan nama akun wajib diisi!');
            return;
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

            htmlRows += `
                <tr style="${isValid ? '' : 'background: rgba(239, 68, 68, 0.08);'}">
                    <td><strong style="font-family: monospace;">${kode || '-'}</strong></td>
                    <td><strong>${nama || '<span style="color:#ef4444;">(Wajib diisi)</span>'}</strong></td>
                    <td><span class="badge" style="font-size: 11px;">${jenis || tipe}</span></td>
                    <td><span class="badge ${rekonsiliasi.toUpperCase().includes('TRUE') ? 'badge-lunas' : 'badge-belum'}" style="font-size: 10px;">${rekonsiliasi}</span></td>
                    <td>
                        ${isValid 
                            ? '<span class="badge badge-lunas" style="font-size: 10px;">✅ Valid</span>' 
                            : '<span class="badge badge-belum" style="font-size: 10px;">⚠️ Tidak Lengkap</span>'}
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
                alert(`✅ ${result.message}`);
                this.closeCoaImportModal();
                await this.loadCOA();
                await this.loadTrialBalance();
                await this.loadOverview();
            } else {
                alert(`⚠️ Gagal impor: ${result.message || 'Kesalahan server'}`);
            }
        } catch (e) {
            console.error(e);
            alert('Kesalahan koneksi ke server saat mengimpor Bagan Akun.');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = '🚀 Masukkan ke Bagan Akun';
            }
        }
    }
};

window.AccountingApp = AccountingApp;

document.addEventListener('DOMContentLoaded', () => {
    AccountingApp.init();
});

