"use client";

import { useCallback, useState } from "react";
import { FileUpIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/shell/app-shell";
import { CardDetailPanel } from "./card-detail-panel";
import { CreateCardDialog } from "./create-card-dialog";
import { DesignExplorer } from "./design-explorer";
import { ImportDocDialog } from "./import-doc-dialog";
import { ProjectCanvas } from "./project-canvas";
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
  const [cards, setCards] = useState(initialCards);
  const [connections, setConnections] = useState(initialConnections);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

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

  const handleImportCards = useCallback((imported: Card[]) => {
    setCards((prev) => [...prev, ...imported]);
    toast.success(`${imported.length}개 카드를 추가했습니다.`);
  }, []);

  return (
    <AppShell
      projects={projects}
      activeProjectId={project.id}
      crumb={`PROJECTS / ${project.name.toUpperCase()} / DESIGN`}
      title={`${project.name} 설계`}
      topbarAction={
        <div className="flex items-center gap-2">
          <button type="button" className="tf-btn" onClick={() => setImportOpen(true)}>
            <FileUpIcon className="size-3.5" />
            문서로 카드 생성
          </button>
          <button type="button" className="tf-btn tf-btnDark" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="size-3.5" />새 카드
          </button>
        </div>
      }
    >
      <section className="tf-workspace-project">
        <DesignExplorer cards={cards} selectedCardId={selectedCardId} onSelectCard={setSelectedCardId} />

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
        onImported={handleImportCards}
      />
    </AppShell>
  );
}
