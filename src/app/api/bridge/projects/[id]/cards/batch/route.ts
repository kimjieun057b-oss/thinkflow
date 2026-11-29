import { NextResponse } from "next/server";

import { createCards } from "@/lib/local-store/project-data";
import { createCardsBatchSchema } from "@/lib/validations/card";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = createCardsBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const cards = await createCards(id, parsed.data.cards);
  if (!cards) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ cards }, { status: 201 });
}
