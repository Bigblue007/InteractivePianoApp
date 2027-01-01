#!/usr/bin/env node

/**
 * Builds the Harmonia native low-latency Rust N-API addon (`native/harmonia-audio`)
 * and copies the compiled shared library to its platform `.node` artifact path.
 * Automatically discovers Visual Studio Build Tools (`vcvarsall.bat`) on Windows
 * when `link.exe` is not already in PATH.
 */

import { spawnSync } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const crateDir = path.join(projectRoot, 'native', 'harmonia-audio');

const args = new Set(process.argv.slice(2));
const isDebug = args.has('--debug');
const runChecksOnly = args.has('--check');

function getPlatformArtifactInfo() {
  if (process.platform === 'win32' && process.arch === 'x64') {
    return {
      cargoOutputName: 'harmonia_audio.dll',
      nodeFileName: 'harmonia-audio.win32-x64-msvc.node',
    };
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    return {
      cargoOutputName: 'libharmonia_audio.so',
      nodeFileName: 'harmonia-audio.linux-x64-gnu.node',
    };
  }
  throw new Error(`Unsupported target platform for native audio build: ${process.platform}-${process.arch}`);
}

function getAugmentedPath() {
  const cargoBin = path.join(os.homedir(), '.cargo', 'bin');
  const currentPath = process.env.PATH ?? '';
  if (fs.existsSync(cargoBin) && !currentPath.includes(cargoBin)) {
    return `${cargoBin}${path.delimiter}${currentPath}`;
  }
  return currentPath;
}

function findWindowsVcvarsCommand() {
  const programFilesX86 = process.env['ProgramFiles(x86)'];
  if (!programFilesX86) {
    return null;
  }
  const vsBase = path.join(programFilesX86, 'Microsoft Visual Studio');
  if (!fs.existsSync(vsBase)) {
    return null;
  }

  // Prefer newest VS major directory that contains BuildTools or Community/Professional/Enterprise
  const versions = fs
    .readdirSync(vsBase)
    .sort()
    .reverse();

  for (const ver of versions) {
    const verDir = path.join(vsBase, ver);
    if (!fs.statSync(verDir).isDirectory()) {
      continue;
    }
    for (const edition of ['BuildTools', 'Community', 'Professional', 'Enterprise']) {
      const auxDir = path.join(verDir, edition, 'VC', 'Auxiliary', 'Build');
      const vcvarsAll = path.join(auxDir, 'vcvarsall.bat');
      if (!fs.existsSync(vcvarsAll)) {
        continue;
      }

      // Check if installed MSVC version matches default or needs explicit -vcvars_ver
      const msvcToolsDir = path.join(verDir, edition, 'VC', 'Tools', 'MSVC');
      if (!fs.existsSync(msvcToolsDir)) {
        continue;
      }
      const installedToolsets = fs
        .readdirSync(msvcToolsDir)
        .filter((entry) => fs.existsSync(path.join(msvcToolsDir, entry, 'bin', 'HostX64', 'x64', 'link.exe')))
        .sort()
        .reverse();

      if (installedToolsets.length === 0) {
        continue;
      }

      const defaultTxtPath = path.join(auxDir, 'Microsoft.VCToolsVersion.default.txt');
      const defaultVersion = fs.existsSync(defaultTxtPath)
        ? fs.readFileSync(defaultTxtPath, 'utf8').trim()
        : '';

      if (defaultVersion && installedToolsets.includes(defaultVersion)) {
        return `call "${vcvarsAll}" x64`;
      }

      const chosen = installedToolsets[0];
      const majorMinor = chosen.split('.').slice(0, 2).join('.');
      return `call "${vcvarsAll}" x64 -vcvars_ver=${majorMinor}`;
    }
  }
  return null;
}

function runCargoCommand(cargoCommand) {
  const env = {
    ...process.env,
    PATH: getAugmentedPath(),
  };

  if (process.platform === 'win32') {
    const linkCheck = spawnSync('where', ['link.exe'], { env, stdio: 'ignore' });
    const vcvarsPrefix = linkCheck.status === 0 ? null : findWindowsVcvarsCommand();
    const fullCmd = vcvarsPrefix
      ? `${vcvarsPrefix} && ${cargoCommand}`
      : cargoCommand;

    const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `"${fullCmd}"`], {
      cwd: crateDir,
      env,
      stdio: 'inherit',
      windowsVerbatimArguments: true,
    });
    if (result.status !== 0) {
      process.exit(result.status ?? 1);
    }
    return;
  }

  const parts = cargoCommand.split(' ');
  const result = spawnSync(parts[0], parts.slice(1), {
    cwd: crateDir,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (runChecksOnly) {
  console.log('Checking Rust formatting, Clippy lints, and unit tests...');
  runCargoCommand('cargo fmt --check');
  runCargoCommand('cargo clippy --lib -- -D warnings');
  runCargoCommand('cargo test --lib');
  console.log('✅ Rust checks passed.');
  process.exit(0);
}

const { cargoOutputName, nodeFileName } = getPlatformArtifactInfo();
const profile = isDebug ? 'debug' : 'release';
const cargoCmd = isDebug ? 'cargo build --lib' : 'cargo build --lib --release';

console.log(`Building native audio addon (${profile})...`);
runCargoCommand(cargoCmd);

const builtPath = path.join(crateDir, 'target', profile, cargoOutputName);
const destPath = path.join(crateDir, nodeFileName);

if (!fs.existsSync(builtPath)) {
  console.error(`❌ Expected compiled native library not found at: ${builtPath}`);
  process.exit(1);
}

fs.copyFileSync(builtPath, destPath);
console.log(`✅ Native audio binary ready: ${path.relative(projectRoot, destPath)}`);
