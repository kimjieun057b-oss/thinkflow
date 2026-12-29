"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon, FileTextIcon, PlusIcon, TrashIcon } from "lucide-react";

import { CARD_STATUSES, CARD_STATUS_LABEL } from "@/constants/card";
import type { Card, CardStatus, TodoItem } from "@/types/project";

import { AiTaskPanel } from "./ai-task-panel";
import "./card-detail-panel.css";

export type CardPatch = Partial<
  Pick<Card, "title" | "description" | "status" | "completionCriteria" | "retrospective">
>;

export function CardDetailPanel({
  projectId,
  card,
  projectDoneCount,
  projectCardCount,
  onUpdateCard,
  onDeleteCard,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
}: {
  projectId: string;
  card: Card | null;
  projectDoneCount: number;
  projectCardCount: number;
  onUpdateCard: (patch: CardPatch) => void;
  onDeleteCard: () => void;
  onAddTodo: (title: string) => void;
  onToggleTodo: (todoId: string, done: boolean) => void;
  onDeleteTodo: (todoId: string) => void;
}) {
  const [newTodo, setNewTodo] = useState("");
  const [newCriterion, setNewCriterion] = useState("");
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [todosOpen, setTodosOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [openDocPath, setOpenDocPath] = useState<string | null>(null);
  const [docContents, setDocContents] = useState<
    Record<string, { text: string; truncated: boolean } | "loading" | { error: string }>
  >({});

  if (!card) {
    return (
      <div className="tf-cdEmpty">
        <p>캔버스 또는 설계 탐색기에서 카드를 선택하면 상세 정보를 확인할 수 있습니다.</p>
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

  function docFileName(docPath: string) {
    return docPath.split(/[\\/]/).pop() ?? docPath;
  }

  function handleToggleDoc(docPath: string) {
    if (openDocPath === docPath) {
      setOpenDocPath(null);
      return;
    }
    setOpenDocPath(docPath);
    if (docContents[docPath]) return;

    setDocContents((prev) => ({ ...prev, [docPath]: "loading" }));
    fetch(`/api/bridge/projects/${projectId}/docs/content?path=${encodeURIComponent(docPath)}`)
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
      .then(({ ok, data }) => {
        if (!ok || !data || data.error) {
          const message =
            data && typeof data.error === "string" ? data.error : "문서를 불러오지 못했습니다.";
          setDocContents((prev) => ({ ...prev, [docPath]: { error: message } }));
          return;
        }
        setDocContents((prev) => ({
          ...prev,
          [docPath]: { text: data.text, truncated: Boolean(data.truncated) },
        }));
      })
      .catch(() =>
        setDocContents((prev) => ({
          ...prev,
          [docPath]: { error: "네트워크 오류로 문서를 불러오지 못했습니다." },
        })),
      );
  }

  return (
    <div className="tf-cd">
      <div className="tf-cdRow">
        <input
          className="tf-cdTitleInput"
          value={card.title}
          onChange={(e) => onUpdateCard({ title: e.target.value })}
        />
        <button type="button" className="tf-cdDeleteBtn" onClick={onDeleteCard} aria-label="카드 삭제">
          <TrashIcon className="size-3.5" />
        </button>
      </div>

      <div className="tf-cdField">
        <span className="tf-cdLabel">상태</span>
        <select
          className="tf-cdSelect"
          value={card.status}
          onChange={(e) => onUpdateCard({ status: e.target.value as CardStatus })}
        >
          {CARD_STATUSES.map((status) => (
            <option key={status} value={status}>
              {CARD_STATUS_LABEL[status]}
            </option>
          ))}
        </select>
      </div>

      <div className="tf-cdField">
        <span className="tf-cdLabel">설명</span>
        <textarea
          className="tf-cdTextarea"
          value={card.description}
          onChange={(e) => onUpdateCard({ description: e.target.value })}
          placeholder="카드에 대한 설명을 입력하세요."
        />
      </div>

      <hr className="tf-cdDivider" />

      <div className="tf-cdField">
        <button
          type="button"
          className="tf-cdAccordionHead"
          onClick={() => setCriteriaOpen((open) => !open)}
          aria-expanded={criteriaOpen}
        >
          {criteriaOpen ? (
            <ChevronDownIcon className="size-3.5" />
          ) : (
            <ChevronRightIcon className="size-3.5" />
          )}
          <span className="tf-cdLabel">완료 조건 ({card.completionCriteria.length})</span>
        </button>
        {criteriaOpen && (
          <>
            {card.completionCriteria.map((criterion, index) => (
              <div key={`${criterion}-${index}`} className="tf-cdPillRow">
                <span className="tf-cdPill" title={criterion}>
                  {criterion}
                </span>
                <button
                  type="button"
                  className="tf-cdIconBtn"
                  onClick={() => handleRemoveCriterion(index)}
                  aria-label="완료 조건 삭제"
                >
                  <TrashIcon className="size-3" />
                </button>
              </div>
            ))}
            <div className="tf-cdAddRow">
              <input
                className="tf-cdInput"
                value={newCriterion}
                onChange={(e) => setNewCriterion(e.target.value)}
                placeholder="완료 조건 추가"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddCriterion();
                }}
              />
              <button
                type="button"
                className="tf-cdAddBtn"
                onClick={handleAddCriterion}
                aria-label="완료 조건 추가"
              >
                <PlusIcon className="size-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      <hr className="tf-cdDivider" />

      <div className="tf-cdField">
        <button
          type="button"
          className="tf-cdAccordionHead"
          onClick={() => setTodosOpen((open) => !open)}
          aria-expanded={todosOpen}
        >
          {todosOpen ? (
            <ChevronDownIcon className="size-3.5" />
          ) : (
            <ChevronRightIcon className="size-3.5" />
          )}
          <span className="tf-cdLabel">
            Todo ({card.todos.filter((todo) => todo.done).length}/{card.todos.length})
          </span>
        </button>
        {todosOpen && (
          <>
            {card.todos.map((todo: TodoItem) => (
              <label key={todo.id} className="tf-cdTodoRow">
                <input
                  type="checkbox"
                  checked={todo.done}
                  onChange={(e) => onToggleTodo(todo.id, e.target.checked)}
                />
                <span className={todo.done ? "tf-cdTodoText tf-cdTodoDone" : "tf-cdTodoText"}>
                  {todo.title}
                </span>
                <button
                  type="button"
                  className="tf-cdIconBtn"
                  onClick={() => onDeleteTodo(todo.id)}
                  aria-label="Todo 삭제"
                >
                  <TrashIcon className="size-3" />
                </button>
              </label>
            ))}
            <div className="tf-cdAddRow">
              <input
                className="tf-cdInput"
                value={newTodo}
                onChange={(e) => setNewTodo(e.target.value)}
                placeholder="Todo 추가"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddTodo();
                }}
              />
              <button type="button" className="tf-cdAddBtn" onClick={handleAddTodo} aria-label="Todo 추가">
                <PlusIcon className="size-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      <hr className="tf-cdDivider" />

      <div className="tf-cdField">
        <button
          type="button"
          className="tf-cdAccordionHead"
          onClick={() => setDocsOpen((open) => !open)}
          aria-expanded={docsOpen}
        >
          {docsOpen ? (
            <ChevronDownIcon className="size-3.5" />
          ) : (
            <ChevronRightIcon className="size-3.5" />
          )}
          <span className="tf-cdLabel">관련 문서 ({card.relatedDocPaths.length})</span>
        </button>
        {docsOpen && (
          card.relatedDocPaths.length === 0 ? (
            <p className="tf-cdEmptyNote">연결된 문서가 없습니다.</p>
          ) : (
            <div className="tf-cdDocList">
              {card.relatedDocPaths.map((docPath) => {
                const content = docContents[docPath];
                const isOpen = openDocPath === docPath;
                return (
                  <div key={docPath} className="tf-cdDocItem">
                    <button
                      type="button"
                      className="tf-cdDocBtn"
                      onClick={() => handleToggleDoc(docPath)}
                      aria-expanded={isOpen}
                    >
                      {isOpen ? (
                        <ChevronDownIcon className="size-3" />
                      ) : (
                        <ChevronRightIcon className="size-3" />
                      )}
                      <FileTextIcon className="size-3.5" />
                      <span className="tf-cdDocName" title={docPath}>
                        {docFileName(docPath)}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="tf-cdDocPreview">
                        {content === "loading" && "불러오는 중..."}
                        {content && typeof content === "object" && "error" in content && (
                          <span className="tf-cdAiDiffError">{content.error}</span>
                        )}
                        {content && typeof content === "object" && "text" in content && (
                          <>
                            {content.text}
                            {content.truncated && (
                              <p className="tf-cdDocTruncated">(내용이 길어 일부만 표시됩니다)</p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      <hr className="tf-cdDivider" />

      <div className="tf-cdField">
        <span className="tf-cdLabel">회고</span>
        <textarea
          className="tf-cdTextarea"
          value={card.retrospective ?? ""}
          onChange={(e) => onUpdateCard({ retrospective: e.target.value || null })}
          placeholder="작업을 마친 뒤 기록을 남겨 보세요."
        />
      </div>

      <AiTaskPanel
        key={`ai-task-${card.id}`}
        projectId={projectId}
        cardId={card.id}
        cardTitle={card.title}
        cardStatus={card.status}
        projectDoneCount={projectDoneCount}
        projectCardCount={projectCardCount}
        onUpdateCard={(patch) => onUpdateCard(patch)}
      />
    </div>
  );
}
