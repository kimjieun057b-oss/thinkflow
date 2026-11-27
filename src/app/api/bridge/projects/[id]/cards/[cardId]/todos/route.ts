import { NextResponse } from "next/server";

import { addTodo } from "@/lib/local-store/project-data";
import { createTodoSchema } from "@/lib/validations/card";

type Context = { params: Promise<{ id: string; cardId: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const body = await request.json().catch(() => null);
  const parsed = createTodoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const card = await addTodo(id, cardId, parsed.data.title);
  if (!card) {
    return NextResponse.json({ error: "카드를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ card }, { status: 201 });
}
