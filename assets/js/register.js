window.addEventListener('DOMContentLoaded', async () => {
    if (!await window.appReady || !window.authManager.requireAdmin()) return;
    document.getElementById('registerForm').addEventListener('submit', handleRegistration);
    document.getElementById('passwordToggle')?.addEventListener('click', togglePasswordVisibility);
    await loadExistingUsers();
});

async function loadExistingUsers() {
    try {
        const users = await window.dbManager.getAllUsers();
        const list = document.getElementById('usersList');
        const container = document.getElementById('recentUsers');
        if (list && container) {
            list.textContent = users.map(user => `${user.fullName} (${user.username})`).join(', ');
            container.style.display = users.length ? 'block' : 'none';
        }
        const stats = document.getElementById('statsContainer');
        if (stats) stats.textContent = `${users.length} registered user${users.length === 1 ? '' : 's'}`;
    } catch (error) {
        console.error('Unable to load users:', error);
        showResult(`Could not load employee list: ${error.message}`, 'error');
    }
}

async function handleRegistration(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = document.getElementById('submitBtn');
    const message = document.getElementById('regResult');
    submit.disabled = true;
    message.textContent = '';

    try {
        const userData = {
            username: document.getElementById('regUsername').value.trim(),
            fullName: document.getElementById('regName').value.trim(),
            department: document.getElementById('regDepartment').value,
            dateHired: document.getElementById('regHired').value,
            email: document.getElementById('regEmail').value.trim(),
            password: document.getElementById('regPassword').value,
            role: document.getElementById('regRole').value
        };
        if (!form.reportValidity()) return;
        if (!/^[a-zA-Z0-9._-]{3,30}$/.test(userData.username)) {
            throw new Error('Username must be 3–30 characters and use only letters, numbers, dots, underscores, or hyphens.');
        }
        const passwordCheck = window.Utils.validatePassword(userData.password);
        if (!passwordCheck.valid) throw new Error(passwordCheck.message);

        const result = await window.authManager.register(userData);
        message.textContent = result.message;
        message.style.color = 'green';
        form.reset();
        await loadExistingUsers();
    } catch (error) {
        console.error('Account registration failed:', error);
        showResult(error.message, 'error');
    } finally {
        submit.disabled = false;
    }
}

function togglePasswordVisibility() {
    const input = document.getElementById('regPassword');
    input.type = input.type === 'password' ? 'text' : 'password';
    document.getElementById('passwordToggle').textContent = input.type === 'password' ? 'Show' : 'Hide';
}

function clearForm() {
    document.getElementById('registerForm').reset();
    document.getElementById('regResult').textContent = '';
}

function showResult(message, type = 'info') {
    const result = document.getElementById('regResult');
    result.textContent = message;
    result.style.color = type === 'error' ? '#e74c3c' : '#27ae60';
}
