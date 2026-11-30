"use client";

import { useState, type ReactNode } from "react";

import { NewProjectChoiceDialog } from "./new-project-choice-dialog";

/** 대시보드/사이드바의 "새 프로젝트" 버튼. 클릭하면 직접 등록/파일로 등록을 먼저 고르게 한다. */
export function NewProjectButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      <NewProjectChoiceDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
