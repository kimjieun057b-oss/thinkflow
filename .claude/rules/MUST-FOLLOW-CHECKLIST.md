# 개발 시 반드시 지켜야 할 사항 (PRD 1.3, 5.2, 6~8, 12장 기반)

구현/리뷰 시 아래 항목을 위반하지 않았는지 확인한다.

1. 원본 데이터는 로컬 Markdown/JSON 파일로 둔다. 클라우드 DB를 원본 저장소로 만들지 않는다.
2. 브라우저 UI는 로컬 파일 시스템에 직접 접근하지 않는다. 반드시 Local Agent Bridge를 거친다.
3. Local Agent Bridge는 등록된 프로젝트 루트 폴더 밖의 경로에 접근하지 않는다.
4. 읽기는 자동 허용하되, 파일 수정은 작업별 승인, 삭제·배포·Git push는 별도 명시 승인 없이는 실행되지 않는다.
5. 명령 실행은 허용 목록(allowlist)과 타임아웃을 두고, 임의 셸 명령을 무제한 실행하지 않는다.
6. AI가 "완료했다"고 말하는 것을 완료 기준으로 삼지 않는다. 실제 파일 변경·테스트 결과·오류 로그로 판정한다.
7. AI 응답(작업 계획, 카드 제안 등)은 Zod로 검증한 뒤에만 사용한다.
8. AI 제안(작업 계획, Todo)은 사용자 승인 전까지 `cards.json`에 확정 반영하지 않는다.
9. RAG는 최신 Todo/카드 상태를 대신하지 않는다 — 진행 상태는 JSON에서 직접 읽는다.
10. RAG 검색 근거가 부족하면 추측하지 않고 "관련 문서를 찾지 못함"으로 표시한다.
11. 파일 변경 시 RAG 인덱스는 해당 문서의 chunk만 재색인한다 (전체 재인덱싱을 기본값으로 하지 않음).
12. 원본 문서(`docs/`)는 AI가 임의로 수정하지 않는다.
13. 자동 레이아웃은 사용자가 수정한 카드 위치를 임의로 덮어쓰지 않는다.
14. AI 분석/작업 실행 상태와 캔버스(다이어그램) 저장 상태는 분리한다.
15. MCP 도구는 AI가 실제로 선택해야 할 도구가 여러 개 생겼을 때 도입한다. 단순 UI 버튼 동작을 도구로 과도하게 포장하지 않는다.
16. `apply_code_task`의 작업 범위는 선택 카드와 관련된 경로로 제한한다.
17. ThinkFlow는 Claude 계정의 OAuth 토큰·세션 정보를 직접 수집·저장·중계하지 않는다.
18. 로드맵 단계(PRD 10장)를 건너뛰어 먼저 구현하지 않는다 — RAG·코드 자동화·디자인 자동화를 한 번에 완성하려 하지 않는다.
19. 파일 수정 전 Git 상태를 확인하고, 작업 단위로 diff를 남긴다.
20. 작업(Task) 실행은 멱등성을 보장한다 — 재시도 시 동일 작업이 중복 실행/중복 반영되지 않는다.

> 자세한 배경과 적용 맥락은 [PRODUCT-PRINCIPLES.md](PRODUCT-PRINCIPLES.md), [AI-INTEGRATION.md](AI-INTEGRATION.md), [DATA-AND-TRANSACTIONS.md](DATA-AND-TRANSACTIONS.md), [LOCAL-BRIDGE-SECURITY.md](LOCAL-BRIDGE-SECURITY.md)를 참고.
>
> 이전 버전(Supabase/Cloudflare 기반) 체크리스트는 [legacy/MUST-FOLLOW-CHECKLIST.md](legacy/MUST-FOLLOW-CHECKLIST.md)에 보관되어 있다 (로컬 전용, git 미추적).
