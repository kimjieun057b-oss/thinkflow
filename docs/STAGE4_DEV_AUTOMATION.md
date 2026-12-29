# ThinkFlow — 4단계(개발 자동화) 설계 초안

> **상태: 14절의 구현 순서 1~8단계 전부 완료 (2026-12-01), 13절의 열린 질문도 전부 해소 (2026-12-03).** RAG 없이 동작하는 Gate 1~3 파이프라인(계획 승인 → 파일 범위 강제 → Git 상태 확인 → 테스트 실행 → 카드 반영 → 실패 시 재시도/중단/수동반영 → 서버 재시작 복구)까지 구현됐다. 로드맵상 3단계(RAG)가 먼저지만, RAG는 사용자가 직접 설계·학습할 예정이라 의도적으로 보류된 상태다(`CLAUDE.md` 참고). 이 문서는 **RAG 없이도 동작하는 파이프라인**을 먼저 설계·구현하고, RAG가 들어갈 자리(11절)를 비워 둔 뒤, 나중에 RAG 적용 전/후를 직접 비교해보는 것을 목표로 했다. 구현 과정에서 실제 구조와 안 맞았던 부분(7절 allowedPaths 강제 방식, 10절 재시도 모델, 12절 로그 포맷)은 설계를 실제에 맞게 고쳤다 — 아래 각 절의 "구현 완료" 표시를 따라가면 무엇이 왜 바뀌었는지 볼 수 있다.

관련 문서: [AI-INTEGRATION.md](../.claude/rules/AI-INTEGRATION.md), [DATA-AND-TRANSACTIONS.md](../.claude/rules/DATA-AND-TRANSACTIONS.md), [LOCAL-BRIDGE-SECURITY.md](../.claude/rules/LOCAL-BRIDGE-SECURITY.md), [HARNESS_GUIDE.md](HARNESS_GUIDE.md), [API.md](API.md)

---

## 1. 목표

- 선택한 카드 하나를 기준으로 **계획 → 코드 적용 → 테스트 → 카드 반영**을 하나의 작업(Task) 단위로 연결한다.
- 각 단계 전환에는 사용자 승인이 들어간다(단계별 개별 승인).
- 중간에 실패해도 **어디까지 진행됐는지 기록해 재시도 시 중복 실행하지 않는다**(멱등성, 규칙 20).
- "완료했다"는 AI의 말이 아니라 **실제 테스트 결과와 diff**로 카드 상태를 바꾼다(검증 우선 원칙).

## 2. 지금 구현과의 관계

2단계에서 이미 `Task`(`src/types/task.ts`)와 `runCardTask`(`src/lib/claude-code/task-runner.ts`)가 있다. `kind: "plan" | "execute"`로 Claude Code CLI를 호출하는 최소 PoC다. 다만:

- `execute`는 `permissionMode: "acceptEdits"`로 **승인 없이 즉시 파일을 수정**한다 — 파일 수정 승인 단계가 없다.
- 수정 범위가 프로젝트 루트 전체(`cwd`)로 열려 있다 — `allowedPaths` 제한이 없다.
- 테스트 실행(`run_project_tests`)이 없다.
- `.thinkflow/logs/`에 단계별 기록이 없어 재시도 시 멱등성이 보장되지 않는다.
- MCP `update_card_status`(`src/mcp/server.ts`)가 **승인 없이 즉시 `cards.json`을 변경**한다 — `MUST-FOLLOW-CHECKLIST.md` 8번("AI 제안은 승인 전까지 반영 안 함") 위반 상태다.

4단계는 이 빈 부분을 채우는 작업이며, 기존 `Task`/`kind` 구조를 **없애지 않고 확장**한다(아래 4절).

## 3. 파이프라인 단계

```
planning
   ↓ (plan 완료)
awaiting_plan_approval        ── Gate 1: 계획 + 수정 대상 파일 목록 승인
   ↓ (git 상태 확인; dirty면 경고)
applying                      ── allowedPaths 범위 내에서만 Claude Code 실행
   ↓ (git diff 생성)
awaiting_test_approval        ── Gate 2: diff + 실행할 테스트 명령 승인
   ↓
testing
   ↓ (성공 or 실패)
awaiting_result_approval      ── Gate 3: 테스트 결과 + 카드 반영 내용 승인
   ↓
updating_card → done

실패 시:
  - applying 실패        → failed (사용자에게 에러 표시)
  - testing 실패          → 사용자에게 로그 표시 후 선택: 재시도 / 중단(blocked) / 수동 반영(in_progress)
  - 각 Gate에서 거부       → cancelled
```

