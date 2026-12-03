<!-- thinkflow:managed:start -->
# ThinkFlow 프로젝트 설정 (자동 생성 — 이 블록 안은 ThinkFlow가 관리합니다)

## 공통 규칙 · 제약사항

(설정 없음)

## 기술 스택

(설정 없음)

## 디자인 시스템

(설정 없음)
<!-- thinkflow:managed:end -->

# ThinkFlow — 개발 가이드

이 문서는 `../PRD.md`(2026.11.23 개정안)의 요구사항을 기반으로, 이 코드베이스에서 작업할 때 지켜야 할 규칙을 정리한 것이다. 상세 규칙은 [.claude/rules/](.claude/rules/) 디렉터리를 참고한다.

> **진행 상태** (2026-12-03 갱신): 이전 방향(Supabase + Cloudflare Workers AI 기반 "AI 시스템 설계 코파일럿") 코드는 전부 제거하고, 이 CLAUDE.md가 설명하는 로컬 우선 방향으로 `src/`를 다시 구축했다. 로드맵 1단계(설계 MVP)·2단계(AI 연결)를 지나 **4단계(개발 자동화)의 Gate 1~3 파이프라인까지 구현 완료**된 상태다 — 계획 승인(Gate 1, 파일 범위 추출·확정) → `dontAsk`+`permissions.allow`로 승인된 경로만 실제 수정되게 강제 → Git 상태 확인(겹치는 미커밋 파일이 있으면 승인 차단 + 원클릭 커밋) → diff 확인·테스트 명령 실행(Gate 2) → 카드 반영(Gate 3, 실패 시 재시도/중단/수동반영 3분기) → 서버 재시작 시 멈춘 작업 복구까지 전부 동작한다. 자세한 구현 현황과 각 절의 "구현 완료" 표시는 [docs/STAGE4_DEV_AUTOMATION.md](docs/STAGE4_DEV_AUTOMATION.md) 참고. 프로젝트 생성/목록, 다이어그램 캔버스, 기능 카드 CRUD, Todo, 카드 간 연결은 로컬 JSON 파일에 저장되고, MCP 도구 2개(`get_card_context`, `update_card_status`)가 연결되어 있다. 3단계(RAG)는 아직 없다(의도적으로 보류 — 사용자가 직접 설계할 예정). 5단계(디자인 자동화)·6단계(안정화)는 미착수. `docs/API.md`도 Gate 1~3 엔드포인트·Task `phase` 모델 기준으로 갱신해 두었다(2026-12-03). 이전 방향의 문서는 `.claude/rules/legacy/`(로컬 전용, git 미추적)와 `../legacy/`(PRD.legacy.md, API.legacy.md, HARNESS_GUIDE.legacy.md, CLAUDE.legacy.md)에 참고용으로 보관되어 있다.

## 제품 한 줄 정의

ThinkFlow는 기획의 결과물을 문서로 끝내지 않고, 프로젝트의 구조와 작업 상태를 유지하면서 선택한 기능을 실제 코드·테스트·디자인 작업으로 연결하는 **개인용 로컬 AI 워크플로 도구**다. AI는 보조 실행자이며, 범위와 위험도에 따라 사용자 승인을 거친다. 이 원칙은 모든 기능 구현에 우선한다.

## 기술 스택

| 영역              | 기술                                      |
| ----------------- | --------------------------------------------- |
| Frontend          | Next.js + TypeScript                           |
| Styling           | Tailwind CSS + shadcn/ui                       |
| Diagram           | React Flow (`@xyflow/react`)                   |
| Local runtime     | Node.js 로컬 브리지 (Local Agent Bridge)        |
| AI coding runtime | Claude Code CLI (사용자 로그인 세션 호출)        |
| Tool interface    | MCP 서버                                        |
| Project storage   | 로컬 Markdown + JSON (`project.json`, `cards.json`, `docs/`) |
| Search index      | LanceDB 로컬 + Transformers.js 기반 로컬 임베딩  |
| Validation        | Zod (도구 입출력), Vitest + Playwright (코드/화면 검증) |
| Version control   | Git                                             |

## 디렉터리 구조

```text
<project-root>/                 # 사용자의 개별 ThinkFlow 프로젝트 루트 (앱 코드 아님, 기본값 ~/ThinkFlowProjects/<name>)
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
│   │   └── api/bridge/**                 # Local Agent Bridge Route Handler (구현됨)
│   ├── components/
│   │   ├── dashboard/                    # 프로젝트 목록 카드
│   │   └── workspace/                    # 캔버스, 기능 카드 노드, 연결 엣지, 카드 상세 패널
│   ├── lib/
│   │   ├── local-store/                  # project.json/cards.json/connections.json/tasks.json 읽기·쓰기, 레지스트리, 경로 검증
│   │   ├── validations/                  # Zod 스키마
│   │   └── claude-code/                  # Claude Code CLI 호출, --mcp-config 생성, Task 오케스트레이션 (구현됨)
│   ├── mcp/server.ts                     # MCP 도구 2개(get_card_context, update_card_status) stdio 서버 (구현됨)
│   ├── constants/card.ts                 # CardStatus·EdgeType 라벨/배지 매핑
│   └── types/{project,task}.ts           # Card, TodoItem, CardConnection, ProjectMeta, Task 등
├── (예정) src/rag/                       # 문서 수집·chunking·로컬 임베딩·LanceDB — Stage 3에서 추가 (사용자가 직접 설계 예정)
└── .claude/rules/
```

