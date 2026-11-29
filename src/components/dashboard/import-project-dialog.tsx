"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ImportProjectDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [rootPath, setRootPath] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/bridge/projects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rootPath }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "프로젝트를 불러오지 못했습니다.");
        return;
      }

      setRootPath("");
      onOpenChange(false);
      router.push(`/projects/${data.project.id}`);
      router.refresh();
    } catch {
      setError("프로젝트를 불러오는 중 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>기존 프로젝트 폴더 불러오기</DialogTitle>
            <DialogDescription>
              다른 컴퓨터에서 git clone 등으로 받아온 프로젝트 폴더(project.json이 들어 있는
              폴더)의 전체 경로를 입력하세요. 이 컴퓨터의 ThinkFlow에 그대로 등록됩니다.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5 py-4">
            <Label htmlFor="import-root-path">폴더 경로</Label>
            <Input
              id="import-root-path"
              value={rootPath}
              onChange={(e) => setRootPath(e.target.value)}
              placeholder="예: C:\Users\이름\ThinkFlowProjects\jobfolio-잡폴리오"
              autoFocus
              required
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={submitting || rootPath.trim().length === 0}>
              {submitting ? "불러오는 중..." : "불러오기"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
