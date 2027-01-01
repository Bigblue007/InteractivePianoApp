#!/usr/bin/env node

/**
 * Synchronizuje výchozí přibalenou zvukovou banku MuseScore_General.sf3 (MIT)
 * do public/soundfonts/MuseScore_General.sf3 (mimo Git) s přísnou SHA-256 verifikací.
 *
 * Použití:
 *   node ./scripts/sync-default-soundbank.mjs            # přísný režim (fail při chybě sítě)
 *   node ./scripts/sync-default-soundbank.mjs --optional # vývojový režim (při offline nevypne dev)
 */

import console from 'node:console';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, URL } from 'node:url';

const EXPECTED_FILE_NAME = 'MuseScore_General.sf3';
const EXPECTED_SIZE_BYTES = 39900972;
const EXPECTED_SHA256 =
  '5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3';
const DOWNLOAD_URL =
  'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3';
const ALLOWED_HOST = 'ftp.osuosl.org';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targetDir = resolve(repoRoot, 'public', 'soundfonts');
const targetPath = resolve(targetDir, EXPECTED_FILE_NAME);
const partPath = resolve(targetDir, `${EXPECTED_FILE_NAME}.part`);
const isOptional = process.argv.includes('--optional');

async function computeFileSha256(filePath) {
  const hash = createHash('sha256');
  const stream = createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest('hex').toLowerCase();
}

async function isValidExistingFile(filePath) {
  if (!existsSync(filePath)) {
    return false;
  }
  const fileStat = await stat(filePath);
  if (!fileStat.isFile() || fileStat.size !== EXPECTED_SIZE_BYTES) {
    return false;
  }
  const actualSha = await computeFileSha256(filePath);
  return actualSha === EXPECTED_SHA256;
}

async function downloadAndVerify() {
  const parsedUrl = new URL(DOWNLOAD_URL);
  if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname.toLowerCase() !== ALLOWED_HOST) {
    throw new Error(`Nepovolená adresa pro stažení soundbanku: ${DOWNLOAD_URL}`);
  }

  await mkdir(targetDir, { recursive: true });

  console.info(`[sync-default-soundbank] Downloading ${EXPECTED_FILE_NAME} (~39.9 MB, MIT)...`);
  const response = await globalThis.fetch(DOWNLOAD_URL, {
    redirect: 'follow',
  });

  if (!response.ok || !response.body) {
    throw new Error(
      `HTTP ${String(response.status)} ${response.statusText} při stahování ${DOWNLOAD_URL}`,
    );
  }

  const finalUrl = new URL(response.url);
  if (finalUrl.protocol !== 'https:' || finalUrl.hostname.toLowerCase() !== ALLOWED_HOST) {
    throw new Error(`Nepovolené přesměrování na hostitele: ${finalUrl.hostname}`);
  }

  try {
    const nodeStream = Readable.fromWeb(response.body);
    await pipeline(nodeStream, createWriteStream(partPath));

    const downloadedStat = await stat(partPath);
    if (downloadedStat.size !== EXPECTED_SIZE_BYTES) {
      throw new Error(
        `Neočekávaná velikost souboru: ${String(downloadedStat.size)} B (očekáváno ${String(EXPECTED_SIZE_BYTES)} B)`,
      );
    }

    const actualSha = await computeFileSha256(partPath);
    if (actualSha !== EXPECTED_SHA256) {
      throw new Error(
        `Nesouhlasí SHA-256 hash: získáno ${actualSha}, očekáváno ${EXPECTED_SHA256}`,
      );
    }

    await rename(partPath, targetPath);
    console.info(
      `[sync-default-soundbank] Verified and installed public/soundfonts/${EXPECTED_FILE_NAME} (SHA-256 OK).`,
    );
  } catch (error) {
    await rm(partPath, { force: true });
    throw error;
  }
}

async function main() {
  if (await isValidExistingFile(targetPath)) {
    console.info(
      `[sync-default-soundbank] public/soundfonts/${EXPECTED_FILE_NAME} is already up to date (SHA-256 verified).`,
    );
    return;
  }

  try {
    await downloadAndVerify();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isOptional) {
      console.warn(
        `[sync-default-soundbank] Offline/optional warning: ${message}. App will fall back to internal Synth.`,
      );
      return;
    }
    console.error(`[sync-default-soundbank] Failed: ${message}`);
    process.exit(1);
  }
}

await main();
