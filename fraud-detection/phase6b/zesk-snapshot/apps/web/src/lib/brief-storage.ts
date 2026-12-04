export type Entry = { title: string; href: string };
export type Collection = "saved" | "recent" | "searches";

export function load(kind: Collection): Entry[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem("zesk-" + kind) ?? "[]");
    return Array.isArray(entries) ? entries.filter(e => e && typeof e.title === "string" && typeof e.href === "string" && /^\/(campaigns\/[^/?#]+|discover\?[^#]*)$/.test(e.href)) : [];
  } catch { return []; }
}

export function store(kind: Collection, entries: Entry[]) {
  try {
    localStorage.setItem("zesk-" + kind, JSON.stringify(entries.slice(0, 12)));
    return true;
  } catch { return false; }
}

