"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { CARD_STATUS_BADGE_VARIANT, CARD_STATUS_LABEL } from "@/constants/card";
import { cn } from "@/lib/utils";
import type { Card } from "@/types/project";

export function DesignExplorer({
  cards,
  selectedCardId,
  onSelectCard,
}: {
  cards: Card[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string) => void;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((card) => card.title.toLowerCase().includes(q));
  }, [cards, query]);

  return (
    <aside className="tf-left">
      <div className="tf-leftHead">
        <b>설계 탐색기</b>
        <span className="tf-count">{String(cards.length).padStart(2, "0")}</span>
      </div>
      <input
        className="tf-search"
        placeholder="⌕  페이지 / 기능 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ marginBottom: 13 }}
      />
      <div className="tf-groupTitle">PAGE STRUCTURE</div>
      {filtered.length === 0 && (
        <div className="tf-emptyLeft">
          {cards.length === 0 ? "아직 카드가 없습니다." : "검색 결과가 없습니다."}
        </div>
      )}
      {filtered.map((card) => (
        <button
          key={card.id}
          type="button"
          className={cn("tf-treeItem", card.id === selectedCardId && "tf-treeItemActive")}
          onClick={() => onSelectCard(card.id)}
        >
          <span className="tf-treeIco">▣</span>
          <span className="tf-treeTitle">{card.title}</span>
          <span className="tf-treeMeta">
            <Badge variant={CARD_STATUS_BADGE_VARIANT[card.status]}>
              {CARD_STATUS_LABEL[card.status]}
            </Badge>
          </span>
        </button>
      ))}
    </aside>
  );
}
