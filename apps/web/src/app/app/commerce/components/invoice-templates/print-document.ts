"use client";

import { escapeHtmlText } from "@/lib/safe-url";
import { sanitizeDocumentPrintHtml } from "@/lib/sanitize";

const PRINT_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src https: http: data: blob:; font-src https: data:;";

export function buildPrintHtml(innerHTML: string, title: string): string {
  const safeTitle = escapeHtmlText(title);
  const safeBody = sanitizeDocumentPrintHtml(innerHTML);
  return `<!DOCTYPE html>
<html>
  <head>
    <title>${safeTitle}</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="${PRINT_CSP}" />
    <style>
      *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        color: #111827;
        background: #ffffff;
        padding: 16px;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: 8px; text-align: left; }
      @media print {
        @page { margin: 0.5cm; size: A4; }
        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
    </style>
  </head>
  <body>${safeBody}</body>
</html>`;
}

export function printFromRef(ref: React.RefObject<HTMLElement | null>, docType: string, docNumber: string) {
  if (!ref.current) return;
  const title = `${docType} #${docNumber}`;
  const html = buildPrintHtml(ref.current.innerHTML, title);
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;
  printWindow.document.write(html);
  printWindow.document.close();
  setTimeout(() => {
    printWindow.print();
  }, 600);
}

export function printFromHtml(innerHTML: string, docType: string, docNumber: string) {
  const title = `${docType} #${docNumber}`;
  const html = buildPrintHtml(innerHTML, title);
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;
  printWindow.document.write(html);
  printWindow.document.close();
  setTimeout(() => {
    printWindow.print();
  }, 600);
}
