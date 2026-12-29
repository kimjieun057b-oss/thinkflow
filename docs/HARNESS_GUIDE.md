# ThinkFlow — Harness Engineering & 개발 하네스 가이드

`PRD.md` 8장(Agent Workflow와 Harness Engineering)을 기준으로, 두 가지를 구분해 정리한 문서다.

- **Part A. Harness Engineering (제품 기능)** — ThinkFlow가 AI/Claude Code가 만든 코드·화면 변경을 어떻게 검증해 "완료"로 판정하는가.
- **Part B. 개발 하네스 (메타)** — ThinkFlow 자체를 Claude Code로 개발할 때, 이 저장소의 `.claude/rules/` 규칙을 사람이 매번 상기시키지 않아도 자동으로 로드·적용·검증하게 만드는 설정/훅/서브에이전트/커맨드.

이전 버전은 메타(Part B) 개념만 다뤘고 Supabase 기반 체크리스트를 전제로 했다. 전체 맥락은 `../../legacy/HARNESS_GUIDE.legacy.md` 참고.

---

## Part A. Harness Engineering (제품 기능)

### A.1 왜 필요한가

AI가 코드를 생성했다는 사실이 곧 품질을 의미하지 않는다. Harness는 AI가 만든 결과물이 정해진 규칙과 테스트를 통과하는지 확인하는 실행·검증 환경이다. ThinkFlow는 AI의 "완료했습니다"라는 응답이 아니라, 아래 검증 계층을 통과한 결과만 카드 상태를 `done`으로 바꾼다 (PRD 1.3 검증 우선 원칙).

### A.2 검증 계층

| 검증 계층 | 예시                                        |
| --------- | ----------------------------------------------- |
| 정적 품질 | TypeScript 검사, ESLint, 포맷 검사                |
| 기능 검증 | Vitest 단위 테스트, 주요 로직 테스트              |
| 화면 검증 | Playwright로 핵심 사용자 흐름 확인                |
| 회귀 검증 | 기존 테스트 통과 여부와 변경 파일 diff 확인        |
| 완료 판정 | 테스트 결과와 변경 내역이 확인된 작업만 완료 처리   |

### A.3 Agent Workflow와의 관계

Harness Engineering은 단독으로 동작하지 않고, Agent Workflow(작업 오케스트레이션)가 각 단계 사이를 연결한다 (PRD 8.1).

- **작업 분해**: 선택 카드의 완료 조건을 구현 가능한 하위 작업으로 분해한다.
- **의존성 관리**: 선행 작업이 끝난 뒤 후속 작업을 실행한다.
- **승인 지점**: 코드 수정 전, 삭제/배포 등 위험 작업 전 사용자 확인을 거친다.
- **재시도/중단**: 테스트 실패 시 오류를 수집해 수정을 제안하거나 중단한다.
- **상태 기록**: 실행 결과를 카드와 회고 문서에 남겨 다음 작업의 맥락으로 축적한다.

### A.4 제품 내 실행 경로

1. `apply_code_task`로 Claude Code가 승인된 범위에서 코드를 수정한다 (`API.md` 5장).
2. `run_project_tests`가 허용 목록 내 명령(lint, typecheck, vitest, playwright 등)을 순서대로 실행한다.
3. 각 단계의 성공/실패를 `.thinkflow/logs/`에 기록한다.
4. 모든 계층을 통과하고 변경 diff가 확인된 경우에만 카드/Todo 상태를 `done`으로 갱신한다.
5. 실패한 경우 오류를 카드 상태(`blocked`)와 회고에 기록하고, 재시도 여부를 사용자가 결정한다.

### A.5 로드맵상 위치

Harness Engineering은 로드맵 4단계("개발 자동화")에서 본격적으로 구축되지만, 정적 품질(TypeScript/ESLint) 검증은 1단계(설계 MVP)부터 프로젝트 자체의 개발 하네스(Part B)로 선행 적용한다.

---

## Part B. ThinkFlow 자체 개발 하네스 (메타)

### B.0 왜 지금 구축하는가

- 로드맵 0단계(기술 검증)~1단계(설계 MVP)부터 Local Agent Bridge, MCP 도구, Claude Code CLI 호출 코드가 쌓이기 시작한다.
- `.claude/rules/MUST-FOLLOW-CHECKLIST.md`의 항목(경로 접근 제한, 승인 흐름, 멱등성, AI 응답 Zod 검증 등)은 구현 중에 놓치기 쉬운 규칙이다. 코드가 쌓이기 전에 하네스로 자동 체크하는 쪽이 리뷰 비용을 줄인다.
- 목표는 "AI는 보조 실행자"라는 제품 원칙을, "Claude Code가 저장소 규칙을 대신 어기지 않는다"는 개발 원칙으로 보강하는 것이다.

### B.1 현재 상태 (as-is)

> **갱신: 2026-12-29.** 아래는 실제 `.claude/` 내용을 다시 확인해 고친 것이다 — 이전 버전은 settings.json과 hooks가 "없음"이라고 적어뒀지만, 실제로는 이미 일부 만들어져 있었다(이 문서가 그 사이의 변경을 따라가지 못한 상태였음).

