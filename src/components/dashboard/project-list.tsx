import Link from "next/link";
import { FolderIcon } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProjectMeta } from "@/types/project";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ProjectList({ projects }: { projects: ProjectMeta[] }) {
  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
        <FolderIcon className="size-6" />
        <p>등록된 프로젝트가 없습니다.</p>
        <p className="text-xs">새 프로젝트를 만들어 로컬 폴더에 연결해 보세요.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <Link key={project.id} href={`/projects/${project.id}`}>
          <Card className="h-full transition-colors hover:ring-foreground/20">
            <CardHeader>
              <CardTitle>{project.name}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="line-clamp-2 text-sm text-muted-foreground">
                {project.goal || "목표가 아직 입력되지 않았습니다."}
              </p>
              <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                <span className="truncate" title={project.rootPath}>
                  {project.rootPath}
                </span>
                <span>마지막 수정 {formatDate(project.updatedAt)}</span>
              </div>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}
