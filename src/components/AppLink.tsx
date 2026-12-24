"use client";

import React from "react";
import { useRouter } from "next/navigation";

interface AppLinkProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  href: string;
}

export function AppLink({
  href,
  onClick,
  className = "",
  children,
  ...rest
}: AppLinkProps) {
  const router = useRouter();

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    router.push(href);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`cursor-pointer ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
