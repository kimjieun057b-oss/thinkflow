"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** "모두 삭제" 전에 한 번 더 확인한다 — 카드 수가 많아질수록 되돌릴 수 없는 전체 삭제라서. */
export function ClearAllCardsDialog({
  open,
  onOpenChange,
  cardCount,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cardCount: number;
  onConfirm: () => Promise<void>;
}) {
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>모든 카드 삭제</DialogTitle>
          <DialogDescription>
            이 프로젝트의 카드 {cardCount}개와 카드 사이의 모든 연결이 삭제됩니다. 되돌릴 수
            없습니다.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            취소
          </Button>
          <Button variant="destructive" onClick={() => void handleConfirm()} disabled={submitting}>
            {submitting ? "삭제 중..." : "모두 삭제"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
