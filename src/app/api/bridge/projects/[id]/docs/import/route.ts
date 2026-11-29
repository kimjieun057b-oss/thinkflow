import { promises as fs } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { runDocImportTask } from "@/lib/claude-code/doc-import-runner";
import {
  extractDocText,
  isSupportedDocFile,
  EmptyDocTextError,
  UnsupportedDocTypeError,
} from "@/lib/document-import/extract-text";
import { resolveDocFile, resolveDocsDir } from "@/lib/local-store/paths";
import { getProjectRootPath } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File) || !file.name) {
    return NextResponse.json({ error: "업로드할 파일(file)이 필요합니다." }, { status: 400 });
  }

  if (!isSupportedDocFile(file.name)) {
    return NextResponse.json(
      { error: "지원하지 않는 파일 형식입니다 (.md, .pdf만 지원)." },
      { status: 400 },
    );
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "파일 용량이 너무 큽니다 (최대 15MB)." }, { status: 400 });
  }

  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "파일 용량이 너무 큽니다 (최대 15MB)." }, { status: 400 });
  }

  const savedFileName = `${Date.now()}-${file.name}`;
  const docAbsolutePath = resolveDocFile(rootPath, savedFileName);
  await fs.mkdir(resolveDocsDir(rootPath), { recursive: true });
  await fs.writeFile(docAbsolutePath, buffer);
  const docPath = path.relative(rootPath, docAbsolutePath);

  let extracted;
  try {
    extracted = await extractDocText(savedFileName, buffer);
  } catch (error) {
    const message =
      error instanceof UnsupportedDocTypeError || error instanceof EmptyDocTextError
        ? error.message
        : "문서에서 텍스트를 추출하지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const task = await runDocImportTask(id, extracted.text, file.name, extracted.truncated);
  if (!task) {
    return NextResponse.json({ error: "분석 작업을 시작하지 못했습니다." }, { status: 404 });
  }

  return NextResponse.json({ task, docPath }, { status: 202 });
}
