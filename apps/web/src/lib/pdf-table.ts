import type { jsPDF } from "jspdf";

/**
 * P306 R1 / R2: where the last table jspdf-autotable drew on `doc` ended (its y on the page it ended on), or undefined
 * when none was drawn. autoTable records it on the document as `lastAutoTable`, which neither jsPDF's nor
 * jspdf-autotable's typings declare (autotable types the document as `any`), so this one read (R1) holds the only cast
 * the exports need; R2 typed its parameter as a jsPDF.
 */
export function lastTableEnd(doc: jsPDF): number | undefined {
  return (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
}
