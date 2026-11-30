// Students › a student › Documents › Files (user, 27-Nov-2026: "Add uploads"): the family's papers kept on the record
// as files: B-form, birth certificate, the previous school's result card or leaving certificate and the like. PDF, JPEG
// or PNG, 10 MB at most. Reading needs students.view, adding and removing students.edit; a removed file stays on the
// server and in the audit log.
import { ApiError, STUDENT_FILE_KINDS, studentFileUrl, studentsApi, studentsQueries, type StudentFile, type StudentFileKind } from "@mtb/api";
import { formatDateTime } from "@mtb/domain";
import { Banner, Button, DataTable, EmptyState, Input, Modal, Panel, Select, StatusBadge, Textarea, useToast } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png";

const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

export function StudentFilesPanel({ grNo, editable }: { grNo: string; editable: boolean }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const key = studentsQueries.files(grNo).queryKey;
  const files = useQuery(studentsQueries.files(grNo));
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<StudentFileKind | "">("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState<StudentFile | null>(null);
  const [reason, setReason] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  const fileError = !file ? "Choose a file." : file.size > MAX_BYTES ? "The file is larger than 10 MB. Scan it at a lower quality or split it." : !ACCEPT.split(",").includes(file.type) ? "Choose a PDF, JPEG or PNG file." : undefined;
  const errors = { kind: kind ? undefined : "Choose what the paper is.", title: title.trim().length >= 2 ? undefined : "Give the file a name.", file: fileError };
  const reset = () => {
    setAdding(false);
    setKind("");
    setTitle("");
    setFile(null);
    setTried(false);
  };

  const add = useMutation({
    mutationFn: () => studentsApi.addFile(grNo, { kind: kind as StudentFileKind, title: title.trim(), file: file! }),
    onSuccess: (list) => {
      queryClient.setQueryData(key, list);
      toast({ title: "File added", message: `${title.trim()} is on the student's record.`, tone: "success" });
      reset();
    },
  });
  const remove = useMutation({
    mutationFn: () => studentsApi.removeFile(grNo, removing!.id, reason.trim()),
    onSuccess: (list) => {
      queryClient.setQueryData(key, list);
      toast({ title: "File removed", message: `${removing?.title ?? "The file"} is no longer listed. It stays in the audit log.` });
      setRemoving(null);
      setReason("");
    },
  });

  const rows = files.data ?? [];
  return (
    <Panel
      id="student-files"
      title="Files"
      description="The family's papers kept on the record: B-form, birth certificate, previous result card and the like. PDF, JPEG or PNG, up to 10 MB."
      actions={
        editable ? (
          <Button size="sm" icon="upload" onClick={() => setAdding(true)}>
            Add a file
          </Button>
        ) : undefined
      }
    >
      {files.isError ? (
        <Banner tone="danger" title="The files could not be loaded.">
          {errText(files.error)}
        </Banner>
      ) : (
        <DataTable
          caption="Files"
          rows={rows}
          rowKey="id"
          loading={files.isLoading}
          empty={<EmptyState icon="file" title="No files yet" description={editable ? "Add the B-form, birth certificate or any paper the family hands in." : "No papers have been added to this record."} />}
          columns={[
            {
              key: "title",
              header: "File",
              render: (f) => (
                <span className="grid">
                  <a href={studentFileUrl(grNo, f.id)} target="_blank" rel="noreferrer" className="font-medium text-brand-ink underline-offset-2 hover:underline">
                    {f.title}
                  </a>
                  <span className="text-small text-ink-muted">
                    {f.fileName} · {sizeText(f.size)}
                  </span>
                </span>
              ),
            },
            { key: "kind", header: "Paper", width: 220, render: (f) => f.kindLabel },
            {
              key: "added",
              header: "Added",
              width: 220,
              render: (f) => (
                <span className="grid text-small">
                  <span className="tabular-nums">{formatDateTime(f.addedAt)}</span>
                  <span className="text-ink-muted">{f.fromOldSystem ? <StatusBadge status="neutral" dot={false}>Old system</StatusBadge> : f.addedBy}</span>
                </span>
              ),
            },
            {
              key: "actions",
              header: "",
              width: 170,
              align: "right",
              render: (f) => (
                <span className="flex justify-end gap-2">
                  <a href={studentFileUrl(grNo, f.id)} target="_blank" rel="noreferrer" className="text-small font-medium text-brand-ink underline-offset-2 hover:underline">
                    Open
                  </a>
                  {editable && (
                    <Button size="sm" variant="ghost" icon="trash" onClick={() => setRemoving(f)} aria-label={`Remove ${f.title}`}>
                      Remove
                    </Button>
                  )}
                </span>
              ),
            },
          ]}
        />
      )}

      <Modal
        open={adding}
        onClose={reset}
        title="Add a file"
        description="Scan or photograph the paper. A PDF keeps several pages in one file."
        footer={
          <>
            <Button onClick={reset}>Cancel</Button>
            <Button
              variant="primary"
              icon="upload"
              loading={add.isPending}
              loadingLabel="Adding…"
              onClick={() => {
                setTried(true);
                if (!errors.kind && !errors.title && !errors.file) add.mutate();
              }}
            >
              Add file
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Select
            label="What is it"
            required
            value={kind}
            error={tried ? errors.kind : undefined}
            onChange={(e) => {
              const k = e.target.value as StudentFileKind | "";
              setKind(k);
              // the name starts as the paper's name; the user may change it
              const label = STUDENT_FILE_KINDS.find((x) => x.value === k)?.label ?? "";
              if (!title.trim() || STUDENT_FILE_KINDS.some((x) => x.label === title)) setTitle(k === "OTHER" ? "" : label);
            }}
            options={[{ value: "", label: "Choose…" }, ...STUDENT_FILE_KINDS]}
          />
          <Input label="Name" required value={title} maxLength={120} error={tried ? errors.title : undefined} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid gap-1.5">
            <span className="mtb-label">File</span>
            <input
              ref={picker}
              type="file"
              accept={ACCEPT}
              className="mtb-sr-only"
              tabIndex={-1}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <span className="flex flex-wrap items-center gap-3">
              <Button size="sm" icon="file" onClick={() => picker.current?.click()}>
                {file ? "Choose another file" : "Choose a file"}
              </Button>
              <span className="text-small text-ink-muted">{file ? `${file.name} · ${sizeText(file.size)}` : "PDF, JPEG or PNG, up to 10 MB"}</span>
            </span>
            {tried && errors.file && <span className="text-small text-status-overdue-ink">{errors.file}</span>}
          </div>
          {add.error && <Banner tone="danger">{errText(add.error)}</Banner>}
        </div>
      </Modal>

      <Modal
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
          setReason("");
        }}
        title={`Remove ${removing?.title ?? "the file"}?`}
        description="It is taken off the student's record. The file stays on the server and the removal is in the audit log."
        footer={
          <>
            <Button
              onClick={() => {
                setRemoving(null);
                setReason("");
              }}
            >
              Back
            </Button>
            <Button variant="danger" icon="trash" disabled={reason.trim().length < 3} loading={remove.isPending} onClick={() => remove.mutate()}>
              Remove file
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Textarea label="Why" required rows={3} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="For example: wrong student, or a clearer copy was added." />
          {remove.error && <Banner tone="danger">{errText(remove.error)}</Banner>}
        </div>
      </Modal>
    </Panel>
  );
}
