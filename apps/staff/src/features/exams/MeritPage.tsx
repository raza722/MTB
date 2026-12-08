import { examsApi, examsQueries, type ExamsMeritList, type ExamsMeritRow } from "@mtb/api";
import { formatDateTime, formatPercent, formatSession } from "@mtb/domain";
import { Banner, Button, Checkbox, DataTable, EmptyState, Input, Panel, Segmented, Select, SidePanel, Skeleton, useToast, type Column } from "@mtb/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { useDebouncedValue } from "../../app/debounce";
import { campusLabel } from "../../app/shell/campus";
import { PageHeader } from "../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import { DocHead, printedOn } from "./print/docs";
import { PrintSheet, printNow } from "./print/PrintSheet";
import { errorText, ExamsNav, ExamsScreen, examTitle, LoadError, PrintBar } from "./shared";

const saveSchema = z.object({
  title: z.string().trim().min(5, "Give the list a title, for example “Talent scholarship 2026–27 · Class 7”."),
  purpose: z.string().trim().max(200, "Keep the purpose under 200 characters."),
});

// As on the Merit lists board (07-Dec-2026): one line a student, the G.R. number and father after the name; the % bold.
const columns: Array<Column<ExamsMeritRow>> = [
  { key: "rank", header: "Rank", align: "right", width: 70, render: (r) => <span className="mtb-num font-semibold">{r.rank}</span> },
  {
    key: "name",
    header: "Student",
    minWidth: 240,
    render: (r) => (
      <span className="exm-clip" title={`${r.name} · ${r.id}${r.father ? ` · ${r.father}` : ""}`}>
        <span className="font-medium">{r.name}</span>{" "}
        <span className="mtb-cell-secondary">
          <span className="mtb-mono">{r.id}</span>
          {r.father ? ` · ${r.father}` : ""}
        </span>
      </span>
    ),
  },
  { key: "cs", header: "Section", width: 90, render: (r) => <span className="whitespace-nowrap">{r.classSection}</span> },
  { key: "total", header: "Total", align: "right", width: 110, render: (r) => <span className="mtb-num">{`${r.obtained} / ${r.max}`}</span> },
  { key: "pct", header: "%", align: "right", width: 90, render: (r) => <span className="mtb-num font-semibold">{formatPercent(r.percent)}</span> },
  { key: "grade", header: "Grade", width: 70, render: (r) => r.grade ?? "—" },
];

/** Rows that share the cut-off rank when ties brought in more students than asked for: tinted, as on the board. */
const tieRows = (list: ExamsMeritList | undefined, top: number) => {
  const cut = list && list.tiedAtCutOff > 0 ? list.rows[top - 1]?.rank : undefined;
  return (r: ExamsMeritRow) => (cut !== undefined && r.rank === cut ? "exm-row-tie" : undefined);
};

/** The pickers and "How many" on one row, lined up on their labels, the same for either kind of list (07-Dec-2026). */
const PICKER_ROW = "grid max-w-5xl items-start gap-4 sm:grid-cols-2 lg:grid-cols-3";

/**
 * Merit lists from declared results — scholarships in Activities use the saved lists. Change request 03-Dec-2026
 * (Module 06): besides one exam's sections, a list can rank every student of a wing (or of classes chosen by hand)
 * together, from each class's declared exam of one type (e.g. the Mid Term of Classes 6, 7 and 8).
 */
