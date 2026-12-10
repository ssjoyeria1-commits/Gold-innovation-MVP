"use client";

import { useState, useSyncExternalStore } from "react";

type Option = { id: string; label: string };
const WHO_KEY = "gi-alista";

/** Quién alista: se recuerda en este celular para no elegirlo en cada pieza. */
export function useWho(users: Option[]) {
  const stored = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    () => window.localStorage.getItem(WHO_KEY),
    () => null,
  );
  const [picked, setPicked] = useState<string | null>(null);
  const who = picked ?? (stored && users.some((u) => u.id === stored) ? stored : users[0]?.id ?? "");
  const set = (id: string) => {
    setPicked(id);
    window.localStorage.setItem(WHO_KEY, id);
  };
  return [who, set] as const;
}

