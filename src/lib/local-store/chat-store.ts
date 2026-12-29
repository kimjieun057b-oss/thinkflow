import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { resolveChatFile } from "./paths";
import { getRegistryEntry } from "./registry";
import type { ChatEntry } from "@/types/chat";
import type { CardStatus } from "@/types/project";

function now(): string {
  return new Date().toISOString();
}

async function readEntries(rootPath: string): Promise<ChatEntry[]> {
  const file = resolveChatFile(rootPath);
  try {
    const raw = await fs.readFile(file, "utf-8");
    return JSON.parse(raw) as ChatEntry[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function writeEntries(rootPath: string, entries: ChatEntry[]): Promise<void> {
  const file = resolveChatFile(rootPath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
}

export async function getChatEntries(projectId: string): Promise<ChatEntry[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const entries = await readEntries(entry.rootPath);
  return [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addNote(projectId: string, text: string): Promise<ChatEntry | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const note: ChatEntry = { id: randomUUID(), type: "note", createdAt: now(), text };
  const entries = await readEntries(entry.rootPath);
  entries.push(note);
  await writeEntries(entry.rootPath, entries);
  return note;
}

export async function addCardCitation(
  projectId: string,
  input: {
    cardId: string;
    cardSnapshot: { title: string; status: CardStatus; description: string; progress: number };
    note: string | null;
  },
): Promise<ChatEntry | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const citation: ChatEntry = {
    id: randomUUID(),
    type: "card_citation",
    createdAt: now(),
    cardId: input.cardId,
    cardSnapshot: input.cardSnapshot,
    note: input.note,
  };

  const entries = await readEntries(entry.rootPath);
  entries.push(citation);
  await writeEntries(entry.rootPath, entries);
  return citation;
}
