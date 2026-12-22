#!/usr/bin/env bash
# Reproducible Offline Converter Staging Script (macOS arm64 / x64)
# Downloads official LibreOffice (MPL-2.0) DMG, verifies SHA-256 checksum,
# extracts LibreOffice.app, and stages Poppler (pdftoppm) into resources/converters/mac/.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONVERTERS_DIR="${ROOT_DIR}/resources/converters/mac"
LIBREOFFICE_DIR="${CONVERTERS_DIR}/libreoffice"
POPPLER_DIR="${CONVERTERS_DIR}/poppler"
TEMP_DIR="${TMPDIR:-/tmp}/stagepresenter-converters-mac"

TARGET_ARCH="${1:-$(uname -m)}"
case "${TARGET_ARCH}" in
  arm64|aarch64)
    LO_ARCH="aarch64"
    LO_DMG_ARCH="aarch64"
    ;;
  x86_64|x64)
    LO_ARCH="x86_64"
    LO_DMG_ARCH="x86_64"
    ;;
  *)
    echo "Unsupported macOS architecture: ${TARGET_ARCH}" >&2
    exit 1
    ;;
esac

LO_VERSION="25.8.7"
LO_DMG_NAME="LibreOffice_${LO_VERSION}_MacOS_${LO_DMG_ARCH}.dmg"
LO_BASE_URL="https://download.documentfoundation.org/libreoffice/stable/${LO_VERSION}/mac/${LO_ARCH}"
LO_DMG_URL="${LO_BASE_URL}/${LO_DMG_NAME}"
LO_SHA_URL="${LO_DMG_URL}.sha256"

mkdir -p "${TEMP_DIR}" "${CONVERTERS_DIR}"

echo "1. Downloading LibreOffice ${LO_VERSION} (${LO_ARCH}) DMG and SHA-256..."
LO_DMG_PATH="${TEMP_DIR}/${LO_DMG_NAME}"
LO_SHA_PATH="${TEMP_DIR}/${LO_DMG_NAME}.sha256"
curl -fsSL "${LO_SHA_URL}" -o "${LO_SHA_PATH}"
EXPECTED_HASH="$(awk '{print tolower($1)}' "${LO_SHA_PATH}")"

if [[ -f "${LO_DMG_PATH}" ]]; then
  ACTUAL_HASH="$(shasum -a 256 "${LO_DMG_PATH}" | awk '{print tolower($1)}')"
  if [[ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]]; then
    rm -f "${LO_DMG_PATH}"
  fi
fi

if [[ ! -f "${LO_DMG_PATH}" ]]; then
  curl -fsSL "${LO_DMG_URL}" -o "${LO_DMG_PATH}"
fi

ACTUAL_HASH="$(shasum -a 256 "${LO_DMG_PATH}" | awk '{print tolower($1)}')"
if [[ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]]; then
  echo "LibreOffice SHA-256 mismatch! Expected ${EXPECTED_HASH}, got ${ACTUAL_HASH}" >&2
  exit 1
fi
echo "   SHA-256 verified: ${ACTUAL_HASH}"

echo "2. Extracting LibreOffice.app into ${LIBREOFFICE_DIR}..."
rm -rf "${LIBREOFFICE_DIR}"
mkdir -p "${LIBREOFFICE_DIR}"
MOUNT_POINT="${TEMP_DIR}/lo-mount"
mkdir -p "${MOUNT_POINT}"
hdiutil attach "${LO_DMG_PATH}" -nobrowse -readonly -mountpoint "${MOUNT_POINT}" >/dev/null
trap 'hdiutil detach "${MOUNT_POINT}" -quiet || true' EXIT
cp -R "${MOUNT_POINT}/LibreOffice.app" "${LIBREOFFICE_DIR}/LibreOffice.app"
hdiutil detach "${MOUNT_POINT}" -quiet
trap - EXIT

echo "3. Staging Poppler (pdftoppm) into ${POPPLER_DIR}..."
rm -rf "${POPPLER_DIR}"
mkdir -p "${POPPLER_DIR}/bin" "${POPPLER_DIR}/lib"
if ! command -v pdftoppm >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    brew install poppler
  else
    echo "pdftoppm not found and Homebrew is unavailable. Install poppler first." >&2
    exit 1
  fi
fi

PDFTOPPM_BIN="$(command -v pdftoppm)"
cp "${PDFTOPPM_BIN}" "${POPPLER_DIR}/bin/pdftoppm"
chmod +x "${POPPLER_DIR}/bin/pdftoppm"

# Copy non-system dylibs referenced by pdftoppm so it runs standalone
while IFS= read -r dep; do
  if [[ -n "${dep}" && "${dep}" != /System/* && "${dep}" != /usr/lib/* && -f "${dep}" ]]; then
    cp -n "${dep}" "${POPPLER_DIR}/lib/" || true
  fi
done < <(otool -L "${PDFTOPPM_BIN}" | awk 'NR>1 {print $1}')

echo "4. Verifying staged macOS executables..."
test -x "${LIBREOFFICE_DIR}/LibreOffice.app/Contents/MacOS/soffice"
test -x "${POPPLER_DIR}/bin/pdftoppm"

rm -rf "${TEMP_DIR}"
echo "Success! Bundled macOS converters staged at ${CONVERTERS_DIR}"
