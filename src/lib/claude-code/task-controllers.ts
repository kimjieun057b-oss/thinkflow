// taskId → 현재 실행 중인 Claude Code 호출의 AbortController. 취소 API가 실제 프로세스를
// 종료시킬 수 있도록 task-runner/doc-import-runner가 실행 시작/종료 시점에 등록/해제한다.
// Next dev 서버 핫 리로드로 모듈이 다시 실행되면 비워질 수 있지만, 그 경우에도 실행 중이던
// 프로세스 자체는 그대로 끝까지 진행되고(취소 API만 "이미 끝남"으로 응답) 안전하다.
const controllers = new Map<string, AbortController>();

export function registerTaskController(taskId: string, controller: AbortController): void {
  controllers.set(taskId, controller);
}

export function unregisterTaskController(taskId: string): void {
  controllers.delete(taskId);
}

/** 등록된 프로세스가 있으면 중단시킨다. 이미 끝난 작업이면 false를 반환한다. */
export function abortTask(taskId: string): boolean {
  const controller = controllers.get(taskId);
  if (!controller) return false;
  controller.abort();
  return true;
}
