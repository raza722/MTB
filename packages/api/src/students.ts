import type { AttendanceCode, IsoDate, IsoDateTime, Rupees } from "@mtb/domain";
import { queryOptions } from "@tanstack/react-query";
import type { AdmissionsStage } from "./admissions";
import { API_BASE, apiFetch } from "./client";
import { ctxKey, ctxQuery, type CampusCode, type Ctx } from "./context";
import { grCampus } from "./photos";

export type FeeStatusCode = "paid" | "unpaid" | "overdue" | "cancelled";
/**
 * Where a student stands now. Struck off is temporary and can be restored (continuous absence, unpaid dues);
 * expelled is a disciplinary decision; left covers withdrawals and transfers out of the school.
 */
export type EnrolmentStatusCode = "ACTIVE" | "LEFT" | "STRUCK_OFF" | "PASSED_OUT" | "EXPELLED";

export const ENROLMENT_STATUS_LABEL: Record<EnrolmentStatusCode, string> = {
  ACTIVE: "Enrolled",
  LEFT: "Left",
  STRUCK_OFF: "Struck off",
  PASSED_OUT: "Passed out",
  EXPELLED: "Expelled",
};

export interface StudentSummary {
  grNo: string;
  name: string;
  nameUr?: string;
  relation: "s/o" | "d/o";
  father: string;
  fatherCnic: string;
  gender: "F" | "M";
  campus: CampusCode;
  campusName: string;
  /** "7-B" */
  classSection: string;
  session: number;
  status: EnrolmentStatusCode;
  feeStatus: FeeStatusCode;
  /** Calculated from the ledger. */
  balance: Rupees;
  /** Group (stream) in classes with groups, e.g. "Science (Biology)". Sent on the student list. */
  stream?: string;
  /** Student list only: whether a photo file exists, so the list asks only for photos that are there (no 404s). */
  hasPhoto?: boolean;
}

/** Board (BISE) roll numbers: Part-I is the Class 9 board exam, Part-II the Class 10 board exam. */
export interface StudentBoardRollNo {
  partI?: string;
  partII?: string;
}

export interface Guardian {
  name: string;
  nameUr?: string;
  relation: string;
  cnic: string;
  mobile: string;
  address: string;
  occupation?: string;
}

export interface EnrolmentEvent {
  id: string;
  date: IsoDate;
  kind: "ADMITTED" | "PROMOTED" | "SECTION_CHANGE" | "TRANSFER_IN" | "LEFT" | "TRANSFER_OUT" | "STRUCK_OFF" | "RESTORED" | "EXPELLED" | "DETAINED" | "PASSED_OUT" | "ROLL_NO" | "NOTE";
  title: string;
  description?: string;
  /** Who recorded it (new events only). */
  by?: string;
}

/** One row of the class history: where the student sat, from when to when. */
export interface ClassHistoryRow {
  session: number;
  campus: CampusCode;
  campusName: string;
  classSection: string;
  rollNo?: number;
  from: IsoDate;
  /** Open while the student is still in this class. */
  to?: IsoDate;
  /** How the student got here: "Admitted", "Promoted", "Section change", "Transferred in". */
  reason: string;
  /** How the year ended: "Promoted", "Detained", "Passed out", "Left". */
  outcome?: string;
  /** Group (stream) in classes with groups, when chosen for this placement (promotion into Class 9 or 10). */
  stream?: string;
}

/** Set once next session's class is decided (promotion run). */
export interface NextSessionPlacement {
  session: number;
  classSection: string;
  outcome: "PROMOTE" | "DETAIN" | "LEFT" | "PASS_OUT";
  decidedOn: IsoDate;
  decidedBy: string;
  /** Group in next session's class, when that class has groups. */
  stream?: string;
}

