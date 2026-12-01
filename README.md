# ThinkFlow

기획의 결과물을 문서로 끝내지 않고, 프로젝트의 구조와 작업 상태를 유지하면서 선택한 기능을 실제 코드·테스트·디자인 작업으로 연결하는 **개인용 로컬 AI 워크플로 도구**.

## 제품 개요

- **사용 방식**: 개인 로컬 환경 우선. 프로젝트 데이터와 문서는 로컬 파일(Markdown/JSON)로 관리한다.
- **AI 실행**: 사용자가 직접 로그인한 Claude Code 실행 환경을 로컬에서 호출한다(별도 API 키 중계 없음).
- **핵심 기술**: RAG + Tool Calling(MCP) + Agent Workflow + Harness Engineering
- **제품 방향**: 프로젝트/다이어그램 중심 UI. 범용 챗봇은 필수 기능이 아니다.

## 핵심 사용 흐름

1. 새 프로젝트를 생성하고 서비스 목표와 사용자 요구를 입력한다.
2. 확정된 기능을 다이어그램 캔버스에 기능 카드로 만들고, 카드별 Todo와 완료 조건을 연결한다.
3. 카드를 선택해 "작업 계획 만들기"로 Claude Code에게 읽기 전용 계획을 요청한다.
4. 계획을 확인하고 "실행"을 누르면 승인된 범위에서 Claude Code가 실제로 파일을 수정한다(MCP 도구로 카드 상태 조회/변경 가능). 문서 검색·테스트 실행은 아직 없다.
5. 테스트 결과와 변경 내역을 카드 상태·회고에 반영한다.

## 기술 스택

| 영역              | 기술                                                         |
| ----------------- | ------------------------------------------------------------ |
| Frontend          | Next.js + TypeScript                                         |
| Styling           | Tailwind CSS + shadcn/ui                                     |
| Diagram           | React Flow (`@xyflow/react`)                                 |
| Local runtime     | Node.js 로컬 브리지 (Local Agent Bridge)                     |
| AI coding runtime | Claude Code CLI (사용자 로그인 세션 호출)                    |
| Tool interface    | MCP 서버                                                     |
| Project storage   | 로컬 Markdown + JSON (`project.json`, `cards.json`, `docs/`) |
| Search index      | LanceDB 로컬 + Transformers.js 기반 로컬 임베딩              |
| Validation        | Zod (AI 입출력), Vitest + Playwright (코드/화면 검증)        |
| Version control   | Git                                                          |

## 디렉터리 구조

```text
<project-root>/                 # 사용자의 개별 ThinkFlow 프로젝트 루트 (기본값 ~/ThinkFlowProjects/<name>)
├── project.json
├── cards.json
├── connections.json
├── docs/                       # RAG 색인 대상 (Stage 3부터 사용)
└── .thinkflow/{index,logs}/

thinkflow/ (이 저장소)
├── src/
│   ├── app/
│   │   ├── page.tsx                     # 대시보드(프로젝트 목록)
│   │   ├── projects/new/                 # 프로젝트 생성 폼
│   │   ├── projects/[id]/                # 워크스페이스(캔버스 + 카드 패널)
│   │   └── api/bridge/**                 # Local Agent Bridge Route Handler
│   ├── components/
│   │   ├── dashboard/                    # 프로젝트 목록 카드
│   │   └── workspace/                    # 캔버스, 기능 카드 노드, 연결 엣지, 카드 상세 패널
│   ├── lib/
│   │   ├── local-store/                  # project/cards/connections/tasks 읽기·쓰기, 레지스트리, 경로 검증
│   │   ├── validations/                  # Zod 스키마
│   │   └── claude-code/                  # Claude Code CLI 호출, MCP 설정 생성, Task 오케스트레이션
│   ├── mcp/server.ts                     # MCP 도구 2개(get_card_context, update_card_status)
│   ├── constants/card.ts                 # CardStatus·EdgeType 라벨/배지 매핑
│   └── types/{project,task}.ts           # Card, TodoItem, CardConnection, ProjectMeta, Task 등
├── (예정) src/rag/                       # 문서 수집·chunking·로컬 임베딩·LanceDB — Stage 3 (사용자 직접 설계)
└── .claude/rules/                        # 작업 규칙 (local-first, 보안, 데이터 모델 등)
```

레지스트리 파일(`~/.thinkflow/registry.json`, id → rootPath 매핑)은 이 저장소 밖 사용자 홈 디렉터리에 둔다. 여러 프로젝트를 앱 재시작 후에도 다시 찾기 위한 최소 인덱스이며, 프로젝트 데이터 원본이 아니다.

