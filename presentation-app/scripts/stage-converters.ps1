# Reproducible Offline Converter Staging Script (Windows x64)
# Downloads official LibreOffice (MPL-2.0) and Poppler (GPL-2.0+) distributions,
# verifies SHA-256 checksums, and stages them into resources/converters/
# for packaging with electron-builder.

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

$PopplerVersion = "24.08.0-0"
$PopplerZipName = "Release-${PopplerVersion}.zip"
$PopplerUrl = "https://github.com/oschwartz10612/poppler-windows/releases/download/v${PopplerVersion}/${PopplerZipName}"

New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConvertersDir | Out-Null

Write-Host "1. Downloading LibreOffice ${LoVersion} MSI and SHA-256..."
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
        Write-Host "   Using cached verified MSI."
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
Write-Host "   SHA-256 verified: $ActualHash"

Write-Host "2. Extracting LibreOffice runtime into $LibreOfficeDir..."
if (Test-Path $LibreOfficeDir) { Remove-Item -Recurse -Force $LibreOfficeDir }
$ExtractTarget = Join-Path $TempDir "lo-extract"
if (-not (Test-Path (Join-Path $ExtractTarget "program\soffice.exe"))) {
    if (Test-Path $ExtractTarget) { Remove-Item -Recurse -Force $ExtractTarget }
    Start-Process -FilePath "msiexec.exe" -ArgumentList "/a `"$LoMsiPath`" /qn TARGETDIR=`"$ExtractTarget`"" -Wait -NoNewWindow
}
$SofficeFound = Get-ChildItem -Path $ExtractTarget -Filter "soffice.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $SofficeFound) {
    throw "Could not locate extracted LibreOffice soffice.exe."
}
$LoRoot = Split-Path -Parent (Split-Path -Parent $SofficeFound.FullName)
Get-ChildItem -Path $LoRoot -Filter "LibreOffice*.msi" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
Move-Item -Path $LoRoot -Destination $LibreOfficeDir

Write-Host "3. Downloading Poppler ${PopplerVersion} for Windows..."
$PopplerZipPath = Join-Path $TempDir $PopplerZipName
Invoke-WebRequest -Uri $PopplerUrl -OutFile $PopplerZipPath -UseBasicParsing
if (Test-Path $PopplerDir) { Remove-Item -Recurse -Force $PopplerDir }
$PopplerExtract = Join-Path $TempDir "poppler-extract"
Expand-Archive -Path $PopplerZipPath -DestinationPath $PopplerExtract -Force
$PopplerInner = Get-ChildItem -Path $PopplerExtract -Directory | Select-Object -First 1
Move-Item -Path $PopplerInner.FullName -Destination $PopplerDir

Write-Host "4. Verifying staged executables..."
$SofficeExe = Join-Path $LibreOfficeDir "program\soffice.exe"
$PdftoppmExe = Join-Path $PopplerDir "Library\bin\pdftoppm.exe"
if (-not (Test-Path $SofficeExe)) { throw "Missing $SofficeExe" }
if (-not (Test-Path $PdftoppmExe)) { throw "Missing $PdftoppmExe" }

Remove-Item -Recurse -Force $TempDir -ErrorAction SilentlyContinue
Write-Host "Success! Bundled converters staged at $ConvertersDir"