/** The rest of the legacy admission form: identity, contact, parents' work and education, emergency contact. */
export interface StudentPersonalExtras {
  religion?: string;
  /** The old admission form's "Cast" (free text, up to 40 letters). */
  caste?: string;
  /** "None", or what the school should know. */
  disability?: string;
  identificationMark?: string;
  birthCertificateNo?: string;
  email?: string;
  homePhone?: string;
  city?: string;
  /** Where the family lives for now, when not at the home address. */
  tempAddress?: string;
  fatherQualification?: string;
  fatherOccupation?: string;
  motherQualification?: string;
  motherOccupation?: string;
  /** Someone other than the guardian to call in an emergency. */
  emergencyContact?: { name: string; mobile1: string; mobile2?: string };
  /** Lives in the school hostel. */
  hostel?: boolean;
  /** Who referred the family (a parent, a staff member, an advert). */
  admissionReference?: string;
}

/** A board exam or another earlier qualification on the student's record (prefills the character certificate). */
export interface StudentQualification {
  id: string;
  /** "SSC Part-I (Class 9) Annual 2026" */
  exam: string;
  /** "BISE Bahawalpur"; "" on migrated rows the old system kept without a board (spec 01_students C3). */
  board: string;
  /** null on migrated rows without a year (C3). */
  year: number | null;
  /** "" when the old system has none (C3). */
  rollNo: string;
  /** null on migrated rows without marks (C3). */
  obtained: number | null;
  total: number | null;
  /** "Science (Biology)" */
  group?: string;
  rowVer: number;
  updatedBy?: string;
  updatedAt?: IsoDateTime;
}

/** What the office enters. Every field is required, so correcting a migrated row means completing it (C3). */
export interface StudentQualificationInput {
  exam: string;
  board: string;
  year: number;
  rollNo: string;
  obtained: number;
  total: number;
  group?: string;
}

export interface StudentProfile extends StudentSummary, StudentPersonalExtras {
  /** null when the record has no date of birth (many migrated students; spec 01_students C1). */
  dob: IsoDate | null;
  admissionDate: IsoDate;
  rollNo: number;
  house?: string;
  guardian: Guardian;
  mother?: string;
  /** Family grouped by father's CNIC, across campuses (excluding this student). */
  siblings: StudentSummary[];
  enrolment: EnrolmentEvent[];
  leftOn?: IsoDate;
  /** Group for classes 9–10: "Science", "Computer Science". */
  stream?: string;
  religion?: string;
  bloodGroup?: string;
  /** Child's B-form (CNIC format), when the family gave it. */
  bForm?: string;
  /** Board roll numbers (Class 9 and 10). */
  boardRollNo?: StudentBoardRollNo;
  /** Board exams and other earlier qualifications (the legacy academic record), oldest first. */
  qualifications?: StudentQualification[];
  previousSchool?: string;
  /** "Class 1" */
  admittedInClass?: string;
  /** Family record this child belongs to, e.g. "FAM-1001". */
  familyId?: string;
  /** Class history per session, oldest first. */
  history?: ClassHistoryRow[];
  nextSession?: NextSessionPlacement;
  /** Why the student is no longer enrolled (status other than ACTIVE). */
  statusNote?: { on: IsoDate; reason: string; remarks?: string; by?: string };
  /** Number of documents issued (certificates, ID cards, slips). */
  documentsIssued?: number;
  /** Set when this record was merged into another one. */
  mergedInto?: string;
}

export interface StudentListQuery {
  q?: string;
  className?: string;
  section?: string;
  status?: EnrolmentStatusCode | "";
  feeStatus?: FeeStatusCode | "";
  gender?: "F" | "M" | "";
  /** Group (stream), e.g. "Science (Biology)". */
  stream?: string;
}

/** Extra columns for the downloaded student list (GET /students?detail=1). */
export interface StudentListDetail {
  /** null when not on record (C1). */
  dob: IsoDate | null;
  bForm?: string;
  previousSchool?: string;
  guardianMobile: string;
  address: string;
  boardRollNo?: StudentBoardRollNo;
}

