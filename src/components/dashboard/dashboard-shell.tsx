import Link from "next/link";

import type { ProjectMeta } from "@/types/project";
import { AppShell } from "@/components/shell/app-shell";
import { NewProjectButton } from "@/components/dashboard/new-project-button";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function DashboardShell({ projects }: { projects: ProjectMeta[] }) {
  return (
    <AppShell
      projects={projects}
      crumb="PROJECTS"
      title="ThinkFlow 프로젝트 대시보드"
      topbarAction={
        <NewProjectButton className="tf-btn tf-btnDark">＋ 새 프로젝트</NewProjectButton>
      }
    >
      <section className="tf-workspace-overview">
        <section className="tf-center">
          <div className="tf-centerHead">
            <div>
              <h1>프로젝트 구조</h1>
              <p>등록된 프로젝트를 한눈에 확인하고, 선택해 설계 워크스페이스를 엽니다.</p>
            </div>
            <div className="tf-summary">
              <div>
                <b>{projects.length}</b>프로젝트
              </div>
            </div>
          </div>

          <div className="tf-canvas">
            <div className="tf-canvasNote">
              PROJECT OVERVIEW · 프로젝트를 선택하면 설계 워크스페이스가 열립니다.
            </div>
            <div className="tf-rootWrap">
              <div className="tf-rootNode">
                <div className="tf-nodeKicker">ROOT · WORKSPACE</div>
                <div className="tf-nodeTitle">ThinkFlow</div>
                <div className="tf-nodeDesc">로컬 프로젝트 설계 워크스페이스</div>
              </div>
              {projects.length > 0 ? (
                <>
                  <div className="tf-trunk" />
                  <div className="tf-branchRow">
                    {projects.map((project) => (
                      <div key={project.id} className="tf-branchItem">
                        <Link href={`/projects/${project.id}`} className="tf-projectNode">
                          <div className="tf-nodeKicker">PROJECT</div>
                          <div className="tf-nodeTitle">{project.name}</div>
                          <div className="tf-nodeDesc">
                            {project.goal || "목표가 아직 입력되지 않았습니다."}
                          </div>
                          <span className="tf-nodeFooter">{formatDate(project.updatedAt)}</span>
                        </Link>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="tf-emptyCanvas">
                  <p>등록된 프로젝트가 없습니다.</p>
                  <NewProjectButton className="tf-btn tf-btnDark">
                    ＋ 새 프로젝트 만들기
                  </NewProjectButton>
                </div>
              )}
            </div>
          </div>

          <div className="tf-centerFooter">
            <span>프로젝트를 클릭하면 설계 워크스페이스가 열립니다.</span>
            <div className="tf-legend">
              <span>
                <i className="tf-legendDot" />
                로컬 프로젝트
              </span>
            </div>
          </div>
        </section>
      </section>
    </AppShell>
  );
}
