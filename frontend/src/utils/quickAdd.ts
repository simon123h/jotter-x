export interface ParsedQuickAdd {
  title: string;
  tags: string[];
  priority: string;
  due_date: string | null;
  planned_date: string | null;
}

const P_MAP: Record<string, string> = {
  p0: "none",
  p1: "urgent",
  p2: "high",
  p3: "medium",
  p4: "low",
};

const TOKEN_RE = /(?:^|\s)(!(?:none|low|medium|high|urgent)|[!/]?p[0-4]|due:\d{4}-\d{2}-\d{2}|plan:\S+|#[A-Za-z0-9_-]+)(?=\s|$)/gi;

export function parseQuickAdd(raw: string): ParsedQuickAdd {
  const tags: string[] = [];
  let priority = "none";
  let due_date: string | null = null;
  let planned_date: string | null = null;

  const title = raw
    .replace(TOKEN_RE, (_m, tok: string) => {
      const lower = tok.toLowerCase();
      const pKey = lower.startsWith("!") || lower.startsWith("/") ? lower.slice(1) : lower;
      if (pKey in P_MAP) {
        priority = P_MAP[pKey];
      } else if (lower.startsWith("!")) {
        priority = lower.slice(1);
      } else if (lower.startsWith("due:")) {
        due_date = tok.slice(4);
      } else if (lower.startsWith("plan:")) {
        planned_date = tok.slice(5);
      } else if (tok.startsWith("#")) {
        tags.push(lower.slice(1));
      }
      return "";
    })
    .trim();

  return {
    title: title || "Untitled Task",
    tags,
    priority,
    due_date,
    planned_date,
  };
}
