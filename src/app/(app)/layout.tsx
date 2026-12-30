import { Sidebar } from "@/components/layout/sidebar";
import { CommandPalette } from "@/components/command-palette";
import { MobileTopBar, BottomNav } from "@/components/layout/mobile-nav";
import { demoMode } from "@/lib/demo";
import { getTranslations } from "next-intl/server";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = await getTranslations("common");
  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-night focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:text-on-night"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <MobileTopBar />
        {demoMode && (
          <p className="border-b border-line bg-surface-2 px-4 py-1.5 text-center text-[12px] text-muted">
            {t("demoNotice")}
          </p>
        )}
        <main id="main" className="scrollbar-thin flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1180px] px-4 pb-24 pt-6 sm:px-8 lg:pb-7 lg:pt-7">
            {children}
          </div>
        </main>
      </div>
      <BottomNav />
      <CommandPalette />
    </div>
  );
}
