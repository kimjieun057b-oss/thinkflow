"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { FileUpIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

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

  // 서버가 빈 본문이나 JSON이 아닌 응답(오류 페이지 등)을 보내도 "Unexpected end of
  // JSON input" 같은 알 수 없는 에러로 죽지 않도록, 본문을 먼저 텍스트로 읽은 뒤 해석한다.
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `요청에 실패했습니다. (HTTP ${response.status})`;
    throw new Error(message);
  }

  if (data === null) {
    throw new Error("서버 응답을 해석하지 못했습니다.");
  }

  return data as T;
}

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

type Step = "select" | "analyzing" | "review" | "failed";

/** 다이얼로그가 닫혀 있어도 바깥(워크스페이스 상단 버튼)에서 지금 상태를 알 수 있게 알려준다. */
export type ImportDocStatus = "idle" | "analyzing" | "review-ready" | "failed";

function toImportDocStatus(step: Step): ImportDocStatus {
  if (step === "analyzing") return "analyzing";
  if (step === "review") return "review-ready";
  if (step === "failed") return "failed";
  return "idle";
}

interface PendingImport {
  taskId: string;
  docPaths: string[];
  fileNames: string[];
}

function pendingImportKey(projectId: string): string {
  return `thinkflow:import-task:${projectId}`;
}

function readPendingImport(projectId: string): PendingImport | null {
  try {
    const raw = window.localStorage.getItem(pendingImportKey(projectId));
    return raw ? (JSON.parse(raw) as PendingImport) : null;
  } catch {
    return null;
  }
}

function writePendingImport(projectId: string, value: PendingImport): void {
  try {
    window.localStorage.setItem(pendingImportKey(projectId), JSON.stringify(value));
  } catch {
    // localStorage를 못 쓰는 환경이면 새로고침 후 복구만 안 될 뿐, 분석 자체는 서버에서 계속된다.
  }
}

function clearPendingImport(projectId: string): void {
  try {
    window.localStorage.removeItem(pendingImportKey(projectId));
  } catch {
    // ignore
  }
}

