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
const MAX_FILES = 10;

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;

  const formData = await request.formData().catch(() => null);
  const files = (formData?.getAll("file") ?? []).filter(
    (entry): entry is File => entry instanceof File && entry.name.length > 0,
  );

  if (files.length === 0) {
    return NextResponse.json({ error: "업로드할 파일(file)이 필요합니다." }, { status: 400 });
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json(
      { error: `한 번에 최대 ${MAX_FILES}개 파일까지 업로드할 수 있습니다.` },
      { status: 400 },
    );
  }

  // 하나라도 형식/용량이 안 맞으면 전체 요청을 거부한다 (일부만 저장된 채 실패하는 상태를 피함).
  for (const file of files) {
    if (!isSupportedDocFile(file.name)) {
      return NextResponse.json(
        { error: `지원하지 않는 파일 형식입니다 (.md, .pdf만 지원): ${file.name}` },
        { status: 400 },
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `파일 용량이 너무 큽니다 (최대 15MB): ${file.name}` },
        { status: 400 },
      );
    }
  }

  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  await fs.mkdir(resolveDocsDir(rootPath), { recursive: true });

  const docPaths: string[] = [];
  const docs: { fileName: string; text: string; truncated: boolean }[] = [];
  const skipped: { fileName: string; reason: string }[] = [];

  for (const file of files) {
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `파일 용량이 너무 큽니다 (최대 15MB): ${file.name}` },
        { status: 400 },
      );
    }

    const savedFileName = `${Date.now()}-${file.name}`;
    const docAbsolutePath = resolveDocFile(rootPath, savedFileName);
    await fs.writeFile(docAbsolutePath, buffer);
    docPaths.push(path.relative(rootPath, docAbsolutePath));

    try {
      const extracted = await extractDocText(savedFileName, buffer);
      docs.push({ fileName: file.name, text: extracted.text, truncated: extracted.truncated });
    } catch (error) {
      // 파일은 이미 저장했으니(docPaths에 남음) 텍스트 추출만 실패한 파일은 분석 대상에서
      // 빼고 넘어간다 — 스캔 PDF 1개 때문에 나머지 문서 분석까지 막을 이유는 없다.
      const message =
        error instanceof UnsupportedDocTypeError || error instanceof EmptyDocTextError
          ? error.message
          : "문서에서 텍스트를 추출하지 못했습니다.";
      skipped.push({ fileName: file.name, reason: message });
    }
  }

  if (docs.length === 0) {
    return NextResponse.json(
      { error: skipped[0]?.reason ?? "문서에서 텍스트를 추출하지 못했습니다." },
      { status: 400 },
    );
  }

  const task = await runDocImportTask(id, docs);
  if (!task) {
    return NextResponse.json({ error: "분석 작업을 시작하지 못했습니다." }, { status: 404 });
  }

  return NextResponse.json({ task, docPaths, skipped }, { status: 202 });
}
