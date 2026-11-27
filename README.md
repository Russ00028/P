# Leave Management

A static leave-management web app with shared data stored in Supabase Auth and Postgres. Source HTML lives in `pages/`, styles and scripts in `assets/`, and the deploy workflow publishes a built site to GitHub Pages.

## Important

- Supabase free-tier service has quotas and terms that can change; it is not a guarantee of zero cost forever. Review Supabase's current limits for your expected users and data.
- This app needs your own Supabase project. It will not connect until `assets/js/supabase-config.js` is configured, `supabase/schema.sql` has been run, and the Edge Functions are deployed.
- The Supabase URL and public anon/publishable key are visible in a static website. Never put a `service_role` key or database password in browser code. The included row-level security policies are essential.
- Employee accounts and leave records are shared between users. Browser storage is only used for the Supabase session.

## Start Here

1. Follow [Supabase setup](docs/SETUP.md) to create the database, bootstrap the first administrator, and deploy the trusted Edge Functions.
2. Set the project URL and public key in `assets/js/supabase-config.js`.
3. Run `npm test` locally. Use `npm start` to preview the built site at `http://localhost:5000`.
4. Push the app source to the `master` branch. This release is published manually from `dist/` to the `gh-pages` branch.
5. In GitHub repository Settings → Pages, select the `gh-pages` branch and root folder. The repository's existing Actions workflow is still configured for `main` and does not automatically deploy this `master` branch; see [deployment instructions](docs/DEPLOYMENT.md) before future updates.

The app's pages are deployed at the same URLs as before (for example, `/admin.html`), even though the source HTML is kept in `pages/`.

## Features

- Username/password sign-in backed by Supabase Auth
- Admin-only account creation and role assignment through a trusted Edge Function
- Shared leave requests, employee profiles, and settings
- Leave request/status mirror to a separate Google Sheets `LeaveRequests` tab
- Row-level security for employee, approver, manager, and admin roles
- Leave request review, search, filters, CSV export, and schedule view
- JSON export/import for leave request backups

The schedule page reads the existing published Google Sheet schedule. Leave requests remain in Supabase as the source of truth and are mirrored to a separate Google Sheets log tab.

## Folder Layout

```text
pages/                 HTML source pages
assets/css/            Page styles
assets/js/             Supabase client, app logic, and page scripts
supabase/schema.sql    Tables, triggers, and row-level security
supabase/functions/    Username login, admin creation, and Google Sheets sync
google-apps-script/    Protected Google Sheets leave-request writer
scripts/               Static build, local server, and link checks
docs/                  Setup, deployment, and migration guides
tests/                 Manual test helpers (not published)
```

See [deployment instructions](docs/DEPLOYMENT.md) and [Firebase migration notes](docs/MIGRATION.md).
