import { NextResponse } from "next/server";

import { createCard, deleteAllCards, getCards } from "@/lib/local-store/project-data";
import { createCardSchema } from "@/lib/validations/card";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const cards = await getCards(id);
  if (cards === null) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ cards });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = createCardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const card = await createCard(id, parsed.data);
  if (!card) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ card }, { status: 201 });
}

/** 이 프로젝트의 카드와 연결을 모두 삭제한다 (예: 문서 분석으로 처음부터 다시 생성하기 전). */
export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const ok = await deleteAllCards(id);
  if (!ok) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
