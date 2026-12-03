export type CardStatus = "not_started" | "in_progress" | "done" | "blocked";

export interface TodoItem {
  id: string;
  title: string;
  done: boolean;
}

export interface Card {
  id: string;
  title: string;
  description: string;
  completionCriteria: string[];
  todos: TodoItem[];
  status: CardStatus;
  /** 0-100, computed from todos completion ratio. Server-derived, never set directly by clients. */
  progress: number;
  relatedDocPaths: string[];
  retrospective: string | null;
  position: { x: number; y: number };
  createdAt: string;
  updatedAt: string;
}

export type ConnectionEdgeType = "data" | "control" | "dependency";

export interface CardConnection {
  id: string;
  sourceCardId: string;
  targetCardId: string;
  edgeType: ConnectionEdgeType;
}

/** Gate 2에서 선택 가능한, 프로젝트별로 사용자가 미리 등록한 허용 테스트 명령 (임의 셸 명령 불가). */
export interface TestCommand {
  id: string;
  label: string;
  command: string;
  timeoutMs: number;
}

export interface ProjectMeta {
  id: string;
  name: string;
  goal: string;
  rootPath: string;
  testCommands: TestCommand[];
  /** 자유 텍스트/마크다운. 수기로 작성하거나 "문서로 카드 생성" 분석 결과에서 반영한다. */
  techStack: string;
  /** 자유 텍스트/마크다운. 수기로 작성하거나 "문서로 카드 생성" 분석 결과에서 반영한다. */
  designSystem: string;
  createdAt: string;
  updatedAt: string;
}

/** Minimal pointer kept in the local registry (~/.thinkflow/registry.json). Everything else lives in project.json. */
export interface ProjectRegistryEntry {
  id: string;
  rootPath: string;
  createdAt: string;
}

/** A project.json found while scanning a base directory, not yet necessarily registered on this computer. */
export interface ProjectScanCandidate {
  rootPath: string;
  meta: ProjectMeta;
  alreadyRegistered: boolean;
}
