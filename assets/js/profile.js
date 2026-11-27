let currentUser = null;
let userProfile = null;

window.addEventListener('DOMContentLoaded', async () => {
    if (!await window.appReady || !window.authManager.requireAuth()) return;
    currentUser = window.authManager.currentUser;
    userProfile = window.authManager.getCurrentUser();
    loadProfileData();

    document.getElementById('personalForm').addEventListener('submit', handlePersonalUpdate);
    document.getElementById('securityForm').addEventListener('submit', handlePasswordChange);
    document.getElementById('preferencesForm').addEventListener('submit', handlePreferencesUpdate);
    document.getElementById('profileBio').addEventListener('input', updateBioCharCount);
    document.getElementById('newPassword').addEventListener('input', validatePasswordStrength);
    document.getElementById('confirmPassword').addEventListener('input', validatePasswordMatch);

    document.getElementById('menuBtn')?.addEventListener('click', () => {
        document.getElementById('dropdownMenu')?.classList.toggle('show');
    });
});

function loadProfileData() {
    const profile = userProfile;
    document.getElementById('profileUsername').value = profile.username || '';
    document.getElementById('profileFullName').value = profile.fullName || '';
    document.getElementById('profileEmail').value = profile.email || '';
    document.getElementById('profilePhone').value = profile.phone || '';
    document.getElementById('profileDepartment').value = profile.department || '';
    document.getElementById('profilePosition').value = profile.position || '';
    document.getElementById('profileBio').value = profile.bio || '';

    document.getElementById('profileName').textContent = profile.fullName || profile.username;
    document.getElementById('profileRoleDepartment').textContent =
        `${getRoleDisplayName(profile.role)} - ${profile.department || 'No department'}`;
    document.getElementById('memberSince').textContent =
        `Member since: ${formatDateForDisplay(profile.dateHired || profile.createdAt)}`;
    document.getElementById('userAvatar').textContent = getInitials(profile.fullName || profile.username);

    const preferences = profile.preferences || {};
    document.getElementById('prefLanguage').value = preferences.language || 'en';
    document.getElementById('prefTimezone').value = preferences.timezone || 'utc+8';
    document.getElementById('prefDateFormat').value = preferences.dateFormat || 'yyyy-mm-dd';
    document.getElementById('prefNotifications').value = preferences.notifications || 'all';
    document.getElementById('prefAutoSave').checked = preferences.autoSave !== false;
    document.getElementById('prefEmailConfirm').checked = Boolean(preferences.emailConfirm);
    document.getElementById('prefManagerNotify').checked = preferences.managerNotify !== false;
    updateBioCharCount();
}

async function handlePersonalUpdate(event) {
    event.preventDefault();
    const fullName = document.getElementById('profileFullName').value.trim();
    const email = document.getElementById('profileEmail').value.trim();
    const department = document.getElementById('profileDepartment').value;
    if (!fullName || !email || !department || !window.Utils.validateEmail(email)) {
        showNotification('Enter a valid name, email, and department.', 'error');
        return;
    }

    try {
        const result = await window.authManager.updateProfile({
            fullName,
            department,
            phone: document.getElementById('profilePhone').value.trim(),
            position: document.getElementById('profilePosition').value.trim(),
            bio: document.getElementById('profileBio').value.trim()
        });
        if (!result.success) throw new Error(result.error);

        if (email !== window.authManager.currentUser.email) {
            const emailResult = await window.authManager.updateEmail(email);
            if (!emailResult.success) throw new Error(emailResult.error);
            userProfile = window.authManager.getCurrentUser();
            loadProfileData();
            document.getElementById('profileEmail').value = email;
            showNotification('Profile saved. Confirm the email change using the message sent to your address.', 'success');
        } else {
            showNotification('Profile updated.', 'success');
            userProfile = window.authManager.getCurrentUser();
            loadProfileData();
        }
    } catch (error) {
        console.error('Profile update failed:', error);
        showNotification(`Could not update profile: ${error.message}`, 'error');
    }
}

