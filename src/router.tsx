import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from "@tanstack/react-router";
import App from "./App.js";
import { validateWorkspaceSearch } from "./routeUtils.js";

export {
  pathToSpatialView,
  spatialViewToPath,
  validateWorkspaceSearch,
  type AppRoutePath,
  type WorkspaceSearch,
} from "./routeUtils.js";

function RootShell() {
  return (
    <>
      <App />
      <Outlet />
    </>
  );
}

function EmptyPageOutlet() {
  return null;
}

const rootRoute = createRootRoute({
  validateSearch: validateWorkspaceSearch,
  component: RootShell,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: EmptyPageOutlet,
});

const globeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/globe",
  component: EmptyPageOutlet,
});

const blueprintRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/blueprint",
  component: EmptyPageOutlet,
});

const graphRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/graph",
  component: EmptyPageOutlet,
});

const analyticsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/analytics",
  component: EmptyPageOutlet,
});

const vrRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/vr",
  component: EmptyPageOutlet,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  globeRoute,
  blueprintRoute,
  graphRoute,
  analyticsRoute,
  vrRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
