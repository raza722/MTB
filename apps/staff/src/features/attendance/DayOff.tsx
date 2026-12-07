import type { IsoDate } from "@mtb/domain";
import { Banner, Button, DatePicker, Icon, Input, Modal, Segmented } from "@mtb/ui";
import { useId, useState } from "react";

/**
 * "No class that day" for one class (change request 03-Dec-2026, Module 04): prep leave before exams, or an off day
 * such as the last Saturday of the month. The class's register is closed for the day, nothing is expected from its
 * teacher, and the day is not a school day in its students' figures, so it never lowers a percentage. A whole wing or
 * the whole campus goes on the school calendar instead.
 */
export type DayOffKind = "PREP" | "OFFDAY";

export const DAY_OFF_LABEL: Record<DayOffKind, string> = { PREP: "Prep leave", OFFDAY: "Off day" };
const DAY_OFF_HELP: Record<DayOffKind, string> = {
  PREP: "Students stay home to prepare for exams.",
  OFFDAY: "A day off for this class, such as the last Saturday of the month.",
};

export interface DayOffValue {
  date: IsoDate;
  kind: DayOffKind;
  note: string;
}

export function DayOffDialog({
  classSection,
  today,
  defaultDay,
  lastDay,
  saving,
  error,
  onClose,
  onSave,
}: {
  classSection: string;
  today: IsoDate;
  /** The day the register is open on, when it is today or later. */
  defaultDay?: IsoDate;
  /** The session's last day, when known (the server checks it too). */
  lastDay?: IsoDate;
  saving: boolean;
  error?: string;
  onClose: () => void;
  onSave: (v: DayOffValue) => void;
}) {
  const [date, setDate] = useState<IsoDate>(defaultDay && defaultDay >= today ? defaultDay : today);
  const [kind, setKind] = useState<DayOffKind>("PREP");
  const [note, setNote] = useState("");
  const reasonHelp = useId();
  return (
    <Modal
      open
      onClose={saving ? undefined : onClose}
      title={`No class for ${classSection}`}
      description="The register is closed for that day, and the day is not counted in the students' attendance."
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" loading={saving} loadingLabel="Saving…" onClick={() => onSave({ date, kind, note: note.trim() })}>
            Mark as {DAY_OFF_LABEL[kind].toLowerCase()}
          </Button>
        </>
      }
    >
      <div className="grid gap-4.5">
        <fieldset className="m-0 grid min-w-0 gap-1.5 border-0 p-0" aria-describedby={reasonHelp}>
          <legend className="mtb-label mb-1.5 p-0">Reason</legend>
          {/* the two reasons share the dialog's width */}
          <Segmented
            className="flex w-full gap-0.5 rounded-[8px] p-[3px] [&>button]:h-[34px] [&>button]:flex-1 [&>button]:rounded-md [&>button[aria-pressed=true]]:font-semibold"
            value={kind}
            onChange={(v) => setKind(v as DayOffKind)}
            options={[
              { value: "PREP", label: DAY_OFF_LABEL.PREP },
              { value: "OFFDAY", label: DAY_OFF_LABEL.OFFDAY },
            ]}
          />
          <span id={reasonHelp} className="mtb-help">
            {DAY_OFF_HELP[kind]}
          </span>
        </fieldset>
        <DatePicker label="Day" required value={date} today={today} minDate={today} maxDate={lastDay} onValueChange={(d) => d && setDate(d)} help="Today or a later day." />
        <Input label="Note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Optional, for example “Board exams start on Monday”" />
        {error && (
          <Banner tone="danger" title="Not saved.">
            {error}
          </Banner>
        )}
        <p className="m-0 flex gap-2 rounded-md bg-surface px-3 py-2.5 text-small text-ink-muted">
          <Icon name="info" size={16} className="mt-px flex-none" />
          <span>For a whole wing or the whole campus, add the day on the school calendar instead.</span>
        </p>
      </div>
    </Modal>
  );
}
