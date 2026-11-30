"use client";

import { useCallback, useRef, useState, type ChangeEvent } from "react";
import { FileUpIcon, XIcon } from "lucide-react";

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
import type { Card, CardConnection } from "@/types/project";
import type { Task } from "@/types/task";
import type { CardConnectionProposal, CardProposal } from "@/lib/validations/card-proposal";

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "요청에 실패했습니다.");
  }
  return data as T;
}

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

type Step = "select" | "analyzing" | "review" | "failed";

/** 기획 문서(.md/.pdf)를 업로드해 분석하고, 사용자가 선택한 카드 제안만 일괄 생성한다. */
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
  onImported: (cards: Card[], connections: CardConnection[]) => void;
}) {
  const [step, setStep] = useState<Step>("select");
  const [files, setFiles] = useState<File[]>([]);
  const [docPaths, setDocPaths] = useState<string[]>([]);
  const [proposals, setProposals] = useState<CardProposal[]>([]);
  const [connectionProposals, setConnectionProposals] = useState<CardConnectionProposal[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    setStep("select");
    setFiles([]);
    setDocPaths([]);
    setProposals([]);
    setConnectionProposals([]);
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
            const parsed = JSON.parse(polled.resultText || "{}") as {
              cards: CardProposal[];
              connections: CardConnectionProposal[];
            };
            setProposals(parsed.cards);
            setConnectionProposals(parsed.connections);
            setSelected(new Set(parsed.cards.map((_, i) => i)));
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

  // 파일 선택창을 열 때마다(다른 폴더에서 더 추가하는 경우 포함) 선택된 파일을 기존 목록에
  // 더한다 — 즉시 업로드하지 않고, 사용자가 "확인"을 눌렀을 때만 분석을 시작한다.
  function handleFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;

    setError(null);
    setFiles((prev) => {
      const existingKeys = new Set(prev.map(fileKey));
      const toAdd = picked.filter((file) => !existingKeys.has(fileKey(file)));
      return [...prev, ...toAdd];
    });
  }

  function handleRemoveFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleConfirmFiles() {
    if (files.length === 0) return;

    setError(null);
    setStep("analyzing");

    try {
      const body = new FormData();
      for (const file of files) body.append("file", file);
      const { task: started, docPaths: savedPaths } = await requestJson<{
        task: Task;
        docPaths: string[];
      }>(`/api/bridge/projects/${projectId}/docs/import`, { method: "POST", body });
      setDocPaths(savedPaths);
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
    const selectedIndexes = proposals
      .map((_, i) => i)
      .filter((i) => selected.has(i));
    if (selectedIndexes.length === 0) return;

    setSubmitting(true);
    setError(null);
    try {
      const { cards } = await requestJson<{ cards: Card[] }>(
        `/api/bridge/projects/${projectId}/cards/batch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cards: selectedIndexes.map((proposalIndex, i) => {
              const proposal = proposals[proposalIndex];
              return {
                title: proposal.title,
                description: proposal.description,
                completionCriteria: proposal.completionCriteria,
                todos: proposal.todos,
                position: { x: (cardCount + i) * 40, y: (cardCount + i) * 20 },
                relatedDocPaths: docPaths,
              };
            }),
          }),
        },
      );

      // 원래 제안 배열의 인덱스 → 방금 생성된 카드 id. 선택하지 않은 카드를 가리키던
      // 연결 제안은 자연히 매핑에서 빠져 걸러진다.
      const cardIdByProposalIndex = new Map(
        selectedIndexes.map((proposalIndex, i) => [proposalIndex, cards[i].id]),
      );
      const connectionInputs = connectionProposals
        .map((proposal) => {
          const sourceCardId = cardIdByProposalIndex.get(proposal.from);
          const targetCardId = cardIdByProposalIndex.get(proposal.to);
          if (!sourceCardId || !targetCardId) return null;
          return { sourceCardId, targetCardId, edgeType: proposal.edgeType };
        })
        .filter((input): input is NonNullable<typeof input> => input !== null);

      let connections: CardConnection[] = [];
      if (connectionInputs.length > 0) {
        const result = await requestJson<{ connections: CardConnection[] }>(
          `/api/bridge/projects/${projectId}/connections/batch`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ connections: connectionInputs }),
          },
        );
        connections = result.connections;
      }

      onImported(cards, connections);
      handleOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "카드 생성에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  const selectedConnectionCount = connectionProposals.filter(
    (proposal) => selected.has(proposal.from) && selected.has(proposal.to),
  ).length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>문서로 카드 생성</DialogTitle>
          <DialogDescription>
            기획 문서(.md, .pdf)를 하나 이상 첨부하면 Claude Code가 종합 분석해 카드 후보와
            카드 사이 연결까지 함께 제안합니다. 선택한 카드와, 그 카드들 사이의 연결만 캔버스에
            추가됩니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          {step === "select" && (
            <>
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground hover:bg-muted">
                <FileUpIcon className="size-5" />
                파일을 선택하세요 (.md, .pdf, 여러 개·여러 폴더에서 추가 가능)
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".md,.markdown,.pdf"
                  multiple
                  className="hidden"
                  onChange={handleFilesSelected}
                />
              </label>

              {files.length > 0 && (
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                  {files.map((file, index) => (
                    <li
                      key={`${fileKey(file)}-${index}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span className="truncate text-foreground">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(index)}
                        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={`${file.name} 제거`}
                      >
                        <XIcon className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {step === "analyzing" && (
            <p className="text-sm text-muted-foreground">
              {files.length > 0
                ? `${files.map((file) => `"${file.name}"`).join(", ")} 분석 중입니다...`
                : "분석 중입니다..."}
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
          {step === "select" && (
            <Button onClick={() => void handleConfirmFiles()} disabled={files.length === 0}>
              확인 ({files.length}개 파일)
            </Button>
          )}
          {step === "review" && (
            <Button onClick={handleAddSelected} disabled={selected.size === 0 || submitting}>
              {submitting
                ? "추가 중..."
                : selectedConnectionCount > 0
                  ? `선택한 카드 추가 (${selected.size}개, 연결 ${selectedConnectionCount}개)`
                  : `선택한 카드 추가 (${selected.size}개)`}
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
