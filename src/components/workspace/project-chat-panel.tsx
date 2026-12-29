"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BotIcon, ChevronDownIcon, ChevronRightIcon, QuoteIcon, SendIcon, XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  TASK_KIND_LABEL,
  TASK_PHASE_LABEL,
  TASK_STATUS_BADGE_VARIANT,
  TASK_STATUS_LABEL,
} from "@/constants/task";
import { CARD_STATUS_BADGE_VARIANT, CARD_STATUS_LABEL } from "@/constants/card";
import type { ChatEntry } from "@/types/chat";
import type { Card } from "@/types/project";
import { isTaskActive } from "@/types/task";
import type { Task, TaskPhase } from "@/types/task";
import "./project-chat-panel.css";

const MAX_TEXT_CHARS = 4000;
const POLL_INTERVAL_MS = 5000;

// 이 phase에서 멈춰 있으면 사람이 카드 패널에서 뭔가 눌러야 다음으로 넘어간다(ai-task-panel.tsx의
// 각 Gate 블록과 같은 조건) — awaiting_result_approval만 autoRun 여부와 무관하게 뜬다(실패 시
// autoRun도 거기서 멈추기 때문), 나머지 넷은 !autoRun일 때만 사람이 볼 화면이 떠 있는 것이다.
function needsApproval(task: Task): boolean {
  if (task.phase === "awaiting_result_approval") return !!task.testResult;
  const gated: TaskPhase[] = [
    "awaiting_plan_approval",
    "awaiting_test_approval",
    "awaiting_commit_approval",
    "awaiting_push_approval",
  ];
  return !task.autoRun && !!task.phase && gated.includes(task.phase);
}

