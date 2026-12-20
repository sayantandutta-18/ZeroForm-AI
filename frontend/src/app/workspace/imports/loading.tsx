import { Skeleton, SkeletonText } from "@/components/ui";

export default function WorkspaceImportsLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading CSV import workspace">
      <div className="rounded-xl border border-border-subtle bg-surface p-6">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-3 h-8 w-80 max-w-full" />
        <div className="mt-3 max-w-2xl">
          <SkeletonText lines={2} />
        </div>
      </div>
      <div className="rounded-xl border border-border-subtle bg-surface p-6">
        <Skeleton className="h-5 w-52" />
        <Skeleton className="mt-4 h-32 w-full" />
      </div>
    </div>
  );
}
