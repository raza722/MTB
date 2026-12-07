import {
  bellDay,
  clockTime,
  ruleBreaks,
  SEASON_LABEL,
  timetableApi,
  timetableQueries,
  VERSION_KIND_LABEL,
  type CampusCode,
  type TimetableBoard,
  type TimetableTeacher,
  type TimetableVersion,
  type TimetableVersionKind,
  type TimetableVersionSummary,
} from "@mtb/api";
import { formatCount, formatDate, formatDateTime } from "@mtb/domain";
import { Banner, Button, ConfirmDialog, DataTable, EmptyState, Input, Modal, Panel, Select, Skeleton, StatCard, StatusBadge, useToast, type Column, type Status } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type CSSProperties } from "react";
import { RequireSingleCampus } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { ClassWeek } from "./ClassWeek";
import { errorText, QueryError, TimetableShell, useBoard, useBoardIndex, useCanEdit } from "./shared";

/**
 * A saved copy as a board the class week can show: the copy's slots and bell timings (its season's), on today's
 * sections, subjects and teachers (with the names of teachers and subjects that are gone since). Read-only.
 */
function versionBoard(board: TimetableBoard, v: TimetableVersion): TimetableBoard {
  const inSeason = v.schedules.filter((s) => s.season === v.season);
  const main = inSeason.find((s) => s.main) ?? inSeason[0];
  const days = Object.fromEntries(inSeason.map((s) => [s.id, { normal: bellDay(s, s.normal), friday: bellDay(s, s.friday) }]));
  const own = new Map<string, string>();
  for (const s of inSeason) if (!s.main) for (const cs of s.sections) own.set(cs, s.id);
  const known = new Set(board.teachers.map((t) => t.id));
  const gone: TimetableTeacher[] = v.teachers
    .filter((t) => !known.has(t.id))
    .map((t) => ({ id: t.id, name: t.name, gender: "F", subjectIds: [], classTeacherOf: null, maxPerWeek: 99, maxPerDay: 99, partTime: false }));
  const knownSubjects = new Set(board.subjects.map((s) => s.id));
  return {
    ...board,
    readOnly: true,
    ...(main ? { schedule: main, normal: days[main.id]!.normal, friday: days[main.id]!.friday, schedules: inSeason, days } : {}),
    sections: board.sections.map((s) => ({ ...s, scheduleId: own.get(s.classSection) ?? main?.id ?? s.scheduleId })),
    slots: v.slots,
    teachers: [...board.teachers, ...gone],
    subjects: [...board.subjects, ...v.subjects.filter((s) => !knownSubjects.has(s.id))],
    updatedAt: v.savedAt,
    updatedBy: v.savedBy,
  };
}

/** The tag of each kind of copy (History board): grey for the daily copy, amber before a timings change, blue before a restore, green when saved by hand. */
const KIND_TONE: Record<TimetableVersionKind, Status> = { DAILY: "neutral", TIMINGS: "warning", RESTORE: "info", SAVED: "brand" };

const inUse = (v: { inUseFrom: string | null; inUseTo?: string }) => (v.inUseFrom ? `${formatDate(v.inUseFrom)}${v.inUseTo ? ` to ${formatDate(v.inUseTo)}` : ""}` : "—");

