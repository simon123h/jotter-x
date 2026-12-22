import { createApp } from "vue";
import "./styles/themes.css";
import "./styles/modals.css";
import "./stores/theme";
import App from "./App.vue";
import { router } from "./router";

createApp(App).use(router).mount("#app");
