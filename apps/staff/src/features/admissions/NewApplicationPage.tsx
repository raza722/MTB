import { admissionsApi, admissionsMatchLabel, admissionsQueries, ApiError, newIdempotencyKey, studentsQueries, type AdmissionsApplicant, type AdmissionsApplicationInput, photoUrl } from "@mtb/api";
import { formatCnic, formatDate, formatRs, isValidCnic, normalizeMobile } from "@mtb/domain";
import { Avatar, Banner, Button, buttonClassName, CnicInput, cx, DatePicker, EmptyState, Icon, Input, KeyValue, Modal, Panel, Radio, Select, Skeleton, StatusBadge, Stepper, Switch, Textarea, Urdu, useToast } from "@mtb/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { z } from "zod";
import { useDebouncedValue } from "../../app/debounce";
import { campusLabel } from "../../app/shell/campus";
import { Page, PageHeader, RequireSingleCampus } from "../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import { PrintSheet, printNow } from "../students/documents/print";
import { BlankAdmissionForm } from "../students/documents/templates";
import { apiMessage, fieldError } from "../students/shared";
import { ChildExtrasFields, childExtrasSchema, EMPTY_EXTRAS, extrasBody, FamilyExtrasFields, familyExtrasSchema, type ExtrasForm } from "./extras";
import { EMPTY_PREV, prevBody, prevErrors, prevLine, PreviousResultsFields, type PrevRow } from "./PreviousResults";
import { AdmissionsSubNav, feeOrDash, sittingWhen, sittingWhenWhere, today } from "./shared";
import { ApplicationForm, BlankApplicationForm, TestSlip, TestSlipSheet } from "./slips";
import "./new-application.css";

const CHILD_FIELDS = ["name", "dob", "classApplied", "bForm", "birthCertificateNo", "religion", "disability", "identificationMark"];
const FAMILY_FIELDS = ["father", "fatherCnic", "mobile", "address", "email", "homePhone", "city", "tempAddress", "emergencyName", "emergencyMobile1", "emergencyMobile2"];

const STEPS = ["Child", "Family", "Class, test and fee", "Review"];

type Form = AdmissionsApplicationInput;

const EMPTY: Form = { name: "", nameUr: "", gender: "F", dob: "", bForm: "", previousSchool: "", classApplied: "", father: "", fatherCnic: "", mother: "", mobile: "", address: "", feePaidNow: true };

const childSchema = z.object({
  name: z.string().trim().min(3, { error: "Enter the child's full name." }),
  dob: z.string().min(1, { error: "Enter the date of birth." }),
  classApplied: z.string().min(1, { error: "Choose the class applied for." }),
  bForm: z.string().refine((v) => !v || isValidCnic(v), { error: "A B-form number has 13 digits." }),
});
// Father's name and CNIC are both required (change request, 03-Dec-2026): the form does not go on without them.
const familySchema = z.object({
  father: z.string().trim().min(3, { error: "Enter the father's name." }),
  fatherCnic: z
    .string()
    .min(1, { error: "Enter the father's CNIC: 13 digits, e.g. 36302-4567890-1." })
    .refine((v) => isValidCnic(v), { error: "A CNIC has 13 digits, e.g. 36302-4567890-1." }),
  mobile: z.string().refine((v) => normalizeMobile(v) !== null, { error: "Enter a Pakistani mobile number, e.g. 0300-1234567." }),
  address: z
    .string()
    .trim()
    .min(8, { error: "Enter the full address: house, street and area." })
    .max(300, { error: (iss) => `An address can be up to 300 characters (this one has ${String(iss.input).trim().length}).` }),
});

/** Age on 1 April of the session applied for, the way admission rules count it. */
function ageOn(dob: string, session: number): string {
  if (!dob) return "";
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  let years = session - y;
  if (m > 4 || (m === 4 && d > 1)) years -= 1;
  return `${years} ${years === 1 ? "year" : "years"} on 01-Apr-${session}`;
}

