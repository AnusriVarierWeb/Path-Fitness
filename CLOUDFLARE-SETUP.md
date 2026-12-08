# Put the owner board on Cloudflare

The owner board can read and write your Google Sheet through a small Cloudflare Worker. The site stays static on GitHub Pages. The Worker holds the Google service account key and the owner passcode, so neither is exposed in the browser.

```
Browser  ->  Cloudflare Worker  ->  Google Sheets API  ->  your sheet
```

You need three free accounts or services you already have: Google Cloud, Cloudflare and Google Sheets. No credit card is required.

## Before you start

The sheet you shared is an uploaded `.xlsx` file in Drive. The Google Sheets API only works with a native Google Sheet.

1. Open the file in Google Sheets.
2. Choose **File > Save as Google Sheets**.
3. Use the new native sheet from now on. The URL has a new ID.
4. Keep the original `.xlsx` as a backup.

The board reads the **Members** tab. It creates a **Follow-ups** tab on the first follow-up if the tab is missing. Do not rename the Members tab or the first 16 column headers.

## 1. Create the Google service account

1. Open <https://console.cloud.google.com/> and create a project, for example `path-members`.
2. Go to **APIs and services > Library**, search for **Google Sheets API**, and enable it.
3. Go to **APIs and services > Credentials > Create credentials > Service account**.
4. Name it `path-dashboard` and create it. Skip the optional role and user steps.
5. Open the service account, go to **Keys > Add key > Create new key > JSON**, and download the file.
6. Open the JSON file. Copy these two values:
   - `client_email`, for example `path-dashboard@path-members.iam.gserviceaccount.com`
   - `private_key`, the long value that starts with `-----BEGIN PRIVATE KEY-----`
7. In the native Google Sheet, click **Share**, paste the `client_email`, choose **Editor**, and send.
8. Copy the sheet ID from the URL: the part between `/d/` and `/edit`.

Keep the JSON file private. Do not commit it to the repository.

## 2. Create the Cloudflare Worker

You can do this entirely in the Cloudflare dashboard. Node and Wrangler are not needed.

1. Create a free account at <https://dash.cloudflare.com/>.
2. Go to **Workers & Pages > Create application > Create Worker**.
3. Name it `path-members` and deploy the starter.
4. Click **Edit code**. Delete the starter, paste the contents of [`cloudflare/worker.js`](cloudflare/worker.js), and click **Deploy**.
5. Open **Settings > Variables and Secrets** and add:

   | Name | Type | Value |
   | --- | --- | --- |
   | `SHEET_ID` | Text | the native sheet ID |
   | `OWNER_PASSCODE` | Secret | a long passcode you choose |
   | `GOOGLE_CLIENT_EMAIL` | Text | the service account email |
   | `GOOGLE_PRIVATE_KEY` | Secret | the full private key from the JSON file |

6. Add these optional variables if you want to change the defaults:

   | Name | Default | Purpose |
   | --- | --- | --- |
   | `MEMBERS_TAB` | `Members` | tab with member rows |
   | `FOLLOWUPS_TAB` | `Follow-ups` | tab for follow-up history |
   | `ALLOWED_ORIGINS` | GitHub Pages and localhost | comma separated browser origins |

7. Copy the Worker URL. It looks like `https://path-members.your-name.workers.dev`.

For `GOOGLE_PRIVATE_KEY`, paste the value with real line breaks. If you copy it from the JSON file, the `\n` sequences must become actual newlines. The dashboard secret field accepts a multi-line value.

### Test the Worker

Open this in a browser:

```
https://path-members.your-name.workers.dev/health
```

You should see `{"ok":true,"sheet":true,"configured":true}`.

Then test a real read from a terminal:

```bash
curl -H "X-Path-Key: YOUR_PASSCODE" \
  https://path-members.your-name.workers.dev/members
```

A `401` means the passcode is wrong. A `403` means the sheet is not shared with the service account. A `404` usually means the ID belongs to an `.xlsx` file, not a native Google Sheet.

## 3. Connect the board

1. Open `assets/js/owner-config.js`.
2. Set the Worker URL:

   ```js
   window.PATH_OWNER_API = "https://path-members.your-name.workers.dev";
   ```

