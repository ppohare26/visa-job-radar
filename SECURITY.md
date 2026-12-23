# Security policy

Visa Job Radar is a static site with no server, accounts or database. Visitors' resumes are read in their own browser and never uploaded; see [the privacy page](https://ppohare26.github.io/visa-job-radar/privacy.html).

## Reporting a vulnerability

Please report security problems **privately** through GitHub: on the repository's **Security** tab, choose **Report a vulnerability**. Don't open a public issue for a vulnerability. You'll get a reply as soon as possible, and a fix will be credited to you if you'd like.

Useful to include: what an attacker could do, the steps or a proof of concept, and the browser you used.

## What's in place

- **The page talks only to its own site.** A Content-Security-Policy allows scripts, styles, data and workers only from this site, with no inline code and no eval, so a resume can't be sent anywhere.
- **Job data is treated as untrusted.** The scanner drops postings without a real `https` link and caps every text field. The page escapes everything it shows and only links to `https` addresses. Tests feed hostile postings through the real page.
- **The PDF and Word readers** (pdf.js, mammoth) are kept in the repo at fixed versions and checked against SHA-256 hashes by the tests.
- **Workflows** run with read-only tokens by default, drop the token after checkout, use no secrets, and never run pull-request code with write access. Only the deploy job can publish to GitHub Pages, and only after the health check passes.

## Supported versions

Only the live site and the `main` branch are supported.
