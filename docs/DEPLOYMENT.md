# GitHub Pages Deployment

The repository keeps HTML sources in `pages/`; the build copies them and `assets/` into `dist/`, preserving the existing page URLs.

## GitHub setup

1. Configure Supabase, deploy the Edge Functions, configure the Google Sheets writer if wanted, and set `assets/js/supabase-config.js` using [the setup guide](SETUP.md).
2. Push the app source to the `master` branch.
3. This release is published manually: build with `npm test`, then publish the contents of `dist/` to the `gh-pages` branch.
4. In repository **Settings → Pages**, choose deploy from branch `gh-pages`, folder `/(root)`.

The existing repository workflow only triggers on `main`, and its deployment token is read-only. It will not automatically publish commits to `master`; enabling automatic deployment requires updating that workflow to trigger on `master` and grant its job `contents: write`.

The config contains only the Supabase public anon/publishable key, which is intended for browser use. Never put service-role keys, Apps Script secrets, or database credentials in the repository. Edge Functions must be deployed to Supabase separately; they are not part of the static GitHub Pages build.

## Local preview

Use PowerShell from the project directory:

```powershell
npm test
npm start
```

`npm start` builds the site and serves it at `http://localhost:5000`. Run the app through this local server or GitHub Pages, not by opening an HTML file with `file://`.

If the build or the site fails, check the Actions run, browser console, Supabase project URL/key, that the SQL schema has been applied, and that the Edge Functions are deployed. If sheet sync fails, check the Supabase function secrets, Apps Script deployment URL, Script Properties, and Apps Script execution logs.
