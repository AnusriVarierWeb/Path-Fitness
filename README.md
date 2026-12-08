# PATH Fitness and Rehab: website

A fast, dependency-free marketing site for **PATH Fitness and Rehab**, Thondayad, Calicut.
The root is a branded opening soon page. The full site preview lives at `/demo/`.
Built with plain HTML, CSS and JavaScript so it can be hosted anywhere and edited without a toolchain.

## What's in here

```
Path-Fitness/
├── index.html                 # opening soon page
├── demo/
│   ├── index.html             # home, managed by the content sheet
│   ├── why.html               # why PATH, who it is for, vision
│   ├── services.html          # services with interactive filters
│   ├── programs.html          # one-on-one and mini group comparison
│   ├── assessment.html        # the 60-second quiz
│   ├── team.html              # coaches, wider team and gallery
│   ├── visit.html             # address, form, map and FAQ
│   └── owner.html             # owner membership board (not linked in the nav)
├── content/
│   ├── site-content.csv       # editable copy, one flat table (git-friendly)
│   ├── site-content.xlsx      # the same copy, one tab per topic
│   ├── members.csv            # membership board data, flat backup
│   └── members.xlsx           # membership board workbook, Members + Follow-ups
├── tools/
│   ├── content.py             # export / build / check the content sheet
│   ├── members.py             # rebuild the board seed from the member workbook
│   └── cms.py                 # small HTML offset helper
├── assets/
│   ├── css/
│   │   ├── style.css          # demo design system + responsive layout
│   │   ├── owner.css          # owner dashboard layout
│   │   └── coming-soon.css    # opening soon page
│   ├── js/
│   │   ├── main.js            # demo nav, quiz, tabs, form, lightbox
│   │   ├── owner.js           # owner board: add, edit, follow-ups, CSV
│   │   ├── owner-config.js    # Worker URL, empty for local mode
│   │   └── members-seed.js    # generated member seed for local mode
│   ├── img/                   # facility photos
│   └── favicon.svg
├── cloudflare/
│   ├── worker.js              # passcode API for the Google Sheet
│   └── wrangler.toml          # optional Wrangler config
├── robots.txt
├── sitemap.xml
├── CMS-SETUP.md
├── CLOUDFLARE-SETUP.md        # Worker and Google service account steps
└── README.md
```

## Preview locally

Any static server works. From this folder:

```bash
python3 -m http.server 4321
```

Then open:

- <http://localhost:4321/> for the opening soon page
- <http://localhost:4321/demo/> for the full site preview

The demo has one page per topic:

- <http://localhost:4321/demo/why.html>
- <http://localhost:4321/demo/services.html>
- <http://localhost:4321/demo/programs.html>
- <http://localhost:4321/demo/assessment.html>
- <http://localhost:4321/demo/team.html>
- <http://localhost:4321/demo/visit.html>
- <http://localhost:4321/demo/owner.html> for the owner membership board

Opening `index.html` directly also works. Use the local server for the demo so page links and asset paths resolve like the live site.

## Deploy

The repository is public and GitHub Pages is enabled from `main` / root.

- Opening soon page: <https://anusrivarierweb.github.io/Path-Fitness/>
- Full site preview: <https://anusrivarierweb.github.io/Path-Fitness/demo/>
- Multi-page demo: add `why.html`, `services.html`, `programs.html`, `assessment.html`, `team.html` or `visit.html` to the same path.
- Owner board: <https://anusrivarierweb.github.io/Path-Fitness/demo/owner.html>

Pages rebuilds after every push. See [CMS-SETUP.md](CMS-SETUP.md) for the automatic publishing setup.

The owner board's API runs separately on Cloudflare. See [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md). The static site stays on GitHub Pages; only the passcode and Google Sheets calls go through the Worker.

**Custom domain**: point `pathfitness.in` at GitHub Pages and add a `CNAME` file containing `pathfitness.in`. Then update the canonical and `og:url` tags in every page under `demo/`, plus `index.html`, `sitemap.xml` and `robots.txt`.

## What's interactive

The demo is a set of linked pages, not one long scroll. The opening soon page is still a single static screen.

| Feature | Where |
| --- | --- |
| 6-question PATH assessment → personalised starting track | `demo/assessment.html` |
| Sends quiz answers to WhatsApp as a pre-filled message | quiz result |
| Enquiry form → opens WhatsApp with details ready to send | `demo/visit.html` |
| One-on-one / mini-group program switcher | `demo/programs.html` |
| Service filters for strength, rehab, lifestyle and add-ons | `demo/services.html` |
| Photo lightbox | `demo/team.html` |
| FAQ accordion | `demo/visit.html` |
| Membership board: add, edit, renew, follow-ups, CSV import/export | `demo/owner.html` |
| Page transition, active nav, scroll progress, reveal animations, counters | all demo pages |
| Floating WhatsApp + mobile action bar | site-wide |

