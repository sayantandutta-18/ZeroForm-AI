import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components";
import { getPublicEnv } from "@/lib/env.public";
import "./globals.css";

const publicEnv = getPublicEnv();

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.appUrl),
  applicationName: publicEnv.appName,
  title: {
    default: `${publicEnv.appName} — Multimodal Academic Operations Workspace`,
    template: `%s | ${publicEnv.appName}`,
  },
  description:
    "Adaptive institutional planning workspace for CBCS timetables, student arrangements, exam seating, and faculty schedules.",
  openGraph: {
    type: "website",
    siteName: publicEnv.appName,
    title: `${publicEnv.appName} — Multimodal Academic Operations Workspace`,
    description:
      "Scan documents, state constraints, manipulate visual cards, and validate schedules deterministically.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f1e36",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="institutional-light">
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <AppShell appName={publicEnv.appName} demoMode={publicEnv.demoMode}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
