import { createApp } from "vue";
import { createPinia } from "pinia";
import "./styles/themes.css";
import "./stores/theme";
import App from "./App.vue";
import { router } from "./router";

createApp(App).use(createPinia()).use(router).mount("#app");
