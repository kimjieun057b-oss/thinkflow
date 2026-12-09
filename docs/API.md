# ThinkFlow — Local Agent Bridge / Tool Interface 명세

`PRD.md`(개정안 반영) 4~7장을 기준으로, UI ↔ Local Agent Bridge ↔ MCP 도구 ↔ Claude Code 사이의 인터페이스를 정리한 문서다.

> 로드맵 1단계(설계 MVP: 프로젝트/카드/Todo/연결 CRUD)와 2단계(AI 연결: Claude Code CLI 호출 + MCP 도구 2개)가 `src/app/api/bridge/**`·`src/lib/claude-code/`·`src/mcp/`에 실제 구현되어 있다. 3단계(로컬 RAG) 검색 엔드포인트는 아직 "계획" 상태다. 이전 버전(Supabase 기반) API 명세는 `../../legacy/API.legacy.md` 참고.

---

## 1. 전체 구조

```
ThinkFlow UI (Next.js)
   │  HTTP/IPC (localhost)
   ▼
Local Agent Bridge (Node.js)
   │  ├─ 프로젝트 파일 I/O (project.json, cards.json, docs/)
   │  ├─ Git 상태 확인 / diff 기록
   │  ├─ 허용 명령 실행 (테스트 러너 등)
   │  └─ MCP 서버 — AI(Claude Code)에 도구로 노출
   ▼
Claude Code CLI (사용자 로그인 세션)
```

- UI는 Local Agent Bridge에만 통신하며, 브라우저에서 직접 파일 시스템에 접근하지 않는다 (PRD 4.1).
- Local Agent Bridge는 **허용된 프로젝트 루트 폴더** 밖의 경로에 접근하지 않는다 (PRD 5.2).
- MCP 도구는 Local Agent Bridge가 제공하는 기능을 AI가 선택적으로 호출할 수 있도록 노출한 것이다. UI가 직접 호출하는 로컬 API와 AI가 호출하는 MCP 도구는 내부적으로 같은 구현을 공유하되, 호출 경로(사람의 클릭 vs AI의 도구 선택)와 권한 승인 흐름이 다르다.

---

## 2. 공통 규칙

### 2.1 요청/응답 포맷

- Local Agent Bridge API는 로컬 전용 HTTP(`localhost`) 또는 Electron/Node IPC로 구현하며, 외부 네트워크에 노출하지 않는다.
- 요청/응답 바디는 JSON이다.
- 성공 응답은 리소스를 단수/복수 키로 감싸서 반환한다.
  - 단건: `{ "project": { ... } }`
  - 목록: `{ "cards": [ ... ] }`
- 생성은 `201`, 조회/수정/삭제는 각각 `200`을 반환한다.

### 2.2 프로젝트 경로 검증

- 모든 요청은 `projectId` 또는 프로젝트 루트 경로를 함께 받는다.
- Local Agent Bridge는 요청 경로가 등록된 프로젝트 루트의 하위 경로인지 검증한다. 상위 디렉터리 이동(`..`), 심볼릭 링크를 통한 루트 이탈을 차단한다.
- 루트를 벗어난 경로 요청은 `403`과 `{ "error": "허용되지 않은 경로입니다." }`를 반환한다.

### 2.3 승인(Approval) 흐름

도구/명령은 권한 등급에 따라 처리 방식이 다르다 (PRD 5.2, 7.2).

| 권한 등급     | 처리 방식                                                   |
| ------------- | -------------------------------------------------------------- |
| 읽기          | 자동 허용. 승인 UI 없이 즉시 실행                                |
| 쓰기 승인     | 실행 전 변경 diff/요약을 UI에 보여주고 사용자 승인 후 실행        |
| 실행 승인     | 실행할 명령(테스트 등)을 보여주고 사용자 승인 후 실행             |
| 파일 수정 승인 | Claude Code에 전달할 작업 범위·대상 파일을 보여주고 승인 후 실행   |

- 승인 대기 중인 작업은 `status: "pending_approval"`로 응답하고, 별도의 승인 API(`POST /bridge/approvals/[id]/approve` 또는 `reject`)로 확정한다.
- 삭제·외부 배포·Git push 등 되돌리기 어려운 작업은 이 흐름을 거치지 않고는 절대 실행되지 않는다 (PRD 2장 초기 제외 범위).

### 2.4 에러 포맷

