import { NextResponse } from "next/server";

import { deleteTodo, updateTodo } from "@/lib/local-store/project-data";
import { updateTodoSchema } from "@/lib/validations/card";

type Context = { params: Promise<{ id: string; cardId: string; todoId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id, cardId, todoId } = await params;
  const body = await request.json().catch(() => null);
  const parsed = updateTodoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const card = await updateTodo(id, cardId, todoId, parsed.data);
  if (!card) {
    return NextResponse.json({ error: "Todo를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ card });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id, cardId, todoId } = await params;
  const card = await deleteTodo(id, cardId, todoId);
  if (!card) {
    return NextResponse.json({ error: "Todo를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ card });
}
