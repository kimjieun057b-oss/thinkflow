"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpenIcon } from "lucide-react";

import type { ProjectMeta } from "@/types/project";
import { cn } from "@/lib/utils";
import { NewProjectButton } from "@/components/dashboard/new-project-button";
import { ProjectScanDialog } from "@/components/dashboard/project-scan-dialog";

export function AppSidebar({
  projects,
  activeProjectId,
}: {
  projects: ProjectMeta[];
  activeProjectId?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.name.toLowerCase().includes(q));
  }, [projects, query]);

  return (
    <aside className="tf-sidebar">
      <Link href="/" className="tf-brand tf-brandLink">
        <div className="tf-brandmark">T</div>
        <span>ThinkFlow</span>
      </Link>

      <input
        className="tf-search"
        placeholder="⌕  프로젝트 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="tf-sidebarBody">
        <div className="tf-label">MY PROJECTS · {String(projects.length).padStart(2, "0")}</div>
        <div className="tf-projectList">
          {filtered.length === 0 && (
            <div className="tf-emptySide">
              {projects.length === 0 ? "등록된 프로젝트가 없습니다." : "검색 결과가 없습니다."}
            </div>
          )}
          {filtered.map((project) => (
            <Link
              key={project.id}
              href={`/projects/${project.id}`}
              className={cn("tf-sideProject", project.id === activeProjectId && "tf-sideProjectActive")}
            >
              <span className="tf-sideProjectIco">▣</span>
              <span className="tf-treeTitle">{project.name}</span>
            </Link>
          ))}
        </div>
        <NewProjectButton className="tf-addBtn">＋ 새 프로젝트</NewProjectButton>
        <button type="button" className="tf-addBtn" onClick={() => setImportOpen(true)}>
          ⤓ 프로젝트 폴더 스캔
        </button>
      </div>

      <ProjectScanDialog open={importOpen} onOpenChange={setImportOpen} />

      <Link href="/guide" className="tf-guideNavLink">
        <BookOpenIcon className="size-3.5" />
        사용자 가이드
      </Link>

      <div className="tf-local">
        <span className="tf-dot" />
        로컬 프로젝트 공간
        <br />
        <span style={{ paddingLeft: 12 }}>로그인 없이 작업</span>
      </div>
    </aside>
  );
}
