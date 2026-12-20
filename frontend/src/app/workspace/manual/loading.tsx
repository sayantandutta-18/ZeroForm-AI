import { Skeleton, SkeletonText } from "@/components/ui";

export default function WorkspaceManualLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading manual data entry">
      <div className="rounded-xl border border-border-subtle bg-surface p-6">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="mt-3 h-8 w-80 max-w-full" />
        <div className="mt-3 max-w-2xl">
          <SkeletonText lines={2} />
        </div>
      </div>
      <div className="rounded-xl border border-border-subtle bg-surface p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="mt-4 h-40 w-full" />
      </div>
    </div>
  );
}
