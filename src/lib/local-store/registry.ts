import { promises as fs } from "node:fs";

import { REGISTRY_DIR, REGISTRY_FILE } from "./paths";
import type { ProjectRegistryEntry } from "@/types/project";

async function ensureRegistryFile(): Promise<void> {
  await fs.mkdir(REGISTRY_DIR, { recursive: true });
  try {
    await fs.access(REGISTRY_FILE);
  } catch {
    await fs.writeFile(REGISTRY_FILE, "[]\n", "utf-8");
  }
}

export async function readRegistry(): Promise<ProjectRegistryEntry[]> {
  await ensureRegistryFile();
  const raw = await fs.readFile(REGISTRY_FILE, "utf-8");
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeRegistry(entries: ProjectRegistryEntry[]): Promise<void> {
  await ensureRegistryFile();
  await fs.writeFile(REGISTRY_FILE, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
}

export async function addRegistryEntry(entry: ProjectRegistryEntry): Promise<void> {
  const entries = await readRegistry();
  if (entries.some((e) => e.rootPath === entry.rootPath)) {
    throw new Error("이미 등록된 프로젝트 경로입니다.");
  }
  entries.push(entry);
  await writeRegistry(entries);
}

export async function removeRegistryEntry(id: string): Promise<boolean> {
  const entries = await readRegistry();
  const next = entries.filter((e) => e.id !== id);
  if (next.length === entries.length) return false;
  await writeRegistry(next);
  return true;
}

export async function getRegistryEntry(id: string): Promise<ProjectRegistryEntry | null> {
  const entries = await readRegistry();
  return entries.find((e) => e.id === id) ?? null;
}

export async function updateRegistryEntryRootPath(id: string, rootPath: string): Promise<boolean> {
  const entries = await readRegistry();
  const idx = entries.findIndex((e) => e.id === id);
  if (idx === -1) return false;
  if (entries.some((e, i) => i !== idx && e.rootPath === rootPath)) {
    throw new Error("이미 다른 프로젝트가 등록된 경로입니다.");
  }
  entries[idx] = { ...entries[idx], rootPath };
  await writeRegistry(entries);
  return true;
}
