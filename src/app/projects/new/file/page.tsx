"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileUpIcon } from "lucide-react";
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
import { importProjectFileSchema, type ProjectExportFile } from "@/lib/validations/project";
import { FolderBrowserDialog } from "@/components/shared/folder-browser-dialog";

type Step = "upload" | "review";

export default function NewProjectFromFilePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ProjectExportFile | null>(null);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [rootPath, setRootPath] = useState("");
  const [browserOpen, setBrowserOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setFileName(file.name);

    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const result = importProjectFileSchema.safeParse({
        ...json.project,
        cards: json.cards,
        connections: json.connections,
      });

      if (!result.success) {
        setError("올바른 ThinkFlow 내보내기 파일이 아닙니다.");
        setFileName(null);
        return;
      }

      setParsed({
        version: 1,
        exportedAt: typeof json.exportedAt === "string" ? json.exportedAt : "",
        project: { name: result.data.name, goal: result.data.goal },
        cards: result.data.cards,
        connections: result.data.connections,
      });
      setName(result.data.name);
      setGoal(result.data.goal);
      setStep("review");
    } catch {
      setError("파일을 읽지 못했습니다. ThinkFlow에서 내보낸 .json 파일인지 확인해 주세요.");
      setFileName(null);
    }
  }

  function handleReset() {
    setStep("upload");
    setFileName(null);
    setParsed(null);
    setName("");
    setGoal("");
    setRootPath("");
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!parsed) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/bridge/projects/import-file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          goal,
          cards: parsed.cards,
          connections: parsed.connections,
          rootPath: rootPath || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "프로젝트 생성에 실패했습니다.");
        return;
      }

      toast.success(
        data.cards?.length > 0
          ? `프로젝트가 생성되었습니다. (카드 ${data.cards.length}개 불러옴)`
          : "프로젝트가 생성되었습니다.",
      );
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
        <CardHeader>
          <CardTitle>파일로 새 프로젝트 등록</CardTitle>
          <CardDescription>
            다른 ThinkFlow 프로젝트에서 &ldquo;파일로 내보내기&rdquo;로 저장한 파일(.json)을 업로드하면,
            그 안의 카드와 연결까지 함께 불러온 새 프로젝트가 만들어집니다.
          </CardDescription>
        </CardHeader>

        {step === "upload" && (
          <CardContent className="flex flex-col gap-3">
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground hover:bg-muted">
              <FileUpIcon className="size-5" />
              파일을 선택하세요 (.json)
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleFileChange}
              />
            </label>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </CardContent>
        )}

        {step === "review" && parsed && (
          <form onSubmit={handleSubmit}>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                &ldquo;{fileName}&rdquo; · 카드 {parsed.cards.length}개 · 연결{" "}
                {parsed.connections.length}개 포함됨
              </p>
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
                    placeholder="이 카드들이 실제로 가리키는 코드 폴더 경로. 비워두면 홈 폴더 아래 ThinkFlowProjects에 새로 생성됩니다"
                    className="flex-1"
                  />
                  <Button type="button" variant="outline" onClick={() => setBrowserOpen(true)}>
                    찾아보기
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  이 파일에는 카드·연결 정보만 들어있고 코드는 포함되지 않습니다. 이미 로컬에
                  있는 프로젝트 폴더를 다시 불러오는 경우, 그 폴더의 절대 경로를 입력해야 같은
                  코드를 가리키게 됩니다. 비워두면 새 프로젝트 폴더가 자동으로 만들어집니다.
                </p>
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button type="button" variant="outline" onClick={handleReset} disabled={submitting}>
                다른 파일 선택
              </Button>
              <Button type="submit" disabled={submitting || name.trim().length === 0}>
                {submitting ? "생성 중..." : "프로젝트 만들기"}
              </Button>
            </CardFooter>
          </form>
        )}

        {step === "upload" && (
          <CardFooter className="justify-end gap-2">
            <Button variant="outline" render={<Link href="/" />} nativeButton={false}>
              취소
            </Button>
          </CardFooter>
        )}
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
