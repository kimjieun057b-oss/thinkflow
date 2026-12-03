"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FolderBrowserDialog } from "@/components/shared/folder-browser-dialog";

export default function NewProjectPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [rootPath, setRootPath] = useState("");
  const [browserOpen, setBrowserOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/bridge/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, goal, rootPath: rootPath || undefined }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "프로젝트 생성에 실패했습니다.");
        return;
      }

      toast.success("프로젝트가 생성되었습니다.");
      router.push(`/projects/${data.project.id}`);
    } catch {
      setError("프로젝트 생성 중 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-10">
      <Card>
        <form onSubmit={handleSubmit}>
          <CardHeader>
            <CardTitle>새 프로젝트</CardTitle>
            <CardDescription>
              프로젝트 데이터는 로컬 폴더에 Markdown/JSON으로 저장됩니다.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">프로젝트명</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="프로젝트 이름을 작성해주세요."
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="goal">목표</Label>
              <Textarea
                id="goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="이 프로젝트로 해결하려는 문제나 목표를 적어 주세요."
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rootPath">로컬 경로 (선택)</Label>
              <div className="flex gap-1.5">
                <Input
                  id="rootPath"
                  value={rootPath}
                  onChange={(e) => setRootPath(e.target.value)}
                  placeholder="비워두면 홈 폴더 아래 ThinkFlowProjects에 생성됩니다"
                  className="flex-1"
                />
                <Button type="button" variant="outline" onClick={() => setBrowserOpen(true)}>
                  찾아보기
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                이미 코드가 있는 폴더를 연결하려면 그 폴더의 절대 경로를 입력하세요. 비워두면
                새 프로젝트 폴더가 자동으로 만들어집니다.
              </p>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button variant="outline" render={<Link href="/" />} nativeButton={false}>
              취소
            </Button>
            <Button type="submit" disabled={submitting || name.trim().length === 0}>
              {submitting ? "생성 중..." : "프로젝트 생성"}
            </Button>
          </CardFooter>
        </form>
      </Card>
      <FolderBrowserDialog
        open={browserOpen}
        onOpenChange={setBrowserOpen}
        initialPath={rootPath}
        onSelect={setRootPath}
      />
    </div>
  );
}
