"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ProjectScanCandidate } from "@/types/project";

type ScanState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; baseDir: string; candidates: ProjectScanCandidate[] };

export function ProjectScanDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [scan, setScan] = useState<ScanState>({ status: "loading" });
  const [importingPath, setImportingPath] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    setScan({ status: "loading" });
    setImportError(null);
    try {
      const response = await fetch("/api/bridge/projects/scan");
      const data = await response.json();
      if (!response.ok) {
        setScan({
          status: "error",
          message: typeof data.error === "string" ? data.error : "폴더를 스캔하지 못했습니다.",
        });
        return;
      }
      setScan({ status: "ready", baseDir: data.baseDir, candidates: data.candidates });
    } catch {
      setScan({ status: "error", message: "폴더를 스캔하는 중 오류가 발생했습니다." });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    // 이펙트 내 동기 setState 린트 경고를 피하기 위해 한 틱 미뤄서 스캔을 실행한다.
    const timer = setTimeout(() => void runScan(), 0);
    return () => clearTimeout(timer);
  }, [open, runScan]);

  async function handleImport(rootPath: string) {
    setImportingPath(rootPath);
    setImportError(null);

    try {
      const response = await fetch("/api/bridge/projects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rootPath }),
      });
      const data = await response.json();

      if (!response.ok) {
        setImportError(typeof data.error === "string" ? data.error : "프로젝트를 불러오지 못했습니다.");
        return;
      }

      onOpenChange(false);
      router.push(`/projects/${data.project.id}`);
      router.refresh();
    } catch {
      setImportError("프로젝트를 불러오는 중 오류가 발생했습니다.");
    } finally {
      setImportingPath(null);
    }
  }

  const unregistered = scan.status === "ready" ? scan.candidates.filter((c) => !c.alreadyRegistered) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>기존 프로젝트 폴더 불러오기</DialogTitle>
          <DialogDescription>
            다른 컴퓨터에서 작업한 프로젝트를 git clone/pull로{" "}
            {scan.status === "ready" ? <code className="text-xs">{scan.baseDir}</code> : "기본 폴더"} 안에
            받아두면, 여기서 찾아 등록할 수 있습니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 py-2">
          {scan.status === "loading" && (
            <p className="text-sm text-muted-foreground">폴더를 스캔하는 중...</p>
          )}

          {scan.status === "error" && <p className="text-sm text-destructive">{scan.message}</p>}

          {scan.status === "ready" && unregistered.length === 0 && (
            <p className="text-sm text-muted-foreground">
              새로 등록할 프로젝트 폴더를 찾지 못했습니다. git clone/pull로 받은 폴더가{" "}
              <code className="text-xs">{scan.baseDir}</code> 바로 아래에 있는지 확인해 주세요.
            </p>
          )}

          {scan.status === "ready" && unregistered.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {unregistered.map((candidate) => (
                <li
                  key={candidate.rootPath}
                  className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
                >
                  <div className="flex flex-col overflow-hidden">
                    <span className="truncate text-sm font-medium">{candidate.meta.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{candidate.rootPath}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={importingPath !== null}
                    onClick={() => handleImport(candidate.rootPath)}
                  >
                    {importingPath === candidate.rootPath ? "불러오는 중..." : "불러오기"}
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {importError && <p className="text-sm text-destructive">{importError}</p>}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={scan.status === "loading"}
            onClick={() => void runScan()}
          >
            다시 스캔
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
