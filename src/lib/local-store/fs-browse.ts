import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

// "프로젝트 생성/수정" 화면에서 로컬 경로를 고르기 위한, 읽기 전용 디렉터리 탐색.
// Local Agent Bridge(등록된 프로젝트 루트 하위로 접근 제한)와는 별개의 경로다 — 아직 프로젝트가
// 없는 시점에 "어디에 둘지"를 고르는 용도이므로, 폴더 이름만 보고 파일 내용은 들여다보지 않는다.

export class DirectoryNotFoundError extends Error {
  constructor(targetPath: string) {
    super(`폴더를 찾을 수 없습니다: ${targetPath}`);
    this.name = "DirectoryNotFoundError";
  }
}

export class DirectoryAccessDeniedError extends Error {
  constructor(targetPath: string) {
    super(`폴더에 접근할 수 없습니다: ${targetPath}`);
    this.name = "DirectoryAccessDeniedError";
  }
}

export interface DirectoryEntry {
  name: string;
  path: string;
}

export interface DirectoryListing {
  path: string;
  parentPath: string | null;
  directories: DirectoryEntry[];
  drives: string[];
}

async function listWindowsDrives(): Promise<string[]> {
  if (process.platform !== "win32") return [];

  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const results = await Promise.all(
    letters.map(async (letter) => {
      const drive = `${letter}:\\`;
      try {
        await fs.stat(drive);
        return drive;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((drive): drive is string => drive !== null);
}

export async function listDirectories(rawPath?: string): Promise<DirectoryListing> {
  const trimmed = rawPath?.trim();
  const targetPath = path.resolve(trimmed || os.homedir());

  let entries;
  try {
    entries = await fs.readdir(targetPath, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") throw new DirectoryNotFoundError(targetPath);
    if (code === "EACCES" || code === "EPERM") throw new DirectoryAccessDeniedError(targetPath);
    throw error;
  }

  const directories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, path: path.join(targetPath, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));

  const parent = path.dirname(targetPath);
  const parentPath = parent !== targetPath ? parent : null;
  const drives = await listWindowsDrives();

  return { path: targetPath, parentPath, directories, drives };
}