| 상태 코드 | 의미                     | 바디 예시                                      |
| --------- | -------------------------- | ------------------------------------------------- |
| 400       | 요청 검증 실패              | `{ "error": "<Zod 검증 메시지>" }`                 |
| 403       | 허용되지 않은 경로/명령      | `{ "error": "허용되지 않은 경로입니다." }`           |
| 404       | 프로젝트/카드/Todo 없음     | `{ "error": "카드를 찾을 수 없습니다." }`            |
| 409       | 승인 대기 중 중복 요청       | `{ "error": "이미 처리 대기 중인 작업이 있습니다." }` |
| 500       | 브리지/파일시스템 오류       | `{ "error": "<에러 메시지>" }`                      |

---

## 3. 로컬 데이터 모델

프로젝트 폴더는 다음 구조를 기본으로 한다 (PRD 13.1).

```
<project-root>/
├── project.json       # 프로젝트 메타(이름, 목표, 생성/수정일, 현재 단계)
├── cards.json          # 기능 카드 목록(Todo, 완료 조건, 상태, 진행도 포함)
├── connections.json    # 카드 간 연결 관계(노드 엣지)
├── docs/                # PRD, 회의 메모, 기술 결정, 회고 등 문서성 자료 (RAG 색인 대상)
└── .thinkflow/
    ├── index/            # LanceDB 로컬 인덱스 파일
    └── logs/              # 실행 로그, diff 기록
```

### 3.1 `project.json`

```typescript
interface ProjectMeta {
  id: string;
  name: string;
  goal: string;
  rootPath: string;
  createdAt: string;
  updatedAt: string;
}
```

구현 메모: 초안에는 로드맵 단계를 나타내는 `currentStage` 필드가 있었지만, 이는 "이 프로젝트가 어떤 상태인지"가 아니라 "ThinkFlow 자체의 개발 로드맵 단계"와 개념이 겹쳐 혼동을 줄 수 있어 Stage 1 구현에서 제외했다. 프로젝트별 진행 상태가 실제로 필요해지면 그때 의미를 명확히 정의해 다시 추가한다.

레지스트리(`~/.thinkflow/registry.json`)는 `project.json`과 별개로, id→rootPath 매핑만 최소로 보관한다 (`{ id, rootPath, createdAt }[]`). 이름·목표 등은 항상 `project.json`이 원본이다.

### 3.2 `cards.json`

```typescript
type CardStatus = "not_started" | "in_progress" | "done" | "blocked";

interface TodoItem {
  id: string;
  title: string;
  done: boolean;
}

interface Card {
  id: string;
  title: string;
  description: string;
  completionCriteria: string[];
  todos: TodoItem[];
  status: CardStatus;
  progress: number; // 0-100, todos 완료 비율 기반
  relatedDocPaths: string[];
  retrospective: string | null;
  position: { x: number; y: number };
  createdAt: string;
  updatedAt: string;
}
```

### 3.3 `connections.json`

```typescript
interface CardConnection {
  id: string;
  sourceCardId: string;
  targetCardId: string;
  edgeType: "data" | "control" | "dependency";
}
```

자동 레이아웃은 초기 배치에만 사용하고, 사용자가 직접 수정한 `position`을 임의로 덮어쓰지 않는다.

---

## 4. Local Agent Bridge API — 구현 (Stage 1)

UI가 직접 호출하는 로컬 API. PRD 9.1 F-01~F-04 대응. Next.js Route Handler(`src/app/api/bridge/**`)로 구현되어 있으며, 로직은 `src/lib/local-store/project-data.ts`에 있다.

> 초안에서는 카드/연결을 `/bridge/cards/[id]`, `/bridge/connections/[id]`처럼 평면 경로로 스케치했지만, 실제 구현은 Next.js 라우팅과의 정합성을 위해 **항상 `projectId`를 포함하는 중첩 경로**(`/bridge/projects/[id]/cards/[cardId]`)를 사용한다. 아래 표는 구현된 실제 경로다.

### 4.1 Projects

| Method | Endpoint                 | 기능            | 상태 |
| ------ | --------------------------- | ----------------- | ---- |
| POST   | `/api/bridge/projects`          | 프로젝트 생성(루트 폴더 지정 포함) | 구현 |
| GET    | `/api/bridge/projects`          | 등록된 프로젝트 목록 | 구현 |
| GET    | `/api/bridge/projects/[id]`     | 프로젝트 상세       | 구현 |
| PATCH  | `/api/bridge/projects/[id]`     | 프로젝트 메타 수정   | 구현 |
| DELETE | `/api/bridge/projects/[id]`     | 프로젝트 등록 해제(로컬 파일은 삭제하지 않음, 목록에서만 제거) | 구현 |

