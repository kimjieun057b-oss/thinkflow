"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon, TrashIcon } from "lucide-react";
import { toast } from "sonner";

import type { ProjectMeta, TestCommand } from "@/types/project";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

const DEFAULT_TEST_TIMEOUT_MS = 120_000;

function newTestCommand(): TestCommand {
  return { id: crypto.randomUUID(), label: "", command: "", timeoutMs: DEFAULT_TEST_TIMEOUT_MS };
}

/** 프로젝트 카드의 연필 아이콘으로 열리는, 프로젝트명/목표 수정 다이얼로그. */
export function EditProjectDialog({
  project,
  open,
  onOpenChange,
}: {
  project: ProjectMeta;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [goal, setGoal] = useState(project.goal);
  const [testCommands, setTestCommands] = useState<TestCommand[]>(project.testCommands);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(project.name);
      setGoal(project.goal);
      setTestCommands(project.testCommands);
      setError(null);
    }
  }, [open, project.name, project.goal, project.testCommands]);

  function updateTestCommand(id: string, patch: Partial<TestCommand>) {
    setTestCommands((prev) => prev.map((tc) => (tc.id === id ? { ...tc, ...patch } : tc)));
  }

  function removeTestCommand(id: string) {
    setTestCommands((prev) => prev.filter((tc) => tc.id !== id));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      // 이름이나 명령을 아직 안 채운 중간 입력 행은 저장하지 않고 조용히 뺀다.
      const validTestCommands = testCommands.filter(
        (tc) => tc.label.trim().length > 0 && tc.command.trim().length > 0,
      );
      const response = await fetch(`/api/bridge/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, goal, testCommands: validTestCommands }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "프로젝트 수정에 실패했습니다.");
        return;
      }

      toast.success("프로젝트 정보가 수정되었습니다.");
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("프로젝트 수정 중 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>프로젝트 정보 수정</DialogTitle>
            <DialogDescription>프로젝트명과 목표를 수정합니다.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`edit-name-${project.id}`}>프로젝트명</Label>
              <Input
                id={`edit-name-${project.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="프로젝트 이름을 작성해주세요."
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`edit-goal-${project.id}`}>목표</Label>
              <Textarea
                id={`edit-goal-${project.id}`}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="이 프로젝트로 해결하려는 문제나 목표를 적어 주세요."
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label>테스트 명령 (허용 목록)</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setTestCommands((prev) => [...prev, newTestCommand()])}
                >
                  <PlusIcon className="size-3.5" />
                  추가
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                AI가 테스트를 실행할 때 이 목록에 있는 명령만 고를 수 있습니다. 임의의 셸 명령은
                받지 않습니다.
              </p>
              {testCommands.length === 0 && (
                <p className="text-xs text-muted-foreground">등록된 테스트 명령이 없습니다.</p>
              )}
              {testCommands.map((tc) => (
                <div key={tc.id} className="flex items-center gap-1.5">
                  <Input
                    value={tc.label}
                    onChange={(e) => updateTestCommand(tc.id, { label: e.target.value })}
                    placeholder="이름 (예: 단위 테스트)"
                    className="w-28 shrink-0"
                  />
                  <Input
                    value={tc.command}
                    onChange={(e) => updateTestCommand(tc.id, { command: e.target.value })}
                    placeholder="명령 (예: npm test)"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-destructive"
                    onClick={() => removeTestCommand(tc.id)}
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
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
            <Button type="submit" disabled={submitting || name.trim().length === 0}>
              {submitting ? "저장 중..." : "저장"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
