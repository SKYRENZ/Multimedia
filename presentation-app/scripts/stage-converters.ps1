# Reproducible Offline Converter Staging Script (Windows x64)
# Downloads official LibreOffice (MPL-2.0) and Poppler (GPL-2.0+) distributions,
# verifies SHA-256 checksums, and stages them into resources/converters/win
# for packaging with electron-builder.
#
# Supports persistent CI caching and local converter reuse:
# - Reuses existing valid Windows x64 converter installations without downloading.
# - Independently detects and recovers corrupted or incompatible installations.

param(
    [switch]$Force,
    [switch]$VerifyOnly
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$ConvertersDir = Join-Path $RootDir "resources\converters\win"
$LibreOfficeDir = Join-Path $ConvertersDir "libreoffice"
$PopplerDir = Join-Path $ConvertersDir "poppler"
$TempDir = Join-Path $env:TEMP "stagepresenter-converters-staging"

$LoVersion = "25.8.7"
$LoMsiName = "LibreOffice_${LoVersion}_Win_x86-64.msi"
$LoBaseUrl = "https://download.documentfoundation.org/libreoffice/stable/${LoVersion}/win/x86_64"
$LoMsiUrl = "${LoBaseUrl}/${LoMsiName}"
$LoShaUrl = "${LoMsiUrl}.sha256"
$LoVersionFile = Join-Path $LibreOfficeDir ".selah-version"

$PopplerVersion = "24.08.0-0"
$PopplerZipName = "Release-${PopplerVersion}.zip"
$PopplerUrl = "https://github.com/oschwartz10612/poppler-windows/releases/download/v${PopplerVersion}/${PopplerZipName}"
$PopplerVersionFile = Join-Path $PopplerDir ".selah-version"

$SofficeExe = Join-Path $LibreOfficeDir "program\soffice.exe"
$SofficeBin = Join-Path $LibreOfficeDir "program\soffice.bin"
$PdftoppmExe = Join-Path $PopplerDir "Library\bin\pdftoppm.exe"
$PdfinfoExe = Join-Path $PopplerDir "Library\bin\pdfinfo.exe"

function Remove-DirectoryWithRetry {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return }
    for ($i = 1; $i -le 5; $i++) {
        try {
            Remove-Item -Recurse -Force $Path -ErrorAction Stop
            return
        } catch {
            if ($i -eq 5) { throw }
            Write-Host "Retry $i/5 removing $Path : $($_.Exception.Message)"
            Start-Sleep -Seconds 2
        }
    }
}

function Test-WindowsPeX64Binary {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return $false }
    $info = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
    if (-not $info -or $info.Length -lt 512) { return $false }
    try {
        $fs = [System.IO.File]::OpenRead($Path)
        try {
            $br = New-Object System.IO.BinaryReader($fs)
            if ($br.ReadUInt16() -ne 0x5A4D) { return $false } # 'MZ'
            $fs.Position = 0x3C
            $peOffset = $br.ReadInt32()
            if ($peOffset -lt 0 -or ($peOffset + 6) -gt $fs.Length) { return $false }
            $fs.Position = $peOffset
            if ($br.ReadUInt32() -ne 0x00004550) { return $false } # 'PE\0\0'
            $machine = $br.ReadUInt16()
            return ($machine -eq 0x8664) # IMAGE_FILE_MACHINE_AMD64 (x64)
        } finally {
            $fs.Dispose()
        }
    } catch {
        return $false
    }
}

function Test-LibreOfficeInstallation {
    if (-not (Test-Path $SofficeExe)) {
        return @{ Valid = $false; Reason = "Missing program\soffice.exe" }
    }
    if (-not (Test-Path $SofficeBin)) {
        return @{ Valid = $false; Reason = "Missing program\soffice.bin" }
    }
    if (-not (Test-WindowsPeX64Binary -Path $SofficeExe)) {
        return @{ Valid = $false; Reason = "program\soffice.exe is invalid or not a Windows x64 PE executable" }
    }
    if (Test-Path $LoVersionFile) {
        $recorded = (Get-Content -LiteralPath $LoVersionFile -Raw -ErrorAction SilentlyContinue).Trim()
        if ($recorded -ne $LoVersion) {
            return @{ Valid = $false; Reason = "Version mismatch (found '$recorded', expected '$LoVersion')" }
        }
    }
    return @{ Valid = $true; Reason = "" }
}

function Test-PopplerInstallation {
    if (-not (Test-Path $PdftoppmExe)) {
        return @{ Valid = $false; Reason = "Missing Library\bin\pdftoppm.exe" }
    }
    if (-not (Test-Path $PdfinfoExe)) {
        return @{ Valid = $false; Reason = "Missing Library\bin\pdfinfo.exe" }
    }
    if (-not (Test-WindowsPeX64Binary -Path $PdftoppmExe)) {
        return @{ Valid = $false; Reason = "Library\bin\pdftoppm.exe is invalid or not a Windows x64 PE executable" }
    }
    if (Test-Path $PopplerVersionFile) {
        $recorded = (Get-Content -LiteralPath $PopplerVersionFile -Raw -ErrorAction SilentlyContinue).Trim()
        if ($recorded -ne $PopplerVersion) {
            return @{ Valid = $false; Reason = "Version mismatch (found '$recorded', expected '$PopplerVersion')" }
        }
    }
    return @{ Valid = $true; Reason = "" }
}

New-Item -ItemType Directory -Force -Path $ConvertersDir | Out-Null

$loStatus = if ($Force) { @{ Valid = $false; Reason = "Forced restage requested" } } else { Test-LibreOfficeInstallation }
$popplerStatus = if ($Force) { @{ Valid = $false; Reason = "Forced restage requested" } } else { Test-PopplerInstallation }

