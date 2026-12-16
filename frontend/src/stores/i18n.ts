import { computed, ref } from 'vue'

export type Lang = 'en' | 'de'

const STORAGE_KEY = 'my-notes-lang'
const saved = localStorage.getItem(STORAGE_KEY)
export const activeLang = ref<Lang>(saved === 'de' ? 'de' : 'en')

export function setLang(lang: Lang) {
  activeLang.value = lang
  localStorage.setItem(STORAGE_KEY, lang)
}

const MESSAGES = {
  en: {
    settings: 'Settings',
    language: 'Language',
    colorTheme: 'Color Theme',
    newProject: 'New project',
    addTask: 'Add task',
    filterPlaceholder: 'Filter (text, #tag, !priority) — press /',
    recent7d: 'Recent 7d',
    review7d: 'Review 7d',
    planToday: 'Planned today',
    dueToday: 'Due this week',
    planOverdue: 'Overdue',
    selected: 'selected',
    column: 'Column',
    project: 'Project',
    priority: 'Priority',
    color: 'Color',
    tag: 'Tag',
    done: 'Done',
    archive: 'Archive',
    delete: 'Delete',
  },
  de: {
    settings: 'Einstellungen',
    language: 'Sprache',
    colorTheme: 'Farbschema',
    newProject: 'Neues Projekt',
    addTask: 'Aufgabe',
    filterPlaceholder: 'Filtern (Text, #Tag, !Priorität) — Taste /',
    recent7d: 'Neu 7T',
    review7d: 'Rückblick 7T',
    planToday: 'Heute',
    dueToday: 'Fällig diese Woche',
    planOverdue: 'Überfällig',
    selected: 'ausgewählt',
    column: 'Spalte',
    project: 'Projekt',
    priority: 'Priorität',
    color: 'Farbe',
    tag: 'Tag',
    done: 'Erledigt',
    archive: 'Archiv',
    delete: 'Löschen',
  },
} as const

export const t = computed(() => MESSAGES[activeLang.value])
