import { NextResponse } from "next/server";

import { getCards, getConnections, getProject } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;

  const [project, cards, connections] = await Promise.all([
    getProject(id),
    getCards(id),
    getConnections(id),
  ]);

  if (!project || cards === null || connections === null) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    project: { name: project.name, goal: project.goal },
    cards,
    connections,
  };

  const safeName = project.name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "project";

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="thinkflow-export.json"; filename*=UTF-8''${encodeURIComponent(
        `${safeName}.thinkflow.json`,
      )}`,
    },
  });
}
