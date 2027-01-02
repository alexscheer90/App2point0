import { useEffect, useRef, useState } from "react";

const STORAGE_PREFIX = "maction:ui:";

function readStored<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * A tab, filter or picker value that survives leaving the screen and coming
 * back in the same app session. Used with the existing scroll restore so the
 * page returns exactly as the reader left it.
 */
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => readStored(key, initial));
  const keyRef = useRef(key);

  // The same page component can stay mounted when a route param changes.
  if (keyRef.current !== key) {
    keyRef.current = key;
    setValue(readStored(key, initial));
  }

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    } catch {
      // Private mode or full storage: the screen still works in memory.
    }
  }, [key, value]);

  return [value, setValue] as const;
}
