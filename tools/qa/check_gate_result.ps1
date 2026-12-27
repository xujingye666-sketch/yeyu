param(
    [ValidateSet("Fast", "Release")]
    [string]$Gate = "Fast",
    [string]$Commit = "HEAD",
    [string]$ReportPath = "",
    [switch]$BaseOnly,
    [switch]$AllowDirty
)

# Verifies the persisted gate report for a given commit and gate regardless of how stdout was piped.
$ErrorActionPreference = "Stop"
if ($BaseOnly -and $Gate -ne "Fast") {
    Write-Host "GATE_VERIFY=FAILED | reason=-BaseOnly is supported only with -Gate Fast"
    exit 1
}
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$reportTag = if ($Gate -eq "Fast" -and $BaseOnly) { "$Gate-BaseOnly" } else { $Gate }
$reportFile = if ($ReportPath) {
    if ([System.IO.Path]::IsPathRooted($ReportPath)) { $ReportPath } else { Join-Path $root $ReportPath }
} else {
    Join-Path $root ".tmp\qa\gate-result-$reportTag.json"
}

$expectedCommit = ([string](& git -C $root rev-parse --verify "$Commit^{commit}" 2>$null)).Trim().ToLowerInvariant()
if ($LASTEXITCODE -ne 0 -or -not $expectedCommit) {
    Write-Host "GATE_VERIFY=FAILED | reason=cannot resolve commit '$Commit'"
    exit 1
}
if (-not (Test-Path -LiteralPath $reportFile -PathType Leaf)) {
    Write-Host "GATE_VERIFY=FAILED | gate=$Gate | commit=$($expectedCommit.Substring(0,8)) | reason=report not found ($reportFile)"
    exit 1
}

$report = Get-Content -Raw -Encoding UTF8 -LiteralPath $reportFile | ConvertFrom-Json
$problems = [System.Collections.Generic.List[string]]::new()
if ($report.gate -ne $Gate) { $problems.Add("gate mismatch: expected $Gate, got $($report.gate)") }
$reportBaseOnly = [bool]$report.baseOnly
if ($BaseOnly -and -not $reportBaseOnly) { $problems.Add("expected -BaseOnly report, got full gate report") }
if (-not $BaseOnly -and $reportBaseOnly) { $problems.Add("report was produced with -BaseOnly and does not cover full Fast selection") }
if ($null -ne $report.gitStatusOk -and -not [bool]$report.gitStatusOk) {
    $problems.Add("git repository state could not be verified during gate run")
}
if ([bool]$report.repoMutatedDuringRun) {
    $problems.Add("git repository state changed while the gate was running")
}
if (([string]$report.headCommit).ToLowerInvariant() -ne $expectedCommit) {
    $actualShort = if ($report.headCommit) { ([string]$report.headCommit).Substring(0, [math]::Min(8, ([string]$report.headCommit).Length)) } else { "none" }
    $problems.Add("commit mismatch: expected $($expectedCommit.Substring(0,8)), report recorded $actualShort")
}
if ($report.startHeadCommit -and ([string]$report.startHeadCommit).ToLowerInvariant() -ne $expectedCommit) {
    $startShort = ([string]$report.startHeadCommit).Substring(0, [math]::Min(8, ([string]$report.startHeadCommit).Length))
    $problems.Add("start commit mismatch: expected $($expectedCommit.Substring(0,8)), gate started on $startShort")
}
if (-not $AllowDirty -and -not $report.workingTreeClean) {
    $problems.Add("working tree was dirty during gate run ($($report.dirtyCount) entries)")
}
if (-not $report.checksPassed -or -not $report.validGatePass -or [int]$report.exitCode -ne 0) {
    $problems.Add("gate did not pass: $($report.failure)")
}

$pending = @($report.pendingProbes | Where-Object { $_ })
$pendingIds = @($pending | ForEach-Object { [string]$_.id })
$status = if ($problems.Count -eq 0) { "PASSED" } else { "FAILED" }
Write-Host "GATE_VERIFY=$status | gate=$reportTag | commit=$($expectedCommit.Substring(0,8)) | clean=$($report.workingTreeClean) | pendingProbes=$(if ($pendingIds.Count) { $pendingIds -join ',' } else { 'none' })"
if ($pending.Count -gt 0) {
    Write-Host "Pending probes: $(($pending | ForEach-Object { "$($_.id) ($($_.entry))" }) -join '; ')"
}
if ($report.flakyTests -and @($report.flakyTests).Count -gt 0) {
    Write-Host "Flaky tests: $((@($report.flakyTests) | ForEach-Object { "$($_.id) ($($_.failureRate))" }) -join '; ')"
}
if ($problems.Count -gt 0) {
    foreach ($p in $problems) { Write-Host "  - $p" }
    exit 1
}
exit 0