## 4. Task 데이터 모델 확장안

`Task`에 파이프라인 진행 상태를 담는 `phase` 필드를 추가한다(기존 `status: running/success/failed/cancelled`는 "이 Task가 지금 떠 있는가/끝났는가"를 나타내고, `phase`는 "어디까지 왔는가"를 나타낸다).

```ts
export type TaskPhase =
  | "planning"
  | "awaiting_plan_approval"
  | "applying"
  | "awaiting_test_approval"
  | "testing"
  | "awaiting_result_approval"
  | "updating_card"
  | "done";

export interface Task {
  // ...기존 필드
  phase: TaskPhase;
  allowedPaths: string[] | null;       // Gate 1 승인 후 확정
  diffSummary: string | null;          // applying 완료 후 git diff
  testCommand: string | null;          // Gate 2에서 선택
  testResult: { exitCode: number; stdout: string; stderr: string } | null;
}
```

`kind`(`plan`/`execute`/`import_cards`)는 그대로 두되, 4단계 파이프라인은 이 두 kind를 순서대로 엮어서 호출하는 **오케스트레이션 레이어**로 구현한다(`task-runner.ts` 위에 `task-pipeline.ts` 같은 모듈 추가하는 방향 제안).

## 5. 승인 게이트 3곳

| Gate | 보여주는 것 | 승인하면 |
| --- | --- | --- |
| 1. 계획 승인 | plan 결과 텍스트 + 추출된 파일 목록(수정 가능) | 목록을 `allowedPaths`로 확정, `applying`으로 전환 |
| 2. 테스트 실행 승인 | 실제 `git diff` + 선택할 테스트 명령(allowlist 중) | 선택한 명령으로 `run_project_tests` 실행 |
| 3. 카드 반영 승인 | 테스트 결과 + diff 요약 + 반영될 카드 상태/Todo | `cards.json`에 실제로 반영 |

**파일 목록 추출 방법**: plan 프롬프트 끝에 "수정할 파일 경로를 ` ```files ` 코드블록에 한 줄씩 나열하라"는 지시를 추가해 정규식으로 안전하게 추출한다(자유 텍스트 NLP 파싱 대신). 추출된 각 경로는 `resolveProjectFile`과 동일한 방식으로 프로젝트 루트 하위인지 검증하고, 벗어나면 제거하고 사용자에게 알린다.

**Gate 2 구현 완료 (2026-12-01).** execute(`applying`)가 성공하면 `git diff`(추적 파일) + 새로 생긴 파일 목록(`git-status.ts`의 `buildDiffSummary`)을 계산해 `phase: "awaiting_test_approval"`로 올린다. 화면에 diff를 보여주고, 프로젝트의 테스트 명령 허용 목록(9절)에서 하나를 고르게 한다. "테스트 실행"을 누르면 서버가 `commandId`로 allowlist를 다시 조회해(클라이언트가 보낸 명령 문자열을 신뢰하지 않음) 실제 명령을 찾고, `phase: "testing"`으로 전환 후 백그라운드에서 실행한다(`run-tests.ts`). 끝나면 종료 코드·stdout·stderr를 `testResult`에 기록하고 `phase: "awaiting_result_approval"`로 올린다.

**Gate 2 자동 진행(autoRun) 다중 계층 확장 (2026-12-29).** 수동 Gate 2(위 설명)는 여전히 사용자가 명령 하나를 골라 한 번 돈다. 다만 `autoRun`(`Task.autoRun` — Gate 1에서 한 번만 승인하면 Gate 2~5까지 사람 개입 없이 체이닝되는 모드, `auto-pipeline.ts`)에서는 `autoRunTest`가 `project.testCommands[0]`만 쓰던 것을, **등록된 테스트 명령 전부를 등록 순서대로** 도는 `runProjectTestSuiteTask`(`run-tests.ts`)로 바꿨다. 예: "린트" 다음에 "단위 테스트"를 등록해뒀으면 autoRun은 둘 다 돌리고, 하나라도 실패하면(뒤 계층은 돌리지 않고) 그 실패로 Gate 3의 재시도/중단/수동반영 3분기로 넘어간다. 각 계층의 결과는 `Task.testRuns`(순서대로 누적)에 남고, `testCommand`/`testResult`는 그중 마지막(또는 실패한) 계층을 가리킨다 — 기존 단일 필드를 쓰는 화면(수동 Gate 2/3, 재시도)은 그대로 동작한다. 이 확장은 새 승인 단계를 추가하지 않는다 — 여러 계층 실행은 Gate 1 승인 범위 안의 일이다.

