import { useEffect, useState } from "react";

/**
 * The value once it has stopped changing for `ms`. Search boxes put this, not the raw text, into a query key, so a
 * request goes out when the user pauses rather than on every keystroke (audit, 07-Dec-2026). An empty value applies at
 * once, so clearing a search shows the full list straight away.
 */
export function useDebouncedValue<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (value === "" || value === undefined || value === null) {
      setSettled(value);
      return;
    }
    const id = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return settled;
}
