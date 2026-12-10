import path from "node:path";

/**
 * Local Agent Bridge의 "작업 큐": 같은 프로젝트 루트(같은 Git 작업 폴더)를 대상으로 하는
 * Claude Code CLI 호출(plan/execute/import_cards)과 테스트 실행(run_project_tests)은 서로
 * 동시에 돌면 같은 파일을 동시에 쓰거나 git 상태(diff)를 서로 어긋나게 읽을 수 있다
 * (예: 카드 A의 execute가 파일을 쓰는 동안 카드 B의 execute가 같은 루트에서 git diff를 찍으면
 * A의 변경이 섞여 들어온다). 카드 단위 중복 실행 방지(task-runner.ts의 pendingCardLocks)로는
 * 막을 수 없는, "같은 프로젝트 루트"를 기준으로 한 동시성 문제라 별도로 막는다.
 *
 * 프로젝트 루트별로 FIFO 큐를 두고, 등록된 작업을 한 번에 하나씩만 실행한다. 등록 시점에는
 * 큐에 자리만 잡아두고, 실제 실행은 앞선 작업이 끝난 뒤 시작한다.
 */

const queues = new Map<string, Promise<void>>();

function keyFor(rootPath: string): string {
  return path.resolve(rootPath);
}

/**
 * `run`을 이 프로젝트 루트의 큐에 넣는다. 같은 루트에 대해 이미 대기/실행 중인 작업이 있으면
 * 그 작업(들)이 끝난 뒤에 실행된다. 반환된 프라미스는 `run`의 결과를 그대로 전달한다 — 앞선
 * 작업의 성공/실패와 무관하게 큐는 계속 진행된다(한 작업의 실패가 이후 작업을 영원히 막지 않음).
 */
export function enqueueProjectTask<T>(rootPath: string, run: () => Promise<T>): Promise<T> {
  const key = keyFor(rootPath);
  const previous = queues.get(key) ?? Promise.resolve();

  const result = previous.then(run, run);

  // 큐 체이닝용 프라미스는 항상 성공으로 귀결시켜, 한 작업의 실패가 다음 작업의 시작을
  // 막지 않게 한다. 호출자에게 돌려주는 `result`는 그대로 reject될 수 있다.
  const chained = result.then(
    () => undefined,
    () => undefined,
  );
  queues.set(key, chained);

  // 이 작업이 큐에 등록된 마지막 작업이었다면(뒤에 아무도 더 안 붙었다면), 끝난 뒤 맵에서
  // 지워 오래 떠 있는 빈 큐가 메모리에 계속 쌓이지 않게 한다.
  void chained.then(() => {
    if (queues.get(key) === chained) {
      queues.delete(key);
    }
  });

  return result;
}
