import {
  isHandoverDoc,
  metaQueries,
  newIdempotencyKey,
  STUDENT_DOC_LABEL,
  STUDENT_DOC_PAPER,
  STUDENT_DOC_TYPES,
  STUDENT_HANDOVER_DOC_TYPES,
  STUDENT_PRINTED_DOC_TYPES,
  studentDocsApi,
  studentDocsQueries,
  studentsQueries,
  type StudentDocIssued,
  type StudentDocType,
} from "@mtb/api";
import { formatCount, formatDate, formatDateTime, formatSession, pakistanDate } from "@mtb/domain";
import { useStudentSearch } from "../useStudentSearch";
import {
  AnimatedNumber,
  Banner,
  Button,
  buttonClassName,
  Combobox,
  ConfirmDialog,
  cx,
  DataTable,
  DatePicker,
  EmptyState,
  Icon,
  Input,
  KeyValue,
  Modal,
  Pagination,
  Panel,
  Segmented,
  Select,
  SidePanel,
  Skeleton,
  StatCard,
  StatusBadge,
  Timeline,
  useToast,
  type Column,
  type IconName,
} from "@mtb/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { z } from "zod";
import { Page, PageHeader, RequirePermission, RequireSingleCampus } from "../../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../../app/session";
import { apiMessage, classShortOf, fieldError, isBoardClass, LoadError, stagger, StudentsSubNav, today } from "../shared";
import { AdmissionFormsPanel, AdmissionSlipsPanel, LettersPanel } from "./BatchPanels";
import { CollectionSheetPanel } from "./CollectionSheetPanel";
import { DOC_SHORT, IssueDocumentPanel } from "./IssueDocumentPanel";
import { IdCardOutput } from "./IdCardOutput";
import { PrintSheet, printNow } from "./print";
import { DocumentView, docPaper, type DocInput } from "./templates";

const ICON: Record<StudentDocType, IconName> = {
  ID_CARD: "idCard",
  ADMISSION_SLIP: "file",
  LEAVING_CERT: "logout",
  CHARACTER_CERT: "award",
  DOB_CERT: "calendar",
  APPRECIATION_LETTER: "star",
  ROLL_NO_SLIP: "file",
  RESULT_CARD: "listChecks",
  BOARD_CERTIFICATE: "award",
};
/** Each document's colour on its tile in "Issue a document" (IdCards board); the board's documents share slate. */
const TONE: Record<StudentDocType, string> = {
  ID_CARD: "bg-brand-tint text-brand-ink",
  ADMISSION_SLIP: "bg-info-tint text-info-ink",
  LEAVING_CERT: "bg-warning-tint text-warning-ink",
  CHARACTER_CERT: "bg-slate-tint text-slate-ink",
  DOB_CERT: "bg-neutral-tint text-neutral-ink",
  APPRECIATION_LETTER: "bg-success-tint text-success-ink",
  ROLL_NO_SLIP: "bg-slate-tint text-slate-ink",
  RESULT_CARD: "bg-slate-tint text-slate-ink",
  BOARD_CERTIFICATE: "bg-slate-tint text-slate-ink",
};
const REPRINT_REASONS = ["Original lost by the family", "Extra copy requested", "Printer fault on the first copy", "Other"];

const returnSchema = (issuedOn: string) =>
  z.object({
    returnedOn: z
      .string({ error: "Choose the date the card was handed back." })
      .min(1, { error: "Choose the date the card was handed back." })
      .refine((v) => v <= today(), { error: "The date can't be in the future." })
      .refine((v) => v >= issuedOn, { error: `The card was issued on ${formatDate(issuedOn)}. Choose that day or later.` }),
  });

const asInput = (d: StudentDocIssued, copy?: number): DocInput => ({ type: d.type, serialNo: d.serialNo, issuedOn: d.issuedOn, issuedBy: d.issuedBy, details: d.details, snapshot: d.snapshot, copy: copy ?? d.prints.length, cancelled: d.status === "CANCELLED" });

