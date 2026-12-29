import { UnsafeProjectPathError, resolveWithinRoot } from "@/lib/local-store/paths";

/** plan 응답 끝의 ```files``` 코드블록에서 수정 대상 파일 경로 후보를 추출한다 (Gate 1). */
export function extractPlannedFiles(resultText: string): string[] {
  const match = resultText.match(/```files\s*\n([\s\S]*?)```/i);
  if (!match) return [];

  const lines = match[1]
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return Array.from(new Set(lines));
}

/** 응답 중 ```lang ...``` 코드블록 하나를 정규식으로 추출한다(자유 텍스트 NLP 파싱 대신). */
export function extractFencedBlock(resultText: string, lang: string): string | null {
  const re = new RegExp("```" + lang + "\\s*\\n([\\s\\S]*?)```", "i");
  const match = resultText.match(re);
  return match ? match[1].trim() || null : null;
}

/** 추출/사용자 편집된 경로 목록에서 프로젝트 루트를 벗어나는 경로를 걸러낸다. */
export function filterPathsWithinRoot(rootPath: string, candidates: string[]): string[] {
  const safe: string[] = [];
  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    try {
      resolveWithinRoot(rootPath, trimmed);
      safe.push(trimmed.replace(/\\/g, "/"));
    } catch (error) {
      if (!(error instanceof UnsafeProjectPathError)) throw error;
    }
  }
  return Array.from(new Set(safe));
}
