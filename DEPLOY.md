# Deploying

The site is a static Vite build hosted on Hostinger. **There is no CI/CD — pushing to
`main` does not deploy anything.** Every release is a manual build-and-upload, so treat
this as a required step after merging any change you want live.

## 1. Build

```bash
npm run build
```

This runs `tsc` first, so a type error fails the build before anything is produced.
Output lands in `dist/` (~35 MB, mostly project screenshots).

Check that `dist/.htaccess` exists. Vite copies it from `public/`, and it is what makes
client-side routes (`/projects`, `/about`, …) work on direct load and refresh — without
it those URLs 404 on Apache. It also sets the caching rules: fingerprinted assets are
cached for a year, `index.html` is `no-cache` so new deploys appear immediately.

```bash
ls -a dist/.htaccess
```

## 2. Upload to `public_html`

Upload the **contents** of `dist/`, not the `dist` folder itself.

### Option A — hPanel File Manager

1. hPanel → Files → File Manager → open `public_html`
2. Delete the existing contents, especially the old `assets/` folder. Asset filenames
   are content-hashed, so stale bundles are never overwritten and just pile up.
3. Zip the contents of your local `dist/`, upload the zip, extract it in `public_html`.
4. Turn on "show hidden files" and confirm `.htaccess` is present. File Manager hides
   dotfiles by default and they are easy to lose in a zip round-trip — re-upload it by
   hand if it is missing.

### Option B — FTP / SFTP

Faster for a full 35 MB upload. Credentials are in hPanel → Files → FTP Accounts.
Mirror `dist/` into `public_html` with FileZilla or similar, deleting removed files so
old asset bundles are cleaned up.

## 3. Verify

- Load the site and hard-refresh (`Cmd+Shift+R`).
- Navigate directly to `https://adi-kaul.dev/projects` and refresh the page. If it 404s,
  `.htaccess` did not make it up.
- Check `/resume.pdf` if the resume changed — it is cached for a week.

## Notes

- `public/sitemap.xml` and `public/robots.txt` are hand-maintained. Update them manually
  when routes change.
- The `ProjectCube` chunk (~506 KB, Three.js) trips Vite's chunk-size warning. It is
  lazy-loaded and does not block first paint, so the warning is expected.

## Automating this later

A GitHub Actions workflow could build and push over FTP on every merge to `main`, with
the Hostinger FTP credentials stored as repository secrets. Not set up yet.
