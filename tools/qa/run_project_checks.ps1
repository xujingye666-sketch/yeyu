param(
    [ValidateSet("Fast", "Release")]
    [string]$Gate = "Release",
    [string[]]$TestScript = @(),
    [string[]]$ChangedPath = @(),
    [string]$BaselineRef = "",
    [string]$SourceCommit = "",
    [ValidateRange(1, 8)]
    [int]$Jobs = 4,
    [switch]$BaseOnly
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$totalTimer = [System.Diagnostics.Stopwatch]::StartNew()
$timings = [System.Collections.Generic.List[object]]::new()
$failure = $null
$qualityOutcome = $null
$releaseIdentity = $null
. (Join-Path $PSScriptRoot "quality_gate_contract.ps1")
. (Join-Path $PSScriptRoot "android_environment.ps1")
$changedSelectors = @($ChangedPath | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$explicitChangedSelectors = @($changedSelectors)
$autoChangedPaths = @()
$selectorActive = $false

function Invoke-Checked {
    param([string]$Label, [scriptblock]$Command)
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    Write-Host "[$Label]"
    & $Command
    $exitCode = $LASTEXITCODE
    $timer.Stop()
    if ($null -ne $exitCode -and $exitCode -ne 0) { throw "$Label failed with exit code $exitCode" }
    $timings.Add([pscustomobject]@{ step = $Label; seconds = [math]::Round($timer.Elapsed.TotalSeconds, 2) })
}

# Independent read-only checks run side by side; every one finishes and reports before a failure stops the gate.
function Invoke-StaticChecks {
    $checks = @(
        @{ Label = "Project and protected boundary checks"; Command = "python tools/qa/check_project.py" },
        @{ Label = "HTML and assets"; Command = "python tools/qa/check_assets.py" },
        @{ Label = "JavaScript syntax"; Command = "node tools/qa/check_syntax.js" },
        @{ Label = "ESLint globals and declarations"; Command = "npm run lint" },
        @{ Label = "TypeScript strict types"; Command = "npm run typecheck" }
    )
    if ($Gate -ne "Fast") { $checks += @{ Label = "HTML checker self-test"; Command = "python tools/qa/check_assets.py --self-test" } }
    # Release tooling stays out of the public tree, and so does this check of what goes public.
    $leakCheck = "tools/release/check_public_leaks.ps1"
    if (Test-Path -LiteralPath (Join-Path $root $leakCheck)) { $checks += @{ Label = "Nothing private goes public"; Command = "pwsh -NoProfile -File $leakCheck" } }
    $results = @($checks | ForEach-Object -ThrottleLimit 6 -Parallel {
        $timer = [System.Diagnostics.Stopwatch]::StartNew()
        Set-Location $using:root
        $program, [string[]]$arguments = $_.Command -split ' '
        $output = & $program @arguments 2>&1 | Out-String
        [pscustomobject]@{ Label = $_.Label; ExitCode = $LASTEXITCODE; Output = $output.Trim(); Seconds = [math]::Round($timer.Elapsed.TotalSeconds, 2) }
    })
    foreach ($check in $checks) {
        $result = $results | Where-Object Label -eq $check.Label
        Write-Host "[$($result.Label)]"
        Write-Host $result.Output
        $timings.Add([pscustomobject]@{ step = $result.Label; seconds = $result.Seconds })
    }
    $failed = @($results | Where-Object ExitCode -ne 0)
    if ($failed.Count) { throw (($failed | ForEach-Object { "$($_.Label) failed with exit code $($_.ExitCode)" }) -join "; ") }
}

$qaReportDir = Join-Path $root ".tmp\qa"
$gateReportTag = if ($Gate -eq "Fast" -and $BaseOnly) { "$Gate-BaseOnly" } else { $Gate }
$testSummaryFile = Join-Path $qaReportDir "last-test-summary-$gateReportTag.json"
$gateReportRelPath = ".tmp/qa/gate-result-$gateReportTag.json"
$gateReportFile = Join-Path $qaReportDir "gate-result-$gateReportTag.json"
$latestGateReportFile = Join-Path $qaReportDir "latest-gate-result.json"
$testSummary = $null
$startRepoState = Get-QualityGateRepoState -Root $root
$repoMutatedDuringRun = $false
if (Test-Path -LiteralPath $testSummaryFile) { Remove-Item -LiteralPath $testSummaryFile -Force }

function Invoke-TestScheduler {
    $arguments = @("tools\tests\run_all.js", "--gate", $Gate, "--jobs", $Jobs, "--summary-out", $testSummaryFile)
    foreach ($changed in $changedSelectors) { $arguments += @("--changed", $changed) }
    foreach ($test in @($TestScript | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })) { $arguments += @("--test", $test) }
    & node @arguments
    if ($LASTEXITCODE -ne 0) { throw "Declared JavaScript regression scheduler failed" }
}

Push-Location $root
try {
    if ($BaseOnly -and $Gate -ne "Fast") { throw "-BaseOnly is supported only with -Gate Fast" }
    if ($BaseOnly -and ($changedSelectors.Count -gt 0)) { throw "-BaseOnly cannot be combined with -ChangedPath" }
    if ($Gate -eq "Fast" -and -not $BaseOnly) {
        $BaselineRef = Resolve-FastBaselineRef -Root $root -BaselineRef $BaselineRef
        $changedSelectors = Resolve-FastChangedPaths -Root $root -BaselineRef $BaselineRef -ExplicitPaths $changedSelectors
        $autoChangedPaths = @($changedSelectors | Where-Object { $explicitChangedSelectors -notcontains $_ })
    }
    $selectorActive = $changedSelectors.Count -gt 0
    if ($Gate -ne "Fast" -and $selectorActive) { throw "-ChangedPath is supported only with -Gate Fast; Release must run the complete declared regression set" }
    if ($Gate -eq "Release") {
        Invoke-Checked "Release source identity" { $script:releaseIdentity = Resolve-ReleaseIdentity -Root $root -SourceCommit $SourceCommit }
    }
    if (-not (Test-Path (Join-Path $root "node_modules\eslint\bin\eslint.js"))) {
        throw "ESLint dependencies are missing. Run npm ci in the project root first; the gate does not install dependencies."
    }
    Invoke-StaticChecks
    Invoke-Checked "Browser test runtime readiness" {
        & node -e "require('./tools/tests/source').loadPlaywright().chromium.launch().then(browser => browser.close(), error => { console.error(error); process.exit(1); })"
    }
    Invoke-Checked "Packaged web assets" {
        & node tools/packaging/build_web_assets.js --out .tmp/test-web-assets
        # Browser tests run against what the APK ships rather than the source tree.
        $env:YEYU_TEST_ASSETS = Join-Path $root ".tmp/test-web-assets"
    }
    Invoke-Checked "Declared JavaScript regressions" { Invoke-TestScheduler }
    if ($Gate -eq "Release") {
        $env:JAVA_HOME = Resolve-AndroidJavaHome
        $env:ANDROID_SDK_ROOT = Resolve-AndroidSdk -ProjectRoot $root -RequirePlatform35
        $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT
        Invoke-Checked "Gradle Lint and Debug" { .\gradlew.bat :app:lintDebug :app:assembleDebug --daemon --configuration-cache }
        Invoke-Checked "Original-signed Release" { .\gradlew.bat :app:assembleRelease --daemon --configuration-cache }
        Invoke-Checked "APK identity, signature, assets, icons, and native capabilities" { & (Join-Path $PSScriptRoot "verify_apk.ps1") -Apk "app\build\outputs\apk\release\app-release.apk" -SourceRef ([string]$releaseIdentity.sourceCommit) }
    }
} catch {
    $failure = $_.Exception.Message
} finally {
    Pop-Location
    $totalTimer.Stop()
    if (Test-Path -LiteralPath $testSummaryFile) {
        try { $testSummary = Get-Content -Raw -Encoding UTF8 -LiteralPath $testSummaryFile | ConvertFrom-Json } catch { $testSummary = $null }
    } elseif ($Gate -eq "Fast" -and $changedSelectors.Count -gt 0) {
        try {
            $listArgs = @("tools\tests\run_all.js", "--gate", "Fast", "--list", "--summary-out", $testSummaryFile)
            foreach ($changed in $changedSelectors) { $listArgs += @("--changed", $changed) }
            & node @listArgs *> $null
            if (Test-Path -LiteralPath $testSummaryFile) {
                $testSummary = Get-Content -Raw -Encoding UTF8 -LiteralPath $testSummaryFile | ConvertFrom-Json
            }
        } catch { $testSummary = $null }
    }
    $triggeredProbes = if ($testSummary -and $testSummary.triggeredProbes) { @($testSummary.triggeredProbes) } else { @() }
    $testCounts = if ($testSummary -and $testSummary.kind -eq "yeyu-test-summary" -and $null -ne $testSummary.selected) {
        [pscustomobject][ordered]@{
            selected = [int]$testSummary.selected
            passed = [int]$testSummary.passed
            failed = [int]$testSummary.failed
            stableFailed = [int]$testSummary.stableFailed
            flakyFailed = [int]$testSummary.flakyFailed
        }
    } else { $null }
    $repoState = Get-QualityGateRepoState -Root $root
    if (-not $startRepoState.gitStatusOk -or -not $repoState.gitStatusOk) {
        if ([string]::IsNullOrWhiteSpace($failure)) {
            $failure = "Unable to verify Git repository state during gate run"
        }
    } elseif ($startRepoState.headCommit -ne $repoState.headCommit -or $startRepoState.dirtyFingerprint -ne $repoState.dirtyFingerprint) {
        $repoMutatedDuringRun = $true
        if ([string]::IsNullOrWhiteSpace($failure)) {
            $failure = "Git repository state changed during gate run (start=$($startRepoState.shortCommit)/dirty:$($startRepoState.dirtyCount), end=$($repoState.shortCommit)/dirty:$($repoState.dirtyCount))"
        }
    }
    $qualityOutcome = Get-QualityGateOutcome -Gate $Gate -Failure $failure -TriggeredProbes $triggeredProbes -TestCounts $testCounts -RepoState $repoState -ReportPath $gateReportRelPath -RepoMutatedDuringRun $repoMutatedDuringRun
    $summaryObject = [ordered]@{}
    foreach ($property in $qualityOutcome.PSObject.Properties) { $summaryObject[$property.Name] = $property.Value }
    $summaryObject.startHeadCommit = [string]$startRepoState.headCommit
    $summaryObject.dirtySample = @($repoState.dirtySample)
    $summaryObject.selectorActive = $selectorActive
    $summaryObject.baseOnly = [bool]$BaseOnly
    $summaryObject.baselineRef = if ($Gate -eq "Fast") { $BaselineRef } else { "" }
    $summaryObject.autoChangedPaths = @($autoChangedPaths)
    $summaryObject.selectedChangedPaths = @($changedSelectors)
    $summaryObject.flakyTests = if ($testSummary -and $testSummary.flakyTests) { @($testSummary.flakyTests) } else { @() }
    $summaryObject.stableFailedTests = if ($testSummary -and $testSummary.stableFailedTests) { @($testSummary.stableFailedTests) } else { @() }
    $summaryObject.releaseIdentity = $releaseIdentity
    $summaryObject.steps = @($timings)
    $summaryObject.totalSeconds = [math]::Round($totalTimer.Elapsed.TotalSeconds, 2)
    New-Item -ItemType Directory -Force -Path $qaReportDir | Out-Null
    $summaryPretty = $summaryObject | ConvertTo-Json -Depth 6
    Set-Content -LiteralPath $gateReportFile -Value $summaryPretty -Encoding UTF8
    Set-Content -LiteralPath $latestGateReportFile -Value $summaryPretty -Encoding UTF8
    $summary = $summaryObject | ConvertTo-Json -Depth 6 -Compress
    Write-Host "QUALITY_GATE_SUMMARY_JSON=$summary"
}
Write-QualityGateConclusion -Outcome $qualityOutcome
exit (Get-QualityGateExitCode -Outcome $qualityOutcome)
