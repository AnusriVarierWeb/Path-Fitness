# PATH Fitness and Rehab: website

A fast, dependency-free marketing site for **PATH Fitness and Rehab**, Thondayad, Calicut.
Built with plain HTML, CSS and JavaScript so it can be hosted anywhere and edited without a toolchain.

## What's in here

```
Path-Fitness/
├── index.html                 # all page content and sections
├── content/
│   ├── site-content.csv       # editable copy, one flat table (git-friendly)
│   └── site-content.xlsx      # the same copy, one tab per topic
├── tools/
│   ├── content.py             # export / build / check the content sheet
│   └── cms.py                 # small HTML offset helper
├── assets/
│   ├── css/style.css          # design system + responsive layout
│   ├── js/main.js             # nav, quiz, tabs, form, lightbox
│   ├── img/                   # facility photos
│   └── favicon.svg
├── robots.txt
├── sitemap.xml
└── README.md
```

## Preview locally

Any static server works. From this folder:

```bash
python3 -m http.server 4321
```

Then open <http://localhost:4321>.

Opening `index.html` directly in a browser also works.

## Deploy

**GitHub Pages**: free for public repositories. Push, then open **Settings > Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.

This repository is currently private. GitHub Free does not publish Pages from private repositories. Either make the repository public, or use a host that supports private repositories.

**Netlify / Vercel / Cloudflare Pages**: connect the repository. No build command and no output directory are needed. These work with a private repository on their free plans.

**Custom domain**: point `pathfitness.in` at your host. For GitHub Pages add a `CNAME` file containing `pathfitness.in`.

See [CMS-SETUP.md](CMS-SETUP.md) for the automatic publishing setup.

## What's interactive

| Feature | Where |
| --- | --- |
| 6-question PATH assessment → personalised starting track | `#assessment` |
| Sends quiz answers to WhatsApp as a pre-filled message | quiz result |
| Enquiry form → opens WhatsApp with details ready to send | `#visit` |
| One-on-one / mini-group program switcher | `#programs` |
| Photo lightbox | `#inside` |
| FAQ accordion | `#faq` |
| Scroll progress, sticky nav, reveal animations, counters | site-wide |
| Floating WhatsApp + mobile action bar | site-wide |

No data is stored or sent to a server. Every enquiry opens WhatsApp directly.

## Edit the copy with the spreadsheet

Nearly every piece of marketing text lives in **`content/site-content.xlsx`**. The workbook has one tab per topic, for example **Header & Hero**, **Services**, **Programs**, **FAQ** and **Visit & Form**. Each row is one piece of copy, tagged with a stable key.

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
python3 tools/content.py export  # rebuild the sheet from index.html
```

`export` overwrites the sheet, so use it only after changing the HTML structure, not after editing copy.

**Good to know**

- The keys live in `index.html` as `data-cms="..."` attributes. Do not rename or remove them.
- Some cells contain tags such as `<em>` or `<br>`. Leave those tags in place and edit the words around them.
- The sheet does not include links, images, the WhatsApp number, quiz questions or form logic.
- Python 3 is needed for `build`. The Excel file needs `openpyxl` (`pip3 install openpyxl`); without it, edit the CSV and everything still works.

## Edit from anywhere with Google Sheets

The recommended setup edits the site from a Google Sheet and publishes changes automatically:

```
Google Sheets  ->  GitHub Action  ->  index.html  ->  GitHub Pages / Netlify
```

You edit the sheet from any laptop or phone. A GitHub Action downloads it, rebuilds the HTML and pushes the change. Your host publishes the new commit. No Terminal work is needed after setup.

Full steps: **[CMS-SETUP.md](CMS-SETUP.md)**.

Short version:

1. Upload `content/site-content.xlsx` to Google Drive and open it with Google Sheets. If the file is missing, run `python3 tools/content.py export` first to rebuild it.
2. Share the sheet as **Anyone with the link > Viewer**.
3. Copy the sheet ID from its URL.
4. On GitHub, go to **Settings > Secrets and variables > Actions > Variables** and add `GOOGLE_SHEET_ID`.
5. Run **Actions > Update site content from Google Sheets > Run workflow**.

After that it checks every hour, and you can also trigger it by hand. The optional Apps Script trigger in [CMS-SETUP.md](CMS-SETUP.md) makes it update in about a minute.

The site stays static. The Action commits the rebuilt `index.html` and the CSV, and your host deploys the commit.

### Manual fallback

If you prefer to edit locally, or you are not on GitHub yet:

1. Open `content/site-content.xlsx` in Excel, Numbers or Google Sheets.
2. Choose a topic tab at the bottom.
3. Edit only the **text** column. Do not change the **key** column.
4. Save the file as `.xlsx` in the same place.
5. Run:

   ```bash
   python3 tools/content.py build
   git add content/site-content.csv index.html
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

**WhatsApp number**: `919633362328` (country code, no `+` or spaces) appears in `index.html` links and in `WHATSAPP` at the top of `assets/js/main.js`. Change both. The enquiry form and quiz result also use this number.

**Prices**: intentionally not published. All packages show "Get plans on WhatsApp" instead. To publish prices, add them inside the `.program-panel` blocks in `#programs`.

**Address / hours / Instagram**: search `#visit` in `index.html`.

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
