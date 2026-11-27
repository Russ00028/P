let currentLeaveTypes = [];
let editingLeaveTypeId = null;

window.addEventListener('DOMContentLoaded', async () => {
    if (!await window.appReady || !window.authManager.requireAdmin()) return;
    try {
        await loadDatabaseStatus();
        await loadLeaveTypes();
        await loadCompanySettings();
        await loadDepartments();
        await loadSystemInfo();
        document.getElementById('leaveTypesList').addEventListener('click', handleLeaveTypeAction);
        document.getElementById('importFileInput').addEventListener('change', handleImport);
    } catch (error) {
        console.error('Unable to initialize settings:', error);
        showNotification(`Could not load settings: ${error.message}`, 'error');
    }
});

async function getSystemSettings() {
    return (await window.dbManager.getSetting('systemSettings')) || {};
}

async function saveSystemSettings(settings) {
    await window.dbManager.saveSetting('systemSettings', settings);
}

async function loadDatabaseStatus() {
    const user = window.authManager.getCurrentUser();
    document.getElementById('statusIndicator').classList.add('connected');
    document.getElementById('statusText').textContent = `Connected as ${user.email}`;
}

async function loadLeaveTypes() {
    const settings = await getSystemSettings();
    currentLeaveTypes = settings.leaveTypes || getDefaultLeaveTypes();
    displayLeaveTypes();
}

function getDefaultLeaveTypes() {
    return [
        { id: 'VL', name: 'Vacation Leave', code: 'VL', annualAllocation: 15, carryOver: true, maxCarryOver: 5, requiresDocument: false, color: '#3498db' },
        { id: 'SL', name: 'Sick Leave', code: 'SL', annualAllocation: 10, carryOver: false, maxCarryOver: 0, requiresDocument: true, color: '#e74c3c' },
        { id: 'EL', name: 'Emergency Leave', code: 'EL', annualAllocation: 5, carryOver: false, maxCarryOver: 0, requiresDocument: false, color: '#f39c12' },
        { id: 'ML', name: 'Maternity Leave', code: 'ML', annualAllocation: 60, carryOver: false, maxCarryOver: 0, requiresDocument: true, color: '#9b59b6' },
        { id: 'PL', name: 'Paternity Leave', code: 'PL', annualAllocation: 7, carryOver: false, maxCarryOver: 0, requiresDocument: true, color: '#1abc9c' }
    ];
}

function displayLeaveTypes() {
    const container = document.getElementById('leaveTypesList');
    if (!currentLeaveTypes.length) {
        container.textContent = 'No leave types configured.';
        return;
    }
    const safe = value => window.Utils.escapeHtml(String(value ?? ''));
    container.innerHTML = currentLeaveTypes.map(type => `
        <div class="leave-type-item">
            <div class="leave-type-info">
                <div class="leave-type-name"><span class="leave-type-code" style="background:${safe(type.color)}">${safe(type.code)}</span>${safe(type.name)}</div>
                <div class="leave-type-details">${safe(type.annualAllocation)} days/year${type.carryOver ? ` - Carry over: ${safe(type.maxCarryOver)} days` : ' - No carry over'}${type.requiresDocument ? ' - Requires document' : ''}</div>
            </div>
            <div class="leave-type-actions">
                <button class="icon-btn edit-btn" data-action="edit" data-id="${safe(type.id)}">Edit</button>
                <button class="icon-btn delete-btn" data-action="delete" data-id="${safe(type.id)}">Delete</button>
            </div>
        </div>`).join('');
}

function handleLeaveTypeAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    if (button.dataset.action === 'edit') editLeaveType(button.dataset.id);
    if (button.dataset.action === 'delete') deleteLeaveType(button.dataset.id);
}

function addNewLeaveType() {
    editingLeaveTypeId = null;
    document.getElementById('modalTitle').textContent = 'Add New Leave Type';
    document.getElementById('leaveTypeName').value = '';
    document.getElementById('leaveTypeCode').value = '';
    document.getElementById('annualAllocation').value = '15';
    document.getElementById('carryOver').value = 'true';
    document.getElementById('maxCarryOver').value = '5';
    document.getElementById('requiresDocument').value = 'false';
    document.getElementById('leaveTypeColor').value = '#3498db';
    document.getElementById('leaveTypeModal').classList.add('show');
}

