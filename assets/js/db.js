/**
 * Supabase data access for leave requests, employee profiles, and settings.
 */
class DatabaseManager {
    constructor() {
        this.client = null;
        this.isInitialized = false;
    }

    async init() {
        if (this.isInitialized) return;

        const config = window.supabaseConfig;
        if (!window.supabase || typeof window.supabase.createClient !== 'function') {
            throw new Error('Supabase client library did not load. Check your internet connection and reload.');
        }
        const url = config && typeof config.url === 'string' ? config.url.trim() : '';
        const anonKey = config && typeof config.anonKey === 'string' ? config.anonKey.trim() : '';
        if (!url || !anonKey) {
            throw new Error('Add your Supabase project URL and anon key in assets/js/supabase-config.js.');
        }

        this.client = window.supabase.createClient(url, anonKey, {
            auth: {
                autoRefreshToken: true,
                detectSessionInUrl: true,
                persistSession: true
            }
        });
        window.supabaseClient = this.client;
        this.isInitialized = true;
    }

    requireClient() {
        if (!this.client) throw new Error('Supabase is not initialized.');
        return this.client;
    }

    async getUser(usernameOrEmail) {
        const client = this.requireClient();
        const byUsername = await client.from('profiles').select('*').eq('username', usernameOrEmail).maybeSingle();
        if (byUsername.error) throw byUsername.error;
        if (byUsername.data) return this.formatUser(byUsername.data);

        const byEmail = await client.from('profiles').select('*').eq('email', usernameOrEmail).maybeSingle();
        if (byEmail.error) throw byEmail.error;
        return byEmail.data ? this.formatUser(byEmail.data) : null;
    }

