# PATH Fitness and Rehab: website

A fast, dependency-free marketing site for **PATH Fitness and Rehab**, Thondayad, Calicut.
The site is live at the repository root.
Built with plain HTML, CSS and JavaScript so it can be hosted anywhere and edited without a toolchain.

## What's in here

```
Path-Fitness/
├── index.html                 # home, managed by the Google Sheet CMS
├── why.html                   # why PATH, who it is for, vision
├── services.html              # services with interactive filters
├── programs.html              # one-on-one and mini group comparison
├── assessment.html            # the 60-second quiz
├── team.html                  # coaches, wider team and gallery
├── visit.html                 # address, form, map and FAQ
├── owner.html                 # owner membership board (not linked in the nav)
├── content/
│   ├── site-content.csv       # editable copy, one flat table (git-friendly)
│   └── site-content.xlsx      # the same copy, one tab per topic
├── tools/
│   ├── content.py             # export / build / check the content sheet
│   └── cms.py                 # small HTML offset helper
├── assets/
│   ├── css/
│   │   ├── style.css          # site design system + responsive layout
│   │   └── owner.css          # owner dashboard layout
│   ├── js/
│   │   ├── main.js            # site nav, quiz, tabs, form, lightbox
│   │   ├── owner.js           # owner board: live sheet, follow-ups, CSV
│   │   └── owner-config.js    # Cloudflare Worker URL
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

- <http://localhost:4321/> for the home page

The site has one page per topic:

- <http://localhost:4321/why.html>
- <http://localhost:4321/services.html>
- <http://localhost:4321/programs.html>
- <http://localhost:4321/assessment.html>
- <http://localhost:4321/team.html>
- <http://localhost:4321/visit.html>
- <http://localhost:4321/owner.html> for the owner membership board

Use the local server so page links and asset paths resolve like the live site.

## Deploy

The repository is public and GitHub Pages is enabled from `main` / root.

- Home: <https://anusrivarierweb.github.io/Path-Fitness/>
- Pages: add `why.html`, `services.html`, `programs.html`, `assessment.html`, `team.html` or `visit.html` to the same path.
- Owner board: <https://anusrivarierweb.github.io/Path-Fitness/owner.html>

Pages rebuilds after every push. See [CMS-SETUP.md](CMS-SETUP.md) for the automatic publishing setup.

The owner board's API runs separately on Cloudflare. See [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md). The static site stays on GitHub Pages; only the passcode and Google Sheets calls go through the Worker.

**Custom domain**: point `pathfitness.in` at GitHub Pages and add a `CNAME` file containing `pathfitness.in`. Then update the canonical and `og:url` tags in every page, plus `sitemap.xml` and `robots.txt`.

## What's interactive

The site is a set of linked pages, not one long scroll.

| Feature | Where |
| --- | --- |
| 6-question PATH assessment → personalised starting track | `assessment.html` |
| Sends quiz answers to WhatsApp as a pre-filled message | quiz result |
| Enquiry form → opens WhatsApp with details ready to send | `visit.html` |
| One-on-one / mini-group program switcher | `programs.html` |
| Service filters for strength, rehab, lifestyle and add-ons | `services.html` |
| Photo lightbox | `team.html` |
| FAQ accordion | `visit.html` |
| Membership board: add, edit, renew, follow-ups, CSV import/export | `owner.html` |
| Page transition, active nav, scroll progress, reveal animations, counters | all pages |
| Floating WhatsApp + mobile action bar | site-wide |

The marketing pages do not store or send data. Every enquiry opens WhatsApp directly. The owner board reads and writes the private Google Sheet through the Cloudflare Worker.

## Owner dashboard (membership board)

Open <https://anusrivarierweb.github.io/Path-Fitness/owner.html>, or `/owner.html` locally. The page is `noindex` and is not in the site navigation.

What it does:

- Reads the live member list from the Google Sheet.
- Shows totals, active, expiring soon, expired, follow-ups due and monthly fees.
- Filters by status, follow-up due date, search and sort.
- Add, edit, renew, delete and log a follow-up for each member.
- Open WhatsApp with a ready message for the member's situation: a renewal reminder when the membership is expiring, a win-back message when it has expired, a welcome message for members who joined in the last 14 days, and a trial or reconnection message where it fits.
- Active members show no follow-up action, so the board only prompts you when there is something to send.
- Export the board to CSV and import a CSV back. A partial CSV only overwrites the columns it contains.

The board has one mode: **Cloudflare**. It asks for the owner passcode, then reads and writes the Google Sheet through the Worker. There is no local sample data and no browser storage of member records.

**Connect the Google Sheet.** Follow [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md). In short: convert the workbook to a native Google Sheet, create a Google service account and share the sheet with it, deploy `cloudflare/worker.js` on Cloudflare, add the sheet ID, passcode and service account key as Worker secrets, then put the Worker URL in `assets/js/owner-config.js`.

Once connected, the passcode stays in the tab for the session. **Lock board** clears it. The Worker keeps the service account key and talks to Google, so no key is exposed in the browser. See [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md) for the full steps, security notes and troubleshooting.

**Where changes live.** Every change is written to the Google Sheet. Use **Export CSV** before big changes as a backup.

**Edit the member list.** Edit the Google Sheet directly or use the board. The sheet is the only member database. Do not commit member names, phone numbers or balances to this repository.

**Privacy.** The current site and files contain no real member data. The old local workbook and seed files have been removed. The live Google Sheet stays private and is only read after the owner passcode is entered.

## Edit the home page with the spreadsheet

Every editable piece of text on the home page lives in **`content/site-content.xlsx`**. The workbook has one tab per topic: **Header & Hero**, **Stats**, **Explore PATH**, **Final CTA & Footer** and **SEO**. Each row is one piece of copy, tagged with a stable key.

The CMS manages the home page only. The header, closing call to action and footer are shared by every page, so editing those rows updates the shared block everywhere it appears. The inner pages (why, services, programs, assessment, team and visit) are not in the sheet. Edit their HTML directly.

A `.csv` file cannot contain tabs. The matching `content/site-content.csv` is a single flat backup of the home page copy, useful for Git diffs and as a fallback.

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
python3 tools/content.py export  # rebuild the sheet from the home page
```

