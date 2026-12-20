/**
 * Reusable UI component boundary (CP-07 / CP-09 / CP-10 / CP-11 / CP-16).
 */
export { AppShell } from "./layout/AppShell";
export { Breadcrumbs } from "./layout/Breadcrumbs";
export { ShellLoadingState } from "./layout/ShellLoadingState";
export { WorkflowRouteView } from "./layout/WorkflowRouteView";
export * from "./imports";
export * from "./manual";
export * from "./workspace";
export * from "./ui";
export const COMPONENT_LAYER = "ui-components" as const;