/** 기획 문서(.md/.pdf)를 업로드해 분석하고, 사용자가 선택한 카드 제안만 일괄 생성한다. */
export function ImportDocDialog({
  open,
  onOpenChange,
  projectId,
  cardCount,
  currentTechStack,
  currentDesignSystem,
  onImported,
  onProjectInfoApplied,
  onStatusChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  cardCount: number;
  currentTechStack: string;
  currentDesignSystem: string;
  onImported: (cards: Card[], connections: CardConnection[]) => void;
  onProjectInfoApplied?: (techStack: string, designSystem: string) => void;
  onStatusChange?: (status: ImportDocStatus) => void;
}) {
  const [step, setStep] = useState<Step>("select");
  const [files, setFiles] = useState<File[]>([]);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [docPaths, setDocPaths] = useState<string[]>([]);
  const [proposals, setProposals] = useState<CardProposal[]>([]);
  const [connectionProposals, setConnectionProposals] = useState<CardConnectionProposal[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [extractedTechStack, setExtractedTechStack] = useState("");
  const [extractedDesignSystem, setExtractedDesignSystem] = useState("");
  const [applyProjectInfo, setApplyProjectInfo] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef(open);
  // 지금 추적 중인 taskId. 취소/리셋 이후에도 응답이 늦게 도착하는 폴링 요청이 상태를
  // 되살리지 못하도록, tick()은 매번 이 값과 자신이 조회한 id가 같은지 확인한다.
  const activeTaskIdRef = useRef<string | null>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // 다이얼로그가 닫혀 있어도 워크스페이스 상단 버튼이 지금 상태(진행 중/검토 필요/실패)를
  // 반영할 수 있도록, 단계가 바뀔 때마다 바깥으로 알려준다.
  useEffect(() => {
    onStatusChange?.(toImportDocStatus(step));
  }, [step, onStatusChange]);

  const reset = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    activeTaskIdRef.current = null;
    clearPendingImport(projectId);
    setStep("select");
    setFiles([]);
    setFileNames([]);
    setTaskId(null);
    setDocPaths([]);
    setProposals([]);
    setConnectionProposals([]);
    setSelected(new Set());
    setExtractedTechStack("");
    setExtractedDesignSystem("");
    setApplyProjectInfo(true);
    setError(null);
    setSubmitting(false);
    setCancelling(false);
  }, [projectId]);

  // 분석 중/검토 중에 다이얼로그를 닫아도(X, 바깥 클릭, Esc) 되돌리지 않는다 — 분석은 서버에서
  // 계속 진행되고, 다시 열면 이어서 보여준다. 상태를 비우는 건 "취소"/"다시 시도"/추가 완료뿐이다.
  const handleTaskSettled = useCallback(
    (task: Task) => {
      clearPendingImport(projectId);

      if (task.status === "success") {
        try {
          const parsed = JSON.parse(task.resultText || "{}") as {
            cards: CardProposal[];
            connections: CardConnectionProposal[];
            techStack?: string;
            designSystem?: string;
          };
          setProposals(parsed.cards);
          setConnectionProposals(parsed.connections);
          setSelected(new Set(parsed.cards.map((_, i) => i)));
          setExtractedTechStack(parsed.techStack ?? "");
          setExtractedDesignSystem(parsed.designSystem ?? "");
          setStep("review");
          if (!openRef.current) {
            toast.success(
              `문서 분석이 완료되었습니다. 카드 제안 ${parsed.cards.length}개를 확인해 보세요.`,
              { action: { label: "확인하기", onClick: () => onOpenChange(true) } },
            );
          }
        } catch {
          setError("AI 응답을 해석하지 못했습니다.");
          setStep("failed");
        }
        return;
      }

      if (task.status === "cancelled") {
        // 사용자가 직접 취소한 작업 — 조용히 선택 화면으로 돌아간다.
        reset();
        return;
      }

      const message = task.error || "문서 분석에 실패했습니다.";
      setError(message);
      setStep("failed");
      if (!openRef.current) {
        toast.error(`문서 분석에 실패했습니다: ${message}`, {
          action: { label: "자세히 보기", onClick: () => onOpenChange(true) },
        });
      }
    },
    [onOpenChange, projectId, reset],
  );

  const pollTask = useCallback(
    (id: string) => {
      activeTaskIdRef.current = id;
      const tick = async () => {
        // 그 사이 취소/리셋되어 다른(또는 없는) 작업을 추적 중이면 이 응답은 버린다.
        if (activeTaskIdRef.current !== id) return;
        try {
          const { task: polled } = await requestJson<{ task: Task }>(
            `/api/bridge/projects/${projectId}/tasks/${id}`,
          );
          if (activeTaskIdRef.current !== id) return;
          if (polled.status === "running") {
            pollTimer.current = setTimeout(tick, 2000);
            return;
          }
          handleTaskSettled(polled);
        } catch {
          if (activeTaskIdRef.current !== id) return;
          pollTimer.current = setTimeout(tick, 3000);
        }
      };
      void tick();
    },
    [projectId, handleTaskSettled],
  );

  // 마운트 시(새로고침 포함) 이전에 시작해 둔 분석이 아직 남아 있는지 확인하고 이어서 보여준다.
  useEffect(() => {
    const pending = readPendingImport(projectId);
    if (!pending) return;

    let cancelled = false;
    (async () => {
      try {
        const { task } = await requestJson<{ task: Task }>(
          `/api/bridge/projects/${projectId}/tasks/${pending.taskId}`,
        );
        if (cancelled) return;

        setTaskId(pending.taskId);
        setDocPaths(pending.docPaths);
        setFileNames(pending.fileNames);

        if (task.status === "running") {
          setStep("analyzing");
          pollTask(pending.taskId);
          return;
        }
        handleTaskSettled(task);
      } catch {
        if (!cancelled) clearPendingImport(projectId);
      }
    })();

    return () => {
      cancelled = true;
    };
    // 마운트 시 1회만 복구를 시도한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setFileNames(files.map((f) => f.name));

    try {
      const body = new FormData();
      for (const file of files) body.append("file", file);
      const { task: started, docPaths: savedPaths } = await requestJson<{
        task: Task;
        docPaths: string[];
      }>(`/api/bridge/projects/${projectId}/docs/import`, { method: "POST", body });

      setTaskId(started.id);
      setDocPaths(savedPaths);
      writePendingImport(projectId, {
        taskId: started.id,
        docPaths: savedPaths,
        fileNames: files.map((f) => f.name),
      });
      pollTask(started.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "업로드에 실패했습니다.");
      setStep("failed");
    }
  }

  async function handleCancelAnalysis() {
    if (!taskId) {
      reset();
      return;
    }

    setCancelling(true);
    try {
      await requestJson(`/api/bridge/projects/${projectId}/tasks/${taskId}/cancel`, {
        method: "POST",
      });
    } catch {
      // 서버 호출이 실패해도 로컬에서는 추적을 끊는다 — 사용자가 "취소"를 눌렀다는 의도를 존중.
    }
    reset();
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

    let createdCards: Card[];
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
      createdCards = cards;
    } catch (err) {
      setError(err instanceof Error ? err.message : "카드 생성에 실패했습니다.");
      setSubmitting(false);
      return;
    }

    // 원래 제안 배열의 인덱스 → 방금 생성된 카드 id. 선택하지 않은 카드를 가리키던
    // 연결 제안은 자연히 매핑에서 빠져 걸러진다.
    const cardIdByProposalIndex = new Map(
      selectedIndexes.map((proposalIndex, i) => [proposalIndex, createdCards[i].id]),
    );
    const connectionInputs = connectionProposals
      .map((proposal) => {
        const sourceCardId = cardIdByProposalIndex.get(proposal.from);
        const targetCardId = cardIdByProposalIndex.get(proposal.to);
        if (!sourceCardId || !targetCardId) return null;
        return { sourceCardId, targetCardId, edgeType: proposal.edgeType };
      })
      .filter((input): input is NonNullable<typeof input> => input !== null);

    // 카드는 이미 저장됐으니, 이 뒤로는 실패해도 카드 추가 자체를 취소하지 않고 그대로 반영한다.
    let connections: CardConnection[] = [];
    if (connectionInputs.length > 0) {
      try {
        const result = await requestJson<{ connections: CardConnection[] }>(
          `/api/bridge/projects/${projectId}/connections/batch`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ connections: connectionInputs }),
          },
        );
        connections = result.connections;
      } catch (err) {
        onImported(createdCards, []);
        reset();
        onOpenChange(false);
        toast.error(
          err instanceof Error
            ? `카드 ${createdCards.length}개는 추가되었지만 연결 생성에 실패했습니다: ${err.message}`
            : `카드 ${createdCards.length}개는 추가되었지만 연결 생성에 실패했습니다.`,
        );
        setSubmitting(false);
        return;
      }
    }

    if (applyProjectInfo && (extractedTechStack || extractedDesignSystem)) {
      try {
        await requestJson(`/api/bridge/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            techStack: extractedTechStack || undefined,
            designSystem: extractedDesignSystem || undefined,
          }),
        });
        onProjectInfoApplied?.(extractedTechStack, extractedDesignSystem);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? `카드는 추가되었지만 기술 스택/디자인 시스템 반영에 실패했습니다: ${err.message}`
            : "카드는 추가되었지만 기술 스택/디자인 시스템 반영에 실패했습니다.",
        );
      }
    }

    onImported(createdCards, connections);
    reset();
    onOpenChange(false);
    setSubmitting(false);
  }

  const selectedConnectionCount = connectionProposals.filter(
    (proposal) => selected.has(proposal.from) && selected.has(proposal.to),
  ).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
                      <span className="break-all text-foreground">{file.name}</span>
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
            <div className="flex flex-col gap-1.5">
              <p className="text-sm text-muted-foreground">
                {fileNames.length > 0
                  ? `${fileNames.map((name) => `"${name}"`).join(", ")} 분석 중입니다...`
                  : "분석 중입니다..."}
              </p>
              <p className="text-xs text-muted-foreground">
                창을 닫아도 분석은 계속됩니다. 완료되면 알려드립니다.
              </p>
            </div>
          )}

          {step === "review" && (extractedTechStack || extractedDesignSystem) && (
            <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
              {extractedTechStack && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground">기술 스택</span>
                  <p className="whitespace-pre-wrap text-foreground">{extractedTechStack}</p>
                </div>
              )}
              {extractedDesignSystem && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground">디자인 시스템</span>
                  <p className="whitespace-pre-wrap text-foreground">{extractedDesignSystem}</p>
                </div>
              )}
              <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 size-3.5 accent-primary"
                  checked={applyProjectInfo}
                  onChange={(e) => setApplyProjectInfo(e.target.checked)}
                />
                <span>
                  프로젝트에 반영
                  {(currentTechStack || currentDesignSystem) && " (기존 내용을 덮어씁니다)"}
                </span>
              </label>
            </div>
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
          {step === "analyzing" && (
            <Button
              variant="outline"
              onClick={() => void handleCancelAnalysis()}
              disabled={cancelling}
            >
              {cancelling ? "취소하는 중..." : "취소"}
            </Button>
          )}
          {step === "review" && (
            <>
              <Button variant="outline" onClick={reset} disabled={submitting}>
                새로 분석하기
              </Button>
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                닫기
              </Button>
              <Button onClick={handleAddSelected} disabled={selected.size === 0 || submitting}>
                {submitting
                  ? "추가 중..."
                  : selectedConnectionCount > 0
                    ? `선택한 카드 추가 (${selected.size}개, 연결 ${selectedConnectionCount}개)`
                    : `선택한 카드 추가 (${selected.size}개)`}
              </Button>
            </>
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
