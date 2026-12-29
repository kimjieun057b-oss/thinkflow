import { CARD_STATUSES } from "@/constants/card";
import type { Card, CardStatus } from "@/types/project";

/** 카드 노드 폭(feature-card-node.css의 .tf-featureCard width와 맞춘다). */
export const SWIMLANE_CARD_WIDTH = 190;
export const SWIMLANE_CARD_GAP_X = 20;
export const SWIMLANE_ROW_HEIGHT = 108;
export const SWIMLANE_ROW_GAP_Y = 18;
export const SWIMLANE_LANE_GAP_Y = 40;
export const SWIMLANE_LANE_LABEL_WIDTH = 60;
export const SWIMLANE_LANE_PADDING_Y = 18;

export interface SwimlaneAccordion {
  x: number;
  y: number;
  width: number;
}

export interface SwimlaneLaneInfo {
  status: CardStatus;
  y: number;
  height: number;
}

export interface SwimlaneLayout {
  nodePositions: Record<string, { x: number; y: number }>;
  /** 선택된 카드가 있을 때만 존재 — 그 카드가 속한 줄 바로 아래, 레인 폭 전체를 차지한다. */
  accordion: SwimlaneAccordion | null;
  lanes: SwimlaneLaneInfo[];
  totalWidth: number;
  totalHeight: number;
}

/**
 * 카드를 상태별 레인(대기/진행중/완료/보류)으로 나누고, 각 레인 안에서는 생성 순서대로
 * 가로로 채우다 컨테이너 폭을 넘으면 다음 줄로 감싼다(칸반이 아니라 "가로로 쭉 나열되는
 * 스윔레인"). 선택된 카드가 있으면 그 카드가 속한 줄 바로 다음에 accordionHeight만큼의
 * 빈 공간을 끼워 넣어, 그 레인의 이후 줄과 다음 레인들을 그만큼 아래로 민다.
 */
export function computeSwimlaneLayout({
  cards,
  containerWidth,
  selectedCardId,
  accordionHeight,
}: {
  cards: Card[];
  containerWidth: number;
  selectedCardId: string | null;
  accordionHeight: number;
}): SwimlaneLayout {
  const contentWidth = Math.max(SWIMLANE_CARD_WIDTH, containerWidth - SWIMLANE_LANE_LABEL_WIDTH);
  const perRow = Math.max(
    1,
    Math.floor((contentWidth + SWIMLANE_CARD_GAP_X) / (SWIMLANE_CARD_WIDTH + SWIMLANE_CARD_GAP_X)),
  );

  const nodePositions: Record<string, { x: number; y: number }> = {};
  const lanes: SwimlaneLaneInfo[] = [];
  let accordion: SwimlaneAccordion | null = null;
  let cursorY = 0;

  for (const status of CARD_STATUSES) {
    const laneTop = cursorY;
    const laneCards = cards
      .filter((card) => card.status === status)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const placements = laneCards.map((card, index) => ({
      card,
      row: Math.floor(index / perRow),
      col: index % perRow,
    }));
    const selectedPlacement = placements.find((p) => p.card.id === selectedCardId);
    const selectedRow = selectedPlacement ? selectedPlacement.row : -1;

    for (const { card, row, col } of placements) {
      const pushedDown = selectedRow >= 0 && row > selectedRow ? accordionHeight + SWIMLANE_ROW_GAP_Y : 0;
      nodePositions[card.id] = {
        x: SWIMLANE_LANE_LABEL_WIDTH + col * (SWIMLANE_CARD_WIDTH + SWIMLANE_CARD_GAP_X),
        y:
          laneTop +
          SWIMLANE_LANE_PADDING_Y +
          row * (SWIMLANE_ROW_HEIGHT + SWIMLANE_ROW_GAP_Y) +
          pushedDown,
      };
    }

    const rowCount = placements.length === 0 ? 0 : placements[placements.length - 1].row + 1;
    let laneHeight =
      SWIMLANE_LANE_PADDING_Y * 2 +
      (rowCount === 0
        ? SWIMLANE_ROW_HEIGHT
        : rowCount * SWIMLANE_ROW_HEIGHT + (rowCount - 1) * SWIMLANE_ROW_GAP_Y);

    if (selectedRow >= 0) {
      const rowTop =
        laneTop + SWIMLANE_LANE_PADDING_Y + selectedRow * (SWIMLANE_ROW_HEIGHT + SWIMLANE_ROW_GAP_Y);
      accordion = {
        x: SWIMLANE_LANE_LABEL_WIDTH,
        y: rowTop + SWIMLANE_ROW_HEIGHT + SWIMLANE_ROW_GAP_Y / 2,
        width: contentWidth,
      };
      laneHeight += accordionHeight + SWIMLANE_ROW_GAP_Y;
    }

    lanes.push({ status, y: laneTop, height: laneHeight });
    cursorY = laneTop + laneHeight + SWIMLANE_LANE_GAP_Y;
  }

  return {
    nodePositions,
    accordion,
    lanes,
    totalWidth: SWIMLANE_LANE_LABEL_WIDTH + contentWidth,
    totalHeight: Math.max(0, cursorY - SWIMLANE_LANE_GAP_Y),
  };
}