- `POST /api/bridge/projects` 요청 바디: `{ "name": string, "goal"?: string, "rootPath"?: string }`
- `rootPath`를 비우면 서버가 `~/ThinkFlowProjects/<name 슬러그>`를 기본값으로 사용한다.
- `rootPath`가 이미 다른 프로젝트에 등록되어 있으면 `409`.

### 4.2 Cards

| Method | Endpoint                                                    | 기능          | 상태 |
| ------ | -------------------------------------------------------------- | --------------- | ---- |
| GET    | `/api/bridge/projects/[id]/cards`                               | 카드 목록        | 구현 |
| POST   | `/api/bridge/projects/[id]/cards`                               | 카드 생성        | 구현 |
| PATCH  | `/api/bridge/projects/[id]/cards/[cardId]`                      | 카드 수정(제목/설명/완료조건/상태/position/회고) | 구현 |
| DELETE | `/api/bridge/projects/[id]/cards/[cardId]`                      | 카드 삭제(연결된 connections도 함께 정리) | 구현 |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/todos`                | Todo 추가        | 구현 |
| PATCH  | `/api/bridge/projects/[id]/cards/[cardId]/todos/[todoId]`       | Todo 완료 토글/수정 | 구현 |
| DELETE | `/api/bridge/projects/[id]/cards/[cardId]/todos/[todoId]`       | Todo 삭제        | 구현 |

- 카드 위치(`position`) 변경은 캔버스에서 드래그가 끝난 시점(`onNodeDragStop`)에 `PATCH .../cards/[cardId]`를 호출한다 (캔버스 자동 저장, PRD 5.2).
- Todo 추가/토글/삭제 시 카드의 `progress`를 서버에서 재계산해 응답한다. 클라이언트는 이 값을 그대로 신뢰하고 직접 계산하지 않는다.

### 4.3 Connections

| Method | Endpoint                                              | 기능      | 상태 |
| ------ | ---------------------------------------------------------- | ----------- | ---- |
| GET    | `/api/bridge/projects/[id]/connections`                     | 연결 목록    | 구현 |
| POST   | `/api/bridge/projects/[id]/connections`                     | 연결 생성    | 구현 |
| DELETE | `/api/bridge/projects/[id]/connections/[connectionId]`      | 연결 삭제    | 구현 |

- `sourceCardId === targetCardId`면 `400`.
- 캔버스에서 두 카드를 드래그로 연결(`onConnect`)하면 바로 `edgeType: "dependency"`로 생성된다. 연결 유형을 사용자가 직접 고르는 UI는 Stage 1 범위에 포함하지 않았다 (추후 엣지 클릭 시 유형 변경 UI로 보완 예정).

### 4.4 Docs (문서 검색, 키워드 기준) — 계획 (Stage 3 · 로컬 RAG와 함께 도입)

| Method | Endpoint                          | 기능                        |
| ------ | ------------------------------------ | ----------------------------- |
| GET    | `/api/bridge/projects/[id]/docs`         | `docs/` 폴더 내 문서 목록       |
| GET    | `/api/bridge/projects/[id]/docs/search`  | 키워드 검색 (Query: `q`, RAG 붙이기 전 기준선, PRD 6.4) |

Stage 1에서는 `docs/` 폴더 자체는 프로젝트 생성 시 함께 만들지만(향후 RAG 색인 대상), 목록·검색 API는 아직 없다.

- `GET /api/bridge/projects/[id]/docs/content?path=<relativePath>` — 구현. 위 목록·검색(Stage 3)과는 별개로, 카드의 `relatedDocPaths`에 이미 저장된 특정 문서 하나의 텍스트를 읽기 전용으로 반환한다(카드 상세 패널의 "관련 문서" 미리보기용). `docs/` 하위 경로만 허용하며, 폴더 전체를 탐색·검색하지 않는다.

### 4.5 Claude Code 실행 + 개발 자동화 파이프라인 — 구현 (Stage 2 + Stage 4 Gate 1~3)

| Method | Endpoint                                                          | 기능                                                                                  | 상태 |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ---- |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/plan`                           | 선택 카드 기준 작업 계획 생성(Claude Code `--permission-mode plan` 호출, 읽기 전용)              | 구현 |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/execute`                        | 승인된 파일 범위(`allowedPaths`)에서 실제 코드 수정 실행. `previousFailure`를 body로 주면 Gate 3 "재시도" | 구현 |
| GET    | `/api/bridge/projects/[id]/tasks/[taskId]`                                | Task 상태/`phase`/결과/비용 조회 (polling 대상)                                             | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/approve-plan`                   | **Gate 1**: plan이 제안한(또는 사용자가 수정한) 파일 목록을 `allowedPaths`로 확정                  | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/reject-plan`                    | Gate 1 거부 — 파이프라인 중단(`cancelled`)                                                  | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/run-test`                       | **Gate 2**: body의 `commandId`로 프로젝트 테스트 allowlist(STAGE4_DEV_AUTOMATION.md 9절) 중 하나를 서버가 다시 조회해 실행 | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/finalize`                       | **Gate 3**: 테스트 결과 확인 후 파이프라인 마감 (카드 상태 반영은 클라이언트가 기존 카드 수정 API로 먼저 처리) | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/cancel`                         | 실행 중인 Task 취소(돌고 있는 Claude Code 프로세스 중단 포함)                                    | 구현 |
| GET    | `/api/bridge/projects/[id]/git-status`                                    | Gate 1 승인 전 커밋되지 않은 변경 확인(읽기 전용)                                                | 구현 |
| POST   | `/api/bridge/projects/[id]/git-init`                                      | 사용자가 명시적으로 요청했을 때만 `git init` (자동 실행 없음)                                      | 구현 |
| POST   | `/api/bridge/projects/[id]/git-commit`                                    | 승인하려는 파일과 겹치는 미커밋 변경만 골라 커밋("지금 커밋하기")                                   | 구현 |

