"use client";

import { useState } from "react";
import Link from "next/link";
import { PencilIcon } from "lucide-react";

import type { ProjectMeta } from "@/types/project";
import { EditProjectDialog } from "@/components/dashboard/edit-project-dialog";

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

/** 대시보드의 프로젝트 카드. 카드를 클릭하면 워크스페이스로 이동하고, 연필 아이콘을 클릭하면 이동 없이 수정 다이얼로그가 열린다. */
export function ProjectCard({ project }: { project: ProjectMeta }) {
  const [editOpen, setEditOpen] = useState(false);

  return (
    <>
      <Link href={`/projects/${project.id}`} className="tf-projectNode">
        <button
          type="button"
          className="tf-projectEditBtn"
          aria-label="프로젝트 정보 수정"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setEditOpen(true);
          }}
        >
          <PencilIcon className="size-3" />
        </button>
        <div className="tf-nodeKicker">PROJECT</div>
        <div className="tf-nodeTitle">{project.name}</div>
        <div className="tf-nodeDesc">{project.goal || "목표가 아직 입력되지 않았습니다."}</div>
        <span className="tf-nodeFooter">{formatDate(project.updatedAt)}</span>
      </Link>
      <EditProjectDialog project={project} open={editOpen} onOpenChange={setEditOpen} />
    </>
  );
}
