"use client";

import { useState } from "react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./Card";
import { Dialog } from "./Dialog";
import { DropdownMenu } from "./DropdownMenu";
import { Input } from "./Input";
import { Select } from "./Select";
import { Skeleton, SkeletonText } from "./Skeleton";
import { DataTable, type TableColumn } from "./Table";
import { Tabs } from "./Tabs";
import { ToastContainer, useToast } from "./Toast";
import { Tooltip } from "./Tooltip";

interface SampleCourseRow {
  code: string;
  title: string;
  credits: number;
  status: "Validated" | "Needs Review";
}

const SAMPLE_COURSES: readonly SampleCourseRow[] = [
  { code: "CS-301", title: "Algorithms & Complexity", credits: 4, status: "Validated" },
  { code: "EC-214", title: "Digital Signal Systems", credits: 3, status: "Needs Review" },
];

const TABLE_COLUMNS: readonly TableColumn<SampleCourseRow>[] = [
  { key: "code", header: "Code", render: (row) => <span className="font-mono">{row.code}</span> },
  { key: "title", header: "Course Title", render: (row) => row.title },
  { key: "credits", header: "Credits", render: (row) => row.credits },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <Badge variant={row.status === "Validated" ? "success" : "warning"}>{row.status}</Badge>
    ),
  },
];

export function PrimitivesShowcase() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [lastAction, setLastAction] = useState("None yet");
  const [courseCode, setCourseCode] = useState("CS-301");
  const [term, setTerm] = useState("fall-2026");
  const { toasts, pushToast, dismissToast } = useToast(5000);

  return (
    <section aria-labelledby="primitives-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="primitives-heading" className="text-base font-semibold text-ink">
            UI Primitives Library (CP-11)
          </h2>
          <p className="text-xs text-ink-secondary">
            Accessible buttons, inputs, selects, dialogs, tabs, cards, badges, tooltips, tables,
            dropdowns, toasts, and skeletons.
          </p>
        </div>
        <Badge variant="accent">12 Primitives Ready</Badge>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Buttons, Badges, Tooltip &amp; Dropdown</CardTitle>
            <CardDescription>
              Consistent variants, disabled/loading states, and keyboard-accessible actions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() =>
                  pushToast({
                    title: "Validation check queued",
                    description: "Synthetic UI toast demonstration.",
                    variant: "success",
                  })
                }
              >
                Show Toast
              </Button>
              <Button variant="secondary" onClick={() => setDialogOpen(true)}>
                Open Dialog
              </Button>
              <Button variant="outline" loading loadingText="Validating...">
                Run Check
              </Button>
              <Button variant="ghost" disabled>
                Disabled
              </Button>
              <Tooltip content="Deterministic rule warnings appear here">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setLastAction("Conflict inspected")}
                >
                  Alert Tooltip
                </Button>
              </Tooltip>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">Draft</Badge>
              <Badge variant="info">Importing</Badge>
              <Badge variant="warning">Needs Review</Badge>
              <Badge variant="success">Validated</Badge>
              <Badge variant="danger">Conflict</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <DropdownMenu
                label="Actions Menu"
                items={[
                  {
                    id: "lock",
                    label: "Lock selected slot",
                    onSelect: () => setLastAction("Lock selected slot"),
                  },
                  {
                    id: "revalidate",
                    label: "Revalidate plan",
                    onSelect: () => setLastAction("Revalidate plan"),
                  },
                  {
                    id: "publish",
                    label: "Publish (disabled in draft)",
                    disabled: true,
                    onSelect: () => undefined,
                  },
                ]}
              />
              <span className="text-xs text-ink-muted">
                Last menu action: <strong className="text-ink">{lastAction}</strong>
              </span>
            </div>
          </CardContent>
          <CardFooter>
            <span className="text-xs text-ink-muted">Keyboard focus rings enabled globally</span>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inputs, Select &amp; Skeletons</CardTitle>
            <CardDescription>
              Explicit label association, error announcements, and loading placeholders.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Sample Course Code"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                hint="Synthetic code for preview"
                error={courseCode.trim() === "" ? "Course code is required." : undefined}
              />
              <Select
                label="Academic Term"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                options={[
                  { value: "fall-2026", label: "Fall 2026" },
                  { value: "spring-2027", label: "Spring 2027" },
                  { value: "archived", label: "Archived Term", disabled: true },
                ]}
                hint="Select active planning term"
              />
            </div>

            <div className="rounded-lg border border-border-subtle bg-canvas p-3">
              <p className="mb-2 text-xs font-medium text-ink-secondary">Skeleton Preview</p>
              <div className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                <div className="flex-1">
                  <SkeletonText lines={2} />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Accessible Tabs &amp; Data Table</CardTitle>
          <CardDescription>
            Use Left/Right arrow keys to switch tabs; table scrolls cleanly on small screens.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            ariaLabel="Primitives data preview"
            items={[
              {
                id: "table",
                label: "Sample Courses Table",
                content: (
                  <DataTable
                    caption="Synthetic sample courses"
                    columns={TABLE_COLUMNS}
                    rows={SAMPLE_COURSES}
                    getRowKey={(row) => row.code}
                  />
                ),
              },
              {
                id: "rules",
                label: "Constraint Summary",
                content: (
                  <p className="text-sm text-ink-secondary">
                    Hard constraints: credit bounds, no room/faculty/group overlap, and locked slot
                    preservation.
                  </p>
                ),
              },
              {
                id: "locked",
                label: "Locked Tab",
                disabled: true,
                content: null,
              },
            ]}
          />
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Confirm Sample Constraint"
        description="Accessible modal dialog with Escape key handling and focus restoration."
        footer={
          <>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setDialogOpen(false);
                pushToast({
                  title: "Dialog confirmed",
                  description: "Focus returned cleanly to the trigger.",
                  variant: "info",
                });
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary">
          High-impact constraints require explicit human confirmation before running deterministic
          schedule generation.
        </p>
      </Dialog>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </section>
  );
}