function VersionView({ board, id, canEdit, onRestore, onClose }: { board: TimetableBoard; id: string; canEdit: boolean; onRestore: (v: TimetableVersion) => void; onClose: () => void }) {
  const q = useQuery(timetableQueries.version(id));
  const v = q.data;
  const vboard = useMemo(() => (v ? versionBoard(board, v) : undefined), [board, v]);
  const idx = useBoardIndex(vboard);
  const withLessons = useMemo(() => (vboard ? vboard.sections.filter((s) => vboard.slots.some((x) => x.classSection === s.classSection)) : []), [vboard]);
  const [cls, setCls] = useState<string>("");
  const section = withLessons.find((s) => s.classSection === cls) ?? withLessons[0];
  if (q.isError) return <QueryError what="This copy" error={q.error} onRetry={() => void q.refetch()} />;
  if (!v || !vboard || !idx) return <Skeleton height={420} />;
  return (
    <Panel
      id="tt-version"
      rise={0}
      title={`${v.name ?? "The timetable"} · in use ${inUse(v)}`}
      description={`${VERSION_KIND_LABEL[v.kind]}, ${formatDateTime(v.savedAt)} by ${v.savedBy}. ${formatCount(v.lessons)} lessons, ${v.schedules.length} bell timings, ${SEASON_LABEL[v.season].toLowerCase()} in use.`}
      actions={
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button variant="primary" icon="refresh" onClick={() => onRestore(v)}>
              Restore this copy
            </Button>
          )}
          <Button variant="quiet" icon="x" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        {v.missing > 0 && <Banner tone="info" title={`${v.missing} class periods are on classes no longer at this campus.`}>They are not shown, and a restore leaves them out.</Banner>}
        {withLessons.length === 0 ? (
          <EmptyState icon="layers" title="No lessons in this copy" description="The timetable had no lessons then: only its bell timings were kept." />
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <Select label="Class" value={section?.classSection ?? ""} onChange={(e) => setCls(e.target.value)} options={withLessons.map((s) => ({ value: s.classSection, label: s.classSection }))} />
              {/* level with the box's text, not its bottom edge */}
              <span className="pb-2.5 text-small text-ink-muted">Read-only: the class's week as it was. Restore the copy to use it again.</span>
            </div>
            {section && <ClassWeek key={section.classSection} board={vboard} idx={idx} section={section} canEdit={false} onEdit={() => undefined} />}
          </>
        )}
        <div className="grid gap-1">
          <span className="text-small font-medium text-ink">Bell timings in this copy</span>
          <ul className="m-0 grid list-none gap-1 p-0 text-small text-ink-muted">
            {v.schedules.map((s) => (
              <li key={s.id}>
                <b className="text-ink">{s.name}</b> ({SEASON_LABEL[s.season].toLowerCase()}
                {s.main ? ", main" : ""}): assembly {clockTime(s.assemblyStart)}, {s.normal.periods} periods of {s.normal.periodMins} min, {ruleBreaks(s.normal).length}{" "}
                {ruleBreaks(s.normal).length === 1 ? "break" : "breaks"}, closes {clockTime(bellDay(s, s.normal).offTime)} · {s.sections.length} classes
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

/**
 * Timetable › History (change request 03-Dec-2026, Module 05): every saved copy of the campus's timetable, date-wise.
 * The server keeps a copy before the first change of each day, before every change to the bell timings and before a
 * restore; a copy can also be saved by hand with a name. Any copy can be opened as it was and put back in use.
 */
export function VersionsPage() {
  const ctx = useCtx();
  const toast = useToast();
  const qc = useQueryClient();
  const canEdit = useCanEdit();
  const board = useBoard();
  const q = useQuery({ ...timetableQueries.versions(ctx), enabled: ctx.campus !== "ALL" });
  const [open, setOpen] = useState<string | null>(null);
  const [restore, setRestore] = useState<{ id: string; label: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const data = q.data;
  const writable = canEdit && !!data && !data.readOnly;

  const save = useMutation({
    mutationFn: () => timetableApi.saveVersion({ campus: ctx.campus as CampusCode, session: ctx.session, name: name.trim() }),
    onSuccess: (list) => {
      qc.setQueryData(timetableQueries.versions(ctx).queryKey, list);
      setSaving(false);
      setName("");
      toast({ title: "Copy saved", message: `${list.versions[0]?.name ?? "The timetable"} is in the list below.` });
    },
  });
  const put = useMutation({
    mutationFn: (id: string) => timetableApi.restoreVersion(id),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["timetable"] });
      setRestore(null);
      setOpen(null);
      toast({
        title: "Timetable restored",
        message: `${formatCount(r.added)} lessons put back, ${formatCount(r.removed)} taken off, ${formatCount(r.unchanged)} unchanged${r.skipped ? `, ${formatCount(r.skipped)} left out (class or subject gone)` : ""}. The timetable before it is kept as a copy.`,
      });
    },
  });

  // board: In use · Copy (its name over its kind's tag) · Saved · Lessons and Timings right-aligned · View / Restore
  const columns: Array<Column<TimetableVersionSummary>> = [
    { key: "use", header: "In use", width: 190, render: (v) => <span className="mtb-num">{inUse(v)}</span> },
    {
      key: "what",
      header: "Copy",
      minWidth: 240,
      render: (v) => (
        <span className="grid justify-items-start gap-0.5">
          <span className="mtb-cell-primary">{v.name ?? "The timetable"}</span>
          <StatusBadge status={KIND_TONE[v.kind]} dot={false}>
            {VERSION_KIND_LABEL[v.kind]}
          </StatusBadge>
        </span>
      ),
    },
    {
      key: "by",
      header: "Saved",
      minWidth: 200,
      render: (v) => (
        <span className="mtb-num text-small text-ink-muted">
          {formatDateTime(v.savedAt)} · {v.savedBy}
        </span>
      ),
    },
    { key: "lessons", header: "Lessons", align: "right", width: 90, render: (v) => <span className="mtb-num">{formatCount(v.lessons)}</span> },
    { key: "timings", header: "Timings", align: "right", width: 90, render: (v) => <span className="mtb-num">{v.timings}</span> },
    {
      key: "act",
      header: <span className="mtb-sr-only">Actions</span>,
      width: 170,
      render: (v) => (
        <span className="flex justify-end gap-1.5">
          <Button size="sm" aria-pressed={open === v.id} onClick={() => setOpen(v.id)}>
            View
          </Button>
          {writable && (
            <Button size="sm" onClick={() => setRestore({ id: v.id, label: inUse(v) })}>
              Restore
            </Button>
          )}
        </span>
      ),
    },
  ];

  return (
    <TimetableShell
      title="Timetable history"
      actions={
        writable ? (
          <Button variant="primary" icon="copy" onClick={() => setSaving(true)}>
            Save a copy now
          </Button>
        ) : undefined
      }
    >
      <RequireSingleCampus action="the timetable's history">
        {q.isError && <QueryError what="The timetable's history" error={q.error} onRetry={() => void q.refetch()} />}
        {!data ? (
          <Skeleton height={320} />
        ) : (
          <>
            <div className="tt-history-kpis">
              <div style={{ "--i": 0 } as CSSProperties}>
                <StatCard label="In use since" icon="calendar" value={data.current.inUseFrom ? formatDate(data.current.inUseFrom) : "—"} foot={data.current.changedAt ? `Last changed ${formatDateTime(data.current.changedAt)}` : "Not changed yet"} />
              </div>
              <div style={{ "--i": 1 } as CSSProperties}>
                <StatCard label="Lessons now" icon="layers" value={formatCount(data.current.lessons)} foot={`${formatCount(data.current.classPeriods)} class periods · ${data.current.timings} bell timings`} />
              </div>
              <div style={{ "--i": 2 } as CSSProperties}>
                <StatCard label="Saved copies" icon="folder" value={formatCount(data.versions.length)} foot="Kept before each day's changes and every timings change" />
              </div>
            </div>
            {open && board.data && <VersionView board={board.data} id={open} canEdit={writable} onRestore={(v) => setRestore({ id: v.id, label: inUse(v) })} onClose={() => setOpen(null)} />}
            <Panel id="tt-history" rise={1} flush className="tt-history" title="Saved copies, newest first" description="A copy is kept automatically before the first change of the day, before any change to the bell timings and before a restore. Nothing is overwritten without a copy.">
              <DataTable
                caption="Saved copies of the timetable"
                columns={columns}
                rows={data.versions}
                rowKey="id"
                onRowClick={(v) => setOpen(v.id)}
                rowClassName={(v) => (open === v.id ? "is-selected" : undefined)}
                maxHeight={560}
                empty={<EmptyState icon="folder" title="No copies yet" description="The first copy is kept when the timetable or its timings are changed, or save one now." />}
              />
              {/* who may restore, at the foot of the list it is about */}
              {!data.readOnly && !canEdit && (
                <p className="tt-panel-note">
                  <StatusBadge status="neutral">View only</StatusBadge> The principal or an admin restores copies.
                </p>
              )}
            </Panel>
          </>
        )}
        {saving && (
          <Modal
            open
            onClose={() => !save.isPending && setSaving(false)}
            title="Save a copy of the timetable"
            description="Every class's lessons and the bell timings as they are now, under a name."
            footer={
              <>
                <Button variant="quiet" onClick={() => setSaving(false)} disabled={save.isPending}>
                  Cancel
                </Button>
                <Button variant="primary" icon="check" disabled={name.trim().length < 3} loading={save.isPending} loadingLabel="Saving…" onClick={() => save.mutate()}>
                  Save copy
                </Button>
              </>
            }
          >
            <div className="grid gap-3">
              <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Timetable before the winter changes" />
              {save.isError && (
                <Banner tone="danger" title="Not saved.">
                  {errorText(save.error)}
                </Banner>
              )}
            </div>
          </Modal>
        )}
        {restore && (
          <ConfirmDialog
            open
            onClose={() => setRestore(null)}
            onConfirm={() => put.mutate(restore.id)}
            title={`Restore the timetable in use ${restore.label}?`}
            message="Every class's lessons and the bell timings become this copy's. Lessons that are the same keep their cover. The timetable now is kept as a copy first, so this can be undone the same way."
            confirmLabel="Restore"
            loading={put.isPending}
            loadingLabel="Restoring…"
            error={put.isError ? errorText(put.error) : undefined}
          />
        )}
      </RequireSingleCampus>
    </TimetableShell>
  );
}
