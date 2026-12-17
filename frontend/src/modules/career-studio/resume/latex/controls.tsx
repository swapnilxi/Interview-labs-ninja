import type { ComponentProps, ReactNode } from "react";
import AppIcon from "@/components/ui/AppIcon";

const icons = {
  arrow: "ArrowRightIcon",
  briefcase: "BriefcaseIcon",
  check: "CheckIcon",
  doc: "DocumentTextIcon",
  download: "ArrowDownTrayIcon",
  plus: "PlusIcon",
  refresh: "ArrowPathIcon",
  spark: "SparklesIcon",
};

export function Icon({ name, size }: { name: keyof typeof icons; size: number }) {
  return <span aria-hidden="true"><AppIcon name={icons[name]} size={size} /></span>;
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: "ghost" | "sub";
  size?: "sm";
  loading?: boolean;
  href?: string;
  download?: string;
};

export function Button({ variant, size, loading, href, download, children, disabled, className = "", ...props }: ButtonProps) {
  const classes = [
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 font-semibold focus-ring disabled:opacity-50",
    size === "sm" ? "text-xs" : "text-sm",
    variant ? "border-border bg-card text-foreground hover:bg-muted" : "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
    className,
  ].join(" ");
  if (href) return <a className={classes} href={href} download={download}>{children}</a>;
  return <button type="button" className={classes} disabled={disabled || loading} aria-busy={loading} {...props}>
    {loading ? <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" aria-hidden="true" /> : null}
    {children}
  </button>;
}

export function Card({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return <section className="lab-card min-w-0 p-4">
    {title && (
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-base font-semibold text-foreground">{title}</h2>
        {action}
      </header>
    )}
    {children}
  </section>;
}

export function Chip({ children }: { tone?: "accent"; children: ReactNode }) {
  return <span className="rounded-md bg-primary/10 px-2 py-1 text-xs text-foreground">{children}</span>;
}

export function KV({ rows }: { rows: [string, string][] }) {
  return <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
    {rows.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="min-w-0 break-words">{value || "—"}</dd>
      </div>
    ))}
  </dl>;
}
