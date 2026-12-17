export interface ParsedQuickAdd {
  title: string;
  tags: string[];
  priority: string;
  due_date: string | null;
  planned_date: string | null;
}

const TOKEN_RE = /(?:^|\s)(!(?:low|medium|high|urgent)|due:\d{4}-\d{2}-\d{2}|plan:\S+|#[A-Za-z0-9_-]+)(?=\s|$)/gi;

export function parseQuickAdd(raw: string): ParsedQuickAdd {
  const tags: string[] = [];
  let priority = "none";
  let due_date: string | null = null;
  let planned_date: string | null = null;

  const title = raw
    .replace(TOKEN_RE, (_m, tok: string) => {
      if (tok.startsWith("!")) {
        priority = tok.slice(1).toLowerCase();
      } else if (tok.toLowerCase().startsWith("due:")) {
        due_date = tok.slice(4);
      } else if (tok.toLowerCase().startsWith("plan:")) {
        planned_date = tok.slice(5);
      } else if (tok.startsWith("#")) {
        tags.push(tok.slice(1).toLowerCase());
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