/** One postal address label: who it is for and where it goes. */
export interface StudentAddressLabel {
  grNo: string;
  name: string;
  relation: "s/o" | "d/o";
  father: string;
  /** "Class 9" */
  className: string;
  section: string;
  classSection: string;
  /** Guardian the letter is addressed to. */
  guardian: string;
  address: string;
  mobile: string;
  campusName: string;
}

export interface StudentLabelsQuery {
  className?: string;
  section?: string;
  /** Exactly these students (ticked rows or one profile). */
  grNos?: string[];
}

export interface Family {
  fatherCnic: string;
  fatherName: string;
  members: StudentSummary[];
  /** Family record, e.g. "FAM-1001" (opens the Families page). */
  familyId?: string;
}

export interface StudentAttendance {
  month: string;
  days: Partial<Record<IsoDate, AttendanceCode>>;
  holidayNames: Partial<Record<IsoDate, string>>;
}

export interface DeclaredResult {
  examId: string;
  exam: string;
  session: number;
  declaredOn: IsoDate;
  obtained: number;
  total: number;
  percent: number;
  grade: string;
  position?: number;
  subjects: Array<{ subject: string; obtained: number | null; max: number; grade: string; absent?: boolean }>;
}

export interface SmsHistoryItem {
  id: string;
  sentAt: IsoDateTime;
  to: string;
  language: "en" | "ur";
  message: string;
  status: "queued" | "sent" | "delivered" | "failed" | "optedout";
}

/** An admission applicant found by the header search (name, application no., father's CNIC or mobile). */
export interface GlobalSearchApplicant {
  id: string;
  applicationNo: string;
  name: string;
  relation: string;
  father: string;
  classApplied: string;
  campusName: string;
  stage: AdmissionsStage;
}

export interface GlobalSearchResult {
  students: StudentSummary[];
  families: Family[];
  receipts: Array<{ receiptNo: string; studentName: string; grNo: string; total: Rupees; postedAt: IsoDateTime; status: "POSTED" | "CANCEL_PENDING" | "CANCELLED" }>;
  /** Applicants not yet admitted (only for users who can see Admissions). */
  applicants: GlobalSearchApplicant[];
}

/** Contact and identity fields the office may correct on a student's record. */
export interface StudentUpdate {
  nameUr?: string;
  mobile?: string;
  address?: string;
  mother?: string;
  occupation?: string;
  /** Changing it moves the child to that family. */
  fatherCnic?: string;
  bloodGroup?: string;
  religion?: string;
  /** Up to 40 letters; an empty string clears it. */
  caste?: string;
  bForm?: string;
  /** Board roll numbers; an empty string clears one. */
  boardRollNo?: StudentBoardRollNo;
  disability?: string;
  identificationMark?: string;
  birthCertificateNo?: string;
  email?: string;
  homePhone?: string;
  city?: string;
  tempAddress?: string;
  fatherQualification?: string;
  fatherOccupation?: string;
  motherQualification?: string;
  motherOccupation?: string;
  /** null removes the emergency contact. */
  emergencyContact?: { name: string; mobile1: string; mobile2?: string } | null;
  hostel?: boolean;
  admissionReference?: string;
}

/** Student strength for the Students page: headline figures and seats per class. */
export interface StudentStrength {
  enrolled: number;
  girls: number;
  boys: number;
  /** Joined MTB in this session's intake (admitted or readmitted into it), by any route: through Admissions or not, migrated included. Not "admitted through Admissions" (that is the admissions pipeline's ADMITTED count). */
  newThisSession: number;
  newThisWeek: number;
  /** Left, struck off or expelled in this session. */
  leftThisSession: number;
  struckOff: number;
  families: number;
  /** Families with children at more than one campus. */
  crossCampusFamilies: number;
  classes: Array<{ className: string; label: string; enrolled: number; seats: number; sections: Array<{ section: string; enrolled: number; seats: number; girls: number; boys: number }> }>;
  /** Records that may be the same child, waiting for review in Admissions. */
  duplicatesToReview: number;
}

