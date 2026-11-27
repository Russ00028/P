# Supabase Setup

## 1. Create the project and configure the browser client

Review Supabase's current free-plan quotas, inactivity behavior, and terms. A free plan may not suit every business or remain free at all usage levels.

The app's browser client needs only the project URL and public anon/publishable key in `assets/js/supabase-config.js`. Never put a `service_role` key, database password, or other secret in browser code.

Keep the Supabase **Email** auth provider enabled. Email remains on employee accounts for contact and recovery, but employees sign in using their username.

## 2. Create the tables and security policies

In Supabase, open **SQL Editor**, paste the complete contents of [`../supabase/schema.sql`](../supabase/schema.sql), and run it. The script creates profile, leave-request, and settings tables, signup triggers, and row-level security policies.

Do not disable row-level security. The browser never receives a service-role key. If you already ran an earlier version, run the current file again. It adds the username and processed-by columns to existing profile/request tables and backfills profile usernames from email addresses. If existing email prefixes are duplicated, assign unique usernames before rerunning the script.

## 3. Create the first administrator

In **Authentication → Users**, create the first administrator with their work email and a strong password. Confirm the email in Supabase because the app's admin-created accounts are provisioned as confirmed accounts.

The database trigger creates a profile with the low-privilege `user` role. Promote it in SQL Editor (replace the address):

```sql
update public.profiles
set role = 'admin'
where email = lower('admin@example.com');
```

Confirm exactly one row was updated. For a dashboard-created account, the initial username is the part of its email address before `@`, converted to lowercase. Sign in with that username and password. There are no default app credentials.

## 4. Deploy the trusted account functions

The app uses Supabase Edge Functions to resolve username sign-ins and to create accounts. The account-creation function verifies the caller's access token and checks their database role before using the server-side Auth Admin API. The service-role key stays in Supabase's function environment.

Install the Supabase CLI, then run these commands from the project directory:

```powershell
supabase login
supabase link --project-ref ktwexijxphyfwbrkuozd
supabase functions deploy username-login
supabase functions deploy admin-create-user
```

`supabase/config.toml` disables gateway JWT verification only for the public username-login endpoint. The account-creation endpoint requires a signed-in user and checks that user's `profiles.role` is `admin`.

## 5. Connect the leave-request log to Google Sheets

The app's source of truth remains Supabase. Each submitted request is mirrored into a separate `LeaveRequests` tab as `pending`; approval or rejection updates that same row. Deleting a request marks its sheet row `deleted` for the audit trail. The schedule page continues to read the `2027` tab without modifying it. The new tab is a row-per-request log, not a copy of the visual schedule matrix.

Create a **separate Apps Script project** for the spreadsheet; do not deploy the archived `google-apps-script/Code.gs`. Copy [`../google-apps-script/supabase-sync/Code.gs`](../google-apps-script/supabase-sync/Code.gs) into the new project.

In the Apps Script project settings, add these Script Properties:

- `SPREADSHEET_ID`: the ID from the same spreadsheet URL as the `2027` schedule tab.
- `LEAVE_SHEET_NAME`: `LeaveRequests`.
- `SYNC_SECRET`: a long, randomly generated secret. Keep it private.

You can generate a secret in PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$syncSecret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$rng.Dispose()
$syncSecret
```

Use the same generated value for the Apps Script `SYNC_SECRET` property and `GOOGLE_APPS_SCRIPT_SECRET` in `.env.supabase`.

Deploy the Apps Script as a **Web app**, choose **Execute as me**, and allow access to **Anyone** so Supabase can call it. The endpoint only accepts writes with the shared secret; the secret is stored on the server and is never sent to the browser. Copy the web app URL ending in `/exec`.

Copy `.env.example` to `.env.supabase` (the latter is ignored by Git), fill in the web app URL and the same secret used in Script Properties, then set the function secrets:

```powershell
supabase secrets set --env-file .env.supabase
supabase functions deploy sync-leave-sheet
```

The first successful sync creates the `LeaveRequests` tab and a header row with Request ID, Username, Full Name, Department, Leave Type, Start Date, End Date, Days, Reason, Request Date, Status, Retroactive, Processed At, Processed By, Created At, and Updated At. If a tab with that name already exists but has different headers, the script refuses to overwrite it. If Google Sheets is unavailable, the request remains saved in Supabase and the app reports the sync failure.

## 6. Turn off public sign-up

In Supabase Authentication settings, disable **Allow new users to sign up**. Existing users can still sign in, and the trusted admin function can create users through the Auth Admin API. This prevents visitors from creating accounts directly through Supabase Auth.

## 7. Create employees and assign roles

Sign in as an administrator and use **Register Employee**. Enter the employee's username, work email, and a temporary password, then choose a role. Employees use their username and password to sign in. The administrator should verify the email address and share the temporary password through a private channel; users can change it from their profile.

The roles are:

- `user`: submit and view their own leave requests.
- `approver`: review requests and view all employee requests.
- `manager`: approve requests, manage requests, and view all requests.
- `admin`: manage accounts and system settings in addition to approval capabilities.

Only an administrator can use the app to create an account or assign its role. To add another administrator, create an account and choose **Administrator** in the role selector.

## 8. Check and test

From the project directory:

```powershell
npm test
npm start
```

Open `http://localhost:5000`, sign in as the admin, create a regular user, and verify that:

- a regular user sees only their own requests and cannot approve requests;
- an approver can review requests but cannot manage system settings;
- only an admin can create accounts, assign roles, and manage settings;
- a submitted request appears as `pending` in `LeaveRequests`, and approval/rejection updates that row.

Use separate browser profiles/accounts for role testing. Check browser console messages, Supabase Edge Function logs, and Auth logs if an operation fails.

## Backups

Admins can export leave data as JSON from **Settings**. Keep backup files in a private location: they contain employee data. Imports add leave requests for profiles that already exist; they do not import passwords or create Auth accounts.
