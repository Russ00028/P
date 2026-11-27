let allRequests = [];
let filteredRequests = [];

window.addEventListener('DOMContentLoaded', async () => {
    if (!await window.appReady || !window.authManager.requireAuth()) return;
    updateAdminHeader();
    setupEventListeners();
    await loadRequests();
});

function getUserPermissions() {
    const role = window.authManager.currentUser?.role || 'user';
    return {
        canApprove: window.authManager.hasPermission('canApprove'),
        canDelete: window.authManager.hasPermission('canDelete'),
        canExport: window.authManager.hasPermission('canExport'),
        canViewStats: window.authManager.hasPermission('canViewStats'),
        canManageUsers: window.authManager.hasPermission('canManageUsers'),
        isRegularUser: role === 'user'
    };
}

function updateAdminHeader() {
    const header = document.querySelector('.header h1');
    const user = window.authManager.getCurrentUser();
    if (!header || !user) return;
    header.textContent = ['admin', 'approver', 'manager'].includes(user.role)
        ? `Leave Management Panel - ${user.role.toUpperCase()}`
        : 'My Leave Requests';

    if (getUserPermissions().isRegularUser) {
        document.title = 'My Leave Requests - Leave Management System';
        document.querySelectorAll('.admin-only').forEach(element => { element.hidden = true; });
    } else if (!getUserPermissions().canExport) {
        document.querySelectorAll('.export-btn').forEach(element => { element.hidden = true; });
    }
}

function setupEventListeners() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', searchRequests);
        searchInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') searchRequests();
        });
    }
    document.getElementById('requestsTableBody')?.addEventListener('click', handleRequestAction);
}

async function loadRequests() {
    try {
        allRequests = await window.dbManager.getAllLeaveRequests();
        filterRequestsByUserRole();
        applyFilters();
        updateStats();
    } catch (error) {
        console.error('Unable to load leave requests:', error);
        showNotification(`Could not load leave requests: ${error.message}`, 'error');
    }
}

function filterRequestsByUserRole() {
    const user = window.authManager.getCurrentUser();
    filteredRequests = getUserPermissions().isRegularUser
        ? allRequests.filter(request => request.username === user.username)
        : [...allRequests];
}

function applyFilters() {
    const status = document.getElementById('statusFilter')?.value || 'all';
    const department = document.getElementById('departmentFilter')?.value || 'all';
    const leaveType = document.getElementById('leaveTypeFilter')?.value || 'all';
    const search = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();

    const visible = filteredRequests.filter(request => {
        if (status !== 'all' && request.status !== status) return false;
        if (department !== 'all' && request.department !== department) return false;
        if (leaveType !== 'all' && request.leaveType !== leaveType) return false;
        if (!search) return true;
        return [
            request.fullName,
            request.username,
            request.reason,
            request.department,
            request.leaveType,
            request.requestId
        ].some(value => String(value || '').toLowerCase().includes(search));
    });

    displayRequests(visible);
}

function filterRequests() {
    applyFilters();
}

function searchRequests() {
    applyFilters();
}

function clearSearch() {
    ['searchInput', 'statusFilter', 'departmentFilter', 'leaveTypeFilter'].forEach(id => {
        const element = document.getElementById(id);
        if (element) element.value = id === 'searchInput' ? '' : 'all';
    });
    applyFilters();
}

