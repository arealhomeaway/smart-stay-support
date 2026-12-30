import { inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";

/** Text drawn in the PDF (content streams inflated, hex strings decoded). */
export async function pdfText(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  let out = "";
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    const streams =
      contents && "asArray" in contents
        ? (contents as { asArray(): unknown[] }).asArray()
        : [contents];
    for (const ref of streams) {
      const stream = doc.context.lookup(ref as never) as { contents?: Uint8Array } | undefined;
      if (!stream?.contents) continue;
      let raw: Buffer;
      try {
        raw = inflateSync(stream.contents);
      } catch {
        raw = Buffer.from(stream.contents);
      }
      for (const m of raw.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
        out += Buffer.from(m[1]!, "hex").toString("latin1") + "\n";
    }
  }
  return out;
}
