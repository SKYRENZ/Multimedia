/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { stat } from 'node:fs/promises'
import { open } from 'node:fs/promises'

async function validatePdfFile(pdfPath) {
  let st
  try {
    st = await stat(pdfPath)
  } catch (err) {
    return { valid: false, reason: `PDF output could not be accessed: ${err.message}` }
  }
  if (!st.isFile()) return { valid: false, reason: 'PDF output path is not a regular file.' }
  if (st.size < 101)
    return {
      valid: false,
      reason: `PDF output is too small (${st.size} bytes; expected > 100 bytes).`
    }
  const fh = await open(pdfPath, 'r')
  try {
    const header = Buffer.alloc(5)
    await fh.read(header, 0, 5, 0)
    if (header.toString('ascii') !== '%PDF-') {
      return { valid: false, reason: 'PDF output is missing a valid %PDF- file signature.' }
    }
    const tailSize = Math.min(st.size, 2048)
    const tail = Buffer.alloc(tailSize)
    await fh.read(tail, 0, tailSize, st.size - tailSize)
    if (!tail.toString('latin1').includes('%%EOF')) {
      return { valid: false, reason: 'PDF output appears truncated (missing %%EOF trailer).' }
    }
  } finally {
    await fh.close()
  }
  return { valid: true, sizeBytes: st.size }
}

async function selectWindowsLibreOfficeExecutable(candidateExePath) {
  const programDir = dirname(candidateExePath)
  const sofficeBin = join(programDir, 'soffice.bin')
  try {
    const binStat = await stat(sofficeBin)
    if (!binStat.isFile() || binStat.size === 0) {
      return { executable: null, reason: 'Companion runtime soffice.bin is empty or invalid.' }
    }
  } catch {
    return { executable: null, reason: 'Companion runtime soffice.bin is missing.' }
  }
  const sofficeCom = join(programDir, 'soffice.com')
  try {
    const comStat = await stat(sofficeCom)
    if (comStat.isFile() && comStat.size > 0) return { executable: sofficeCom }
  } catch {
    // Fallback to exe
  }
  try {
    const exeStat = await stat(candidateExePath)
    if (exeStat.isFile() && exeStat.size > 0) return { executable: candidateExePath }
  } catch {
    // Missing
  }
  return { executable: null, reason: 'Neither soffice.com nor soffice.exe is accessible.' }
}

function sanitizePathForDiagnostics(filePath) {
  const home = homedir()
  if (home && filePath.toLowerCase().startsWith(home.toLowerCase())) {
    return `<userHome>${filePath.slice(home.length)}`
  }
  return filePath
}

const tempRoot = await mkdtemp(join(tmpdir(), 'selah-pptx-test-'))
try {
  // 1. Empty PDF rejected
  const emptyPdf = join(tempRoot, 'empty.pdf')
  await writeFile(emptyPdf, '')
  const rEmpty = await validatePdfFile(emptyPdf)
  assert.equal(rEmpty.valid, false)

  // 2. Invalid signature rejected
  const badSigPdf = join(tempRoot, 'bad.pdf')
  await writeFile(badSigPdf, 'NOT A PDF '.repeat(30))
  const rBad = await validatePdfFile(badSigPdf)
  assert.equal(rBad.valid, false)
  assert.match(rBad.reason, /%PDF-/)

  // 3. Truncated PDF (missing %%EOF) rejected
  const truncPdf = join(tempRoot, 'trunc.pdf')
  await writeFile(truncPdf, '%PDF-1.7\n' + 'x'.repeat(200))
  const rTrunc = await validatePdfFile(truncPdf)
  assert.equal(rTrunc.valid, false)
  assert.match(rTrunc.reason, /%%EOF/)

  // 4. Valid PDF with spaces & Unicode path accepted
  const unicodeDir = join(tempRoot, 'My Slides — 日本語')
  await mkdir(unicodeDir, { recursive: true })
  const validPdf = join(unicodeDir, 'deck output.pdf')
  await writeFile(validPdf, '%PDF-1.7\n' + '0'.repeat(200) + '\n%%EOF\n')
  const rValid = await validatePdfFile(validPdf)
  assert.equal(rValid.valid, true)

  // 5. Missing soffice.bin rejected
  const loNoBin = join(tempRoot, 'lo-nobin', 'program')
  await mkdir(loNoBin, { recursive: true })
  await writeFile(join(loNoBin, 'soffice.exe'), 'exe')
  const rNoBin = await selectWindowsLibreOfficeExecutable(join(loNoBin, 'soffice.exe'))
  assert.equal(rNoBin.executable, null)
  assert.match(rNoBin.reason, /soffice\.bin/)

  // 6. Prefers soffice.com over soffice.exe when soffice.bin is present
  const loFull = join(tempRoot, 'lo-full', 'program')
  await mkdir(loFull, { recursive: true })
  await writeFile(join(loFull, 'soffice.bin'), 'bin')
  await writeFile(join(loFull, 'soffice.exe'), 'exe')
  await writeFile(join(loFull, 'soffice.com'), 'com')
  const rPref = await selectWindowsLibreOfficeExecutable(join(loFull, 'soffice.exe'))
  assert.equal(rPref.executable, join(loFull, 'soffice.com'))

  // 7. Falls back to soffice.exe when soffice.com is absent
  const loExeOnly = join(tempRoot, 'lo-exe', 'program')
  await mkdir(loExeOnly, { recursive: true })
  await writeFile(join(loExeOnly, 'soffice.bin'), 'bin')
  await writeFile(join(loExeOnly, 'soffice.exe'), 'exe')
  const rExe = await selectWindowsLibreOfficeExecutable(join(loExeOnly, 'soffice.exe'))
  assert.equal(rExe.executable, join(loExeOnly, 'soffice.exe'))

  // 8. Sanitizes user home paths
  const homePath = join(homedir(), 'Documents', 'test.pptx')
  assert.ok(sanitizePathForDiagnostics(homePath).startsWith('<userHome>'))

  console.log('ALL 8 PPTX CONVERSION HELPER TESTS PASSED')
} finally {
  await rm(tempRoot, { recursive: true, force: true })
}