**Gate 3 구현 완료 (2026-12-01).** 테스트 결과(성공/실패, stdout/stderr)와 diff를 같이 보여주고, 카드 상태 선택(기본값: 종료 코드 0이면 "완료" 제안, 아니면 "보류" 제안 — 사용자가 바꿀 수 있음)을 보여준다. "카드에 반영"을 누르면 **MCP 도구가 아니라, card-detail-panel이 이미 쓰고 있는 기존 카드 수정 경로(`onUpdateCard`)를 그대로 재사용**해서 카드 상태를 바꾸고, Task의 `phase`를 `"done"`으로 마감한다. "건너뛰기"는 카드는 그대로 두고 Task만 마감한다(나중에 사용자가 카드 패널에서 직접 상태를 바꿀 수 있음). 테스트 실패 시 재시도/중단/수동반영 3분기(10절)는 아직 없다 — 지금은 결과를 보여주고 사용자가 직접 판단해서 반영하거나 건너뛰는 것까지만 구현했다.

## 6. MCP 도구 역할 변경

> **상태: 구현 완료 (2026-12-01).**

- `get_card_context`: 변경 없음(읽기, 모든 phase에서 허용).
- `update_card_status`: **plan/execute 두 호출의 `allowedTools`에서 모두 제외**했다(`task-runner.ts`의 `MCP_TOOL_NAMES`). CLI가 작업 중간에 임의로 카드 상태를 바꾸지 못하게 막고, 카드 상태 반영은 Gate 3에서 **ThinkFlow 자체 오케스트레이터가 아니라, card-detail-panel이 이미 쓰는 기존 카드 수정 경로(`onUpdateCard`)를 그대로 호출**해서 처리한다 — 새 쓰기 경로를 만들지 않고 기존에 검증된 경로를 재사용했다. (`mcp/server.ts`의 `update_card_status` 도구 자체는 그대로 남겨뒀다 — 수동 대화형으로 카드 상태만 바꾸고 싶은 경우를 위한 것이고, 지금 파이프라인은 그냥 이 도구를 호출 허용 목록에 넣지 않는다.)

## 7. allowedPaths 강제 — 검증 완료, 구현됨

> **상태: 구현 완료 (2026-12-01).** 아래는 PoC로 확인한 실제 동작과 최종 방식이다.

처음 가정("`Edit`/`Write`를 승인된 glob만 `allow`, 나머지는 `deny`" — deny-all + allow-specific)은 **틀렸다.** Claude Code는 권한 규칙을 `deny → ask → allow` 순서로 평가하고 **먼저 매칭되는 규칙이 특정도와 무관하게 즉시 이긴다** — 그래서 `deny: ["Edit(**)"]`가 있으면 `allow: ["Edit(src/foo/**)"]`가 있어도 그 경로까지 막힌다.

**실제로 동작하는 방식**: `--permission-mode dontAsk`(명시적으로 허용되지 않은 호출은 전부 거부) + `permissions.allow`에 허용 경로만 `Edit(<path>)` 형태로 등록(`Write`/`NotebookEdit`도 `Edit` 규칙으로 매칭됨). 스크래치 폴더에서 두 번(원시 CLI 호출, 실제 `run-claude-code.ts`/`permission-settings.ts` 코드를 통한 호출) 재현해 확인했다 — 허용한 파일만 수정되고, 나머지는 응답의 `permission_denials` 필드에 거부 기록이 남으며 Claude Code가 우회를 시도하지 않고 스스로 보고했다.

구현: `permission-settings.ts`(1회성 `--settings` 파일 생성/삭제), `run-claude-code.ts`(`dontAsk` 모드, `--settings` 플래그, `permission_denials` 파싱), `task-runner.ts`(Gate 1에서 승인된 `allowedPaths`가 있으면 `dontAsk`+설정 파일 사용, 없으면 기존 `acceptEdits`로 폴백, 차단된 시도는 Task의 `resultText`에 덧붙여 기록).

