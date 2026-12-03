"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** 모든 프로젝트에 공통으로 적용되는 규칙/제약사항(마크다운)을 편집하는 다이얼로그.
 * 저장하면 등록된 모든 프로젝트의 CLAUDE.md에 즉시 반영된다. */
export function CommonRulesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setError(null);
      setLoading(true);
      try {
        const res = await fetch("/api/bridge/common-rules");
        const data = await res.json();
        if (!cancelled) setContent(typeof data?.content === "string" ? data.content : "");
      } catch {
        if (!cancelled) setError("공통 규칙을 불러오지 못했습니다.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/bridge/common-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "공통 규칙 저장에 실패했습니다.");
        return;
      }

      toast.success("공통 규칙이 저장되었습니다. 등록된 모든 프로젝트에 반영됩니다.");
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("공통 규칙 저장 중 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>공통 규칙 · 제약사항</DialogTitle>
            <DialogDescription>
              모든 프로젝트에 공통으로 적용되는 규칙/제약사항을 마크다운으로 작성합니다. 저장하면
              등록된 모든 프로젝트의 CLAUDE.md에 즉시 반영됩니다.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5 py-2">
            <Label htmlFor="common-rules-content">공통 규칙 (마크다운)</Label>
            <Textarea
              id="common-rules-content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={loading}
              rows={12}
              placeholder={"예: - 모든 API 응답은 Zod로 검증한다.\n- 삭제/배포는 명시적 승인 없이 실행하지 않는다."}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              취소
            </Button>
            <Button type="submit" disabled={submitting || loading}>
              {submitting ? "저장 중..." : "저장"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
