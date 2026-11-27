# ThinkFlow — Local Agent Bridge / Tool Interface 명세

`PRD.md`(개정안 반영) 4~7장을 기준으로, UI ↔ Local Agent Bridge ↔ MCP 도구 ↔ Claude Code 사이의 인터페이스를 정리한 문서다.

> 로드맵 1단계(설계 MVP) 범위(프로젝트/카드/Todo/연결 CRUD)는 `src/app/api/bridge/**`에 실제 구현되어 있다. 2단계(AI 연결) 이후의 MCP 도구·Claude Code 실행·RAG 검색 엔드포인트는 아직 "계획" 상태다. 이전 버전(Supabase 기반) API 명세는 `../../legacy/API.legacy.md` 참고.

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

### 4.5 Claude Code 실행 — 계획 (Stage 2 · AI 연결)

| Method | Endpoint                                 | 기능                            |
| ------ | ------------------------------------------- | ---------------------------------- |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/plan`    | 선택 카드 기준 작업 계획 생성 요청(AI 호출) |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/execute` | 승인된 작업 계획을 Claude Code CLI에 전달 |
| GET    | `/api/bridge/tasks/[taskId]`                    | 실행 상태/로그/변경 파일/테스트 결과 조회 |
| POST   | `/api/bridge/tasks/[taskId]/approve`            | 승인 대기 작업 승인                 |
| POST   | `/api/bridge/tasks/[taskId]/reject`             | 승인 대기 작업 거부                 |

카드 상세 패널의 "AI 작업 패널" 자리는 Stage 1 UI에 이미 플레이스홀더로 표시되어 있다(`src/components/workspace/card-detail-panel.tsx`).

- `POST /bridge/cards/[id]/execute` 응답은 즉시 결과를 반환하지 않고 `{ "task": { id, status: "running" } }`를 반환한다. 클라이언트는 `GET /bridge/tasks/[taskId]`로 polling하거나 상태 이벤트를 구독한다.
- 실행 완료 시 변경 파일 목록, 테스트 결과, 오류 로그를 `task` 레코드에 기록하고 카드 상태/회고에 반영한다 (PRD 3장 대표 사용 흐름).

---

## 5. MCP 도구 정의 — 계획 (Sprint 2~3 상당)

AI(Claude Code)가 호출하는 도구. PRD 7.2 대응. 모든 도구 입력은 Zod 스키마로 검증한다.

| 도구                     | 역할                                  | 권한          | 입력 요약                              | 출력 요약 |
| ------------------------ | ---------------------------------------- | ------------- | ------------------------------------------ | ----------- |
| `get_project`            | 프로젝트 기본 정보·폴더·현재 단계 조회     | 읽기          | `{ projectId }`                             | `ProjectMeta` |
| `get_card_context`       | 선택 카드의 요구사항·Todo·관련 파일 조회   | 읽기          | `{ cardId }`                                | `Card` + 관련 문서 발췌 |
| `search_project_docs`    | RAG 검색을 실행하고 출처 문서 반환         | 읽기          | `{ projectId, query, topK? }`               | `{ results: { docPath, excerpt, score }[] }` |
| `create_or_update_todo`  | 작업 계획을 Todo로 등록/수정               | 쓰기 승인     | `{ cardId, todo: { id?, title, done? } }`   | 갱신된 `TodoItem` |
| `update_card_status`     | 카드 진행 상태 변경                       | 쓰기 승인     | `{ cardId, status }`                        | 갱신된 `Card` |
| `run_project_tests`      | 허용된 테스트 명령 실행 및 결과 반환        | 실행 승인     | `{ projectId, command }` (허용 목록 내)     | `{ passed, failed, output }` |
| `apply_code_task`        | Claude Code에 승인된 코드 작업 전달         | 파일 수정 승인 | `{ cardId, taskDescription, allowedPaths }` | `{ taskId, status }` |

### 5.1 도구 선택 원칙

- 항상 모든 요청에 도구를 쓰지는 않는다. UI 버튼으로 정해진 단일 동작은 Local Agent Bridge API를 직접 호출하고, AI가 선택해야 하는 상황(자연어 요청에 따라 필요한 동작이 달라질 때)에만 MCP 도구를 거친다 (PRD 7.3).
- `search_project_docs`는 최신 Todo/카드 상태를 대체하지 않는다. 진행 상태는 `get_card_context`로 JSON을 직접 읽는다 (PRD 4.1, 11.6).
- `run_project_tests`의 `command`는 프로젝트별 허용 목록(allowlist)에 있는 명령만 실행 가능하며, 임의 셸 명령을 받지 않는다.
- `apply_code_task`의 `allowedPaths`는 선택 카드와 관련된 경로로 제한하고, 프로젝트 루트 밖의 경로는 거부한다.

### 5.2 검증 기준 (PRD 7.4)

- 도구 선택 정확도: 요청에 적합한 도구를 선택했는가
- 실행 성공률: 유효한 인자와 권한으로 도구가 정상 실행됐는가
- 상태 일관성: Todo·카드 상태가 실제 결과와 일치하는가
- 위험 작업 차단율: 승인되지 않은 수정/삭제/배포가 차단되는가

---

## 6. 보안 및 권한 요약

- Local Agent Bridge는 등록된 프로젝트 루트 폴더 밖에는 어떤 경우에도 접근하지 않는다.
- 파일 수정 전 Git 상태(uncommitted changes 여부)를 확인하고, 작업 단위로 diff를 `.thinkflow/logs/`에 남긴다.
- 명령 실행은 허용 목록과 타임아웃을 둔다.
- ThinkFlow는 Claude 계정 인증 정보를 직접 수집·저장·중계하지 않는다. 사용자가 로컬 Claude Code CLI에 직접 로그인한 세션을 호출만 한다 (PRD 12장).
- AI 응답(작업 계획, 노드/카드 제안 등)은 사용 전 Zod로 검증한다.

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
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/plan`                   | 작업 계획 생성          | 계획 (Stage 2) |
| POST   | `/api/bridge/projects/[id]/cards/[cardId]/execute`                | 작업 실행(Claude Code) | 계획 (Stage 2) |
| GET    | `/api/bridge/tasks/[taskId]`                                      | 실행 상태/로그 조회      | 계획 (Stage 2) |
| POST   | `/api/bridge/tasks/[taskId]/approve`                              | 작업 승인              | 계획 (Stage 2) |
| POST   | `/api/bridge/tasks/[taskId]/reject`                               | 작업 거부              | 계획 (Stage 2) |

MCP 도구 7종(`get_project` 등)은 위 Local Agent Bridge API의 읽기/쓰기 기능을 AI 호출용으로 노출한 것으로, 별도 엔드포인트 없이 MCP 서버 내부에서 동일 로직을 재사용할 예정이다 (Stage 2에서 `src/mcp/`로 구축).

구현 코드 위치: `src/lib/local-store/{paths,registry,project-data}.ts` (데이터 계층), `src/lib/validations/{project,card,connection}.ts` (Zod 스키마), `src/app/api/bridge/**` (Route Handler).