## 시작하기

```bash
npm install
npm run dev
```

[http://localhost:3000](http://localhost:3000)에서 확인한다.

| 명령            | 설명           |
| --------------- | -------------- |
| `npm run dev`   | 개발 서버 실행 |
| `npm run build` | 프로덕션 빌드  |
| `npm run start` | 빌드된 앱 실행 |
| `npm run lint`  | ESLint 검사    |

## 핵심 규칙

1. **Local-first.** 원본 데이터는 로컬 Markdown/JSON 파일이다. 클라우드 DB를 기본 전제로 만들지 않는다.
2. **AI는 보조 실행자다.** 읽기는 자동 허용, 파일 수정은 작업별 승인, 삭제·배포·Git push는 별도 명시 승인 없이는 실행하지 않는다.
3. **검증 우선.** AI의 "완료했습니다"가 아니라 실제 파일 변경·테스트 결과·오류 로그를 완료 기준으로 삼는다 (Harness Engineering).
4. **Local Agent Bridge는 등록된 프로젝트 루트 폴더 밖에 접근하지 않는다.** 브라우저 UI는 파일 시스템에 직접 접근하지 않는다.
5. **RAG는 최신 상태를 대신하지 않는다.** 진행도·카드 상태는 JSON에서 직접 읽고, 문서성 자료만 RAG로 검색한다.
6. **MCP 도구는 선택이 필요할 때만 도입한다.** 단순 UI 버튼 동작은 일반 함수 호출로 처리한다.
7. **로드맵 단계(PRD 10장)를 건너뛰지 않는다.** 0단계(기술 검증) → 1단계(설계 MVP) → 2단계(AI 연결) → 3단계(RAG) → 4단계(개발 자동화) → 5단계(디자인 자동화) → 6단계(안정화) 순서를 따른다.

상세 규칙과 근거는 [.claude/rules/](.claude/rules/)를 참고한다.

## RAG / Harness 도입 기대효과 (예상 — 아직 미구현, 추후 실측)

RAG(3단계)와 Harness(4단계 일부)를 아직 붙이지 않은 지금 시점에서, 도입하면 무엇이 달라질지 예상한 내용이다. **"실측 결과" 열은 의도적으로 공란이며, 각 단계를 실제로 구현·운영해본 뒤 채운다** — 예상과 실제가 다를 수 있다는 걸 그대로 남겨두는 게 이 표의 목적이다.

| 항목 | 지금(RAG/Harness 도입 전) | 기대 효과(예상) | 실측 결과 (추후 기록) |
| --- | --- | --- | --- |
| 계획(plan) 호출 1회의 컨텍스트 입력 토큰 | 카드 정보만 프롬프트에 넣거나, Claude Code 자체 파일 탐색(grep/read)에 의존 — `docs/`가 커질수록 탐색 비용도 같이 커짐 | 관련도 높은 chunk top-K만 주입 — 문서 총량과 무관하게 입력 토큰이 거의 상한선을 유지 | |
| 문서 검색 비용 | 검색 단계 자체가 없음(Claude Code가 직접 파일을 열어봄) | 로컬 임베딩(Transformers.js)으로 벡터 검색 — 검색 자체는 API 토큰을 쓰지 않는 로컬 연산 | |
| 계획 품질(관련 없는 내용 섞임) | 폴더 전체를 탐색하면 무관한 문서까지 맥락에 끼어들 수 있음 | 관련도 높은 chunk + 출처만 사용, 근거 부족하면 "못 찾음"으로 표시(추측 방지) | |
| "완료했다"는 AI 말만 믿고 재작업 | Harness 없음 — AI가 완료라 말해도 실제로 깨져 있으면 다음 작업 때야 발견 → 그 시점의 전체 재작업 비용 | 테스트/정적 분석으로 즉시 검증, 실패만 다음 입력으로 넘어감 — 뒤늦은 전체 재작업을 조기에 차단 | |
| 재시도(retry) 1회당 토큰 | "다시 확인해줘" 식으로 넓은 범위를 다시 설명/재전송 | 하네스가 준 구체적 에러 로그만 추가 — 재시도 프롬프트 범위가 좁아짐 | |
| 타입/린트 같은 정적 오류 발견 시점 | 테스트 실행 또는 사람이 발견할 때까지 모름 | `tsc`/`eslint`가 LLM 호출 없이(=토큰 비용 0) 코드 생성 직후 바로 잡아냄 | |
| 계획→적용→테스트 전체 사이클 반복 횟수 | 계획 적중률과 검증 수단이 없어 반복이 늘어날 수 있음 | RAG로 첫 계획 적중률↑, Harness로 불필요한 재작업 사이클↓ | |

> 주의: RAG가 항상 이득인 건 아니다. **여기서 "문서량"은 프로젝트 하나의 `docs/` 폴더 기준이다** — RAG 인덱스(`.thinkflow/index/`)와 `search_project_docs`는 프로젝트별로 완전히 분리되어 있고, 등록된 여러 프로젝트의 문서를 합쳐서 판단하지 않는다. 한 프로젝트의 문서가 적으면(파일 몇 개 수준) 그 프로젝트에서는 색인·검색 자체의 오버헤드(지연시간, chunk 경계에서 맥락 잘림)가 "그냥 전체를 넣는 것"보다 못할 수 있다. 이 표는 "그 프로젝트의" 문서량이 늘어나는 시점부터 효과가 드러난다는 가정의 예상치다.

## 진행도

PRD([PRD.md](../PRD.md) 9.1절) 기준 기능 우선순위와 10장 로드맵을 기준으로 기록한다. 날짜는 해당 기능의 구현이 코드베이스에 반영된 날짜다. 각 단계에서 겪은 이슈·오류 수정·회고는 표가 아니라 [docs/HISTORY.md](docs/HISTORY.md)에 시간순으로 기록한다.

| 단계 / 기능                                | 우선순위 | 상태      | 완료(또는 착수)일 | 비고                                                                           |
| ------------------------------------------ | -------- | --------- | ----------------- | ------------------------------------------------------------------------------ |
| 0. 기술 검증 (Claude Code CLI 호출 가능성) | —        | ✅ 완료   | 2026-11-29        | 비대화형(`claude -p --output-format json`) 호출 PoC 확인 (`src/lib/claude-code/run-claude-code.ts`) |
| F-01 프로젝트 생성·선택                    | P0       | ✅ 완료   | 2026-11-27        | 생성 폼 + 대시보드 프로젝트 목록, `registry.json`으로 재오픈 지원              |
| F-02 로컬 데이터 저장                      | P0       | ✅ 완료   | 2026-11-27        | `project.json`/`cards.json`/`connections.json` 읽기·쓰기 (`local-store`)       |
| F-03 다이어그램 UI                         | P0       | ✅ 완료   | 2026-11-27        | React Flow 캔버스, 기능 카드 노드, 연결 엣지, 카드 선택 시 상세 표시           |
| F-04 카드 상세·Todo                        | P0       | ✅ 완료   | 2026-11-27        | 카드 설명·완료 조건·Todo·상태·진행도 표시 및 수정, Local Agent Bridge API 연동 |
| F-05 Claude Code 연결                      | P0       | ✅ 완료   | 2026-11-29        | 카드 상세 패널에서 plan/execute 요청 → Task 폴링, 결과·비용 표시 (`ai-task-panel.tsx`) |
| F-06 MCP 도구 1~2개                        | P1       | ✅ 완료   | 2026-11-29        | `get_card_context`(읽기), `update_card_status`(쓰기) 구현, `--allowedTools`로 승인. `update_card_status`는 2026-12-01부터 plan/execute 파이프라인에서는 제외(Gate 3가 기존 카드 수정 경로로 직접 처리), 수동 호출용으로만 남음 |
| F-07 문서 검색                             | P1       | ⬜ 미착수 | —                 |                                                                                |
| F-08 로컬 RAG                              | P1       | ⬜ 미착수 | —                 | Stage 3 — 사용자가 직접 설계·구현 예정 (자동 생성하지 않음)                     |
| F-09 코드 작업 실행                        | P2       | ✅ 완료   | 2026-12-01        | Gate 1(계획 승인·파일 범위 추출, `dontAsk`+allow로 범위 밖 수정 차단), Git 상태 확인·`git init` 유도, Gate 2(diff 확인), Gate 3(카드 상태 반영), 테스트 실패 재시도/중단/수동반영까지 구현. 재시작 후 이어하기(로그 멱등성, 설계 문서 12절)는 아직 |
| F-10 테스트·검증                           | P2       | ✅ 완료   | 2026-12-01        | 테스트 명령 allowlist, Gate 2에서 명령 선택·실행·결과 표시, Gate 3에서 결과 기반 카드 상태 반영, 실패 시 재시도/중단/수동반영 3분기까지 구현 |
| F-11 디자인 생성                           | P3       | ⬜ 미착수 | —                 |                                                                                |
