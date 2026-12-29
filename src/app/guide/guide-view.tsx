"use client";

import { useState, type ReactNode } from "react";

import "./guide.css";

interface GuideSection {
  id: string;
  num: string;
  title: string;
  summary: ReactNode;
  steps: ReactNode[];
  callout: ReactNode[];
}

const SECTIONS: GuideSection[] = [
  {
    id: "create",
    num: "01",
    title: "프로젝트 생성",
    summary:
      "대시보드의 “＋ 새 프로젝트”를 누르면 “직접 등록”과 “파일로 등록” 두 갈래로 나뉩니다. 어느 쪽이든 로컬 폴더에 project.json / cards.json / connections.json이 새로 만들어집니다.",
    steps: [
      <>
        대시보드 상단 <b>＋ 새 프로젝트</b> 클릭 → <b>직접 등록</b> / <b>파일로 등록</b> 중 선택.
      </>,
      <>
        <b>직접 등록</b>: 이름·목표·(선택) 로컬 경로 입력. 경로를 비우면{" "}
        <code>~/ThinkFlowProjects/프로젝트이름</code>에 새로 만들어집니다. “찾아보기”로 서버의 폴더를
        탐색해 고를 수도 있습니다.
      </>,
      <>
        <b>파일로 등록</b>: 예전에 내보낸 <code>.thinkflow.json</code> 파일을 업로드 → 이름·목표·카드
        개수를 검토 → (선택) 로컬 경로 입력 → 등록.
      </>,
      <>
        등록 즉시 <code>~/.thinkflow/registry.json</code>에 새 프로젝트 id와 경로가 기록되고,
        워크스페이스로 이동합니다.
      </>,
    ],
    callout: [
      <>
        “파일로 등록”은 기존 프로젝트를 업데이트하는 기능이 아니라, 누를 때마다{" "}
        <b>새 프로젝트(새 id)를 만듭니다</b>. 같은 파일로 두 번 등록하면 서로 다른 프로젝트 2개가
        생깁니다.
      </>,
      <>
        이미 코드가 있는 폴더를 연결하려면 생성할 때 반드시 그 경로를 입력해야 합니다. 비워두면 코드와
        무관한 빈 폴더가 하나 더 생겨요.
      </>,
    ],
  },
  {
    id: "sync",
    num: "02",
    title: "프로젝트 업데이트 (다른 컴퓨터 작업 반영하기)",
    summary:
      "ThinkFlow에는 자동 동기화가 없습니다. B 컴퓨터의 변경을 A 컴퓨터에 반영하는 유일한 방법은 git입니다 — 같은 프로젝트 폴더를 git으로 주고받고, A에서는 그 폴더를 다시 읽기만 하면 됩니다.",
    steps: [
      <>
        B 컴퓨터: 카드를 수정하거나, 개발 자동화 플로우(9번 항목)로 코드를 수정 → Gate 4/5에서
        커밋·push 하거나 직접 <code>git commit / push</code>.
      </>,
      <>
        카드/연결 데이터(<code>cards.json</code>, <code>connections.json</code>,{" "}
        <code>project.json</code>)도 같이 동기화하려면, 이 파일들이 <code>.gitignore</code>에 걸려있지
        않아야 합니다. (ThinkFlow 자신의 저장소만 “자기 자신을 ThinkFlow로 관리할 때 생기는 로컬
        상태”라서 특별히 이 파일들을 제외합니다 — 일반적으로 만든 프로젝트는 기본적으로 제외되지
        않습니다.)
      </>,
      <>
        A 컴퓨터: 같은 경로(또는 아무 기준 폴더)에 <code>git clone</code> / <code>git pull</code>.
      </>,
      <>
        이미 A에 등록되어 있던 프로젝트라면, 그 폴더에서 <code>git pull</code>만 하고 브라우저를
        새로고침하면 끝입니다 — 서버가 매 요청마다 디스크의 JSON 파일을 그대로 읽기 때문에 별도 캐시가
        없습니다.
      </>,
      <>
        A에 처음 등록하는 거라면, 대시보드의 “⤓ 프로젝트 폴더 스캔”(5번 항목)으로 찾아서 “불러오기”.
      </>,
    ],
    callout: [
      <>
        <code>cards.json</code> 등을 git으로 올리지 않았다면, B에서 추가한 카드가 A에서 안 보이는 건
        당연합니다(버그 아님) — 커밋 대상에 포함했는지 <code>git status</code>로 먼저 확인하세요.
      </>,
      <>
        “파일로 등록(내보내기→가져오기)”으로는 <b>기존 프로젝트를 최신화할 수 없습니다</b>(1번 항목
        참고). 반드시 같은 로컬 경로를 git으로 동기화하는 방식을 쓰세요.
      </>,
      <>
        개발 자동화 플로우의 Gate 4/5(커밋/push)는 AI가 수정한 코드 파일만 대상입니다.{" "}
        <code>cards.json</code>/<code>project.json</code>은 자동으로 커밋되지 않으니, 필요하면 직접{" "}
        <code>git add</code> 하세요.
      </>,
    ],
  },
  {
    id: "path",
    num: "03",
    title: "로컬 경로 설정",
    summary:
      "프로젝트마다 “로컬 경로”(실제 코드와 데이터가 있는 디스크 폴더) 하나가 홈 디렉터리의 registry에 매핑되어 있습니다. 프로젝트 카드의 연필 아이콘에서 바꿀 수 있습니다.",
    steps: [
      <>
        생성 시 지정한 경로가 <code>~/.thinkflow/registry.json</code>에 저장됩니다. 이 파일은 “여러
        프로젝트를 다시 찾기 위한 포인터”일 뿐이고, 실제 데이터는 각 프로젝트 폴더 안의{" "}
        <code>project.json</code> 등에 있습니다.
      </>,
      <>
        경로를 바꾸려면: 프로젝트 카드의 연필 아이콘 → “로컬 경로” 입력란에 새 경로 → 경고 체크박스
        체크 → 저장.
      </>,
      <div key="move-cases">
        저장하면 실제로 폴더가 이동합니다(세 가지 경우):
        <ul className="tf-guideSubList">
          <li>새 경로에 같은 프로젝트가 이미 있으면 → 포인터만 그 경로로 맞춥니다.</li>
          <li>새 경로가 비어 있으면 → 폴더 전체를 그 자리로 옮깁니다.</li>
          <li>
            새 경로에 이미 다른 코드가 있으면 → <code>project.json</code>/<code>cards.json</code>/
            <code>connections.json</code>/<code>docs</code>/<code>.thinkflow</code>만 옮겨 붙이고,
            실제 코드(<code>src/</code>, <code>package.json</code> 등)는 그대로 둡니다.
          </li>
        </ul>
      </div>,
    ],
    callout: [
      <>
        “경로 수정”은 단순한 텍스트 변경이 아니라 <b>실제 파일 이동(rename/copy)</b>입니다. 저장 버튼
        앞에 경고 체크박스가 있는 이유입니다.
      </>,
      <>
        세 번째 경우(이미 다른 코드가 있는 폴더에 연결)에서 “코드가 안 옮겨졌다”는 버그가 아니라 의도된
        동작입니다 — 이미 있는 코드는 건드리지 않고 ThinkFlow 데이터 파일만 옮겨 붙입니다.
      </>,
    ],
  },
  {
    id: "export",
    num: "04",
    title: "파일 내보내기",
    summary:
      "워크스페이스 상단의 “파일로 내보내기”는 카드/연결/프로젝트명·목표만 JSON으로 다운로드합니다. 코드나 실행 기록은 포함되지 않습니다.",
    steps: [
      <>
        프로젝트 워크스페이스 상단 바의 “⬇ 파일로 내보내기” 클릭 → <code>.thinkflow.json</code> 파일
        다운로드.
      </>,
      <>
        이 파일은 “파일로 등록”(1번 항목)으로 다시 불러올 수 있지만, 그때마다 새 프로젝트(새 id)가
        생성됩니다.
      </>,
    ],
    callout: [
      <>
        내보낸 파일에는 로컬 경로, 테스트 명령 목록, 기술스택/디자인시스템, 실행 기록(
        <code>.thinkflow/logs</code>)이 들어있지 않습니다.
      </>,
      <>
        완전한 백업이나 이사가 목적이면 폴더 자체를 복사하거나 git으로 옮기는 쪽이 더 안전합니다.
        내보내기는 “카드 구조만 가볍게 다른 프로젝트로 복사”하는 용도에 가깝습니다.
      </>,
    ],
  },
  {
    id: "scan",
    num: "05",
    title: "폴더 스캔",
    summary:
      "지정한 기준 폴더(기본 ~/ThinkFlowProjects) 바로 아래 1단계 하위 폴더만 훑어서, project.json이 있는 폴더(=이미 ThinkFlow로 만들었던 프로젝트)를 찾아 등록하는 기능입니다.",
    steps: [
      <>대시보드 사이드바의 “⤓ 프로젝트 폴더 스캔” 클릭.</>,
      <>기준 폴더 하위를 스캔해, 아직 등록되지 않은 project.json 폴더 목록을 보여줍니다.</>,
      <>
        “불러오기” 클릭 → 그 폴더의 <code>project.json</code>(같은 id)을 그대로 registry에
        등록합니다.
      </>,
    ],
    callout: [
      <>
        딱 1단계 하위 폴더만 봅니다. <code>기준폴더/foo/bar</code>처럼 두 단계 더 들어간 곳에 있는
        프로젝트는 찾지 못합니다.
      </>,
      <>
        “코드 폴더를 분석해서 새 프로젝트를 만들어주는” 기능이 아니라,{" "}
        <b>이미 project.json을 가진 폴더를 재등록하는 기능</b>입니다. 아직 ThinkFlow 프로젝트가 아닌
        일반 코드 폴더를 가져오려면 1번 항목의 “직접 등록”에서 그 경로를 지정하세요.
      </>,
    ],
  },
  {
    id: "doc-import",
    num: "06",
    title: "문서로 카드 생성",
    summary:
      "기획 문서를 올리면 Claude Code가 카드 제안 + 카드 간 연결 제안 + 기술스택/디자인시스템 제안을 한 번에 만들어주고, 체크박스로 고른 것만 실제 카드로 생성됩니다.",
    steps: [
      <>
        워크스페이스 상단 “문서로 카드 생성” → 파일 선택(<code>.md</code>/<code>.pdf</code>, 최대
        10개·15MB) → 확인.
      </>,
      <>
        서버가 파일을 <code>docs/</code> 폴더에 저장하고 분석을 백그라운드로 시작합니다. 다이얼로그를
        닫아도 분석은 계속되고, 새로고침해도 진행 상태가 그대로 복구됩니다.
      </>,
      <>
        완료되면 “검토” 화면이 열립니다: 기술스택/디자인시스템 제안(반영 여부 체크박스)과 카드 제안
        목록(기본값: 전체 선택)을 확인합니다.
      </>,
      <>
        “선택한 카드 추가” 클릭 → 체크된 카드만 생성 + 선택된 카드끼리의 연결만 생성 + (체크했다면)
        기술스택/디자인시스템을 프로젝트에 반영합니다.
      </>,
    ],
    callout: [
      <>
        체크를 해제한 카드 제안은 그냥 버려지고 나중에 다시 볼 수 없습니다. 다 담고 싶다면 기본값(전체
        선택)을 그대로 두세요.
      </>,
      <>
        기술스택/디자인시스템 반영은 <b>기존 값을 덮어씁니다</b>(합쳐지지 않음) — 이미 손으로 적어둔
        내용이 있다면 체크를 해제해야 사라지지 않습니다.
      </>,
      <>분석이 실패해도 문서 자체는 이미 docs/ 폴더에 저장되어 있습니다.</>,
    ],
  },
  {
    id: "plan",
    num: "07",
    title: "작업 계획 만들기 (Gate 1)",
    summary:
      "카드 상세 패널의 “작업 계획 만들기”는 Claude Code에게 그 카드의 실행 계획과 수정할 파일 목록을 제안받고, 사용자가 파일 목록을 직접 고쳐 승인·거부·재요청할 수 있는 단계입니다.",
    steps: [
      <>카드 상세 패널 → “작업 계획 만들기” 클릭 → 계획 생성 중 표시.</>,
      <>
        완료되면 <b>Gate 1(계획 승인 대기)</b>: AI가 제안한 수정 대상 파일 목록(한 줄에 경로 하나)을
        보여주고, 직접 고칠 수 있습니다.
      </>,
      <>
        동시에 프로젝트 폴더의 git 상태를 확인합니다 — 승인하려는 파일과 미커밋 변경이 겹치면 승인이
        막히고 먼저 커밋하라는 안내가 뜹니다. git 저장소가 아직 없으면 “git init 실행” 또는 “git 없이
        계속 진행” 체크가 필요합니다.
      </>,
      <>
        “계획 승인” → 다음 단계(실행, 9번 항목)로 넘어갑니다. “거부”는 여기서 종료. 마음에 들지 않으면
        피드백을 적어 “이 요청으로 계획 다시 만들기”를 쓸 수 있습니다.
      </>,
    ],
    callout: [
      <>
        “계획 승인”을 눌러도 <b>아직 코드는 바뀌지 않습니다</b>. 다음 화면에서 “이 계획대로 실행”을 한
        번 더 눌러야 실제 수정이 시작됩니다.
      </>,
      <>
        파일 목록을 비워두면 AI가 아무 파일도 수정할 수 없는 상태로 승인될 수 있습니다. 승인 전에
        목록이 비어있지 않은지 확인하세요.
      </>,
      <>
        git 겹침 경고는 승인하려는 파일과 같은 파일일 때만 뜹니다. 전혀 다른 파일에 미커밋 변경이
        있어도 막지는 않습니다.
      </>,
    ],
  },
  {
    id: "task-log",
    num: "08",
    title: "챗봇 (진행 로그 · 인용)",
    summary:
      "화면 우측 하단의 동그란 챗봇 버튼은 카드 하나가 아니라 프로젝트 전체에서 실행된 모든 작업(계획생성/실행/문서가져오기) 이력과, 직접 남긴 메모·카드 인용을 시간순 대화창 하나로 보여줍니다. 승인 자체는 여기서 하지 않고, 승인 대기 항목마다 카드 패널로 바로 이동하는 버튼만 둡니다.",
    steps: [
      <>우측 하단 챗봇 버튼 클릭 → 작업 이력과 메모·인용이 시간순으로 섞인 대화창을 확인.</>,
      <>
        말풍선을 클릭하면 응답 텍스트, diff, 테스트 명령·결과까지 펼쳐서 볼 수 있습니다.
      </>,
      <>카드 제목을 클릭하면 그 카드로 바로 이동합니다.</>,
      <>
        먼저 다이어그램에서 인용하고 싶은 카드를 선택한 뒤, 입력창 왼쪽의 카드 이름 버튼을 눌러
        인용을 켜고 보내면, 그 순간 카드의 제목·상태·설명·진행도를 스냅샷으로 대화창에 남깁니다 —
        세션 대화에서 파일을 인용하는 것과 같은 방식이라, 카드가 나중에 바뀌어도 인용 내용은 그대로
        남습니다.
      </>,
      <>다이어그램에서 카드를 선택하지 않고 글만 입력해 보내면 개인 메모로만 남습니다.</>,
    ],
    callout: [
      <>
        카드 상세 패널의 “AI 작업” 영역은 그 카드의 <b>현재·직전 작업만</b> 보여줍니다. “전체 이력”을
        보려면 카드 패널이 아니라 상단의 “챗봇”을 써야 합니다.
      </>,
      <>
        실행 중인 작업이 있는 동안에만 5초 간격으로 자동 재조회됩니다. 노란 점 배지는 “승인을 기다리는
        작업이 있다”는 뜻입니다(실행 중이라는 뜻이 아닙니다).
      </>,
      <>
        승인(계획/테스트/카드 반영/커밋/push)은 이 대화창에서 처리하지 않습니다. “카드에서 확인/승인”을
        누르면 Git 상태 확인 등 안전장치가 이미 있는 카드 패널로 이동해서 처리합니다.
      </>,
    ],
  },
  {
    id: "automation",
    num: "09",
    title: "개발 자동화 플로우 (Gate 1~5)",
    summary:
      "계획 승인(Gate 1) → 실행 → 테스트 선택·실행(Gate 2) → 결과를 카드에 반영(Gate 3) → 커밋 승인(Gate 4) → push 승인(Gate 5). 매 단계가 버튼 하나짜리 명시적 승인으로 끊어진 하나의 파이프라인입니다.",
    steps: [
      <>
        <b>Gate 1</b> 계획 승인(7번 항목) → 승인되면 “승인된 파일 범위”와 “이 계획대로 실행” 버튼이
        보입니다.
      </>,
      <>
        “이 계획대로 실행” 클릭 → Claude Code가 승인된 경로 밖은 수정할 수 없게 강제된 채로 실제 코드
        수정을 수행합니다 → 완료 후 git diff가 화면에 그대로 표시됩니다.
      </>,
      <>
        <b>Gate 2</b>: 프로젝트 설정에 미리 등록해둔 테스트 명령(allowlist) 중 하나를 골라 “테스트
        실행”. 등록된 명령이 없으면 먼저 프로젝트 설정에서 추가해야 실행할 수 있습니다.
      </>,
      <div key="gate3-branches">
        테스트가 끝나면 <b>Gate 3</b>: 종료 코드와 출력을 보여줍니다.
        <ul className="tf-guideSubList">
          <li>성공 — 카드 상태(기본값 “완료”)를 골라 “카드에 반영” 또는 “건너뛰기”.</li>
          <li>
            실패 — “재시도”(같은 실패 로그를 AI에 다시 넘겨 재실행) / “중단(보류로 반영)” / “수동
            반영(진행 중으로)” 중 선택. 실패 시 자동으로 완료 처리되지 않습니다.
          </li>
        </ul>
      </div>,
      <>“카드에 반영”을 누르면 카드 상태가 즉시 바뀌고 이 작업이 마감됩니다.</>,
      <>
        <b>Gate 4</b>: 승인된 파일 범위를 기준으로 만든 커밋 메시지 초안을 직접 고쳐서 “커밋 승인” 또는
        “건너뛰기”.
      </>,
      <>
        원격(<code>origin</code>)이 연결되어 있으면 <b>Gate 5</b>: “push 승인” 또는 “건너뛰기”.
      </>,
      <>전부 끝나면(phase: done) 커밋 메시지 첫 줄과 push 여부가 요약되어 표시됩니다.</>,
    ],
    callout: [
      <>
        브라우저를 닫아도 서버의 작업은 끊기지 않습니다. 카드 패널을 다시 열면 마지막으로 멈춰 있던
        단계가 그대로 복원됩니다.
      </>,
      <>
        Gate 4/5(커밋/push)는 Gate 3(카드 반영)과 <b>별개의 승인</b>입니다. “카드에 반영”을 눌렀다고
        자동으로 git에 커밋되지 않습니다 — “건너뛰기”를 계속 누르면 코드는 바뀌었지만 커밋도 push도 안
        된 상태로 파이프라인이 끝날 수 있습니다.
      </>,
      <>
        같은 카드에 아직 끝나지 않은 파이프라인이 있으면 “작업 계획 만들기” 버튼이 비활성화됩니다.
        버튼이 눌리지 않는다면, 8번 항목의 “챗봇”에서 그 카드의 이전 작업이 어느 Gate에서 멈춰
        있는지 확인하세요.
      </>,
    ],
  },
];

