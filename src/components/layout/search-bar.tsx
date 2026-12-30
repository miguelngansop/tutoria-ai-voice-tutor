"use client";

import { Search, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function SearchBar({
  placeholder = "Search…",
  className,
}: {
  placeholder?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-full border border-line bg-surface px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]",
        className
      )}
    >
      <Search className="h-[18px] w-[18px] text-faint" />
      <input
        placeholder={placeholder}
        className="w-full bg-transparent text-[15px] outline-none placeholder:text-faint"
      />
    </div>
  );
}

export function Chip({
  children,
  active = false,
  hasCaret = true,
}: {
  children: React.ReactNode;
  active?: boolean;
  hasCaret?: boolean;
}) {
  return (
    <button
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors",
        active
          ? "border-transparent bg-night text-on-night"
          : "border-line bg-surface text-muted hover:text-ink hover:border-line-strong"
      )}
    >
      {children}
      {hasCaret && <ChevronDown className="h-3.5 w-3.5 opacity-60" />}
    </button>
  );
}
