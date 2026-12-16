import { ref, watch } from 'vue'

export const THEMES = [
  { id: 'nordic-light', label: 'Nordic Light', dark: false },
  { id: 'desert-light', label: 'Desert Light', dark: false },
  { id: 'earth-light', label: 'Earth Light', dark: false },
  { id: 'frost', label: 'Frost', dark: true },
  { id: 'cyberpunk', label: 'Cyberpunk', dark: true },
  { id: 'midnight', label: 'Midnight', dark: true },
  { id: 'forest', label: 'Forest', dark: true },
  { id: 'sakura', label: 'Sakura', dark: true },
  { id: 'true-black', label: 'True Black', dark: true },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

const STORAGE_KEY = 'my-notes-theme'
const saved = (localStorage.getItem(STORAGE_KEY) as ThemeId | null) ?? 'nordic-light'
export const activeTheme = ref<ThemeId>(
  THEMES.some((t) => t.id === saved) ? saved : 'nordic-light',
)

function applyTheme(id: ThemeId) {
  const html = document.documentElement
  for (const t of THEMES) {
    html.classList.remove(`theme-${t.id}`)
  }
  if (id !== 'nordic-light') {
    html.classList.add(`theme-${id}`)
  }
  localStorage.setItem(STORAGE_KEY, id)
}

applyTheme(activeTheme.value)
watch(activeTheme, applyTheme)
