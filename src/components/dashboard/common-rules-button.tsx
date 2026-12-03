"use client";

import { useState, type ReactNode } from "react";

import { CommonRulesDialog } from "./common-rules-dialog";

/** 대시보드의 "공통 규칙" 버튼. 클릭하면 모든 프로젝트에 공통 적용되는 규칙 편집 모달을 연다. */
export function CommonRulesButton({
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
      <CommonRulesDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