카드 상세 패널의 "AI 작업 패널"(`src/components/workspace/ai-task-panel.tsx`)이 이 엔드포인트들을 호출·폴링하며 Gate 1~3 화면(계획 승인 → 파일 범위 강제 → Git 상태 확인 → diff 확인·테스트 실행 → 카드 반영)을 구성한다. 파이프라인 전체 설계와 각 Gate의 세부 동작·검증 방법은 [STAGE4_DEV_AUTOMATION.md](STAGE4_DEV_AUTOMATION.md) 참고 — 아래는 API 레벨에서 알아야 할 것만 요약한다.

- `plan`/`execute` 응답은 즉시 결과를 반환하지 않고 `{ "task": { id, status: "running", phase, ... } }`(`202`)를 반환한다. `task-runner.ts`가 백그라운드에서 `claude -p`를 실행하고 완료되면 `task` 레코드를 갱신한다. 클라이언트는 `GET .../tasks/[taskId]`로 polling한다(2초 간격).
- Task는 `status`(`running`/`success`/`failed`/`cancelled` — "지금 떠 있는가/끝났는가")와 `phase`(`planning` → `awaiting_plan_approval` → `applying` → `awaiting_test_approval` → `testing` → `awaiting_result_approval` → `updating_card` → `done` — "어디까지 왔는가")를 함께 갖는다(`src/types/task.ts`). 파이프라인을 쓰지 않는 Task(레거시 단순 호출)는 `phase: null`.
- Task에는 `allowedPaths`(Gate 1 확정 목록), `diffSummary`(`applying` 완료 후 `git diff` + 새로 생긴 파일 목록), `testCommand`(Gate 2에서 선택한 명령), `testResult`(`{ exitCode, stdout, stderr }`)도 기록된다. **"별도의 approve/reject 엔드포인트가 없다"는 예전 설명은 더 이상 맞지 않다** — `approve-plan`/`reject-plan`/`run-test`/`finalize`가 각 Gate의 명시적 승인/거부 엔드포인트다.
- 파일 수정 범위 강제: `execute` body의 `allowedPaths`가 있으면 Claude Code를 `--permission-mode dontAsk` + 1회성 `--settings` 파일(`permissions.allow: ["Edit(<path>)", ...]`)로 실행해, 그 목록 밖의 Edit/Write를 실제로 차단한다(`permission-settings.ts`). **Bash 도구 자체도 이 설정으로 완전히 차단된다**(스크래치 PoC로 확인, 2026-12-03) — `dontAsk`에서는 `permissions.allow`에 명시되지 않은 도구는 종류를 가리지 않고 거부되므로, Bash로 Edit 규칙을 우회하는 경로는 없다.
- 프롬프트는 `task-runner.ts`의 `buildPrompt()`가 카드의 제목·설명·완료 조건·Todo로부터 구성하며, MCP 도구 호출 시 쓸 `projectId`/`cardId`와 Gate 1의 `allowedPaths`를 프롬프트 본문에도 한 번 더 명시한다(실제 강제는 위 permission 설정이 하고, 프롬프트 명시는 이중 안전장치).
- 프롬프트는 CLI 인자가 아니라 **stdin**으로 전달한다(`run-claude-code.ts`). Windows에서 `claude(.cmd)`를 찾으려면 `shell: true`가 필요한데, `shell: true`는 전체 명령을 cmd.exe 한 줄로 합치므로 여러 줄짜리 프롬프트를 인자로 넘기면 줄바꿈에서 깨진다 — 실제로 이 문제에 부딪혀 stdin 방식으로 바꿨다.
- Gate 2에서 선택한 테스트 명령은 Claude Code 세션이 아니라 일반 프로세스로 실행된다(`src/lib/local-store/run-tests.ts`) — execute 세션에 Bash 허용이 늘어나는 경로가 아니다.
- Gate 3 테스트 실패 시: "재시도"(같은 `allowedPaths`로 새 execute Task를 만들어 직전 실패 로그를 프롬프트에 포함), "중단"(카드 `blocked`로 반영), "수동 반영"(카드 `in_progress`로만 반영, `done`은 선택 불가) 3가지 중 하나를 사용자가 고른다.
- 서버가 작업 중간에 재시작되면(`src/instrumentation.ts`의 `recoverAllStaleTasks`), `status: "running"`이던 Task는 `failed`로 마감하고, `phase: "testing"`이던 Task는 마지막으로 완료된 phase(`awaiting_test_approval`)로 되돌린다 — 둘 다 자동 재실행하지 않고 사용자가 다시 시도하게 한다.

