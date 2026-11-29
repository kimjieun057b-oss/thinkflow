# ThinkFlow — 개발 히스토리 & 회고

프로젝트의 이슈·현황·오류 수정·기능 테스트 회고를 시간순으로 기록하는 문서다. `PRD.md`/`API.md`/`CLAUDE.md`가 "지금 무엇이 맞는 설계인가"를 담는다면, 이 문서는 "어떻게 거기에 도달했고 무엇에 걸렸는가"를 담는다.

## 기록 방식

- **새 항목은 파일 맨 위에 추가한다** (최신이 먼저 보이도록).
- 항목 제목은 `## YYYY-MM-DD — 한 줄 요약` 형식.
- 내용은 아래 네 가지를 가능한 포함한다. 전부 채울 필요는 없고, 그 작업에서 실제로 의미 있었던 항목만 쓴다.
  - **현황**: 그 시점에 무엇이 동작했고 무엇이 안 됐는지
  - **발견한 문제**: 겪은 오류·막힌 지점 (재현 조건 포함)
  - **해결**: 어떻게 고쳤는지, 왜 그 방법을 택했는지
  - **회고**: 다음에 비슷한 일을 할 때 참고할 교훈
- 개별 파일/함수 변경 내역은 git 커밋/`git log`가 더 정확하다 — 여기엔 "무슨 코드를 바꿨는지"가 아니라 "무슨 일이 있었는지"를 남긴다.

---

## 2026-11-30 — 대시보드(`/`)를 커스텀 디자인 목업으로 재구현, CSS Modules가 안 먹는 이유 발견

**현황**: 루트 페이지(`src/app/page.tsx`, 프로젝트 목록)를 프로젝트 루트의 정적 디자인 목업(`thinkflow_project_design_workspace.html`)과 동일한 사이드바+상단바+탐색기/캔버스/상세패널 3단 레이아웃으로 교체했다. 색 포인트는 목업 원본의 teal/green에서 연보라(`#6f61c9` 계열)+하늘색(`#4fa0d9` 계열) 2색으로 다시 칠했다. 목업에만 있던, 실제 데이터 모델에 없는 부분(페이지/기능 트리, 사용자 흐름·데이터 구조 탭, AI 채팅 위젯, 변경 이력 버튼 등)은 가짜 데이터를 만들어 억지로 채우지 않고 들어냈다 — 캔버스는 실제 `ProjectMeta[]`를 루트 노드 아래 가지로 그리고, 선택 시 우측 패널에 실제 경로/생성일/수정일을 보여주는 식으로 데이터만 실데이터로 교체.

**발견한 문제**: 처음에 `dashboard-shell.module.css` + `import styles from "./dashboard-shell.module.css"` 패턴(CSS Modules)으로 짰더니, 빌드는 통과하는데 브라우저에서 모든 `className`이 `undefined`로 렌더되어 레이아웃이 완전히 깨졌다(스타일 없는 텍스트 나열). 원인은 `next.config.ts`의 Turbopack 룰 `"*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" }` — 이 프로젝트는 Tailwind v4를 Turbopack 로더로 직접 돌리려고 **모든** `.css`를 이 로더로 강제 라우팅해 두었는데, 이 로더는 `.module.css`를 스코프드 클래스 맵으로 바꿔주는 CSS Modules 변환을 하지 않고 그냥 일반 CSS로 내보낸다. 그래서 `import styles from "*.module.css"`가 빈 모듈을 가져와 모든 키가 `undefined`가 됐다 (동시에 날짜 포맷 로케일 차이로 인한 하이드레이션 경고도 하나 겹쳐 있었다 — `toLocaleString("ko-KR", {...})`에 `hour12: false`를 명시해서 별도로 해결).

**해결**: `.module.css`를 포기하고 평범한 `.css` 파일로 바꾼 뒤, 클래스 이름 전체에 `tf-` 접두사를 붙여 전역 충돌을 피하고(`.shell` → `.tf-shell` 등), 컴포넌트에서는 `styles.xxx` 대신 `cn("tf-xxx", condition && "tf-yyy")` 문자열 클래스명을 직접 사용했다. 이 프로젝트에 `*.module.css` 파일이 기존에 하나도 없었던 이유가 이거였다 — Tailwind 유틸리티 클래스 중심 스타일링이 사실상 강제된 상태.

