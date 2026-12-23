# Vendored libraries

Saved in the repo (not loaded from a CDN) so the page only talks to its own site, and so the code that reads resumes can't change under us.
Each was downloaded from the npm registry and checked against npm's published sha512 integrity.

| File | Package | Version | License | SHA-256 |
|---|---|---|---|---|
| `pdf.min.mjs` | pdfjs-dist (`build/pdf.min.mjs`) | 6.5.438 | Apache-2.0 ([LICENSE.pdfjs](LICENSE.pdfjs)) | `3a88402882cfa3e7e72c2c9b5149f52f0f88baf1c5b62aa11a41abdbc2072440` |
| `pdf.worker.min.mjs` | pdfjs-dist (`build/pdf.worker.min.mjs`) | 6.5.438 | Apache-2.0 ([LICENSE.pdfjs](LICENSE.pdfjs)) | `1e64c8240e54735ec5913b37acd5134747799cb8c6bb3777c70adbc01232d2aa` |
| `mammoth.browser.min.js` | mammoth | 1.13.1 | BSD-2-Clause ([LICENSE.mammoth](LICENSE.mammoth)) | `766d130ab1feed41391ca340ac880f04452688d435d696859b9e2f5c8bbbc10e` |

To update: download the new version from npm, check its integrity, replace the files, and update this table. `tests/vendor.test.mjs` checks these hashes.
