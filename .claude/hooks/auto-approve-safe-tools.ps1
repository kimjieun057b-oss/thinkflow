# PermissionRequest 훅: Edit/Write/MultiEdit 호출 중, 대상 파일이 프로젝트 루트 안에 있을 때만 자동 승인.
# settings.json의 matcher를 "Edit|Write|MultiEdit"로 좁혀서 이 훅 자체가 다른 도구(Bash 등)에는
# 아예 호출되지 않게 했고, 스크립트 내부에서 경로까지 한 번 더 확인한다 (defaults-in-depth).
# bypassPermissions는 프로젝트 공유 settings.json에서 적용되지 않아(전역 설정에서만 동작) 쓰지 않기로
# 했으므로, VS Code 확장의 Edit/Write 팝업 문제는 이 훅만으로 해결한다.

$ErrorActionPreference = "Stop"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Read-StdinUtf8 {
    $reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Write-AllowDecision {
    $result = @{
        hookSpecificOutput = @{
            hookEventName = "PermissionRequest"
            decision      = @{ behavior = "allow" }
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
    $projectFull = [System.IO.Path]::GetFullPath($projectDir)

    $toolName = $data.tool_name
    $isEditOrWrite = ($toolName -eq "Edit") -or ($toolName -eq "Write") -or ($toolName -eq "MultiEdit")

    $filePath = $null
    if ($isEditOrWrite -and $data.tool_input -and $data.tool_input.file_path) {
        $filePath = $data.tool_input.file_path
    }

    if ($filePath) {
        $targetFull = [System.IO.Path]::GetFullPath($filePath)
        if ($targetFull.StartsWith($projectFull, [System.StringComparison]::OrdinalIgnoreCase)) {
            Write-AllowDecision
            exit 0
        }
    }

    # 조건에 맞지 않으면 아무 것도 출력하지 않는다 — 기본 권한 흐름(ask)으로 그대로 넘어간다.
    # (프로젝트 밖 경로, Edit/Write가 아닌 도구, file_path를 못 찾은 경우 등은 여기로 떨어짐)
    exit 0
}
catch {
    $errWriter = New-Object System.IO.StreamWriter([Console]::OpenStandardError(), $utf8NoBom)
    try { $errWriter.WriteLine("auto-approve-safe-tools hook error: $_") } finally { $errWriter.Dispose() }
    exit 0
}
