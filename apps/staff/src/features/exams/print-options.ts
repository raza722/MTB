import type { ExamsGender } from "@mtb/api";
import type { AwardCols, MasterWho } from "./print/docs";
import type { ExamPaper } from "./print/PrintSheet";

/*
 * The exam print centre's documents and address options, in their own small file: the route checks ?doc= against this
 * list before the page loads, and importing it from ExamPrint pulled every print document into the file every user
 * downloads at sign-in (audit, 07-Dec-2026). Type-only imports above add no code.
 */

export type ExamDoc = "card" | "master" | "positions" | "award" | "envelopes" | "slips" | "datesheet" | "failed" | "teachers" | "subjects" | "absent" | "hifz";

export interface ExamPrintSearch {
  doc?: ExamDoc;
  section?: string;
  /** Group (stream) filter for the master sheet, position and failed lists. */
  group?: string;
  /** A subject id; "ALL" prints every subject (award list). */
  subject?: string;
  student?: string;
  urdu?: boolean;
  /** half: two result cards a page. pair: two copies of the award list side by side. */
  layout?: "half" | "pair";
  top?: number;
  /** Boys or girls only. */
  gender?: ExamsGender;
  /** Positions worked out among the boys (or girls) listed only. */
  rerank?: boolean;
  /** Position list: top N of each section, under section headings. */
  perSection?: boolean;
  /** Award list columns. */
  cols?: AwardCols;
  /** Monthly award sheet: number of date columns. */
  dates?: number;
  /** Award list: leave date, subject and maximum marks blank. */
  blank?: boolean;
  /** Master sheet: guardian's mobile column. */
  contact?: boolean;
  /** Master sheet: re-sit (supply) holders or failed students only. */
  who?: MasterWho;
  /** Master sheet: highest % first. */
  order?: "position";
  /** Hifz sheet: print the marks entered so far. */
  filled?: boolean;
}

export const EXAM_DOCS: Array<{ id: ExamDoc; label: string; detail: string; paper: ExamPaper; results: boolean }> = [
  { id: "card", label: "Result cards", detail: "Result intimation sheet: one student or a whole section, one a page or two side by side. English or English with Urdu headings.", paper: "A4", results: true },
  { id: "master", label: "Master sheet", detail: "Every student × subject with total, %, grade, position, failed subjects and subject averages. Also the supply holder sheet. A4 landscape.", paper: "A4L", results: true },
  { id: "positions", label: "Position list", detail: "Top 3, 5, 10, 20 or everyone, for the class or the top of each section.", paper: "A4", results: true },
  { id: "failed", label: "Re-sit and failed list", detail: "Students below the pass rules by section, with marks, grade and the subjects to re-sit.", paper: "A4", results: true },
  { id: "subjects", label: "Subject performance", detail: "Highest, lowest, absent, average, failures and pass % per subject, with grade counts. A4 landscape.", paper: "A4L", results: true },
  { id: "teachers", label: "Subject teacher report", detail: "Average and pass rate of each teacher's papers.", paper: "A4", results: true },
  { id: "absent", label: "Absent report", detail: "Each paper's mark or A, absences and fine per student, one section a page. A4 landscape.", paper: "A4L", results: false },
  { id: "award", label: "Award list", detail: "Script marking list: one section or every section, one subject or every subject. Signature, subjective/objective or monthly columns.", paper: "A4", results: false },
  { id: "hifz", label: "Hifz marking sheet", detail: "Shoba-e-Hifz sheet: syllabus, Manzil and Dua parts with totals, position and grade. A4 landscape.", paper: "A4L", results: false },
  { id: "slips", label: "Roll number slips", detail: "Admit slips with the date sheet, three to a page.", paper: "A4", results: false },
  { id: "envelopes", label: "Envelope labels", detail: "Tags for the answer-script packets, twelve to a page. Every paper or the day's paper.", paper: "A4", results: false },
  { id: "datesheet", label: "Date sheet", detail: "For parents, in English or with Urdu headings.", paper: "A4", results: false },
];