function editLeaveType(id) {
    const type = currentLeaveTypes.find(item => item.id === id);
    if (!type) return;
    editingLeaveTypeId = id;
    document.getElementById('modalTitle').textContent = 'Edit Leave Type';
    document.getElementById('leaveTypeName').value = type.name;
    document.getElementById('leaveTypeCode').value = type.code;
    document.getElementById('annualAllocation').value = type.annualAllocation;
    document.getElementById('carryOver').value = String(type.carryOver);
    document.getElementById('maxCarryOver').value = type.maxCarryOver;
    document.getElementById('requiresDocument').value = String(type.requiresDocument);
    document.getElementById('leaveTypeColor').value = type.color;
    document.getElementById('leaveTypeModal').classList.add('show');
}

async function saveLeaveType() {
    const name = document.getElementById('leaveTypeName').value.trim();
    const code = document.getElementById('leaveTypeCode').value.trim().toUpperCase();
    const allocation = Number(document.getElementById('annualAllocation').value);
    if (!name || !/^[A-Z0-9]{1,3}$/.test(code) || !Number.isFinite(allocation) || allocation < 0) {
        showNotification('Enter a name, a short alphanumeric code, and a valid allocation.', 'error');
        return;
    }
    if (currentLeaveTypes.some(type => type.code === code && type.id !== editingLeaveTypeId)) {
        showNotification('Leave type code already exists.', 'error');
        return;
    }

    const type = {
        id: editingLeaveTypeId || code,
        name,
        code,
        annualAllocation: allocation,
        carryOver: document.getElementById('carryOver').value === 'true',
        maxCarryOver: Number(document.getElementById('maxCarryOver').value),
        requiresDocument: document.getElementById('requiresDocument').value === 'true',
        color: document.getElementById('leaveTypeColor').value
    };
    if (editingLeaveTypeId) {
        currentLeaveTypes = currentLeaveTypes.map(item => item.id === editingLeaveTypeId ? type : item);
    } else {
        currentLeaveTypes.push(type);
    }
    try {
        await saveSettings();
        displayLeaveTypes();
        closeLeaveTypeModal();
        showNotification('Leave type saved.', 'success');
    } catch (error) {
        console.error('Unable to save leave type:', error);
        showNotification(`Could not save leave type: ${error.message}`, 'error');
    }
}

async function deleteLeaveType(id) {
    if (!confirm('Delete this leave type?')) return;
    currentLeaveTypes = currentLeaveTypes.filter(type => type.id !== id);
    try {
        await saveSettings();
        displayLeaveTypes();
        showNotification('Leave type deleted.', 'success');
    } catch (error) {
        console.error('Unable to delete leave type:', error);
        showNotification(`Could not delete leave type: ${error.message}`, 'error');
        await loadLeaveTypes();
    }
}

function closeLeaveTypeModal() {
    document.getElementById('leaveTypeModal').classList.remove('show');
}

async function loadCompanySettings() {
    const settings = await getSystemSettings();
    document.getElementById('companyName').value = settings.companyName || '';
    document.getElementById('fiscalYearStart').value = settings.fiscalYearStart || '01';
    document.getElementById('workingDays').value = settings.workingDays || 5;
}

async function saveCompanySettings() {
    try {
        const settings = await getSystemSettings();
        settings.companyName = document.getElementById('companyName').value.trim();
        settings.fiscalYearStart = document.getElementById('fiscalYearStart').value;
        settings.workingDays = Number(document.getElementById('workingDays').value);
        await saveSystemSettings(settings);
        showNotification('Company settings saved.', 'success');
    } catch (error) {
        showNotification(`Could not save company settings: ${error.message}`, 'error');
    }
}

async function loadDepartments() {
    const settings = await getSystemSettings();
    displayDepartments(settings.departments || ['Operation', 'Finance', 'Admin', 'Utility', 'Marketing', 'Management', 'HR', 'IT']);
}

function displayDepartments(departments) {
    const container = document.getElementById('departmentsList');
    container.innerHTML = departments.map(name => `
        <div class="department-tag">${window.Utils.escapeHtml(name)}
            <button class="remove-btn" type="button" data-department="${window.Utils.escapeHtml(name)}" aria-label="Remove ${window.Utils.escapeHtml(name)}">×</button>
        </div>`).join('');
    container.onclick = event => {
        const button = event.target.closest('button[data-department]');
        if (button) removeDepartment(button.dataset.department);
    };
}

