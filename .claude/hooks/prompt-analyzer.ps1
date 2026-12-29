# UserPromptSubmit 훅: 사용자 프롬프트를 분석 전 .claude/reports/latest-requirements.md에
# ThinkFlow 요구사항 템플릿으로 기록하도록 Claude에게 지시(additionalContext)하고,
# 직전 리포트 내용은 훅이 직접 파일에서 읽어 "이전 요청" 섹션으로 그대로 주입한다.
# (Claude의 기억이 아니라 파일 기반 — compact 등으로 유실되지 않게 하기 위함)

$ErrorActionPreference = "Stop"

# Windows PowerShell 5.1은 콘솔 코드페이지(예: CP949)를 기본으로 쓰므로,
# [Console]::In / [Console]::Out을 그대로 쓰면 한글이 깨진다(mojibake).
# 리다이렉트된 stdin/stdout을 UTF-8 바이트로 직접 읽고 쓴다 (Console.InputEncoding 설정은
# 리다이렉트 상황에서 예외를 던질 수 있어 피한다).
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Read-StdinUtf8 {
    $reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Write-HookOutput($context) {
    $result = @{
        hookSpecificOutput = @{
            hookEventName     = "UserPromptSubmit"
            additionalContext = $context
        }
    }
    $json = $result | ConvertTo-Json -Depth 10 -Compress
    $writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8NoBom)
    try { $writer.Write($json); $writer.Flush() } finally { $writer.Dispose() }
}

try {
    $rawInput = Read-StdinUtf8
    $data = $rawInput | ConvertFrom-Json

    $projectDir = $env:CLAUDE_PROJECT_DIR
    if (-not $projectDir) { $projectDir = $data.cwd }
    $sessionId = $data.session_id
    if (-not $sessionId) { $sessionId = "unknown-session" }

    $reportsDir = Join-Path $projectDir ".claude\reports"
    $historyDir = Join-Path $reportsDir "history"
    $latestPath = Join-Path $reportsDir "latest-requirements.md"

    New-Item -ItemType Directory -Force -Path $reportsDir | Out-Null
    New-Item -ItemType Directory -Force -Path $historyDir | Out-Null

    $now = Get-Date
    $nowStr = $now.ToString("yyyy-MM-dd HH:mm:ss")
    $stamp = $now.ToString("yyyyMMdd-HHmmss")

    # 직전 리포트를 history로 보관하고 내용을 확보 (Claude가 덮어쓰기 전에 훅이 선점)
    $previousContent = $null
    if (Test-Path $latestPath) {
        $previousContent = Get-Content -Raw -Encoding UTF8 -Path $latestPath
        $archivePath = Join-Path $historyDir "$stamp-$sessionId.md"
        Copy-Item -Path $latestPath -Destination $archivePath -Force
    }

    # additionalContext 10,000자 제한을 고려해 이전 내용은 최대 4000자로 자른다
    $maxPrevChars = 4000
    if ($previousContent -and $previousContent.Length -gt $maxPrevChars) {
        $previousContent = "[...앞부분 생략 (길이 제한)]`n" + $previousContent.Substring($previousContent.Length - $maxPrevChars)
    }

    if ($previousContent) {
        $previousSection = "다음은 직전 latest-requirements.md 전체 내용이다 (파일에서 그대로 읽어온 것이며, 네 기억이 아니다 — 이 내용을 근거로 판단할 것):`n---`n$previousContent`n---"
    }
    else {
        $previousSection = "직전 리포트 없음 (이 작업공간에서의 첫 요청이거나 기록이 초기화됨)."
    }

    $instruction = @"
[prompt-analyzer 훅]
이번 사용자 프롬프트를 실제로 처리하기 전에, 아래 템플릿 그대로 .claude/reports/latest-requirements.md 를
Write 도구로 작성(덮어쓰기)하라. 이는 본 작업 착수 전 선행 단계이며 생략하지 않는다.

--- 템플릿 시작 ---
# 요구사항 분석 — $nowStr

## 원본 프롬프트
> (사용자 프롬프트 원문을 그대로 인용)

## 사용자 요구사항
- 조건: (명시적으로 지켜야 할 제약 — 기술스택, 범위, 하지 말아야 할 것)
- 맥락: (이 요청을 하는 이유로 추정되는 배경 — 직전 작업/현재 단계와의 관계)
- 확인 필요 (놓친 것): (요청에 없지만 임의로 단정하면 안 되는 지점. 추측해서 채우지 말고
  "확인 필요"로만 표시할 것 — 근거 없는 추론을 사실처럼 쓰지 않는다)

### 1-1. (하위 요구사항, 있는 경우만 — 없으면 이 절 자체를 생략)
- 세부 조건:
- 세부 맥락:

(하위 요구사항이 여러 개면 1-2, 1-3 ... 으로 반복. 단순 요청이면 전부 생략 가능)

## 이전 요청과의 관계
$previousSection
- 관계: [신규 작업 / 직전 작업 연속 / 직전 작업 수정·보완] 중 하나로 판단해 표시
--- 템플릿 끝 ---

세션: $sessionId
"@

    Write-HookOutput $instruction
    exit 0
}
catch {
    # 훅 오류로 사용자 프롬프트 자체를 막지 않는다 (fail-open) — 대신 stderr로만 남긴다
    $errWriter = New-Object System.IO.StreamWriter([Console]::OpenStandardError(), $utf8NoBom)
    try { $errWriter.WriteLine("prompt-analyzer hook error: $_") } finally { $errWriter.Dispose() }
    exit 0
}
