/**
 * ========================================================
 * CLIENT APP CONTROLLER - SINGGAH SANA MUSIK
 * Menangani Katalog Studio, Alat, Booking Realtime & WA
 * Terhubung 100% ke Cloud Supabase / Node.js API
 * ========================================================
 */

const App = {
    items: [],
    liveStatusMap: {},
    selectedItemId: 1,

    async init() {
        await Promise.all([
            window.Auth ? Auth.checkSession() : Promise.resolve(),
            this.loadItems(),
            this.loadLiveStatus()
        ]);
        this.setDefaultDateTime();
        if (!this._eventsBound) {
            this._eventsBound = true;
            this.bindEvents();
            this.setupNavScrollSpy();
            setInterval(() => this.loadLiveStatus(), 60000);
        }
        this.calculateTotal();
    },

    async loadLiveStatus() {
        try {
            const url = window.resolveApi ? window.resolveApi('api/bookings.php?action=live_status') : 'api/bookings.php?action=live_status';
            const res = await fetch(url);
            const result = await res.json();
            if (result.status === 'success' && result.data) {
                this.liveStatusMap = result.data;
                this.renderConsoleDeck();
            }
        } catch (e) {}
    },

    toggleMobileNav() {
        const nav = document.getElementById('publicNav');
        const btn = document.getElementById('mobileMenuBtn');
        if (!nav) return;
        const isOpen = nav.classList.toggle('mobile-open');
        if (btn) {
            btn.innerHTML = isOpen ? window.SsmIcons.x(18) : window.SsmIcons.menu(18);
            btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }
    },

    closeMobileNav() {
        const nav = document.getElementById('publicNav');
        const btn = document.getElementById('mobileMenuBtn');
        if (nav) nav.classList.remove('mobile-open');
        if (btn) {
            btn.innerHTML = window.SsmIcons.menu(18);
            btn.setAttribute('aria-expanded', 'false');
        }
    },

    formatRupiah(num) {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(num || 0);
    },

    resolvePhoto(url, fallback) {
        if (window.sanitizeSafeImgUrl) {
            return window.sanitizeSafeImgUrl(url, fallback);
        }
        if (!url) return fallback;
        if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:image/')) {
            return window.escapeHtml ? window.escapeHtml(url) : url;
        }
        return (window.escapeHtml ? window.escapeHtml(url) : url).replace(/^\/+/, '');
    },

    // 1. MEMUAT DATA DARI API (Dengan Instant Cache agar langsung tampil 0ms)
    async loadItems() {
        const applyItems = (data) => {
            if (!Array.isArray(data) || data.length === 0) return;
            this.items = data;
            this.currentCategory = this.currentCategory || 'all';
            this.renderCatalog();
            this.renderConsoleDeck();
            this.populateBookingDropdown();
        };

        const cached = window.SsmCache ? SsmCache.get('items_public') : null;
        if (cached) {
            applyItems(cached);
        }

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/items.php?action=list') : 'api/items.php?action=list';
            const res = await fetch(apiUrl);
            const result = await res.json();
            if (result.status === 'success' && Array.isArray(result.data) && result.data.length > 0) {
                if (window.SsmCache) SsmCache.set('items_public', result.data);
                applyItems(result.data);
            } else if (!cached) {
                throw new Error(result.message || 'Data inventaris kosong');
            }
        } catch (e) {
            if (cached) return;
            console.warn('Gagal memuat katalog dari API, menggunakan data cadangan lokal:', e);
            // Cadangan data jika API belum siap
            applyItems([
                { id: 1, tipe: 'studio', nama: 'Studio 1 - VIP Rehearsal & Recording', harga: 60000, status: 'tersedia', deskripsi: 'Studio kedap suara ber-AC full akustik dengan drum Tama Silverstar, ampli Marshall & Ampeg, mic condenser & dyn.', gambar: 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80' },
                { id: 2, tipe: 'studio', nama: 'Studio 2 - Regular Band Rehearsal', harga: 45000, status: 'tersedia', deskripsi: 'Ruang latihan band 4-6 musisi dengan drum Pearl Export, amplifier gitar Fender & Laney, bass cabinet.', gambar: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80' },
                { id: 3, tipe: 'studio', nama: 'Studio 3 - Acoustic & Podcasting Space', harga: 35000, status: 'tersedia', deskripsi: 'Ruang rekaman akustik & podcast untuk solois/konten kreator dengan 4 mic Shure SM7B dan audio interface Rode.', gambar: 'https://images.unsplash.com/photo-1598653222000-6b7b7a552625?w=600&q=80' },
                { id: 4, tipe: 'alat', nama: 'Drum Kit Tama Superstar Classic Maple', harga: 25000, status: 'tersedia', deskripsi: 'Full set 5-piece drum dengan cymbal Zildjian Planet Z set & double pedal Tama Iron Cobra.', gambar: 'https://images.unsplash.com/photo-1543443374-b6fe10a6ab7b?w=600&q=80' },
                { id: 5, tipe: 'alat', nama: 'Gitar Head & Cabinet Marshall JCM 900', harga: 20000, status: 'tersedia', deskripsi: 'Head amp tabung legendaris dengan cabinet 4x12 Marshall 1960A untuk karakter distorsi tajam.', gambar: 'https://images.unsplash.com/photo-1558098329-a11cff621064?w=600&q=80' },
                { id: 6, tipe: 'alat', nama: 'Bass Amplifier Ampeg BA-210 V2 450W', harga: 20000, status: 'tersedia', deskripsi: 'Ampli bass punchy berkarakter solid-state dengan teknologi Scrambler overdrive.', gambar: 'https://images.unsplash.com/photo-1516924962500-2b4b3b99ea02?w=600&q=80' },
                { id: 7, tipe: 'alat', nama: 'Keyboard Synthesizer Roland XPS-10', harga: 25000, status: 'tersedia', deskripsi: 'Keyboard workstation panggung dengan ribuan sound akustik, string, synth, dan rhythm pads.', gambar: 'https://images.unsplash.com/photo-1514119412350-e174d90d280e?w=600&q=80' },
                { id: 8, tipe: 'alat', nama: 'Mic Wireless Set Shure GLXD4 Dual', harga: 15000, status: 'tersedia', deskripsi: '2 unit mic wireless UHF anti-interferensi untuk vokal panggung dan MC studio.', gambar: 'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=600&q=80' }
            ]);
        }
    },

    // Filter Kategori Katalog
    filterCategory(category) {
        this.currentCategory = category;
        document.querySelectorAll('.filter-pill').forEach(pill => {
            const cat = pill.getAttribute('data-category') || 'all';
            if (cat === category) {
                pill.classList.add('active');
            } else {
                pill.classList.remove('active');
            }
        });
        this.renderCatalog();
    },

    // Render Gabungan / Terfilter dengan Karakteristik DKV Musik
    renderCatalog() {
        const studiosContainer = document.getElementById('studiosContainer');
        const gearsContainer = document.getElementById('gearsContainer');
        const studiosSection = document.getElementById('studiosSection');
        const gearsSection = document.getElementById('gearsSection');

        const cat = this.currentCategory;

        // Render Studios
        if (studiosContainer) {
            const studios = this.items.filter(i => i.tipe === 'studio');
            const showStudios = (cat === 'all' || cat === 'studio');
            if (studiosSection) studiosSection.style.display = showStudios ? 'block' : 'none';

            if (studios.length === 0) {
                studiosContainer.innerHTML = '<p style="color: var(--text-muted); text-align: center; grid-column: 1/-1;">Belum ada studio musik yang terdaftar.</p>';
            } else {
                const esc = window.escapeHtml || (x => String(x || ''));
                studiosContainer.innerHTML = studios.map(s => {
                    const priceDaily = this.formatRupiah(s.harga * 24);
                    const safeName = esc(s.nama);
                    const safeDesc = esc(s.deskripsi || 'Studio musik profesional dengan perlengkapan lengkap siap pakai.');
                    const isMaint = s.status === 'perbaikan';
                    const topBadgeHtml = isMaint
                        ? `<span style="position: absolute; top: 12px; right: 12px; background: rgba(11, 11, 18, 0.9); color: #F59E0B; border: 1px solid rgba(245, 158, 11, 0.5); padding: 3px 10px; border-radius: var(--radius-full); font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; gap: 5px;">
                               ${window.SsmIcons ? window.SsmIcons.wrench(11) : ''} MAINTENANCE
                           </span>`
                        : `<span style="position: absolute; top: 12px; right: 12px; background: rgba(11, 11, 18, 0.85); color: #10B981; border: 1px solid rgba(16, 185, 129, 0.4); padding: 3px 10px; border-radius: var(--radius-full); font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; gap: 5px;">
                               <span style="width: 6px; height: 6px; border-radius: 50%; background: #10B981;"></span>
                               TERSEDIA
                           </span>`;
                    const actionBtnHtml = isMaint
                        ? `<button type="button" disabled class="btn btn-sm" style="display:inline-flex;align-items:center;gap:6px;opacity:0.55;cursor:not-allowed;background:rgba(245,158,11,0.16);color:#F59E0B;border:1px solid rgba(245,158,11,0.4);">
                               ${window.SsmIcons ? window.SsmIcons.wrench(13) : ''} <span>Sedang Maintenance</span>
                           </button>`
                        : `<button onclick="App.selectForBooking(${Number(s.id)})" class="btn btn-sm" style="display:inline-flex;align-items:center;gap:6px;">
                               ${window.SsmIcons ? window.SsmIcons.zap(13) : ''} <span>Pesan Studio</span>
                           </button>`;
                    return `
                        <div class="item-card"${isMaint ? ' style="opacity: 0.88;"' : ''}>
                            <div style="position: relative;">
                                <img src="${this.resolvePhoto(s.gambar, 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80')}" 
                                     onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=600&q=80';"
                                     alt="${safeName}" 
                                     loading="lazy" decoding="async"
                                     class="item-card-image">
                                ${topBadgeHtml}
                            </div>
                            <div class="item-card-body">
                                <div>
                                    <div style="display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap;">
                                        <span class="item-badge item-badge-studio">Ruang Studio</span>
                                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); background: var(--bg-subtle); padding: 3px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border-color);">Kedap Suara 55dB</span>
                                    </div>
                                    <h3 class="item-title">${safeName}</h3>
                                    <p class="item-desc">${safeDesc}</p>
                                </div>
                                <div style="border-top: 1px solid var(--border-color); padding-top: 14px; margin-top: 10px;">
                                    <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; gap: 8px; flex-wrap: wrap;">
                                        <div>
                                            <div class="item-price">${this.formatRupiah(s.harga)}<small style="font-size: 13px; color: var(--text-muted);">/jam</small></div>
                                            <div style="font-size: 11.5px; color: var(--text-muted);">${priceDaily} / 24 Jam</div>
                                        </div>
                                        ${actionBtnHtml}
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Render Gears (Alat Musik)
        if (gearsContainer) {
            const gears = this.items.filter(i => {
                if (cat === 'all') return i.tipe === 'alat';
                if (cat === 'studio') return false;
                if (cat === 'ampli') return i.nama.toLowerCase().includes('marshall') || i.nama.toLowerCase().includes('ampeg') || i.nama.toLowerCase().includes('head');
                if (cat === 'drum') return i.nama.toLowerCase().includes('drum');
                if (cat === 'audio') return i.nama.toLowerCase().includes('mic') || i.nama.toLowerCase().includes('roland') || i.nama.toLowerCase().includes('keyboard');
                return i.tipe === 'alat';
            });

            const showGears = (cat !== 'studio');
            if (gearsSection) gearsSection.style.display = showGears ? 'block' : 'none';

            if (gears.length === 0) {
                gearsContainer.innerHTML = '<p style="color: var(--text-muted); text-align: center; grid-column: 1/-1;">Tidak ada peralatan yang cocok dengan filter yang dipilih.</p>';
            } else {
                const esc = window.escapeHtml || (x => String(x || ''));
                gearsContainer.innerHTML = gears.map(g => {
                    const priceDaily = this.formatRupiah(g.harga * 24);
                    const safeName = esc(g.nama);
                    const safeDesc = esc(g.deskripsi || 'Instrumen berkualitas terawat untuk latihan maupun perform panggung.');
                    const isMaint = g.status === 'perbaikan';
                    const gearBadgeHtml = isMaint
                        ? `<span style="position: absolute; top: 12px; right: 12px; background: rgba(11, 11, 18, 0.9); color: #F59E0B; border: 1px solid rgba(245, 158, 11, 0.5); padding: 3px 10px; border-radius: var(--radius-full); font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; gap: 5px;">
                               ${window.SsmIcons ? window.SsmIcons.wrench(11) : ''} MAINTENANCE
                           </span>`
                        : `<span style="position: absolute; top: 12px; right: 12px; background: rgba(11, 11, 18, 0.85); color: var(--accent-orange); border: 1px solid rgba(245, 158, 11, 0.4); padding: 3px 10px; border-radius: var(--radius-full); font-size: 11px; font-weight: 800;">
                               INSTRUMEN
                           </span>`;
                    const gearBtnHtml = isMaint
                        ? `<button type="button" disabled class="btn btn-sm btn-outline" style="display:inline-flex;align-items:center;gap:6px;opacity:0.55;cursor:not-allowed;color:#F59E0B;border-color:rgba(245,158,11,0.45);">
                               ${window.SsmIcons ? window.SsmIcons.wrench(13) : ''} <span>Sedang Maintenance</span>
                           </button>`
                        : `<button onclick="App.selectForBooking(${Number(g.id)})" class="btn btn-sm btn-outline" style="display:inline-flex;align-items:center;gap:6px;">
                               ${window.SsmIcons ? window.SsmIcons.music(13) : ''} <span>Sewa Alat</span>
                           </button>`;
                    return `
                        <div class="item-card"${isMaint ? ' style="opacity: 0.88;"' : ''}>
                            <div style="position: relative;">
                                <img src="${this.resolvePhoto(g.gambar, 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80')}" 
                                     onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80';"
                                     alt="${safeName}" 
                                     loading="lazy" decoding="async"
                                     class="item-card-image">
                                ${gearBadgeHtml}
                            </div>
                            <div class="item-card-body">
                                <div>
                                    <div style="display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap;">
                                        <span class="item-badge item-badge-alat">Peralatan Panggung</span>
                                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); background: var(--bg-subtle); padding: 3px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border-color);">Unit Asli</span>
                                    </div>
                                    <h3 class="item-title">${safeName}</h3>
                                    <p class="item-desc">${safeDesc}</p>
                                </div>
                                <div style="border-top: 1px solid var(--border-color); padding-top: 14px; margin-top: 10px;">
                                    <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; gap: 8px; flex-wrap: wrap;">
                                        <div>
                                            <div class="item-price">${this.formatRupiah(g.harga)}<small style="font-size: 13px; color: var(--text-muted);">/jam</small></div>
                                            <div style="font-size: 11.5px; color: var(--text-muted);">${priceDaily} / 24 Jam</div>
                                        </div>
                                        ${gearBtnHtml}
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }
    },

    // Render Preview di Live Console Deck Hero
    renderConsoleDeck() {
        const consoleList = document.getElementById('consoleRoomList');
        if (!consoleList) return;

        const studios = this.items.filter(i => i.tipe === 'studio');
        const esc = window.escapeHtml || (s => String(s || ''));
        consoleList.innerHTML = studios.map((s, idx) => {
            const live = this.liveStatusMap ? this.liveStatusMap[String(s.id)] : null;
            const isMaint = s.status === 'perbaikan';
            let statusHtml = `<span style="display: block; font-size: 10px; color: var(--success); font-weight: 700;">● TERSEDIA</span>`;
            if (isMaint) {
                statusHtml = `<span style="display: block; font-size: 10px; color: #F59E0B; font-weight: 800;">● MAINTENANCE</span>`;
            } else if (live && live.state === 'occupied') {
                statusHtml = `<span style="display: block; font-size: 10px; color: var(--accent-orange); font-weight: 800;">● TERPAKAI s/d ${esc(live.end_time || '-')}</span>`;
            } else if (live && live.state === 'overtime') {
                statusHtml = `<span style="display: block; font-size: 10px; color: #EF4444; font-weight: 800;">● SESI SELESAI</span>`;
            }

            return `
            <div class="console-room-item" onclick="App.selectForBooking(${Number(s.id)})" style="cursor: ${isMaint ? 'not-allowed' : 'pointer'};${isMaint ? 'opacity:0.7;' : ''}" title="${isMaint ? esc(s.nama) + ' sedang maintenance' : 'Klik untuk langsung pilih ' + esc(s.nama)}">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div style="width: 28px; height: 28px; border-radius: 6px; background: #E8226C; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 12px; box-shadow: 0 4px 10px rgba(232, 34, 108, 0.35);">
                        0${idx + 1}
                    </div>
                    <div>
                        <strong style="color: var(--text-dark); display: block; font-size: 13px;">${esc(s.nama.split(' - ')[0])}</strong>
                        <span style="font-size: 11px; color: var(--text-muted);">${esc(s.nama.split(' - ')[1] || 'Studio')}</span>
                    </div>
                </div>
                <div style="text-align: right;">
                    <span style="font-size: 13px; font-weight: 800; color: var(--accent-cyan); font-family: 'Outfit', sans-serif;">
                        ${this.formatRupiah(s.harga)}<small style="color: var(--text-muted);">/jam</small>
                    </span>
                    ${statusHtml}
                </div>
            </div>
        `;
        }).join('');
    },

    // 4. POPULASI DROPDOWN FORM BOOKING DARI DATABASE
    populateBookingDropdown() {
        const select = document.getElementById('bookingItemSelect');
        if (!select) return;

        const firstAvail = this.items.find(i => i.status !== 'perbaikan');
        const currentSelected = this.items.find(i => i.id == this.selectedItemId);
        if ((!currentSelected || currentSelected.status === 'perbaikan') && firstAvail) {
            this.selectedItemId = firstAvail.id;
        }

        const esc = window.escapeHtml || (x => String(x || ''));
        select.innerHTML = this.items.map(i => {
            const isMaint = i.status === 'perbaikan';
            return `
            <option value="${Number(i.id)}" data-harga="${Number(i.harga) || 0}" data-status="${esc(i.status || 'tersedia')}" ${i.id == this.selectedItemId ? 'selected' : ''} ${isMaint ? 'disabled' : ''}>
                [${esc((i.tipe || 'studio').toUpperCase())}] ${esc(i.nama)} - ${this.formatRupiah(i.harga)}/jam${isMaint ? ' [SEDANG MAINTENANCE]' : ''}
            </option>
        `;
        }).join('');
    },

    // Pilih Chip Durasi Cepat
    selectDurationChip(val) {
        const durationSelect = document.getElementById('bookingDuration');
        if (durationSelect) {
            durationSelect.value = val;
            const customContainer = document.getElementById('customDurationContainer');
            if (val === 'custom') {
                if (customContainer) customContainer.style.display = 'block';
                const customValInput = document.getElementById('customDurationValue');
                if (customValInput) customValInput.focus();
            } else {
                if (customContainer) customContainer.style.display = 'none';
            }
        }

        // Update active chip
        document.querySelectorAll('.duration-chip').forEach(chip => {
            const chipVal = chip.getAttribute('data-value');
            if (chipVal === String(val)) {
                chip.classList.add('active');
            } else {
                chip.classList.remove('active');
            }
        });

        this.calculateTotal();
    },

    // Pilih item langsung dan scroll ke form
    selectForBooking(itemId) {
        const target = this.items.find(i => Number(i.id) === Number(itemId));
        if (target && target.status === 'perbaikan') {
            alert(`${target.nama} sedang dalam masa maintenance/perbaikan dan sementara tidak dapat dipesan.`);
            return;
        }
        this.selectedItemId = itemId;
        const select = document.getElementById('bookingItemSelect');
        if (select) select.value = itemId;
        this.calculateTotal();

        const formSection = document.getElementById('bookingSection');
        if (formSection) {
            formSection.scrollIntoView({ behavior: 'smooth' });
        }
    },

    // Set tanggal hari ini dan jam default
    setDefaultDateTime() {
        const dateInput = document.getElementById('bookingDate');
        if (dateInput && !dateInput.value) {
            const today = new Date().toISOString().slice(0, 10);
            dateInput.value = today;
        }

        const timeInput = document.getElementById('bookingTime');
        if (timeInput && !timeInput.value) {
            timeInput.value = '14:00';
        }
    },

    bindEvents() {
        const itemSelect = document.getElementById('bookingItemSelect');
        if (itemSelect) {
            itemSelect.addEventListener('change', () => this.calculateTotal());
        }

        const durationSelect = document.getElementById('bookingDuration');
        const customContainer = document.getElementById('customDurationContainer');
        const customValInput = document.getElementById('customDurationValue');
        const customUnitSelect = document.getElementById('customDurationUnit');

        if (durationSelect) {
            durationSelect.addEventListener('change', () => {
                if (durationSelect.value === 'custom') {
                    if (customContainer) customContainer.style.display = 'block';
                    if (customValInput) customValInput.focus();
                } else {
                    if (customContainer) customContainer.style.display = 'none';
                }

                // Sync chip active
                document.querySelectorAll('.duration-chip').forEach(chip => {
                    const chipVal = chip.getAttribute('data-value');
                    if (chipVal === durationSelect.value) {
                        chip.classList.add('active');
                    } else {
                        chip.classList.remove('active');
                    }
                });

                this.calculateTotal();
            });
        }

        if (customValInput) {
            customValInput.addEventListener('input', () => this.calculateTotal());
            customValInput.addEventListener('change', () => this.calculateTotal());
        }

        if (customUnitSelect) {
            customUnitSelect.addEventListener('change', () => this.calculateTotal());
        }

        const dateInput = document.getElementById('bookingDate');
        const timeInput = document.getElementById('bookingTime');
        if (dateInput) dateInput.addEventListener('change', () => this.checkConflict());
        if (timeInput) {
            timeInput.addEventListener('change', () => this.checkConflict());
            timeInput.addEventListener('input', () => this.checkConflict());
        }

        // Binding submit booking & cegah tidak sengaja tekan Enter di input teks/angka/tanggal/jam
        const bookingForm = document.getElementById('bookingForm');
        if (bookingForm) {
            bookingForm.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && e.target && e.target.tagName !== 'TEXTAREA' && e.target.type !== 'submit' && e.target.type !== 'button') {
                    e.preventDefault();
                }
            });
            bookingForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.submitBooking();
            });
        }

        // Auto-tutup menu mobile saat item navigasi ditekan atau kembali ke desktop
        const publicNav = document.getElementById('publicNav');
        if (publicNav) {
            publicNav.querySelectorAll('a, button').forEach(el => {
                el.addEventListener('click', () => this.closeMobileNav());
            });
        }
        window.addEventListener('resize', () => {
            if (window.innerWidth > 1024) {
                this.closeMobileNav();
            }
        });
    },

    setupNavScrollSpy() {
        const publicNav = document.getElementById('publicNav');
        if (!publicNav) return;

        const navLinks = Array.from(publicNav.querySelectorAll('a[href^="#"]'));
        if (navLinks.length === 0) return;

        const sections = navLinks
            .map(link => {
                const targetId = link.getAttribute('href').slice(1);
                const el = document.getElementById(targetId);
                return el ? { link, el, hash: '#' + targetId } : null;
            })
            .filter(Boolean);

        if (sections.length === 0) return;

        const setActiveLink = (activeHash) => {
            navLinks.forEach(link => {
                link.classList.toggle('active', link.getAttribute('href') === activeHash);
            });
        };

        let clickLockUntil = 0;

        navLinks.forEach(link => {
            link.addEventListener('click', () => {
                const hash = link.getAttribute('href');
                if (hash) {
                    clickLockUntil = Date.now() + 600;
                    setActiveLink(hash);
                }
            });
        });

        const updateFromScroll = () => {
            if (Date.now() < clickLockUntil) return;

            const scrollTop = window.scrollY || window.pageYOffset || 0;
            if (scrollTop < 40) {
                setActiveLink(sections[0].hash);
                return;
            }

            // Jika sudah di paling bawah halaman, aktifkan bagian terakhir
            if ((window.innerHeight + scrollTop) >= (document.documentElement.scrollHeight - 24)) {
                setActiveLink(sections[sections.length - 1].hash);
                return;
            }

            const offset = 120;
            let currentHash = sections[0].hash;
            for (const item of sections) {
                const top = item.el.getBoundingClientRect().top;
                if (top <= offset) {
                    currentHash = item.hash;
                }
            }
            setActiveLink(currentHash);
        };

        // Sinkronkan segera jika URL memiliki hash (mis. index.html#catalogSection)
        if (window.location.hash && sections.some(s => s.hash === window.location.hash)) {
            clickLockUntil = Date.now() + 400;
            setActiveLink(window.location.hash);
        } else {
            updateFromScroll();
        }

        window.addEventListener('hashchange', () => {
            if (window.location.hash && sections.some(s => s.hash === window.location.hash)) {
                clickLockUntil = Date.now() + 600;
                setActiveLink(window.location.hash);
            }
        });

        let ticking = false;
        window.addEventListener('scroll', () => {
            if (!ticking) {
                window.requestAnimationFrame(() => {
                    updateFromScroll();
                    ticking = false;
                });
                ticking = true;
            }
        }, { passive: true });
    },

    // 5. HELPER MENGHITUNG DURASI AKTIF (JAM, HARI, ATAU KUSTOM TULIS SENDIRI)
    getEffectiveDuration() {
        const durationSelect = document.getElementById('bookingDuration');
        if (!durationSelect) return { hours: 2, label: '2 Jam', isDaily: false };

        const val = durationSelect.value;
        if (val === 'custom') {
            const customValInput = document.getElementById('customDurationValue');
            const customUnitSelect = document.getElementById('customDurationUnit');
            const count = Math.max(1, parseInt(customValInput ? customValInput.value : 1, 10) || 1);
            const unit = customUnitSelect ? customUnitSelect.value : 'hari';

            if (unit === 'hari') {
                const hours = count * 24;
                return {
                    hours: hours,
                    days: count,
                    unit: 'hari',
                    isDaily: true,
                    label: `${count} Hari (${hours} Jam)`
                };
            } else {
                return {
                    hours: count,
                    days: 0,
                    unit: 'jam',
                    isDaily: count >= 24,
                    label: `${count} Jam`
                };
            }
        }

        const hours = parseInt(val, 10) || 2;
        if (hours === 24) return { hours: 24, days: 1, unit: 'hari', isDaily: true, label: '1 Hari (24 Jam)' };
        if (hours === 48) return { hours: 48, days: 2, unit: 'hari', isDaily: true, label: '2 Hari (48 Jam)' };
        if (hours === 72) return { hours: 72, days: 3, unit: 'hari', isDaily: true, label: '3 Hari (72 Jam)' };
        return { hours: hours, days: 0, unit: 'jam', isDaily: false, label: `${hours} Jam` };
    },

    // 6. KALKULASI TOTAL BIAYA WAKTU NYATA
    calculateTotal() {
        const itemSelect = document.getElementById('bookingItemSelect');
        if (!itemSelect) return;

        const selectedOption = itemSelect.selectedIndex >= 0 ? itemSelect.options[itemSelect.selectedIndex] : null;
        const ratePerHour = selectedOption ? parseFloat(selectedOption.getAttribute('data-harga') || 0) : 60000;
        
        const eff = this.getEffectiveDuration();
        const roomTotal = ratePerHour * eff.hours;

        // Add-ons
        let extraTotal = 0;
        document.querySelectorAll('input[name="bookingAddons"]:checked').forEach(cb => {
            extraTotal += parseFloat(cb.getAttribute('data-harga') || 25000);
        });

        const grandTotal = roomTotal + extraTotal;

        // Update tampilan kalkulator
        const calcItemName = document.getElementById('calcItemName');
        const calcDuration = document.getElementById('calcDuration');
        const calcItemTotal = document.getElementById('calcItemTotal');
        const calcExtraTotal = document.getElementById('calcExtraTotal');
        const calcGrandTotal = document.getElementById('calcGrandTotal');

        if (calcItemName) {
            calcItemName.textContent = selectedOption ? selectedOption.text.split(' - ')[0] : 'Sewa Studio Musik';
        }
        if (calcDuration) calcDuration.textContent = eff.label;
        if (calcItemTotal) calcItemTotal.textContent = this.formatRupiah(roomTotal);
        if (calcExtraTotal) calcExtraTotal.textContent = this.formatRupiah(extraTotal);
        if (calcGrandTotal) calcGrandTotal.textContent = this.formatRupiah(grandTotal);

        this.checkConflict();
    },

    // 7. VALIDASI JAM OPERASIONAL & DETEKSI BENTROK JADWAL VIA API
    validateOperatingHours(startTime, durationHours) {
        const parts = String(startTime || '').trim().split(':');
        if (parts.length < 2) return null;
        const h = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        if (isNaN(h) || isNaN(m)) return null;

        const startMin = (h * 60) + m;
        const OPEN_MIN = 9 * 60;        // 09:00 WIB
        const LAST_ORDER_MIN = 20 * 60; // 20:00 WIB
        const CLOSE_MIN = 21 * 60;      // 21:00 WIB

        if (startMin < OPEN_MIN || startMin > LAST_ORDER_MIN) {
            return 'Studio buka pukul 09.00 - 21.00 WIB (Last Order jam 20.00 WIB). Pemesanan di atas jam 20.00 / jam 21.00 WIB sudah tidak dapat dilakukan karena studio tutup pukul 21.00 WIB.';
        }

        const durH = Math.max(1, parseInt(durationHours, 10) || 1);
        if (durH < 24) {
            const endMin = startMin + (durH * 60);
            if (endMin > CLOSE_MIN) {
                const endH = Math.floor(endMin / 60) % 24;
                const endM = endMin % 60;
                const endFormatted = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
                return `Sesi berakhir pukul ${endFormatted} WIB (melewati jam tutup studio pukul 21.00 WIB). Last Order jam 20.00 WIB maksimal untuk 1 jam — majukan jam mulai atau kurangi durasi.`;
            }
        }
        return null;
    },

    async checkConflict() {
        const itemSelect = document.getElementById('bookingItemSelect');
        const dateInput = document.getElementById('bookingDate');
        const timeInput = document.getElementById('bookingTime');
        const conflictStatusEl = document.getElementById('calcConflictStatus');

        if (!itemSelect || !dateInput || !timeInput || !conflictStatusEl) return;

        const itemId = itemSelect.value;
        const date = dateInput.value;
        const startTime = timeInput.value;
        const eff = this.getEffectiveDuration();
        const duration = eff.hours;

        if (!itemId || !date || !startTime) return;

        const chosenItem = this.items.find(i => Number(i.id) === Number(itemId));
        if (chosenItem && chosenItem.status === 'perbaikan') {
            const esc = window.escapeHtml || (x => String(x || ''));
            conflictStatusEl.innerHTML = `
                <div style="padding: 10px 12px; border-radius: var(--radius-md); background: rgba(245, 158, 11, 0.16); border: 1.5px solid rgba(245, 158, 11, 0.45); color: #F59E0B; font-size: 12px; margin-top: 10px; font-weight: 600; line-height: 1.45;">
                    <strong>Sedang Maintenance:</strong> ${esc(chosenItem.nama)} sedang dalam perbaikan dan belum dapat dipesan.
                </div>
            `;
            return;
        }

        const hoursError = this.validateOperatingHours(startTime, duration);
        if (hoursError) {
            const esc = window.escapeHtml || (x => String(x || ''));
            conflictStatusEl.innerHTML = `
                <div style="padding: 10px 12px; border-radius: var(--radius-md); background: rgba(239, 68, 68, 0.16); border: 1.5px solid rgba(239, 68, 68, 0.45); color: #EF4444; font-size: 12px; margin-top: 10px; font-weight: 600; line-height: 1.45;">
                    <strong>Di Luar Jam Operasional:</strong> ${esc(hoursError)}
                </div>
            `;
            return;
        }

        try {
            const url = window.resolveApi 
                ? window.resolveApi(`api/bookings.php?action=check_conflict&item_id=${itemId}&date=${date}&start_time=${startTime}&duration=${duration}`)
                : `api/bookings.php?action=check_conflict&item_id=${itemId}&date=${date}&start_time=${startTime}&duration=${duration}`;
            const res = await fetch(url);
            const result = await res.json();

            if (result.status === 'success') {
                if (result.conflict) {
                    const esc = window.escapeHtml || (x => String(x || ''));
                    const prefix = result.reason === 'maintenance'
                        ? 'Sedang Maintenance:'
                        : (result.reason === 'closed_hours' ? 'Di Luar Jam Operasional:' : 'Jadwal Bentrok:');
                    conflictStatusEl.innerHTML = `
                        <div style="padding: 10px; border-radius: var(--radius-md); background: rgba(239, 68, 68, 0.16); border: 1.5px solid rgba(239, 68, 68, 0.4); color: #EF4444; font-size: 12px; margin-top: 10px; font-weight: 600;">
                            <strong>${prefix}</strong> ${esc(result.message)}
                        </div>
                    `;
                } else {
                    conflictStatusEl.innerHTML = `
                        <div style="padding: 8px 10px; border-radius: var(--radius-md); background: rgba(16, 185, 129, 0.16); border: 1.5px solid rgba(16, 185, 129, 0.4); color: #10B981; font-size: 12px; margin-top: 10px; font-weight: 600;">
                            <strong>Jadwal Kosong:</strong> Siap untuk dipesan.
                        </div>
                    `;
                }
            }
        } catch (e) {
            console.warn('Gagal cek jadwal bentrok:', e);
        }
    },

    // 8. KONFIRMASI DATA SEBELUM SIMPAN & SUBMIT BOOKING KE DATABASE
    async submitBooking() {
        const form = document.getElementById('bookingForm');
        if (!form) return;

        const preSelect = document.getElementById('bookingItemSelect');
        const preOpt = preSelect && preSelect.selectedIndex >= 0 ? preSelect.options[preSelect.selectedIndex] : null;
        const preItem = this.items.find(i => Number(i.id) === Number(preSelect ? preSelect.value : 0));
        if ((preOpt && (preOpt.disabled || preOpt.getAttribute('data-status') === 'perbaikan')) || (preItem && preItem.status === 'perbaikan')) {
            alert('Studio atau alat yang dipilih sedang dalam masa maintenance dan tidak dapat dipesan.');
            return;
        }

        const timeInput = document.getElementById('bookingTime');
        const eff = this.getEffectiveDuration();
        const hoursError = this.validateOperatingHours(timeInput ? timeInput.value : '', eff.hours);
        if (hoursError) {
            this.checkConflict();
            if (timeInput) timeInput.focus();
            alert(hoursError);
            return;
        }

        const formData = new FormData(form);
        const customerName = String(formData.get('customer_name') || '').trim();
        const customerPhone = String(formData.get('customer_phone') || '').trim();
        const bookingDate = String(formData.get('booking_date') || '').trim();
        const startTime = String(formData.get('start_time') || '').trim();

        if (!customerName || !customerPhone || !bookingDate || !startTime) {
            alert('Mohon lengkapi nama band/penyewa, nomor WhatsApp, tanggal sewa, dan jam mulai terlebih dahulu.');
            return;
        }

        const addonNames = [];
        let extraTotal = 0;
        document.querySelectorAll('input[name="bookingAddons"]:checked').forEach(cb => {
            addonNames.push(cb.value);
            extraTotal += parseFloat(cb.getAttribute('data-harga') || 25000);
        });

        const itemSelect = document.getElementById('bookingItemSelect');
        const selectedOption = itemSelect && itemSelect.selectedIndex >= 0 ? itemSelect.options[itemSelect.selectedIndex] : null;
        const itemLabel = selectedOption ? selectedOption.text.split(' - ')[0] : 'Sewa Studio Musik';
        const ratePerHour = selectedOption ? parseFloat(selectedOption.getAttribute('data-harga') || 0) : 60000;
        const grandTotal = (ratePerHour * eff.hours) + extraTotal;

        const startParts = startTime.split(':');
        const startH = parseInt(startParts[0], 10) || 9;
        const startM = parseInt(startParts[1] || '0', 10);
        const endH = eff.hours >= 24 ? (startH + (eff.hours % 24)) % 24 : (startH + eff.hours) % 24;
        const endTime = `${String(endH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;

        // Cek bentrok terbaru sebelum menampilkan modal konfirmasi
        let conflictNotice = '';
        try {
            const itemId = itemSelect ? itemSelect.value : 0;
            const cUrl = window.resolveApi
                ? window.resolveApi(`api/bookings.php?action=check_conflict&item_id=${itemId}&date=${bookingDate}&start_time=${startTime}&duration=${eff.hours}`)
                : `api/bookings.php?action=check_conflict&item_id=${itemId}&date=${bookingDate}&start_time=${startTime}&duration=${eff.hours}`;
            const cRes = await fetch(cUrl);
            const cJson = await cRes.json();
            if (cJson.status === 'success' && cJson.conflict) {
                conflictNotice = cJson.message || 'Jadwal bentrok dengan sesi lain.';
            }
        } catch (e) {}

        this.openBookingConfirmModal({
            customerName,
            customerPhone,
            itemLabel,
            bookingDate,
            startTime,
            endTime,
            durLabel: eff.label,
            addons: addonNames.join(', '),
            paymentMethod: String(formData.get('payment_method') || 'QRIS'),
            paymentStatus: String(formData.get('payment_status') || 'Lunas'),
            notes: String(formData.get('notes') || '').trim(),
            grandTotal,
            conflictNotice
        });
    },

    openBookingConfirmModal(preview) {
        const modal = document.getElementById('bookingConfirmModal');
        const summaryEl = document.getElementById('bookingConfirmSummary');
        if (!modal || !summaryEl) {
            this.executeBookingSubmit();
            return;
        }
        const esc = window.escapeHtml ? window.escapeHtml : (s) => String(s || '');
        const rows = [
            ['Nama / Band', preview.customerName],
            ['WhatsApp', preview.customerPhone],
            ['Layanan', preview.itemLabel],
            ['Tanggal Sewa', preview.bookingDate],
            ['Jam Sesi', `${preview.startTime} - ${preview.endTime} WIB (${preview.durLabel})`],
            ...(preview.addons ? [['Tambahan', preview.addons]] : []),
            ['Pembayaran', `${preview.paymentMethod} (${preview.paymentStatus})`],
            ...(preview.notes ? [['Catatan', preview.notes]] : [])
        ];

        summaryEl.innerHTML = `
            ${rows.map(([k, v]) => `
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 1px dashed var(--border-color); padding-bottom: 6px;">
                    <span style="color: var(--text-muted); flex-shrink: 0;">${esc(k)}</span>
                    <strong style="color: var(--text-dark); text-align: right; word-break: break-word;">${esc(v)}</strong>
                </div>
            `).join('')}
            <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 4px; font-size: 14.5px;">
                <span style="font-weight: 700; color: var(--text-dark);">Total Biaya</span>
                <strong style="color: var(--accent-orange); font-size: 17px;">${this.formatRupiah(preview.grandTotal)}</strong>
            </div>
            ${preview.conflictNotice ? `
                <div style="margin-top: 6px; padding: 9px 11px; border-radius: 8px; background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(239, 68, 68, 0.4); color: #EF4444; font-size: 12px; font-weight: 600;">
                    Perhatian Jadwal: ${esc(preview.conflictNotice)}
                </div>
            ` : ''}
        `;
        modal.classList.add('active');
    },

    closeBookingConfirmModal() {
        const modal = document.getElementById('bookingConfirmModal');
        if (modal) modal.classList.remove('active');
    },

    async executeBookingSubmit() {
        if (this._isSubmittingBooking) return;
        const form = document.getElementById('bookingForm');
        if (!form) return;

        const preSelect = document.getElementById('bookingItemSelect');
        const preOpt = preSelect && preSelect.selectedIndex >= 0 ? preSelect.options[preSelect.selectedIndex] : null;
        const preItem = this.items.find(i => Number(i.id) === Number(preSelect ? preSelect.value : 0));
        if ((preOpt && (preOpt.disabled || preOpt.getAttribute('data-status') === 'perbaikan')) || (preItem && preItem.status === 'perbaikan')) {
            alert('Studio atau alat yang dipilih sedang dalam masa maintenance dan tidak dapat dipesan.');
            return;
        }

        this._isSubmittingBooking = true;
        const btnConfirm = document.getElementById('btnConfirmBookingSave');
        const origConfirmText = btnConfirm ? btnConfirm.innerHTML : 'Ya, Sudah Sesuai & Simpan';
        if (btnConfirm) {
            btnConfirm.innerHTML = 'Menyimpan Pesanan...';
            btnConfirm.disabled = true;
        }

        const btnSubmit = document.getElementById('btnSubmitBooking');
        const origText = btnSubmit ? btnSubmit.innerHTML : 'Tinjau & Konfirmasi Pemesanan';
        if (btnSubmit) {
            btnSubmit.innerHTML = 'Menyimpan ke Database...';
            btnSubmit.disabled = true;
        }

        const formData = new FormData(form);

        // Kumpulkan list addons dan total biaya
        const addonNames = [];
        let extraTotal = 0;
        document.querySelectorAll('input[name="bookingAddons"]:checked').forEach(cb => {
            addonNames.push(cb.value);
            extraTotal += parseFloat(cb.getAttribute('data-harga') || 25000);
        });
        formData.append('extra_items', addonNames.join(', '));

        const itemSelect = document.getElementById('bookingItemSelect');
        const selectedOption = itemSelect && itemSelect.selectedIndex >= 0 ? itemSelect.options[itemSelect.selectedIndex] : null;
        const ratePerHour = selectedOption ? parseFloat(selectedOption.getAttribute('data-harga') || 0) : 60000;
        
        const eff = this.getEffectiveDuration();
        const grandTotal = (ratePerHour * eff.hours) + extraTotal;
        formData.set('duration_hours', eff.hours);
        formData.set('total_price', grandTotal);

        try {
            const apiUrl = window.resolveApi ? window.resolveApi('api/bookings.php?action=create') : 'api/bookings.php?action=create';
            const res = await fetch(apiUrl, {
                method: 'POST',
                body: formData
            });
            const result = await res.json();

            if (result.status === 'success') {
                this.closeBookingConfirmModal();
                if (window.SsmCache) {
                    SsmCache.clearPrefix('admin_');
                    SsmCache.clearPrefix('acc_');
                    SsmCache.clearPrefix('rep_');
                }
                const fallbackTiming = typeof window.getRentalTimingInfo === 'function'
                    ? window.getRentalTimingInfo({
                        booking_date: formData.get('booking_date'),
                        start_time: formData.get('start_time'),
                        duration_hours: eff.hours,
                        booking_status: 'Menunggu'
                    })
                    : null;
                const bookingObj = result.data || {
                    invoice_code: result.invoice_code,
                    customer_name: formData.get('customer_name'),
                    customer_phone: formData.get('customer_phone'),
                    item_name: selectedOption ? selectedOption.text.split(' - ')[0] : 'Sewa Studio Musik',
                    booking_date: formData.get('booking_date'),
                    start_time: formData.get('start_time'),
                    end_time: formData.get('start_time'),
                    duration_hours: eff.hours,
                    extra_items: addonNames.join(', '),
                    total_price: result.total_price || grandTotal,
                    payment_method: formData.get('payment_method'),
                    payment_status: formData.get('payment_status'),
                    booking_status: (fallbackTiming && fallbackTiming.phase === 'upcoming') ? 'Menunggu' : 'Aktif',
                    notes: formData.get('notes')
                };
                const waUrl = result.wa_url || this.buildBookingWaUrl(bookingObj);
                // Tampilkan Struk Pembayaran terlebih dahulu tanpa melempar langsung ke tab WhatsApp
                this.openBookingInvoiceModal(bookingObj, waUrl, true);

                form.reset();
                const customContainer = document.getElementById('customDurationContainer');
                if (customContainer) customContainer.style.display = 'none';
                this.setDefaultDateTime();
                this.calculateTotal();
            } else {
                this.closeBookingConfirmModal();
                alert(result.message || 'Gagal menyimpan pesanan.');
            }
        } catch (e) {
            console.error(e);
            this.closeBookingConfirmModal();
            alert('Terjadi kesalahan koneksi saat menyimpan data ke database.');
        } finally {
            this._isSubmittingBooking = false;
            if (btnConfirm) {
                btnConfirm.innerHTML = origConfirmText;
                btnConfirm.disabled = false;
            }
            if (btnSubmit) {
                btnSubmit.innerHTML = origText;
                btnSubmit.disabled = false;
            }
        }
    },

    buildBookingWaUrl(b) {
        if (!b) return 'https://wa.me/6281226759891';
        const durH = Math.max(1, parseInt(b.duration_hours, 10) || 2);
        const durText = durH >= 24
            ? `${Math.floor(durH / 24)} Hari` + (durH % 24 > 0 ? ` ${durH % 24} Jam` : ` (${durH} Jam)`)
            : `${durH} Jam`;
        const invCode = b.invoice_code || '-';
        const hasBrowserOrigin = typeof window !== 'undefined' && window.location && window.location.origin && !window.location.origin.startsWith('file');
        const isVercelSubdomain = hasBrowserOrigin && /\.vercel\.app$/i.test(window.location.hostname || '');
        const origin = (hasBrowserOrigin && !isVercelSubdomain)
            ? window.location.origin
            : 'https://singgah-sana-musik.my.id';
        const receiptLink = `${origin}/struk.html?code=${encodeURIComponent(invCode)}`;
        const waText = encodeURIComponent(
            `*KONFIRMASI BOOKING - SINGGAH SANA MUSIK*\n` +
            `--------------------------------------\n` +
            `- No. Invoice : ${invCode}\n` +
            `- Nama Penyewa : ${b.customer_name || 'Pelanggan'}\n` +
            (b.customer_phone ? `- WhatsApp : ${b.customer_phone}\n` : '') +
            `- Studio / Alat : ${b.item_name || 'Studio Musik'}\n` +
            `- Tanggal : ${b.booking_date || '-'}\n` +
            `- Durasi & Jam : ${b.start_time || '-'} - ${b.end_time || '-'} WIB (${durText})\n` +
            (b.extra_items ? `- Tambahan : ${b.extra_items}\n` : '') +
            (b.notes ? `- Catatan : ${b.notes}\n` : '') +
            `- Total Biaya : ${this.formatRupiah(b.total_price)}\n` +
            `- Pembayaran : ${b.payment_method || 'QRIS'} (${b.payment_status || '-'})\n` +
            `--------------------------------------\n` +
            `Link Struk Nota & Unduh PDF:\n` +
            `${receiptLink}\n\n` +
            `Halo Admin, saya telah melakukan pemesanan studio/alat musik. Mohon konfirmasinya (file PDF struk juga terlampir / dapat diunduh dari tautan di atas). Terima kasih!`
        );
        return `https://wa.me/6281226759891?text=${waText}`;
    },

    openBookingInvoiceModal(bookingObj, waUrl, autoSendWa = false) {
        const modal = document.getElementById('bookingInvoiceModal');
        const sheet = document.getElementById('bookingInvoiceSheet');
        const waBtn = document.getElementById('bookingInvoiceWaBtn');
        const noticeEl = document.getElementById('bookingAutoWaNotice');
        if (!modal || !sheet) return;

        this._currentReceiptBooking = bookingObj || {};
        const finalWaUrl = waUrl || this.buildBookingWaUrl(bookingObj);
        this._currentReceiptWaUrl = finalWaUrl;

        if (window.renderThermalReceiptHtml) {
            sheet.innerHTML = window.renderThermalReceiptHtml(bookingObj || {});
        } else if (window.renderBookingInvoiceHtml) {
            sheet.innerHTML = window.renderBookingInvoiceHtml(bookingObj || {});
        }

        if (waBtn) {
            if (finalWaUrl) {
                waBtn.href = finalWaUrl;
                waBtn.style.display = 'inline-flex';
            } else {
                waBtn.style.display = 'none';
            }
        }

        if (noticeEl) {
            if (autoSendWa && finalWaUrl) {
                const fileName = typeof window.downloadBookingReceiptPdf === 'function'
                    ? window.downloadBookingReceiptPdf(this._currentReceiptBooking)
                    : 'Struk_Booking.pdf';
                const safeFile = window.escapeHtml ? window.escapeHtml(fileName) : fileName;
                noticeEl.style.display = 'block';
                noticeEl.innerHTML = `<strong>Pesanan disimpan!</strong> Struk PDF (<code>${safeFile}</code>) otomatis diunduh. Klik <strong>Kirim ke WA Admin</strong> untuk mengirim konfirmasi.`;
            } else {
                noticeEl.style.display = 'none';
            }
        }

        modal.classList.add('active');
    },

    downloadCurrentReceipt() {
        if (!this._currentReceiptBooking || typeof window.downloadBookingReceiptPng !== 'function') return;
        window.downloadBookingReceiptPng(this._currentReceiptBooking);
    },

    async copyCurrentReceiptImage(btn) {
        if (!this._currentReceiptBooking || typeof window.copyBookingReceiptImage !== 'function') return;
        const ok = await window.copyBookingReceiptImage(this._currentReceiptBooking);
        if (btn) {
            const orig = btn.dataset.origLabel || btn.textContent;
            btn.dataset.origLabel = orig;
            btn.textContent = ok ? 'Tersalin (Ctrl+V di WA)' : 'Gagal Salin';
            setTimeout(() => { btn.textContent = orig; }, 2200);
        }
    },

    downloadCurrentReceiptPdf() {
        if (!this._currentReceiptBooking || typeof window.downloadBookingReceiptPdf !== 'function') return;
        window.downloadBookingReceiptPdf(this._currentReceiptBooking);
    },

    shareCurrentReceiptToWa() {
        if (!this._currentReceiptBooking) return;
        const waUrl = this._currentReceiptWaUrl || this.buildBookingWaUrl(this._currentReceiptBooking);
        if (waUrl) {
            window.open(waUrl, '_blank', 'noopener,noreferrer');
        }
    },

    closeBookingInvoiceModal() {
        const modal = document.getElementById('bookingInvoiceModal');
        if (modal) modal.classList.remove('active');
    },

    // 8. FITUR CEK BOOKING SAYA
    openCheckBookingModal() {
        this.closeMobileNav();
        const modal = document.getElementById('checkBookingModal');
        if (modal) modal.classList.add('active');
    },

    closeCheckBookingModal() {
        const modal = document.getElementById('checkBookingModal');
        if (modal) modal.classList.remove('active');
    },

    async searchBooking() {
        const keyword = document.getElementById('searchBookingInput')?.value.trim();
        const resultContainer = document.getElementById('checkBookingResult');
        const esc = window.escapeHtml || (s => String(s || '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c])));
        if (!keyword || keyword.length < 6 || !resultContainer) {
            alert('Masukkan minimal 6 karakter nomor WhatsApp atau kode invoice Anda!');
            return;
        }

        resultContainer.innerHTML = '<p style="text-align: center; color: var(--text-muted);">Mencari data di database...</p>';

        try {
            const apiUrl = window.resolveApi 
                ? window.resolveApi(`api/bookings.php?action=list&search=${encodeURIComponent(keyword)}`)
                : `api/bookings.php?action=list&search=${encodeURIComponent(keyword)}`;
            const res = await fetch(apiUrl, { headers: window.Auth ? Auth.getAuthHeaders() : {} });
            const result = await res.json();

            if (result.status === 'success' && result.data.length > 0) {
                this._lastCheckedBookings = result.data;
                resultContainer.innerHTML = result.data.map((b, idx) => {
                    const durText = b.duration_hours >= 24 
                        ? `${Math.floor(b.duration_hours / 24)} Hari` + (b.duration_hours % 24 > 0 ? ` ${b.duration_hours % 24} Jam` : '')
                        : `${b.duration_hours || 2} Jam`;
                    const timing = window.getRentalTimingInfo ? window.getRentalTimingInfo(b) : null;
                    const scheduleText = timing && timing.isMultiDay
                        ? `${b.booking_date} (${b.start_time} WIB) s/d ${timing.endDate} (${timing.endTime} WIB)`
                        : `${b.booking_date} (${b.start_time} - ${(timing && timing.endTime) || b.end_time} WIB)`;
                    const timingBadgeCls = timing && timing.phase === 'expired'
                        ? 'rental-chip-expired'
                        : (timing && timing.phase === 'ending_soon'
                            ? 'rental-chip-warning'
                            : (timing && timing.phase === 'running' ? 'rental-chip-running' : (timing && timing.phase === 'closed' ? 'rental-chip-closed' : 'rental-chip-upcoming')));

                    const effBookingStatus = (b.booking_status === 'Selesai' || b.booking_status === 'Dibatalkan' || b.booking_status === 'Batal')
                        ? b.booking_status
                        : (timing && timing.phase === 'upcoming'
                            ? 'Menunggu'
                            : (timing && (timing.phase === 'running' || timing.phase === 'ending_soon' || timing.phase === 'expired') ? 'Aktif' : (b.booking_status || 'Menunggu')));
                    const statusBadgeCls = effBookingStatus === 'Aktif'
                        ? 'badge-aktif'
                        : (effBookingStatus === 'Menunggu' ? 'badge-dp' : (effBookingStatus === 'Selesai' ? 'badge-lunas' : 'badge-belum'));
                    const statusBadgeText = effBookingStatus === 'Aktif' ? 'Aktif (Sedang Main)' : effBookingStatus;

                    return `
                    <div style="background: var(--bg-subtle); border-radius: var(--radius-md); padding: 14px; margin-bottom: 10px; border: 1px solid var(--border-color);">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px; flex-wrap: wrap;">
                            <strong style="color: var(--primary-dark); font-size: 13px;">${esc(b.invoice_code)}</strong>
                            <span class="badge ${b.payment_status === 'Lunas' ? 'badge-lunas' : 'badge-dp'}">${esc(b.payment_status)}</span>
                        </div>
                        <div style="font-size: 13px; color: var(--text-dark);">
                            <p><strong>Layanan:</strong> ${esc(b.item_name)}</p>
                            <p><strong>Durasi &amp; Jadwal:</strong> ${esc(durText)} &bull; ${esc(scheduleText)}</p>
                            <p><strong>Total:</strong> ${this.formatRupiah(b.total_price)}</p>
                            <p style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 6px;">
                                <span style="display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                    <strong>Status Sewa:</strong>
                                    <span class="badge ${statusBadgeCls}">${esc(statusBadgeText)}</span>
                                    ${timing ? `<span class="rental-timing-chip ${timingBadgeCls}">${esc(timing.label)}</span>` : ''}
                                </span>
                                <button type="button" onclick="App.openBookingInvoiceModal(App._lastCheckedBookings[${idx}])" class="btn btn-sm btn-outline" style="padding: 4px 10px; font-size: 11.5px;">Lihat Invoice</button>
                            </p>
                        </div>
                    </div>
                `;
                }).join('');
            } else {
                resultContainer.innerHTML = `
                    <div style="text-align: center; padding: 20px; color: var(--text-muted); font-size: 13px;">
                        Data jadwal tidak ditemukan dengan kata kunci "${esc(keyword)}". Pastikan nomor HP atau nomor invoice sudah benar.
                    </div>
                `;
            }
        } catch (e) {
            resultContainer.innerHTML = '<p style="color: #ef4444; text-align: center;">Gagal menghubungi database.</p>';
        }
    }
};

window.App = App;

document.addEventListener('DOMContentLoaded', () => {
    App.init();
});
