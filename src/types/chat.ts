import type { CardStatus } from "./project";

/**
 * 전역 챗봇 패널에 사람이 직접 남기는 항목. 자동화 진행 상황(Task)은 여기 저장하지 않고
 * 화면에서 tasks.json 조회 결과와 합쳐서 시간순으로 보여준다(원본 중복 저장 방지).
 */
export type ChatEntry = ChatNoteEntry | ChatCardCitationEntry;

export interface ChatNoteEntry {
  id: string;
  type: "note";
  createdAt: string;
  text: string;
}

/**
 * 카드를 "인용"한 기록. 세션 대화에서 파일을 인용하듯, 인용 시점의 카드 상태를 스냅샷으로
 * 저장한다 — 카드가 나중에 바뀌어도 이 인용 내용은 그대로 남는다(인용 의미론).
 */
export interface ChatCardCitationEntry {
  id: string;
  type: "card_citation";
  createdAt: string;
  cardId: string;
  cardSnapshot: {
    title: string;
    status: CardStatus;
    description: string;
    progress: number;
  };
  /** 인용과 함께 남긴 메모(선택). */
  note: string | null;
}
