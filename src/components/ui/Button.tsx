"use client";

import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "soft" | "white" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export function buttonClass({
  variant = "primary",
  size = "md",
  full = false,
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  className?: string;
}) {
  const variants: Record<ButtonVariant, string> = {
    primary: "",
    secondary: "cp-btn-secondary",
    soft: "cp-btn-soft",
    white: "cp-btn-white",
    danger: "cp-btn-danger",
  };
  const sizes: Record<ButtonSize, string> = {
    sm: "cp-btn-sm",
    md: "",
    lg: "cp-btn-lg",
  };
  return ["cp-btn", variants[variant], sizes[size], full ? "cp-btn-full" : "", className]
    .filter(Boolean)
    .join(" ");
}

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  loading?: boolean;
  children: ReactNode;
  className?: string;
};

type ButtonAsButton = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> & {
    href?: undefined;
  };

type ButtonAsLink = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className" | "href"> & {
    href: string;
  };

export type ButtonProps = ButtonAsButton | ButtonAsLink;

/** The one shared button for the new look: primary, secondary, soft, white & danger. */
export function Button(props: ButtonProps) {
  const { variant = "primary", size = "md", full = false, loading = false, children, className = "", ...rest } = props;
  const classes = buttonClass({ variant, size, full, className });

  if ("href" in props && typeof props.href === "string") {
    const { href, ...anchorRest } = rest as Omit<ButtonAsLink, "children" | "className" | "variant" | "size" | "full" | "loading">;
    return (
      <Link href={props.href} className={classes} {...anchorRest}>
        {children}
      </Link>
    );
  }

  const buttonRest = rest as Omit<ButtonAsButton, "children" | "className" | "variant" | "size" | "full" | "loading">;
  return (
    <button {...buttonRest} type={buttonRest.type || "button"} className={classes} disabled={loading || buttonRest.disabled}>
      {loading && <Loader2 className="cp-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
