# Manual smoke test

The automated `npm test` command checks the static build, local asset links, and Apps Script writer behavior. After deploying the Edge Functions and configuring Apps Script, verify the live app:

1. Sign in to the app with the first admin's username and password; confirm email-as-login is not shown.
2. Try creating an account through Supabase's public signup endpoint; it should be disabled.
3. As an admin, create a regular user and a second admin. Share temporary passwords privately.
4. Sign in as each new user with their username, then change their password in their profile.
5. Confirm a regular user sees only their requests and cannot approve requests or create accounts.
6. Confirm an approver can review requests but cannot create accounts or manage settings.
7. Confirm the second admin can create an account and assign a role.
8. Submit a leave request and confirm a `pending` row appears in the separate `LeaveRequests` tab.
9. Approve or reject the request and confirm the same row's status changes.
10. Delete a request and confirm the sheet retains its row with status `deleted`.
11. Export a JSON backup and verify it contains records; keep the file private.

The old browser test pages were removed because they tested the previous local SQLite/Firebase implementation.
