import { formatCount, maskCnic, normalizeCnic, parseRs, type Rupees } from "@mtb/domain";
import { Command } from "cmdk";
import { Popover } from "radix-ui";
import { useState, type FocusEvent, type ReactNode } from "react";
import { Icon } from "../icons";
import { cx } from "../lib/cx";
import { Field, Input, type InputProps } from "./field";

/*
 * MTB additions — inputs the brief needs that the MTB Campus design system does not define yet.
 * Each is built from the design system's Input and Field, so labels, errors and focus behave the same.
 */

type BaseInputProps = Omit<InputProps, "value" | "defaultValue" | "onChange" | "type">;

export interface CnicInputProps extends BaseInputProps {
  /** Digits only ("3630245678901"); the field shows 36302-4567890-1. */
  value: string;
  onValueChange: (digits: string) => void;
}

/** CNIC with a live mask. Accepts typing or pasting with or without dashes. */
export function CnicInput({ value, onValueChange, error, onBlur, placeholder = "00000-0000000-0", ...rest }: CnicInputProps) {
  const [touched, setTouched] = useState(false);
  const digits = normalizeCnic(value);
  const incomplete = touched && digits.length > 0 && digits.length < 13;
  return (
    <Input
      {...rest}
      mono
      inputMode="numeric"
      autoComplete="off"
      maxLength={15}
      placeholder={placeholder}
      value={maskCnic(digits)}
      onChange={(e) => onValueChange(normalizeCnic(e.target.value))}
      onBlur={(e: FocusEvent<HTMLInputElement>) => {
        setTouched(true);
        onBlur?.(e);
      }}
      error={error ?? (incomplete ? "Enter all 13 digits: 36302-4567890-1" : undefined)}
    />
  );
}

export interface AmountInputProps extends BaseInputProps {
  /** Whole rupees, or null when empty. */
  value: Rupees | null;
  onValueChange: (value: Rupees | null) => void;
}

/** "Rs" prefix, right-aligned tabular figures, thousands separators as you type. Whole rupees only. */
export function AmountInput({ value, onValueChange, ...rest }: AmountInputProps) {
  return (
    <Input
      {...rest}
      prefix="Rs"
      amount
      inputMode="numeric"
      autoComplete="off"
      value={value === null ? "" : formatCount(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        onValueChange(digits === "" ? null : parseRs(digits));
      }}
    />
  );
}

export interface ComboboxOption {
  value: string;
  label: string;
  /** Right-aligned detail, e.g. an account code. */
  hint?: string;
  /** Extra search terms. */
  keywords?: string[];
  /** Shown but can't be chosen (a long Select's disabled option). */
  disabled?: boolean;
}

export interface ComboboxProps {
  label?: ReactNode;
  required?: boolean;
  help?: ReactNode;
  error?: ReactNode;
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  /** A class on the box itself (className goes on the field around it). */
  triggerClassName?: string;
  /** The label beside a 32px box, as Field's inline. */
  inline?: boolean;
  /** Called with the typed text, so a long list (students) can be searched on the server; the options are still filtered as typed. */
  onSearchChange?: (search: string) => void;
  /** Names the box when it has no visible label (a filter in a toolbar). */
  "aria-label"?: string;
  title?: string;
}

/** The option's own value follows this mark in cmdk's item value, so it keeps items apart without being searched. */
const VALUE_MARK = "\u0001";

/**
 * Every typed word must be found in the option's label or hint; options whose label starts with the text come first.
 * cmdk's fuzzy default also matched scattered letters and the internal id, so "1101" listed 1201 and 1301 and
 * "office" listed Staff fines first, and a "nothing matches" note could never show (test run F-141).
 */
export function comboboxFilter(value: string, search: string, keywords?: string[]): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const text = `${value.split(VALUE_MARK)[0] ?? ""} ${(keywords ?? []).join(" ")}`.toLowerCase();
  if (!q.split(/\s+/).every((w) => text.includes(w))) return 0;
  return text.startsWith(q) ? 1 : 0.5;
}

/** Searchable select for long lists (accounts, students, classes). Type to filter, arrows to move, Enter to pick. */
export function Combobox({
  label,
  required,
  help,
  error,
  options,
  value,
  onValueChange,
  // The same words as a long Select (select.tsx), which shows this list: one dropdown, one wording (audit, 07-Dec-2026).
  placeholder = "Choose…",
  searchPlaceholder = "Type to find",
  emptyText = "Nothing matches",
  disabled,
  className,
  triggerClassName,
  inline,
  onSearchChange,
  "aria-label": ariaLabel,
  title,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Field label={label} required={required} help={help} error={error} inline={inline} className={className}>
      {(c) => (
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button
              id={c.id}
              type="button"
              disabled={disabled}
              className={cx("mtb-select", "mtb-combobox-trigger", c.invalid && "is-invalid", !current && "is-placeholder", triggerClassName)}
              aria-invalid={c.invalid || undefined}
              aria-describedby={c.describedBy}
              aria-haspopup="listbox"
              aria-expanded={open}
              {...(ariaLabel ? { "aria-label": ariaLabel } : {})}
              {...(title ? { title } : {})}
            >
              {current?.label ?? placeholder}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="mtb-popover mtb-combobox" align="start" sideOffset={6}>
              {/* A list searched on the server (onSearchChange) is already the matches: a student found by the father's CNIC has no CNIC in its label. */}
              <Command label={typeof label === "string" ? label : (ariaLabel ?? "Options")} filter={comboboxFilter} shouldFilter={!onSearchChange}>
                <Command.Input className="mtb-input" placeholder={searchPlaceholder} autoFocus {...(onSearchChange ? { onValueChange: onSearchChange } : {})} />
                <Command.List>
                  <Command.Empty>{emptyText}</Command.Empty>
                  {options.map((o) => (
                    <Command.Item
                      key={o.value}
                      value={`${o.label} ${o.hint ?? ""}${VALUE_MARK}${o.value}`}
                      {...(o.keywords ? { keywords: o.keywords } : {})}
                      data-checked={o.value === value}
                      {...(o.disabled ? { disabled: true } : {})}
                      onSelect={() => {
                        onValueChange(o.value);
                        setOpen(false);
                      }}
                    >
                      <span style={{ flex: 1 }}>{o.label}</span>
                      {o.hint && <span className="mtb-combobox-hint mtb-num">{o.hint}</span>}
                      {o.value === value && <Icon name="check" />}
                    </Command.Item>
                  ))}
                </Command.List>
              </Command>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </Field>
  );
}