    async getAllUsers() {
        const { data, error } = await this.requireClient()
            .from('profiles')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) throw error;
        return data.map(user => this.formatUser(user));
    }

    async createUser(userData) {
        if (!window.authManager || !window.authManager.isAdmin()) {
            throw new Error('Only an administrator can create accounts.');
        }
        return window.authManager.register(userData);
    }

    async updateUser(username, updates) {
        const fields = {
            fullName: 'full_name',
            department: 'department',
            dateHired: 'date_hired',
            phone: 'phone',
            position: 'position',
            bio: 'bio',
            preferences: 'preferences',
            role: 'role'
        };
        const payload = {};
        Object.keys(fields).forEach(key => {
            if (Object.prototype.hasOwnProperty.call(updates, key)) {
                payload[fields[key]] = updates[key];
            }
        });
        if (Object.keys(payload).length === 0) return { success: true };

        const { data, error } = await this.requireClient()
            .from('profiles')
            .update(payload)
            .eq('username', username)
            .select('id')
            .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Profile not found or you do not have permission to update it.');
        return { success: true };
    }

    async createLeaveRequest(requestData) {
        const client = this.requireClient();
        const { data: authData, error: authError } = await client.auth.getUser();
        if (authError) throw authError;
        if (!authData.user) throw new Error('Sign in before submitting a leave request.');

        const profile = window.authManager.getCurrentUser();
        if (!profile) throw new Error('Your employee profile could not be loaded.');

        const username = requestData.username || requestData.user || profile.username;
        let owner = profile;
        if (requestData.status && !['pending', 'approved', 'rejected'].includes(requestData.status)) {
            throw new Error('Leave request status is invalid.');
        }
        if (username !== profile.username) {
            if (!window.authManager.isAdmin()) throw new Error('You can only submit a leave request for yourself.');
            owner = await this.getUser(username);
            if (!owner) throw new Error(`Employee "${username}" was not found.`);
        }
        let processedBy = null;
        if (window.authManager.isAdmin() && requestData.processedBy) {
            processedBy = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestData.processedBy)
                ? requestData.processedBy
                : (await this.getUser(requestData.processedBy))?.id || null;
        }

        const row = {
            request_id: requestData.requestId,
            user_id: owner.id,
            username: owner.username,
            full_name: requestData.fullName || owner.fullName,
            department: requestData.department || owner.department || 'Other',
            leave_type: requestData.leaveType || 'Other',
            start_date: requestData.startDate,
            end_date: requestData.endDate,
            days: Number(requestData.days),
            reason: requestData.reason,
            request_date: requestData.requestDate || new Date().toISOString().slice(0, 10),
            status: window.authManager.isAdmin() && requestData.status
                ? requestData.status
                : 'pending',
            is_retroactive: Boolean(requestData.isRetroactive),
            processed_at: window.authManager.isAdmin() ? requestData.processedAt || null : null,
            processed_by: processedBy
        };
        const { error } = await client.from('leave_requests').insert(row);
        if (error) throw error;
        const sheetSync = await this.syncLeaveRequestToSheet(row.request_id);
        return { success: true, ...sheetSync };
    }

    async syncLeaveRequestToSheet(requestId, operation = 'upsert') {
        try {
            const { data, error } = await this.requireClient().functions.invoke('sync-leave-sheet', {
                body: { requestId, operation }
            });
            if (error) {
                throw await window.authManager.getFunctionError(error, 'Google Sheets sync failed.');
            }
            if (!data?.success) throw new Error(data?.error || 'Google Sheets sync returned an invalid response.');
            if (data.sheetSynced === false) {
                return {
                    sheetSynced: false,
                    sheetSyncError: data.sheetSyncError || 'Google Sheets sync failed.'
                };
            }
            return { sheetSynced: true };
        } catch (error) {
            console.error('Google Sheets sync failed:', error);
            const message = error instanceof Error ? error.message : String(error);
            return { sheetSynced: false, sheetSyncError: message };
        }
    }

    async getLeaveRequest(requestId) {
        const { data, error } = await this.requireClient()
            .from('leave_requests')
            .select('*')
            .eq('request_id', requestId)
            .maybeSingle();
        if (error) throw error;
        return data ? this.formatLeaveRequest(data) : null;
    }

    async getAllLeaveRequests(filters = {}) {
        let query = this.requireClient()
            .from('leave_requests')
            .select('*')
            .order('created_at', { ascending: false });
        if (filters.username) query = query.eq('username', filters.username);
        if (filters.status) query = query.eq('status', filters.status);
        if (filters.department) query = query.eq('department', filters.department);
        if (filters.leaveType) query = query.eq('leave_type', filters.leaveType);

        const { data, error } = await query;
        if (error) throw error;
        return data.map(request => this.formatLeaveRequest(request));
    }

    async updateLeaveRequest(requestId, updates) {
        const payload = {};
        if (updates.status) payload.status = updates.status;
        if (updates.processedAt) payload.processed_at = updates.processedAt;
        if (updates.processedBy) payload.processed_by = updates.processedBy;
        if (Object.keys(payload).length === 0) return { success: true };

        const { data, error } = await this.requireClient()
            .from('leave_requests')
            .update(payload)
            .eq('request_id', requestId)
            .select('id')
            .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Request not found or you do not have permission to update it.');
        const sheetSync = await this.syncLeaveRequestToSheet(requestId);
        return { success: true, ...sheetSync };
    }

    async deleteLeaveRequest(requestId) {
        const { data, error } = await this.requireClient().functions.invoke('sync-leave-sheet', {
            body: { requestId, operation: 'delete' }
        });
        if (error) {
            throw await window.authManager.getFunctionError(error, 'Could not delete the leave request.');
        }
        if (!data?.success) {
            throw new Error(data?.error || 'Could not delete the leave request.');
        }
        return {
            success: true,
            sheetSynced: data.sheetSynced !== false,
            sheetSyncError: data.sheetSyncError
        };
    }

    async getStats(username = null) {
        const requests = await this.getAllLeaveRequests(username ? { username } : {});
        return requests.reduce((stats, request) => {
            stats.total += 1;
            if (request.status === 'pending') stats.pending += 1;
            if (request.status === 'approved') stats.approved += 1;
            if (request.status === 'rejected') stats.rejected += 1;
            return stats;
        }, { total: 0, pending: 0, approved: 0, rejected: 0 });
    }

    async getSetting(key) {
        const { data, error } = await this.requireClient()
            .from('app_settings')
            .select('value')
            .eq('key', key)
            .maybeSingle();
        if (error) throw error;
        return data ? data.value : null;
    }

    async saveSetting(key, value) {
        const { error } = await this.requireClient()
            .from('app_settings')
            .upsert({ key, value }, { onConflict: 'key' });
        if (error) throw error;
        return { success: true };
    }

    async exportToJSON() {
        const [users, leaveRequests] = await Promise.all([
            this.getAllUsers(),
            this.getAllLeaveRequests()
        ]);
        return { version: '2.1.0', exportedAt: new Date().toISOString(), users, leaveRequests };
    }

    async exportDatabase() {
        const data = await this.exportToJSON();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `leave-management-backup-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
    }

    async importFromJSON(data) {
        if (!window.authManager || !window.authManager.isAdmin()) {
            throw new Error('Only an administrator can import leave requests.');
        }
        const imported = [];
        const sheetSyncFailures = [];
        for (const request of data.leaveRequests || []) {
            const existing = await this.getLeaveRequest(request.requestId);
            if (!existing) {
                const result = await this.createLeaveRequest(request);
                imported.push(request.requestId);
                if (!result.sheetSynced) sheetSyncFailures.push(request.requestId);
            }
        }
        return { success: true, imported: imported.length, sheetSyncFailures };
    }

    async clearAppData() {
        if (!window.authManager || !window.authManager.isAdmin()) {
            throw new Error('Only an administrator can clear application data.');
        }
        const client = this.requireClient();
        const requests = await this.getAllLeaveRequests();
        const sheetSyncFailures = [];
        for (const request of requests) {
            const result = await this.deleteLeaveRequest(request.requestId);
            if (!result.sheetSynced) sheetSyncFailures.push(request.requestId);
        }
        const settingsResult = await client.from('app_settings').delete().neq('key', '');
        if (settingsResult.error) throw settingsResult.error;
        return { sheetSyncFailures };
    }

    formatUser(row) {
        return {
            id: row.id,
            username: row.username,
            email: row.email,
            fullName: row.full_name,
            department: row.department,
            role: row.role,
            dateHired: row.date_hired,
            phone: row.phone,
            position: row.position,
            bio: row.bio,
            preferences: row.preferences || {},
            createdAt: row.created_at
        };
    }

    formatLeaveRequest(row) {
        return {
            id: row.id,
            requestId: row.request_id,
            username: row.username,
            user: row.username,
            fullName: row.full_name,
            department: row.department,
            leaveType: row.leave_type,
            startDate: row.start_date,
            endDate: row.end_date,
            days: row.days,
            reason: row.reason,
            requestDate: row.request_date,
            status: row.status,
            isRetroactive: row.is_retroactive,
            processedAt: row.processed_at,
            processedBy: row.processed_by,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        };
    }
}

window.dbManager = new DatabaseManager();
