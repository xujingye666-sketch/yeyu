param(
    [Parameter(Mandatory = $true)]
    [string]$Apk,
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string]$SourceRef
)

# Rebuilds the web assets from the exact Git commit and requires the APK's assets/ to match them byte for byte,
# in both directions. Commits that predate the build compare against their src/main/assets directly.
# Works on Debug and Release APKs; verify_apk.ps1 runs it as part of the release identity checks.
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$apkPath = (Resolve-Path $Apk).Path
$work = Join-Path ([System.IO.Path]::GetTempPath()) "yeyu-web-assets-$PID"

function Get-ByteHash {
    param([byte[]]$Bytes)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { return [System.BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace("-", "") } finally { $sha.Dispose() }
}

function Read-EntryBytes {
    param($Entry)
    $stream = $Entry.Open()
    try {
        $memory = New-Object System.IO.MemoryStream
        $stream.CopyTo($memory)
        return , $memory.ToArray()
    } finally {
        $stream.Dispose()
    }
}

try {
    $resolved = (& git -C $root rev-parse --verify "$SourceRef^{commit}" 2>$null)
    if ($LASTEXITCODE -ne 0 -or ([string]$resolved).Trim().ToLowerInvariant() -ne $SourceRef.ToLowerInvariant()) {
        throw "Unable to resolve exact source commit: $SourceRef"
    }
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    $archive = Join-Path $work "source.zip"
    & git -C $root archive --format=zip --output=$archive $SourceRef
    if ($LASTEXITCODE -ne 0) { throw "Unable to archive source ref: $SourceRef" }
    $tree = Join-Path $work "tree"
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($archive, $tree)

    $builder = Join-Path $tree "tools\packaging\build_web_assets.js"
    if (Test-Path -LiteralPath $builder -PathType Leaf) {
        $lock = Get-Content -Raw -Encoding UTF8 (Join-Path $tree "package-lock.json") | ConvertFrom-Json -AsHashtable
        $pinned = $lock.packages["node_modules/esbuild"].version
        $installedManifest = Join-Path $root "node_modules\esbuild\package.json"
        if (-not (Test-Path -LiteralPath $installedManifest)) { throw "esbuild is not installed. Run npm ci in the project root first." }
        $installed = (Get-Content -Raw -Encoding UTF8 $installedManifest | ConvertFrom-Json).version
        if ($pinned -ne $installed) { throw "esbuild $installed is installed but $SourceRef pins $pinned. Check out that commit and run npm ci." }
        New-Item -ItemType Junction -Path (Join-Path $tree "node_modules") -Target (Join-Path $root "node_modules") | Out-Null
        $expectedRoot = Join-Path $work "web"
        & node $builder --source (Join-Path $tree "app\src\main\assets") --out $expectedRoot
        if ($LASTEXITCODE -ne 0) { throw "Web asset rebuild from $SourceRef failed" }
        $basis = "rebuilt web assets"
    } else {
        $expectedRoot = Join-Path $tree "app\src\main\assets"
        $basis = "source assets (commit predates the web asset build)"
    }

    # Ordinal maps: asset paths are case-sensitive in the APK, unlike PowerShell's default hashtable.
    $expected = [System.Collections.Generic.Dictionary[string, string]]::new([System.StringComparer]::Ordinal)
    foreach ($file in Get-ChildItem -LiteralPath $expectedRoot -Recurse -File) {
        $expected[$file.FullName.Substring($expectedRoot.Length + 1).Replace('\', '/')] = $file.FullName
    }
    $zip = [System.IO.Compression.ZipFile]::OpenRead($apkPath)
    try {
        $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
        foreach ($entry in $zip.Entries | Where-Object { $_.FullName.StartsWith("assets/") -and -not $_.FullName.EndsWith("/") }) {
            $relative = $entry.FullName.Substring("assets/".Length)
            if (-not $expected.ContainsKey($relative)) { throw "APK contains an asset absent from the $basis of ${SourceRef}: $relative" }
            $apkBytes = Read-EntryBytes $entry
            $sourceBytes = [System.IO.File]::ReadAllBytes($expected[$relative])
            if ($apkBytes.Length -ne $sourceBytes.Length -or (Get-ByteHash $apkBytes) -ne (Get-ByteHash $sourceBytes)) {
                throw "APK asset differs from the $basis of ${SourceRef}: $relative"
            }
            if (-not $seen.Add($relative)) { throw "APK contains a duplicate asset entry: $relative" }
        }
        $missing = @($expected.Keys | Where-Object { -not $seen.Contains($_) } | Sort-Object)
        if ($missing.Count) { throw "APK is missing assets from the $basis of ${SourceRef}: $($missing -join ', ')" }
    } finally {
        $zip.Dispose()
    }
    Write-Host "APK assets match the $basis of $SourceRef byte for byte ($($expected.Count) files)"
} finally {
    if (Test-Path -LiteralPath $work) {
        $junction = Join-Path $work "tree\node_modules"
        if (Test-Path -LiteralPath $junction) { (Get-Item -LiteralPath $junction).Delete() }
        Remove-Item -LiteralPath $work -Recurse -Force
    }
}