The marketing pages do not store or send data. Every enquiry opens WhatsApp directly. The owner board saves in the browser when it runs standalone, or in the Google Sheet when the Cloudflare Worker is connected.

## Owner dashboard (membership board)

Open <https://anusrivarierweb.github.io/Path-Fitness/demo/owner.html>, or `/demo/owner.html` locally. The page is `noindex` and is not in the site navigation.

What it does:

- Reads 39 members from the Google Sheet, or from `assets/js/members-seed.js` in local mode.
- Shows totals, active, expiring soon, expired, follow-ups due and monthly fees.
- Filters by status, follow-up due date, search and sort.
- Add, edit, renew, delete and log a follow-up for each member.
- Export the board to CSV and import a CSV back. A partial CSV only overwrites the columns it contains.

The board has two modes:

| Mode | How it works | When to use |
| --- | --- | --- |
| Local demo | `assets/js/owner-config.js` is empty. Changes save in that browser's `localStorage`. | Previewing the board without a backend. |
| Cloudflare | The config file points at a Worker. The board asks for the owner passcode, then reads and writes the Google Sheet. | The real membership record, synced across devices. |

**Connect the Google Sheet.** Follow [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md). In short: convert the workbook to a native Google Sheet, create a Google service account and share the sheet with it, deploy `cloudflare/worker.js` on Cloudflare, add the sheet ID, passcode and service account key as Worker secrets, then put the Worker URL in `assets/js/owner-config.js`.

Once connected, the passcode stays in the tab for the session. **Lock board** clears it. The Worker keeps the service account key and talks to Google, so no key is exposed in the browser. See [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md) for the full steps, security notes and troubleshooting.

**Where changes live.** In local mode every change is saved in that browser's `localStorage`, so the board is private to the device but does not sync. In connected mode every change is written to the Google Sheet. Use **Export CSV** before big changes in either mode.

**Edit the member list.** In connected mode, edit the Google Sheet directly or use the board. To refresh the local seed used by local mode, edit `content/members.xlsx` (the `Members` tab), then run:

```bash
python3 tools/members.py build
```

That rewrites both `content/members.csv` and `assets/js/members-seed.js`. The `Follow-ups` tab is a place to keep notes in the workbook; the connected board keeps follow-up history in the sheet.

**Privacy.** In local mode the seed file is served publicly with the demo site, so real names and mobile numbers can be downloaded by anyone who finds the file. Connected mode stops the board from reading that file, but the file is still published until you replace it. After the Worker is connected and you no longer need local demo data, set the seed to an empty list:

```js
window.PATH_MEMBERS_SEED = [];
```

Then the real member data lives only in the private Google Sheet behind the passcode.

## Edit the copy with the spreadsheet

Nearly every piece of text in the full site preview lives in **`content/site-content.xlsx`**. The workbook has one tab per topic, for example **Header & Hero**, **Services**, **Programs**, **FAQ** and **Visit & Form**. Each row is one piece of copy, tagged with a stable key.

The sheet updates every page under `demo/`. The opening soon page at `index.html` is a small standalone page and is not in the sheet. Shared header and footer rows update all demo pages at once.

A `.csv` file cannot contain tabs. The matching `content/site-content.csv` is a single flat backup of all topics, useful for Git diffs and as a fallback.

1. Open `content/site-content.xlsx` in Excel, Numbers or Google Sheets.
2. Choose a topic tab at the bottom.
3. Edit only the **text** column. Do not change the **key** column.
4. Save the file as `.xlsx` in the same place.
5. In Terminal, from this folder, run:

   ```bash
   python3 tools/content.py build
   ```

6. Refresh the site.

`build` reads whichever file you edited most recently (`.xlsx` or `.csv`) and keeps the other in sync. If you save the Excel file as CSV, the topic tabs are lost.

Other commands:

```bash
python3 tools/content.py check   # confirm every sheet row still matches the site
python3 tools/content.py export  # rebuild the sheet from the demo pages
```

`export` overwrites the sheet, so use it only after changing the HTML structure, not after editing copy.

**Good to know**

