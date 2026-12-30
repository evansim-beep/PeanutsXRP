// Starts the website, and decides which page each address shows.
import { createApp, watch } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import { loadUser, user } from "./api.ts";
import DealPage from "./pages/DealPage.vue";
import HomePage from "./pages/HomePage.vue";
import LoginPage from "./pages/LoginPage.vue";
import NewDealPage from "./pages/NewDealPage.vue";
import "./style.css";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: HomePage, meta: { public: true } }, // the landing page, or My deals after logging in
    { path: "/new", component: NewDealPage },
    { path: "/deal/:id", component: DealPage, meta: { public: true } }, // opened from an invite link
    { path: "/login", component: LoginPage, meta: { public: true } },
    { path: "/:anything(.*)*", redirect: "/" },
  ],
});

await loadUser();

// Someone who came from an invite link goes back to that deal. Only our own deal pages are allowed.
const afterLogin = (next: unknown) => (typeof next === "string" && /^\/deal\/[\w-]+$/.test(next) ? next : "/");

// This only decides what to show. The real protection is the guard on the server.
router.beforeEach((to) => {
  if (!user.value && !to.meta.public) return "/login";
  if (user.value && to.path === "/login") return afterLogin(to.query.next);
});

// After logging in or out, or when the login runs out, go to the right page
watch(user, (now) => {
  const here = router.currentRoute.value;
  if (now && here.path === "/login") router.push(afterLogin(here.query.next));
  if (!now && !here.meta.public) router.push("/login");
});

createApp(App).use(router).mount("#app");
