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
import { FolderBrowserDialog } from "@/components/shared/folder-browser-dialog";
import "./edit-project-dialog.css";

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
  const [techStack, setTechStack] = useState(project.techStack);
  const [designSystem, setDesignSystem] = useState(project.designSystem);
  const [rootPath, setRootPath] = useState(project.rootPath);
  const [rootPathChangeAck, setRootPathChangeAck] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [testCommands, setTestCommands] = useState<TestCommand[]>(project.testCommands);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const rootPathChanged = rootPath.trim() !== project.rootPath;

  useEffect(() => {
    if (open) {
      setName(project.name);
      setGoal(project.goal);
      setTechStack(project.techStack);
      setDesignSystem(project.designSystem);
      setRootPath(project.rootPath);
      setRootPathChangeAck(false);
      setTestCommands(project.testCommands);
      setError(null);
      setConfirmingDelete(false);
    }
  }, [
    open,
    project.name,
    project.goal,
    project.techStack,
    project.designSystem,
    project.rootPath,
    project.testCommands,
  ]);

  async function handleDelete() {
    setDeleting(true);
    setError(null);

    try {
      const response = await fetch(`/api/bridge/projects/${project.id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setError(typeof data?.error === "string" ? data.error : "프로젝트 삭제에 실패했습니다.");
        return;
      }

      toast.success("프로젝트가 목록에서 삭제되었습니다. 로컬 파일은 그대로 남아 있습니다.");
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("프로젝트 삭제 중 오류가 발생했습니다.");
    } finally {
      setDeleting(false);
    }
  }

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
        body: JSON.stringify({
          name,
          goal,
          techStack,
          designSystem,
          testCommands: validTestCommands,
          rootPath: rootPathChanged ? rootPath.trim() : undefined,
        }),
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
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md tf-epdScroll">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>프로젝트 정보 수정</DialogTitle>
            <DialogDescription>프로젝트명·목표·로컬 경로를 수정합니다.</DialogDescription>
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
              <Label htmlFor={`edit-techStack-${project.id}`}>기술 스택</Label>
              <p className="text-xs text-muted-foreground">
                직접 작성하거나, 워크스페이스의 &ldquo;문서로 카드 생성&rdquo;에서 PRD 분석
                결과로 채울 수 있습니다. 개발 작업 시 프로젝트 CLAUDE.md에 반영됩니다.
              </p>
              <Textarea
                id={`edit-techStack-${project.id}`}
                value={techStack}
                onChange={(e) => setTechStack(e.target.value)}
                placeholder={"예: Frontend: Next.js + TypeScript\nDB: PostgreSQL"}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`edit-designSystem-${project.id}`}>디자인 시스템</Label>
              <Textarea
                id={`edit-designSystem-${project.id}`}
                value={designSystem}
                onChange={(e) => setDesignSystem(e.target.value)}
                placeholder="예: 색상 토큰, 타이포그래피, 컴포넌트 규칙 등"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`edit-rootPath-${project.id}`}>로컬 경로</Label>
              <div className="flex gap-1.5">
                <Input
                  id={`edit-rootPath-${project.id}`}
                  value={rootPath}
                  onChange={(e) => {
                    setRootPath(e.target.value);
                    setRootPathChangeAck(false);
                  }}
                  placeholder="프로젝트 코드가 있는 폴더의 절대 경로"
                  required
                  className="flex-1"
                />
                <Button type="button" variant="outline" onClick={() => setBrowserOpen(true)}>
                  찾아보기
                </Button>
              </div>
              {rootPathChanged && (
                <label className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={rootPathChangeAck}
                    onChange={(e) => setRootPathChangeAck(e.target.checked)}
                  />
                  <span>
                    경로를 바꾸면 기존 폴더({project.rootPath})가 새 경로로 옮겨집니다. 대상
                    폴더가 비어 있으면 통째로 옮기고, 이미 다른 코드가 있으면 카드 데이터
                    (project.json 등)만 그 코드 폴더 안으로 옮겨 붙입니다(코드는 건드리지
                    않습니다). 이미 같은 프로젝트가 그 자리에 있으면 등록 정보만 맞춥니다.
                    확인했습니다.
                  </span>
                </label>
              )}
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
            <div className="flex flex-col gap-1.5 border-t pt-4">
              <Label className="text-destructive">프로젝트 삭제</Label>
              <p className="text-xs text-muted-foreground">
                목록에서만 제거됩니다. 로컬 폴더의 파일(카드, 문서 등)은 삭제되지 않습니다.
              </p>
              {confirmingDelete ? (
                <div className="flex items-center gap-2">
                  <p className="flex-1 text-sm text-destructive">정말 삭제하시겠습니까?</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleting}
                  >
                    취소
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={handleDelete}
                    disabled={deleting}
                  >
                    {deleting ? "삭제 중..." : "삭제 확인"}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit text-destructive hover:text-destructive"
                  onClick={() => setConfirmingDelete(true)}
                  disabled={submitting}
                >
                  <TrashIcon className="size-3.5" />
                  프로젝트 삭제
                </Button>
              )}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting || deleting}
            >
              취소
            </Button>
            <Button
              type="submit"
              disabled={
                submitting ||
                deleting ||
                name.trim().length === 0 ||
                rootPath.trim().length === 0 ||
                (rootPathChanged && !rootPathChangeAck)
              }
            >
              {submitting ? "저장 중..." : "저장"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <FolderBrowserDialog
      open={browserOpen}
      onOpenChange={setBrowserOpen}
      initialPath={rootPath}
      onSelect={(path) => {
        setRootPath(path);
        setRootPathChangeAck(false);
      }}
    />
    </>
  );
}
