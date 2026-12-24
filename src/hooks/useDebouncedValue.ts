import { useEffect, useState } from "react";

/**
 * Returns a debounced copy of `value` after `delayMs` (default 350ms).
 * Keeps controlled input typing instant while deferring heavy list filtering or cache work.
 */
export function useDebouncedValue<T>(value: T, delayMs = 350): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debouncedValue;
}
