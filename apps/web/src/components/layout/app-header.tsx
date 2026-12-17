import { Button } from "@orelvo/web-ui/components/button";
import { ThemeToggle } from "@orelvo/web-ui/components/theme-toggle";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";

import { AiSettingsDialog } from "../shared/ai-settings-dialog";
import { LocaleSwitcher } from "./locale-switcher";
import { MobileNav } from "./mobile-nav";

// lucide-react v1 removed all brand icons (Github included); the upstream guidance
// is to inline an official brand SVG. https://lucide.dev/guide/react/migration-from-v0
function GithubMark({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.293 0 .322.216.694.825.576C20.565 22.092 24 17.595 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export async function AppHeader() {
  const t = await getTranslations("Common");
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-bedrock/90 px-4 backdrop-blur">
      <div className="flex items-center gap-2">
        <MobileNav />
        <Link href="/" className="font-mono text-base font-semibold tracking-tight">
          orelvo-js
        </Link>
      </div>
      <div className="flex items-center gap-1">
        <AiSettingsDialog />
        <LocaleSwitcher />
        <ThemeToggle />
        <Button variant="ghost" size="icon" asChild aria-label={t("github")}>
          <a href="https://github.com/orelvo/orelvo-js" target="_blank" rel="noreferrer">
            <GithubMark className="size-4" />
          </a>
        </Button>
      </div>
    </header>
  );
}
