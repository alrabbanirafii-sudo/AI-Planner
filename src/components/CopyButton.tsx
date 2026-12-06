"use client";

import React, { useState } from "react";
import { CheckIcon, CopyIcon } from "@/components/Icons";

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  variant?: "primary" | "secondary" | "ghost";
}

export function CopyButton({
  text,
  label = "Salin",
  copiedLabel = "Tersalin",
  className = "",
  variant = "secondary",
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const variantClasses =
    variant === "primary"
      ? "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] border border-transparent"
      : variant === "ghost"
      ? "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] border border-transparent"
      : "bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)]";

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-md text-xs font-semibold transition-colors ${variantClasses} ${className}`}
    >
      {copied ? (
        <CheckIcon className="w-3.5 h-3.5 text-[var(--success)]" />
      ) : (
        <CopyIcon className="w-3.5 h-3.5" />
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