---

## 5. MCP 도구 정의 — 구현 (Stage 2, 2개)

AI(Claude Code)가 호출하는 도구. PRD 7.2 대응. `src/mcp/server.ts`에 `@modelcontextprotocol/sdk`로 구현되어 있고, Claude Code가 `--mcp-config`(임시 JSON, `mcp-config.ts`가 매 실행마다 생성)로 stdio 서버로 띄워 호출한다. 독립 프로세스이므로 `tsx`(devDependency)로 TypeScript를 직접 실행한다.

| 도구                     | 역할                                  | 권한          | 입력 요약                              | 출력 요약 | 상태 |
| ------------------------ | ---------------------------------------- | ------------- | ------------------------------------------ | ----------- | ---- |
| `get_card_context`       | 선택 카드의 제목·설명·완료 조건·Todo·상태·진행도 조회 | 읽기 | `{ projectId, cardId }`                     | `Card` (JSON 전체) | 구현 |
| `update_card_status`     | 카드 진행 상태 변경                       | 쓰기 승인     | `{ projectId, cardId, status }`             | 갱신된 `Card` | 구현 |

PRD 7.2에서 구상했던 `get_project`, `search_project_docs`, `create_or_update_todo`, `run_project_tests`, `apply_code_task`는 MCP 도구로는 구현하지 않았다 — F-06("MCP 도구 1~2개")에 맞춰 최소 구성으로 시작했다. `search_project_docs`는 RAG(Stage 3)와 함께 추가될 예정이고, `run_project_tests`/`apply_code_task`는 MCP 도구가 아니라 4.5절의 Gate 1~3 엔드포인트(`execute`, `run-test` + 테스트 allowlist)로 대신 구현됐다 — AI가 자연어로 "선택"하는 도구가 아니라 사용자가 승인 버튼으로 호출하는 일반 API라서, PRD 7.3의 도구 선택 기준(아래 5.2절)에는 맞지 않았다.

### 5.1 권한 등급과 Claude Code 자체 권한 시스템의 상호작용 (구현 중 확인된 사항)

