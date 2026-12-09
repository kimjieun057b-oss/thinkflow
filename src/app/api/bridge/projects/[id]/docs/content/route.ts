import { promises as fs } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import {
  extractDocText,
  isSupportedDocFile,
  EmptyDocTextError,
  UnsupportedDocTypeError,
} from "@/lib/document-import/extract-text";
import { resolveDocsDir, resolveWithinRoot, UnsafeProjectPathError } from "@/lib/local-store/paths";
import { getProjectRootPath } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

// 카드의 relatedDocPaths에 저장된 문서 하나의 내용을 읽기 전용으로 반환한다 (수정 없음).
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const relativePath = new URL(request.url).searchParams.get("path");
  if (!relativePath) {
    return NextResponse.json({ error: "path 파라미터가 필요합니다." }, { status: 400 });
  }

  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  let absolutePath: string;
  try {
    absolutePath = resolveWithinRoot(rootPath, relativePath);
  } catch (error) {
    if (error instanceof UnsafeProjectPathError) {
      return NextResponse.json({ error: "허용되지 않은 경로입니다." }, { status: 403 });
    }
    throw error;
  }

  const docsDir = resolveDocsDir(rootPath);
  const relativeToDocsDir = path.relative(docsDir, absolutePath);
  if (relativeToDocsDir.startsWith("..") || path.isAbsolute(relativeToDocsDir)) {
    return NextResponse.json({ error: "허용되지 않은 경로입니다." }, { status: 403 });
  }

  const fileName = path.basename(absolutePath);
  if (!isSupportedDocFile(fileName)) {
    return NextResponse.json({ error: "지원하지 않는 문서 형식입니다." }, { status: 400 });
  }

  let buffer: Buffer;
  try {
    buffer = await fs.readFile(absolutePath);
  } catch {
    return NextResponse.json({ error: "문서를 찾을 수 없습니다." }, { status: 404 });
  }

  try {
    const { text, truncated } = await extractDocText(fileName, buffer);
    return NextResponse.json({ fileName, text, truncated });
  } catch (error) {
    const message =
      error instanceof UnsupportedDocTypeError || error instanceof EmptyDocTextError
        ? error.message
        : "문서에서 텍스트를 추출하지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
