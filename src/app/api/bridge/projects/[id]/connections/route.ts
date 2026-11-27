import { NextResponse } from "next/server";

import { createConnection, getConnections } from "@/lib/local-store/project-data";
import { createConnectionSchema } from "@/lib/validations/connection";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const connections = await getConnections(id);
  if (connections === null) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ connections });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = createConnectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  if (parsed.data.sourceCardId === parsed.data.targetCardId) {
    return NextResponse.json({ error: "같은 카드끼리는 연결할 수 없습니다." }, { status: 400 });
  }

  const connection = await createConnection(id, parsed.data);
  if (!connection) {
    return NextResponse.json(
      { error: "프로젝트 또는 카드를 찾을 수 없습니다." },
      { status: 404 },
    );
  }
  return NextResponse.json({ connection }, { status: 201 });
}
