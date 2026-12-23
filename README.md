# Nivi – Daily Budget

A small, free app to track daily expenses and savings. It works on Android and iPhone, also offline.
All data stays on your phone.

**Today's limit = money left ÷ days left in the month**

## Test on your computer

    node serve.mjs        (then open http://localhost:8123)
    node --test           (checks the calculations)

## Put it online free (GitHub Pages)

1. Create a free account on github.com.
2. Create a **public** repository named `nivi`.
3. Choose **Add file > Upload files**. Drag in everything in this folder except `.claude`
   and any `nivi-backup-....json` backup file. Commit.
4. Open **Settings > Pages**. Select **Deploy from a branch**, `main`, `/ (root)`, and save.
5. After a few minutes open `https://YOUR-USERNAME.github.io/nivi/`.

## Install on the phone

- **Android (Chrome):** menu (⋮) > Add to Home screen / Install app.
- **iPhone (Safari):** Share > Add to Home Screen. Open it from the icon *before* you enter data.

## Important

- Download a backup often (Settings > Backup). Removing the app or clearing browser data deletes your data.
- Never upload a backup file to GitHub.
- Your data belongs to the web address. Make a backup before you change it.

## Files

| File | Use |
|---|---|
| `index.html`, `style.css` | Page and design |
| `app.js` | Screens and buttons |
| `theme.js` | Light/dark mode and colours |
| `calc.js` | Calculations |
| `db.js` | Saves data, checks backups |
| `sw.js`, `manifest.json`, `icons/` | Offline use and install |
| `tests/`, `serve.mjs` | Testing only |
