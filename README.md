# Utilisight

Import financial statements (Excel, CSV, Google Sheet link, text or scanned PDF), verify the numbers, then get ratio analysis, year-over-year trends and health flags. React front end, Express back end.

## Run locally

```
npm install
npm run build      # installs and builds the React client into dist/
npm start          # http://localhost:3900
```

PDF reading needs `pdftotext` and, for scanned PDFs, `pdftoppm` and `tesseract` on the machine (Poppler + Tesseract).

## Privacy

- Accounts with scrypt-hashed passwords, 7 day session cookies (HttpOnly, SameSite=Strict, Secure on HTTPS).
- Every `/api` route except sign-up and sign-in needs a session. Each account's data lives in its own folder under `data/users/`.
- Uploads: 10 MB, .pdf/.xlsx/.xls/.csv only, content checked, files deleted after reading.
- Account page deletes the account and all its data.
- HTTPS: set `HTTPS_KEY` and `HTTPS_CERT` for direct TLS, or run behind a proxy and set `REQUIRE_HTTPS=1`. `DATA_DIR` moves storage.

## Tests

```
DATA_DIR=$(mktemp -d) PORT=3911 node server.js &
PORT=3911 DATA_DIR=<same dir> node test-auth.js
```

Not built yet: email verification, password reset, bank connectors, utilization tracker.
