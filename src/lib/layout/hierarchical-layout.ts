import type { Card, CardConnection } from "@/types/project";

const COLUMN_WIDTH = 230;
const ROW_HEIGHT = 170;
const MAX_CLUSTERS_PER_ROW = 8;
const BAND_GAP = 120;

export function computeHierarchicalLayout(
  cards: Card[],
  connections: CardConnection[],
): Record<string, { x: number; y: number }> {
  const cardIds = new Set(cards.map((c) => c.id));
  const relatedTo = new Map<string, string[]>();
  for (const card of cards) relatedTo.set(card.id, []);
  for (const conn of connections) {
    if (conn.sourceCardId === conn.targetCardId) continue;
    if (!cardIds.has(conn.sourceCardId) || !cardIds.has(conn.targetCardId)) continue;
    relatedTo.get(conn.sourceCardId)?.push(conn.targetCardId);
    relatedTo.get(conn.targetCardId)?.push(conn.sourceCardId);
  }

  const ordered = [...cards].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  // 1단계: 서로 연결된 카드는 같은 클러스터(열)에 쌓는다 — 연결된 카드가 하나라도 이미
  // 배치돼 있으면 그 클러스터에 합류하고, 없으면 새 클러스터를 연다.
  const clusterOf = new Map<string, number>();
  const rowInCluster = new Map<string, number>();
  const nextRowInCluster = new Map<number, number>();
  const placed = new Set<string>();
  let clusterCount = 0;

  for (const card of ordered) {
    if (placed.has(card.id)) continue;

    const anchorId = relatedTo.get(card.id)?.find((id) => placed.has(id));
    const cluster = anchorId !== undefined ? clusterOf.get(anchorId)! : clusterCount++;
    const row = nextRowInCluster.get(cluster) ?? 0;

    clusterOf.set(card.id, cluster);
    rowInCluster.set(card.id, row);
    nextRowInCluster.set(cluster, row + 1);
    placed.add(card.id);
  }

  // 2단계: 클러스터를 MAX_CLUSTERS_PER_ROW개마다 줄바꿈해 그리드로 배치한다. 카드 수가
  // 늘어나도 한 줄로 끝없이 이어지지 않도록, 각 band(그리드의 한 줄)의 높이는 그 band에
  // 속한 클러스터 중 가장 높이 쌓인 것을 기준으로 잡아 band끼리 겹치지 않게 한다.
  const bandOf = (cluster: number) => Math.floor(cluster / MAX_CLUSTERS_PER_ROW);
  const columnInBand = (cluster: number) => cluster % MAX_CLUSTERS_PER_ROW;

  const bandCount = clusterCount === 0 ? 0 : bandOf(clusterCount - 1) + 1;
  const maxRowsInBand = new Array<number>(bandCount).fill(0);
  for (let cluster = 0; cluster < clusterCount; cluster++) {
    const rows = nextRowInCluster.get(cluster) ?? 1;
    const band = bandOf(cluster);
    maxRowsInBand[band] = Math.max(maxRowsInBand[band], rows);
  }

  const bandYOffset = new Array<number>(bandCount).fill(0);
  for (let band = 1; band < bandCount; band++) {
    bandYOffset[band] = bandYOffset[band - 1] + maxRowsInBand[band - 1] * ROW_HEIGHT + BAND_GAP;
  }

  const positions: Record<string, { x: number; y: number }> = {};
  for (const card of ordered) {
    const cluster = clusterOf.get(card.id)!;
    const row = rowInCluster.get(card.id)!;
    positions[card.id] = {
      x: columnInBand(cluster) * COLUMN_WIDTH,
      y: bandYOffset[bandOf(cluster)] + row * ROW_HEIGHT,
    };
  }

  return positions;
}
