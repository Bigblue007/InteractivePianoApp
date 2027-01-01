#!/usr/bin/env node

/**
 * CONSTRAINTS.md Floor Guard (Zero-Dependency Node ESM)
 * Kontroluje nepřípustné vzory v src/ a tests/ (direktivy, as unknown as,
 * stuby, prázdné catch, TODO, podezřelé klíče) a absolutní cesty v odkazech docs/.
 * Použití: node scripts/check-constraints-floor.mjs [--root <dir>]
 */

import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootArgIdx = process.argv.indexOf('--root');
const projectRoot =
  rootArgIdx !== -1 && process.argv[rootArgIdx + 1]
    ? path.resolve(process.argv[rootArgIdx + 1])
    : path.resolve(__dirname, '..');

const CODE_DIRS = ['src', 'tests'];
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py']);
const RUST_DIRS = ['native/harmonia-audio/src'];
const DOC_TARGETS = ['docs', 'AGENTS.md'];

const RUST_CHECKS = [
  { pattern: /\btodo!\s*\(/, message: 'Zakázaný Rust stub todo!()' },
  { pattern: /\bunimplemented!\s*\(/, message: 'Zakázaný Rust stub unimplemented!()' },
  { pattern: /#\[\s*allow\s*\(\s*clippy::/, message: 'Zakázané potlačení Clippy #[allow(clippy::...)]' },
  { pattern: /(?:\/\/|\/\*)\s*TODO\b/i, message: 'Zakázaný TODO komentář místo implementace' },
  { pattern: /sk-or-v1-[A-Za-z0-9]{20,}/, message: 'Podezřelý OpenRouter API klíč ve zdroji' },
];

const CODE_CHECKS = [
  { pattern: /@ts-ignore\b/, message: 'Zakázaná direktiva @ts-ignore' },
  { pattern: /eslint-disable\b/, message: 'Zakázaná direktiva eslint-disable' },
  { pattern: /#\s*(?:noqa|type:\s*ignore)\b/, message: 'Zakázaná direktiva # noqa / # type: ignore' },
  { pattern: /\bas\s+unknown\s+as\b/, message: 'Zakázané obcházení typů as unknown as' },
  {
    pattern: /throw\s+new\s+Error\(\s*["']Not implemented["']\s*\)/,
    message: 'Zakázaný stub throw new Error("Not implemented")',
  },
  { pattern: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/, message: 'Zakázaný prázdný catch blok' },
  { pattern: /(?:\/\/|\/\*)\s*TODO\b/i, message: 'Zakázaný TODO komentář místo implementace' },
  { pattern: /sk-or-v1-[A-Za-z0-9]{20,}/, message: 'Podezřelý OpenRouter API klíč ve zdroji' },
  { pattern: /sk-[A-Za-z0-9_-]{32,}/, message: 'Podezřelý API klíč (sk-...) ve zdroji' },
];

const ABS_LINK_PATTERN = /\]\(\s*(?:file:\/\/\/|[A-Za-z]:[\\/]|\/(?:Users|home)\/)/;

function collectFiles(targetPath, exts) {
  if (!fs.existsSync(targetPath)) return [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return exts.has(path.extname(targetPath)) ? [targetPath] : [];
  const results = [];
  for (const entry of fs.readdirSync(targetPath)) {
    results.push(...collectFiles(path.join(targetPath, entry), exts));
  }
  return results;
}

const violations = [];

for (const relDir of CODE_DIRS) {
  for (const file of collectFiles(path.join(projectRoot, relDir), CODE_EXTS)) {
    const content = fs.readFileSync(file, 'utf8');
    const relPath = path.relative(projectRoot, file).replace(/\\/g, '/');
    for (const check of CODE_CHECKS) {
      const match = check.pattern.exec(content);
      if (match) {
        const line = content.slice(0, match.index).split('\n').length;
        violations.push(`${relPath}:${line} — ${check.message}`);
      }
    }
  }
}

for (const relDir of RUST_DIRS) {
  for (const file of collectFiles(path.join(projectRoot, relDir), new Set(['.rs']))) {
    const content = fs.readFileSync(file, 'utf8');
    const relPath = path.relative(projectRoot, file).replace(/\\/g, '/');
    for (const check of RUST_CHECKS) {
      const match = check.pattern.exec(content);
      if (match) {
        const line = content.slice(0, match.index).split('\n').length;
        violations.push(`${relPath}:${line} — ${check.message}`);
      }
    }
  }
}

for (const target of DOC_TARGETS) {
  for (const file of collectFiles(path.join(projectRoot, target), new Set(['.md']))) {
    const content = fs.readFileSync(file, 'utf8');
    const relPath = path.relative(projectRoot, file).replace(/\\/g, '/');
    const match = ABS_LINK_PATTERN.exec(content);
    if (match) {
      const line = content.slice(0, match.index).split('\n').length;
      violations.push(`${relPath}:${line} — Absolutní cesta v markdown odkazu`);
    }
  }
}

if (violations.length > 0) {
  console.error('❌ Porušení docs/CONSTRAINTS.md Floor:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log('✅ Kontrola docs/CONSTRAINTS.md Floor prošla bez nálezů.');
