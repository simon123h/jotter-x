import { ref, watch } from "vue";

export const THEMES = [
  { id: "nordic-light", label: "Nordic Light", dark: false, color: "#1d4ed8" },
  { id: "desert-light", label: "Desert Amber", dark: false, color: "#c2410c" },
  { id: "earth-light", label: "Earth & Moss", dark: false, color: "#15803d" },
  { id: "frost", label: "Nordic Frost", dark: true, color: "#38bdf8" },
  { id: "cyberpunk", label: "Cyberpunk Neon", dark: true, color: "#ec4899" },
  { id: "midnight", label: "Midnight Violet", dark: true, color: "#6366f1" },
  { id: "forest", label: "Emerald Forest", dark: true, color: "#22c55e" },
  { id: "sakura", label: "Sakura Rose", dark: true, color: "#f472b6" },
  { id: "true-black", label: "True Black", dark: true, color: "#000000" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const STORAGE_KEY = "my-notes-theme";
const saved = (localStorage.getItem(STORAGE_KEY) as ThemeId | null) ?? "nordic-light";
export const activeTheme = ref<ThemeId>(THEMES.some((t) => t.id === saved) ? saved : "nordic-light");

function applyTheme(id: ThemeId) {
  const html = document.documentElement;
  for (const t of THEMES) {
    html.classList.remove(`theme-${t.id}`);
  }
  if (id !== "nordic-light") {
    html.classList.add(`theme-${id}`);
  }
  localStorage.setItem(STORAGE_KEY, id);
}

applyTheme(activeTheme.value);
watch(activeTheme, applyTheme);
