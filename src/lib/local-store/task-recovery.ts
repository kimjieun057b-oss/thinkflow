import { readRegistry } from "./registry";
import { recoverStaleTasksForRoot } from "./task-store";

/**
 * 서버 부팅 시(instrumentation.ts) 한 번 호출한다. 등록된 모든 프로젝트를 훑어, 이전
 * 서버 프로세스에서 멈춘 채로 남아 있는 Task를 정리한다(docs/STAGE4_DEV_AUTOMATION.md 12절).
 * 프로젝트 폴더가 사라졌거나 읽을 수 없는 경우는 조용히 건너뛴다 — 부팅 자체를 막지 않는다.
 */
export async function recoverAllStaleTasks(): Promise<void> {
  const entries = await readRegistry();
  let recoveredTotal = 0;

  await Promise.all(
    entries.map(async (entry) => {
      try {
        recoveredTotal += await recoverStaleTasksForRoot(entry.rootPath);
      } catch {
        // 프로젝트 폴더에 접근할 수 없는 경우(이동/삭제 등) — 다음 요청에서 자연스럽게 드러난다.
      }
    }),
  );

  if (recoveredTotal > 0) {
    console.log(
      `[ThinkFlow] 서버 재시작으로 중단된 작업 ${recoveredTotal}개를 정리했습니다.`,
    );
  }
}
