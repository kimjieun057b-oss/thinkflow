import { NextResponse } from "next/server";

import { createConnections } from "@/lib/local-store/project-data";
import { createConnectionsBatchSchema } from "@/lib/validations/connection";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = createConnectionsBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const connections = await createConnections(id, parsed.data.connections);
    if (connections === null) {
      return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
    }
    return NextResponse.json({ connections }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "연결 생성에 실패했습니다.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