**회고**: 이 저장소에서 새 컴포넌트에 스코프드 CSS가 필요하면 **CSS Modules를 쓰지 말고**, Tailwind 유틸리티 클래스를 우선 쓰거나, 그게 번거로우면 이번처럼 접두사를 붙인 일반 `.css` 파일을 만들 것. `next.config.ts`의 Turbopack `"*.css"` 룰을 건드리지 않는 한(Tailwind v4 처리 때문에 손대지 않는 게 맞음) CSS Modules는 조용히 깨진다 — 에러 없이 `className={undefined}`로만 나타나므로 "스타일이 하나도 안 먹는다"는 증상을 보면 이 설정부터 의심할 것.

---

## 2026-11-30 — Next.js 보안 패치 업그레이드 (16.4.3 → 16.4.6)

**현황**: `next build`/`next dev`/`next start`를 실행할 때마다 "Next.js 16.4.3에 알려진 보안 취약점" 경고가 뜨고 첫 실행이 종료 코드 1로 죽는 현상이 반복되고 있었다 (재실행하면 넘어감).

**발견한 문제**: `npm audit`으로 확인하니 16.0.0~16.4.4 범위에 영향을 주는 moderate severity advisory 7건이 걸려 있었다 — 대부분 `unstable_cache`/`use cache`/Cache Components 관련 정보 노출, 나머지는 이미지 최적화 SVG 검증 우회, Edge 런타임 쿠키 노출 등. ThinkFlow는 `next.config.ts`에서 `cacheComponents`/`partialPrefetching`을 이미 꺼둔 상태라(로컬 파일 읽기 기반의 완전히 동적인 앱이라 애초에 안 맞아서) 실제 영향은 제한적이었지만, 패치가 나와 있는 걸 무시할 이유는 없었다.

**해결**: `npm audit`의 `fixAvailable`이 16.4.6을 가리켰고 `isSemVerMajor: false`였다 — 단순 패치 업그레이드. `next build`가 자동으로 제안하는 `next upgrade --agent=security` 코드모드 대신, `package.json`의 `next`/`eslint-config-next`를 16.4.6으로 직접 올리고 `npm install`만 했다 (이 프로젝트 규모에서는 코드모드가 필요할 만한 변경이 없었음). 재빌드 결과 경고 없이 한 번에 통과.

**회고**: 이 경고가 "한 번 보여주고 끝"이 아니라 빌드/개발 서버 프로세스가 아예 죽는 형태로 나타나서, Stage 2 테스트 중 서버가 반복적으로 알 수 없이 죽는 것처럼 보이는 원인 중 하나였다. 버전 경고가 뜨는 프로젝트에서 "서버가 이유 없이 자꾸 죽는다"는 증상을 보면 이 가능성부터 의심할 것.

---

## 2026-11-29~30 — Stage 0/2: Claude Code CLI 연결, MCP 도구 2개

**현황**: Stage 1(설계 MVP)까지만 있던 상태에서, Claude Code CLI 비대화형 호출(Stage 0)과 카드 단위 AI 작업 실행(Stage 2 1차)을 구현했다. 카드 상세 패널에서 "작업 계획 만들기" → "실행"까지 실제로 로컬 파일이 바뀌고 MCP 도구로 카드 상태가 갱신되는 것까지 End-to-End로 확인함.

**발견한 문제 1 — 여러 줄 프롬프트가 Windows에서 깨짐**: `claude` CLI(npm 글로벌 설치, Windows에서는 `.cmd` 셸 스크립트)를 Node `child_process.spawn`으로 찾으려면 `shell: true`가 필요했다. 그런데 `shell: true`는 전체 명령을 cmd.exe 한 줄로 합치기 때문에, 카드 설명·완료조건·Todo를 엮은 여러 줄짜리 프롬프트를 CLI 인자로 넘기면 줄바꿈에서 명령이 잘렸다. 증상: Claude Code가 맥락 없이 "어떤 도움이 필요하신가요?" 같은 일반적인 응답만 돌려줌.

