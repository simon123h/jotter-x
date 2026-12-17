import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "home", component: App },
    { path: "/projects/:projectId", name: "project", component: App },
  ],
});