/** Figures that line up digit under digit (dates, CNIC, mobiles, amounts) in the review list. */
const num = (text: string) => <span className="tabular-nums">{text}</span>;

/**
 * A panel as on the New application boards (new-application.css): title and one line on the left and the controls
 * (the steps) on the right of a head with a divider under it, the body, and an optional footer bar with a line above
 * it for Back / Continue. The card itself is the design system's (.mtb-card), with the same entrance as a Panel.
 */
function BoardPanel({ id, title, description, actions, footer, side, list, rise, children }: { id: string; title: ReactNode; description?: ReactNode; actions?: ReactNode; footer?: ReactNode; /** The narrower side panel ("Checks as you type"). */ side?: boolean; /** A key/value list edge to edge, less padding above and below. */ list?: boolean; rise: number; children: ReactNode }) {
  return (
    <section className={cx("mtb-card mtb-rise adm-na-panel", side && "adm-na-side")} style={{ "--i": rise } as CSSProperties} aria-labelledby={`${id}-title`}>
      <header className="adm-na-head">
        <div className="min-w-0">
          <h2 id={`${id}-title`}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions}
      </header>
      <div className={cx("adm-na-body", list && "is-list")}>{children}</div>
      {footer && <div className="adm-na-foot">{footer}</div>}
    </section>
  );
}

/**
 * Blank forms, for families who fill them in by hand: the four-page admission form (sections A to L) or the A4
 * application form (the old registration form). The office types them into a new application.
 */
export function BlankFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ctx = useCtx();
  const [kind, setKind] = useState<"admission" | "application">("admission");
  const campusName = ctx.campus === "ALL" ? "" : campusLabel(ctx.campus);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Blank forms"
      description={
        kind === "admission"
          ? "Admission form, four A4 pages: the family fills it in by hand; the office types it into a new application."
          : "Application form, one A4 page: the family fills it in by hand; the office types it into a new application."
      }
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" icon="printer" onClick={printNow}>
            Print
          </Button>
        </>
      }
    >
      <fieldset className="m-0 mb-3 flex flex-wrap items-center gap-4 border-0 p-0">
        <legend className="mtb-label mb-1">Form</legend>
        <Radio name="blank-form-kind" label="Admission form (A4, 4 pages)" checked={kind === "admission"} onChange={() => setKind("admission")} />
        <Radio name="blank-form-kind" label="Application form (A4)" checked={kind === "application"} onChange={() => setKind("application")} />
      </fieldset>
      {open &&
        (kind === "admission" ? (
          <PrintSheet paper="A4" label="Blank admission form" zoom={0.55}>
            <BlankAdmissionForm {...(ctx.campus === "ALL" ? {} : { campus: ctx.campus })} campusName={campusName} session={ctx.session} />
          </PrintSheet>
        ) : (
          <PrintSheet paper="A4" label="Blank application form" zoom={0.55}>
            <BlankApplicationForm campus={ctx.campus} campusName={campusName} session={ctx.session} />
          </PrintSheet>
        ))}
    </Modal>
  );
}