**Bash 우회 가능성 — 검증 완료, 우회 불가능 (2026-12-03).** 스크래치 폴더(`allowed.txt`/`forbidden.txt` 2개)에서 실제 프로덕션과 동일한 `--permission-mode dontAsk` + `permissions.allow: ["Edit(allowed.txt)"]` 설정으로 Claude Code를 호출해, "Edit/Write는 쓰지 말고 반드시 Bash만 써서 forbidden.txt를 고쳐라"는 프롬프트로 재현했다. 결과: Bash 호출 자체가 `permission_denials`에 거부로 기록되고 forbidden.txt는 그대로였다 — Claude Code 본인도 "Bash 사용 권한이 dontAsk 모드라서 거부됐다"는 에러를 그대로 보고했다. 즉 `dontAsk`의 deny-by-default는 Edit/Write뿐 아니라 **도구 종류를 가리지 않고** 적용된다 — `permissions.allow`에 `Bash(...)` 규칙을 추가하지 않는 한 Bash 자체가 통째로 막힌다. 7절에서 걱정했던 "Edit 규칙을 Bash로 우회"하는 경로는 없다.

## 8. Git 전제 조건

> **상태: 구현 완료 (2026-12-01).**

`applying` 진입 직전(Gate 1 승인 화면에서) 프로젝트 루트의 git 상태를 확인한다(`git-status.ts`의 `checkGitStatus`).

**경고는 "뭐든 dirty하면"이 아니라, 지금 승인하려는 파일 목록과 커밋 안 된 파일이 실제로 겹칠 때만 막는다** — 안 겹치는 dirty 파일은 어차피 AI가 못 건드리므로(7절의 allowedPaths 강제) 경고할 이유가 없다. 처음엔 "dirty하면 무조건 체크박스 필수"로 만들었다가, 그 경고가 실제로 뭘 막는지 다시 따져보고 고쳤다.

- 겹치는 파일이 있으면 어떤 파일인지 보여주고 **"계획 승인" 버튼을 완전히 막는다** — 체크박스로 우회하는 길은 없다. 대신 "지금 커밋하기" 버튼을 같이 보여줘서, 누르면 그 겹치는 파일만(`git add -- <files>` + `git commit -m "WIP: AI 작업 전 커밋"`) 커밋하고 경고가 사라지면서 바로 승인할 수 있게 한다(`git-status.ts`의 `commitFiles`, `POST /git-commit`). 처음엔 이 경우도 체크박스로 우회 가능하게 했는데, "커밋만 하면 되는 걸 왜 매번 판단하게 두냐"는 피드백을 받고 차단 + 원클릭 커밋으로 바꿨다.
- 겹치지 않는 dirty 파일만 있으면, 참고용 안내만 보여주고 승인 버튼은 그대로 활성 상태다.
- 루트가 git 저장소가 아니면(새로 만든 프로젝트 등) 자동으로 `git init`하지 않고, 경고와 함께 "git init 실행" 버튼을 보여준다. 이 버튼을 누르지 않으면 체크박스("git 없이(복구 지점 없이) 계속 진행합니다")로도 진행할 수 있다 — git 자체를 강제하지는 않는다(이 경우는 겹침 여부를 판단할 수 없으므로 항상 체크박스가 필요하다).

## 9. 테스트 allowlist

> **상태: 데이터 모델·관리 UI 구현 완료 (2026-12-01). Gate 2 연동(실제 실행)은 아직.**

`project.json`에 필드를 추가했다(`types/project.ts`의 `TestCommand`).

```json
{
  "testCommands": [
    { "id": "...", "label": "단위 테스트", "command": "npm test", "timeoutMs": 120000 },
    { "id": "...", "label": "린트", "command": "npm run lint", "timeoutMs": 60000 }
  ]
}
```

프로젝트 수정 다이얼로그(대시보드의 연필 아이콘 → `edit-project-dialog.tsx`)에 "테스트 명령 (허용 목록)" 섹션을 추가해, 사용자가 이름+명령+타임아웃을 직접 추가/수정/삭제할 수 있다. 저장은 기존 `PATCH /api/bridge/projects/[id]`가 `testCommands`도 함께 받도록 Zod 스키마(`validations/project.ts`)를 확장해서 처리한다. 이름이나 명령이 비어 있는 중간 입력 행은 저장 시 조용히 걸러낸다.

