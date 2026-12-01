/**
 * Next.js가 서버 시작 시 1회 호출한다. 이전 서버 프로세스가 죽으면서 멈춘 채로 남은
 * Task(status: "running" / phase: "testing")를 정리한다(docs/STAGE4_DEV_AUTOMATION.md 12절).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { recoverAllStaleTasks } = await import("@/lib/local-store/task-recovery");
    await recoverAllStaleTasks();
  }
}
