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

export interface ProjectMeta {
  id: string;
  name: string;
  goal: string;
  rootPath: string;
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
