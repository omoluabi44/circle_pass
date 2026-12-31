import type { HTMLAttributes, ReactNode } from "react";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  tone?: "default" | "soft" | "indigo";
  children: ReactNode;
};

/** Shared surface: 1px line, 26px corners, 18–28px inside. */
export function Card({ tone = "default", className = "", children, ...props }: CardProps) {
  const toneClass = tone === "soft" ? "cp-card-soft" : tone === "indigo" ? "cp-card-indigo" : "";
  return (
    <div className={`cp-card ${toneClass} ${className}`} {...props}>
      {children}
    </div>
  );
}

type BadgeTone = "indigo" | "ok" | "no" | "grey";

export function Badge({
  tone = "indigo",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  const toneClass =
    tone === "ok" ? "cp-tag-ok" : tone === "no" ? "cp-tag-no" : tone === "grey" ? "cp-tag-grey" : "";
  return <span className={`cp-tag ${toneClass} ${className}`}>{children}</span>;
}
