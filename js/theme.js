/**
 * ========================================================
 * THEME CONTROLLER - SINGGAH SANA MUSIK
 * Dual Mode: Dark Mode (Acid Rehearsal) & White Mode (Archival Paper)
 * ========================================================
 */

(function() {
    // 1. Inisialisasi awal segera sebelum DOM render penuh untuk mencegah FOUC (flash of unstyled content)
    const savedTheme = localStorage.getItem('ssm_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
})();

const ThemeManager = {
    getTheme() {
        return document.documentElement.getAttribute('data-theme') || localStorage.getItem('ssm_theme') || 'dark';
    },

    setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('ssm_theme', theme);
        this.updateButtons(theme);
    },

    toggle() {
        const next = this.getTheme() === 'dark' ? 'light' : 'dark';
        this.setTheme(next);
    },

    updateButtons(theme) {
        const isDark = theme === 'dark';
        const sunSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
        const moonSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
        document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
            btn.innerHTML = isDark
                ? `${sunSvg} <span class="theme-label">Mode Terang</span>`
                : `${moonSvg} <span class="theme-label">Mode Gelap</span>`;
            btn.setAttribute('title', isDark ? 'Beralih ke Tampilan Terang' : 'Beralih ke Tampilan Gelap');
        });
    },

    init() {
        const theme = this.getTheme();
        this.setTheme(theme);
        // Bind tombol toggle jika ada
        document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => this.toggle());
        });
    }
};

// Jalankan ketika DOM siap
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ThemeManager.init());
} else {
    ThemeManager.init();
}

window.ThemeManager = ThemeManager;