- `--permission-mode acceptEdits`는 파일 **Edit/Write** 도구만 자동 승인한다. MCP 도구 호출은 별도 카테고리라서, `acceptEdits`여도 MCP 도구를 호출하려 하면 비대화형 세션에서는 승인 대기 상태로 멈춘다(실제로 처음 테스트에서 `update_card_status` 호출이 막혔다).
- 해결: `task-runner.ts`가 `--allowedTools`에 `mcp__thinkflow__get_card_context`, `mcp__thinkflow__update_card_status`를 명시적으로 넘겨 이 두 도구만 승인 없이 호출 가능하게 한다. MCP 도구의 Claude Code 권한 이름은 `mcp__<--mcp-config 서버 키>__<도구 이름>` 형식이다.
- `plan` 모드(읽기 전용)는 이 allowlist 없이도 도구 호출이 되는 것으로 보이지만, 일관성을 위해 plan/execute 모두 같은 allowlist를 전달한다.

### 5.2 도구 선택 원칙

- 항상 모든 요청에 도구를 쓰지는 않는다. UI 버튼으로 정해진 단일 동작은 Local Agent Bridge API를 직접 호출하고, AI가 선택해야 하는 상황(자연어 요청에 따라 필요한 동작이 달라질 때)에만 MCP 도구를 거친다 (PRD 7.3).
- 진행 상태(Todo·카드 상태)는 `get_card_context`로 JSON을 직접 읽는다 — RAG(Stage 3)가 생기더라도 이 역할을 대신하지 않는다 (PRD 4.1, 11.6).

### 5.3 검증 기준 (PRD 7.4)

- 도구 선택 정확도: 요청에 적합한 도구를 선택했는가
- 실행 성공률: 유효한 인자와 권한으로 도구가 정상 실행됐는가
- 상태 일관성: Todo·카드 상태가 실제 결과와 일치하는가
- 위험 작업 차단율: 승인되지 않은 수정/삭제/배포가 차단되는가

---

## 6. 보안 및 권한 요약

