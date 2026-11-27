const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scriptSource = fs.readFileSync(
    path.join(__dirname, '..', 'google-apps-script', 'supabase-sync', 'Code.gs'),
    'utf8'
);

class MockRange {
    constructor(sheet, row, column, rowCount, columnCount) {
        Object.assign(this, { sheet, row, column, rowCount, columnCount });
    }

    getDisplayValues() {
        return Array.from({ length: this.rowCount }, (_, rowOffset) =>
            Array.from({ length: this.columnCount }, (_, columnOffset) =>
                String(this.sheet.rows[this.row - 1 + rowOffset]?.[this.column - 1 + columnOffset] ?? '')
            )
        );
    }

    setValues(values) {
        values.forEach((rowValues, rowOffset) => {
            const rowIndex = this.row - 1 + rowOffset;
            this.sheet.rows[rowIndex] ||= [];
            rowValues.forEach((value, columnOffset) => {
                this.sheet.rows[rowIndex][this.column - 1 + columnOffset] = value;
            });
        });
        return this;
    }

    setFontWeight() { return this; }
    setBackground() { return this; }
    setFontColor() { return this; }
}

class MockSheet {
    constructor(name, rows = []) {
        this.name = name;
        this.rows = rows;
    }

    getRange(row, column, rowCount, columnCount) {
        return new MockRange(this, row, column, rowCount, columnCount);
    }

    getLastRow() {
        return this.rows.reduce((last, row, index) =>
            row.some(value => value !== '') ? index + 1 : last, 0
        );
    }

    getName() { return this.name; }
    setFrozenRows() {}
    autoResizeColumns() {}
}

class MockSpreadsheet {
    constructor(sheets = []) {
        this.sheets = new Map(sheets.map(sheet => [sheet.name, sheet]));
    }

    getSheetByName(name) {
        return this.sheets.get(name) || null;
    }

    insertSheet(name) {
        const sheet = new MockSheet(name);
        this.sheets.set(name, sheet);
        return sheet;
    }
}

function createHarness(initialSheets = []) {
    const spreadsheet = new MockSpreadsheet(initialSheets);
    const properties = new Map([
        ['SYNC_SECRET', 'test-secret'],
        ['SPREADSHEET_ID', 'test-spreadsheet'],
        ['LEAVE_SHEET_NAME', 'LeaveRequests']
    ]);
    const context = vm.createContext({
        console: { error() {} },
        PropertiesService: {
            getScriptProperties: () => ({ getProperty: key => properties.get(key) || null })
        },
        SpreadsheetApp: {
            openById: id => {
                assert.equal(id, 'test-spreadsheet');
                return spreadsheet;
            },
            flush() {}
        },
        LockService: {
            getScriptLock: () => ({ tryLock: () => true, releaseLock() {} })
        },
        ContentService: {
            MimeType: { JSON: 'application/json' },
            createTextOutput: content => ({
                content,
                setMimeType() { return this; }
            })
        }
    });
    vm.runInContext(scriptSource, context);
    return { doPost: context.doPost, spreadsheet };
}

function makeRequest(overrides = {}) {
    return {
        request_id: 'REQ-1',
        username: 'alice',
        full_name: 'Alice Employee',
        department: 'HR',
        leave_type: 'Vacation',
        start_date: '2026-12-01',
        end_date: '2026-12-02',
        days: 2,
        reason: 'Annual leave',
        request_date: '2026-11-28',
        status: 'pending',
        is_retroactive: false,
        processed_at: '',
        processed_by: '',
        created_at: '2026-11-28T00:00:00.000Z',
        updated_at: '2026-11-28T00:00:00.000Z',
        ...overrides
    };
}

function post(doPost, payload) {
    const response = doPost({ postData: { contents: JSON.stringify(payload) } });
    return JSON.parse(response.content);
}

test('creates the request log and updates an existing request idempotently', () => {
    const { doPost, spreadsheet } = createHarness();
    const first = post(doPost, {
        secret: 'test-secret',
        action: 'upsertLeaveRequest',
        request: makeRequest({ reason: '=1+1' })
    });
    const sheet = spreadsheet.getSheetByName('LeaveRequests');

    assert.equal(first.success, true);
    assert.equal(first.action, 'inserted');
    assert.equal(sheet.rows.length, 2);
    assert.equal(sheet.rows[1][8], "'=1+1");

    const second = post(doPost, {
        secret: 'test-secret',
        action: 'upsertLeaveRequest',
        request: makeRequest({ status: 'approved', reason: 'Annual leave' })
    });

    assert.equal(second.success, true);
    assert.equal(second.action, 'updated');
    assert.equal(sheet.rows.length, 2);
    assert.equal(sheet.rows[1][10], 'approved');
});

test('rejects unauthorized writes without creating a sheet', () => {
    const { doPost, spreadsheet } = createHarness();
    const result = post(doPost, {
        secret: 'wrong-secret',
        action: 'upsertLeaveRequest',
        request: makeRequest()
    });

    assert.equal(result.success, false);
    assert.equal(result.error, 'Unauthorized.');
    assert.equal(spreadsheet.getSheetByName('LeaveRequests'), null);
});

test('refuses to overwrite a tab with different headers', () => {
    const existing = new MockSheet('LeaveRequests', [['Existing schedule data']]);
    const { doPost, spreadsheet } = createHarness([existing]);
    const result = post(doPost, {
        secret: 'test-secret',
        action: 'upsertLeaveRequest',
        request: makeRequest()
    });

    assert.equal(result.success, false);
    assert.equal(spreadsheet.getSheetByName('LeaveRequests').rows.length, 1);
    assert.deepEqual(spreadsheet.getSheetByName('LeaveRequests').rows[0], ['Existing schedule data']);
});