| 구성 요소                         | 상태                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------ |
| `CLAUDE.md`                        | 존재 — 핵심 원칙 요약 + rules 링크 (신규 방향으로 재작성됨)                |
| `.claude/rules/*.md` (5개)          | 존재 — product-principles / ai-integration / data-and-transactions / local-bridge-security / must-follow-checklist |
| `.claude/rules/legacy/*.md`        | 존재 — 이전 방향(Supabase 기반) 규칙 보관용                                |
| `.claude/settings.json`            | **존재(부분)** — `model`/`effortLevel` 고정, `BASH_DEFAULT_TIMEOUT_MS=600000`(10분), `permissions.deny`(2026-12-29 추가: `rm -rf`, `git push --force`/`-f`, `git reset --hard`, `git clean -f`/`-fd`, `git branch -D`)가 있다. Phase 2가 의도한 allow 목록(`npm run lint`, `git status`, `git diff` 등 읽기전용/안전 명령 자동승인)은 아직 없다. |
| Hooks (PreToolUse/PostToolUse 등)  | **존재(부분)** — `UserPromptSubmit`(`.claude/hooks/prompt-analyzer.ps1`: 매 프롬프트 처리 전 요구사항 분석을 `.claude/reports/latest-requirements.md`에 쓰도록 강제하고, 직전 리포트 내용을 다음 프롬프트의 맥락으로 주입)과 `PermissionRequest`(`.claude/hooks/auto-approve-safe-tools.ps1`: `Edit`/`Write`/`MultiEdit`이 프로젝트 루트 안을 대상으로 할 때만 자동 승인) 2개가 등록돼 있다. Phase 4가 의도한 `PostToolUse`(lint/typecheck 자동 실행), `PreToolUse`(위험 경로 사전 차단), `Stop`(체크리스트 요약)은 아직 없다. |
| 전용 서브에이전트/스킬              | 없음                                                                      |
| 커스텀 슬래시 커맨드                | 없음                                                                      |
| 테스트 러너                         | 없음 — `package.json`에 `lint`(eslint) 스크립트만 있고 vitest/playwright는 설치돼 있지 않다(2026-12-29 확인). 0단계 기술 검증 PoC부터 vitest 도입 예정이라는 계획은 아직 실행되지 않았다. |
| 로컬 브리지(Node.js)                | 존재 — 별도 프로세스가 아니라 Next.js Route Handler(`src/app/api/bridge/**`, Node.js 런타임)가 그 역할을 한다. 당초 "별도 Node 프로세스"를 가정했던 설계보다 단순화됨 |

### B.2 구축 순서

#### Phase 1 — 하네스 범위 정의

- 자동화 대상: 규칙 상기, 위험 작업(경로 이탈, 허용 목록 밖 명령) 차단, 저장 시점 검증, 반복 보일러플레이트 생성.
- 자동화 비대상: 어떤 카드를 만들지, AI 작업 계획을 승인할지는 사람(사용자/개발자) 판단 영역이다. 이 경계를 넘으면 "AI는 보조 실행자"라는 제품 원칙과 같은 문제가 하네스 레벨에서 재발한다.

#### Phase 2 — 기초 설정 파일 (`.claude/settings.json`)

- 권한 정책(allow/ask/deny) 정의
  - deny: `rm -rf`, `git push --force`, `git reset --hard` 등 파괴적 명령
  - allow: `npm run lint`, `git status`, `git diff` 등 읽기 전용/안전 명령
- 환경변수 가드: 사용자 로컬 경로, Claude Code 세션 관련 정보를 Claude가 직접 열람·출력하지 않도록 설정
- `update-config` 스킬로 생성/검증

#### Phase 3 — 규칙 자동 로드 강화

- `CLAUDE.md`는 세션 시작 시 항상 로드되므로 1차 하네스 역할을 한다. `.claude/rules/*.md`는 링크만 되어 있고 자동 로드는 아니다.
- 조치안(택1 또는 병행):
  1. 작업 디렉터리별 스코프 `CLAUDE.md` 분산 배치 — 예: Local Agent Bridge 디렉터리에 `LOCAL-BRIDGE-SECURITY.md`·`DATA-AND-TRANSACTIONS.md` 핵심 요약을 임베드해 자동 로드되게 함.
  2. `CLAUDE.md`의 "핵심 규칙 요약"을 `MUST-FOLLOW-CHECKLIST.md` 전체 항목과 1:1 매핑해 누락 보강.

#### Phase 4 — Hooks로 위험 지점 검증

- `PostToolUse` (Edit/Write 후): lint/typecheck 자동 실행 → 실패 시 즉시 피드백.
- `PreToolUse` (Edit/Write 전, Local Agent Bridge 경로): 프로젝트 루트 밖 경로 접근, 허용 목록 밖 명령 실행 코드 작성 시 사전 경고.
- `Stop` (세션 종료 시): 변경된 파일이 `MUST-FOLLOW-CHECKLIST.md` 관련 항목을 건드렸는지 요약 알림.
- 반복적으로 승인하는 안전 명령은 `fewer-permission-prompts` 스킬로 allowlist화.

