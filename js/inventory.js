/**
 * ========================================================
 * INVENTORY CONTROLLER - SINGGAH SANA MUSIK
 * CRUD Alat Musik & Studio Musik di Database Supabase
 * ========================================================
 */

const InventoryApp = {
    items: [],
    currentFilter: 'all',
    searchKeyword: '',
    selectedFile: null,

    async init() {
        if (window.Auth) {
            const user = await Auth.requireAdmin();
            if (!user) return;
            const canEdit = Auth.isSuperAdmin ? Auth.isSuperAdmin(user) : true;
            const addBtn = document.getElementById('btnAddInventoryItem');
            const actTh = document.getElementById('inventoryActionsTh');
            if (addBtn) addBtn.style.display = canEdit ? '' : 'none';
            if (actTh) actTh.style.display = canEdit ? '' : 'none';
        }
        await this.loadItems();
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

    resolvePhoto(url) {
        const fallback = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&q=80';
        if (!url) return fallback;
        const s = String(url).trim();
        if (/^(javascript|vbscript):/i.test(s)) return fallback;
        if (s.startsWith('data:')) {
            return /^data:image\/(?:jpeg|jpg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(s) ? s : fallback;
        }
        const esc = window.escapeHtml || (x => x);
        if (s.startsWith('http://') || s.startsWith('https://')) {
            return esc(s);
        }
        return `../${esc(s.replace(/^\/+/, ''))}`;
    },

    async loadItems() {
        const tbody = document.getElementById('inventoryTableBody');
        const cacheKey = `items_inv_${this.currentFilter}_${this.searchKeyword || 'all'}`;
        const cached = window.SsmCache ? SsmCache.get(cacheKey) : null;

        if (cached) {
            this.items = cached;
            this.renderTable();
            this.updateMetrics();
        } else if (tbody) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 20px;">Memuat data inventaris...</td></tr>';
        }

        try {
            let endpoint = 'api/items.php?action=list';
            if (this.currentFilter === 'maintenance') {
                endpoint += '&status=perbaikan';
            } else if (this.currentFilter !== 'all') {
                endpoint += `&tipe=${this.currentFilter}`;
            }
            if (this.searchKeyword) endpoint += `&search=${encodeURIComponent(this.searchKeyword)}`;

            const url = window.resolveApi ? window.resolveApi(endpoint) : `../${endpoint}`;
            const res = await fetch(url);
            const result = await res.json();

            if (result.status === 'success') {
                this.items = result.data;
                if (window.SsmCache) SsmCache.set(cacheKey, this.items);
                this.renderTable();
                this.updateMetrics();
            }
        } catch (e) {
            console.error('Gagal memuat inventaris:', e);
            if (!cached && tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #ef4444;">Gagal menghubungi database.</td></tr>';
        }
    },

    updateMetrics() {
        const totalCount = this.items.length;
        const totalStudios = this.items.filter(i => i.tipe === 'studio').length;
        const totalGears = this.items.filter(i => i.tipe === 'alat').length;
        const totalReady = this.items.filter(i => i.status === 'tersedia').length;
        const totalMaint = this.items.filter(i => i.status === 'perbaikan').length;

        const elTotal = document.getElementById('metricTotalItems');
        const elStudios = document.getElementById('metricTotalStudios');
        const elGears = document.getElementById('metricTotalGears');
        const elReady = document.getElementById('metricTotalReady');
        const elReadyDesc = document.getElementById('metricReadyDesc');

        if (elTotal) elTotal.textContent = `${totalCount} Unit`;
        if (elStudios) elStudios.textContent = `${totalStudios} Studio`;
        if (elGears) elGears.textContent = `${totalGears} Alat`;
        if (elReady) elReady.textContent = `${totalReady} Siap`;
        if (elReadyDesc) {
            elReadyDesc.textContent = totalMaint > 0 ? `${totalMaint} unit sedang maintenance` : 'Kondisi normal';
        }
    },

    setFilter(filterName, btnEl) {
        this.currentFilter = filterName;
        document.querySelectorAll('.filter-pill-btn, [data-filter]').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        this.loadItems();
    },

    renderTable() {
        const tbody = document.getElementById('inventoryTableBody');
        if (!tbody) return;

        if (this.items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Tidak ada data unit/alat yang cocok.</td></tr>';
            return;
        }

        const esc = window.escapeHtml || (x => String(x || ''));
        const canEdit = !(window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin());
        tbody.innerHTML = this.items.map((item) => {
            const safeNama = esc(item.nama);
            const safeDesc = esc(item.deskripsi || '-');
            return `
            <tr>
                <td>
                    <img src="${this.resolvePhoto(item.gambar)}" 
                         onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&q=80';"
                         alt="${safeNama}" 
                         loading="lazy" decoding="async"
                         style="width: 52px; height: 52px; object-fit: cover; border-radius: var(--radius-sm); border: 1.5px solid var(--border-color); background: var(--bg-subtle);">
                </td>
                <td>
                    <strong style="color: var(--text-dark); font-size: 14px;">${safeNama}</strong>
                </td>
                <td>
                    <span class="item-badge ${item.tipe === 'studio' ? 'item-badge-studio' : 'item-badge-alat'}" style="display:inline-flex;align-items:center;gap:5px;">
                        ${item.tipe === 'studio' ? `${window.SsmIcons.building(12)} Studio Room` : `${window.SsmIcons.music(12)} Alat Musik`}
                    </span>
                </td>
                <td>
                    <strong style="color: var(--primary); font-family: monospace; font-size: 14px;">${this.formatRupiah(item.harga)}</strong><small style="color: var(--text-muted);">/jam</small>
                </td>
                <td>
                    ${canEdit
                        ? `<span class="badge ${item.status === 'tersedia' ? 'badge-lunas' : (item.status === 'disewa' ? 'badge-dp' : 'badge-belum')}" style="cursor: pointer; display:inline-flex; align-items:center; gap:6px;" onclick="InventoryApp.toggleStatus(${Number(item.id)}, '${item.status === 'perbaikan' ? 'tersedia' : 'perbaikan'}')" title="${item.status === 'perbaikan' ? 'Klik untuk aktifkan kembali (Siap Pakai)' : 'Klik untuk tandai sedang Maintenance'}">
                            ${item.status === 'tersedia' ? `${window.SsmIcons.dot('#10B981', 7)} Siap Pakai` : (item.status === 'disewa' ? `${window.SsmIcons.dot('#F59E0B', 7)} Sedang Disewa` : `${window.SsmIcons.wrench(12)} Maintenance`)}
                           </span>`
                        : `<span class="badge ${item.status === 'tersedia' ? 'badge-lunas' : (item.status === 'disewa' ? 'badge-dp' : 'badge-belum')}" style="display:inline-flex; align-items:center; gap:6px;">
                            ${item.status === 'tersedia' ? `${window.SsmIcons.dot('#10B981', 7)} Siap Pakai` : (item.status === 'disewa' ? `${window.SsmIcons.dot('#F59E0B', 7)} Sedang Disewa` : `${window.SsmIcons.wrench(12)} Maintenance`)}
                           </span>`
                    }
                </td>
                <td style="max-width: 260px;">
                    <small style="color: var(--text-muted); line-height: 1.4; display: block;">${safeDesc}</small>
                </td>
                ${canEdit ? `
                <td style="text-align: center;">
                    <div style="display: flex; gap: 6px; justify-content: center; align-items: center; flex-wrap: wrap;">
                        <button type="button" onclick="InventoryApp.openEditModal(${Number(item.id)})" class="liquid-glass-pill" style="padding: 5px 11px; font-size: 12px; display: inline-flex; align-items: center; gap: 5px;" title="Ubah Data Item">
                            ${window.SsmIcons.edit(12)} <span>Edit</span>
                        </button>
                        <button type="button" onclick="InventoryApp.toggleMaintenance(${Number(item.id)})" class="liquid-glass-pill" style="${item.status === 'perbaikan' ? 'color: #10B981; border-color: rgba(16, 185, 129, 0.45);' : 'color: #F59E0B; border-color: rgba(245, 158, 11, 0.45);'} padding: 5px 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 5px;" title="${item.status === 'perbaikan' ? 'Selesaikan Maintenance (Siap Pakai)' : 'Set Status Maintenance / Perbaikan'}">
                            ${item.status === 'perbaikan' ? `${window.SsmIcons.check(12)} <span>Aktifkan</span>` : `${window.SsmIcons.wrench(12)} <span>Maintenance</span>`}
                        </button>
                        <button type="button" onclick="InventoryApp.deleteItem(${Number(item.id)})" class="liquid-glass-pill" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4); padding: 6px 9px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;" title="Hapus Item">
                            ${window.SsmIcons.trash(13)}
                        </button>
                    </div>
                </td>` : ''}
            </tr>
        `; }).join('');
    },

    bindEvents() {
        if (this._eventsBound) return;
        this._eventsBound = true;

        const filterBtns = document.querySelectorAll('[data-filter]');
        filterBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.setFilter(btn.getAttribute('data-filter'), btn);
            });
        });

        const searchInput = document.getElementById('searchInventoryInput');
        if (searchInput) {
            let debounceTimer;
            searchInput.addEventListener('input', (e) => {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    this.searchKeyword = e.target.value.trim();
                    this.loadItems();
                }, 300);
            });
        }
    },

    handlePhotoFileSelect(e) {
        return this.handleFileSelect(e);
    },

    handleFileSelect(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            alert('File yang dipilih harus berupa file gambar (JPG, PNG, WEBP, GIF)!');
            e.target.value = '';
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            alert('Ukuran file foto terlalu besar! Maksimal 5MB.');
            e.target.value = '';
            return;
        }

        this.selectedFile = file;

        const previewImg = document.getElementById('previewItemPhoto') || document.getElementById('itemPhotoPreviewImg');
        const placeholder = document.getElementById('itemPhotoPlaceholder');
        const btnHapus = document.getElementById('btnHapusFoto');
        const fileInfo = document.getElementById('itemPhotoFileInfo');
        const urlInput = document.getElementById('itemGambar');

        const reader = new FileReader();
        reader.onload = (evt) => {
            if (previewImg) {
                previewImg.src = evt.target.result;
                previewImg.style.display = 'block';
            }
            if (placeholder) placeholder.style.display = 'none';
            if (btnHapus) btnHapus.style.display = 'inline-flex';
            if (fileInfo) {
                const esc = window.escapeHtml || (x => String(x || ''));
                fileInfo.innerHTML = `<strong>${esc(file.name)}</strong> (${(file.size / 1024).toFixed(1)} KB) - Siap diunggah`;
            }
            if (urlInput) urlInput.value = '';
        };
        reader.readAsDataURL(file);
    },

    handleUrlInput(e) {
        const val = (e.target.value || '').trim();
        const previewImg = document.getElementById('previewItemPhoto') || document.getElementById('itemPhotoPreviewImg');
        const placeholder = document.getElementById('itemPhotoPlaceholder');
        const btnHapus = document.getElementById('btnHapusFoto');
        const fileInfo = document.getElementById('itemPhotoFileInfo');
        const fileInput = document.getElementById('itemPhotoFileInput') || document.getElementById('itemFotoFile');

        if (val) {
            this.selectedFile = null;
            if (fileInput) fileInput.value = '';
            if (previewImg) {
                previewImg.src = this.resolvePhoto(val);
                previewImg.style.display = 'block';
            }
            if (placeholder) placeholder.style.display = 'none';
            if (btnHapus) btnHapus.style.display = 'inline-flex';
            if (fileInfo) fileInfo.textContent = 'Menggunakan tautan URL eksternal.';
        } else if (!this.selectedFile) {
            this.clearPhoto();
        }
    },

    clearPhoto() {
        this.selectedFile = null;
        const fileInput = document.getElementById('itemPhotoFileInput') || document.getElementById('itemFotoFile');
        if (fileInput) fileInput.value = '';
        const urlInput = document.getElementById('itemGambar');
        if (urlInput) urlInput.value = '';
        const previewImg = document.getElementById('previewItemPhoto') || document.getElementById('itemPhotoPreviewImg');
        if (previewImg) {
            previewImg.src = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&q=80';
        }
        const placeholder = document.getElementById('itemPhotoPlaceholder');
        if (placeholder) placeholder.style.display = 'block';
        const btnHapus = document.getElementById('btnHapusFoto');
        if (btnHapus) btnHapus.style.display = 'none';
        const fileInfo = document.getElementById('itemPhotoFileInfo');
        if (fileInfo) fileInfo.textContent = 'Format didukung: JPG, PNG, WEBP (Maks 5MB).';
    },

    openAddModal() {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        document.getElementById('modalTitle').textContent = 'Tambah Item Baru';
        document.getElementById('itemId').value = '';
        document.getElementById('itemTipe').value = 'alat';
        document.getElementById('itemNama').value = '';
        document.getElementById('itemHarga').value = '';
        document.getElementById('itemStatus').value = 'tersedia';
        document.getElementById('itemDeskripsi').value = '';
        this.clearPhoto();

        const btnDelModal = document.getElementById('btnDeleteItemModal');
        if (btnDelModal) btnDelModal.style.display = 'none';

        const modal = document.getElementById('itemModal');
        if (modal) modal.classList.add('active');
    },

    openEditModal(id) {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        const item = this.items.find(i => i.id == id);
        if (!item) return;

        document.getElementById('modalTitle').textContent = 'Ubah Data Item';
        document.getElementById('itemId').value = item.id;
        document.getElementById('itemTipe').value = item.tipe;
        document.getElementById('itemNama').value = item.nama;
        document.getElementById('itemHarga').value = parseFloat(item.harga);
        document.getElementById('itemStatus').value = item.status;
        document.getElementById('itemDeskripsi').value = item.deskripsi || '';

        this.selectedFile = null;
        const fileInput = document.getElementById('itemPhotoFileInput') || document.getElementById('itemFotoFile');
        if (fileInput) fileInput.value = '';

        const previewImg = document.getElementById('previewItemPhoto') || document.getElementById('itemPhotoPreviewImg');
        const placeholder = document.getElementById('itemPhotoPlaceholder');
        const btnHapus = document.getElementById('btnHapusFoto');
        const fileInfo = document.getElementById('itemPhotoFileInfo');
        const urlInput = document.getElementById('itemGambar');

        if (item.gambar) {
            if (urlInput) urlInput.value = item.gambar;
            if (previewImg) {
                previewImg.src = this.resolvePhoto(item.gambar);
                previewImg.style.display = 'block';
            }
            if (placeholder) placeholder.style.display = 'none';
            if (btnHapus) btnHapus.style.display = 'inline-flex';
            if (fileInfo) fileInfo.textContent = 'Foto saat ini tersimpan di sistem.';
        } else {
            this.clearPhoto();
        }

        const btnDelModal = document.getElementById('btnDeleteItemModal');
        if (btnDelModal) btnDelModal.style.display = 'inline-flex';

        const modal = document.getElementById('itemModal');
        if (modal) modal.classList.add('active');
    },

    async deleteFromModal() {
        const id = document.getElementById('itemId') ? document.getElementById('itemId').value : '';
        if (!id) return;
        const ok = await this.deleteItem(id);
        if (ok) this.closeModal();
    },

    closeModal() {
        const modal = document.getElementById('itemModal');
        if (modal) modal.classList.remove('active');
    },

    async saveItem() {
        if (this._isSaving) return;

        const id = document.getElementById('itemId').value;
        const tipe = document.getElementById('itemTipe').value;
        const nama = document.getElementById('itemNama').value.trim();
        const harga = document.getElementById('itemHarga').value;
        const status = document.getElementById('itemStatus').value;
        const deskripsi = document.getElementById('itemDeskripsi').value.trim();
        const gambar = document.getElementById('itemGambar').value.trim();

        if (!nama || !harga) {
            alert('Nama dan tarif sewa wajib diisi!');
            return;
        }

        this._isSaving = true;
        const btnSimpan = document.getElementById('btnSaveItem') || document.getElementById('btnSimpanItem');
        const origBtnText = btnSimpan ? btnSimpan.textContent : 'Simpan';
        if (btnSimpan) {
            btnSimpan.textContent = 'Menyimpan ke Database...';
            btnSimpan.disabled = true;
        }

        const formData = new FormData();
        formData.append('tipe', tipe);
        formData.append('nama', nama);
        formData.append('harga', harga);
        formData.append('status', status);
        formData.append('deskripsi', deskripsi);
        formData.append('gambar', gambar);

        if (this.selectedFile) {
            formData.append('foto', this.selectedFile);
        }

        const action = id ? 'update' : 'add';
        if (id) formData.append('id', id);

        try {
            const url = window.resolveApi ? window.resolveApi(`api/items.php?action=${action}`) : `../api/items.php?action=${action}`;
            const res = await fetch(url, {
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {},
                body: formData
            });
            const result = await res.json();

            if (result.status === 'success') {
                if (window.SsmCache) { SsmCache.clearPrefix('items_'); SsmCache.remove('admin_kpi'); }
                alert(result.message);
                this.closeModal();
                await this.loadItems();
            } else {
                alert(result.message || 'Gagal menyimpan item.');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        } finally {
            this._isSaving = false;
            if (btnSimpan) {
                btnSimpan.textContent = origBtnText;
                btnSimpan.disabled = false;
            }
        }
    },

    async toggleMaintenance(id) {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        const item = this.items.find(i => i.id == id);
        if (!item) return;
        const nextStatus = item.status === 'perbaikan' ? 'tersedia' : 'perbaikan';
        const promptText = nextStatus === 'perbaikan'
            ? `Tandai "${item.nama}" sedang Maintenance / Perbaikan? (Unit tidak akan bisa dipesan sementara)`
            : `Aktifkan kembali "${item.nama}" menjadi Siap Pakai / Tersedia?`;
        if (!confirm(promptText)) return;
        await this.toggleStatus(id, nextStatus);
    },

    async toggleStatus(id, newStatus) {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return;
        const formData = new FormData();
        formData.append('id', id);
        formData.append('status', newStatus);

        try {
            const url = window.resolveApi ? window.resolveApi('api/items.php?action=toggle_status') : '../api/items.php?action=toggle_status';
            const res = await fetch(url, {
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {},
                body: formData
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) { SsmCache.clearPrefix('items_'); SsmCache.remove('admin_kpi'); }
                await this.loadItems();
            } else {
                alert(result.message || 'Gagal mengubah status.');
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
        }
    },

    async deleteItem(id) {
        if (window.Auth && Auth.isSuperAdmin && !Auth.isSuperAdmin()) return false;
        const item = this.items.find(i => i.id == id);
        const itemLabel = item ? `"${item.nama}"` : 'item ini';
        if (!confirm(`Hapus ${itemLabel} secara permanen dari inventaris studio?`)) return false;
        try {
            const url = window.resolveApi ? window.resolveApi(`api/items.php?action=delete&id=${id}`) : `../api/items.php?action=delete&id=${id}`;
            const res = await fetch(url, { 
                method: 'POST',
                headers: window.Auth ? Auth.getAuthHeaders() : {}
            });
            const result = await res.json();
            if (result.status === 'success') {
                if (window.SsmCache) { SsmCache.clearPrefix('items_'); SsmCache.remove('admin_kpi'); }
                alert(result.message);
                await this.loadItems();
                return true;
            } else {
                alert(result.message || 'Gagal menghapus item.');
                return false;
            }
        } catch (e) {
            alert('Kesalahan koneksi database.');
            return false;
        }
    }
};

window.InventoryApp = InventoryApp;

document.addEventListener('DOMContentLoaded', () => {
    InventoryApp.init();
});

