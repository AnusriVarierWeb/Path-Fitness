# Edit from anywhere and publish automatically

This site uses a small Git-based CMS:

```
Google Sheets  ->  GitHub Action  ->  site pages  ->  GitHub Pages / Netlify
```

- **Google Sheets** is where you edit, from any laptop or phone.
- **GitHub Actions** rebuilds the home page and shared blocks on a schedule, or immediately when triggered.
- **Your host** publishes the new commit.

There is no CMS server and no database. The spreadsheet holds the copy. The repository holds the history, and the CSV is the readable diff.

The sheet manages the home page only. It also updates the shared header, closing call to action and footer, because those blocks appear on every page. Copies that exist only on the inner pages (why, services, programs, assessment, team and visit) are not in the sheet and cannot be changed from it.

## 1. Put the workbook in Google Sheets

1. Go to [Google Drive](https://drive.google.com).
2. Upload `content/site-content.xlsx` from this folder. If it is missing, run `python3 tools/content.py export` first to rebuild it.
3. Right-click the uploaded file and choose **Open with > Google Sheets**.
4. In Google Sheets, choose **File > Save as Google Sheets**.
5. Share it: **Share > General access > Anyone with the link > Viewer**.
6. Copy the Sheet ID from the URL:

   ```
   https://docs.google.com/spreadsheets/d/THIS_LONG_ID/edit
   ```

7. Keep the column headers, the `key` column and the **How to edit** tab unchanged. You can rename the topic tabs.

The site copy is already public, so view-only sharing is safe. Do not share it as editable with the whole internet.

## 2. Connect the repository

1. Open the repository on GitHub:
   `https://github.com/AnusriVarierWeb/Path-Fitness`
2. Go to **Settings > Secrets and variables > Actions > Variables**.
3. Create a repository variable:
   - **Name:** `GOOGLE_SHEET_ID`
   - **Value:** the ID from step 1
4. Open the **Actions** tab and enable workflows if GitHub asks.
5. Open **Update site content from Google Sheets** and click **Run workflow**.

The workflow lives in `.github/workflows/update-content.yml`.

After the first successful run, the site checks for changes every 15 minutes. The optional trigger in section 5 makes it update in about a minute.

## 3. Hosting

The repository is public and GitHub Pages is already enabled from `main` / root.

Live site: <https://anusrivarierweb.github.io/Path-Fitness/>

Pages rebuilds automatically after every push from the content Action. No further setup is needed.

If the repository is ever made private again, GitHub Free will stop publishing Pages. In that case, connect Netlify or Cloudflare Pages instead, and change the schedule back to hourly.

## 4. How an update reaches the live site

Each run:

1. Downloads the Google Sheet as XLSX.
2. Runs `python3 tools/content.py build`.
3. Commits the rebuilt home page, shared blocks and `content/site-content.csv` if the text changed.
4. Pushes to `main`.

Your host then deploys that commit:

- **GitHub Pages** deploys automatically after a push.
- **Netlify, Vercel or Cloudflare Pages** deploy automatically after a push.

If nothing changed, the workflow makes no commit.

## 5. Make updates instant (optional)

The schedule is automatic, but it can take up to 15 minutes. For updates in about a minute, add a Google Apps Script trigger.

1. In the Google Sheet, choose **Extensions > Apps Script**.
2. Paste the script below.
3. Create a fine-grained GitHub token:
   - GitHub > **Settings > Developer settings > Personal access tokens > Fine-grained tokens**.
   - Repository access: only `AnusriVarierWeb/Path-Fitness`.
   - Permissions: **Contents: Read and write**.
4. In Apps Script, open **Project Settings > Script properties** and add:
   - **Property:** `GITHUB_TOKEN`
   - **Value:** the token
5. Add an installable trigger:
   - **Triggers > Add Trigger**.
   - Function: `onSheetEdit`.
   - Event source: **From spreadsheet**.
   - Event type: **On edit**.
   - Save and authorize.
6. Edit a cell and check the **Actions** tab.

```js
const OWNER = 'AnusriVarierWeb';
const REPO = 'Path-Fitness';

function onSheetEdit(e) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Add GITHUB_TOKEN in Script properties');

  // Avoid firing several times for one paste.
  const cache = CacheService.getScriptCache();
  if (cache.get('queued')) return;
  cache.put('queued', '1', 45);

  const response = UrlFetchApp.fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/dispatches`,
    {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      payload: JSON.stringify({ event_type: 'sheet-updated' }),
      muteHttpExceptions: true
    }
  );

  if (response.getResponseCode() >= 300) {
    throw new Error(`GitHub ${response.getResponseCode()}: ${response.getContentText()}`);
  }
}
```

The workflow already listens for the `sheet-updated` event.

The token needs **Contents: Read and write** because GitHub maps `repository_dispatch` to the Contents permission. Keep the token limited to this one repository. Store it in Apps Script properties, never in the sheet or the repository.

## Notes

- The Action commits the rebuilt home page, shared blocks and the CSV. The CSV gives you a readable diff. The XLSX stays a local working copy and is ignored by Git.
- The build reads every tab except **How to edit**. You can rename topic tabs, but keep the **How to edit** tab and the column headers.
- Do not change the `key` column. Keys connect a row to a place on the home page. Header, call to action and footer keys appear on every page and update them all.
- If your existing Google Sheet still has tabs for the inner pages, those rows are ignored. Delete the old tabs to keep the workbook clear, or run `python3 tools/content.py export` and upload the fresh workbook.
- A CSV cannot hold tabs. Use the XLSX for the topic tabs, or use the Google Sheet directly.
- To change the WhatsApp number, address, images or quiz questions, edit the files listed in `README.md`.
- If you outgrow the spreadsheet, the same build command works with any source that produces `content/site-content.csv`.

## Owner membership board

The owner board at `owner.html` is separate from the content sheet. It reads and writes the private Google Sheet through the Cloudflare Worker. There is no local seed, CSV or workbook in the repository.

To change the member list, edit the Google Sheet directly or use the board. The board needs the passcode and the Worker URL in `assets/js/owner-config.js`.

The board is `noindex`. See [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md) for the Worker setup, passcode and security notes. Use **Export CSV** to keep a backup, and **Import CSV** to load one back into the sheet.
