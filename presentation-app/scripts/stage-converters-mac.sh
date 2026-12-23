#!/usr/bin/env bash
# Reproducible Offline Converter Staging Script (macOS arm64 / x64)
# Downloads official LibreOffice (MPL-2.0) DMG, verifies SHA-256 checksum,
# extracts LibreOffice.app, and stages Poppler (pdftoppm) into resources/converters/mac/.
#
# Supports persistent CI caching and local converter reuse:
# - Reuses existing valid macOS converter installations for the target arch without downloading.
# - Independently detects and recovers corrupted or wrong-architecture installations.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONVERTERS_DIR="${ROOT_DIR}/resources/converters/mac"
LIBREOFFICE_DIR="${CONVERTERS_DIR}/libreoffice"
POPPLER_DIR="${CONVERTERS_DIR}/poppler"
TEMP_DIR="${TMPDIR:-/tmp}/stagepresenter-converters-mac"

TARGET_ARCH="${1:-$(uname -m)}"
case "${TARGET_ARCH}" in
  arm64|aarch64)
    NORM_ARCH="arm64"
    LO_ARCH="aarch64"
    LO_DMG_ARCH="aarch64"
    EXPECTED_MACHO_ARCH="arm64"
    ;;
  x86_64|x64)
    NORM_ARCH="x64"
    LO_ARCH="x86_64"
    LO_DMG_ARCH="x86-64"
    EXPECTED_MACHO_ARCH="x86_64"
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
LO_VERSION_FILE="${LIBREOFFICE_DIR}/.selah-version"
EXPECTED_LO_MARKER="${LO_VERSION}-${NORM_ARCH}"

POPPLER_SCHEMA="brew-v1"
POPPLER_VERSION_FILE="${POPPLER_DIR}/.selah-version"
EXPECTED_POPPLER_MARKER="${POPPLER_SCHEMA}-${NORM_ARCH}"

SOFFICE_BIN="${LIBREOFFICE_DIR}/LibreOffice.app/Contents/MacOS/soffice"
PDFTOPPM_BIN_STAGED="${POPPLER_DIR}/bin/pdftoppm"

validate_libreoffice() {
  if [[ ! -x "${SOFFICE_BIN}" || ! -s "${SOFFICE_BIN}" ]]; then
    echo "Missing or non-executable LibreOffice binary: ${SOFFICE_BIN}"
    return 1
  fi
  if ! file "${SOFFICE_BIN}" | grep -q "Mach-O"; then
    echo "soffice is not a Mach-O executable: $(file "${SOFFICE_BIN}")"
    return 1
  fi
  if ! lipo -archs "${SOFFICE_BIN}" 2>/dev/null | grep -qw "${EXPECTED_MACHO_ARCH}"; then
    echo "soffice architecture mismatch (expected ${EXPECTED_MACHO_ARCH}): $(file "${SOFFICE_BIN}")"
    return 1
  fi
  if [[ -f "${LO_VERSION_FILE}" ]]; then
    local recorded
    recorded="$(cat "${LO_VERSION_FILE}" | tr -d '[:space:]')"
    if [[ "${recorded}" != "${EXPECTED_LO_MARKER}" ]]; then
      echo "LibreOffice version/arch marker mismatch (found '${recorded}', expected '${EXPECTED_LO_MARKER}')"
      return 1
    fi
  fi
  return 0
}

validate_poppler() {
  if [[ ! -x "${PDFTOPPM_BIN_STAGED}" || ! -s "${PDFTOPPM_BIN_STAGED}" ]]; then
    echo "Missing or non-executable Poppler binary: ${PDFTOPPM_BIN_STAGED}"
    return 1
  fi
  if ! file "${PDFTOPPM_BIN_STAGED}" | grep -q "Mach-O"; then
    echo "pdftoppm is not a Mach-O executable: $(file "${PDFTOPPM_BIN_STAGED}")"
    return 1
  fi
  if [[ -f "${POPPLER_VERSION_FILE}" ]]; then
    local recorded
    recorded="$(cat "${POPPLER_VERSION_FILE}" | tr -d '[:space:]')"
    if [[ "${recorded}" != "${EXPECTED_POPPLER_MARKER}" ]]; then
      echo "Poppler version/arch marker mismatch (found '${recorded}', expected '${EXPECTED_POPPLER_MARKER}')"
      return 1
    fi
  fi
  return 0
}

mkdir -p "${CONVERTERS_DIR}"

LO_VALID=false
POPPLER_VALID=false

if LO_REASON="$(validate_libreoffice)"; then
  LO_VALID=true
  echo "[LibreOffice] Existing installation verified (macOS ${NORM_ARCH}, v${LO_VERSION}). Skipping download."
else
  echo "[LibreOffice] Validation failed: ${LO_REASON}"
fi

if POPPLER_REASON="$(validate_poppler)"; then
  POPPLER_VALID=true
  echo "[Poppler] Existing installation verified (macOS ${NORM_ARCH}). Skipping download."
else
  echo "[Poppler] Validation failed: ${POPPLER_REASON}"
fi

