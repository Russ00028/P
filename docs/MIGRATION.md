# Migrating from Firebase

This app now uses Supabase Auth and Postgres. Migration is not automatic: the Firebase project remains separate until you export and verify its data.

## Before changing the live app

1. Keep the existing deployment and Firebase project available during migration.
2. Export/back up Firebase user profiles and leave requests from the Firebase Console or your existing admin tools.
3. Create and configure Supabase using [the setup guide](SETUP.md).
4. Save the Firebase export securely. It may contain personal information.

## User accounts

Firebase Auth password hashes cannot be imported into Supabase Auth. Promote the first administrator using the SQL in [SETUP.md](SETUP.md), deploy both Supabase Edge Functions, and disable public sign-up. An admin can then recreate employee accounts with new passwords and assign their roles in the registration page. Employees sign in with usernames; account emails remain for contact and recovery.

Do not import old plaintext passwords from browser storage or a Firebase export.

## Leave requests

1. Ensure every request's employee has a matching Supabase profile with the same username.
2. Convert the export to the app's JSON shape:

```json
{
  "leaveRequests": [
    {
      "requestId": "REQ_123",
      "username": "employee1",
      "fullName": "Employee One",
      "department": "Operation",
      "leaveType": "Vacation",
      "startDate": "2026-01-10",
      "endDate": "2026-01-12",
      "days": 3,
      "reason": "Personal leave",
      "requestDate": "2026-01-01",
      "status": "approved",
      "isRetroactive": false
    }
  ]
}
```

3. Sign in as an admin, open **Settings → Import Database**, and select the JSON file.
4. Verify record counts, employee names, statuses, and dates against the original export.

Existing requests with the same `requestId` are skipped. Imports only work for employees whose profiles have already been created.

## Cutover

After testing all roles and verifying the imported records, publish the Supabase version and notify users of the new URL and login process. Keep a private copy of the Firebase export until the migration is accepted. Disable or delete the old Firebase resources only after confirming that no remaining system depends on them.
