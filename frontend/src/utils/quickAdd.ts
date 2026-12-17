export interface ParsedQuickAdd {
  title: string;
  tags: string[];
  priority: string;
  due_date: string | null;
  planned_date: string | null;
  status: string | null;
  matchedTokens: string[];
}

const P_MAP: Record<string, string> = {
  p0: "none",
  p1: "urgent",
  p2: "high",
  p3: "medium",
  p4: "low",
};

const WEEKDAYS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolveSimpleDate(token: string, now = new Date()): string | null {
  const lower = token.toLowerCase();
  if (lower === "today" || lower === "heu") return fmtDate(now);
  if (lower === "tomorrow" || lower === "mor") {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    return fmtDate(d);
  }
  if (lower === "next week") {
    const d = new Date(now);
    d.setDate(d.getDate() + 7);
    return fmtDate(d);
  }
  if (lower in WEEKDAYS) {
    const target = WEEKDAYS[lower];
    const diff = (target - now.getDay() + 7) % 7 || 7;
    const d = new Date(now);
    d.setDate(d.getDate() + diff);
    return fmtDate(d);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(lower)) return lower;
  const dm = /^(\d{1,2})\.(\d{1,2})\.(?:(\d{4}))?$/.exec(lower);
  if (dm) {
    const year = dm[3] ? Number(dm[3]) : now.getFullYear();
    const month = String(Number(dm[2])).padStart(2, "0");
    const day = String(Number(dm[1])).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return null;
}

const TOKEN_RE =
  /(?:^|\s)(!(?:none|low|medium|high|urgent)|[!/]?p[0-4]|due:\d{4}-\d{2}-\d{2}|plan:\S+|#[A-Za-z0-9_-]+|(?:(?:until|bis)\s+|!)?(?:today|heu|tomorrow|mor|next\s+week|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.(?:\d{4})?)|\/[A-Za-z0-9_-]+)(?=\s|$)/gi;

export function parseQuickAdd(raw: string, buckets: string[] = [], ignoredTokens?: Set<string>): ParsedQuickAdd {
  const tags: string[] = [];
  const matchedTokens: string[] = [];
  let priority = "none";
  let due_date: string | null = null;
  let planned_date: string | null = null;
  let status: string | null = null;

  const title = raw
    .replace(TOKEN_RE, (full, tok: string) => {
      const lower = tok.toLowerCase();
      if (ignoredTokens?.has(lower)) return full;
      const pKey = lower.startsWith("!") || lower.startsWith("/") ? lower.slice(1) : lower;
      if (pKey in P_MAP) {
        priority = P_MAP[pKey];
        matchedTokens.push(tok);
        return "";
      }
      if (/^!(?:none|low|medium|high|urgent)$/.test(lower)) {
        priority = lower.slice(1);
        matchedTokens.push(tok);
        return "";
      }
      if (lower.startsWith("due:")) {
        due_date = tok.slice(4);
        matchedTokens.push(tok);
        return "";
      }
      if (lower.startsWith("plan:")) {
        planned_date = tok.slice(5);
        matchedTokens.push(tok);
        return "";
      }
      if (tok.startsWith("#")) {
        tags.push(lower.slice(1));
        matchedTokens.push(tok);
        return "";
      }
      if (tok.startsWith("/")) {
        const match = buckets.find((b) => b.toLowerCase() === lower.slice(1));
        if (match) {
          status = match;
          matchedTokens.push(tok);
          return "";
        }
        return full;
      }

      const isDue = lower.startsWith("!") || /^(?:until|bis)\s+/.test(lower);
      const dateWord = lower.replace(/^(?:!|(?:until|bis)\s+)/, "");
      const resolved = resolveSimpleDate(dateWord);
      if (resolved) {
        if (isDue) due_date = resolved;
        else planned_date = resolved;
        matchedTokens.push(tok);
        return "";
      }
      return full;
    })
    .replace(/\s+/g, " ")
    .trim();

  return {
    title: title || "Untitled Task",
    tags,
    priority,
    due_date,
    planned_date,
    status,
    matchedTokens,
  };
}
