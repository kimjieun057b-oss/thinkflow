import Link from "next/link";
import { PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ProjectList } from "@/components/dashboard/project-list";
import { listProjects } from "@/lib/local-store/project-data";

export default async function Home() {
  const projects = await listProjects();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-medium">ThinkFlow</h1>
          <p className="text-sm text-muted-foreground">
            로컬 프로젝트 공간 · 로그인 없이 작업합니다
          </p>
        </div>
        <Button render={<Link href="/projects/new" />}>
          <PlusIcon data-icon="inline-start" />새 프로젝트
        </Button>
      </div>

      <ProjectList projects={projects} />
    </div>
  );
}
