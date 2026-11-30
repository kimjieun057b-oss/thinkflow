import type { Card, CardConnection } from "@/types/project";

const COLUMN_WIDTH = 230;
const ROW_HEIGHT = 170;

/**
 * 연결(의존 관계) 방향을 기준으로 카드를 레벨별 행에 배치한다 — 레벨 0(출발점)부터
 * 아래로 내려갈수록 연결을 따라간 거리가 멀어진다. 각 행은 가로 중앙에 맞춰 배치하므로,
 * 레벨마다 카드 수가 다르면 자연스럽게 피라미드/트리 모양이 된다.
 *
 * 흩어져 있던 기존 position은 참고하지 않는다 — 사용자가 "줄 정리가 안 보인다"고 한
 * 상황 자체가 기존 좌표를 신뢰할 수 없다는 뜻이라, 연결 구조만으로 다시 계산한다.
 */
export function computeHierarchicalLayout(
  cards: Card[],
  connections: CardConnection[],
): Record<string, { x: number; y: number }> {
  const cardIds = new Set(cards.map((c) => c.id));
  const outgoing = new Map<string, string[]>();
  const incomingCount = new Map<string, number>();
  for (const card of cards) {
    outgoing.set(card.id, []);
    incomingCount.set(card.id, 0);
  }
  for (const conn of connections) {
    if (conn.sourceCardId === conn.targetCardId) continue;
    if (!cardIds.has(conn.sourceCardId) || !cardIds.has(conn.targetCardId)) continue;
    outgoing.get(conn.sourceCardId)?.push(conn.targetCardId);
    incomingCount.set(conn.targetCardId, (incomingCount.get(conn.targetCardId) ?? 0) + 1);
  }

  // Kahn's algorithm으로 위상 정렬하면서, level(카드) = level(parent) + 1의 최댓값으로
  // "가장 늦게 도달하는 경로" 기준 레벨을 매긴다 (여러 선행 카드가 있으면 그중 가장 긴
  // 경로를 따른다 — 그래야 모든 선행 관계가 화면에서 위→아래로 어긋나지 않는다).
  const level = new Map<string, number>();
  const remainingIncoming = new Map(incomingCount);
  const queue: string[] = [];
  for (const card of cards) {
    if ((remainingIncoming.get(card.id) ?? 0) === 0) {
      level.set(card.id, 0);
      queue.push(card.id);
    }
  }

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const currentLevel = level.get(current) ?? 0;
    for (const next of outgoing.get(current) ?? []) {
      level.set(next, Math.max(level.get(next) ?? 0, currentLevel + 1));
      const remaining = (remainingIncoming.get(next) ?? 1) - 1;
      remainingIncoming.set(next, remaining);
      if (remaining <= 0) queue.push(next);
    }
  }

  // 순환 참조 등으로 레벨이 매겨지지 못한 카드는 0으로 둔다 — 배치가 어색해질 뿐,
  // 계산이 멈추거나 깨지지 않게 하는 안전망.
  for (const card of cards) {
    if (!level.has(card.id)) level.set(card.id, 0);
  }

  const byLevel = new Map<number, string[]>();
  for (const card of cards) {
    const lv = level.get(card.id) ?? 0;
    const bucket = byLevel.get(lv) ?? [];
    bucket.push(card.id);
    byLevel.set(lv, bucket);
  }

  const positions: Record<string, { x: number; y: number }> = {};
  for (const [lv, ids] of byLevel) {
    const rowWidth = (ids.length - 1) * COLUMN_WIDTH;
    ids.forEach((id, i) => {
      positions[id] = { x: i * COLUMN_WIDTH - rowWidth / 2, y: lv * ROW_HEIGHT };
    });
  }

  return positions;
}