async function handlePasswordChange(event) {
    event.preventDefault();
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const passwordCheck = window.Utils.validatePassword(newPassword);

    if (!currentPassword || !passwordCheck.valid || newPassword !== confirmPassword) {
        showNotification(passwordCheck.valid ? 'Passwords do not match.' : passwordCheck.message, 'error');
        return;
    }

    try {
        const result = await window.authManager.changePassword(currentPassword, newPassword);
        if (!result.success) {
            showNotification(result.error, 'error');
            return;
        }
        document.getElementById('securityForm').reset();
        document.getElementById('passwordMatch').textContent = '';
        document.getElementById('strengthBar').style.width = '0%';
        document.getElementById('strengthText').textContent = 'None';
        showNotification('Password changed successfully.', 'success');
    } catch (error) {
        console.error('Password change failed:', error);
        showNotification(`Could not change password: ${error.message}`, 'error');
    }
}

async function handlePreferencesUpdate(event) {
    event.preventDefault();
    const preferences = {
        language: document.getElementById('prefLanguage').value,
        timezone: document.getElementById('prefTimezone').value,
        dateFormat: document.getElementById('prefDateFormat').value,
        notifications: document.getElementById('prefNotifications').value,
        autoSave: document.getElementById('prefAutoSave').checked,
        emailConfirm: document.getElementById('prefEmailConfirm').checked,
        managerNotify: document.getElementById('prefManagerNotify').checked
    };
    const result = await window.authManager.updateProfile({ preferences });
    if (!result.success) {
        showNotification(`Could not save preferences: ${result.error}`, 'error');
        return;
    }
    userProfile = window.authManager.getCurrentUser();
    showNotification('Preferences saved.', 'success');
}

function validatePasswordStrength() {
    const password = document.getElementById('newPassword').value;
    const strengthBar = document.getElementById('strengthBar');
    const strengthText = document.getElementById('strengthText');
    const checks = [
        password.length >= 8,
        /[A-Z]/.test(password),
        /[a-z]/.test(password),
        /\d/.test(password),
        /[!@#$%^&*(),.?":{}|<>]/.test(password)
    ];
    const strength = checks.filter(Boolean).length * 20;
    strengthBar.style.width = `${strength}%`;
    strengthBar.style.background = strength >= 80 ? '#27ae60' : strength >= 60 ? '#f39c12' : '#e74c3c';
    strengthText.textContent = strength >= 80 ? 'Strong' : strength >= 60 ? 'Good' : strength >= 40 ? 'Fair' : 'Weak';

    const ids = ['reqLength', 'reqUppercase', 'reqLowercase', 'reqNumber', 'reqSpecial'];
    ids.forEach((id, index) => {
        document.getElementById(id).className = checks[index] ? 'valid' : 'invalid';
    });
}

function validatePasswordMatch() {
    const match = document.getElementById('newPassword').value === document.getElementById('confirmPassword').value;
    const output = document.getElementById('passwordMatch');
    output.textContent = match ? '✓ Passwords match' : '✗ Passwords do not match';
    output.style.color = match ? '#27ae60' : '#e74c3c';
}

function updateBioCharCount() {
    document.getElementById('bioCharCount').textContent = document.getElementById('profileBio').value.length;
}

function openTab(tabName, button) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.tab-button').forEach(tab => tab.classList.remove('active'));
    document.getElementById(tabName).classList.add('active');
    if (button) button.classList.add('active');
}

function resetPersonalForm() {
    loadProfileData();
}

function resetSecurityForm() {
    document.getElementById('securityForm').reset();
    document.getElementById('passwordMatch').textContent = '';
    document.getElementById('strengthBar').style.width = '0%';
    document.getElementById('strengthText').textContent = 'None';
}

function resetPreferences() {
    document.getElementById('preferencesForm').reset();
}

function getInitials(name) {
    return String(name || '').split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
}

function getRoleDisplayName(role) {
    return ({ user: 'Regular User', admin: 'Administrator', approver: 'Leave Approver', manager: 'Department Manager' })[role] || 'User';
}

function formatDateForDisplay(value) {
    return value ? window.Utils.formatDate(value) : 'N/A';
}

function showNotification(message, type = 'info') {
    const result = document.getElementById('result');
    result.textContent = message;
    result.className = `result-message ${type}`;
    result.style.display = 'block';
}