export function GuideView() {
  const [activeId, setActiveId] = useState(SECTIONS[0].id);
  const active = SECTIONS.find((s) => s.id === activeId) ?? SECTIONS[0];

  return (
    <div className="tf-guide">
      <nav className="tf-guideTabs" aria-label="가이드 항목">
        {SECTIONS.map((section) => (
          <button
            key={section.id}
            type="button"
            className={
              section.id === activeId ? "tf-guideTab tf-guideTabActive" : "tf-guideTab"
            }
            onClick={() => setActiveId(section.id)}
          >
            <span className="tf-guideTabNum">{section.num}</span>
            <span className="tf-guideTabTitle">{section.title}</span>
          </button>
        ))}
      </nav>

      <div className="tf-guideContent">
        <section key={active.id} className="tf-guideSection">
          <div className="tf-guideNum">{active.num}</div>
          <div className="tf-guideBody">
            <h2>{active.title}</h2>
            <p className="tf-guideSummary">{active.summary}</p>

            <ol className="tf-guideSteps">
              {active.steps.map((step, i) => (
                <li key={i}>
                  <span className="tf-guideStepIdx">{i + 1}</span>
                  <div className="tf-guideStepText">{step}</div>
                </li>
              ))}
            </ol>

            <div className="tf-guideCallout">
              <div className="tf-guideCalloutTitle">⚠ 헷갈리는 포인트</div>
              <ul>
                {active.callout.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
