import type { Metadata } from "next";
import Link from "next/link";
import { ShellLoadingState } from "@/components";
import { LandingPageContent } from "@/components/landing/LandingPageContent";
import { getPublicEnv } from "@/lib/env.public";
import { getSafeEnvSummary, getServerEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ZeroForm AI — Multimodal Academic Operations Workspace",
  description:
    "Scan documents, state scheduling constraints, adjust visual plans, and validate outputs deterministically across four academic workflows.",
  robots: {
    index: true,
    follow: true,
  },
};

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const publicEnv = getPublicEnv();
  const safeRuntime = getSafeEnvSummary(getServerEnv());
  const params = await searchParams;
  const simulate = typeof params.simulate === "string" ? params.simulate : undefined;

  if (publicEnv.demoMode && simulate === "error") {
    throw new Error("Simulated route error boundary check.");
  }

  if (publicEnv.demoMode && simulate === "loading") {
    return (
      <div className="space-y-4">
        <ShellLoadingState label="Simulated loading state preview..." />
        <div>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            Exit Loading Preview
          </Link>
        </div>
      </div>
    );
  }

  return (
    <LandingPageContent
      appName={publicEnv.appName}
      persistenceProvider={safeRuntime.persistenceProvider}
      aiProvider={safeRuntime.aiProvider}
    />
  );
}
