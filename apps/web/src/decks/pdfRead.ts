import type { TextItem } from "pdfjs-dist/types/src/display/api";
import type { PdfText } from "./pdfCards";

export const PDF_LIMITS = { bytes: 40 * 1024 * 1024, pages: 200 } as const;

/** The text runs of every page. Runs in this browser: the file is never uploaded. Throws a readable Error. */
export async function readPdf(file: Blob): Promise<PdfText[][]> {
  if (file.size > PDF_LIMITS.bytes) throw new Error("That PDF is over 40 MB.");
  // Loaded only when someone picks a PDF: the library is larger than the rest of the page.
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    if (doc.numPages > PDF_LIMITS.pages) throw new Error(`That PDF has ${doc.numPages} pages; the most is ${PDF_LIMITS.pages}.`);
    const pages: PdfText[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push(
        items
          .filter((i): i is TextItem => "str" in i)
          .map((i) => ({ text: i.str, x: i.transform[4], y: i.transform[5], width: i.width, size: Math.hypot(i.transform[2], i.transform[3]) })),
      );
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
