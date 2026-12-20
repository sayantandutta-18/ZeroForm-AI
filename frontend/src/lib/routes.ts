import { WORKFLOW_MODULES } from "../features/index.ts";

export interface NavItem {
  label: string;
  href: string;
  badge: string;
}

export interface BreadcrumbItem {
  label: string;
  href: string;
  isCurrent: boolean;
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { label: "Landing", href: "/", badge: "Public" },
  { label: "Workspace Overview", href: "/workspace", badge: "Hub" },
  { label: "Create Workspace", href: "/workspace/new", badge: "New" },
  { label: "CSV Import", href: "/workspace/imports", badge: "CSV" },
  { label: "Manual Entry", href: "/workspace/manual", badge: "Form" },
] as const;

export const WORKFLOW_NAV_ITEMS: readonly NavItem[] = WORKFLOW_MODULES.map((workflow) => ({
  label: workflow.title,
  href: workflow.href,
  badge: workflow.routeSlug.split("-")[0] ?? "flow",
}));

const ROUTE_LABELS: Record<string, string> = {
  "/": "Home",
  "/workspace": "Workspace",
  "/workspace/new": "Create Workspace",
  "/workspace/imports": "CSV Import",
  "/workspace/manual": "Manual Entry",
  ...Object.fromEntries(WORKFLOW_MODULES.map((workflow) => [workflow.href, workflow.title])),
};

export function getBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const normalized = pathname !== "/" && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === "/") {
    return [{ label: "Home", href: "/", isCurrent: true }];
  }

  const segments = normalized.split("/").filter(Boolean);
  const crumbs: BreadcrumbItem[] = [{ label: "Home", href: "/", isCurrent: false }];

  let currentPath = "";
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (!segment) {
      continue;
    }
    currentPath += `/${segment}`;
    const label = ROUTE_LABELS[currentPath] ?? segment.replace(/-/g, " ");
    crumbs.push({
      label,
      href: currentPath,
      isCurrent: i === segments.length - 1,
    });
  }

  return crumbs;
}