function displayRequests(requests) {
    const tableBody = document.getElementById('requestsTableBody');
    if (!tableBody) return;

    const permissions = getUserPermissions();
    const safe = value => window.Utils.escapeHtml(String(value ?? ''));
    const sorted = [...requests].sort((a, b) =>
        new Date(b.createdAt || b.requestDate) - new Date(a.createdAt || a.requestDate)
    );

    if (sorted.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="11" class="no-requests">No leave requests found.</td></tr>`;
    } else {
        tableBody.innerHTML = sorted.map(request => {
            const leaveType = request.leaveType || 'Other';
            const canDelete = permissions.canDelete ||
                (request.username === window.authManager.currentUser.username && request.status === 'pending');
            const actions = [];
            if (permissions.canApprove && request.status === 'pending') {
                actions.push(`<button class="btn-approve" data-action="approve" data-id="${safe(request.requestId)}">✓ Approve</button>`);
                actions.push(`<button class="btn-reject" data-action="reject" data-id="${safe(request.requestId)}">✗ Reject</button>`);
            }
            if (canDelete) {
                actions.push(`<button class="delete-btn" data-action="delete" data-id="${safe(request.requestId)}">🗑️ Delete</button>`);
            }
            return `<tr>
                <td><strong>${safe(request.username)}</strong></td>
                <td>${safe(request.fullName)}</td>
                <td>${safe(request.department)}</td>
                <td><span class="leave-type-badge badge-${safe(leaveType.toLowerCase())}">${safe(leaveType)}</span></td>
                <td>${formatDate(request.startDate)}</td>
                <td>${formatDate(request.endDate)}</td>
                <td><span class="days-badge">${safe(request.days)}</span></td>
                <td title="${safe(request.reason)}">${safe(truncateText(request.reason, 50))}</td>
                <td>${formatDate(request.requestDate)}</td>
                <td><span class="status-badge ${safe(request.status)}">${safe(request.status.toUpperCase())}</span></td>
                <td><div class="action-buttons">${actions.join(' ') || '<span class="view-only">View Only</span>'}</div></td>
            </tr>`;
        }).join('');
    }

    const count = document.getElementById('requestsCount');
    if (count) count.textContent = `${requests.length} of ${filteredRequests.length} leave requests`;
}

async function handleRequestAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === 'delete') return deleteRequest(id);
    if (action === 'approve' || action === 'reject') {
        return updateStatus(id, action === 'approve' ? 'approved' : 'rejected');
    }
}

async function updateStatus(requestId, newStatus) {
    if (!getUserPermissions().canApprove ||
        !confirm(`Are you sure you want to ${newStatus} this leave request?`)) return;
    try {
        const result = await window.dbManager.updateLeaveRequest(requestId, {
            status: newStatus,
            processedAt: new Date().toISOString(),
            processedBy: window.authManager.currentUser.id
        });
        showNotification(
            result.sheetSynced
                ? `Request ${newStatus} successfully.`
                : `Request ${newStatus} in the app, but Google Sheets sync failed: ${result.sheetSyncError}.`,
            result.sheetSynced ? 'success' : 'warning'
        );
        await loadRequests();
    } catch (error) {
        console.error('Unable to update leave request:', error);
        showNotification(`Could not update request: ${error.message}`, 'error');
    }
}

async function deleteRequest(requestId) {
    if (!confirm('Delete this leave request? This cannot be undone.')) return;
    try {
        const result = await window.dbManager.deleteLeaveRequest(requestId);
        showNotification(
            result.sheetSynced
                ? 'Request deleted and marked deleted in the Google Sheet.'
                : `Request deleted in the app, but Google Sheets sync failed: ${result.sheetSyncError}.`,
            result.sheetSynced ? 'success' : 'warning'
        );
        await loadRequests();
    } catch (error) {
        console.error('Unable to delete leave request:', error);
        showNotification(`Could not delete request: ${error.message}`, 'error');
    }
}

function updateStats() {
    const container = document.getElementById('statsContainer');
    if (!container) return;
    if (!getUserPermissions().canViewStats) {
        container.hidden = true;
        return;
    }
    container.hidden = false;
    const counts = { pending: 0, approved: 0, rejected: 0 };
    filteredRequests.forEach(request => {
        if (Object.prototype.hasOwnProperty.call(counts, request.status)) counts[request.status] += 1;
    });
    const mostCommon = filteredRequests.reduce((result, request) => {
        const type = request.leaveType || 'Other';
        result[type] = (result[type] || 0) + 1;
        return result;
    }, {});
    const commonType = Object.keys(mostCommon).sort((a, b) => mostCommon[b] - mostCommon[a])[0] || 'None';
    container.innerHTML = `
        <div class="stat-card"><div class="stat-number">${filteredRequests.length}</div><div class="stat-label">Total Requests</div></div>
        <div class="stat-card pending"><div class="stat-number">${counts.pending}</div><div class="stat-label">Pending</div></div>
        <div class="stat-card approved"><div class="stat-number">${counts.approved}</div><div class="stat-label">Approved</div></div>
        <div class="stat-card rejected"><div class="stat-number">${counts.rejected}</div><div class="stat-label">Rejected</div></div>
        <div class="stat-card"><div class="stat-number">${window.Utils.escapeHtml(commonType)}</div><div class="stat-label">Most Common Type</div></div>`;
}

function exportToCSV() {
    if (!getUserPermissions().canExport) {
        showNotification('You do not have permission to export data.', 'error');
        return;
    }
    const headers = ['Username', 'Full Name', 'Department', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Reason', 'Date Filed', 'Status'];
    const rows = filteredRequests.map(request => [
        request.username, request.fullName, request.department, request.leaveType,
        request.startDate, request.endDate, request.days, request.reason,
        request.requestDate, request.status
    ]);
    window.Utils.exportToCSV(rows.map(row => Object.fromEntries(headers.map((header, index) => [header, row[index]]))),
        `leave-requests-${new Date().toISOString().slice(0, 10)}.csv`, headers);
}

function showNotification(message, type = 'info') {
    window.Utils.showNotification(message, type);
}

function formatDate(value) {
    return value ? window.Utils.escapeHtml(window.Utils.formatDate(value)) : 'N/A';
}

function truncateText(value, length) {
    const text = String(value || '');
    return text.length <= length ? text : `${text.slice(0, length)}...`;
}
