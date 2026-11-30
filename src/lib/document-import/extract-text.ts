import path from "node:path";

/** 업로드된 기획 문서(.md/.pdf)에서 분석용 텍스트를 추출하고 길이를 제한한다. */

export const SUPPORTED_DOC_EXTENSIONS = [".md", ".markdown", ".pdf"] as const;

const MAX_DOC_CHARS = 60_000;
// 스캔(이미지 전용) PDF처럼 텍스트가 거의 추출되지 않는 경우를 "내용 없음"으로 판정한다.
const MIN_DOC_CHARS = 20;

export class UnsupportedDocTypeError extends Error {
  constructor(message = "지원하지 않는 파일 형식입니다 (.md, .pdf만 지원).") {
    super(message);
    this.name = "UnsupportedDocTypeError";
  }
}

export class EmptyDocTextError extends Error {
  constructor(
    message = "문서에서 읽을 수 있는 텍스트를 찾지 못했습니다. 이미지로만 구성된(스캔) PDF는 지원하지 않습니다.",
  ) {
    super(message);
    this.name = "EmptyDocTextError";
  }
}

export interface ExtractedDoc {
  text: string;
  truncated: boolean;
}

export function isSupportedDocFile(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase();
  return (SUPPORTED_DOC_EXTENSIONS as readonly string[]).includes(ext);
}

export async function extractDocText(fileName: string, buffer: Buffer): Promise<ExtractedDoc> {
  const ext = path.extname(fileName).toLowerCase();

  let text: string;
  if (ext === ".md" || ext === ".markdown") {
    text = buffer.toString("utf-8");
  } else if (ext === ".pdf") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      // pdf-parse의 페이지 구분자("-- N of M --")는 실제 내용이 아니므로 제거한다.
      text = result.text.replace(/--\s*\d+\s*of\s*\d+\s*--/g, "\n");
    } finally {
      await parser.destroy();
    }
  } else {
    throw new UnsupportedDocTypeError();
  }

  const trimmed = text.trim();
  if (trimmed.length < MIN_DOC_CHARS) {
    throw new EmptyDocTextError();
  }
  if (trimmed.length <= MAX_DOC_CHARS) {
    return { text: trimmed, truncated: false };
  }
  return { text: trimmed.slice(0, MAX_DOC_CHARS), truncated: true };
}
