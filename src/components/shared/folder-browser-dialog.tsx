"use client";

import { useEffect, useState } from "react";
import { ArrowUpIcon, FolderIcon, HardDriveIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

interface DirectoryListing {
  path: string;
  parentPath: string | null;
  directories: { name: string; path: string }[];
  drives: string[];
}

/** 로컬 경로 입력란 옆 "찾아보기" 버튼에서 여는, 서버 파일 시스템 폴더 탐색 다이얼로그. */
export function FolderBrowserDialog({
  open,
  onOpenChange,
  initialPath,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPath?: string;
  onSelect: (path: string) => void;
}) {
  const [currentPath, setCurrentPath] = useState<string | undefined>(undefined);
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 다이얼로그가 열리는 순간(닫힘→열림 전환)에만, 입력란에 이미 적혀 있는 경로에서부터
  // 시작한다 — 렌더링 중 상태를 조정하는 패턴이라 useEffect를 쓰지 않는다.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setCurrentPath(initialPath?.trim() || undefined);
  }

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const query = currentPath ? `?path=${encodeURIComponent(currentPath)}` : "";
        const response = await fetch(`/api/bridge/fs/browse${query}`);
        const data = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok) {
          setError(
            data && typeof data.error === "string" ? data.error : "폴더를 읽지 못했습니다.",
          );
          return;
        }
        setListing(data as DirectoryListing);
      } catch {
        if (!cancelled) setError("폴더를 읽는 중 오류가 발생했습니다.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, currentPath]);

  function handleConfirm() {
    if (!listing) return;
    onSelect(listing.path);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>폴더 선택</DialogTitle>
          <DialogDescription>
            연결할 로컬 폴더를 찾아 선택하세요. 하위 폴더를 눌러 들어가고, 원하는 폴더에서
            &quot;이 폴더 선택&quot;을 누르면 됩니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => listing?.parentPath && setCurrentPath(listing.parentPath)}
              disabled={!listing?.parentPath}
              aria-label="상위 폴더로"
            >
              <ArrowUpIcon />
            </Button>
            <p className="flex-1 break-all rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs text-foreground">
              {listing?.path ?? "불러오는 중..."}
            </p>
          </div>

          {listing && listing.drives.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {listing.drives.map((drive) => (
                <Button
                  key={drive}
                  type="button"
                  variant={listing.path.toUpperCase().startsWith(drive.toUpperCase()) ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setCurrentPath(drive)}
                >
                  <HardDriveIcon />
                  {drive}
                </Button>
              ))}
            </div>
          )}

          <ScrollArea className="h-72 rounded-lg border border-border">
            {loading && <p className="p-3 text-sm text-muted-foreground">불러오는 중...</p>}
            {!loading && error && <p className="p-3 text-sm text-destructive">{error}</p>}
            {!loading && !error && listing && listing.directories.length === 0 && (
              <p className="p-3 text-sm text-muted-foreground">하위 폴더가 없습니다.</p>
            )}
            {!loading && !error && listing && listing.directories.length > 0 && (
              <div className="flex flex-col divide-y divide-border">
                {listing.directories.map((dir) => (
                  <button
                    key={dir.path}
                    type="button"
                    onClick={() => setCurrentPath(dir.path)}
                    className="flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted/50"
                  >
                    <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="break-all">{dir.name}</span>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            취소
          </Button>
          <Button type="button" onClick={handleConfirm} disabled={!listing || loading}>
            이 폴더 선택
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
