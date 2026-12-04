/**
 * Data import (Requirements Revision #01, R3): Setup › Data import. Fill an Excel template, upload it, see every row
 * marked New / Update / Skip / Error with the reason, then import the good rows (or all rows or none). Each row is saved
 * by the module's own save step, so every rule of the module's screen applies. History keeps every file with a download
 * of the rows that did not go in.
 *
 * Kinds: warehouse items (+ opening stock), library books and copies, new staff, admission applications (new students).
 * Rights: data.import at the campus, plus the module's own right to add those records.
 */
import type { IsoDateTime } from "@mtb/domain";
import { queryOptions } from "@tanstack/react-query";
import { apiFetch } from "./client";
import { ctxKey, ctxQuery, type Ctx } from "./context";

export type ImportKindCode = "INV_ITEM" | "LIB_TITLE" | "HR_STAFF" | "ADM_APPLICATION";
export type ImportRowAction = "NEW" | "UPDATE" | "SKIP" | "ERROR";
export type ImportBatchStatus = "PREVIEW" | "IMPORTING" | "DONE" | "PARTIAL" | "FAILED" | "DISCARDED";
/** VALID: import the rows without problems, each on its own. ALL: all rows or none (one transaction). */
export type ImportMode = "VALID" | "ALL";

export const IMPORT_ACTION_LABEL: Record<ImportRowAction, string> = { NEW: "New", UPDATE: "Update", SKIP: "Skip", ERROR: "Error" };
export const IMPORT_STATUS_LABEL: Record<ImportBatchStatus, string> = {
  PREVIEW: "Checked, not imported",
  IMPORTING: "Importing",
  DONE: "Imported",
  PARTIAL: "Partly imported",
  FAILED: "Nothing imported",
  DISCARDED: "Closed",
};

export interface ImportColumn {
  key: string;
  header: string;
  required: boolean;
  note: string;
  values: string;
}

export interface ImportKind {
  kind: ImportKindCode;
  label: string;
  description: string;
  module: string;
  /** The module right needed besides data.import. */
  permission: string;
  sheet: string;
  canImport: boolean;
  columns: ImportColumn[];
}

/** A file for the browser to save (Excel bytes as base64). */
export interface ImportFile {
  fileName: string;
  mimeType: string;
  contentBase64: string;
}

export interface ImportBatch {
  id: string;
  campus: string;
  campusName: string;
  kind: ImportKindCode;
  kindLabel: string;
  fileName: string;
  sheetName: string | null;
  status: ImportBatchStatus;
  mode: ImportMode | null;
  note: string | null;
  createdAt: IsoDateTime;
  createdBy: string;
  importedAt: IsoDateTime | null;
  importedBy: string | null;
  totalRows: number;
  newRows: number;
  updateRows: number;
  skipRows: number;
  errorRows: number;
  /** Rows that look like a person already on record (ticked or not). */
  duplicateRows: number;
  importedRows: number;
  failedRows: number;
  rowVer: number;
}

export interface ImportRow {
  /** The row's number in the Excel sheet (the heading is row 1). */
  rowNo: number;
  /** The file's values by column key. */
  values: Record<string, string | null>;
  action: ImportRowAction;
  message: string | null;
  /** The column at fault (a column key). */
  column: string | null;
  likelyDuplicate: boolean;
  createAnyway: boolean;
  result: "IMPORTED" | "FAILED" | null;
  resultId: string | null;
  resultRef: string | null;
  resultMessage: string | null;
}

export interface ImportBatchDetail extends ImportBatch {
  columns: ImportColumn[];
  rows: ImportRow[];
  /** Notes about reading the file (columns not used, the example row left out). */
  notices: string[];
}

export interface ImportPreviewInput {
  kind: ImportKindCode;
  fileName: string;
  contentBase64: string;
  sheet?: string;
}

const j = encodeURIComponent;

export const dataImportApi = {
  kinds: (ctx: Ctx) => apiFetch<ImportKind[]>("/imports/kinds", { query: ctxQuery(ctx) }),
  template: (ctx: Ctx, kind: ImportKindCode) => apiFetch<ImportFile>(`/imports/kinds/${j(kind)}/template`, { query: ctxQuery(ctx) }),
  preview: (ctx: Ctx, body: ImportPreviewInput) => apiFetch<ImportBatchDetail>("/imports/preview", { method: "POST", body, query: ctxQuery(ctx) }),
  batches: (ctx: Ctx, kind?: ImportKindCode) => apiFetch<ImportBatch[]>("/imports/batches", { query: { ...ctxQuery(ctx), kind } }),
  batch: (ctx: Ctx, id: string) => apiFetch<ImportBatchDetail>(`/imports/batches/${j(id)}`, { query: ctxQuery(ctx) }),
  setCreateAnyway: (ctx: Ctx, id: string, rowNo: number, createAnyway: boolean) =>
    apiFetch<ImportBatchDetail>(`/imports/batches/${j(id)}/rows/${rowNo}`, { method: "PATCH", body: { createAnyway }, query: ctxQuery(ctx) }),
  commit: (ctx: Ctx, id: string, body: { mode: ImportMode; rowVer: number }, idempotencyKey: string) =>
    apiFetch<ImportBatchDetail>(`/imports/batches/${j(id)}/commit`, { method: "POST", body, query: ctxQuery(ctx), idempotencyKey }),
  discard: (ctx: Ctx, id: string) => apiFetch<ImportBatchDetail>(`/imports/batches/${j(id)}/discard`, { method: "POST", query: ctxQuery(ctx) }),
  failedRows: (ctx: Ctx, id: string) => apiFetch<ImportFile>(`/imports/batches/${j(id)}/failed`, { query: ctxQuery(ctx) }),
};

export const dataImportQueries = {
  kinds: (ctx: Ctx) => queryOptions({ queryKey: ["imports", ...ctxKey(ctx), "kinds"], queryFn: () => dataImportApi.kinds(ctx) }),
  batches: (ctx: Ctx) => queryOptions({ queryKey: ["imports", ...ctxKey(ctx), "batches"], queryFn: () => dataImportApi.batches(ctx) }),
  batch: (ctx: Ctx, id: string) => queryOptions({ queryKey: ["imports", ...ctxKey(ctx), "batch", id], queryFn: () => dataImportApi.batch(ctx, id) }),
};

/** Save an ImportFile in the browser. */
export function saveImportFile(file: ImportFile): void {
  const bytes = Uint8Array.from(atob(file.contentBase64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A File (from an input or a drop) as base64, for ImportPreviewInput.contentBase64. */
export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}
