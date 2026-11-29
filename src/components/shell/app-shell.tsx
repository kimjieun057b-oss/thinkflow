import type { ReactNode } from "react";

import type { ProjectMeta } from "@/types/project";
import { AppSidebar } from "./sidebar";
import "./app-shell.css";

export function AppShell({
  projects,
  activeProjectId,
  crumb,
  title,
  topbarAction,
  children,
}: {
  projects: ProjectMeta[];
  activeProjectId?: string | null;
  crumb: string;
  title: string;
  topbarAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="tf-shell">
      <AppSidebar projects={projects} activeProjectId={activeProjectId} />
      <main className="tf-main">
        <header className="tf-topbar">
          <div>
            <div className="tf-crumb">{crumb}</div>
            <div className="tf-title">{title}</div>
          </div>
          {topbarAction}
        </header>
        {children}
      </main>
    </div>
  );
}
