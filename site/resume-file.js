// Reads a resume file into plain text, in the browser. Nothing is uploaded: the file is read
// locally and the PDF/Word readers are served from this site (see vendor/README.md).
// The readers are loaded only when a file of that type is chosen.

export const MAX_BYTES = 10 * 1024 * 1024;
const VENDOR = new URL("./vendor/", import.meta.url);

let pdfjsPromise;
function loadPdfjs() {
  pdfjsPromise ||= import(new URL("pdf.min.mjs", VENDOR).href).then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", VENDOR).href;
    return pdfjs;
  });
  return pdfjsPromise;
}

let mammothPromise;
function loadMammoth() {
  mammothPromise ||= new Promise((resolve, reject) => {
    if (globalThis.mammoth) return resolve(globalThis.mammoth);
    const s = document.createElement("script");
    s.src = new URL("mammoth.browser.min.js", VENDOR).href;
    s.onload = () => (globalThis.mammoth ? resolve(globalThis.mammoth) : reject(new Error("The Word reader didn't load.")));
    s.onerror = () => reject(new Error("The Word reader didn't load."));
    document.head.appendChild(s);
  });
  return mammothPromise;
}

/** PDF text, keeping line breaks (items on a new y position start a new line). */
async function readPdf(buffer) {
  const pdfjs = await loadPdfjs();
  // In pdf.js 6 the loading task owns the document's resources, so it is what gets destroyed.
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
  const lines = [];
  try {
    const pdf = await task.promise;
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      let line = "";
      let lastY = null;
      let lastEnd = null; // x where the previous piece of text ended
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const [scale, , , , x, y] = item.transform || [];
        if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line.trim()); line = ""; lastEnd = null; }
        // Pieces of one word (for example around an "fl" ligature) touch; words have a gap between them.
        const gap = lastEnd === null ? 0 : x - lastEnd;
        const space = line && !line.endsWith(" ") && !item.str.startsWith(" ") && gap > Math.abs(scale || 10) * 0.15;
        line += (space ? " " : "") + item.str;
        lastEnd = x + (item.width || 0);
        if (item.hasEOL) { lines.push(line.trim()); line = ""; lastY = null; lastEnd = null; continue; }
        lastY = y;
      }
      if (line.trim()) lines.push(line.trim());
    }
  } finally {
    await task.destroy();
  }
  // NFKC turns ligature characters ("ﬁ", "ﬂ") into plain letters.
  return lines.filter((l, i, a) => l || a[i - 1]).join("\n").normalize("NFKC");
}

async function readDocx(buffer) {
  const mammoth = await loadMammoth();
  const r = await mammoth.extractRawText({ arrayBuffer: buffer });
  return r.value;
}

/**
 * @param {File} file
 * @returns {Promise<string>} plain text
 * @throws Error with a message that can be shown to the visitor
 */
export async function readResumeFile(file) {
  if (!file) throw new Error("No file chosen.");
  if (file.size > MAX_BYTES) throw new Error("That file is over 10 MB. Try a smaller file, or paste the text instead.");
  const name = (file.name || "").toLowerCase();
  let text;
  try {
    if (name.endsWith(".pdf") || file.type === "application/pdf") text = await readPdf(await file.arrayBuffer());
    else if (name.endsWith(".docx")) text = await readDocx(await file.arrayBuffer());
    else if (/\.(txt|md|text)$/.test(name) || file.type.startsWith("text/")) text = await file.text();
    else throw new Error("unsupported");
  } catch (e) {
    if (e.message === "unsupported") throw new Error("Please choose a PDF, Word (.docx) or text file. For other formats, paste the text instead.");
    if (/password/i.test(e.message || e.name)) throw new Error("That PDF is password-protected. Remove the password, or paste the text instead.");
    throw new Error("We couldn't read that file. Try another format, or paste the text instead.", { cause: e });
  }
  if (text.replace(/\s/g, "").length < 50) {
    throw new Error("We found almost no text in that file. If it's a scanned image, paste the text instead.");
  }
  return text;
}
