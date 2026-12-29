"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2Icon,
  CloudUploadIcon,
  DownloadIcon,
  FileUpIcon,
  Loader2Icon,
  NetworkIcon,
  PlusIcon,
  TriangleAlertIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/shell/app-shell";
import { computeHierarchicalLayout } from "@/lib/layout/hierarchical-layout";
import { CardDetailPanel } from "./card-detail-panel";
import { ClearAllCardsDialog } from "./clear-all-cards-dialog";
import { CreateCardDialog } from "./create-card-dialog";
import { DesignExplorer } from "./design-explorer";
import { ImportDocDialog, type ImportDocStatus } from "./import-doc-dialog";
import { ProjectCanvas, type FocusRequest } from "./project-canvas";
import { ProjectTaskLogButton } from "./project-task-log-button";
import type { Card, CardConnection, ProjectMeta } from "@/types/project";

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "요청에 실패했습니다.");
  }
  return data as T;
}

type CardPatch = Partial<
  Pick<
    Card,
    "title" | "description" | "status" | "completionCriteria" | "retrospective" | "position"
  >
>;

export function WorkspaceShell({
  project,
  projects,
  initialCards,
  initialConnections,
}: {
  project: ProjectMeta;
  projects: ProjectMeta[];
  initialCards: Card[];
  initialConnections: CardConnection[];
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initialCards);
  const [connections, setConnections] = useState(initialConnections);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importStatus, setImportStatus] = useState<ImportDocStatus>("idle");
  const [clearAllOpen, setClearAllOpen] = useState(false);

  const handleFocusCard = useCallback((cardId: string) => {
    setSelectedCardId(cardId);
    setFocusRequest({ cardId, nonce: Date.now() });
  }, []);

  const selectedCard = cards.find((card) => card.id === selectedCardId) ?? null;
  const doneCount = cards.filter((card) => card.status === "done").length;

  const replaceCard = useCallback((updated: Card) => {
    setCards((prev) => prev.map((card) => (card.id === updated.id ? updated : card)));
  }, []);

  const handleUpdateCard = useCallback(
    async (cardId: string, patch: CardPatch) => {
      try {
        const { card } = await requestJson<{ card: Card }>(
          `/api/bridge/projects/${project.id}/cards/${cardId}`,
          { method: "PATCH", body: JSON.stringify(patch) },
        );
        replaceCard(card);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "카드 수정에 실패했습니다.");
      }
    },
    [project.id, replaceCard],
  );

  const handleCreateCard = useCallback(
    async (input: { title: string; description: string }) => {
      try {
        const { card } = await requestJson<{ card: Card }>(
          `/api/bridge/projects/${project.id}/cards`,
          {
            method: "POST",
            body: JSON.stringify({
              ...input,
              position: { x: cards.length * 40, y: cards.length * 20 },
            }),
          },
        );
        setCards((prev) => [...prev, card]);
        setSelectedCardId(card.id);
        setCreateOpen(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "카드 생성에 실패했습니다.");
      }
    },
    [cards.length, project.id],
  );

  const handleDeleteCard = useCallback(
    async (cardId: string) => {
      try {
        await requestJson(`/api/bridge/projects/${project.id}/cards/${cardId}`, {
          method: "DELETE",
        });
        setCards((prev) => prev.filter((card) => card.id !== cardId));
        setConnections((prev) =>
          prev.filter((conn) => conn.sourceCardId !== cardId && conn.targetCardId !== cardId),
        );
        setSelectedCardId((current) => (current === cardId ? null : current));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "카드 삭제에 실패했습니다.");
      }
    },
    [project.id],
  );

  const handleConnectCards = useCallback(
    async (sourceCardId: string, targetCardId: string) => {
      try {
        const { connection } = await requestJson<{ connection: CardConnection }>(
          `/api/bridge/projects/${project.id}/connections`,
          { method: "POST", body: JSON.stringify({ sourceCardId, targetCardId }) },
        );
        setConnections((prev) => [...prev, connection]);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "연결 생성에 실패했습니다.");
      }
    },
    [project.id],
  );

  const handleDeleteConnection = useCallback(
    async (connectionId: string) => {
      try {
        await requestJson(`/api/bridge/projects/${project.id}/connections/${connectionId}`, {
          method: "DELETE",
        });
        setConnections((prev) => prev.filter((conn) => conn.id !== connectionId));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "연결 삭제에 실패했습니다.");
      }
    },
    [project.id],
  );

  const handleAddTodo = useCallback(
    async (cardId: string, title: string) => {
      try {
        const { card } = await requestJson<{ card: Card }>(
          `/api/bridge/projects/${project.id}/cards/${cardId}/todos`,
          { method: "POST", body: JSON.stringify({ title }) },
        );
        replaceCard(card);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Todo 추가에 실패했습니다.");
      }
    },
    [project.id, replaceCard],
  );

  const handleToggleTodo = useCallback(
    async (cardId: string, todoId: string, done: boolean) => {
      try {
        const { card } = await requestJson<{ card: Card }>(
          `/api/bridge/projects/${project.id}/cards/${cardId}/todos/${todoId}`,
          { method: "PATCH", body: JSON.stringify({ done }) },
        );
        replaceCard(card);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Todo 변경에 실패했습니다.");
      }
    },
    [project.id, replaceCard],
  );

  const handleDeleteTodo = useCallback(
    async (cardId: string, todoId: string) => {
      try {
        const { card } = await requestJson<{ card: Card }>(
          `/api/bridge/projects/${project.id}/cards/${cardId}/todos/${todoId}`,
          { method: "DELETE" },
        );
        replaceCard(card);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Todo 삭제에 실패했습니다.");
      }
    },
    [project.id, replaceCard],
  );

  const handleMoveCard = useCallback(
    (cardId: string, position: { x: number; y: number }) => {
      setCards((prev) => prev.map((card) => (card.id === cardId ? { ...card, position } : card)));
      void handleUpdateCard(cardId, { position });
    },
    [handleUpdateCard],
  );

  const handleAutoLayout = useCallback(async () => {
    const layout = computeHierarchicalLayout(cards, connections);
    const positions = cards
      .map((card) => ({ cardId: card.id, position: layout[card.id] }))
      .filter((entry): entry is { cardId: string; position: { x: number; y: number } } =>
        Boolean(entry.position),
      );
    if (positions.length === 0) return;

    try {
      const { cards: updated } = await requestJson<{ cards: Card[] }>(
        `/api/bridge/projects/${project.id}/cards/positions`,
        { method: "PATCH", body: JSON.stringify({ positions }) },
      );
      const updatedById = new Map(updated.map((card) => [card.id, card]));
      setCards((prev) => prev.map((card) => updatedById.get(card.id) ?? card));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "자동 정렬에 실패했습니다.");
    }
  }, [cards, connections, project.id]);

  const handleImportCards = useCallback((imported: Card[], importedConnections: CardConnection[]) => {
    // 같은 결과가 실수로 두 번 반영되는 경우(응답이 늦게 두 번 오는 등)를 대비해 id 기준으로
    // 걸러낸다 — 이미 들어있는 id는 다시 추가하지 않는다(React key 중복/카드 중복 방지).
    setCards((prev) => {
      const existingIds = new Set(prev.map((card) => card.id));
      const newOnes = imported.filter((card) => !existingIds.has(card.id));
      return newOnes.length > 0 ? [...prev, ...newOnes] : prev;
    });
    if (importedConnections.length > 0) {
      setConnections((prev) => {
        const existingIds = new Set(prev.map((conn) => conn.id));
        const newOnes = importedConnections.filter((conn) => !existingIds.has(conn.id));
        return newOnes.length > 0 ? [...prev, ...newOnes] : prev;
      });
      toast.success(`${imported.length}개 카드와 연결 ${importedConnections.length}개를 추가했습니다.`);
    } else {
      toast.success(`${imported.length}개 카드를 추가했습니다.`);
    }
  }, []);

  const [syncingPlanning, setSyncingPlanning] = useState(false);

  const handleSyncPlanning = useCallback(async () => {
    setSyncingPlanning(true);
    try {
      const result = await requestJson<{ synced: boolean; pushed?: boolean; message?: string }>(
        `/api/bridge/projects/${project.id}/sync-planning`,
        { method: "POST" },
      );
      if (!result.synced) {
        toast.info(result.message ?? "동기화할 변경 사항이 없습니다.");
      } else {
        toast.success(result.pushed ? "기획 데이터를 커밋하고 push했습니다." : "기획 데이터를 커밋했습니다(원격 없음).");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "기획 동기화에 실패했습니다.");
    } finally {
      setSyncingPlanning(false);
    }
  }, [project.id]);

  const handleClearAllCards = useCallback(async () => {
    try {
      await requestJson(`/api/bridge/projects/${project.id}/cards`, { method: "DELETE" });
      setCards([]);
      setConnections([]);
      setSelectedCardId(null);
      toast.success("모든 카드를 삭제했습니다.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "카드 삭제에 실패했습니다.");
    }
  }, [project.id]);

  return (
    <AppShell
      projects={projects}
      activeProjectId={project.id}
      crumb={`PROJECTS / ${project.name.toUpperCase()} / DESIGN`}
      title={`${project.name} 설계`}
      topbarAction={
        <div className="flex items-center gap-2">
          <ProjectTaskLogButton projectId={project.id} cards={cards} onSelectCard={handleFocusCard} />
          <button type="button" className="tf-btn" onClick={() => void handleAutoLayout()}>
            <NetworkIcon className="size-3.5" />
            자동 정렬
          </button>
          <button
            type="button"
            className="tf-btn"
            onClick={() => setImportOpen(true)}
            title={
              importStatus === "analyzing"
                ? "문서 분석이 진행 중입니다. 클릭하면 진행 상황을 볼 수 있어요."
                : importStatus === "review-ready"
                  ? "분석이 끝났습니다. 클릭해서 카드를 검토하세요."
                  : importStatus === "failed"
                    ? "분석에 실패했습니다. 클릭해서 자세히 보세요."
                    : undefined
            }
          >
            {importStatus === "analyzing" && <Loader2Icon className="size-3.5 animate-spin" />}
            {importStatus === "review-ready" && <CheckCircle2Icon className="size-3.5" />}
            {importStatus === "failed" && <TriangleAlertIcon className="size-3.5" />}
            {importStatus === "idle" && <FileUpIcon className="size-3.5" />}
            {importStatus === "analyzing"
              ? "분석 중..."
              : importStatus === "review-ready"
                ? "검토 필요"
                : importStatus === "failed"
                  ? "분석 실패"
                  : "문서로 카드 생성"}
          </button>
          <button
            type="button"
            className="tf-btn"
            onClick={() => void handleSyncPlanning()}
            disabled={syncingPlanning}
            title="project.json/cards.json/connections.json/docs 변경을 git으로 커밋·push합니다."
          >
            {syncingPlanning ? (
              <Loader2Icon className="size-3.5 animate-spin" />
            ) : (
              <CloudUploadIcon className="size-3.5" />
            )}
            기획 동기화
          </button>
          <a className="tf-btn" href={`/api/bridge/projects/${project.id}/export`} download>
            <DownloadIcon className="size-3.5" />
            파일로 내보내기
          </a>
          {cards.length > 0 && (
            <button type="button" className="tf-btn tf-btnDanger" onClick={() => setClearAllOpen(true)}>
              <Trash2Icon className="size-3.5" />
              모두 삭제
            </button>
          )}
          <button type="button" className="tf-btn tf-btnDark" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="size-3.5" />새 카드
          </button>
        </div>
      }
    >
      <section className="tf-workspace-project">
        <DesignExplorer cards={cards} selectedCardId={selectedCardId} onSelectCard={handleFocusCard} />

        <section className="tf-center">
          <div className="tf-centerHead">
            <div>
              <h1>카드 다이어그램</h1>
              <p>{project.goal || "목표가 아직 입력되지 않았습니다."}</p>
            </div>
            <div className="tf-summary">
              <div>
                <b>{cards.length}</b>카드
              </div>
              <div>
                <b>{doneCount}</b>완료
              </div>
            </div>
          </div>
          <div className="tf-canvasFlow">
            <ProjectCanvas
              cards={cards}
              connections={connections}
              selectedCardId={selectedCardId}
              onSelectCard={setSelectedCardId}
              onMoveCard={handleMoveCard}
              onConnectCards={handleConnectCards}
              onDeleteConnection={handleDeleteConnection}
              focusRequest={focusRequest}
            />
          </div>
          <div className="tf-centerFooter">
            <span>카드를 클릭해 우측에서 상세 정보를 확인하세요.</span>
            <div className="tf-legend">
              <span>
                <i className="tf-legendDot" />
                카드 연결
              </span>
            </div>
          </div>
        </section>

        <aside className="tf-right">
          <div className="tf-rightHead">카드 상세</div>
          <CardDetailPanel
            projectId={project.id}
            card={selectedCard}
            projectDoneCount={doneCount}
            projectCardCount={cards.length}
            onUpdateCard={(patch) => selectedCard && handleUpdateCard(selectedCard.id, patch)}
            onDeleteCard={() => selectedCard && handleDeleteCard(selectedCard.id)}
            onAddTodo={(title) => selectedCard && handleAddTodo(selectedCard.id, title)}
            onToggleTodo={(todoId, done) =>
              selectedCard && handleToggleTodo(selectedCard.id, todoId, done)
            }
            onDeleteTodo={(todoId) => selectedCard && handleDeleteTodo(selectedCard.id, todoId)}
          />
        </aside>
      </section>

      <CreateCardDialog open={createOpen} onOpenChange={setCreateOpen} onCreate={handleCreateCard} />
      <ImportDocDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        projectId={project.id}
        cardCount={cards.length}
        currentTechStack={project.techStack}
        currentDesignSystem={project.designSystem}
        onImported={handleImportCards}
        onProjectInfoApplied={() => router.refresh()}
        onStatusChange={setImportStatus}
      />
      <ClearAllCardsDialog
        open={clearAllOpen}
        onOpenChange={setClearAllOpen}
        cardCount={cards.length}
        onConfirm={handleClearAllCards}
      />
    </AppShell>
  );
}
