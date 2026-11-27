/**
 * Google Apps Script - Leave Management System
 * Deploy as Web App for 100% FREE solution
 * No API needed, just deploy this script
 */

// Configuration
const SHEET_NAMES = {
  LEAVE_REQUESTS: 'LeaveRequests',
  USERS: 'Users',
  SYNC_LOG: 'SyncLog'
};

/**
 * Initialize spreadsheet with required sheets
 */
function initializeSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Create Leave Requests sheet
  let leaveSheet = ss.getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);
  if (!leaveSheet) {
    leaveSheet = ss.insertSheet(SHEET_NAMES.LEAVE_REQUESTS);
    leaveSheet.appendRow([
      'Request ID', 'Username', 'Full Name', 'Department', 'Leave Type',
      'Start Date', 'End Date', 'Days', 'Reason', 'Request Date',
      'Status', 'Retroactive', 'Processed At', 'Processed By', 'Created At', 'Updated At'
    ]);
    leaveSheet.getRange(1, 1, 1, 16).setFontWeight('bold').setBackground('#4285f4').setFontColor('white');
  }

  // Create Users sheet
  let usersSheet = ss.getSheetByName(SHEET_NAMES.USERS);
  if (!usersSheet) {
    usersSheet = ss.insertSheet(SHEET_NAMES.USERS);
    usersSheet.appendRow([
      'Username', 'Email', 'Full Name', 'Department', 'Role', 'Created At', 'Updated At'
    ]);
    usersSheet.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#34a853').setFontColor('white');
  }

  // Create Sync Log sheet
  let syncSheet = ss.getSheetByName(SHEET_NAMES.SYNC_LOG);
  if (!syncSheet) {
    syncSheet = ss.insertSheet(SHEET_NAMES.SYNC_LOG);
    syncSheet.appendRow([
      'Timestamp', 'Entity Type', 'Entity ID', 'Action', 'Status', 'Error'
    ]);
    syncSheet.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#fbbc04').setFontColor('white');
  }

  Logger.log('Sheets initialized successfully');
}

/**
 * Handle POST requests (Create/Update operations)
 */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;

    logSync(data.entityType || 'unknown', data.entityId || 'N/A', action, 'processing');

    let result;

    switch(action) {
      case 'createLeaveRequest':
        result = createLeaveRequest(data.request);
        break;

      case 'updateLeaveRequest':
        result = updateLeaveRequest(data.requestId, data.updates);
        break;

      case 'deleteLeaveRequest':
        result = deleteLeaveRequest(data.requestId);
        break;

      case 'createUser':
        result = createUser(data.user);
        break;

      case 'updateUser':
        result = updateUser(data.username, data.updates);
        break;

      case 'batchSync':
        result = batchSync(data.items);
        break;

      case 'updateSettings':
        result = updateSettings(data.settings);
        break;

      default:
        result = { success: false, error: 'Unknown action' };
    }

    logSync(data.entityType || 'unknown', data.entityId || 'N/A', action, result.success ? 'success' : 'failed', result.error);

    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log('Error in doPost: ' + error.toString());
    logSync('error', 'N/A', 'POST', 'failed', error.toString());

    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Handle GET requests (Read operations)
 */
