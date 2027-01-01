import type { ReactNode } from "react";
import { link } from "./navigate";
// The compact header is the single-line bar of the advanced editors.
export function Header({
  title,
  compact = false,
  actions,
  children,
}: {
  title: string;
  compact?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className={"pageHeader" + (compact ? " compact" : "")}>
      <a className="back" {...link("/")}>
        <span aria-hidden>←</span> All templates
      </a>
      <div className="titleRow">
        <h1>{title}</h1>
        {actions && <div className="headerActions">{actions}</div>}
      </div>
      {!compact && children && <p>{children}</p>}
    </header>
  );
}
