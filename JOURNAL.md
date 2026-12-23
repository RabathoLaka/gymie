# Weekly Gymie Journal

The app opens its built-in guides immediately. It checks for a complete issue when opened, at most once per 15 minutes, or on **Check for updates**. A valid edition stays on the device for offline reading when storage permits. The initial `journal.json` contains an empty issue marker.

## Turn on publishing

1. Enable GitHub Pages from `main` at the root and allow GitHub Actions to write repository contents and Pages builds. Branch protection must permit the workflow's single-file update.
2. In the repository's **Settings → Secrets and variables → Actions**, add a **repository secret** named `GEMINI_API_KEY`. Use a dedicated [Gemini API key](https://ai.google.dev/gemini-api/docs/api-key) with appropriate usage limits. The optional Actions variable `GEMINI_MODEL` overrides [Gemini 3.1 Flash Lite](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite). Choose a model supporting structured output.
3. Run **Actions → Weekly Gymie Journal → Run workflow** on `main`. Check the commit, Pages build and deployed `journal.json`. Confirm all five topics show the published date. Scheduled runs target Sundays at 21:17 Johannesburg time. GitHub may delay scheduled jobs.

Only the date and a fixed editorial brief go to Gemini. The key stays in the generation step. Without it, publishing skips. A failed request or invalid response leaves the prior edition intact. Successful runs update only `journal.json` and [request a Pages build](https://docs.github.com/en/rest/pages/pages#request-a-github-pages-build), since [automated token pushes skip Pages builds](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Rerunning the workflow on the same date retries the build without generating a second edition.

Validation checks fields, length, duplicate copy, markup and selected risky claims. It cannot verify every fact. The blood group topic keeps a fixed [evidence summary](https://pubmed.ncbi.nlm.nih.gov/23697707/) alongside general meal planning examples. Disable the workflow to pause publication. To correct an issue, update the file with a later publication date so saved copies refresh.

Run `node --test scripts/journal.test.mjs` with Node 22 or later to check the publisher offline.