3. Commit and push:

   ```bash
   git add assets/js/owner-config.js
   git commit -m "Connect owner board to Cloudflare"
   git push
   ```

4. Open <https://anusrivarierweb.github.io/Path-Fitness/demo/owner.html>.
5. Enter the passcode. The banner changes to **Connected** and the board reads the sheet.

The passcode is kept in `sessionStorage` for that tab only. **Lock board** clears it. Closing the tab also clears it.

## 4. Remove the public demo data

The site still serves `assets/js/members-seed.js`, which contains real member names and phone numbers for local demo mode. Connected mode does not use it, but anyone can download the file.

Once the board is connected and working:

1. Open `assets/js/members-seed.js`.
2. Replace the file with:

   ```js
   window.PATH_MEMBERS_SEED = [];
   ```

3. Commit and push. Local mode then starts empty, and the real data exists only in the private Google Sheet.

Keep a copy of the original seed outside the repository if you want a local demo later.

## What the Worker writes

- **Members tab**: name, plan, coach, join date, expiry date, fee, amount paid, status, renewal, mobile, last visit, notes, email, next follow-up and last contact.
- **Follow-ups tab**: one row per call, message or visit, linked by Member ID. Logging a follow-up also updates the member's next follow-up and last contact.
- **Derived columns**: Balance Due, Days Left, Renewal and Payment are left to the sheet. The board does not overwrite them. New rows may need the sheet's formulas dragged down if those columns use per-row formulas.

New members get the next free Member ID on the sheet. Delete removes the member's row. Deleted rows cannot be recovered from the board, so keep a CSV export as a backup.

## Day to day

- Use **Export CSV** before big changes. It works in both local and connected mode.
- **Import CSV** updates existing Member IDs and adds new rows. In connected mode it writes to the sheet one row at a time.
- The local workbook `content/members.xlsx` is still useful as an offline backup. It is not the live database once the Worker is connected.
- Keep the owner page URL private even with the passcode. It is `noindex`, but `noindex` does not hide the file.

## Security notes

- Use a long passcode, at least 20 characters. Anyone with the passcode can read and change the sheet.
- The service account key lives only in the Worker secret. Do not put it in `owner-config.js` or any file under `assets/`.
- The Worker URL is public. The passcode is the lock.
- The free Workers plan allows 100,000 requests per day, which is far more than this board needs.
- A custom domain is optional. `workers.dev` works over HTTPS. Cloudflare Access needs a custom domain, so add one later if you want a full login page instead of the passcode.
- To rotate the passcode, change `OWNER_PASSCODE` in the Worker and enter the new one on the board.

## Testing the Worker without deploying

`cloudflare/_test.html` is a development harness. It imports `worker.js`, mocks the Google token and Sheets endpoints, and checks health, CORS, the passcode, list, create, update, follow-up, history and delete.

Run it from the repository root:

```bash
python3 -m http.server 8817
```

Then open <http://localhost:8817/cloudflare/_test.html>. The page shows `PASS` or the first failure. It never calls the real Google API and contains no real key or sheet data.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Wrong passcode` | Check `OWNER_PASSCODE` in the Worker. The passcode is case sensitive. |
| `Google denied access` | Share the native sheet with the service account as Editor. |
| `Google Sheet not found` | Use the ID of a native Google Sheet, not the uploaded `.xlsx`. |
| `GOOGLE_PRIVATE_KEY is not valid base64` | Paste the full key, including the BEGIN and END lines, with real newlines. |
| `Worker is missing: ...` | Add the missing variable or secret in the Worker settings. |
| Browser blocks the request | Add the site origin to `ALLOWED_ORIGINS`. |
| The board loads but the sheet looks empty | Check the tab name and the header row. The first column must be `Member ID`. |
| `/health` says `configured:false` | One of the four required settings is empty. |

## Deploying with Wrangler instead

If you install Node and Wrangler later:

```bash
cd cloudflare
npx wrangler login
npx wrangler secret put SHEET_ID
npx wrangler secret put OWNER_PASSCODE
npx wrangler secret put GOOGLE_CLIENT_EMAIL
npx wrangler secret put GOOGLE_PRIVATE_KEY
npx wrangler deploy
```

`cloudflare/wrangler.toml` already sets the tab names and allowed origins.
