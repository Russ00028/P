const LEAVE_REQUEST_HEADERS = [
  'Request ID', 'Username', 'Full Name', 'Department', 'Leave Type',
  'Start Date', 'End Date', 'Days', 'Reason', 'Request Date',
  'Status', 'Retroactive', 'Processed At', 'Processed By', 'Created At', 'Updated At'
];

function doPost(event) {
  const properties = PropertiesService.getScriptProperties();
  const expectedSecret = properties.getProperty('SYNC_SECRET');
  if (!expectedSecret) return jsonResponse({ success: false, error: 'Sync is not configured.' });

  let payload;
  try {
    payload = JSON.parse(event.postData.contents);
  } catch (error) {
    return jsonResponse({ success: false, error: 'Invalid request body.' });
  }
  if (!payload || !constantTimeEquals(String(payload.secret || ''), expectedSecret)) {
    return jsonResponse({ success: false, error: 'Unauthorized.' });
  }
  if (payload.action !== 'upsertLeaveRequest') {
    return jsonResponse({ success: false, error: 'Unsupported action.' });
  }

  const request = payload.request;
  if (!isValidRequest(request)) {
    return jsonResponse({ success: false, error: 'Invalid leave request.' });
  }

  const spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  const sheetName = properties.getProperty('LEAVE_SHEET_NAME') || 'LeaveRequests';
  if (!spreadsheetId) return jsonResponse({ success: false, error: 'Spreadsheet is not configured.' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return jsonResponse({ success: false, error: 'The sheet is busy. Please retry.' });
  }

  try {
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    let sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) sheet = spreadsheet.insertSheet(sheetName);
    ensureHeaders(sheet);

    const values = [
      safeText(request.request_id),
      safeText(request.username),
      safeText(request.full_name),
      safeText(request.department),
      safeText(request.leave_type),
      safeText(request.start_date),
      safeText(request.end_date),
      Number(request.days),
      safeText(request.reason),
      safeText(request.request_date),
      safeText(request.status),
      request.is_retroactive ? 'Yes' : 'No',
      safeText(request.processed_at || ''),
      safeText(request.processed_by || ''),
      safeText(request.created_at),
      safeText(request.updated_at)
    ];

    const lastRow = sheet.getLastRow();
    const requestIds = lastRow > 1
      ? sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues().flat()
      : [];
    const existingIndex = requestIds.findIndex(value => value === request.request_id);
    const targetRow = existingIndex >= 0 ? existingIndex + 2 : lastRow + 1;
    sheet.getRange(targetRow, 1, 1, values.length).setValues([values]);
    SpreadsheetApp.flush();

    return jsonResponse({
      success: true,
      action: existingIndex >= 0 ? 'updated' : 'inserted',
      requestId: request.request_id
    });
  } catch (error) {
    console.error('Leave request sheet sync failed:', error);
    return jsonResponse({ success: false, error: 'Could not write the leave request to the sheet.' });
  } finally {
    lock.releaseLock();
  }
}

function ensureHeaders(sheet) {
  const firstRow = sheet.getRange(1, 1, 1, LEAVE_REQUEST_HEADERS.length).getDisplayValues()[0];
  const isEmpty = firstRow.every(value => !value);
  if (isEmpty) {
    sheet.getRange(1, 1, 1, LEAVE_REQUEST_HEADERS.length).setValues([LEAVE_REQUEST_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, LEAVE_REQUEST_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#1f4e78')
      .setFontColor('#ffffff');
    sheet.autoResizeColumns(1, LEAVE_REQUEST_HEADERS.length);
    return;
  }

  if (LEAVE_REQUEST_HEADERS.some((header, index) => firstRow[index] !== header)) {
    throw new Error(`The "${sheet.getName()}" tab already has different headers. No cells were changed.`);
  }
}

function isValidRequest(request) {
  if (!request || typeof request !== 'object') return false;
  const textFields = [
    'request_id', 'username', 'full_name', 'department', 'leave_type',
    'start_date', 'end_date', 'reason', 'request_date', 'status',
    'created_at', 'updated_at'
  ];
  if (textFields.some(field => typeof request[field] !== 'string' || !request[field].trim())) return false;
  if (!Number.isInteger(Number(request.days)) || Number(request.days) < 1) return false;
  if (!['pending', 'approved', 'rejected', 'deleted'].includes(request.status)) return false;
  return true;
}

function safeText(value) {
  const text = String(value);
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function constantTimeEquals(actual, expected) {
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) {
    difference |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

function jsonResponse(body) {
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}
