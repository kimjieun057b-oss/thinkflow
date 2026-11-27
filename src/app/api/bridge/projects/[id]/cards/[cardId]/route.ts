import { NextResponse } from "next/server";

import { deleteCard, updateCard } from "@/lib/local-store/project-data";
import { updateCardSchema } from "@/lib/validations/card";

type Context = { params: Promise<{ id: string; cardId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const body = await request.json().catch(() => null);
  const parsed = updateCardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const card = await updateCard(id, cardId, parsed.data);
  if (!card) {
    return NextResponse.json({ error: "카드를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ card });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const removed = await deleteCard(id, cardId);
  if (!removed) {
    return NextResponse.json({ error: "카드를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
