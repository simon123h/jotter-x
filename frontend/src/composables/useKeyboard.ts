import { type Ref } from "vue";
import { onKeyStroke } from "./useEvent";
import type { Task } from "../stores/vault";

interface UseKeyboardOptions {
  hasProject: () => boolean;
  isModalOpen: () => boolean;
  isBulkModalOpen: () => boolean;
  columns: () => Array<{ key: string; tasks: Task[] }>;
  isListLayout?: () => boolean;
  filteredTasks: () => Task[];
  focusedTaskId: Ref<string | null>;
  selectedIds: Ref<Set<string>>;
  targetIds: Ref<string[]>;
  onQuickAdd: () => void;
  onFocusSearch: () => void;
  onToggleShortcuts: () => void;
  onCloseModals: () => void;
  onOpenTask: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onBulkUpdate: (updates: Partial<Task>) => void;
  onOpenBulkTags: () => void;
  onOpenBulkColor: () => void;
  onOpenBulkPick: (mode: "column" | "project" | "priority") => void;
  onOpenBulkDate: (mode: "due" | "plan") => void;
}

function isTypingInInput(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function useKeyboard(opts: UseKeyboardOptions) {
  onKeyStroke("q", (e) => {
    if (isTypingInInput(e) || opts.isModalOpen() || !opts.hasProject()) return;
    e.preventDefault();
    opts.onQuickAdd();
  });

  onKeyStroke("/", (e) => {
    if (isTypingInInput(e) || opts.isModalOpen()) return;
    e.preventDefault();
    opts.onFocusSearch();
  });

  onKeyStroke("?", (e) => {
    if (isTypingInInput(e) || opts.isModalOpen()) return;
    e.preventDefault();
    opts.onToggleShortcuts();
  });

  onKeyStroke("Escape", () => {
    if (opts.isModalOpen()) {
      opts.onCloseModals();
    } else if (opts.selectedIds.value.size > 0) {
      opts.selectedIds.value = new Set();
    } else if (opts.focusedTaskId.value) {
      opts.focusedTaskId.value = null;
    } else if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });

  let focusedColKey: string | null = null;

  function moveFocus(dir: "up" | "down" | "left" | "right") {
    const cols = opts.columns().filter((c) => c.tasks.length > 0);
    if (!cols.length) return;

    let cIdx = -1;
    let tIdx = -1;
    if (opts.focusedTaskId.value) {
      if (focusedColKey !== null) {
        const preferred = cols.findIndex((c) => c.key === focusedColKey);
        if (preferred !== -1) {
          const idx = cols[preferred].tasks.findIndex((t) => t.id === opts.focusedTaskId.value);
          if (idx !== -1) {
            cIdx = preferred;
            tIdx = idx;
          }
        }
      }
      if (cIdx === -1) {
        for (let i = 0; i < cols.length; i++) {
          const idx = cols[i].tasks.findIndex((t) => t.id === opts.focusedTaskId.value);
          if (idx !== -1) {
            cIdx = i;
            tIdx = idx;
            break;
          }
        }
      }
    }

    if (cIdx === -1) {
      focusedColKey = cols[0].key;
      opts.focusedTaskId.value = cols[0].tasks[0].id;
      return;
    }

    const col = cols[cIdx];
    const listMode = opts.isListLayout?.() ?? false;

    if (dir === "up" || dir === "down") {
      const step = dir === "down" ? 1 : -1;
      const nextIdx = tIdx + step;
      if (nextIdx >= 0 && nextIdx < col.tasks.length) {
        focusedColKey = col.key;
        opts.focusedTaskId.value = col.tasks[nextIdx].id;
      } else if (listMode) {
        const nextCol = cols[cIdx + step];
        if (nextCol) {
          focusedColKey = nextCol.key;
          opts.focusedTaskId.value = dir === "down" ? nextCol.tasks[0].id : nextCol.tasks[nextCol.tasks.length - 1].id;
        }
      }
    } else {
      const step = dir === "right" ? 1 : -1;
      const nextCol = cols[cIdx + step];
      if (nextCol) {
        focusedColKey = nextCol.key;
        opts.focusedTaskId.value = nextCol.tasks[0].id;
      }
    }
  }

  onKeyStroke(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"], (e) => {
    if (isTypingInInput(e) || opts.isModalOpen()) return;
    e.preventDefault();
    const map = {
      ArrowDown: "down",
      ArrowUp: "up",
      ArrowLeft: "left",
      ArrowRight: "right",
    } as const;
    moveFocus(map[e.key as keyof typeof map]);
  });

  onKeyStroke(" ", (e) => {
    if (isTypingInInput(e) || opts.isModalOpen() || !opts.focusedTaskId.value) return;
    e.preventDefault();
    const next = new Set(opts.selectedIds.value);
    if (next.has(opts.focusedTaskId.value)) next.delete(opts.focusedTaskId.value);
    else next.add(opts.focusedTaskId.value);
    opts.selectedIds.value = next;
  });

  onKeyStroke(["Enter", "e"], (e) => {
    if (isTypingInInput(e) || opts.isModalOpen() || !opts.focusedTaskId.value) return;
    const target = opts.filteredTasks().find((t) => t.id === opts.focusedTaskId.value);
    if (target) {
      e.preventDefault();
      opts.onOpenTask(target);
    }
  });

  onKeyStroke("V", (e) => {
    if (isTypingInInput(e) || opts.isModalOpen()) return;
    if (opts.selectedIds.value.size > 0) {
      e.preventDefault();
      opts.onBulkUpdate({ status: "done" });
      return;
    }
    const target = opts.filteredTasks().find((t) => t.id === opts.focusedTaskId.value);
    if (target) {
      e.preventDefault();
      opts.onToggleDone(target);
    }
  });

  onKeyStroke(["t", "c", "m", "p", "P", "d", "s", "A", "0", "1", "2", "3", "4"], (e) => {
    if (isTypingInInput(e) || opts.isModalOpen() || opts.isBulkModalOpen() || opts.targetIds.value.length === 0) {
      return;
    }
    e.preventDefault();
    if (e.key === "t") opts.onOpenBulkTags();
    else if (e.key === "c") opts.onOpenBulkColor();
    else if (e.key === "m") opts.onOpenBulkPick("column");
    else if (e.key === "p") opts.onOpenBulkPick("priority");
    else if (e.key === "P") opts.onOpenBulkPick("project");
    else if (e.key === "d") opts.onOpenBulkDate("due");
    else if (e.key === "s") opts.onOpenBulkDate("plan");
    else if (e.key === "A") opts.onBulkUpdate({ status: "archive" });
    else if (e.key === "0") opts.onBulkUpdate({ priority: "none" });
    else if (e.key === "1") opts.onBulkUpdate({ priority: "urgent" });
    else if (e.key === "2") opts.onBulkUpdate({ priority: "high" });
    else if (e.key === "3") opts.onBulkUpdate({ priority: "medium" });
    else if (e.key === "4") opts.onBulkUpdate({ priority: "low" });
  });
}
