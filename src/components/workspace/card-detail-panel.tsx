"use client";

import { useState } from "react";
import { PlusIcon, TrashIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { CARD_STATUSES, CARD_STATUS_LABEL } from "@/constants/card";
import type { Card, CardStatus, TodoItem } from "@/types/project";

type CardPatch = Partial<
  Pick<Card, "title" | "description" | "status" | "completionCriteria" | "retrospective">
>;

export function CardDetailPanel({
  card,
  onUpdateCard,
  onDeleteCard,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
}: {
  card: Card | null;
  onUpdateCard: (patch: CardPatch) => void;
  onDeleteCard: () => void;
  onAddTodo: (title: string) => void;
  onToggleTodo: (todoId: string, done: boolean) => void;
  onDeleteTodo: (todoId: string) => void;
}) {
  const [newTodo, setNewTodo] = useState("");
  const [newCriterion, setNewCriterion] = useState("");

  if (!card) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
        <p>캔버스에서 카드를 선택하면 상세 정보를 확인할 수 있습니다.</p>
      </div>
    );
  }

  function handleAddTodo() {
    const title = newTodo.trim();
    if (!title) return;
    onAddTodo(title);
    setNewTodo("");
  }

  function handleAddCriterion() {
    const value = newCriterion.trim();
    if (!value || !card) return;
    onUpdateCard({ completionCriteria: [...card.completionCriteria, value] });
    setNewCriterion("");
  }

  function handleRemoveCriterion(index: number) {
    if (!card) return;
    onUpdateCard({ completionCriteria: card.completionCriteria.filter((_, i) => i !== index) });
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex items-start justify-between gap-2">
        <Input
          value={card.title}
          onChange={(e) => onUpdateCard({ title: e.target.value })}
          className="font-heading text-base font-medium"
        />
        <Button
          variant="destructive"
          size="icon-sm"
          onClick={onDeleteCard}
          aria-label="카드 삭제"
        >
          <TrashIcon />
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>상태</Label>
        <Select
          value={card.status}
          onValueChange={(value) => onUpdateCard({ status: value as CardStatus })}
        >
          <SelectTrigger size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CARD_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {CARD_STATUS_LABEL[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="card-description">설명</Label>
        <Textarea
          id="card-description"
          value={card.description}
          onChange={(e) => onUpdateCard({ description: e.target.value })}
          placeholder="카드에 대한 설명을 입력하세요."
        />
      </div>

      <Separator />

      <div className="flex flex-col gap-2">
        <Label>완료 조건</Label>
        {card.completionCriteria.map((criterion, index) => (
          <div key={`${criterion}-${index}`} className="flex items-center gap-2">
            <Badge variant="outline" className="flex-1 justify-start truncate">
              {criterion}
            </Badge>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => handleRemoveCriterion(index)}
              aria-label="완료 조건 삭제"
            >
              <TrashIcon />
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input
            value={newCriterion}
            onChange={(e) => setNewCriterion(e.target.value)}
            placeholder="완료 조건 추가"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddCriterion();
            }}
          />
          <Button
            variant="outline"
            size="icon-sm"
            onClick={handleAddCriterion}
            aria-label="완료 조건 추가"
          >
            <PlusIcon />
          </Button>
        </div>
      </div>

      <Separator />

      <div className="flex flex-col gap-2">
        <Label>
          Todo ({card.todos.filter((todo) => todo.done).length}/{card.todos.length})
        </Label>
        {card.todos.map((todo: TodoItem) => (
          <label key={todo.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={todo.done}
              onChange={(e) => onToggleTodo(todo.id, e.target.checked)}
              className="size-4 rounded border-input"
            />
            <span className={todo.done ? "flex-1 text-muted-foreground line-through" : "flex-1"}>
              {todo.title}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onDeleteTodo(todo.id)}
              aria-label="Todo 삭제"
            >
              <TrashIcon />
            </Button>
          </label>
        ))}
        <div className="flex gap-2">
          <Input
            value={newTodo}
            onChange={(e) => setNewTodo(e.target.value)}
            placeholder="Todo 추가"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddTodo();
            }}
          />
          <Button variant="outline" size="icon-sm" onClick={handleAddTodo} aria-label="Todo 추가">
            <PlusIcon />
          </Button>
        </div>
      </div>

      <Separator />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="card-retrospective">회고</Label>
        <Textarea
          id="card-retrospective"
          value={card.retrospective ?? ""}
          onChange={(e) => onUpdateCard({ retrospective: e.target.value || null })}
          placeholder="작업을 마친 뒤 기록을 남겨 보세요."
        />
      </div>

      <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
        AI 작업 패널은 로드맵 2단계(AI 연결)에서 이 카드에 연결됩니다.
      </div>
    </div>
  );
}
