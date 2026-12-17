<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { activeLang, setLang, t } from '../stores/i18n'
import { activeTheme, THEMES } from '../stores/theme'

const emit = defineEmits<{ (e: 'close'): void }>()
</script>

<template>
  <div class="backdrop" @click.self="emit('close')">
    <div class="modal">
      <header class="modal-header">
        <h3>{{ t.settings }}</h3>
        <button class="icon-btn" title="Close" @click="emit('close')">
          <X :size="18" />
        </button>
      </header>

      <div class="section">
        <div class="section-title">{{ t.language }}</div>
        <div class="lang-row">
          <button
            class="theme-btn"
            :class="{ active: activeLang === 'en' }"
            @click="setLang('en')"
          >
            English
          </button>
          <button
            class="theme-btn"
            :class="{ active: activeLang === 'de' }"
            @click="setLang('de')"
          >
            Deutsch
          </button>
        </div>
      </div>

      <div class="section">
        <div class="section-title">{{ t.colorTheme }}</div>
        <div class="theme-grid">
          <button
            v-for="t in THEMES"
            :key="t.id"
            class="theme-btn"
            :class="{ active: activeTheme === t.id, dark: t.dark }"
            @click="activeTheme = t.id"
          >
            <span class="theme-dot" :style="{ background: t.color }" />
            {{ t.label }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.modal {
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
  width: min(460px, 92vw);
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  border: 1px solid var(--theme-border);
}
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.modal-header h3 {
  margin: 0;
}
.icon-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-secondary, #64748b);
}
.section-title {
  font-size: 0.85rem;
  font-weight: 600;
  margin-bottom: 0.6rem;
  color: var(--text-secondary, #475569);
}
.lang-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}
.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}
.theme-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.55rem 0.5rem;
  border-radius: 8px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-column);
  color: var(--theme-text-main);
  font-size: 0.82rem;
  cursor: pointer;
}
.theme-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  flex-shrink: 0;
}
.theme-btn.active {
  border-color: var(--accent, #4f46e5);
  box-shadow: 0 0 0 2px var(--accent, #4f46e5);
  font-weight: 600;
}
</style>
