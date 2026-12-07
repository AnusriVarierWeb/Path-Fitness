# Edit from anywhere and publish automatically

This site uses a small Git-based CMS:

```
Google Sheets  ->  GitHub Action  ->  index.html  ->  GitHub Pages / Netlify
```

- **Google Sheets** is where you edit, from any laptop or phone.
- **GitHub Actions** rebuilds the HTML on a schedule, or immediately when triggered.
- **Your host** publishes the new commit.

There is no CMS server and no database. The spreadsheet holds the copy. The repository holds the history, and the CSV is the readable diff.

## 1. Put the workbook in Google Sheets

1. Go to [Google Drive](https://drive.google.com).
2. Upload `content/site-content.xlsx` from this folder.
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

After the first successful run, the site checks for changes every hour. The optional trigger in section 5 makes it update in about a minute.

## 3. Choose a host

This repository is private. On GitHub Free, two limits matter:

- **GitHub Pages** only works from public repositories.
- **GitHub Actions** on a private repository has a monthly minute allowance.

Pick one:

**Option A: make the repository public, use GitHub Pages**

This is the simplest setup and costs nothing.

1. On GitHub, open **Settings > General**.
2. Scroll to **Danger zone > Change repository visibility > Change to public**.
3. Open **Settings > Pages**.
4. Set **Source** to **Deploy from a branch**, branch `main`, folder `/ (root)`.
5. Save. The site appears at `https://anusrivarierweb.github.io/Path-Fitness/`.

The site copy is public anyway, and the repository holds no passwords or keys. You can then change the schedule to every 15 minutes for free.

**Option B: keep the repository private, use Netlify or Cloudflare Pages**

1. Create a free Netlify or Cloudflare Pages account.
2. Connect the GitHub repository.
3. Leave the build command empty and the output directory as `/`.
4. Every push from the Action deploys the site.

Keep the hourly schedule. On a private repository, a run every 15 minutes would use more than the free monthly Actions allowance.

The Action commits only when text actually changes, so the host does not rebuild every hour.

## 4. How an update reaches the live site

Each run:

1. Downloads the Google Sheet as XLSX.
2. Runs `python3 tools/content.py build`.
3. Commits `index.html` and `content/site-content.csv` if the text changed.
4. Pushes to `main`.

Your host then deploys that commit:

- **GitHub Pages** deploys automatically after a push.
- **Netlify, Vercel or Cloudflare Pages** deploy automatically after a push.

If nothing changed, the workflow makes no commit.

## 5. Make updates instant (optional)

The schedule is automatic, but it can take up to an hour. For updates in about a minute, add a Google Apps Script trigger.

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

- The Action commits `index.html` and the CSV. The CSV gives you a readable diff. The XLSX stays a local working copy and is ignored by Git.
- The build reads every tab except **How to edit**. You can rename topic tabs, but keep the **How to edit** tab and the column headers.
- Do not change the `key` column. Keys connect a row to a place in `index.html`.
- A CSV cannot hold tabs. Use the XLSX for the topic tabs, or use the Google Sheet directly.
- To change the WhatsApp number, address, images or quiz questions, edit the files listed in `README.md`.
- If you outgrow the spreadsheet, the same build command works with any source that produces `content/site-content.csv`.