/** One issued document: preview, print log, reprint with a reason, cancel. */
function DocumentPanel({ doc, open, onClose }: { doc: StudentDocIssued | null; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const canEdit = useCan("students.edit");
  const readOnly = useReadOnly();
  const [reprinting, setReprinting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [current, setCurrent] = useState<StudentDocIssued | null>(doc);
  const [returning, setReturning] = useState(false);
  const [returnedOn, setReturnedOn] = useState<string>(today());
  const [returnError, setReturnError] = useState("");
  useEffect(() => {
    setCurrent(doc);
    setReprinting(false);
    setCancelling(false);
    setReturning(false);
    setReturnedOn(today());
    setReturnError("");
    setReason("");
    setOther("");
  }, [doc]);
  const why = reason === "Other" ? other.trim() : reason;
  // Optional chaining, not `current!`: the compiler reads these ids while rendering (to memoise the callbacks), when no document is open yet.
  const reprint = useMutation({
    mutationFn: () => studentDocsApi.reprint(current?.id ?? "", why, newIdempotencyKey()),
    onSuccess: (d) => {
      setCurrent(d);
      setReprinting(false);
      void queryClient.invalidateQueries({ queryKey: studentDocsQueries.all() });
      toast({ title: `Reprint ${d.prints.length} of ${d.serialNo}`, message: "Logged with the reason. The copy says it is a reprint." });
      printNow();
    },
  });
  const cancel = useMutation({
    mutationFn: () => studentDocsApi.cancel(current?.id ?? "", why, newIdempotencyKey()),
    onSuccess: (d) => {
      setCurrent(d);
      setCancelling(false);
      void queryClient.invalidateQueries({ queryKey: studentDocsQueries.all() });
      void queryClient.invalidateQueries({ queryKey: studentsQueries.all() });
      toast({ title: `${d.serialNo} cancelled`, message: d.cancelledReason ?? "" });
    },
  });
  const markReturned = useMutation({
    mutationFn: () => studentDocsApi.markReturned(current?.id ?? "", returnedOn, newIdempotencyKey()),
    onSuccess: (d) => {
      setCurrent(d);
      setReturning(false);
      void queryClient.invalidateQueries({ queryKey: studentDocsQueries.all() });
      void queryClient.invalidateQueries({ queryKey: studentsQueries.all() });
      toast({ title: `${d.serialNo} marked returned`, message: `Handed back on ${formatDate(d.returnedOn ?? returnedOn)}. It shows in the register and the student's history.` });
    },
  });
  const confirmReturn = () => {
    const r = returnSchema(current?.issuedOn ?? today()).safeParse({ returnedOn });
    if (!r.success) {
      setReturnError(r.error.issues[0]?.message ?? "");
      return;
    }
    setReturnError("");
    markReturned.mutate();
  };
  if (!current) return null;
  const d = current;
  const editable = canEdit && !readOnly && d.status === "ISSUED";
  const returnable = editable && d.type === "ID_CARD" && !d.returnedOn;
  const handover = isHandoverDoc(d.type);
  if (handover)
    return (
      <SidePanel
        open={open}
        onClose={onClose}
        title={`${STUDENT_DOC_LABEL[d.type]}${d.details.part ? ` Part-${d.details.part}` : ""} · ${d.serialNo}`}
        description={`${d.studentName} · ${d.grNo} · ${d.classSection}`}
        footer={
          <>
            <Link to="/students/$grNo" params={{ grNo: d.grNo }} search={(prev: Record<string, unknown>) => ({ ...prev, tab: "documents" }) as never} className={buttonClassName({ variant: "secondary" })}>
              Student record
            </Link>
            {editable && (
              <Button variant="danger-quiet" icon="ban" onClick={() => setCancelling(true)}>
                Cancel entry
              </Button>
            )}
          </>
        }
      >
        <div className="grid gap-5">
          {d.status === "CANCELLED" && <Banner tone="warning" title="Cancelled">{d.cancelledReason}</Banner>}
          <KeyValue
            items={[
              ["Serial no.", <span className="mtb-mono">{d.serialNo}</span>],
              ["Document", `${STUDENT_DOC_LABEL[d.type]}${d.details.part ? ` Part-${d.details.part}` : ""}`],
              ["Handed over", formatDate(d.issuedOn)],
              ["Received by", d.details.receivedBy ?? "—"],
              ["Issued by", d.issuedBy],
            ]}
          />
          <p className="m-0 text-small text-ink-muted">Board documents are not printed by the school. This entry also fills the date on the collection sheet.</p>
        </div>
        <Modal
          open={cancelling}
          onClose={() => setCancelling(false)}
          title={`Cancel ${d.serialNo}?`}
          description="The entry stays in the register, marked cancelled. Record the hand-over again if it was entered wrongly."
          footer={
            <>
              <Button onClick={() => setCancelling(false)}>Back</Button>
              <Button variant="danger" icon="ban" disabled={!why} loading={cancel.isPending} onClick={() => cancel.mutate()}>
                Cancel entry
              </Button>
            </>
          }
        >
          <div className="grid gap-4">
            <Select label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} options={[{ value: "", label: "Choose…" }, "Recorded for the wrong student", "Date or name was wrong", "Not handed over after all", "Other"]} />
            {reason === "Other" && <Input label="Say why" required value={other} onChange={(e) => setOther(e.target.value)} />}
            {cancel.error && <Banner tone="danger">{apiMessage(cancel.error)}</Banner>}
          </div>
        </Modal>
      </SidePanel>
    );
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      wide
      title={`${STUDENT_DOC_LABEL[d.type]} · ${d.serialNo}`}
      description={`${d.studentName} · ${d.grNo} · ${d.classSection}`}
      footer={
        <>
          <Link to="/students/$grNo" params={{ grNo: d.grNo }} search={(prev: Record<string, unknown>) => ({ ...prev, tab: "documents" }) as never} className={buttonClassName({ variant: "secondary" })}>
            Student record
          </Link>
          {editable && (
            <Button variant="danger-quiet" icon="ban" onClick={() => setCancelling(true)}>
              Cancel document
            </Button>
          )}
          {returnable && (
            <Button icon="inbox" onClick={() => setReturning(true)}>
              Mark card returned
            </Button>
          )}
          {editable && !d.returnedOn && (
            <Button variant="primary" icon="printer" onClick={() => setReprinting(true)}>
              Reprint…
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-5">
        {d.status === "CANCELLED" && <Banner tone="warning" title="Cancelled">{d.cancelledReason}</Banner>}
        {d.returnedOn && (
          <Banner tone="neutral" title={`Card returned on ${formatDate(d.returnedOn)}`}>
            The card is back with the office{d.returnedBy ? ` (taken by ${d.returnedBy})` : ""}. Issue a new card if the student needs one again.
          </Banner>
        )}
        <KeyValue
          items={[
            ["Serial no.", <span className="mtb-mono">{d.serialNo}</span>],
            ["Issued", `${formatDate(d.issuedOn)} by ${d.issuedBy}`],
            ...(d.details.receivedBy ? ([["Collected by", d.details.receivedBy]] as Array<[string, string]>) : []),
            ...(d.type === "ID_CARD" ? ([["Returned", d.returnedOn ? `${formatDate(d.returnedOn)}${d.returnedBy ? ` · ${d.returnedBy}` : ""}` : "Not returned"]] as Array<[string, string]>) : []),
            ["Paper", STUDENT_DOC_PAPER[d.type]],
            ["Prints", `${d.prints.length} (${d.prints.length - 1} ${d.prints.length - 1 === 1 ? "reprint" : "reprints"})`],
          ]}
        />
        {d.type === "ID_CARD" ? (
          // The paper and the back are chosen here; printing stays with Reprint… below, which logs it with a reason.
          <IdCardOutput cards={[asInput(d)]} name={d.serialNo} zoom={0.62} actions={false} />
        ) : (
          <PrintSheet paper={docPaper(d.type)} label={`${STUDENT_DOC_LABEL[d.type]} ${d.serialNo}`} zoom={0.55}>
            <DocumentView d={asInput(d)} />
          </PrintSheet>
        )}
        <div className="grid gap-2">
          <span className="mtb-label">Print log</span>
          <Timeline label="Print log" items={[...d.prints].reverse().map((pr, i) => ({ id: `${pr.at}-${i}`, date: pakistanDate(pr.at), title: i === d.prints.length - 1 ? "Original printed" : `Reprint ${d.prints.length - i - 1}`, description: `${formatDateTime(pr.at)} · ${pr.by}${pr.reason ? ` · ${pr.reason}` : ""}`, icon: "printer", tone: i === d.prints.length - 1 ? "brand" : "neutral" }))} />
        </div>
      </div>
      <Modal
        open={reprinting || cancelling}
        onClose={() => {
          setReprinting(false);
          setCancelling(false);
        }}
        title={cancelling ? `Cancel ${d.serialNo}?` : `Reprint ${d.serialNo}`}
        description={cancelling ? "The serial number stays in the register, marked cancelled. Issue a new document if one is still needed." : "Every reprint is logged with a reason and the copy is marked as a reprint."}
        footer={
          <>
            <Button
              onClick={() => {
                setReprinting(false);
                setCancelling(false);
              }}
            >
              Back
            </Button>
            <Button variant={cancelling ? "danger" : "primary"} icon={cancelling ? "ban" : "printer"} disabled={!why} loading={reprint.isPending || cancel.isPending} onClick={() => (cancelling ? cancel.mutate() : reprint.mutate())}>
              {cancelling ? "Cancel document" : "Reprint and print"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Select label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} options={[{ value: "", label: "Choose…" }, ...(cancelling ? ["Card lost, a new one will be issued", "Issued by mistake", "Details were wrong", "Other"] : REPRINT_REASONS)]} />
          {reason === "Other" && <Input label="Say why" required value={other} onChange={(e) => setOther(e.target.value)} />}
          {(reprint.error || cancel.error) && <Banner tone="danger">{apiMessage(reprint.error ?? cancel.error)}</Banner>}
        </div>
      </Modal>
      <Modal
        open={returning}
        onClose={() => setReturning(false)}
        title={`Mark ${d.serialNo} returned`}
        description="Record the day the card was handed back to the office, for example when the student leaves."
        footer={
          <>
            <Button onClick={() => setReturning(false)}>Back</Button>
            <Button variant="primary" icon="check" loading={markReturned.isPending} onClick={confirmReturn}>
              Mark returned
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <DatePicker label="Returned on" required value={returnedOn || null} onValueChange={(v) => setReturnedOn(v ?? "")} today={today()} minDate={d.issuedOn} maxDate={today()} error={returnError || fieldError(markReturned.error, "returnedOn")} />
          {markReturned.error && !fieldError(markReturned.error, "returnedOn") && <Banner tone="danger">{apiMessage(markReturned.error)}</Banner>}
        </div>
      </Modal>
    </SidePanel>
  );
}

/**
 * ID cards for a whole class and section in one go (change request 03-Dec-2026, Module 03). Choose the class, then
 * the section: every enrolled student gets a card with its own serial number, and the set is printed or saved as a
 * print-ready PDF on the paper chosen (IdCardOutput). A class whose cards were issued earlier this session can be
 * printed again without new serial numbers; that is logged on each card with the reason, as a single reprint is.
 */
function ClassCardsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ctx = useCtx();
  const toast = useToast();
  const queryClient = useQueryClient();
  const classes = useQuery(metaQueries.classes(ctx.campus));
  const [cls, setCls] = useState("");
  const [section, setSection] = useState("");
  const cs = cls && section ? `${cls}-${section}` : "";
  const roster = useQuery({ ...studentDocsQueries.classRoster(ctx, cs), enabled: open && Boolean(cs) });
  const register = useQuery({ ...studentDocsQueries.register(ctx, "ID_CARD"), enabled: open && Boolean(cs) });
  const [confirming, setConfirming] = useState(false);
  const [issued, setIssued] = useState<StudentDocIssued[] | null>(null);
  /** The set on screen was issued earlier: printing it again is logged on every card, once. */
  const [again, setAgain] = useState(false);
  const [reason, setReason] = useState("Class set printed again");
  const [logged, setLogged] = useState(false);
  const [skipped, setSkipped] = useState<Array<{ name: string; reason: string }>>([]);
  const [key, setKey] = useState(newIdempotencyKey);
  const startOver = () => {
    setIssued(null);
    setAgain(false);
    setLogged(false);
    setReason("Class set printed again");
    setSkipped([]);
    setConfirming(false);
    setKey(newIdempotencyKey());
  };
  useEffect(() => {
    if (open) startOver();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const issue = useMutation({
    mutationFn: () => studentDocsApi.issue(ctx, { type: "ID_CARD", grNos: (roster.data ?? []).map((s) => s.grNo), details: {} }, key), // valid until the session's end at this campus (server default)
    onSuccess: (r) => {
      setConfirming(false);
      setIssued(r.issued);
      setSkipped(r.skipped);
      void queryClient.invalidateQueries({ queryKey: studentDocsQueries.all() });
      toast({ title: `${r.issued.length} ID cards issued for ${cs}`, message: r.skipped.length ? `${r.skipped.length} skipped. Printing now.` : "Printing now. Change the paper or download the PDF under the preview." });
      printNow();
    },
  });
  const classInfo = (classes.data ?? []).find((c) => c.short === cls);
  // Cards of this section's students that are in force: issued this session, not cancelled, not handed back.
  const held = (() => {
    const byGr = new Map<string, StudentDocIssued>();
    for (const d of register.data?.items ?? []) if (d.type === "ID_CARD" && d.status === "ISSUED" && !d.returnedOn && !byGr.has(d.grNo)) byGr.set(d.grNo, d);
    return (roster.data ?? []).flatMap((s) => (byGr.has(s.grNo) ? [byGr.get(s.grNo)!] : []));
  })();
  const students = roster.data?.length ?? 0;
  const preview: DocInput[] = issued
    ? issued.map((d) => asInput(d, 1))
    : (roster.data ?? []).map((s) => ({ type: "ID_CARD" as const, serialNo: "Assigned on issue", issuedOn: today(), details: {}, snapshot: s }));
  const logReprints = async () => {
    if (!again || logged || !issued) return;
    const why = reason.trim();
    if (why.length < 3) throw new Error("Say why the cards are printed again; it is kept in each card's print log.");
    for (const d of issued) await studentDocsApi.reprint(d.id, why, newIdempotencyKey());
    setLogged(true);
    void queryClient.invalidateQueries({ queryKey: studentDocsQueries.all() });
  };
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      wide
      title={issued ? `${issued.length} ID ${issued.length === 1 ? "card" : "cards"} ${again ? `of ${cs}` : "issued"}` : "ID cards for a class"}
      description={issued && again ? "Issued earlier this session. Printing them again gives no new serial numbers." : "Every student of the class and section at once. Each card gets its own serial number in the register."}
      footer={
        issued ? (
          <>
            <Button onClick={startOver}>Another class</Button>
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={!students} onClick={() => setConfirming(true)}>
              Issue {formatCount(students)} cards and print
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-[18px]">
        {!issued && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Class"
              value={cls}
              onChange={(e) => {
                setCls(e.target.value);
                setSection("");
              }}
              options={[{ value: "", label: "Choose…" }, ...(classes.data ?? []).map((c) => ({ value: c.short, label: c.name }))]}
            />
            <Select
              label="Section"
              value={section}
              disabled={!classInfo}
              onChange={(e) => setSection(e.target.value)}
              options={[{ value: "", label: classInfo ? "Choose…" : "Choose the class first" }, ...(classInfo?.sections ?? []).map((x) => ({ value: x, label: `${cls}-${x}` }))]}
            />
          </div>
        )}
        {skipped.length > 0 && (
          <Banner tone="warning" title={`${skipped.length} not issued`}>
            {skipped.map((s) => `${s.name}: ${s.reason}`).join(" ")}
          </Banner>
        )}
        {roster.isError && <LoadError what="class list" error={roster.error} onRetry={() => void roster.refetch()} />}
        {cs && roster.isLoading && <Skeleton height={320} />}
        {cs && roster.data?.length === 0 && <EmptyState icon="students" title="No students" description={`Nobody is enrolled in ${cs}.`} />}
        {!issued && students > 0 && held.length > 0 && (
          <Banner
            tone="info"
            className="mtb-idclass-held"
            actions={
              <Button
                size="sm"
                onClick={() => {
                  setIssued(held);
                  setAgain(true);
                }}
              >
                Print these cards
              </Button>
            }
          >
            <p className="mtb-idclass-held-title">{`${formatCount(held.length)} of ${formatCount(students)} students of ${cs} already hold a card issued this session`}</p>
            <p className="m-0 mt-0.5">Print them again, or save them as a PDF, with the same serial numbers. Issuing new cards cancels and replaces these.</p>
          </Banner>
        )}
        {issued && again && (
          <Input
            label="Reason for printing again"
            required
            disabled={logged}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            help={logged ? "Logged on every card. Print or download as often as needed now." : "Kept in each card's print log when you print or download."}
          />
        )}
        {preview.length > 0 && <IdCardOutput cards={preview} name={cs} draft={!issued} {...(again ? { beforeOutput: logReprints } : {})} />}
      </div>
      <ConfirmDialog
        open={confirming}
        onClose={() => {
          setConfirming(false);
          issue.reset();
        }}
        onConfirm={() => issue.mutate()}
        icon="idCard"
        title={`Issue ${students} ID cards for ${cs}?`}
        message="Each student gets a new serial number. Any card already issued this session is cancelled and replaced, and the register records it."
        details={[
          ["Class and section", cs],
          ["Cards", String(students)],
          ...(held.length ? ([["Cards replaced", String(held.length)]] as Array<[string, string]>) : []),
          ["Valid until", "The last day of the session at this campus"],
        ]}
        confirmLabel="Issue and print"
        loading={issue.isPending}
        loadingLabel="Issuing…"
        error={issue.error ? apiMessage(issue.error) : undefined}
      />
    </SidePanel>
  );
}

export function DocumentsPage({ type, setType }: { type: StudentDocType | ""; setType: (t: StudentDocType | "") => void }) {
  const ctx = useCtx();
  const canEdit = useCan("students.edit");
  const readOnly = useReadOnly();
  // The previous tab's rows stay up while another document type loads, rather than dropping to skeletons (audit, 07-Dec-2026).
  const register = useQuery({ ...studentDocsQueries.register(ctx, type), placeholderData: keepPreviousData });
  const classes = useQuery(metaQueries.classes(ctx.campus));
  const [q, setQ] = useState("");
  // GET /documents has no paging: the session's whole register arrives, so the table shows 25 rows a page (audit, 07-Dec-2026).
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [q, type, ctx.campus, ctx.session]);
  const [open, setOpen] = useState<StudentDocIssued | null>(null);
  const [picking, setPicking] = useState<StudentDocType | null>(null);
  const [grNo, setGrNo] = useState("");
  const roster = useStudentSearch(ctx, { status: "" }, ctx.campus !== "ALL" && picking !== null);
  const [issuing, setIssuing] = useState<{ grNo: string; type: StudentDocType } | null>(null);
  const [classCards, setClassCards] = useState(false);
  const [collection, setCollection] = useState(false);
  const [slips, setSlips] = useState(false);
  const [forms, setForms] = useState(false);
  const [letters, setLetters] = useState(false);
  const r = register.data;
  // A failed load ends the figures' skeletons; the banner above them offers Try again.
  const statsLoading = !r && !register.isError;
  const none = register.isError && !r ? "—" : undefined;
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (r?.items ?? []).filter((d) => !n || d.studentName.toLowerCase().includes(n) || d.grNo.toLowerCase().includes(n) || d.serialNo.toLowerCase().includes(n));
  }, [r, q]);
  const editable = canEdit && !readOnly;
  const studentOptions = roster.students.map((s) => ({ value: s.grNo, label: s.name, hint: `${s.grNo} · ${s.classSection}`, keywords: [s.grNo, s.father], classSection: s.classSection }));

  // Columns, widths and badges as on the IdCards board: the document by its short name, the hand-over's receiver on
  // the same line as the issuer, a board document's 0 prints, the status as a pill in its own colour.
  const columns: Array<Column<StudentDocIssued>> = [
    { key: "serialNo", header: "Serial no.", width: 150, render: (d) => <span className="mtb-mono">{d.serialNo}</span> },
    { key: "type", header: "Document", width: 150, render: (d) => DOC_SHORT[d.type] },
    {
      key: "studentName",
      header: "Student",
      minWidth: 220,
      render: (d) => (
        <span className="grid">
          <span className="mtb-cell-primary">{d.studentName}</span>
          <span className="mtb-cell-secondary">
            <span className="mtb-mono">{d.grNo}</span> · <span className="whitespace-nowrap">{d.classSection}</span>
          </span>
        </span>
      ),
    },
    { key: "issuedOn", header: "Issued", width: 120, render: (d) => <span className="tabular-nums">{formatDate(d.issuedOn)}</span> },
    {
      key: "issuedBy",
      header: "By",
      minWidth: 140,
      render: (d) => (isHandoverDoc(d.type) && d.details.receivedBy ? `${d.issuedBy} · to ${d.details.receivedBy}` : d.issuedBy),
    },
    // A board document is handed over, never printed by the school: none of its copies came off the printer.
    { key: "prints", header: "Prints", align: "right", width: 70, render: (d) => <span className="tabular-nums">{isHandoverDoc(d.type) ? 0 : d.prints.length}</span> },
    {
      key: "status",
      header: "Status",
      width: 150,
      render: (d) =>
        d.status === "CANCELLED" ? (
          <StatusBadge status="danger" dot={false}>
            Cancelled
          </StatusBadge>
        ) : isHandoverDoc(d.type) ? (
          <StatusBadge status="neutral" dot={false} className="mtb-docs-badge-slate">
            {d.details.part ? `Handed over · Part-${d.details.part}` : "Handed over"}
          </StatusBadge>
        ) : d.returnedOn ? (
          <StatusBadge status="neutral" dot={false}>{`Returned ${formatDate(d.returnedOn)}`}</StatusBadge>
        ) : d.prints.length > 1 ? (
          <StatusBadge status="info" dot={false}>
            Reprinted
          </StatusBadge>
        ) : (
          <StatusBadge status="success" dot={false}>
            Issued
          </StatusBadge>
        ),
    },
  ];
  // Board documents: only students of board-exam classes (Setup's boardExamPart; everyone while the server doesn't send it).
  const pickOptions = picking && isHandoverDoc(picking) ? studentOptions.filter((o) => isBoardClass(classes.data, classShortOf(o.classSection)) !== false) : studentOptions;
  const handedOver = r ? STUDENT_HANDOVER_DOC_TYPES.reduce((a, t) => a + r.counts[t], 0) : 0;
  const tile = (t: StudentDocType, i: number) => (
    <li key={t} className="mtb-slide-in" style={stagger(i)}>
      <button
        type="button"
        onClick={() => {
          setPicking(t);
          setGrNo("");
        }}
        className="mtb-doctile"
      >
        <span className={cx("mtb-doctile-icon", TONE[t])} aria-hidden="true">
          <Icon name={ICON[t]} size={20} />
        </span>
        <span className="mtb-doctile-name">{STUDENT_DOC_LABEL[t]}</span>
        <span className="mtb-doctile-paper">{STUDENT_DOC_PAPER[t]}</span>
      </button>
    </li>
  );

  return (
    <RequirePermission permission="students.view" page="ID cards and certificates">
      <Page>
        {/* Laid out as on the IdCards board: 16px between the header, the tabs, the tiles and the two panels. */}
        <div className="mtb-docs grid grid-cols-[minmax(0,1fr)] gap-4">
          <PageHeader
            title="ID cards & certificates"
            actions={
              ctx.campus !== "ALL" ? (
                <div className="mtb-docs-actions flex max-w-[760px] flex-wrap justify-end gap-2">
                  <Button onClick={() => setCollection(true)}>Collection sheet</Button>
                  <Button onClick={() => setForms(true)}>Admission forms for a class</Button>
                  {editable && <Button onClick={() => setSlips(true)}>Admission slips for new admissions</Button>}
                  {editable && <Button onClick={() => setLetters(true)}>Letters for a class</Button>}
                  {editable && (
                    <Button variant="primary" icon="idCard" onClick={() => setClassCards(true)}>
                      ID cards for a class
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          />
          <StudentsSubNav />
          {register.isError && <LoadError what="issue register" error={register.error} onRetry={() => void register.refetch()} />}
          {readOnly && <Banner tone="info">{`Session ${formatSession(ctx.session)} is closed. Its register can be viewed; new documents are issued in the current session.`}</Banner>}
          <div className="mtb-docs-stats grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
            <div className="mtb-rise" style={stagger(1)}>
              <StatCard
                label="Issued this session"
                icon="file"
                loading={statsLoading}
                value={r ? <AnimatedNumber value={Object.values(r.counts).reduce((a, n) => a + n, 0)} format={formatCount} /> : none}
                foot={handedOver ? `each with a serial number · ${formatCount(handedOver)} board ${handedOver === 1 ? "document" : "documents"} handed over` : "each with a serial number"}
              />
            </div>
            <div className="mtb-rise" style={stagger(2)}>
              <StatCard label="ID cards" icon="idCard" loading={statsLoading} value={r ? <AnimatedNumber value={r.counts.ID_CARD} format={formatCount} /> : none} foot="replacements cancel the old card" onClick={() => setType("ID_CARD")} />
            </div>
            <div className="mtb-rise" style={stagger(3)}>
              <StatCard label="Certificates" icon="award" loading={statsLoading} value={r ? <AnimatedNumber value={r.counts.LEAVING_CERT + r.counts.CHARACTER_CERT} format={formatCount} /> : none} foot={r ? `${formatCount(r.counts.LEAVING_CERT)} leaving · ${formatCount(r.counts.CHARACTER_CERT)} character` : undefined} />
            </div>
            <div className="mtb-rise" style={stagger(4)}>
              <StatCard label="Reprints" icon="printer" loading={statsLoading} value={r ? <AnimatedNumber value={r.reprints} format={formatCount} /> : none} foot="every copy logged with a reason" />
            </div>
          </div>

          {editable && (
            <Panel id="issue" rise={5} title="Issue a document" description="Choose the document, then the student. The live preview is exactly what prints.">
              <RequireSingleCampus action="document issue">
                <div className="mtb-doctiles-group grid gap-5" style={{ "--doc-cols": STUDENT_PRINTED_DOC_TYPES.length } as CSSProperties}>
                  <ul className="mtb-doctiles">{STUDENT_PRINTED_DOC_TYPES.map(tile)}</ul>
                  <div className="grid gap-3">
                    <span className="mtb-label">Board documents · hand over and log who received them</span>
                    <ul className="mtb-doctiles">{STUDENT_HANDOVER_DOC_TYPES.map((t, i) => tile(t, i + STUDENT_PRINTED_DOC_TYPES.length))}</ul>
                  </div>
                </div>
              </RequireSingleCampus>
            </Panel>
          )}

          <Panel id="register" rise={6} title="Issue register" flush>
            <DataTable
              caption="Issue register"
              columns={columns}
              rows={rows.slice((page - 1) * 25, page * 25)}
              loading={register.isLoading}
              onRowClick={setOpen}
              rowClassName={(d) => (d.status === "CANCELLED" ? "is-muted" : undefined)}
              empty={
                // A failed load is not "nothing issued"; Try again is on the banner above the figures (audit, 07-Dec-2026).
                register.isError ? (
                  <EmptyState icon="file" title="The issue register couldn't be loaded" description="Use Try again at the top of the page." />
                ) : q.trim() && r?.items.length ? (
                  <EmptyState icon="search" title="Nothing matches the search" description="Check the spelling, or search by G.R. or serial number." />
                ) : (
                  <EmptyState icon="file" title="Nothing issued yet" description="ID cards, admission slips, certificates and letters appear here with their serial numbers once issued." />
                )
              }
              pagination={rows.length > 25 ? <Pagination page={page} pageSize={25} total={rows.length} onPageChange={setPage} /> : undefined}
              toolbar={
                <div className="flex w-full flex-wrap items-end justify-between gap-3">
                  <Segmented aria-label="Document" className="flex-wrap" value={type} onChange={(v) => setType(v as StudentDocType | "")} options={[{ value: "", label: "All" }, ...STUDENT_DOC_TYPES.map((t) => ({ value: t, label: `${DOC_SHORT[t]}${r ? ` · ${formatCount(r.counts[t])}` : ""}` }))]} />
                  <div className="w-[300px] max-w-full">
                    <Input label="Search" icon="search" placeholder="Student, G.R. or serial number" value={q} onChange={(e) => setQ(e.target.value)} />
                  </div>
                </div>
              }
            />
          </Panel>

          <Modal
            open={picking !== null}
            onClose={() => setPicking(null)}
            title={picking ? STUDENT_DOC_LABEL[picking] : ""}
            description="Choose the student"
            footer={
              <>
                <Button onClick={() => setPicking(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  disabled={!grNo}
                  onClick={() => {
                    setIssuing({ grNo, type: picking! });
                    setPicking(null);
                  }}
                >
                  Continue
                </Button>
              </>
            }
          >
            <Combobox
              label="Student"
              required
              options={pickOptions}
              value={grNo || null}
              onValueChange={(v) => {
                roster.remember(v);
                setGrNo(v);
              }}
              onSearchChange={roster.onSearchChange}
              placeholder="Search by name or G.R. number" emptyText={picking && isHandoverDoc(picking) ? "No Class 9 or 10 student matches." : "No student matches."} />
          </Modal>

          <DocumentPanel doc={open} open={open !== null} onClose={() => setOpen(null)} />
          <IssueDocumentPanel open={issuing !== null} onClose={() => setIssuing(null)} grNo={issuing?.grNo ?? ""} {...(issuing ? { initialType: issuing.type } : {})} />
          <ClassCardsPanel open={classCards} onClose={() => setClassCards(false)} />
          <CollectionSheetPanel open={collection} onClose={() => setCollection(false)} />
          <AdmissionSlipsPanel open={slips} onClose={() => setSlips(false)} />
          <AdmissionFormsPanel open={forms} onClose={() => setForms(false)} />
          <LettersPanel open={letters} onClose={() => setLetters(false)} />
        </div>
      </Page>
    </RequirePermission>
  );
}
