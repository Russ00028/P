const SHEET_CONFIG = {
    spreadsheetId: '1gz1YVnm4ATR2OHQuoKLJTMRBxlKJ1V7zygKyf40JzGU',
    sheetName: '2027'
};

const COLOR_CODES = {
    'DAY OFF': { bg: 'black', text: 'white' },
    OFF: { bg: 'black', text: 'white' },
    OFFDAY: { bg: 'black', text: 'white' },
    RESTDAY: { bg: 'black', text: 'white' },
    VL: { bg: '#81e481ff', text: 'black' },
    SL: { bg: '#FFFF00', text: 'black' },
    EL: { bg: '#FFFF00', text: 'black' },
    ABSENT: { bg: '#f70202ff', text: 'white' },
    AWOL: { bg: '#830c0cff', text: 'white' },
    APPROVE: { bg: '#11cbe4ff', text: 'white' },
    REJECT: { bg: '#f70202ff', text: 'white' },
    PENDING: { bg: '#53974aff', text: 'white' },
    '5:00 AM - 1:00 PM': { bg: '#ADD8E6', text: 'black' },
    '1:00 PM - 9:00 PM': { bg: '#FFB6C1', text: 'black' },
    '9:00 PM - 5:00 AM': { bg: '#e05855ff', text: 'white' }
};

let currentScheduleData = [];

window.addEventListener('DOMContentLoaded', async () => {
    if (!await window.appReady || !window.authManager.requireAuth()) return;
    await displayScheduleTable();
});

async function getSheetData() {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_CONFIG.spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(SHEET_CONFIG.sheetName)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Schedule request failed (HTTP ${response.status}).`);
    return response.text();
}

function parseCSV(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (char === '"' && quoted && text[index + 1] === '"') {
            cell += '"';
            index += 1;
        } else if (char === '"') {
            quoted = !quoted;
        } else if (char === ',' && !quoted) {
            row.push(cell.trim());
            cell = '';
        } else if ((char === '\n' || char === '\r') && !quoted) {
            if (char === '\r' && text[index + 1] === '\n') index += 1;
            row.push(cell.trim());
            if (row.some(value => value !== '')) rows.push(row.slice(2));
            row = [];
            cell = '';
        } else {
            cell += char;
        }
    }
    row.push(cell.trim());
    if (row.some(value => value !== '')) rows.push(row.slice(2));
    return rows;
}

function getCellStyle(value) {
    const normalized = String(value || '').toUpperCase().trim();
    for (const exact of ['VL', 'SL', 'EL']) {
        if (normalized === exact) return COLOR_CODES[exact];
    }
    for (const [status, style] of Object.entries(COLOR_CODES)) {
        if (['VL', 'SL', 'EL'].includes(status)) continue;
        if (normalized.includes(status)) return style;
    }
    return { bg: '', text: 'black' };
}

function csvToTable(rows) {
    if (!rows.length) return '<div class="no-data">No schedule data found.</div>';
    currentScheduleData = rows;
    const safe = value => window.Utils.escapeHtml(value);
    const headers = rows[0];
    const head = headers.map((value, index) =>
        `<th class="${index === 0 ? 'left-align' : 'center-align'}">${safe(value)}</th>`
    ).join('');
    const body = rows.slice(1).map((cells, rowIndex) => {
        const cellsHtml = cells.map((value, index) => {
            const style = getCellStyle(value);
            const inlineStyle = style.bg ? ` style="background-color:${style.bg};color:${style.text}"` : '';
            return `<td class="${index === 0 ? 'left-align' : 'center-align'}"${inlineStyle} data-label="${safe(headers[index] || '')}">${safe(value)}</td>`;
        }).join('');
        return `<tr class="${rowIndex % 2 ? 'even' : 'odd'}">${cellsHtml}</tr>`;
    }).join('');
    return `<table class="schedule-table compact-table centered-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function filterSchedule(searchTerm) {
    const rows = document.querySelectorAll('.schedule-table tbody tr');
    const search = String(searchTerm || '').toLowerCase();
    rows.forEach(row => {
        row.hidden = !row.textContent.toLowerCase().includes(search);
    });
    const visible = Array.from(rows).filter(row => !row.hidden).length;
    const resultCount = document.getElementById('resultCount');
    if (resultCount) resultCount.textContent = `Showing ${visible} of ${rows.length} employees`;
}

async function displayScheduleTable() {
    const display = document.getElementById('scheduleDisplay');
    const status = document.getElementById('scheduleStatus');
    display.innerHTML = '<p class="loading-message">Loading schedule...</p>';
    status.textContent = '';
    try {
        const csv = await getSheetData();
        const rows = parseCSV(csv);
        if (!rows.length || !rows[0].length) {
            display.innerHTML = '<div class="no-data">No schedule data found.</div>';
            return;
        }
        display.innerHTML = `
            <section class="schedule-section">
                <div class="search-container">
                    <label class="search-box">Search schedule
                        <input type="search" id="scheduleSearch" placeholder="Search employees, shifts, or status">
                    </label>
                    <p class="search-info" id="resultCount">Showing ${Math.max(0, rows.length - 1)} employees</p>
                </div>
                <div class="table-container">${csvToTable(rows)}</div>
            </section>`;
        document.getElementById('scheduleSearch').addEventListener('input', event => filterSchedule(event.target.value));
    } catch (error) {
        console.error('Unable to load schedule:', error);
        display.innerHTML = '<div class="no-data">Schedule data could not be loaded.</div>';
        status.textContent = error.message;
    }
}

function refreshSchedule() {
    displayScheduleTable();
}