/** What the photo endpoints answer after a change. `version` changes with every new picture; null when there is none. */
export interface StudentPhotoState {
  grNo: string;
  hasPhoto: boolean;
  version: number | null;
}

/** What a paper kept on the student's record is (Documents › Files). */
export type StudentFileKind = "B_FORM" | "BIRTH_CERT" | "PREV_RESULT" | "PREV_LEAVING" | "VACCINATION" | "MEDICAL" | "GUARDIAN_CNIC" | "ADMISSION_FORM" | "OTHER";

export const STUDENT_FILE_KINDS: Array<{ value: StudentFileKind; label: string }> = [
  { value: "B_FORM", label: "B-form (NADRA)" },
  { value: "BIRTH_CERT", label: "Birth certificate" },
  { value: "PREV_RESULT", label: "Previous result card" },
  { value: "PREV_LEAVING", label: "Previous school leaving certificate" },
  { value: "VACCINATION", label: "Vaccination card" },
  { value: "MEDICAL", label: "Medical / emergency form" },
  { value: "GUARDIAN_CNIC", label: "Guardian's CNIC" },
  { value: "ADMISSION_FORM", label: "Signed admission form" },
  { value: "OTHER", label: "Other" },
];

/** A paper of the student kept as a file: PDF, JPEG or PNG, 10 MB at most. `size` in bytes. */
export interface StudentFile {
  id: string;
  kind: StudentFileKind;
  kindLabel: string;
  title: string;
  fileName: string;
  contentType: "application/pdf" | "image/jpeg" | "image/png";
  size: number;
  addedAt: string;
  addedBy: string;
  fromOldSystem?: boolean;
}

/** The address a file is opened from (the browser shows PDFs and pictures; the sign-in cookie goes with it). */
export const studentFileUrl = (grNo: string, id: string) => `${API_BASE}/students/${encodeURIComponent(grNo)}/files/${encodeURIComponent(id)}?campus=${grCampus(grNo)}`;