레지스트리 파일(`~/.thinkflow/registry.json`, id→rootPath 매핑)은 이 저장소 밖, 사용자 홈 디렉터리에 둔다 — 여러 프로젝트를 앱 재시작 후에도 다시 찾기 위한 최소한의 인덱스일 뿐, 프로젝트 데이터 원본이 아니다.

## 핵심 규칙 (요약)

1. **Local-first.** 원본 데이터는 로컬 Markdown/JSON 파일이다. 클라우드 DB를 기본 전제로 만들지 않는다.
2. **AI는 보조 실행자다.** 읽기는 자동 허용, 파일 수정은 작업별 승인, 삭제·배포·Git push는 별도 명시 승인 없이는 실행하지 않는다.
3. **검증 우선.** AI의 "완료했습니다"가 아니라 실제 파일 변경·테스트 결과·오류 로그를 완료 기준으로 삼는다 (Harness Engineering).
4. **Local Agent Bridge는 등록된 프로젝트 루트 폴더 밖에 접근하지 않는다.** 브라우저 UI는 파일 시스템에 직접 접근하지 않는다.
5. **RAG는 최신 상태를 대신하지 않는다.** 진행도·카드 상태는 JSON에서 직접 읽고, 문서성 자료만 RAG로 검색한다.
6. **MCP 도구는 선택이 필요할 때만 도입한다.** 단순 UI 버튼 동작은 일반 함수 호출로 처리한다.
7. **AI 입출력은 Zod로 검증한다.**
8. **로드맵 단계(PRD 10장)를 건너뛰지 않는다.** 0단계(기술 검증) → 1단계(설계 MVP) → 2단계(AI 연결) → 3단계(RAG) → 4단계(개발 자동화) → 5단계(디자인 자동화) → 6단계(안정화) 순서를 따른다.

전체 규칙과 근거는 아래 rules 문서를 따른다:

- [.claude/rules/PRODUCT-PRINCIPLES.md](.claude/rules/PRODUCT-PRINCIPLES.md) — Local-first, Project-first UI, AI 보조 실행자, 단계적 자동화, 검증 우선
- [.claude/rules/AI-INTEGRATION.md](.claude/rules/AI-INTEGRATION.md) — Claude Code CLI 연동, RAG, Tool Calling(MCP) 규칙
- [.claude/rules/DATA-AND-TRANSACTIONS.md](.claude/rules/DATA-AND-TRANSACTIONS.md) — 로컬 데이터 모델, 카드/Todo 상태 흐름, 작업(Task) 실행, 캔버스 자동 저장
- [.claude/rules/LOCAL-BRIDGE-SECURITY.md](.claude/rules/LOCAL-BRIDGE-SECURITY.md) — 경로 접근 제한, 권한 등급, 명령 실행 제한, Claude Code 인증 처리
- [.claude/rules/MUST-FOLLOW-CHECKLIST.md](.claude/rules/MUST-FOLLOW-CHECKLIST.md) — 위반 금지 체크리스트

하네스(자동 검증 체계) 구축 계획은 [docs/HARNESS_GUIDE.md](docs/HARNESS_GUIDE.md)를 따른다.

## Design Modification Rules

- 요청된 범위 외의 디자인은 임의로 변경하지 않는다.
- 기존 디자인 시스템과 컴포넌트를 우선 재사용한다 ([docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) 참고 — 색상/타이포 토큰은 현재 구현 기준으로 여전히 유효하며, 캔버스/노드 토큰은 카드 중심 모델에 맞게 재검토가 필요할 수 있다).
- 디자인 변경 시 기존 페이지와의 일관성을 유지한다.
- 기능 구현을 이유로 UI 구조를 불필요하게 변경하지 않는다.
- 새로운 디자인 패턴이 필요한 경우 기존 패턴과의 차이를 검토한다.
- 구현 완료 후 PC와 모바일 화면을 모두 검토한다. MVP는 Desktop을 우선 구현한다.

## 작업 시 참고

- MVP 범위는 `PRD.md` 9장(기능 우선순위 F-01~F-11, P0/P1/P2/P3)을 따른다. P1 이후 항목을 임의로 먼저 구현하지 않는다.
- 새 기능을 추가하기 전에 `.claude/rules/` 문서 중 관련 항목을 먼저 확인한다.
- 이전 방향(Supabase 기반) 코드를 참고할 때는 `../legacy/PRD.legacy.md`, `../legacy/API.legacy.md`를 기준으로 하되, 신규 기능은 이 문서와 `../PRD.md` 기준으로 작성한다.
- 의미 있는 작업(기능 구현, 오류 수정, 방향 전환, 막혔다가 해결한 문제 등)을 마치면 [docs/HISTORY.md](docs/HISTORY.md)에 회고 항목을 추가한다 — 형식은 그 문서 상단의 "기록 방식" 참고. 코드 diff는 git이 남기지만, 무엇에 막혔고 왜 그렇게 해결했는지는 거기에만 남는다.
