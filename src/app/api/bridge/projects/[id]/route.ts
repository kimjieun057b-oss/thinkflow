import { NextResponse } from "next/server";

import { UnsafeProjectPathError } from "@/lib/local-store/paths";
import {
  deleteProjectEntry,
  getProject,
  moveProjectRoot,
  ProjectPathConflictError,
  updateProject,
} from "@/lib/local-store/project-data";
import { updateProjectSchema } from "@/lib/validations/project";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ project });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { rootPath, ...rest } = parsed.data;

  try {
    if (rootPath) {
      await moveProjectRoot(id, rootPath);
    }

    const project = await updateProject(id, rest);
    if (!project) {
      return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
    }
    return NextResponse.json({ project });
  } catch (error) {
    if (error instanceof UnsafeProjectPathError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof ProjectPathConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : "프로젝트 수정에 실패했습니다.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const removed = await deleteProjectEntry(id);
  if (!removed) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