function doGet(e) {
  try {
    const action = e.parameter.action;

    let result;

    switch(action) {
      case 'getAllLeaveRequests':
        result = getAllLeaveRequests(e.parameter);
        break;

      case 'getLeaveRequest':
        result = getLeaveRequest(e.parameter.requestId);
        break;

      case 'getAllUsers':
        result = getAllUsers();
        break;

      case 'getUser':
        result = getUser(e.parameter.username);
        break;

      case 'getStats':
        result = getStats(e.parameter.username);
        break;

      case 'health':
        result = { success: true, status: 'healthy', timestamp: new Date().toISOString() };
        break;

      default:
        result = { success: false, error: 'Unknown action' };
    }

    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log('Error in doGet: ' + error.toString());

    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Create a leave request
 */
function createLeaveRequest(request) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);

    // Check if request already exists
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === request.requestId) {
        return { success: false, error: 'Request ID already exists' };
      }
    }

    sheet.appendRow([
      request.requestId,
      request.username || request.user,
      request.fullName,
      request.department,
      request.leaveType || 'Other',
      request.startDate,
      request.endDate,
      request.days,
      request.reason,
      request.requestDate,
      request.status || 'pending',
      request.isRetroactive ? 'Yes' : 'No',
      request.processedAt || '',
      request.processedBy || '',
      request.createdAt || new Date().toISOString(),
      new Date().toISOString()
    ]);

    return { success: true, requestId: request.requestId };
  } catch (error) {
    Logger.log('Error creating leave request: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Update a leave request
 */
function updateLeaveRequest(requestId, updates) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === requestId) {
        // Update fields
        if (updates.status !== undefined) sheet.getRange(i + 1, 11).setValue(updates.status);
        if (updates.processedAt !== undefined) sheet.getRange(i + 1, 13).setValue(updates.processedAt);
        if (updates.processedBy !== undefined) sheet.getRange(i + 1, 14).setValue(updates.processedBy);

        // Update timestamp
        sheet.getRange(i + 1, 16).setValue(new Date().toISOString());

        return { success: true, requestId: requestId };
      }
    }

    return { success: false, error: 'Request not found' };
  } catch (error) {
    Logger.log('Error updating leave request: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Delete a leave request
 */
function deleteLeaveRequest(requestId) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === requestId) {
        sheet.deleteRow(i + 1);
        return { success: true, requestId: requestId };
      }
    }

    return { success: false, error: 'Request not found' };
  } catch (error) {
    Logger.log('Error deleting leave request: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Get all leave requests
 */
function getAllLeaveRequests(filters) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);
    const data = sheet.getDataRange().getValues();

    const headers = data[0];
    const requests = [];

    for (let i = 1; i < data.length; i++) {
      const request = {
        requestId: data[i][0],
        username: data[i][1],
        user: data[i][1], // Backward compatibility
        fullName: data[i][2],
        department: data[i][3],
        leaveType: data[i][4],
        startDate: data[i][5],
        endDate: data[i][6],
        days: data[i][7],
        reason: data[i][8],
        requestDate: data[i][9],
        status: data[i][10],
        isRetroactive: data[i][11] === 'Yes',
        processedAt: data[i][12],
        processedBy: data[i][13],
        createdAt: data[i][14],
        updatedAt: data[i][15]
      };

      // Apply filters
      if (filters) {
        if (filters.username && request.username !== filters.username) continue;
        if (filters.status && request.status !== filters.status) continue;
        if (filters.department && request.department !== filters.department) continue;
        if (filters.leaveType && request.leaveType !== filters.leaveType) continue;
      }

      requests.push(request);
    }

    return { success: true, data: requests, count: requests.length };
  } catch (error) {
    Logger.log('Error getting leave requests: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Get a single leave request
 */
function getLeaveRequest(requestId) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === requestId) {
        const request = {
          requestId: data[i][0],
          username: data[i][1],
          user: data[i][1],
          fullName: data[i][2],
          department: data[i][3],
          leaveType: data[i][4],
          startDate: data[i][5],
          endDate: data[i][6],
          days: data[i][7],
          reason: data[i][8],
          requestDate: data[i][9],
          status: data[i][10],
          isRetroactive: data[i][11] === 'Yes',
          processedAt: data[i][12],
          processedBy: data[i][13],
          createdAt: data[i][14],
          updatedAt: data[i][15]
        };

        return { success: true, data: request };
      }
    }

    return { success: false, error: 'Request not found' };
  } catch (error) {
    Logger.log('Error getting leave request: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Create a user
 */
function createUser(user) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.USERS);

    // Check if user already exists
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === user.username) {
        return { success: false, error: 'Username already exists' };
      }
    }

    sheet.appendRow([
      user.username,
      user.email || '',
      user.fullName,
      user.department || '',
      user.role || 'user',
      user.createdAt || new Date().toISOString(),
      new Date().toISOString()
    ]);

    return { success: true, username: user.username };
  } catch (error) {
    Logger.log('Error creating user: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Update a user
 */
function updateUser(username, updates) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.USERS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === username) {
        if (updates.email !== undefined) sheet.getRange(i + 1, 2).setValue(updates.email);
        if (updates.fullName !== undefined) sheet.getRange(i + 1, 3).setValue(updates.fullName);
        if (updates.department !== undefined) sheet.getRange(i + 1, 4).setValue(updates.department);
        if (updates.role !== undefined) sheet.getRange(i + 1, 5).setValue(updates.role);

        sheet.getRange(i + 1, 7).setValue(new Date().toISOString());

        return { success: true, username: username };
      }
    }

    return { success: false, error: 'User not found' };
  } catch (error) {
    Logger.log('Error updating user: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Get all users
 */
function getAllUsers() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.USERS);
    const data = sheet.getDataRange().getValues();

    const users = [];

    for (let i = 1; i < data.length; i++) {
      users.push({
        username: data[i][0],
        email: data[i][1],
        fullName: data[i][2],
        department: data[i][3],
        role: data[i][4],
        createdAt: data[i][5],
        updatedAt: data[i][6]
      });
    }

    return { success: true, data: users, count: users.length };
  } catch (error) {
    Logger.log('Error getting users: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Get a single user
 */
function getUser(username) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.USERS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === username) {
        const user = {
          username: data[i][0],
          email: data[i][1],
          fullName: data[i][2],
          department: data[i][3],
          role: data[i][4],
          createdAt: data[i][5],
          updatedAt: data[i][6]
        };

        return { success: true, data: user };
      }
    }

    return { success: false, error: 'User not found' };
  } catch (error) {
    Logger.log('Error getting user: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Get statistics
 */
function getStats(username) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LEAVE_REQUESTS);
    const data = sheet.getDataRange().getValues();

    let total = 0, pending = 0, approved = 0, rejected = 0;

    for (let i = 1; i < data.length; i++) {
      if (username && data[i][1] !== username) continue;

      total++;
      if (data[i][10] === 'pending') pending++;
      if (data[i][10] === 'approved') approved++;
      if (data[i][10] === 'rejected') rejected++;
    }

    return {
      success: true,
      data: { total, pending, approved, rejected }
    };
  } catch (error) {
    Logger.log('Error getting stats: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Batch sync multiple items
 */
function batchSync(items) {
  try {
    const results = [];

    for (const item of items) {
      let result;

      switch(item.action) {
        case 'createLeaveRequest':
          result = createLeaveRequest(item.data);
          break;
        case 'updateLeaveRequest':
          result = updateLeaveRequest(item.requestId, item.updates);
          break;
        case 'deleteLeaveRequest':
          result = deleteLeaveRequest(item.requestId);
          break;
        case 'createUser':
          result = createUser(item.data);
          break;
        case 'updateUser':
          result = updateUser(item.username, item.updates);
          break;
        default:
          result = { success: false, error: 'Unknown action' };
      }

      results.push({ ...item, result });
    }

    return { success: true, results: results };
  } catch (error) {
    Logger.log('Error in batch sync: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Log sync activity
 */
function logSync(entityType, entityId, action, status, error) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.SYNC_LOG);
    sheet.appendRow([
      new Date().toISOString(),
      entityType,
      entityId,
      action,
      status,
      error || ''
    ]);
  } catch (e) {
    Logger.log('Error logging sync: ' + e.toString());
  }
}

/**
 * Update system settings
 */
function updateSettings(settings) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let settingsSheet = ss.getSheetByName('Settings');

    if (!settingsSheet) {
      settingsSheet = ss.insertSheet('Settings');
      settingsSheet.appendRow(['Setting', 'Value', 'Updated At']);
      settingsSheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#f39c12').setFontColor('white');
    }

    // Clear existing settings (except header)
    if (settingsSheet.getLastRow() > 1) {
      settingsSheet.deleteRows(2, settingsSheet.getLastRow() - 1);
    }

    // Add all settings
    if (settings.leaveTypes) {
      settingsSheet.appendRow(['Leave Types', JSON.stringify(settings.leaveTypes), new Date().toISOString()]);
    }

    if (settings.companyName) {
      settingsSheet.appendRow(['Company Name', settings.companyName, new Date().toISOString()]);
    }

    if (settings.fiscalYearStart) {
      settingsSheet.appendRow(['Fiscal Year Start', settings.fiscalYearStart, new Date().toISOString()]);
    }

    if (settings.workingDays) {
      settingsSheet.appendRow(['Working Days', settings.workingDays, new Date().toISOString()]);
    }

    if (settings.departments) {
      settingsSheet.appendRow(['Departments', JSON.stringify(settings.departments), new Date().toISOString()]);
    }

    return { success: true, message: 'Settings updated' };
  } catch (error) {
    Logger.log('Error updating settings: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Test function - run this to initialize sheets
 */
function setup() {
  initializeSheets();
  Logger.log('Setup completed successfully!');
}