if [[ "${LO_VALID}" == "true" && "${POPPLER_VALID}" == "true" ]]; then
  [[ -f "${LO_VERSION_FILE}" ]] || printf "%s" "${EXPECTED_LO_MARKER}" > "${LO_VERSION_FILE}"
  [[ -f "${POPPLER_VERSION_FILE}" ]] || printf "%s" "${EXPECTED_POPPLER_MARKER}" > "${POPPLER_VERSION_FILE}"
  exit 0
fi

mkdir -p "${TEMP_DIR}"

if [[ "${LO_VALID}" != "true" ]]; then
  echo "[LibreOffice] Removing invalid installation and downloading v${LO_VERSION} (${LO_DMG_ARCH})..."
  rm -rf "${LIBREOFFICE_DIR}"

  LO_DMG_PATH="${TEMP_DIR}/${LO_DMG_NAME}"
  LO_SHA_PATH="${TEMP_DIR}/${LO_DMG_NAME}.sha256"

  if ! curl -fsSL "${LO_SHA_URL}" -o "${LO_SHA_PATH}"; then
    echo "Error: Failed to download LibreOffice SHA-256 checksum." >&2
    echo "  Version:      ${LO_VERSION}" >&2
    echo "  Architecture: ${TARGET_ARCH} (dir=${LO_ARCH}, dmg=${LO_DMG_ARCH})" >&2
    echo "  URL:          ${LO_SHA_URL}" >&2
    exit 1
  fi

  EXPECTED_HASH="$(awk '{print tolower($1)}' "${LO_SHA_PATH}")"
  if [[ ! "${EXPECTED_HASH}" =~ ^[0-9a-f]{64}$ ]]; then
    echo "Error: Invalid SHA-256 checksum content from ${LO_SHA_URL}: '${EXPECTED_HASH}'" >&2
    exit 1
  fi

  if [[ -f "${LO_DMG_PATH}" ]]; then
    ACTUAL_HASH="$(shasum -a 256 "${LO_DMG_PATH}" | awk '{print tolower($1)}')"
    if [[ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]]; then
      rm -f "${LO_DMG_PATH}"
    fi
  fi

  if [[ ! -f "${LO_DMG_PATH}" ]]; then
    if ! curl -fsSL "${LO_DMG_URL}" -o "${LO_DMG_PATH}"; then
      echo "Error: Failed to download LibreOffice DMG." >&2
      echo "  Version:      ${LO_VERSION}" >&2
      echo "  Architecture: ${TARGET_ARCH} (dir=${LO_ARCH}, dmg=${LO_DMG_ARCH})" >&2
      echo "  URL:          ${LO_DMG_URL}" >&2
      exit 1
    fi
  fi

  ACTUAL_HASH="$(shasum -a 256 "${LO_DMG_PATH}" | awk '{print tolower($1)}')"
  if [[ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]]; then
    echo "LibreOffice SHA-256 mismatch! Expected ${EXPECTED_HASH}, got ${ACTUAL_HASH}" >&2
    exit 1
  fi
  echo "[LibreOffice] SHA-256 verified: ${ACTUAL_HASH}"

  echo "[LibreOffice] Extracting LibreOffice.app into ${LIBREOFFICE_DIR}..."
  mkdir -p "${LIBREOFFICE_DIR}"
  MOUNT_POINT="${TEMP_DIR}/lo-mount"
  mkdir -p "${MOUNT_POINT}"
  hdiutil attach "${LO_DMG_PATH}" -nobrowse -readonly -mountpoint "${MOUNT_POINT}" >/dev/null
  trap 'hdiutil detach "${MOUNT_POINT}" -quiet || true' EXIT
  cp -R "${MOUNT_POINT}/LibreOffice.app" "${LIBREOFFICE_DIR}/LibreOffice.app"
  hdiutil detach "${MOUNT_POINT}" -quiet
  trap - EXIT

  if ! LO_POST_REASON="$(validate_libreoffice)"; then
    echo "Error: LibreOffice staging failed verification: ${LO_POST_REASON}" >&2
    exit 1
  fi
  printf "%s" "${EXPECTED_LO_MARKER}" > "${LO_VERSION_FILE}"
  echo "[LibreOffice] Staged and verified macOS ${NORM_ARCH} v${LO_VERSION}."
fi

if [[ "${POPPLER_VALID}" != "true" ]]; then
  echo "[Poppler] Removing invalid installation and staging Poppler (pdftoppm) into ${POPPLER_DIR}..."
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

  if ! POPPLER_POST_REASON="$(validate_poppler)"; then
    echo "Error: Poppler staging failed verification: ${POPPLER_POST_REASON}" >&2
    exit 1
  fi
  printf "%s" "${EXPECTED_POPPLER_MARKER}" > "${POPPLER_VERSION_FILE}"
  echo "[Poppler] Staged and verified macOS ${NORM_ARCH}."
fi

echo "[Converter Check] Bundled macOS ${NORM_ARCH} converters ready:"
file "${SOFFICE_BIN}"
file "${PDFTOPPM_BIN_STAGED}"
