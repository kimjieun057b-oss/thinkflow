import type { Metadata } from "next";

import { AppShell } from "@/components/shell/app-shell";
import { listProjects } from "@/lib/local-store/project-data";
import { GuideView } from "./guide-view";

// 이 프로젝트의 페이지는 로컬 파일을 매 요청마다 읽어서(Local Agent Bridge) 본질적으로
// 동적이다(next.config.ts 참고) — 이 페이지도 listProjects()로 로컬 파일을 읽으므로,
// 빌드 시점에 정적 HTML로 프리렌더링하지 않고 매 요청 렌더링으로 고정한다.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ThinkFlow — 사용자 가이드",
};

export default async function GuidePage() {
  const projects = await listProjects();

  return (
    <AppShell projects={projects} crumb="GUIDE" title="사용자 가이드">
      <GuideView />
    </AppShell>
  );
}
