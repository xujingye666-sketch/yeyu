# Disposable, read-only AVD overlay. Run android_background_reply_probe.js --only stream separately.
param(
    [string]$Apk = 'app/build/outputs/apk/release/app-release.apk',
    # An installed-before package whose data the new one has to take over.
    [Parameter(Mandatory = $true)][string]$Previous,
    [switch]$Space
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot/../.."
. "$PSScriptRoot/../qa/android_environment.ps1"
$sdk = Resolve-AndroidSdk -ProjectRoot $root -RequireAdb -RequireEmulator
$adb = Join-Path $sdk platform-tools/adb.exe
$avd = 'yeyu_vc204_api35'
$serial = 'emulator-5574'
$package = 'com.yeyu.app'
function Invoke-TestDevice {
    $value = & $adb -s $serial @args
    if ($LASTEXITCODE) { throw "adb $($args[0]) failed" }
    $value
}
function Invoke-PageCheck([string]$action) {
    node tools/probes/android_tavern_probe.js $script:port $action
    if ($LASTEXITCODE) { throw "WebView failed: $action" }
}
function Start-Page([string]$check = 'ready') {
    Invoke-TestDevice shell am start -S -W -n "$package/com.yeyu.app.MainActivity" | Out-Null
    $script:appPid = (Invoke-TestDevice shell pidof $package).Trim()
    if ($script:appPid -notmatch '^\d+$') { throw 'No app process' }
    $script:port = (Invoke-TestDevice forward tcp:0 "localabstract:webview_devtools_remote_$script:appPid").Trim()
    Start-Sleep -Seconds 2
    Invoke-PageCheck $check
}
Push-Location $root
$owned = $false
try {
    if ((& $adb devices) -match '^emulator-') { throw 'Close the active emulator before running this test' }
    if ($Space) {
        $package += '.spaceprobe'
        $env:JAVA_HOME = Resolve-AndroidJavaHome
        & ./gradlew.bat -I tools/probes/tavern_full.init.gradle :app:assembleDebug
        if ($LASTEXITCODE) { throw 'Cannot build injected debug APK' }
        $Apk = '.tmp/space-probe/outputs/apk/debug/app-debug.apk'
    }
    $Apk = Resolve-Path $Apk
    $process = Start-Process "$sdk/emulator/emulator.exe" -WindowStyle Hidden -PassThru -ArgumentList @(
        '-avd',$avd,'-read-only','-port','5574','-no-snapshot-load','-no-snapshot-save','-no-window','-no-audio','-no-boot-anim'
    )
    $deadline = (Get-Date).AddSeconds(90)
    while ((& $adb -s $serial shell getprop sys.boot_completed 2>$null) -ne '1') {
        if ($process.HasExited -or (Get-Date) -gt $deadline) { throw 'AVD startup failed' }
        Start-Sleep 1
    }
    if ((Invoke-TestDevice emu avd name)[0].Trim() -ne $avd -or $process.HasExited) { throw 'Unexpected AVD' }
    $owned = $true
    if ((Invoke-TestDevice shell pm list packages -u $package) -contains "package:$package") { Invoke-TestDevice uninstall $package }
    Invoke-TestDevice install $Apk
    Invoke-TestDevice reverse tcp:8000 tcp:19876
    Start-Page
    if ($Space) {
        Invoke-PageCheck full
        Invoke-PageCheck seedPayload
        Invoke-TestDevice shell am force-stop $package
        $dir = 'files/library'
        # Remove the valid page-one copy from WAL before corrupting the main database.
        Invoke-TestDevice shell "run-as $package sqlite3 $dir/index.db 'PRAGMA wal_checkpoint(TRUNCATE);'"
        Invoke-TestDevice shell "echo broken | run-as $package dd of=$dir/index.db conv=notrunc"
        $hash = "run-as $package sh -c 'cd $dir && sha256sum index.db data-*'"
        $before = @(Invoke-TestDevice shell $hash)
        if ($before.Count -lt 2) { throw 'Missing corruption fixture' }
        Start-Page corrupt
        if (Compare-Object $before @(Invoke-TestDevice shell $hash)) { throw 'Damaged files were modified' }
        Write-Host 'Damaged database and payload hashes preserved'
        return
    }
    Invoke-PageCheck contract
    Invoke-TestDevice uninstall $package
    Invoke-TestDevice install $Previous
    Start-Page
    Invoke-PageCheck seed
    # WebView batches localStorage writes. Confirm the fixture survives an actual old-process restart.
    Start-Sleep 3
    Start-Page
    Invoke-PageCheck seeded
    Invoke-TestDevice install -r $Apk
    Start-Page
    Invoke-PageCheck verify
    Invoke-PageCheck crash
    Start-Sleep 4
    Invoke-PageCheck verify
    # userdebug emulator only. Confirm an incomplete file exists before killing this exact process.
    Invoke-TestDevice root
    Start-Sleep 2
    Invoke-TestDevice wait-for-device
    $script:port = (Invoke-TestDevice forward tcp:0 "localabstract:webview_devtools_remote_$script:appPid").Trim()
    Invoke-PageCheck kill
    $dir = '/data/data/com.yeyu.app/files/library'
    $deadline = (Get-Date).AddSeconds(10)
    do {
        $sizes = @(Invoke-TestDevice shell ls -l $dir | ForEach-Object {
            if ($_ -match '\s(\d+)\s+\d{4}-.*data-\S+$') { [long]$Matches[1] }
        })
        if ((Get-Date) -gt $deadline) { throw 'No partial upload' }
    } until ($sizes.Count -ge 3 -and ($sizes | Measure-Object -Maximum).Maximum -gt 5MB -and ($sizes | Measure-Object -Maximum).Maximum -lt 400MB)
    Write-Host "Interrupted upload at $(($sizes | Measure-Object -Maximum).Maximum) bytes"
    if ((Invoke-TestDevice shell pidof $package).Trim() -ne $script:appPid) { throw 'Process changed' }
    Invoke-TestDevice shell kill -9 $script:appPid
    Start-Page
    Invoke-PageCheck rollback
    Invoke-PageCheck verify
    Invoke-TestDevice install -r -d $Previous
    Start-Page
    Invoke-PageCheck cleared
} finally {
    if ($owned) { & $adb -s $serial emu kill | Out-Null }
    elseif ($process -and !$process.HasExited) { $process.Kill() }
    Pop-Location
}
