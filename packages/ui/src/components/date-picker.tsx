import { formatDate, isoDateToLocalDate, parseDateInput, toIsoDate, type IsoDate } from "@mtb/domain";
import { Popover } from "radix-ui";
import { useState, type FocusEvent, type KeyboardEvent } from "react";
import { DayPicker } from "react-day-picker";
import { Icon } from "../icons";
import { IconButton } from "./button";
import { Input, type InputProps } from "./field";

/*
 * The date input with its calendar, in its own file: the calendar library (react-day-picker, date-fns) is about 80 KB,
 * and while it shared a file with the Combobox every page with a long Select downloaded it (audit, 07-Dec-2026).
 */

type BaseInputProps = Omit<InputProps, "value" | "defaultValue" | "onChange" | "type">;

export interface DatePickerProps extends BaseInputProps {
  value: IsoDate | null;
  onValueChange: (value: IsoDate | null) => void;
  /** The demo's "today" (04-Nov-2026) — marked in the calendar. */
  today?: IsoDate;
  minDate?: IsoDate;
  maxDate?: IsoDate;
}

/**
 * Type a date (04-Nov-2026, 4/11/2026, 4 nov 2026) or pick one. Day comes before month.
 * The calendar supports arrow keys, Page Up/Down for months and Home/End for the week.
 */
export function DatePicker({ value, onValueChange, today, minDate, maxDate, error, disabled, onBlur, inline, placeholder = "dd-Mmm-yyyy", ...rest }: DatePickerProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);

  const commit = () => {
    if (draft === null) return;
    if (draft.trim() === "") {
      onValueChange(null);
      setInvalid(false);
      setDraft(null);
      return;
    }
    const parsed = parseDateInput(draft);
    if (parsed) {
      onValueChange(parsed);
      setInvalid(false);
      setDraft(null);
    } else {
      setInvalid(true);
    }
  };

  const selected = value ? isoDateToLocalDate(value) : undefined;
  const todayDate = today ? isoDateToLocalDate(today) : undefined;
  const disabledDays = [
    ...(minDate ? [{ before: isoDateToLocalDate(minDate) }] : []),
    ...(maxDate ? [{ after: isoDateToLocalDate(maxDate) }] : []),
  ];

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <div>
          <Input
            {...rest}
            disabled={disabled}
            placeholder={placeholder}
            autoComplete="off"
            // inline: the label beside a 32px box (Field's inline) and a 148px date box from 640px up (variants.css)
            inline={inline}
            className={inline ? "mtb-num mtb-date-inline" : "mtb-num"}
            value={draft ?? (value ? formatDate(value) : "")}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e: FocusEvent<HTMLInputElement>) => {
              commit();
              onBlur?.(e);
            }}
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
              if (e.key === "Enter") commit();
              if (e.key === "ArrowDown" && e.altKey) setOpen(true);
            }}
            error={error ?? (invalid ? "Enter a date like 04-Nov-2026" : undefined)}
            action={
              <Popover.Trigger asChild>
                <IconButton icon="calendar" label="Choose date" size="sm" disabled={disabled} />
              </Popover.Trigger>
            }
          />
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content className="mtb-popover" align="end" sideOffset={6} aria-label="Choose date">
          <DayPicker
            mode="single"
            selected={selected}
            onSelect={(d) => {
              onValueChange(d ? toIsoDate(d) : null);
              setDraft(null);
              setInvalid(false);
              setOpen(false);
            }}
            {...(selected ?? todayDate ? { defaultMonth: selected ?? todayDate } : {})}
            {...(todayDate ? { today: todayDate } : {})}
            {...(disabledDays.length ? { disabled: disabledDays } : {})}
            weekStartsOn={1}
            showOutsideDays
            autoFocus
            classNames={{
              root: "mtb-cal",
              nav: "mtb-cal-nav",
              button_previous: "mtb-btn mtb-btn-ghost mtb-btn-sm mtb-btn-icon",
              button_next: "mtb-btn mtb-btn-ghost mtb-btn-sm mtb-btn-icon",
              month_caption: "mtb-cal-caption",
              month_grid: "mtb-cal-grid",
              weekday: "mtb-cal-weekday",
              day: "mtb-cal-day",
              day_button: "mtb-cal-day-btn",
              today: "mtb-cal-today",
              selected: "mtb-cal-selected",
              outside: "mtb-cal-outside",
              disabled: "mtb-cal-disabled",
            }}
            components={{
              Chevron: ({ orientation }) => <Icon name={orientation === "left" ? "chevronLeft" : "chevronRight"} size={16} />,
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
