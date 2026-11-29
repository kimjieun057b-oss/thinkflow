import path from "node:path";

/**
 * 업로드된 기획 문서(.md/.pdf)에서 분석용 텍스트를 추출한다. 원본 파일은
 * 건드리지 않고(읽기만 함), 추출 결과는 길이를 제한해 Claude Code CLI 호출이
 * 무한정 커지지 않게 한다.
 */

export const SUPPORTED_DOC_EXTENSIONS = [".md", ".markdown", ".pdf"] as const;

const MAX_DOC_CHARS = 60_000;
// 추출된 텍스트가 이 길이보다 짧으면 "파싱은 됐지만 내용이 없다"로 보고 분석을
// 시작하지 않는다 — 이미지로만 구성된(스캔) PDF 등은 pdf-parse가 페이지 수는
// 읽어도 텍스트는 거의/전혀 추출하지 못한다 (legacy/file-import-security.md
// "이미지로만 구성된 PDF는 MVP에서 지원하지 않는다"와 동일한 취지).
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
      // pdf-parse가 페이지 사이에 끼워 넣는 "-- N of M --" 구분자는 실제 문서
      // 내용이 아니다 — 스캔(이미지 전용) PDF처럼 페이지 수는 읽혀도 텍스트가
      // 없는 경우, 이 구분자만 남아 "내용 있음"으로 잘못 판정하지 않도록 제거한다.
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