export function MeritPage() {
  const ctx = useCtx();
  const canManage = useCan("exams.manage");
  const readOnly = useReadOnly();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<"EXAM" | "WING">("EXAM");
  const wide = useWideMerit(scope === "WING");
  // declared exams, newest first, 200 at a time (the server pages the list, contract change C9); the search narrows them
  const [examQuery, setExamQuery] = useState("");
  const examQ = useDebouncedValue(examQuery.trim());
  const exams = useQuery({ ...examsQueries.list(ctx, { status: "DECLARED", q: examQ, pageSize: 200 }), placeholderData: keepPreviousData });
  const saved = useQuery(examsQueries.meritLists(ctx));
  const declared = (exams.data?.items ?? []).filter((e) => e.category !== "ENTRANCE");
  const [examId, setExamId] = useState("");
  const exam = declared.find((e) => e.id === examId) ?? declared[0];
  const [sections, setSections] = useState<string[]>([]);
  const [top, setTop] = useState("10");
  const classes = exam ? sections.filter((s) => exam.classes.includes(s)) : [];
  const merit = useQuery(
    scope === "WING"
      ? examsQueries.merit(ctx, { examId: "", examIds: wide.examIds, ...(wide.levelId ? { levelId: wide.levelId } : {}), top: Number(top) })
      : examsQueries.merit(ctx, { examId: exam?.id ?? "", classes, top: Number(top) }),
  );
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [tried, setTried] = useState(false);
  const [viewing, setViewing] = useState<ExamsMeritList | null>(null);
  const [printList, setPrintList] = useState<ExamsMeritList | null>(null);

  const check = saveSchema.safeParse({ title, purpose });
  const errs = check.success ? {} : Object.fromEntries(check.error.issues.map((i) => [String(i.path[0]), i.message]));
  const save = useMutation({
    mutationFn: () =>
      scope === "WING"
        ? examsApi.saveMeritList(ctx, { examId: "", examIds: wide.examIds, ...(wide.levelId ? { levelId: wide.levelId } : {}), top: Number(top), title: title.trim(), purpose: purpose.trim() })
        : examsApi.saveMeritList(ctx, { examId: exam!.id, classes, top: Number(top), title: title.trim(), purpose: purpose.trim() }),
    onSuccess: (list) => {
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
      toast({ title: `Merit list ${list.listNo} saved`, message: `${list.rows.length} students. Scholarships in Activities can now use it.` });
      setTitle("");
      setPurpose("");
      setTried(false);
    },
  });

  // how many to list, in the same place for either kind of list
  const howMany = (
    <div className="grid justify-items-start gap-1.5">
      <span className="mtb-label">How many</span>
      <Segmented aria-label="How many" value={top} onChange={setTop} options={[{ value: "5", label: "Top 5" }, { value: "10", label: "Top 10" }, { value: "20", label: "Top 20" }, { value: "50", label: "Top 50" }]} />
    </div>
  );

  // the preview, under a heading that names the list and how many students it holds (Merit lists board, 07-Dec-2026)
  const preview = (emptyText: string) => {
    const list = merit.data;
    const shown = list?.classes.length ? list.classes : scope === "EXAM" ? (exam?.classes ?? []) : [];
    const wingName = scope === "WING" && list?.levelName && !list.examName.includes(list.levelName) ? `${list.levelName} wing` : "";
    return (
      <div className="exm-preview">
        {list && list.rows.length > 0 && (
          <div className="exm-preview-head">
            <h3>{[list.examName, wingName, `Top ${top}`].filter(Boolean).join(" · ")}</h3>
            <span className="mtb-num text-small text-ink-muted">
              {list.rows.length} {list.rows.length === 1 ? "student" : "students"}
              {shown.length ? ` · ${shown.join(", ")}` : ""}
            </span>
          </div>
        )}
        <DataTable className="exm-preview-frame" searchable={false} caption="Merit list preview" columns={columns} rows={list?.rows ?? []} loading={merit.isLoading} density="dense" maxHeight={460} rowClassName={tieRows(list, Number(top))} empty={<EmptyState icon="award" title="No complete results" description={emptyText} />} />
      </div>
    );
  };

  // the tie note and the save form, under either kind of list
  const after = (
    <>
      {merit.data && merit.data.tiedAtCutOff > 0 && (
        <Banner tone="info">
          {merit.data.tiedAtCutOff} more {merit.data.tiedAtCutOff === 1 ? "student is" : "students are"} included because of a tie at rank {merit.data.rows[Number(top) - 1]?.rank}.
        </Banner>
      )}
      {canManage && !readOnly && merit.data && merit.data.rows.length > 0 && (
        <div className="grid gap-3 rounded-md border border-border p-4">
          <span className="font-medium">Save this list</span>
          <div className="grid items-start gap-4 md:grid-cols-2">
            <Input label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Talent scholarship 2026–27 · Class 7" error={tried ? errs.title : undefined} />
            <Input label="Purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Optional, for example 50% tuition concession for the top five" error={tried ? errs.purpose : undefined} />
          </div>
          {save.isError && <Banner tone="danger">{errorText(save.error)}</Banner>}
          <div className="flex justify-end">
            <Button
              variant="primary"
              icon="award"
              loading={save.isPending}
              onClick={() => {
                setTried(true);
                if (check.success) save.mutate();
              }}
            >
              Save merit list
            </Button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <ExamsScreen>
      <PageHeader title="Merit lists" />
      <ExamsNav />
      {(exams.isError || saved.isError) && <LoadError what="Merit lists" error={exams.error ?? saved.error} onRetry={() => void Promise.all([exams.refetch(), saved.refetch()])} />}

      <Panel
        id="merit-draw"
        title="Draw a merit list"
        description="Ranked by percentage from declared results only. Equal percentages share a rank; students tied at the cut-off are all included."
        rise={0}
      >
        {/* Layout (07-Dec-2026): the scope is the form's first row with a visible label, not squeezed into the panel's
            actions; then the pickers and "How many" on one row, in the same place for either scope. */}
        <div className="grid gap-4">
          <div className="grid justify-items-start gap-1.5">
            <span className="mtb-label">Merit list of</span>
            <Segmented
              aria-label="Merit list of"
              value={scope}
              onChange={(v) => setScope(v === "WING" ? "WING" : "EXAM")}
              options={[
                { value: "EXAM", label: "One exam" },
                { value: "WING", label: "A wing or several classes" },
              ]}
            />
          </div>
          {scope === "WING" ? (
            <>
              {wide.state}
              <div className={PICKER_ROW}>
                {wide.fields}
                {howMany}
              </div>
              {wide.classes}
              {wide.examIds.length === 0 ? (
                <EmptyState icon="award" title="Choose the exam and the classes" description="The list ranks every student of the ticked classes together on their own class's declared exam." />
              ) : merit.isError ? (
                <LoadError what="The merit list" error={merit.error} onRetry={() => void merit.refetch()} />
              ) : (
                preview("No student of these classes has a complete, released result.")
              )}
              {wide.examIds.length > 0 && after}
            </>
          ) : exams.isLoading ? (
            <Skeleton height={140} />
          ) : !exam && !examQ ? (
            <EmptyState icon="award" title={`No declared results in ${formatSession(ctx.session)}`} description="Merit lists can be drawn once an exam's results are declared." />
          ) : (
            <>
              <div className={PICKER_ROW}>
                <Input label="Find an exam" icon="search" value={examQuery} onChange={(e) => setExamQuery(e.target.value)} placeholder="Name, type or section" />
                <Select
                  label="Declared exam"
                  value={exam?.id ?? ""}
                  onChange={(e) => {
                    setExamId(e.target.value);
                    setSections([]);
                  }}
                  options={declared.length ? declared.map((e) => ({ value: e.id, label: `${examTitle(e)}${ctx.campus === "ALL" ? ` · ${campusLabel(e.campus)}` : ""}` })) : [{ value: "", label: "No declared exam matches" }]}
                />
                {howMany}
              </div>
              {exam && exam.classes.length > 1 && (
                // framed like the classes of a wing list, with the rule in the legend
                <fieldset className="exm-fieldset">
                  <legend>
                    <b>Sections</b> (none ticked = whole class)
                  </legend>
                  <div className="flex flex-wrap gap-x-7 gap-y-2.5">
                    {exam.classes.map((cs) => (
                      <Checkbox key={cs} label={cs} checked={sections.includes(cs)} onChange={(e) => setSections((s) => (e.target.checked ? [...s, cs] : s.filter((x) => x !== cs)))} />
                    ))}
                  </div>
                </fieldset>
              )}
              {merit.isError ? <LoadError what="The merit list" error={merit.error} onRetry={() => void merit.refetch()} /> : preview("No student in these sections has a complete, released result.")}
              {after}
            </>
          )}
        </div>
      </Panel>

      <Panel id="merit-saved" title="Saved merit lists" description="Frozen exactly as saved, with a list number. Activities reads these lists when awarding scholarships." rise={1} flush>
        <DataTable<ExamsMeritList & { id: string }> searchable={false}
          caption="Saved merit lists"
          rows={(saved.data ?? []).map((l) => ({ ...l, id: l.id ?? l.listNo ?? l.title }))}
          loading={saved.isLoading}
          density="dense"
          onRowClick={(l) => setViewing(l)}
          columns={[
            { key: "no", header: "List", width: 160, render: (l) => <span className="mtb-mono">{l.listNo}</span> },
            { key: "title", header: "Title", render: (l) => <span className="grid"><span className="mtb-cell-primary">{l.title}</span><span className="mtb-cell-secondary">{l.examName}</span></span> },
            { key: "n", header: "Students", align: "right", width: 100, render: (l) => l.rows.length },
            { key: "by", header: "Saved", width: 240, render: (l) => <span className="mtb-num text-small text-ink-muted">{l.createdAt ? `${l.createdBy} · ${formatDateTime(l.createdAt)}` : "—"}</span> },
          ]}
          empty={<EmptyState icon="award" title="No merit lists saved yet" description="Draw a list above and save it to share it with Activities." />}
        />
      </Panel>

      {viewing && (
        <SidePanel
          open
          wide
          onClose={() => setViewing(null)}
          title={viewing.title}
          description={`${viewing.listNo} · ${viewing.examName}`}
          footer={
            <>
              <Button onClick={() => setViewing(null)}>Close</Button>
              <Button
                variant="primary"
                icon="printer"
                onClick={() => {
                  setPrintList(viewing);
                  setViewing(null);
                }}
              >
                Print preview
              </Button>
            </>
          }
        >
          <div className="grid gap-3">
            {viewing.purpose && <p className="m-0 text-ink-muted">{viewing.purpose}</p>}
            <DataTable searchable={false} caption={viewing.title} columns={columns} rows={viewing.rows} density="dense" />
          </div>
        </SidePanel>
      )}
      {printList && (
        <div className="grid gap-4">
          <PrintBar description={`Merit list ${printList.listNo ?? ""} · A4 portrait · ${printList.rows.length} ${printList.rows.length === 1 ? "student" : "students"}`} printLabel={`Print ${printList.listNo ?? ""}`.trim()} onPrint={printNow} onClose={() => setPrintList(null)} />
          <PrintSheet paper="A4" label="Merit list preview">
            <article className="exams-doc exams-doc-a4" aria-label="Merit list">
              <DocHead campus={printList.campus} title="Merit list" sub={`${printList.listNo} · Session ${formatSession(printList.session)}`} />
              <p style={{ margin: "0 0 3mm" }}>
                <b>{printList.title}</b> — {printList.examName}
                {printList.purpose ? `. ${printList.purpose}` : ""}
              </p>
              <table>
                <thead>
                  <tr>
                    <th className="n">Rank</th>
                    <th>Student</th>
                    <th>Father's name</th>
                    <th>Section</th>
                    <th className="n">Total</th>
                    <th className="n">%</th>
                  </tr>
                </thead>
                <tbody>
                  {printList.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="n">{r.rank}</td>
                      <td>
                        {r.name} <span className="mtb-mono">{r.id}</span>
                      </td>
                      <td>{r.father ?? ""}</td>
                      <td>{r.classSection}</td>
                      <td className="n">
                        {r.obtained}/{r.max}
                      </td>
                      <td className="n">{formatPercent(r.percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="exams-doc-key">
                Saved by {printList.createdBy} on {printList.createdAt ? formatDateTime(printList.createdAt) : "—"}. Printed {printedOn()}.
              </p>
              <div className="exams-doc-signs">
                <div>Controller of examinations</div>
                <div>Scholarship committee</div>
                <div>Principal</div>
              </div>
            </article>
          </PrintSheet>
        </div>
      )}
    </ExamsScreen>
  );
}

/**
 * The picker of a merit list of several classes (Module 06): an exam type with declared results (exams and board results;
 * tests are added up in Combined results), then a wing (its classes ticked) or classes chosen by hand. Each class gives
 * its latest declared exam of that type.
 */
function useWideMerit(on: boolean): { examIds: string[]; levelId: string | undefined; state: ReactNode; fields: ReactNode; classes: ReactNode } {
  const ctx = useCtx();
  const options = useQuery({ ...examsQueries.combinable(ctx), enabled: on });
  const groups = options.data ?? [];
  const types = [...new Map(groups.flatMap((g) => g.exams.filter((e) => e.status === "DECLARED" && e.category !== "TEST" && e.typeId).map((e) => [e.typeId!, e.typeName ?? e.name] as const))).entries()];
  const [typePick, setTypePick] = useState("");
  const typeId = types.some(([id]) => id === typePick) ? typePick : (types[0]?.[0] ?? "");
  const typeName = types.find(([id]) => id === typeId)?.[1] ?? "exam";
  const rows = groups.map((g) => ({ g, ex: g.exams.filter((e) => e.status === "DECLARED" && e.typeId === typeId).sort((a, b) => b.startDate.localeCompare(a.startDate))[0] }));
  const wings = [...new Map(groups.filter((g) => g.levelId).map((g) => [g.levelId!, g.levelName ?? ""] as const)).entries()];
  const [wingPick, setWingPick] = useState("");
  const firstWing = wings.find(([id]) => rows.some((r) => r.g.levelId === id && r.ex))?.[0] ?? "HAND";
  const wing = wingPick === "HAND" || wings.some(([id]) => id === wingPick) ? wingPick : firstWing;
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const shown = wing === "HAND" ? rows : rows.filter((r) => r.g.levelId === wing);
  // a wing's classes start ticked; classes chosen by hand start unticked
  const isOn = (cs: string) => ticks[cs] ?? wing !== "HAND";
  const chosen = shown.filter((r) => r.ex && isOn(r.g.classShort));
  const reset = () => setTicks({});
  // Loading, an error or nothing declared shows instead of the pickers; the page puts the two pickers on one row with
  // its "How many" (07-Dec-2026), then the classes.
  const state = options.isLoading ? (
    <Skeleton height={120} />
  ) : options.isError ? (
    <LoadError what="Declared exams" error={options.error} onRetry={() => void options.refetch()} />
  ) : types.length === 0 ? (
    <EmptyState icon="award" title={`No declared exams in ${formatSession(ctx.session)}`} description="A merit list of a wing uses each class's declared exam of one type, for example the Mid Term." />
  ) : null;
  const fields = state ? null : (
    <>
      <Select label="Exam type" value={typeId} onChange={(e) => { setTypePick(e.target.value); reset(); }} help="Each class's declared exam of this type." options={types.map(([id, name]) => ({ value: id, label: name }))} />
      <Select
        label="Wing"
        value={wing}
        onChange={(e) => { setWingPick(e.target.value); reset(); }}
        help="Its classes start ticked. Choose “Classes I choose” to tick them yourself."
        options={[...wings.map(([id, name]) => ({ value: id, label: `${name} wing` })), { value: "HAND", label: "Classes I choose" }]}
      />
    </>
  );
  // framed, the count in the legend, as on the Merit lists board (07-Dec-2026)
  const classes = state ? null : (
    <fieldset className="exm-fieldset">
      <legend>
        <b>
          {chosen.length} of {shown.filter((r) => r.ex).length} classes
        </b>{" "}
        with a declared {typeName} ticked
      </legend>
      <div className="flex flex-wrap gap-x-7 gap-y-2.5">
        {shown.map((r) => (
          <Checkbox
            key={r.g.classShort}
            label={r.ex ? r.g.className : `${r.g.className} · no declared ${typeName}`}
            disabled={!r.ex}
            checked={Boolean(r.ex) && isOn(r.g.classShort)}
            onChange={(e) => setTicks((t) => ({ ...t, [r.g.classShort]: e.target.checked }))}
          />
        ))}
      </div>
    </fieldset>
  );
  return { examIds: chosen.map((r) => r.ex!.id), levelId: wing !== "HAND" ? wing : undefined, state, fields, classes };
}