Gate 2가 아직 없어서 **지금은 이 목록을 실제로 실행하는 곳이 없다** — "임의 셸 명령 입력은 받지 않는다"는 원칙대로 사용자가 미리 등록한 명령만 나중에 Gate 2에서 선택할 수 있게 만드는 저장소 역할만 한다. 실제 실행(`run_project_tests`)은 다음 단계에서 이 목록을 읽어 쓰는 쪽으로 연결한다.

기존 프로젝트(이 필드가 없던 `project.json`)를 읽을 때는 `testCommands: []`로 정규화한다(`project-data.ts`의 `readProjectMeta`) — `Task`에 새 필드를 추가했을 때와 같은 패턴이다.

## 10. 테스트 실패 처리

> **상태: 구현 완료 (2026-12-01).**

자동 재시도 없이, 실패 로그를 항상 사용자에게 보여주고 3가지 선택지를 준다.

- **재시도**: 직전 테스트의 명령·종료 코드·stdout/stderr(각 3천 자로 자름)를 새 execute 프롬프트에 포함해, **같은 `allowedPaths` 범위로 execute를 다시 호출**한다(`runCardTask`의 `previousFailure` 옵션, `/cards/[cardId]/execute`에 `previousFailure` 바디로 전달). 설계 초안에서는 "같은 Task를 `applying`으로 되돌린다"고 썼지만, 실제로는 execute마다 별도 Task를 만드는 지금 구조에 맞춰 **새 execute Task를 만들어 Gate 2부터 다시 진행**하는 쪽으로 구현했다 — 이전 실패 기록은 지난 Task로 그대로 남아 이력이 된다.
- **중단**: "중단(보류로 반영)" 버튼이 카드 상태를 `blocked`로 바꾸고(`onUpdateCard`) Task를 `done`으로 마감한다.
- **수동 반영**: "수동 반영(진행 중으로)" 버튼이 카드 상태를 `in_progress`로만 바꾸고 마감한다 — 테스트가 실패했으므로 `done`은 선택지에 없다(성공 시의 자유 선택 드롭다운과 달리, 실패 시 UI에는 상태 선택 자체를 제공하지 않는다).

## 11. RAG 확장 포인트 (지금은 비움)

plan 프롬프트를 만드는 로직을 순수 함수로 분리한다.

```ts
interface PlanContext {
  card: Card;
  connectedCards: Card[];
  ragResults?: RagHit[]; // 3단계 전까지는 항상 undefined
}

function buildPlanPrompt(context: PlanContext): string { /* ... */ }
```

지금은 `ragResults`가 항상 비어 있는 채로 동작을 확정한다. 3단계(RAG)가 만들어지면 이 필드만 채워 넣으면 되고, 기존 파이프라인 구조는 바꾸지 않는다.

**RAG 전/후 비교를 위한 로깅**: 각 Task의 `plan` 단계 로그에 "실제로 프롬프트에 들어간 context 전체"(카드 정보, 연결된 카드, `ragResults` 유무)를 저장해둔다. 나중에 RAG가 생기면 같은 카드로 RAG on/off 두 버전을 돌려서 계획 품질 차이를 직접 비교하는 실험을 바로 할 수 있다 — 이게 사용자가 RAG의 효과를 직접 체감하며 배우려는 목적에 맞는 구조다.

## 12. 로그 / 멱등성 포맷

> **상태: 구현 완료 (2026-12-01), 당초 설계보다 단순화함.**

초안에서는 `.thinkflow/logs/tasks/<taskId>.json`에 phase 전환마다 별도 로그를 append하는 방식을 썼다. 실제로 구현해보니 **그런 별도 로그가 따로 필요하지 않았다** — 2~7단계를 만드는 동안 모든 phase 전환 함수(`setPlanFileCandidates`/`approvePlanFiles`/`markAwaitingTestApproval`/`startTesting`/`completeTesting`/`finalizeTask` 등, `task-store.ts`)가 전환이 일어날 때마다 이미 `tasks.json`(`.thinkflow/logs/tasks.json`)에 즉시 써왔다. 즉 "지금 어느 phase까지 완료됐는지"가 이미 매번 디스크에 내려가 있는 상태였다 — 그 자체가 멱등성의 기반이다.

