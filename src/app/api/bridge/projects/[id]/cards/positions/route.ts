import { NextResponse } from "next/server";

import { updateCardPositions } from "@/lib/local-store/project-data";
import { updateCardPositionsSchema } from "@/lib/validations/card";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = updateCardPositionsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const cards = await updateCardPositions(id, parsed.data.positions);
  if (!cards) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ cards });
}
