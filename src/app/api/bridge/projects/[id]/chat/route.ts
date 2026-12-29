import { NextResponse } from "next/server";

import { addCardCitation, addNote, getChatEntries } from "@/lib/local-store/chat-store";
import { getCard } from "@/lib/local-store/project-data";
import { addChatEntrySchema } from "@/lib/validations/chat";

type Context = { params: Promise<{ id: string }> };

/** 전역 챗봇 패널 — 사람이 남긴 메모/카드 인용만 보관한다(진행 로그는 tasks.json에서 따로 합친다). */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const entries = await getChatEntries(id);
  if (entries === null) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ entries });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = addChatEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청입니다." }, { status: 400 });
  }

  if (parsed.data.type === "note") {
    const entry = await addNote(id, parsed.data.text);
    if (!entry) return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
    return NextResponse.json({ entry }, { status: 201 });
  }

  // 인용 시점의 카드 상태는 클라이언트가 보낸 값이 아니라 서버가 직접 조회해 스냅샷으로
  // 남긴다 — 클라이언트가 보낸 값을 그대로 신뢰하지 않는 기존 패턴(run-test의 commandId 등)과 같다.
  const card = await getCard(id, parsed.data.cardId);
  if (!card) {
    return NextResponse.json({ error: "카드를 찾을 수 없습니다." }, { status: 404 });
  }

  const entry = await addCardCitation(id, {
    cardId: card.id,
    cardSnapshot: {
      title: card.title,
      status: card.status,
      description: card.description,
      progress: card.progress,
    },
    note: parsed.data.note?.trim() || null,
  });
  if (!entry) return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  return NextResponse.json({ entry }, { status: 201 });
}
