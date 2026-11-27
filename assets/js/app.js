const App = {
    initialized: false,
    currentPage: '',

    async init() {
        try {
            await window.dbManager.init();
            await window.authManager.init();
            this.currentPage = this.detectCurrentPage();

            if (this.currentPage === 'login') {
                this.initLoginPage();
            } else if (!window.authManager.requireAuth()) {
                return false;
            } else if (['register', 'settings'].includes(this.currentPage) &&
                !window.authManager.requireAdmin()) {
                return false;
            }

            this.initialized = true;
            return true;
        } catch (error) {
            console.error('Application initialization failed:', error);
            const errorElement = document.getElementById('appError');
            if (errorElement) {
                errorElement.hidden = false;
                errorElement.textContent = error.message;
            } else {
                alert(`Application setup is incomplete: ${error.message}`);
            }
            return false;
        }
    },

    detectCurrentPage() {
        const page = window.location.pathname.split('/').pop() || 'index.html';
        return page === 'index.html' ? 'login' : page.replace(/\.html$/i, '').toLowerCase();
    },

    initLoginPage() {
        const loginForm = document.getElementById('loginForm');
        if (window.authManager.isAuthenticated) {
            this.showDashboard();
            return;
        }
        if (!loginForm) return;
        loginForm.addEventListener('submit', async event => {
            event.preventDefault();
            const username = document.getElementById('username').value.trim();
            const password = document.getElementById('password').value;
            if (!username || !password) {
                Utils.showNotification('Enter your username and password.', 'error');
                return;
            }

            Utils.showLoading('Signing in...');
            const result = await window.authManager.login(username, password);
            Utils.hideLoading();
            if (!result.success) {
                Utils.showNotification(result.error, 'error');
                return;
            }
            this.showDashboard();
        });
    },

    showDashboard() {
        const loginSection = document.getElementById('loginSection');
        const dashboardSection = document.getElementById('dashboardSection');
        const user = window.authManager.getCurrentUser();
        if (loginSection) loginSection.style.display = 'none';
        if (!dashboardSection) return;

        dashboardSection.style.display = 'block';
        const title = document.getElementById('dashmenu');
        if (title && user) title.textContent = `Dashboard - ${user.fullName}`;
        const registerButton = document.getElementById('registerBtn');
        const settingsButton = document.getElementById('settingsBtn');
        if (registerButton) registerButton.hidden = !window.authManager.isAdmin();
        if (settingsButton) settingsButton.hidden = !window.authManager.isAdmin();
    }
};

window.App = App;
window.appReady = App.init();

window.goToDashboard = () => { window.location.href = 'index.html'; };
window.goToAdmin = () => { window.location.href = 'admin.html'; };
window.goToLeaveForm = () => { window.location.href = 'leaveform.html'; };
window.goToSchedule = () => { window.location.href = 'sched.html'; };
window.viewProfile = () => { window.location.href = 'profile.html'; };
window.goToSettings = () => { window.location.href = 'settings.html'; };
window.logout = async () => {
    if (!confirm('Are you sure you want to log out?')) return;
    try {
        await window.authManager.logout();
        window.location.href = 'index.html';
    } catch (error) {
        console.error('Logout failed:', error);
        Utils.showNotification(`Could not sign out: ${error.message}`, 'error');
    }
};

window.toggleMenu = () => {
    document.getElementById('dropdownMenu')?.classList.toggle('show');
    document.getElementById('overlay')?.classList.toggle('active');
};
window.closeMenu = () => {
    document.getElementById('dropdownMenu')?.classList.remove('show');
    document.getElementById('overlay')?.classList.remove('active');
};