`export` overwrites the sheet, so use it only after changing the HTML structure, not after editing copy.

**Good to know**

- The keys live in `index.html` as `data-cms="..."` attributes, plus the shared header, call to action and footer blocks. Do not rename or remove them.
- Header, call to action and footer keys are shared by every page. Editing one of those rows changes the shared block on all pages.
- Some cells contain tags such as `<em>` or `<br>`. Leave those tags in place and edit the words around them.
- The sheet does not include links, images, the WhatsApp number, quiz questions or form logic.
- Python 3 is needed for `build`. The Excel file needs `openpyxl` (`pip3 install openpyxl`); without it, edit the CSV and everything still works.

## Edit from anywhere with Google Sheets

The recommended setup edits the site from a Google Sheet and publishes changes automatically:

```
Google Sheets  ->  GitHub Action  ->  site pages  ->  GitHub Pages / Netlify
```

You edit the sheet from any laptop or phone. A GitHub Action downloads it, rebuilds the home page and the shared blocks, and pushes the change. Your host publishes the new commit. No Terminal work is needed after setup.

Full steps: **[CMS-SETUP.md](CMS-SETUP.md)**.

Short version:

1. Upload `content/site-content.xlsx` to Google Drive and open it with Google Sheets. If the file is missing, run `python3 tools/content.py export` first to rebuild it.
2. Share the sheet as **Anyone with the link > Viewer**.
3. Copy the sheet ID from its URL.
4. On GitHub, go to **Settings > Secrets and variables > Actions > Variables** and add `GOOGLE_SHEET_ID`.
5. Run **Actions > Update site content from Google Sheets > Run workflow**.

After that it checks every 15 minutes, and you can also trigger it by hand. The optional Apps Script trigger in [CMS-SETUP.md](CMS-SETUP.md) makes it update in about a minute.

The site stays static. The Action commits the rebuilt pages and the CSV, and your host deploys the commit.

### Manual fallback

If you prefer to edit locally, or you are not on GitHub yet:

1. Open `content/site-content.xlsx` in Excel, Numbers or Google Sheets.
2. Choose a topic tab at the bottom.
3. Edit only the **text** column. Do not change the **key** column.
4. Save the file as `.xlsx` in the same place.
5. Run:

   ```bash
   python3 tools/content.py build
   git add -- '*.html' content/site-content.csv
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

**WhatsApp number**: `919633362328` (country code, no `+` or spaces) appears in every HTML page and in `WHATSAPP` at the top of `assets/js/main.js`. Change all of them. The enquiry form and quiz result also use this number.

**Prices**: intentionally not published. All packages show "Get plans on WhatsApp" instead. To publish prices, add them inside the `.program-panel` blocks in `programs.html`.

**Address / hours / Instagram**: search `#visit` in `visit.html`.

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