async function addDepartment() {
    const input = document.getElementById('newDepartment');
    const name = input.value.trim();
    if (!name) return showNotification('Enter a department name.', 'error');
    try {
        const settings = await getSystemSettings();
        const departments = settings.departments || [];
        if (departments.some(item => item.toLowerCase() === name.toLowerCase())) {
            return showNotification('Department already exists.', 'error');
        }
        departments.push(name);
        settings.departments = departments;
        await saveSystemSettings(settings);
        displayDepartments(departments);
        input.value = '';
        showNotification('Department added.', 'success');
    } catch (error) {
        showNotification(`Could not add department: ${error.message}`, 'error');
    }
}

async function removeDepartment(name) {
    if (!confirm(`Remove department "${name}"?`)) return;
    try {
        const settings = await getSystemSettings();
        settings.departments = (settings.departments || []).filter(item => item !== name);
        await saveSystemSettings(settings);
        displayDepartments(settings.departments);
        showNotification('Department removed.', 'success');
    } catch (error) {
        showNotification(`Could not remove department: ${error.message}`, 'error');
    }
}

async function exportDatabase() {
    try {
        await window.dbManager.exportDatabase();
        await window.dbManager.saveSetting('lastBackupTime', new Date().toISOString());
        showNotification('Backup downloaded.', 'success');
        await loadSystemInfo();
    } catch (error) {
        showNotification(`Export failed: ${error.message}`, 'error');
    }
}

async function exportToJSON() {
    try {
        const data = await window.dbManager.exportToJSON();
        window.Utils.downloadFile(JSON.stringify(data, null, 2),
            `leave-management-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    } catch (error) {
        showNotification(`Export failed: ${error.message}`, 'error');
    }
}

function importDatabase() {
    document.getElementById('importFileInput').click();
}

async function handleImport(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const data = JSON.parse(await file.text());
        const result = await window.dbManager.importFromJSON(data);
        if (result.sheetSyncFailures.length) {
            showNotification(
                `Imported ${result.imported} request(s), but ${result.sheetSyncFailures.length} Google Sheets row(s) did not sync.`,
                'warning'
            );
        } else {
            showNotification(`Imported ${result.imported} leave request(s).`, 'success');
        }
        await loadSystemInfo();
    } catch (error) {
        showNotification(`Import failed: ${error.message}`, 'error');
    } finally {
        event.target.value = '';
    }
}

async function clearAllData() {
    if (!confirm('This will permanently delete all leave requests and system settings. Employee accounts will remain. Continue?')) return;
    if (!confirm('This cannot be undone. Continue?')) return;
    try {
        const result = await window.dbManager.clearAppData();
        if (result.sheetSyncFailures.length) {
            showNotification(
                `Data cleared, but ${result.sheetSyncFailures.length} Google Sheets row(s) could not be marked deleted.`,
                'warning'
            );
        } else {
            showNotification('Leave requests and settings cleared.', 'success');
        }
        currentLeaveTypes = getDefaultLeaveTypes();
        displayLeaveTypes();
        await loadDepartments();
        await loadSystemInfo();
    } catch (error) {
        showNotification(`Could not clear data: ${error.message}`, 'error');
    }
}

async function loadSystemInfo() {
    try {
        const [users, requests, backup] = await Promise.all([
            window.dbManager.getAllUsers(),
            window.dbManager.getAllLeaveRequests(),
            window.dbManager.getSetting('lastBackupTime')
        ]);
        document.getElementById('totalUsers').textContent = users.length;
        document.getElementById('totalRequests').textContent = requests.length;
        document.getElementById('dbSize').textContent =
            `${((JSON.stringify(users).length + JSON.stringify(requests).length) / 1024).toFixed(2)} KB (estimate)`;
        document.getElementById('lastBackup').textContent = backup ? new Date(backup).toLocaleString() : 'Never';
    } catch (error) {
        console.error('Unable to load system information:', error);
        showNotification(`Could not load system information: ${error.message}`, 'error');
    }
}

async function saveSettings() {
    const settings = await getSystemSettings();
    settings.leaveTypes = currentLeaveTypes;
    settings.lastUpdated = new Date().toISOString();
    await saveSystemSettings(settings);
}

function showNotification(message, type = 'info') {
    const notification = document.getElementById('notification');
    notification.textContent = message;
    notification.className = `notification ${type} show`;
    setTimeout(() => notification.classList.remove('show'), 3000);
}

window.onclick = event => {
    const modal = document.getElementById('leaveTypeModal');
    if (event.target === modal) closeLeaveTypeModal();
};
