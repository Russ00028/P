# Google Sheets integrations

The app's schedule page reads a separately published schedule spreadsheet. Leave-request records remain in Supabase and are mirrored into a separate `LeaveRequests` tab using [`supabase-sync/Code.gs`](supabase-sync/Code.gs).

Create a separate Apps Script project for `supabase-sync/Code.gs` and follow [`../docs/SETUP.md`](../docs/SETUP.md). The web app uses a shared secret stored in Script Properties and Supabase Edge Function secrets; it is never included in the browser app.

The root `Code.gs` is an old historical integration. Do not deploy it: it has a different API and is not protected for this Supabase workflow.
