/**
 * Supabase Auth wrapper used by the app and page scripts.
 */
class AuthManager {
    constructor() {
        this.currentUser = null;
        this.isAuthenticated = false;
        this.sessionTimeout = 60 * 60 * 1000;
        this.sessionTimer = null;
    }

    async init() {
        const client = window.dbManager.requireClient();
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (data.session) await this.loadProfile(data.session.user);

        client.auth.onAuthStateChange((_event, session) => {
            if (session) {
                this.loadProfile(session.user).catch(error => {
                    console.error('Unable to load signed-in profile:', error);
                    this.clearLocalSession();
                });
            } else {
                this.currentUser = null;
                this.isAuthenticated = false;
                this.clearLocalSession();
            }
        });

        this.setupSessionTimeout();
    }

    async loadProfile(authUser) {
        const { data, error } = await window.dbManager.requireClient()
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .single();
        if (error) throw error;

        this.currentUser = window.dbManager.formatUser(data);
        this.currentUser.email = authUser.email;
        this.isAuthenticated = true;
        localStorage.setItem('loggedInUser', this.currentUser.username);
        localStorage.setItem('userProfile', JSON.stringify(this.getSafeUser(this.currentUser)));
        this.resetSessionTimeout();
        return this.currentUser;
    }

    async login(username, password) {
        try {
            const client = window.dbManager.requireClient();
            const { data, error } = await client.functions.invoke('username-login', {
                body: { username: username.trim().toLowerCase(), password }
            });
            if (error) throw await this.getFunctionError(error, 'Unable to sign in.');
            if (!data?.session?.access_token || !data.session.refresh_token) {
                throw new Error('The sign-in service returned an invalid session.');
            }

            const { data: sessionData, error: sessionError } = await client.auth.setSession(data.session);
            if (sessionError) throw sessionError;
            if (!sessionData.user) throw new Error('The signed-in user profile could not be loaded.');
            await this.loadProfile(sessionData.user);
            return { success: true, user: this.getCurrentUser() };
        } catch (error) {
            console.error('Login failed:', error);
            return { success: false, error: error.message };
        }
    }

    async register(userData) {
        if (!this.isAdmin()) throw new Error('Only an administrator can register employees.');
        if (!userData.email || !userData.password || !userData.username || !userData.fullName) {
            throw new Error('Email, password, username, and full name are required.');
        }

        const { data, error } = await window.dbManager.requireClient().functions.invoke('admin-create-user', {
            body: userData
        });
        if (error) throw await this.getFunctionError(error, 'Unable to create the account.');
        if (!data?.success || typeof data.message !== 'string') {
            throw new Error('The account service returned an invalid response.');
        }
        return { success: true, message: data.message };
    }

    async getFunctionError(error, fallback) {
        if (error.context instanceof Response) {
            const body = await error.context.json();
            if (typeof body?.error === 'string') return new Error(body.error);
        }
        return new Error(error.message || fallback);
    }

    async logout() {
        if (this.sessionTimer) clearTimeout(this.sessionTimer);
        const { error } = await window.dbManager.requireClient().auth.signOut();
        if (error) throw error;
        this.currentUser = null;
        this.isAuthenticated = false;
        this.clearLocalSession();
    }

    clearLocalSession() {
        localStorage.removeItem('loggedInUser');
        localStorage.removeItem('userProfile');
        sessionStorage.removeItem('sessionActive');
    }

    setupSessionTimeout() {
        const reset = () => {
            if (this.isAuthenticated) this.resetSessionTimeout();
        };
        ['click', 'keypress', 'scroll'].forEach(eventName => {
            document.addEventListener(eventName, reset, { passive: true });
        });
    }

    resetSessionTimeout() {
        if (this.sessionTimer) clearTimeout(this.sessionTimer);
        this.sessionTimer = setTimeout(() => {
            this.logout()
                .catch(error => console.error('Automatic sign-out failed:', error))
                .finally(() => { window.location.href = 'index.html'; });
        }, this.sessionTimeout);
    }

    getCurrentUser() {
        return this.getSafeUser(this.currentUser);
    }

    getSafeUser(user) {
        return user ? { ...user } : null;
    }

    isAdmin() {
        return Boolean(this.currentUser && this.currentUser.role === 'admin');
    }

    isApprover() {
        return Boolean(this.currentUser && ['admin', 'manager', 'approver'].includes(this.currentUser.role));
    }

    hasPermission(permission) {
        if (!this.isAuthenticated || !this.currentUser) return false;
        const permissions = {
            admin: ['canApprove', 'canDelete', 'canExport', 'canViewStats', 'canManageUsers', 'canViewAll'],
            manager: ['canApprove', 'canDelete', 'canExport', 'canViewStats', 'canViewAll'],
            approver: ['canApprove', 'canViewStats', 'canViewAll'],
            user: []
        };
        return (permissions[this.currentUser.role] || []).includes(permission);
    }

    async updateProfile(updates) {
        if (!this.isAuthenticated || !this.currentUser) {
            return { success: false, error: 'Not authenticated.' };
        }
        try {
            await window.dbManager.updateUser(this.currentUser.username, updates);
            const { data, error } = await window.dbManager.requireClient().auth.getUser();
            if (error) throw error;
            await this.loadProfile(data.user);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async changePassword(oldPassword, newPassword) {
        if (!this.isAuthenticated || !this.currentUser) {
            return { success: false, error: 'Not authenticated.' };
        }
        const config = window.supabaseConfig;
        const verificationClient = window.supabase.createClient(config.url, config.anonKey, {
            auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false }
        });
        const { error: verifyError } = await verificationClient.auth.signInWithPassword({
            email: this.currentUser.email,
            password: oldPassword
        });
        if (verifyError) return { success: false, error: 'Current password is incorrect.' };

        const { error } = await window.dbManager.requireClient().auth.updateUser({ password: newPassword });
        await verificationClient.auth.signOut();
        if (error) return { success: false, error: error.message };
        return { success: true };
    }

    async updateEmail(email) {
        const { error } = await window.dbManager.requireClient().auth.updateUser({ email: email.trim() });
        if (error) return { success: false, error: error.message };
        return { success: true };
    }

    requireAuth() {
        if (!this.isAuthenticated) {
            window.location.href = 'index.html';
            return false;
        }
        return true;
    }

    requireAdmin() {
        if (!this.requireAuth()) return false;
        if (!this.isAdmin()) {
            alert('Access denied. Administrator privileges required.');
            window.location.href = 'index.html';
            return false;
        }
        return true;
    }
}

window.authManager = new AuthManager();
