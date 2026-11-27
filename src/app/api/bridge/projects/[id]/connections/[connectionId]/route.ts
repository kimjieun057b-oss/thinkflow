import { NextResponse } from "next/server";

import { deleteConnection } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string; connectionId: string }> };

export async function DELETE(_request: Request, { params }: Context) {
  const { id, connectionId } = await params;
  const removed = await deleteConnection(id, connectionId);
  if (!removed) {
    return NextResponse.json({ error: "연결을 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
