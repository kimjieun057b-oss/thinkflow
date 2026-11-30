import { NextResponse } from "next/server";

import { UnsafeProjectPathError } from "@/lib/local-store/paths";
import { scanForProjects } from "@/lib/local-store/project-data";
import { scanProjectsSchema } from "@/lib/validations/project";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = scanProjectsSchema.safeParse({
    baseDir: searchParams.get("baseDir") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const { baseDir, candidates } = await scanForProjects(parsed.data.baseDir);
    return NextResponse.json({ baseDir, candidates });
  } catch (error) {
    if (error instanceof UnsafeProjectPathError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    const message = error instanceof Error ? error.message : "폴더를 스캔하지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
