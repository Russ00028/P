let currentUser = null;

window.addEventListener('DOMContentLoaded', async () => {
    if (!await window.appReady || !window.authManager.requireAuth()) return;
    currentUser = window.authManager.getCurrentUser();
    document.getElementById('fullName').value = currentUser.fullName || '';
    document.getElementById('department').value = currentUser.department || '';
    document.getElementById('requestDate').value = formatDateForDisplay(new Date().toISOString().slice(0, 10));

    document.getElementById('leaveForm').addEventListener('submit', handleFormSubmit);
    document.getElementById('startDate').addEventListener('change', updateEndDateMin);
    document.getElementById('endDate').addEventListener('change', calculateDays);
    document.getElementById('reason').addEventListener('input', updateCharCount);
    document.getElementById('leaveType').addEventListener('change', updateReasonPlaceholder);
    await loadRecentRequests();
});

function updateEndDateMin() {
    const startDate = document.getElementById('startDate').value;
    document.getElementById('endDate').min = startDate;
    calculateDays();
}

function calculateDays() {
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    const days = window.Utils.calculateDays(startDate, endDate);
    const daysCount = document.getElementById('daysCount');
    const hint = document.getElementById('daysHint');

    daysCount.value = days || '';
    if (!startDate || !endDate) {
        hint.textContent = '';
        return;
    }
    if (!days) {
        hint.textContent = 'End date must be on or after start date.';
        hint.style.color = '#e74c3c';
        return;
    }

    hint.textContent = `${formatDateForDisplay(startDate)} to ${formatDateForDisplay(endDate)}`;
    hint.style.color = '';
}

function updateCharCount() {
    document.getElementById('charCount').textContent = document.getElementById('reason').value.length;
}

function updateReasonPlaceholder() {
    const placeholders = {
        Vacation: 'Please describe your vacation plans...',
        Sick: 'Please describe the reason for your sick leave...',
        Emergency: 'Please describe the emergency...',
        Maternity: 'Please provide maternity leave details...',
        Paternity: 'Please provide paternity leave details...',
        Bereavement: 'Please provide the relevant details...',
        Personal: 'Please describe the personal matter...',
        Other: 'Please provide a detailed reason for your leave request...'
    };
    const type = document.getElementById('leaveType').value;
    document.getElementById('reason').placeholder =
        placeholders[type] || 'Please provide a detailed reason for your leave request...';
}

function validateForm() {
    clearErrors();
    let valid = true;
    const required = [
        ['fullName', 'fullNameError', 'Full name is required.'],
        ['department', 'departmentError', 'Please select a department.'],
        ['leaveType', 'leaveTypeError', 'Please select a leave type.'],
        ['startDate', 'startDateError', 'Start date is required.'],
        ['endDate', 'endDateError', 'End date is required.'],
        ['reason', 'reasonError', 'Reason for leave is required.']
    ];
    required.forEach(([field, error, message]) => {
        if (!document.getElementById(field).value.trim()) {
            showError(error, message);
            valid = false;
        }
    });

    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    if (startDate && endDate && startDate > endDate) {
        showError('endDateError', 'End date cannot be before start date.');
        valid = false;
    }
    const reason = document.getElementById('reason').value.trim();
    if (reason && reason.length < 10) {
        showError('reasonError', 'Please provide at least 10 characters.');
        valid = false;
    }
    return valid;
}

async function handleFormSubmit(event) {
    event.preventDefault();
    if (!validateForm()) {
        showNotification('Please correct the highlighted fields.', 'error');
        return;
    }

    const form = document.getElementById('leaveForm');
    const submitButton = document.getElementById('submitBtn');
    submitButton.disabled = true;
    try {
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;
        const isRetroactive = endDate < new Date().toISOString().slice(0, 10);
        if (isRetroactive && !confirm('This request is for past dates. Submit it as a retroactive request?')) return;

        const result = await window.dbManager.createLeaveRequest({
            requestId: window.Utils.generateId('REQ'),
            username: currentUser.username,
            fullName: document.getElementById('fullName').value.trim(),
            department: document.getElementById('department').value,
            leaveType: document.getElementById('leaveType').value,
            startDate,
            endDate,
            days: window.Utils.calculateDays(startDate, endDate),
            reason: document.getElementById('reason').value.trim(),
            requestDate: new Date().toISOString().slice(0, 10),
            status: 'pending',
            isRetroactive
        });

        form.reset();
        document.getElementById('fullName').value = currentUser.fullName || '';
        document.getElementById('department').value = currentUser.department || '';
        document.getElementById('requestDate').value = formatDateForDisplay(new Date().toISOString().slice(0, 10));
        document.getElementById('daysCount').value = '';
        document.getElementById('daysHint').textContent = '';
        document.getElementById('charCount').textContent = '0';
        if (result.sheetSynced) {
            showNotification('Leave request submitted successfully.', 'success');
        } else {
            showNotification(
                `Request saved in the app, but Google Sheets sync failed: ${result.sheetSyncError}. Do not submit it again.`,
                'warning'
            );
        }
        await loadRecentRequests();
    } catch (error) {
        console.error('Leave request submission failed:', error);
        showNotification(`Could not submit leave request: ${error.message}`, 'error');
    } finally {
        submitButton.disabled = false;
    }
}

async function loadRecentRequests() {
    try {
        const requests = await window.dbManager.getAllLeaveRequests({ username: currentUser.username });
        const recent = requests.slice(0, 5);
        const container = document.getElementById('recentRequests');
        const list = document.getElementById('requestsList');
        if (!recent.length) {
            container.style.display = 'none';
            return;
        }
        const safe = value => window.Utils.escapeHtml(String(value ?? ''));
        list.innerHTML = recent.map(request => `
            <div class="request-item ${safe(request.status)}">
                <div class="request-info">
                    <h4>${safe(request.department)} - ${safe(request.leaveType)}</h4>
                    <div class="request-dates">${formatDateForDisplay(request.startDate)} to ${formatDateForDisplay(request.endDate)} - ${safe(request.days)} day(s)</div>
                    <div class="request-reason">${safe(request.reason)}</div>
                </div>
                <div class="request-status status-${safe(request.status)}">${safe(request.status.toUpperCase())}</div>
            </div>`).join('');
        container.style.display = 'block';
    } catch (error) {
        console.error('Unable to load recent leave requests:', error);
        showNotification(`Could not load your recent requests: ${error.message}`, 'error');
    }
}

function clearErrors() {
    document.querySelectorAll('.error-message').forEach(element => { element.textContent = ''; });
}

function showError(id, message) {
    const element = document.getElementById(id);
    if (element) element.textContent = message;
}

function showNotification(message, type = 'info') {
    const result = document.getElementById('result');
    result.textContent = message;
    result.className = `result-message ${type}`;
    result.style.display = 'block';
}

function formatDateForDisplay(value) {
    return value ? window.Utils.formatDate(value) : 'N/A';
}

function clearForm() {
    if (!confirm('Clear this form?')) return;
    document.getElementById('leaveForm').reset();
    document.getElementById('fullName').value = currentUser?.fullName || '';
    document.getElementById('department').value = currentUser?.department || '';
    document.getElementById('requestDate').value = formatDateForDisplay(new Date().toISOString().slice(0, 10));
    document.getElementById('daysCount').value = '';
    document.getElementById('daysHint').textContent = '';
    document.getElementById('charCount').textContent = '0';
    clearErrors();
}