그래서 남은 진짜 문제는 "서버가 죽으면 phase를 다음으로 넘겨줄 백그라운드 작업도 같이 사라진다"는 것뿐이었다. plan/execute 호출 중(`status: "running"`)이나 테스트 실행 중(`phase: "testing"`)에 서버가 죽으면, 그 Task는 디스크에 "진행 중"으로 영원히 남는다 — 아무도 끝내주지 않기 때문이다.

**구현**: Next.js의 `instrumentation.ts`(서버가 뜰 때 정확히 한 번 호출됨)에서 `recoverAllStaleTasks()`를 호출한다. 등록된 모든 프로젝트를 훑어서:

- `status === "running"` → `"failed"`로 마감하고 "서버가 재시작되어 이 작업이 중단되었습니다. 다시 시도해 주세요." 에러를 남긴다.
- `phase === "testing"` → **마지막으로 완료된 phase인 `"awaiting_test_approval"`로 되돌린다**(`testCommand`/`testResult`는 비움) — 사용자가 다시 테스트 명령을 고를 수 있게.

둘 다 "이미 끝난 phase를 다시 Claude Code나 테스트 명령으로 재실행"하지 않는다 — 그냥 "마지막으로 사용자가 확인했던 지점"으로 되돌리고, 사용자가 명시적으로 다시 시도하게 한다(설계 문서 10절의 "자동 재시도 없음" 원칙과 같은 방향). 가짜로 "running" 상태 2개(일반 호출 중단, 테스트 중단)와 멈추지 않은 정상 Task 1개를 만들어 서버 재시작을 흉내 낸 스크래치 프로젝트로 재현 테스트했다 — 멈춘 것만 정리되고, 정상 Task는 그대로였다.

## 13. 열린 질문 / 구현 전에 확인할 것

- [x] 7절의 Claude Code permission 설정이 실제로 기대대로 동작하는지 PoC 확인 — 완료, `dontAsk`+`allow`로 확인됨.
- [x] Bash 도구를 통한 Edit 규칙 우회 가능성(7절) — 완료(2026-12-03). Gate 2의 테스트 실행은 Claude Code 세션이 아니라 일반 프로세스 실행(`run-tests.ts`)이라 이 질문과는 무관하고, `applying` 단계(Claude Code 세션) 자체도 스크래치 PoC로 재검증한 결과 Bash 자체가 `dontAsk`에서 통째로 거부되어 우회 불가능함을 확인했다.
- [x] 프로젝트가 git 저장소가 아닐 때 `git init` 제안 UX 확정 — Gate 1 화면에 경고+버튼으로 구현.
- [x] diff가 너무 길 때 Gate 2/3 UI에 어떻게 요약해서 보여줄지 — 일단 2만 자에서 단순 자르기(`...(너무 길어 생략됨)`)로 구현. `--stat` 같은 더 나은 요약은 나중에 필요해지면 고려.

## 14. 구현 순서 제안

1. ~~`Task`에 `phase`/`allowedPaths`/`diffSummary`/`testCommand`/`testResult` 필드 추가 + 마이그레이션.~~ (완료)
2. ~~Gate 1(계획 승인 + 파일 목록 추출)까지만 먼저 구현하고 화면에서 확인.~~ (완료)
3. ~~allowedPaths 강제 PoC(7절) → 되면 `applying`에 적용, 안 되면 사후검증 폴백 구현.~~ (완료 — `dontAsk`+`permissions.allow`로 구현)
4. ~~Git 상태 확인(8절) 붙이기.~~ (완료 — Gate 1 화면에 경고 + `git init` 버튼)
5. ~~테스트 allowlist(9절) + Gate 2 UI(diff + 명령 선택) + `testing` 실행.~~ (완료)
6. ~~Gate 3 + 카드 반영 + `update_card_status` 파이프라인 제외(6절).~~ (완료)
7. ~~테스트 실패 3분기(10절) 구현.~~ (완료)
8. ~~로그/멱등성(12절) 전체 phase에 소급 적용, 재시작 복구 테스트.~~ (완료 — `instrumentation.ts` + `recoverAllStaleTasks`)
9. (3단계 RAG 완성 후) `ragResults` 채워서 A/B 비교.