if ($loStatus.Valid) {
    Write-Host "[LibreOffice] Existing installation verified (Windows x64, v${LoVersion}). Skipping download."
} else {
    Write-Host "[LibreOffice] Validation failed: $($loStatus.Reason)"
}

if ($popplerStatus.Valid) {
    Write-Host "[Poppler] Existing installation verified (Windows x64, v${PopplerVersion}). Skipping download."
} else {
    Write-Host "[Poppler] Validation failed: $($popplerStatus.Reason)"
}

if ($VerifyOnly) {
    if (-not $loStatus.Valid -or -not $popplerStatus.Valid) {
        throw "Windows converter verification failed."
    }
    Write-Host "[Converter Check] All Windows x64 converters verified."
    exit 0
}

if ($loStatus.Valid -and $popplerStatus.Valid) {
    if (-not (Test-Path $LoVersionFile)) { Set-Content -LiteralPath $LoVersionFile -Value $LoVersion -NoNewline }
    if (-not (Test-Path $PopplerVersionFile)) { Set-Content -LiteralPath $PopplerVersionFile -Value $PopplerVersion -NoNewline }
    exit 0
}

New-Item -ItemType Directory -Force -Path $TempDir | Out-Null

if (-not $loStatus.Valid) {
    Write-Host "[LibreOffice] Removing invalid installation and downloading v${LoVersion}..."
    Remove-DirectoryWithRetry -Path $LibreOfficeDir

    $LoMsiPath = Join-Path $TempDir $LoMsiName
    $LoShaPath = Join-Path $TempDir "${LoMsiName}.sha256"
    if (-not (Test-Path $LoShaPath)) {
        Invoke-WebRequest -Uri $LoShaUrl -OutFile $LoShaPath -UseBasicParsing
    }
    $ExpectedHash = ((Get-Content $LoShaPath -Raw).Trim() -split '\s+')[0].ToLower()
    $NeedsDownload = $true
    if (Test-Path $LoMsiPath) {
        $ExistingHash = (Get-FileHash -Path $LoMsiPath -Algorithm SHA256).Hash.ToLower()
        if ($ExistingHash -eq $ExpectedHash) {
            Write-Host "[LibreOffice] Using cached verified MSI."
            $NeedsDownload = $false
        }
    }
    if ($NeedsDownload) {
        Invoke-WebRequest -Uri $LoMsiUrl -OutFile $LoMsiPath -UseBasicParsing
    }

    $ActualHash = (Get-FileHash -Path $LoMsiPath -Algorithm SHA256).Hash.ToLower()
    if ($ExpectedHash -ne $ActualHash) {
        throw "LibreOffice SHA-256 mismatch! Expected $ExpectedHash, got $ActualHash"
    }
    Write-Host "[LibreOffice] SHA-256 verified: $ActualHash"

    Write-Host "[LibreOffice] Extracting runtime into $LibreOfficeDir..."
    $ExtractTarget = Join-Path $TempDir "lo-extract"
    if (-not (Test-Path (Join-Path $ExtractTarget "program\soffice.exe"))) {
        Remove-DirectoryWithRetry -Path $ExtractTarget
        Start-Process -FilePath "msiexec.exe" -ArgumentList "/a `"$LoMsiPath`" /qn TARGETDIR=`"$ExtractTarget`"" -Wait -NoNewWindow
    }
    $SofficeFound = Get-ChildItem -Path $ExtractTarget -Filter "soffice.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $SofficeFound) {
        throw "Could not locate extracted LibreOffice soffice.exe."
    }
    $LoRoot = Split-Path -Parent (Split-Path -Parent $SofficeFound.FullName)
    Get-ChildItem -Path $LoRoot -Filter "LibreOffice*.msi" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    Move-Item -Path $LoRoot -Destination $LibreOfficeDir

    $postLo = Test-LibreOfficeInstallation
    if (-not $postLo.Valid) {
        throw "LibreOffice staging failed verification: $($postLo.Reason)"
    }
    Set-Content -LiteralPath $LoVersionFile -Value $LoVersion -NoNewline
    Write-Host "[LibreOffice] Staged and verified v${LoVersion}."
}

if (-not $popplerStatus.Valid) {
    Write-Host "[Poppler] Removing invalid installation and downloading v${PopplerVersion}..."
    Remove-DirectoryWithRetry -Path $PopplerDir

    $PopplerZipPath = Join-Path $TempDir $PopplerZipName
    Invoke-WebRequest -Uri $PopplerUrl -OutFile $PopplerZipPath -UseBasicParsing
    $PopplerExtract = Join-Path $TempDir "poppler-extract"
    Remove-DirectoryWithRetry -Path $PopplerExtract
    Expand-Archive -Path $PopplerZipPath -DestinationPath $PopplerExtract -Force
    $PopplerInner = Get-ChildItem -Path $PopplerExtract -Directory | Select-Object -First 1
    if (-not $PopplerInner) {
        throw "Could not locate extracted Poppler directory."
    }
    Move-Item -Path $PopplerInner.FullName -Destination $PopplerDir

    $postPoppler = Test-PopplerInstallation
    if (-not $postPoppler.Valid) {
        throw "Poppler staging failed verification: $($postPoppler.Reason)"
    }
    Set-Content -LiteralPath $PopplerVersionFile -Value $PopplerVersion -NoNewline
    Write-Host "[Poppler] Staged and verified v${PopplerVersion}."
}

Remove-DirectoryWithRetry -Path $TempDir
Write-Host "[Converter Check] Bundled Windows x64 converters ready at $ConvertersDir"