function truncate(text: string): string {
  return text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n...(너무 길어 생략됨)` : text;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { hour12: false });
}

async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data && typeof data.error === "string" ? data.error : "요청에 실패했습니다.");
  }
  return data as T;
}

// document.body가 없는 서버에서는 false, 하이드레이션 뒤 클라이언트에서는 true — 포털을
// 열기 전 "마운트됐는지"를 effect의 setState 없이 판단한다.
function useIsMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

type FeedItem =
  | { key: string; createdAt: string; kind: "task"; task: Task }
  | { key: string; createdAt: string; kind: "entry"; entry: ChatEntry };

function TaskBubble({
  task,
  cardTitle,
  onSelectCard,
}: {
  task: Task;
  cardTitle: string | null;
  onSelectCard: (cardId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const pending = needsApproval(task);

  return (
    <div className="tf-chatRow tf-chatRowIn">
      <span className="tf-chatAvatar" aria-hidden>
        <BotIcon className="size-3.5" />
      </span>
      <div className={pending ? "tf-chatBubble tf-chatBubbleTask tf-chatBubblePending" : "tf-chatBubble tf-chatBubbleTask"}>
        <button
          type="button"
          className="tf-chatTaskHead"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
          <Badge variant={TASK_STATUS_BADGE_VARIANT[task.status]}>{TASK_STATUS_LABEL[task.status]}</Badge>
          <span className="tf-chatTaskKind">{TASK_KIND_LABEL[task.kind]}</span>
          {task.phase && <span className="tf-chatTaskPhase">{TASK_PHASE_LABEL[task.phase]}</span>}
        </button>

        <div className="tf-chatTaskCardRow">
          {task.cardId ? (
            <button
              type="button"
              className="tf-chatCardLink"
              onClick={() => onSelectCard(task.cardId as string)}
            >
              {cardTitle ?? "(삭제된 카드)"}
            </button>
          ) : (
            <span className="tf-chatCardLinkMuted">프로젝트 전체</span>
          )}
          {pending && (
            <>
              <span className="tf-chatPendingBadge">승인 대기</span>
              {task.cardId && (
                <button
                  type="button"
                  className="tf-btn tf-chatApproveBtn"
                  onClick={() => onSelectCard(task.cardId as string)}
                >
                  카드에서 확인/승인
                </button>
              )}
            </>
          )}
        </div>

        {expanded && (
          <div className="tf-chatTaskDetail">
            {task.error && <p className="tf-chatError">{task.error}</p>}
            {task.resultText && <p className="tf-chatResult">{truncate(task.resultText)}</p>}
            {task.diffSummary && <pre className="tf-chatDiff">{truncate(task.diffSummary)}</pre>}
            {task.testResult && (
              <pre className={task.testResult.exitCode === 0 ? "tf-chatDiff" : "tf-chatDiff tf-chatDiffError"}>
                {truncate(task.testResult.stdout + (task.testResult.stderr ? `\n${task.testResult.stderr}` : ""))}
              </pre>
            )}
          </div>
        )}
        <span className="tf-chatTime">{formatDateTime(task.createdAt)}</span>
      </div>
    </div>
  );
}

function EntryBubble({ entry, cardTitle, onSelectCard }: { entry: ChatEntry; cardTitle: string | null; onSelectCard: (cardId: string) => void }) {
  if (entry.type === "note") {
    return (
      <div className="tf-chatRow tf-chatRowOut">
        <div className="tf-chatBubble tf-chatBubbleNote">
          <p className="tf-chatNoteText">{entry.text}</p>
          <span className="tf-chatTime">{formatDateTime(entry.createdAt)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="tf-chatRow tf-chatRowOut">
      <div className="tf-chatBubble tf-chatBubbleCitation">
        <div className="tf-chatCiteHead">
          <QuoteIcon className="size-3" />
          <button type="button" className="tf-chatCardLink" onClick={() => onSelectCard(entry.cardId)}>
            {cardTitle ?? entry.cardSnapshot.title}
          </button>
          <Badge variant={CARD_STATUS_BADGE_VARIANT[entry.cardSnapshot.status]}>
            {CARD_STATUS_LABEL[entry.cardSnapshot.status]}
          </Badge>
        </div>
        <blockquote className="tf-chatCiteBody">
          {entry.cardSnapshot.description || "(설명 없음)"}
          <div className="tf-chatCiteProgress">진행도 {entry.cardSnapshot.progress}%</div>
        </blockquote>
        {entry.note && <p className="tf-chatNoteText">{entry.note}</p>}
        <span className="tf-chatTime">{formatDateTime(entry.createdAt)}</span>
      </div>
    </div>
  );
}

/**
 * 상단 헤더의 전역 챗봇 패널 — 프로젝트의 모든 카드에서 실행된 자동화 진행 로그(Task,
 * tasks.json에서 조회해 그대로 합치기만 함)와, 사람이 직접 남긴 메모/카드 인용(chat.json)을
 * 시간순 하나의 대화창으로 보여준다. 로그/인용 전용이라 승인 자체는 여기서 처리하지 않고,
 * "카드에서 확인/승인" 버튼으로 기존 카드 패널(ai-task-panel.tsx, Git 상태 확인 등 안전장치가
 * 이미 있는 곳)로 이동시킨다.
 */
export function ProjectChatPanel({
  projectId,
  cards,
  selectedCard,
  onSelectCard,
}: {
  projectId: string;
  cards: Card[];
  selectedCard: Card | null;
  onSelectCard: (cardId: string) => void;
}) {
  const mounted = useIsMounted();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [entries, setEntries] = useState<ChatEntry[] | null>(null);
  // select 대신, 다이어그램에서 지금 선택된 카드를 인용할지만 토글한다 — 선택이 바뀌거나
  // 해제되면 citeCardId는 아래에서 그 즉시 선택된 카드를 따라간다(별도 state로 복제하지 않음).
  const [citeOn, setCiteOn] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [sending, setSending] = useState(false);
  const citeCardId = citeOn && selectedCard ? selectedCard.id : "";

  const cardTitleById = useMemo(() => new Map(cards.map((c) => [c.id, c.title])), [cards]);

  async function loadFeedData(): Promise<{ tasks: Task[]; entries: ChatEntry[] }> {
    const [loadedTasks, loadedEntries] = await Promise.all([
      fetchJson<{ tasks: Task[] }>(`/api/bridge/projects/${projectId}/tasks`).then((d) => d.tasks),
      fetchJson<{ entries: ChatEntry[] }>(`/api/bridge/projects/${projectId}/chat`).then((d) => d.entries),
    ]);
    return { tasks: loadedTasks, entries: loadedEntries };
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setLoading(true);
    setError(null);
    loadFeedData()
      .then(({ tasks: loadedTasks, entries: loadedEntries }) => {
        setTasks(loadedTasks);
        setEntries(loadedEntries);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "불러오지 못했습니다."))
      .finally(() => setLoading(false));
  }

  // 마운트 시 조용히 한 번 불러와서, 열어보기 전에도 승인 대기 배지를 보여준다.
  useEffect(() => {
    let cancelled = false;
    loadFeedData()
      .then(({ tasks: loadedTasks, entries: loadedEntries }) => {
        if (cancelled) return;
        setTasks(loadedTasks);
        setEntries(loadedEntries);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const hasActive = tasks?.some((t) => isTaskActive(t)) ?? false;

  useEffect(() => {
    if (!hasActive) return;
    let cancelled = false;
    const timer = setInterval(() => {
      loadFeedData()
        .then(({ tasks: loadedTasks, entries: loadedEntries }) => {
          if (cancelled) return;
          setTasks(loadedTasks);
          setEntries(loadedEntries);
        })
        .catch(() => {});
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasActive, projectId]);

  const pendingCount = tasks?.filter(needsApproval).length ?? 0;

  const feed = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [
      ...(tasks ?? []).map((task): FeedItem => ({ key: `task-${task.id}`, createdAt: task.createdAt, kind: "task", task })),
      ...(entries ?? []).map((entry): FeedItem => ({ key: `entry-${entry.id}`, createdAt: entry.createdAt, kind: "entry", entry })),
    ];
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [tasks, entries]);

  async function handleSend() {
    const text = noteText.trim();
    if (!text && !citeCardId) return;
    setSending(true);
    setError(null);
    try {
      if (citeCardId) {
        const { entry } = await fetchJson<{ entry: ChatEntry }>(`/api/bridge/projects/${projectId}/chat`, {
          method: "POST",
          body: JSON.stringify({ type: "card_citation", cardId: citeCardId, note: text || undefined }),
        });
        setEntries((prev) => [...(prev ?? []), entry]);
      } else {
        const { entry } = await fetchJson<{ entry: ChatEntry }>(`/api/bridge/projects/${projectId}/chat`, {
          method: "POST",
          body: JSON.stringify({ type: "note", text }),
        });
        setEntries((prev) => [...(prev ?? []), entry]);
      }
      setNoteText("");
      setCiteOn(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장하지 못했습니다.");
    } finally {
      setSending(false);
    }
  }

  if (!mounted) return null;

  return createPortal(
    <div className="tf-chatWidget">
      {open && (
        <div className="tf-chatPanel">
          <div className="tf-chatHead">
            <span className="tf-chatHeadAvatar" aria-hidden>
              <BotIcon className="size-4" />
            </span>
            <div className="tf-chatHeadText">
              <div className="tf-chatHeadTitle">진행 로그 &amp; 승인 요청</div>
              {pendingCount > 0 && <div className="tf-chatHeadSub">승인 대기 {pendingCount}건</div>}
            </div>
            <button
              type="button"
              className="tf-chatCloseBtn"
              onClick={() => handleOpenChange(false)}
              aria-label="닫기"
            >
              <XIcon className="size-4" />
            </button>
          </div>
          <div className="tf-chatList">
            {loading && <p className="tf-chatNote">불러오는 중...</p>}
            {!loading && error && <p className="tf-chatError">{error}</p>}
            {!loading && !error && feed.length === 0 && (
              <p className="tf-chatNote">아직 기록이 없습니다. 카드를 인용하거나 메모를 남겨 보세요.</p>
            )}
            {!loading &&
              feed.map((item) =>
                item.kind === "task" ? (
                  <TaskBubble
                    key={item.key}
                    task={item.task}
                    cardTitle={item.task.cardId ? (cardTitleById.get(item.task.cardId) ?? null) : null}
                    onSelectCard={(cardId) => {
                      onSelectCard(cardId);
                      handleOpenChange(false);
                    }}
                  />
                ) : (
                  <EntryBubble
                    key={item.key}
                    entry={item.entry}
                    cardTitle={cardTitleById.get(item.entry.type === "card_citation" ? item.entry.cardId : "") ?? null}
                    onSelectCard={(cardId) => {
                      onSelectCard(cardId);
                      handleOpenChange(false);
                    }}
                  />
                ),
              )}
          </div>
          <div className="tf-chatCompose">
            {citeCardId && (
              <div className="tf-chatCiteChip">
                <QuoteIcon className="size-3" />
                {selectedCard?.title ?? "(카드)"}
                <button type="button" onClick={() => setCiteOn(false)} aria-label="인용 취소">
                  <XIcon className="size-3" />
                </button>
              </div>
            )}
            <div className="tf-chatComposeRow">
              {selectedCard ? (
                <button
                  type="button"
                  className={citeOn ? "tf-chatCiteToggle tf-chatCiteToggleOn" : "tf-chatCiteToggle"}
                  onClick={() => setCiteOn((v) => !v)}
                  title={`다이어그램에서 선택한 카드: ${selectedCard.title}`}
                  aria-pressed={citeOn}
                >
                  <QuoteIcon className="size-3" />
                  <span>{selectedCard.title}</span>
                </button>
              ) : (
                <span className="tf-chatCiteHint">다이어그램에서 카드 선택 시 인용 가능</span>
              )}
              <textarea
                className="tf-chatTextarea"
                placeholder={citeCardId ? "이 카드에 대한 메모(선택)" : "메모를 입력하세요"}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
              />
              <button
                type="button"
                className="tf-chatSendBtn"
                disabled={sending || (!noteText.trim() && !citeCardId)}
                onClick={() => void handleSend()}
                aria-label="보내기"
              >
                <SendIcon className="size-4" />
              </button>
            </div>
          </div>
        </div>
      )}
      <button
        type="button"
        className="tf-chatFab"
        onClick={() => handleOpenChange(!open)}
        aria-label={open ? "챗봇 닫기" : "챗봇 열기"}
      >
        {open ? <XIcon className="size-5" /> : <BotIcon className="size-5" />}
        {!open && pendingCount > 0 && <span className="tf-chatDot" aria-hidden />}
      </button>
    </div>,
    document.body,
  );
}
