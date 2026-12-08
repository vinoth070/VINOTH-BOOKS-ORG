import type { Book } from '../../src/types/index.js';

function escapePdfText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function wrapLines(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.trim().split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= maxChars) {
        current = (current + ' ' + word).trim();
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Generates a valid, standalone PDF 1.4 archival digital edition for a purchased book
 * when an administrator has not uploaded a custom binary PDF/EPUB file.
 */
export function buildDigitalEditionPdf(book: Book, buyerName: string, orderNumber: string): Buffer {
  const titleLines = wrapLines(book.title, 44);
  const excerptLines = wrapLines(
    `${book.fullDescription}\n\n${book.sampleExcerpt}\n\n---\nLicensed digital edition issued to ${buyerName}\nOrder Reference: ${orderNumber}\nPublished by VINOTH BOOKS (${book.editionLabel})`,
    74
  );

  const ops: string[] = [];
  ops.push('BT');
  ops.push('/F2 10 Tf');
  ops.push('72 742 Td');
  ops.push(`(VINOTH BOOKS  |  ${escapePdfText(book.editionLabel)}  |  ARCHIVAL EDITION) Tj`);

  ops.push('/F1 24 Tf');
  ops.push('0 -36 Td');
  titleLines.forEach((line, idx) => {
    if (idx > 0) ops.push('0 -28 Td');
    ops.push(`(${escapePdfText(line)}) Tj`);
  });

  ops.push('/F2 13 Tf');
  ops.push('0 -26 Td');
  ops.push(`(By ${escapePdfText(book.author)}) Tj`);

  ops.push('/F2 10 Tf');
  ops.push('0 -18 Td');
  ops.push(
    `(${escapePdfText(
      `${book.language}  |  ${book.pages} pages  |  Published ${book.publicationDate}${
        book.isbn ? `  |  ISBN ${book.isbn}` : ''
      }`
    )}) Tj`
  );

  ops.push('/F1 11 Tf');
  ops.push('0 -34 Td');

  let yBudget = 550;
  for (const line of excerptLines) {
    if (yBudget < 64) break;
    ops.push('0 -15 Td');
    yBudget -= 15;
    if (line.length > 0) {
      ops.push(`(${escapePdfText(line)}) Tj`);
    }
  }
  ops.push('ET');

  const contentStream = ops.join('\n');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