- The keys live across the files in `demo/` as `data-cms="..."` attributes. Do not rename or remove them.
- Header and footer keys are shared by every page. Editing one of those rows changes all pages.
- Some cells contain tags such as `<em>` or `<br>`. Leave those tags in place and edit the words around them.
- The sheet does not include links, images, the WhatsApp number, quiz questions or form logic.
- Python 3 is needed for `build`. The Excel file needs `openpyxl` (`pip3 install openpyxl`); without it, edit the CSV and everything still works.

## Edit from anywhere with Google Sheets

The recommended setup edits the site from a Google Sheet and publishes changes automatically:

```
Google Sheets  ->  GitHub Action  ->  demo pages  ->  GitHub Pages / Netlify
```

You edit the sheet from any laptop or phone. A GitHub Action downloads it, rebuilds the demo pages and pushes the change. Your host publishes the new commit. No Terminal work is needed after setup.

Full steps: **[CMS-SETUP.md](CMS-SETUP.md)**.

Short version:

1. Upload `content/site-content.xlsx` to Google Drive and open it with Google Sheets. If the file is missing, run `python3 tools/content.py export` first to rebuild it.
2. Share the sheet as **Anyone with the link > Viewer**.
3. Copy the sheet ID from its URL.
4. On GitHub, go to **Settings > Secrets and variables > Actions > Variables** and add `GOOGLE_SHEET_ID`.
5. Run **Actions > Update site content from Google Sheets > Run workflow**.

After that it checks every 15 minutes, and you can also trigger it by hand. The optional Apps Script trigger in [CMS-SETUP.md](CMS-SETUP.md) makes it update in about a minute.

The site stays static. The Action commits the rebuilt demo pages and the CSV, and your host deploys the commit.

### Manual fallback

If you prefer to edit locally, or you are not on GitHub yet:

1. Open `content/site-content.xlsx` in Excel, Numbers or Google Sheets.
2. Choose a topic tab at the bottom.
3. Edit only the **text** column. Do not change the **key** column.
4. Save the file as `.xlsx` in the same place.
5. Run:

   ```bash
   python3 tools/content.py build
   git add content/site-content.csv demo
   git commit -m "Update website copy"
   git push
   ```

If `content/site-content.xlsx` is missing, rebuild it from the site first:

```bash
python3 tools/content.py export
```

The XLSX is a local working copy and is ignored by Git. The CSV is committed so every text change has a readable diff.

Google Sheets keeps the tabs, but it may not keep Excel tab colours or exact column styling. That does not affect the build.

If you upload the CSV instead, Google Sheets shows one flat table. That works, but you lose the topic tabs.

### Keep the project folder in Google Drive

If you install **Google Drive for desktop** and move the project folder into **My Drive**, the XLSX and CSV sync automatically. Keep the code in GitHub too. Avoid editing the same `.git` folder through Drive from two places at once, because Git and Drive can create conflicting copies.

## Editing the essentials

**WhatsApp number**: `919633362328` (country code, no `+` or spaces) appears in `index.html`, every page under `demo/`, and `WHATSAPP` at the top of `assets/js/main.js`. Change all of them. The enquiry form and quiz result also use this number.

**Prices**: intentionally not published. All packages show "Get plans on WhatsApp" instead. To publish prices, add them inside the `.program-panel` blocks in `demo/programs.html`.

**Address / hours / Instagram**: search `#visit` in `demo/visit.html`. The opening soon page has its own address and Instagram link in `index.html`.

**Quiz questions, answers and result copy**: `assets/js/main.js`, in the `QUESTIONS` and `TRACKS` objects near the top.

**Photos**: replace files in `assets/img/` keeping the same names, or update the `src` attributes:
- `racks.jpg`: hero (landscape)
- `studio-wide.jpg`, `rack-detail.jpg`: team cards and gallery
- `coaching.jpg`: gallery

**Founder credentials**: the ACE and Prehab 121 certifications are listed from public profiles; please confirm wording with the team before publishing.

## Notes

- Typography: Anton (display) and Inter (body) from Google Fonts, with system fallbacks.
- The brand palette lives at the top of `style.css` (`--amber`, `--ink`, `--paper`).
- Reveal animations, counters and smooth scrolling respect `prefers-reduced-motion`.
- Content is visible without JavaScript (a `<noscript>` fallback is included), but the quiz and form need JS.
- SEO: descriptive title/description, Open Graph tags, LocalBusiness JSON-LD, sitemap and robots file.

## Content sources

Copy is adapted from the PATH Fitness and Rehab brochure and business proposal, plus the public listing details for Thondayad, Kozhikode.