export const studentsApi = {
  /** The student's files, newest first (students.view). */
  files: (grNo: string) => apiFetch<StudentFile[]>(`/students/${encodeURIComponent(grNo)}/files`, { query: { campus: grCampus(grNo) } }),
  /** Adds a file: the body is the file itself (PDF, JPEG or PNG, 10 MB at most). Needs students.edit. Answers the files. */
  addFile: (grNo: string, input: { kind: StudentFileKind; title: string; file: File }) =>
    apiFetch<StudentFile[]>(`/students/${encodeURIComponent(grNo)}/files`, { method: "POST", query: { campus: grCampus(grNo), kind: input.kind, title: input.title, fileName: input.file.name }, body: input.file }),
  /** Takes a file off the record with a reason (students.edit). The file stays on the server. Answers the files. */
  removeFile: (grNo: string, id: string, reason: string) =>
    apiFetch<StudentFile[]>(`/students/${encodeURIComponent(grNo)}/files/${encodeURIComponent(id)}/remove`, { method: "POST", query: { campus: grCampus(grNo) }, body: { reason } }),
  /**
   * Adds or replaces the student's photo: the body is the image itself (JPEG or PNG, 2 MB at most), sent to the same
   * address the photo is read from (photoUrl.student). Needs students.edit at the student's campus.
   */
  setPhoto: (grNo: string, photo: Blob) => apiFetch<StudentPhotoState>(`/students/${encodeURIComponent(grNo)}/photo`, { method: "PUT", query: { campus: grCampus(grNo) }, body: photo }),
  removePhoto: (grNo: string) => apiFetch<StudentPhotoState>(`/students/${encodeURIComponent(grNo)}/photo`, { method: "DELETE", query: { campus: grCampus(grNo) } }),
  list: (ctx: Ctx, q: StudentListQuery) => apiFetch<{ items: StudentSummary[]; total: number; family?: Family }>("/students", { query: { ...ctxQuery(ctx), ...q } }),
  get: (grNo: string) => apiFetch<StudentProfile>(`/students/${encodeURIComponent(grNo)}`),
  attendance: (grNo: string, month: string) => apiFetch<StudentAttendance>(`/students/${encodeURIComponent(grNo)}/attendance`, { query: { month } }),
  results: (grNo: string) => apiFetch<DeclaredResult[]>(`/students/${encodeURIComponent(grNo)}/results`),
  sms: (grNo: string) => apiFetch<SmsHistoryItem[]>(`/students/${encodeURIComponent(grNo)}/sms`),
  search: (ctx: Ctx, q: string) => apiFetch<GlobalSearchResult>("/search", { query: { ...ctxQuery(ctx), q } }),
  update: (grNo: string, body: StudentUpdate, idempotencyKey: string) => apiFetch<StudentProfile>(`/students/${encodeURIComponent(grNo)}`, { method: "PATCH", body, idempotencyKey }),
  /** Adds a board exam (or other earlier qualification) to the record. */
  addQualification: (grNo: string, body: StudentQualificationInput, idempotencyKey: string) =>
    apiFetch<StudentProfile>(`/students/${encodeURIComponent(grNo)}/qualifications`, { method: "POST", body, idempotencyKey }),
  /** Corrects one; 409 CONCURRENCY when someone else changed it since `rowVer`. */
  updateQualification: (grNo: string, id: string, body: StudentQualificationInput & { rowVer: number }, idempotencyKey: string) =>
    apiFetch<StudentProfile>(`/students/${encodeURIComponent(grNo)}/qualifications/${encodeURIComponent(id)}`, { method: "PUT", body, idempotencyKey }),
  strength: (ctx: Ctx) => apiFetch<StudentStrength>("/students/strength", { query: ctxQuery(ctx) }),
  /** The list with the register columns (date of birth, B-form, previous school, guardian mobile, address), for the download. */
  listDetail: (ctx: Ctx, q: StudentListQuery) => apiFetch<{ items: Array<StudentSummary & StudentListDetail>; total: number }>("/students", { query: { ...ctxQuery(ctx), ...q, detail: 1 } }),
  /** Postal address labels for a class, a section or chosen students. */
  labels: (ctx: Ctx, q: StudentLabelsQuery) =>
    apiFetch<StudentAddressLabel[]>("/students/labels", { query: { ...ctxQuery(ctx), className: q.className, section: q.section, grNos: q.grNos?.join(",") } }),
};

export const studentsQueries = {
  all: () => ["students"] as const,
  list: (ctx: Ctx, q: StudentListQuery) => queryOptions({ queryKey: ["students", ...ctxKey(ctx), "list", q], queryFn: () => studentsApi.list(ctx, q) }),
  profile: (grNo: string) => queryOptions({ queryKey: ["students", "profile", grNo], queryFn: () => studentsApi.get(grNo) }),
  files: (grNo: string) => queryOptions({ queryKey: ["students", "files", grNo], queryFn: () => studentsApi.files(grNo) }),
  attendance: (grNo: string, month: string) => queryOptions({ queryKey: ["students", "attendance", grNo, month], queryFn: () => studentsApi.attendance(grNo, month) }),
  results: (grNo: string) => queryOptions({ queryKey: ["students", "results", grNo], queryFn: () => studentsApi.results(grNo) }),
  sms: (grNo: string) => queryOptions({ queryKey: ["students", "sms", grNo], queryFn: () => studentsApi.sms(grNo) }),
  search: (ctx: Ctx, q: string) =>
    queryOptions({ queryKey: ["search", ...ctxKey(ctx), q], queryFn: () => studentsApi.search(ctx, q), enabled: q.trim().length >= 2, staleTime: 30_000 }),
  strength: (ctx: Ctx) => queryOptions({ queryKey: ["students", ...ctxKey(ctx), "strength"], queryFn: () => studentsApi.strength(ctx) }),
  labels: (ctx: Ctx, q: StudentLabelsQuery) => queryOptions({ queryKey: ["students", ...ctxKey(ctx), "labels", q], queryFn: () => studentsApi.labels(ctx, q) }),
};
