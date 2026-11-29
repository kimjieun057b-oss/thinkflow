"use client";

import { useCallback, useRef, useState, type ChangeEvent } from "react";
import { FileUpIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Card } from "@/types/project";
import type { Task } from "@/types/task";
import type { CardProposal } from "@/lib/validations/card-proposal";

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "요청에 실패했습니다.");
  }
  return data as T;
}

type Step = "upload" | "analyzing" | "review" | "failed";

/**
 * 기획 문서(.md/.pdf)를 업로드해 Claude Code CLI로 분석하고, 제안된 카드 목록
 * 중 사용자가 선택한 것만 일괄 생성한다. 분석 결과는 사용자가 "선택한 카드
 * 추가"를 누르기 전까지 cards.json에 전혀 반영되지 않는다 (AI 제안은 승인
 * 전까지 확정 반영하지 않는다 — must-follow-checklist.md 항목 8).
 */
export function ImportDocDialog({
  open,
  onOpenChange,
  projectId,
  cardCount,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  cardCount: number;
  onImported: (cards: Card[]) => void;
}) {
  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState<string | null>(null);
  const [docPath, setDocPath] = useState<string | null>(null);
  const [proposals, setProposals] = useState<CardProposal[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    setStep("upload");
    setFileName(null);
    setDocPath(null);
    setProposals([]);
    setSelected(new Set());
    setError(null);
    setSubmitting(false);
  }, []);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) reset();
      onOpenChange(next);
    },
    [onOpenChange, reset],
  );

  const pollTask = useCallback((taskId: string) => {
    const tick = async () => {
      try {
        const { task: polled } = await requestJson<{ task: Task }>(
          `/api/bridge/projects/${projectId}/tasks/${taskId}`,
        );
        if (polled.status === "running") {
          pollTimer.current = setTimeout(tick, 2000);
          return;
        }
        if (polled.status === "success") {
          try {
            const parsed = JSON.parse(polled.resultText || "[]") as CardProposal[];
            setProposals(parsed);
            setSelected(new Set(parsed.map((_, i) => i)));
            setStep("review");
          } catch {
            setError("AI 응답을 해석하지 못했습니다.");
            setStep("failed");
          }
        } else {
          setError(polled.error || "문서 분석에 실패했습니다.");
          setStep("failed");
        }
      } catch {
        pollTimer.current = setTimeout(tick, 3000);
      }
    };
    void tick();
  }, [projectId]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setFileName(file.name);
    setStep("analyzing");

    try {
      const body = new FormData();
      body.append("file", file);
      const { task: started, docPath: savedPath } = await requestJson<{
        task: Task;
        docPath: string;
      }>(`/api/bridge/projects/${projectId}/docs/import`, { method: "POST", body });
      setDocPath(savedPath);
      pollTask(started.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "업로드에 실패했습니다.");
      setStep("failed");
    }
  }

  function toggleSelected(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function handleAddSelected() {
    const chosen = proposals.filter((_, i) => selected.has(i));
    if (chosen.length === 0) return;

    setSubmitting(true);
    setError(null);
    try {
      const { cards } = await requestJson<{ cards: Card[] }>(
        `/api/bridge/projects/${projectId}/cards/batch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cards: chosen.map((proposal, i) => ({
              title: proposal.title,
              description: proposal.description,
              completionCriteria: proposal.completionCriteria,
              todos: proposal.todos,
              position: { x: (cardCount + i) * 40, y: (cardCount + i) * 20 },
              relatedDocPaths: docPath ? [docPath] : [],
            })),
          }),
        },
      );
      onImported(cards);
      handleOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "카드 생성에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>문서로 카드 생성</DialogTitle>
          <DialogDescription>
            기획 문서(.md, .pdf)를 업로드하면 Claude Code가 분석해 카드 후보를 제안합니다. 선택한
            카드만 캔버스에 추가됩니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          {step === "upload" && (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground hover:bg-muted">
              <FileUpIcon className="size-5" />
              파일을 선택하세요 (.md, .pdf)
              <input
                type="file"
                accept=".md,.markdown,.pdf"
                className="hidden"
                onChange={handleFileChange}
              />
            </label>
          )}

          {step === "analyzing" && (
            <p className="text-sm text-muted-foreground">
              {fileName ? `"${fileName}" 분석 중입니다...` : "분석 중입니다..."}
            </p>
          )}

          {step === "review" && (
            <ScrollArea className="max-h-80 rounded-lg border border-border">
              <div className="flex flex-col divide-y divide-border">
                {proposals.map((proposal, index) => (
                  <label
                    key={index}
                    className="flex items-start gap-2 p-3 text-sm hover:bg-muted/50"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-primary"
                      checked={selected.has(index)}
                      onChange={() => toggleSelected(index)}
                    />
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-foreground">{proposal.title}</span>
                      {proposal.description && (
                        <span className="line-clamp-2 text-xs text-muted-foreground">
                          {proposal.description}
                        </span>
                      )}
                      {proposal.todos.length > 0 && (
                        <span className="text-[11px] text-muted-foreground">
                          Todo {proposal.todos.length}개
                        </span>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </ScrollArea>
          )}

          {step === "failed" && <p className="text-sm text-destructive">{error}</p>}
          {step !== "failed" && error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          {step === "review" && (
            <Button onClick={handleAddSelected} disabled={selected.size === 0 || submitting}>
              {submitting ? "추가 중..." : `선택한 카드 추가 (${selected.size})`}
            </Button>
          )}
          {step === "failed" && (
            <Button variant="outline" onClick={reset}>
              다시 시도
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