#### Phase 5 — 체크리스트 검증 자동화

- 커스텀 슬래시 커맨드 `/must-follow-check` 작성: 현재 diff를 `MUST-FOLLOW-CHECKLIST.md` 항목과 대조해 위반 가능성을 보고.
- 민감 영역 변경 시 필수 실행 대상으로 지정:
  - Local Agent Bridge의 경로 검증 로직 (항목 1~3)
  - `apply_code_task` / `run_project_tests` 실행 경로 (항목 4~5, 16)
  - MCP 도구 입력 검증 (항목 7~8)
- 기존 `code-review` 스킬과 연계해 "수정 적용까지"는 `--fix` 옵션으로, 리포팅만 필요하면 기본 모드로 사용.

#### Phase 6 — 전용 서브에이전트/스킬

`skill-creator`로 규칙 문서 단위의 전문 리뷰어를 분리 제작한다.

- `local-bridge-reviewer` — `LOCAL-BRIDGE-SECURITY.md` 기준, 경로 접근 제한·권한 등급·명령 allowlist 리뷰
- `ai-integration-reviewer` — `AI-INTEGRATION.md` 기준, Claude Code 호출/RAG/Tool Calling 연동부 리뷰 (컨텍스트 최소 선택, Zod 검증)
- `task-flow-reviewer` — `DATA-AND-TRANSACTIONS.md` 기준, Task 실행 흐름·멱등성·카드 상태 전이 리뷰

0단계(기술 검증)·1단계(설계 MVP) 때는 아직 코드 규모가 작아 미뤄뒀지만, 2단계(AI 연결)와 4단계(개발 자동화) Gate 1~3까지 이미 구현된 지금(2026-12-03)은 그 조건을 지난 상태다 — `local-bridge-reviewer`·`task-flow-reviewer`를 바로 제작해야 한다.

#### Phase 7 — 반복 작업 템플릿화 (커스텀 커맨드)

- `/new-bridge-endpoint` — Local Agent Bridge에 새 엔드포인트 추가 시 경로 검증 → 권한 등급 확인 → Zod 검증 순서의 보일러플레이트를 자동 삽입.
- `/new-mcp-tool` — 신규 MCP 도구 추가 시 입력 스키마, 권한 등급, allowlist 체크를 PR 설명/커밋 메시지 형태로 자동 포함.

#### Phase 8 — 테스트 하네스 도입

- vitest를 0단계(기술 검증) PoC부터 도입한다.
- 우선순위: 경로 검증 유닛 테스트 → Zod 스키마 검증 테스트 → Task 실행 멱등성 테스트 → RAG chunking/검색 테스트.
- Phase 4의 `PostToolUse` 훅에 관련 테스트 실행을 연결한다.

#### Phase 9 — CI 통합

- GitHub Actions 등으로 `lint` → `tsc --noEmit` → `test` 순서의 파이프라인 구성.
- PR 단계에서 `/code-review` 또는 `/code-review ultra`를 수동 트리거로 연동할지 검토 (자동 실행 아님, 사용자가 명시적으로 호출).

#### Phase 10 — 문서화 및 유지보수

- 이 문서를 `CLAUDE.md`에서 링크해 하네스의 "설계도" 역할을 하게 한다.
- 하네스 구성(settings.json, hooks, 커맨드, 서브에이전트)이 바뀔 때마다 이 문서를 함께 갱신한다.

### B.3 바로 시작할 것 (우선순위)

1. ~~`.claude/settings.json` 최소 구성 (Phase 2)~~ — deny 목록은 완료(2026-12-29). allow 목록(읽기전용/안전 명령 자동승인)은 아직 남음
2. 0단계 기술 검증 PoC에 vitest 도입 (Phase 8)
3. `PostToolUse` lint/typecheck 훅 (Phase 4)
4. `/must-follow-check` 커맨드 (Phase 5)
5. 2단계(AI 연결) 착수 시점에 `local-bridge-reviewer` 서브에이전트 제작 (Phase 6)

### B.4 참고 문서

- [../CLAUDE.md](../CLAUDE.md)
- [../.claude/rules/PRODUCT-PRINCIPLES.md](../.claude/rules/PRODUCT-PRINCIPLES.md)
- [../.claude/rules/AI-INTEGRATION.md](../.claude/rules/AI-INTEGRATION.md)
- [../.claude/rules/DATA-AND-TRANSACTIONS.md](../.claude/rules/DATA-AND-TRANSACTIONS.md)
- [../.claude/rules/LOCAL-BRIDGE-SECURITY.md](../.claude/rules/LOCAL-BRIDGE-SECURITY.md)
- [../.claude/rules/MUST-FOLLOW-CHECKLIST.md](../.claude/rules/MUST-FOLLOW-CHECKLIST.md)
- [API.md](API.md) — Local Agent Bridge / MCP 도구 인터페이스
- `../../legacy/HARNESS_GUIDE.legacy.md` — 이전 방향(Supabase 기반) 하네스 가이드
