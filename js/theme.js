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
        document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
            btn.innerHTML = isDark 
                ? '☀️ <span class="theme-label">Mode Terang</span>' 
                : '🌙 <span class="theme-label">Mode Gelap</span>';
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