**발견한 문제 2 — MCP 도구 호출이 승인 대기에서 멈춤**: `--permission-mode acceptEdits`로 실행해도 `update_card_status` MCP 도구를 호출하려 하자 "권한 승인 대기 중"이라며 멈췄다. `acceptEdits`는 파일 Edit/Write 도구만 자동 승인하고, MCP 도구 호출은 별도 권한 카테고리였다.

**발견한 문제 3 — stdin을 열어둔 채로 두면 응답이 지연됨**: 처음에 `stdio` 옵션을 명시하지 않았더니 `claude` CLI가 "피아프 입력을 기다리는 중" 같은 경고를 내며 3초간 멈췄다가 실패로 끝났다.

**해결**:

1. 프롬프트를 CLI 인자가 아니라 **stdin**으로 전달하도록 바꿨다(`-p` 뒤에 프롬프트 없이 실행하면 stdin에서 읽음). 셸 파싱을 아예 거치지 않으므로 줄바꿈 문제가 사라졌다.
2. `--allowedTools`에 `mcp__thinkflow__get_card_context`, `mcp__thinkflow__update_card_status`를 명시해서 이 두 MCP 도구만 승인 없이 호출되게 했다. (MCP 도구의 Claude Code 권한 이름은 `mcp__<--mcp-config 서버 키>__<도구 이름>` 형식이라는 걸 이번에 확인함.)
3. `stdio: ["pipe", "pipe", "pipe"]`로 명시하고 프롬프트를 쓴 뒤 즉시 `stdin.end()`를 호출해 빠르게 입력 종료를 알렸다.

**검증**: 임시 프로젝트(`stage2-smoke-test`)를 만들어 카드 2개로 각각 plan/execute를 실행 — ① "README 추가" 카드는 계획 생성(읽기 전용) 성공, ② "STATUS 추가" 카드는 실제로 `STATUS.txt` 파일을 쓰고 `update_card_status` MCP 도구로 카드 상태를 `done`으로 바꾸는 것까지 API로 재조회해서 확인. 테스트 후 임시 프로젝트는 등록 해제 + 폴더 삭제로 정리.

**회고**:

- Windows + `shell: true` + 멀티라인 인자는 거의 항상 깨진다고 가정하고, 복잡한 입력은 처음부터 stdin으로 설계하는 게 나았을 것 (한 단계 덜 돌아갈 수 있었음).
- MCP 도구를 추가할 때마다 "읽기 전용인가 쓰기인가"에 따라 `--allowedTools`를 갱신해야 한다는 걸 체크리스트화할 필요가 있다 — 지금은 `task-runner.ts`에 하드코딩돼 있어서, 도구가 늘어나면 놓치기 쉽다.
- "파일 수정 전 Git 상태 확인 + diff 기록"은 `local-bridge-security.md`에 원칙으로만 있고 아직 코드가 없다 — 다음에 실제로 손을 댈 때 빠뜨리지 말 것.

---

## 2026-11-27 — 로컬 우선 아키텍처로 전면 피벗 (Stage 1 완료)

**현황**: 기존 ThinkFlow는 Supabase + Cloudflare Workers AI 기반 "AI 시스템 설계 코파일럿"(기존 설계 파일을 업로드해 AI가 분석·노드 제안)이었다. `ThinkFlow_개발기획서_개정안.pdf`(2026.11.23)를 기준으로 완전히 다른 방향 — 로컬 Markdown/JSON 저장 + Claude Code CLI 실행 중심의 "AI 프로젝트 설계·개발 자동화 도구" — 로 피벗했다.

**해결**: 이전 코드(인증, Supabase 클라이언트, 파일 업로드·분석, 구버전 설계 캔버스)를 전부 삭제하고, 로컬 데이터 계층(`project.json`/`cards.json`/`connections.json`)과 Local Agent Bridge API, React Flow 기반 워크스페이스를 새로 구현했다. `thinkflow/`가 자체 git 히스토리를 갖고 있어 이전 구현은 커밋 `eba4c7b`로 언제든 복구 가능.

**회고**: 피벗 규모가 커서("전면 교체" vs "별도 프로젝트로 분리" vs "PDF만 요약") 처음에 방향을 사용자에게 직접 확인받고 시작한 게 중요했다 — 혼자 판단해서 밀어붙였으면 되돌리기 훨씬 번거로웠을 작업이다.