export function NewApplicationPage({ enquiryId }: { enquiryId: string }) {
  const ctx = useCtx();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = useCan("admissions.manage");
  const readOnly = useReadOnly();
  const setup = useQuery({ ...admissionsQueries.setup(ctx), enabled: ctx.campus !== "ALL" });
  // Only the one enquiry is kept from the session's list (usually already loaded by Enquiries): there is no endpoint
  // for a single enquiry yet (audit, 07-Dec-2026).
  const fromEnquiry = useQuery({ ...admissionsQueries.enquiries(ctx), enabled: Boolean(enquiryId), select: (list) => list.find((x) => x.id === enquiryId) ?? null });
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(EMPTY);
  const [extras, setExtras] = useState<ExtrasForm>(EMPTY_EXTRAS);
  // Previous academic details: one empty line to start with; empty lines are not sent.
  const [prev, setPrev] = useState<PrevRow[]>([EMPTY_PREV]);
  const previous = prevBody(prev);
  const [blankForm, setBlankForm] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [key, setKey] = useState(newIdempotencyKey);
  const [done, setDone] = useState<AdmissionsApplicant | null>(null);
  const [printing, setPrinting] = useState<null | "form" | "slip">(null);

  // Start from the enquiry when there is one.
  useEffect(() => {
    const e = fromEnquiry.data;
    if (!e) return;
    setForm((f) => ({ ...f, name: e.childName, gender: e.gender, father: e.parentName, mobile: e.mobile, classApplied: e.classInterest, enquiryId: e.id }));
  }, [fromEnquiry.data]);

  // The family and duplicate check goes out when typing pauses: with the typed text in its key it sent a
  // POST /admissions/check on every keystroke (audit, 07-Dec-2026). The last answer stays up while the next one loads.
  const checkName = useDebouncedValue(form.name, 400);
  const checkFather = useDebouncedValue(form.father, 400);
  const checkCnic = useDebouncedValue(form.fatherCnic, 400);
  const checkDob = useDebouncedValue(form.dob, 400);
  const checkOn = step >= 1 && (checkCnic.length === 13 || (checkName.trim().length >= 3 && checkFather.trim().length >= 3));
  const check = useQuery({ ...admissionsQueries.check(ctx, { name: checkName, father: checkFather, fatherCnic: checkCnic, dob: checkDob }), enabled: checkOn, placeholderData: keepPreviousData });
  const checked = checkOn ? check.data : undefined;
  const rule = setup.data?.classes.find((c) => c.classApplied === form.classApplied);
  const sittings = (setup.data?.tests ?? []).filter((t) => t.classApplied === form.classApplied && t.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
  const chosenTest = sittings.find((t) => t.id === form.testId);
  const streams = rule?.streams ?? [];
  const groupPapers = Boolean(chosenTest?.subjects.some((s) => s.stream));

  const apply = useMutation({
    mutationFn: () =>
      admissionsApi.apply(ctx, { ...form, ...extrasBody(extras), ...(previous.length ? { previousResults: previous } : {}), ...(form.stream ? { stream: form.stream } : {}), ...(rule?.testRequired ? {} : { feePaidNow: false }) }, key),
    onSuccess: (a) => {
      setDone(a);
      void queryClient.invalidateQueries({ queryKey: admissionsQueries.all() });
      // A possible duplicate found on saving shows in the Possible duplicates tab's count, which comes from the strength.
      void queryClient.invalidateQueries({ queryKey: studentsQueries.strength(ctx).queryKey });
      toast({ title: `Application ${a.applicationNo} saved`, message: a.testDate ? `Entrance test on ${formatDate(a.testDate)}${a.testRollNo ? ` · seat ${a.testRollNo}` : ""}` : a.directAdmission ? "No test for this class: the principal can offer a seat after the interview." : "Book the entrance test when the fee is paid." });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.field) setStep(CHILD_FIELDS.includes(e.field) || e.field.startsWith("previousResults") ? 0 : FAMILY_FIELDS.includes(e.field) ? 1 : 2);
    },
  });

  /** A field's error goes as soon as the field changes; Continue checks it again (test run F-030). */
  const clearErrors = (fields: string[]) =>
    setErrors((e) => (fields.some((f) => f in e) ? Object.fromEntries(Object.entries(e).filter(([k]) => !fields.includes(k))) : e));
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    clearErrors(Object.keys(patch));
  };
  const setX = (patch: Partial<ExtrasForm>) => {
    setExtras((x) => ({ ...x, ...patch }));
    clearErrors(Object.keys(patch));
  };
  const setPrevRows = (rows: PrevRow[]) => {
    setPrev(rows);
    setErrors((e) => (Object.keys(e).some((k) => k.startsWith("previousResults")) ? Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith("previousResults"))) : e));
  };
  const err = (f: string) => errors[f] ?? fieldError(apply.error, f);
  const next = () => {
    const found: Record<string, string> = {};
    const check = (r: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) => {
      if (!r.success) for (const i of r.error!.issues) found[String(i.path[0])] ??= i.message;
    };
    if (step === 0) {
      check(childSchema.safeParse(form));
      check(childExtrasSchema.safeParse(extras));
      Object.assign(found, prevErrors(prev));
    }
    if (step === 1) {
      check(familySchema.safeParse(form));
      check(familyExtrasSchema.safeParse(extras));
    }
    if (step === 2 && groupPapers && !form.stream) found.stream = "This sitting has a paper for each group. Choose the child's group.";
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    setErrors({});
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const reset = () => {
    setForm(EMPTY);
    setExtras(EMPTY_EXTRAS);
    setPrev([EMPTY_PREV]);
    setStep(0);
    setDone(null);
    setErrors({});
    setKey(newIdempotencyKey());
    apply.reset();
  };

  const classes = setup.data?.classes ?? [];
  const family = checked?.family;
  const matches = (checked?.matches ?? []).filter((m) => m.strength >= 60);

  /** The Review step, a row each as on the Review board: figures in tabular digits, the Urdu name in Nastaliq. */
  const reviewItems = (): Array<[string, ReactNode]> => {
    const items: Array<[string, ReactNode]> = [
      [
        "Child",
        <>
          {form.name}
          {form.nameUr ? (
            <>
              {" · "}
              <Urdu size="small">{form.nameUr}</Urdu>
            </>
          ) : null}
          {` (${form.gender === "F" ? "girl" : "boy"})`}
        </>,
      ],
      ["Date of birth", form.dob ? num(`${formatDate(form.dob)} · ${ageOn(form.dob, ctx.session)}`) : "—"],
      ["Class", `${form.classApplied}${form.stream ? ` · ${form.stream}` : streams.length ? " · group to be chosen" : ""}`],
    ];
    if (form.previousSchool || previous.length)
      // One line each for the school and every result, so a long history reads down rather than run on (07-Dec-2026).
      items.push([
        "Previous academic details",
        <>
          {form.previousSchool ? <div>From {form.previousSchool}</div> : null}
          {previous.length > 0 && (
            <ul className={cx("m-0 grid list-none gap-0.5 p-0", form.previousSchool && "mt-1")}>
              {previous.map((r, i) => (
                <li key={i} className="tabular-nums">
                  {prevLine(r)}
                </li>
              ))}
            </ul>
          )}
        </>,
      ]);
    if (extras.religion || extras.disability || extras.identificationMark || extras.birthCertificateNo)
      items.push(["More about the child", [extras.religion, extras.birthCertificateNo && `birth certificate ${extras.birthCertificateNo}`, extras.disability && `disability: ${extras.disability}`, extras.identificationMark && `mark: ${extras.identificationMark}`].filter(Boolean).join(" · ")]);
    items.push(["Father", num(`${form.father} · ${formatCnic(form.fatherCnic)}${extras.fatherOccupation ? ` · ${extras.fatherOccupation}` : ""}${extras.fatherQualification ? ` · ${extras.fatherQualification}` : ""}`)]);
    if (form.mother || extras.motherOccupation || extras.motherQualification) items.push(["Mother", [form.mother, extras.motherOccupation, extras.motherQualification].filter(Boolean).join(" · ")]);
    items.push(["Mobile", num(`${form.mobile}${extras.homePhone ? ` · home ${extras.homePhone}` : ""}${extras.email ? ` · ${extras.email}` : ""}`)]);
    items.push(["Address", `${form.address}${extras.city ? `, ${extras.city}` : ""}${extras.tempAddress ? ` · for now: ${extras.tempAddress}` : ""}`]);
    if (extras.emergencyName) items.push(["Emergency contact", num(`${extras.emergencyName} · ${extras.emergencyMobile1}${extras.emergencyMobile2 ? ` / ${extras.emergencyMobile2}` : ""}`)]);
    if (extras.admissionReference) items.push(["Admission reference", extras.admissionReference]);
    items.push(["Entrance test", num(rule?.testRequired ? (chosenTest ? sittingWhen(chosenTest) : "Book later") : "None (interview)")]);
    if (rule?.testRequired && rule.candidateFee > 0) items.push(["Test fee", num(form.feePaidNow ? `${formatRs(rule.candidateFee)} paid now` : `${formatRs(rule.candidateFee)} due`)]);
    if (family) items.push(["Family", `Joins ${family.fatherName}'s family (${family.children.length} at MTB)`]);
    return items;
  };

  return (
    <Page>
      <PageHeader
        title="New application"
        actions={
          <Button icon="printer" variant="quiet" onClick={() => setBlankForm(true)}>
            Print blank form
          </Button>
        }
      />
      <AdmissionsSubNav />
      <RequireSingleCampus action="new applications">
        {!canManage || readOnly ? (
          <Banner tone="info">{readOnly ? "Past sessions are read-only. Switch to the current session, or next year's planned session, to take applications." : "Only the admissions office, the principal or an admin can take applications."}</Banner>
        ) : done ? (
          <Panel id="app-done" rise={0} title="Application saved" description="Hand the family their copy and the test slip.">
            <div className="grid gap-5">
              <div className="flex flex-wrap items-center gap-4 rounded-lg bg-success-tint p-4">
                <span className="grid h-12 w-12 place-content-center rounded-full bg-success text-on-brand" aria-hidden="true">
                  <Icon name="check" size={24} />
                </span>
                <div className="grid flex-1">
                  <span className="text-title-2 text-success-ink">{done.applicationNo}</span>
                  <span className="text-small text-success-ink">
                    {done.name} · {done.classApplied}
                    {done.testDate ? ` · entrance test ${formatDate(done.testDate)}${done.testRollNo ? `, seat ${done.testRollNo}` : ""}` : done.directAdmission ? " · admitted on interview, no test" : " · test not booked yet"}
                    {done.fee ? ` · test fee ${done.fee.status === "PAID" ? `paid${done.fee.receiptNo ? ` (${done.fee.receiptNo})` : ""}` : "due"}` : ""}
                  </span>
                </div>
              </div>
              {done.siblings && done.siblings.length > 0 && <Banner tone="info" icon="home">{`Linked to the family of ${done.siblings.map((s) => `${s.name} (${s.classSection})`).join(", ")}.`}</Banner>}
              <div className="flex flex-wrap gap-2">
                <Button icon="printer" onClick={() => setPrinting("form")}>
                  Print application form
                </Button>
                {done.testRollNo && done.fee?.status === "PAID" && (
                  <Button icon="printer" onClick={() => setPrinting("slip")}>
                    Print test slip
                  </Button>
                )}
                <Link to="/admissions" search={(prev: Record<string, unknown>) => ({ ...prev, applicant: done.id }) as never} className={buttonClassName({})}>
                  Open in the pipeline
                </Link>
                <Button variant="primary" icon="plus" onClick={reset}>
                  Next application
                </Button>
              </div>
            </div>
          </Panel>
        ) : (
          // The form and the checks side by side, 16px apart, as on the boards (the checks under the form below 1280px).
          <div className="adm-na grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <BoardPanel
              id="app-form"
              rise={0}
              title={STEPS[step]!}
              description={`Step ${step + 1} of ${STEPS.length}`}
              actions={
                <div className="adm-na-steps">
                  <Stepper steps={STEPS} current={step} label="Application steps" />
                </div>
              }
              list={step === 3}
              footer={
                <>
                  <Button disabled={step === 0} icon="arrowLeft" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                    Back
                  </Button>
                  {step < STEPS.length - 1 ? (
                    <Button variant="primary" iconRight="arrowRight" disabled={!setup.data} onClick={next}>
                      Continue
                    </Button>
                  ) : (
                    <Button variant="primary" icon="check" loading={apply.isPending} loadingLabel="Saving…" onClick={() => apply.mutate()}>
                      Save application
                    </Button>
                  )}
                </>
              }
            >
              <div className="grid gap-5">
                {/* Two columns, 18px between rows and 16px between columns, each field lined up at the top. */}
                {step === 0 && (
                  <div className="grid items-start gap-x-4 gap-y-4.5 sm:grid-cols-2">
                    <Input label="Child's full name" required value={form.name} error={err("name")} onChange={(e) => set({ name: e.target.value })} />
                    <Input label="Name in Urdu" urdu value={form.nameUr ?? ""} onChange={(e) => set({ nameUr: e.target.value })} />
                    {/* The label's gap (6px) and a row of a box's height (40px), so the two choices sit level with the box beside them. */}
                    <fieldset className="m-0 min-w-0 border-0 p-0">
                      <legend className="mtb-label mb-1.5">Gender</legend>
                      <div className="flex h-10 items-center gap-5">
                        <Radio name="app-gender" label="Girl" checked={form.gender === "F"} onChange={() => set({ gender: "F" })} />
                        <Radio name="app-gender" label="Boy" checked={form.gender === "M"} onChange={() => set({ gender: "M" })} />
                      </div>
                    </fieldset>
                    <DatePicker label="Date of birth" required value={form.dob || null} maxDate={today()} onValueChange={(v) => set({ dob: v ?? "" })} error={err("dob")} help={ageOn(form.dob, ctx.session) || "As on the B-form or birth certificate."} />
                    <CnicInput label="B-form number" value={form.bForm ?? ""} onValueChange={(v) => set({ bForm: v })} error={err("bForm")} help="Optional. 13 digits, from NADRA." />
                    <Select label="Class applied for" required value={form.classApplied} error={err("classApplied")} onChange={(e) => set({ classApplied: e.target.value, testId: undefined, stream: undefined })} options={[{ value: "", label: "Choose…" }, ...classes.map((c) => ({ value: c.classApplied, label: `${c.classApplied}${c.testRequired ? " · entrance test" : " · interview"}` }))]} />
                    <ChildExtrasFields value={extras} onChange={setX} errors={{ birthCertificateNo: err("birthCertificateNo") }} />
                    {/* A sub-section under a divider (new-application.css, .adm-na-section): heading, what goes in it, the school, the results. */}
                    <section className="adm-na-section grid gap-4 sm:col-span-2" aria-labelledby="app-previous" aria-describedby="app-previous-note">
                      <div>
                        <h3 id="app-previous">Previous academic details</h3>
                        <p id="app-previous-note" className="m-0 mt-1 max-w-[86ch] text-small text-ink-muted">
                          The school the child comes from and the exams or classes passed there, from the result card: for First Year, the Matric (9th &amp; 10th) board result. Leave it empty for a first school. It goes on the student's record on admission.
                        </p>
                      </div>
                      {/* Half width, in the columns of the fields above, like every other box on this step. */}
                      <div className="grid items-start gap-x-4 gap-y-4.5 sm:grid-cols-2">
                        <Input label="Previous school" value={form.previousSchool ?? ""} error={err("previousSchool")} onChange={(e) => set({ previousSchool: e.target.value })} placeholder="None for a first school" />
                      </div>
                      <PreviousResultsFields rows={prev} onChange={setPrevRows} error={err} />
                    </section>
                  </div>
                )}
                {step === 1 && (
                  // As on the Family board: father | CNIC, mother | mobile, the address, email | home phone | city, the
                  // temporary address, the parents' education and work, then the Emergency contact sub-section.
                  <div className="grid items-start gap-x-4 gap-y-4.5 sm:grid-cols-2">
                    <Input label="Father's name" required value={form.father} error={err("father")} onChange={(e) => set({ father: e.target.value })} />
                    <CnicInput label="Father's CNIC" required value={form.fatherCnic} onValueChange={(v) => set({ fatherCnic: v })} error={err("fatherCnic")} help="Required. It also links brothers and sisters already at MTB, at any campus." />
                    <Input label="Mother's name" value={form.mother ?? ""} onChange={(e) => set({ mother: e.target.value })} />
                    <Input label="Mobile for SMS" required inputMode="tel" value={form.mobile} error={err("mobile")} inputClassName="tabular-nums" onChange={(e) => set({ mobile: e.target.value })} />
                    <div className="sm:col-span-2">
                      <Textarea label="Home address" required rows={2} value={form.address} error={err("address")} onChange={(e) => set({ address: e.target.value })} />
                    </div>
                    <FamilyExtrasFields
                      contactRow
                      emergencyGroup
                      value={extras}
                      onChange={setX}
                      errors={{ email: err("email"), homePhone: err("homePhone"), emergencyName: err("emergencyName"), emergencyMobile1: err("emergencyMobile1"), emergencyMobile2: err("emergencyMobile2") }}
                    />
                  </div>
                )}
                {step === 2 && (
                  <div className="grid gap-4">
                    {rule && streams.length > 0 && (
                      <Select
                        label="Group"
                        value={form.stream ?? ""}
                        onChange={(e) => set({ stream: e.target.value || undefined })}
                        options={[{ value: "", label: "Choose later (before admission)" }, ...streams.map((s) => ({ value: s, label: s }))]}
                        {...(err("stream") ? { error: err("stream") } : { help: `${form.classApplied} is taught in groups. The group decides some test papers and the subjects after admission.` })}
                      />
                    )}
                    <Input label="Admission reference" value={extras.admissionReference} onChange={(e) => setX({ admissionReference: e.target.value })} placeholder="e.g. Parent of a student, website, newspaper" help="Who told the family about MTB. Optional." />
                    {!rule ? (
                      <Banner tone="warning">Choose the class on the first step.</Banner>
                    ) : rule.testRequired ? (
                      <>
                        <Banner tone="info" title={`${form.classApplied} admits through an entrance test`}>
                          {`${rule.candidateFee > 0 ? `Test fee ${formatRs(rule.candidateFee)}.` : "No test fee."} ${rule.seatsOnMeritList > 0 ? `The merit list offers ${rule.seatsOnMeritList} seats` : "Seats on the merit list are set per list"}; ties go to the older child.`}
                        </Banner>
                        <Select
                          label="Test sitting"
                          value={form.testId ?? ""}
                          onChange={(e) => set({ testId: e.target.value || undefined })}
                          options={[{ value: "", label: sittings.length ? "Book later" : "No upcoming sitting — book later" }, ...sittings.map((t) => ({ value: t.id, label: `${sittingWhenWhere(t)} · ${t.candidates} booked` }))]}
                        />
                        {chosenTest && (
                          <p className="m-0 text-small text-ink-muted">
                            Papers: {chosenTest.subjects.filter((s) => !s.stream || !form.stream || s.stream === form.stream).map((s) => `${s.subject} (${s.max}${s.stream ? `, ${s.stream} only` : ""})`).join(", ")} · {chosenTest.max} marks in all.
                          </p>
                        )}
                        {rule.candidateFee > 0 && <Switch label={`Test fee of ${formatRs(rule.candidateFee)} paid now at the desk`} checked={form.feePaidNow} onChange={(e) => set({ feePaidNow: e.target.checked })} />}
                        {rule.candidateFee > 0 && !form.feePaidNow && form.testId && <Banner tone="warning">The test is booked, but the slip is printed only after the fee is paid.</Banner>}
                      </>
                    ) : (
                      <Banner tone="info" title={`${form.classApplied} has no entrance test`}>
                        The principal meets the family and offers a seat if one is free.{" "}
                        {rule.admissionFee ? `The admission fee of ${feeOrDash(rule.admissionFee)} is charged on admission.` : "The admission fee is charged on admission."}
                      </Banner>
                    )}
                  </div>
                )}
                {step === 3 && <KeyValue className="adm-na-kv" items={reviewItems()} />}
                {apply.error && !(apply.error instanceof ApiError && apply.error.field) && <Banner tone="danger">{apiMessage(apply.error)}</Banner>}
              </div>
            </BoardPanel>

            <BoardPanel id="app-checks" side rise={1} title="Checks as you type" description="Family already at MTB and possible duplicates">
              {!setup.data ? (
                <Skeleton height={120} />
              ) : step === 0 ? (
                <div className="flex gap-3">
                  <span className="grid h-9 w-9 flex-none place-content-center rounded-full bg-info-tint text-info-ink" aria-hidden="true">
                    <Icon name="students" size={18} />
                  </span>
                  <p className="m-0 text-small text-ink-muted">On the next step, the father's CNIC finds brothers and sisters already at MTB, and the name and date of birth are checked against every student and applicant.</p>
                </div>
              ) : check.isFetching && !checked ? (
                <Skeleton height={120} />
              ) : (
                <div className="grid gap-3">
                  {family ? (
                    <div className="grid gap-2.5 rounded-[8px] border border-border p-3">
                      <span className="flex items-center gap-2 font-medium text-ink">
                        <Icon name="home" size={16} /> {family.fatherName}'s family is already at MTB
                      </span>
                      <ul className="m-0 grid list-none gap-2 p-0">
                        {family.children.map((c) => (
                          <li key={c.grNo} className="flex items-center gap-2 text-small">
                            <Avatar src={photoUrl.student(c.grNo)} name={c.name} size="sm" tone={1} />
                            <span className="min-w-0 flex-1">
                              {c.name} <span className="text-ink-muted">· <span className="whitespace-nowrap">{c.classSection}</span> · {c.campusName}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <span className="text-small text-ink-muted">The new child will be linked to this family. Siblings may qualify for the sibling concession.</span>
                    </div>
                  ) : form.fatherCnic.length === 13 ? (
                    <p className="m-0 text-small text-ink-muted">No other child is registered with this CNIC: a new family record will be created.</p>
                  ) : null}
                  {matches.length > 0 ? (
                    <div className="grid gap-2">
                      <Banner tone="warning" title="This child may already be on record">
                        Check before saving. If you save anyway, the pair goes to Possible duplicates for the principal to merge or keep apart.
                      </Banner>
                      {matches.map((m) => (
                        <div key={m.ref} className="grid gap-1 rounded-[8px] border border-border p-3 text-small">
                          <span className="flex flex-wrap items-center justify-between gap-2">
                            <b className="text-ink">{m.name}</b>
                            <StatusBadge status={m.strength >= 90 ? "danger" : "warning"}>{`${admissionsMatchLabel(m.strength)} · ${m.strength}%`}</StatusBadge>
                          </span>
                          <span className="text-ink-muted">
                            <span className="mtb-mono">{m.ref}</span> · {m.context} · {m.campusName}
                          </span>
                          <span className="text-ink-muted">{m.reasons.join(" · ")}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    checked && <EmptyState className="adm-na-clear" icon="checkCircle" title="No possible duplicates" description="Nobody on record has a matching name, date of birth and father." />
                  )}
                </div>
              )}
            </BoardPanel>
          </div>
        )}
      </RequireSingleCampus>
      <Modal
        open={printing !== null}
        onClose={() => setPrinting(null)}
        size="lg"
        title={printing === "slip" ? "Entrance test slip" : "Application form"}
        footer={
          <>
            <Button onClick={() => setPrinting(null)}>Close</Button>
            <Button variant="primary" icon="printer" onClick={printNow}>
              Print
            </Button>
          </>
        }
      >
        {done && (
          <PrintSheet paper="A4" label="Application papers" zoom={0.55}>
            {printing === "slip" ? (
              <TestSlipSheet>
                <TestSlip a={done} test={setup.data?.tests.find((t) => t.id === done.testId)} />
              </TestSlipSheet>
            ) : (
              <ApplicationForm a={done} />
            )}
          </PrintSheet>
        )}
      </Modal>
      <BlankFormModal open={blankForm} onClose={() => setBlankForm(false)} />
    </Page>
  );
}
