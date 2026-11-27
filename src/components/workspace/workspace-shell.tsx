"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CardDetailPanel } from "./card-detail-panel";
import { CreateCardDialog } from "./create-card-dialog";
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
  initialCards,
  initialConnections,
}: {
  project: ProjectMeta;
  initialCards: Card[];
  initialConnections: CardConnection[];
}) {
  const [cards, setCards] = useState(initialCards);
  const [connections, setConnections] = useState(initialConnections);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const selectedCard = cards.find((card) => card.id === selectedCardId) ?? null;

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

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            render={<Link href="/" aria-label="대시보드로" />}
          >
            <ArrowLeftIcon />
          </Button>
          <div>
            <h1 className="font-heading text-sm font-medium">{project.name}</h1>
            <p className="line-clamp-1 text-xs text-muted-foreground">
              {project.goal || "목표가 아직 입력되지 않았습니다."}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <PlusIcon data-icon="inline-start" />새 카드
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_320px]">
        <ProjectCanvas
          cards={cards}
          connections={connections}
          selectedCardId={selectedCardId}
          onSelectCard={setSelectedCardId}
          onMoveCard={handleMoveCard}
          onConnectCards={handleConnectCards}
        />
        <aside className="min-h-0 border-l border-border">
          <CardDetailPanel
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
      </div>

      <CreateCardDialog open={createOpen} onOpenChange={setCreateOpen} onCreate={handleCreateCard} />
    </div>
  );
}