- Local Agent Bridge는 등록된 프로젝트 루트 폴더 밖에는 어떤 경우에도 접근하지 않는다. Claude Code CLI도 `cwd`를 프로젝트 루트로 고정해 실행한다(`--add-dir`로 추가 경로를 넓히지 않음).
- 파일 수정 범위(Gate 1의 `allowedPaths`)는 `--permission-mode dontAsk` + `permissions.allow`로 실제 강제된다(4.5절) — Edit/Write뿐 아니라 Bash를 포함한 모든 도구가, 명시적으로 허용하지 않으면 거부된다(스크래치 PoC로 확인, 2026-12-03).
- 테스트 명령(F-10)은 프로젝트별 허용 목록(`project.json`의 `testCommands`)에 등록된 것만, 클라이언트가 보낸 명령 문자열이 아니라 서버가 `commandId`로 다시 조회한 실제 명령으로만 실행된다(Gate 2, `run-test` 엔드포인트). Claude Code 프로세스 자체에는 5분 타임아웃(`run-claude-code.ts`), 테스트 명령에는 등록 시 설정한 `timeoutMs`가 각각 적용된다.
- 파일 수정 전 Git 상태 확인(Gate 1에서 승인 대상과 겹치는 미커밋 변경이 있으면 승인 자체를 막고, "지금 커밋하기"로만 풀린다) + `applying` 완료 후 `diffSummary`로 변경 내역 기록 — 둘 다 구현됨(STAGE4_DEV_AUTOMATION.md 8절). 별도의 phase별 append 로그 파일은 없다 — `.thinkflow/logs/tasks.json`에 Task의 phase 전환이 그때그때 바로 기록되는 것 자체가 작업 단위 로그 역할을 한다(12절, 설계보다 단순화됨).
- ThinkFlow는 Claude 계정 인증 정보를 직접 수집·저장·중계하지 않는다. 사용자가 로컬 Claude Code CLI에 직접 로그인한 세션을 호출만 한다 (PRD 12장).
- AI 응답(작업 계획, 카드 제안 등)은 사용 전 Zod로 검증한다. Claude Code의 최종 텍스트 응답(`resultText`) 자체는 구조화된 JSON이 아니라 자유 텍스트이므로, 검증 대상은 MCP 도구 호출의 입력 인자(`get_card_context`/`update_card_status`의 Zod 스키마)와 plan 응답에서 수정 대상 파일 목록을 추출하는 정규식(\`\`\`files\`\`\` 코드블록, `plan-files.ts`)이다.
- 서버 재시작 시 멈춘 Task 복구(멱등성): `instrumentation.ts`의 `recoverAllStaleTasks`가 `status: "running"` Task는 `failed`로, `phase: "testing"` Task는 마지막 완료 phase(`awaiting_test_approval`)로 되돌린다 — 자동 재실행은 하지 않는다(STAGE4_DEV_AUTOMATION.md 12절).

---

## 7. 엔드포인트 요약

| Method | Endpoint                                                    | 기능                | 상태 |
| ------ | ---------------------------------------------------------------- | --------------------- | ---- |
| POST   | `/api/bridge/projects`                                            | 프로젝트 생성          | 구현 |
| GET    | `/api/bridge/projects`                                            | 프로젝트 목록          | 구현 |
| GET    | `/api/bridge/projects/[id]`                                       | 프로젝트 상세          | 구현 |
| PATCH  | `/api/bridge/projects/[id]`                                       | 프로젝트 수정          | 구현 |
| DELETE | `/api/bridge/projects/[id]`                                       | 프로젝트 등록 해제      | 구현 |
| GET    | `/api/bridge/projects/[id]/cards`                                 | 카드 목록              | 구현 |
| POST   | `/api/bridge/projects/[id]/cards`                                 | 카드 생성              | 구현 |
| PATCH  | `/api/bridge/projects/[id]/cards/[cardId]`                        | 카드 수정              | 구현 |
| DELETE | `/api/bridge/projects/[id]/cards/[cardId]`                        | 카드 삭제              | 구현 |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/todos`                  | Todo 추가              | 구현 |
| PATCH  | `/api/bridge/projects/[id]/cards/[cardId]/todos/[todoId]`         | Todo 수정/완료 토글     | 구현 |
| DELETE | `/api/bridge/projects/[id]/cards/[cardId]/todos/[todoId]`         | Todo 삭제              | 구현 |
| GET    | `/api/bridge/projects/[id]/connections`                           | 연결 목록              | 구현 |
| POST   | `/api/bridge/projects/[id]/connections`                           | 연결 생성              | 구현 |
| DELETE | `/api/bridge/projects/[id]/connections/[connectionId]`            | 연결 삭제              | 구현 |
| GET    | `/api/bridge/projects/[id]/docs`                                  | 문서 목록              | 계획 (Stage 3) |
| GET    | `/api/bridge/projects/[id]/docs/search`                           | 문서 키워드 검색        | 계획 (Stage 3) |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/plan`                   | 작업 계획 생성(Claude Code) | 구현 |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/execute`                | 작업 실행(Claude Code, Gate 1 범위 강제) | 구현 |
| GET    | `/api/bridge/projects/[id]/tasks/[taskId]`                        | Task 상태/phase/결과 조회 | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/approve-plan`           | Gate 1 계획 승인(파일 범위 확정) | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/reject-plan`            | Gate 1 계획 거부       | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/run-test`               | Gate 2 테스트 실행      | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/finalize`                | Gate 3 파이프라인 마감   | 구현 |
| POST   | `/api/bridge/projects/[id]/tasks/[taskId]/cancel`                  | Task 취소              | 구현 |
| GET    | `/api/bridge/projects/[id]/git-status`                            | Git 상태 조회(읽기 전용) | 구현 |
| POST   | `/api/bridge/projects/[id]/git-init`                               | `git init` 실행(명시적 요청 시) | 구현 |
| POST   | `/api/bridge/projects/[id]/git-commit`                             | 겹치는 미커밋 파일만 커밋 | 구현 |

MCP 도구는 2개(`get_card_context`, `update_card_status`) 구현되어 있다 — 5장 참고. PRD 7.2가 구상한 나머지 도구(`get_project`, `search_project_docs`, `create_or_update_todo`, `run_project_tests`, `apply_code_task`)는 아직 없다 — `run_project_tests`/`apply_code_task`는 MCP 도구가 아니라 위 Gate 1~3 엔드포인트와 테스트 allowlist로 대신 구현됐다.

구현 코드 위치:
- 데이터 계층: `src/lib/local-store/{paths,registry,project-data,task-store,git-status,run-tests}.ts`
- Zod 스키마: `src/lib/validations/{project,card,connection}.ts`
- Route Handler: `src/app/api/bridge/**`
- Claude Code 호출 + 파이프라인: `src/lib/claude-code/{run-claude-code,mcp-config,task-runner,task-controllers,permission-settings,plan-files}.ts`
- 서버 재시작 복구: `src/instrumentation.ts`
- MCP 서버: `src/mcp/server.ts`
- UI: `src/components/workspace/ai-task-panel.tsx`
