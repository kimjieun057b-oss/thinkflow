"use client";

import { useRouter } from "next/navigation";
import { FileUpIcon, PencilLineIcon } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** "새 프로젝트" 진입점에서 직접 입력 / 파일 업로드 중 어떤 방식으로 시작할지 먼저 고른다. */
export function NewProjectChoiceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();

  function go(path: string) {
    onOpenChange(false);
    router.push(path);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>새 프로젝트 만들기</DialogTitle>
          <DialogDescription>어떤 방식으로 시작할지 선택하세요.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          <button
            type="button"
            onClick={() => go("/projects/new")}
            className="flex items-start gap-3 rounded-lg border border-border p-4 text-left transition hover:border-primary hover:bg-muted"
          >
            <PencilLineIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">직접 등록</span>
              <span className="text-sm text-muted-foreground">
                이름과 목표를 입력해 빈 프로젝트를 새로 만듭니다.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => go("/projects/new/file")}
            className="flex items-start gap-3 rounded-lg border border-border p-4 text-left transition hover:border-primary hover:bg-muted"
          >
            <FileUpIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">파일로 등록</span>
              <span className="text-sm text-muted-foreground">
                ThinkFlow에서 내보낸 파일(.json)을 업로드해 카드까지 함께 불러옵니다.
              </span>
            </span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
