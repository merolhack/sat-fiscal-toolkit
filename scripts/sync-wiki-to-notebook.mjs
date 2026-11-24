#!/usr/bin/env node
/**
 * Syncs the LLM Wiki (wiki/, AGENTS.md, README.md) to the
 * canonical Gemini Notebook (435c9e9d-043d-4be8-b175-2f179b116dbd) via
 * @arlinamid/notebooklm-mcp (JSON-RPC 2.0 over stdio).
 *
 * Usage:
 *   node scripts/sync-wiki-to-notebook.mjs
 *   node scripts/sync-wiki-to-notebook.mjs --if-changed
 *   node scripts/sync-wiki-to-notebook.mjs --ask="¿Cuáles son las reglas de retención de IVA para personas morales?"
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const WIKI_DIR = path.join(ROOT_DIR, 'wiki');
const STATE_FILE = path.join(ROOT_DIR, '.git', 'sat-wiki-sync-state.json');

const NOTEBOOK_UUID = '435c9e9d-043d-4be8-b175-2f179b116dbd';
const NOTEBOOK_ID = 'sat-fiscal-toolkit';
const MASTER_SOURCE_TITLE = 'SAT-FISCAL-TOOLKIT-LLM-WIKI-MASTER.md';

const args = process.argv.slice(2);
const ifChangedOnly = args.includes('--if-changed');
const dryRun = args.includes('--dry-run');
const askArg = args.find((a) => a.startsWith('--ask='));
const askQuestionText = askArg ? askArg.slice('--ask='.length) : null;

function collectWikiFiles() {
  const ordered = [];
  const rootFiles = ['AGENTS.md', 'README.md'];
  for (const rf of rootFiles) {
    const full = path.join(ROOT_DIR, rf);
    if (fs.existsSync(full)) ordered.push({ rel: rf, full });
  }

  const topWiki = [
    '00_index.md',
    '01_architecture.md',
    '02_sat_rules_2026.md',
    '03_cfdi_schema.md',
    '04_data_dictionary.md',
    '05_changelog_insights.md',
    '06_workflow_mensual_sat.md',
    '07_sat_portal_filing_guide.md',
    '08_tax_balance_tracker_2026.md',
    '09_telemetry_and_indexing.md',
  ];
  for (const tw of topWiki) {
    const full = path.join(WIKI_DIR, tw);
    if (fs.existsSync(full)) ordered.push({ rel: `wiki/${tw}`, full });
  }

  const rawDir = path.join(WIKI_DIR, 'raw');
  if (fs.existsSync(rawDir)) {
    const files = fs
      .readdirSync(rawDir)
      .filter((f) => f.endsWith('.md'))
      .sort();
    for (const f of files) {
      ordered.push({ rel: `wiki/raw/${f}`, full: path.join(rawDir, f) });
    }
  }

  return ordered;
}

function buildMasterWikiBundle() {
  const files = collectWikiFiles();
  const chunks = [];

  for (const file of files) {
    const body = fs.readFileSync(file.full, 'utf8').trim();
    chunks.push(`\n\n================================================================================\n# FILE: ${file.rel}\n================================================================================\n\n${body}`);
  }

  const rawBody = chunks.join('\n');
  const sha256 = crypto.createHash('sha256').update(rawBody, 'utf8').digest('hex');

  const header = [
    `# ${MASTER_SOURCE_TITLE} — Compendio Maestro de la LLM Wiki (SAT Fiscal Toolkit)`,
    `- **Notebook ID:** \`${NOTEBOOK_UUID}\``,
    `- **Repositorio:** \`sat-fiscal-toolkit\``,
    `- **Arquitectura:** Modular LLM Wiki (\`wiki/\`, \`AGENTS.md\`, \`README.md\`)`,
    `- **Archivos Compilados:** ${files.length}`,
    `- **SHA-256:** \`${sha256}\``,
    `- **Fecha de Compilación:** ${new Date().toISOString()}`,
  ].join('\n');

  return {
    content: `${header}\n${rawBody}\n`,
    sha256,
    fileCount: files.length,
  };
}

function hasGitWikiChanges(currentSha256) {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (saved.sha256 === currentSha256) {
        return false;
      }
    }
  } catch {
    // Ignore corrupt state file
  }
  return true;
}

class McpStdioClient {
  constructor() {
    this.proc = null;
    this.buffer = '';
    this.pending = new Map();
    this.nextId = 1;
  }

  async start() {
    const isWin = process.platform === 'win32';
    const isWsl = process.platform === 'linux' && fs.existsSync('/mnt/c/Program Files/nodejs/node.exe');
    const winCachedMcp = 'C:/Users/lenin/AppData/Local/npm-cache/_npx/5ad253eb4e01e399/node_modules/@arlinamid/notebooklm-mcp/dist/index.js';

    let cmd;
    let spawnArgs = [];

    if (isWin) {
      if (fs.existsSync(winCachedMcp)) {
        cmd = 'node';
        spawnArgs = [winCachedMcp];
      } else {
        cmd = 'npx.cmd';
        spawnArgs = ['-y', '-p', '@arlinamid/notebooklm-mcp@latest', 'notebooklm-mcp'];
      }
    } else if (isWsl) {
      // Running from WSL: bridge to Windows node to leverage the authenticated Chrome profile
      cmd = '/mnt/c/Program Files/nodejs/node.exe';
      spawnArgs = [winCachedMcp];
    } else {
      cmd = 'npx';
      spawnArgs = ['-y', '-p', '@arlinamid/notebooklm-mcp@latest', 'notebooklm-mcp'];
    }

    this.proc = spawn(cmd, spawnArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });

    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      let idx;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line.startsWith('{')) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve, reject } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            else resolve(msg.result);
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    });

    this.proc.stderr.on('data', () => {});

    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'sat-wiki-sync', version: '1.0.0' },
    });
    this.notify('notifications/initialized', {});
  }

  request(method, params, timeoutMs = 180000) {
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP timeout (${timeoutMs}ms) on ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.proc.stdin.write(payload);
    });
  }

  notify(method, params) {
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  async callTool(name, argsObj, timeoutMs = 180000) {
    const res = await this.request('tools/call', { name, arguments: argsObj }, timeoutMs);
    if (res?.structuredContent) return res.structuredContent;
    const text = res?.content?.[0]?.text;
    if (text) {
      try {
        return JSON.parse(text);
      } catch {
        return { raw: text };
      }
    }
    return res;
  }

  close() {
    if (this.proc) {
      try {
        this.proc.stdin.end();
        this.proc.kill('SIGTERM');
      } catch {
        // Ignore
      }
    }
  }
}

async function main() {
  const bundle = buildMasterWikiBundle();
  console.log(`📚 Compiled ${bundle.fileCount} Wiki files (${bundle.content.length} chars, SHA-256: ${bundle.sha256.slice(0, 12)}...)`);

  if (ifChangedOnly && !hasGitWikiChanges(bundle.sha256) && !askQuestionText) {
    console.log('✅ Wiki bundle SHA-256 matches last synced state. Skipping upload.');
    process.exit(0);
  }

  if (dryRun) {
    console.log('✅ Dry-run mode complete.');
    process.exit(0);
  }

  const client = new McpStdioClient();
  let sessionId;
  try {
    await client.start();
    const health = await client.callTool('get_health', {});
    if (!health?.data?.authenticated) {
      throw new Error('notebooklm-mcp is not authenticated. Verify session or setup_auth.');
    }

    if (!ifChangedOnly || hasGitWikiChanges(bundle.sha256)) {
      console.log('🔍 Checking existing Wiki sources in Gemini Notebook...');
      const sourcesRes = await client.callTool('list_sources', { notebook_id: NOTEBOOK_ID });
      sessionId = sourcesRes?.data?.session_id || sessionId;
      const sources = sourcesRes?.data?.sources || [];
      const oldWikiSources = sources.filter(
        (s) =>
          typeof s.title === 'string' &&
          (s.title.startsWith('SAT-FISCAL-TOOLKIT-LLM-WIKI') || s.title === MASTER_SOURCE_TITLE)
      );

      console.log(`📤 Uploading ${MASTER_SOURCE_TITLE} to Gemini Notebook (${NOTEBOOK_UUID})...`);
      const addRes = await client.callTool('add_source', {
        notebook_id: NOTEBOOK_ID,
        ...(sessionId ? { session_id: sessionId } : {}),
        type: 'text',
        title: MASTER_SOURCE_TITLE,
        content: bundle.content,
      });
      sessionId = addRes?.data?.session_id || sessionId;

      if (!addRes?.success) {
        throw new Error(`Failed to upload Wiki source: ${JSON.stringify(addRes)}`);
      }
      console.log(`✅ Uploaded ${MASTER_SOURCE_TITLE} (sources: ${addRes.data?.sourceCountBefore ?? 'ok'} → ${addRes.data?.sourceCountAfter ?? 'ok'})`);

      for (const oldSrc of oldWikiSources) {
        console.log(`🧹 Removing previous Wiki snapshot: ${oldSrc.title} (${oldSrc.id})...`);
        await client.callTool('delete_source', {
          notebook_id: NOTEBOOK_ID,
          ...(sessionId ? { session_id: sessionId } : {}),
          source: oldSrc.id,
          confirm: true,
        });
      }

      fs.writeFileSync(
        STATE_FILE,
        JSON.stringify(
          {
            sha256: bundle.sha256,
            syncedAt: new Date().toISOString(),
            fileCount: bundle.fileCount,
            charCount: bundle.content.length,
          },
          null,
          2
        ),
        'utf8'
      );
      console.log(`💾 Saved state in ${STATE_FILE}`);
    }

    if (askQuestionText) {
      console.log(`💬 Asking Gemini Notebook: "${askQuestionText}"...`);
      const askRes = await client.callTool(
        'ask_question',
        {
          notebook_id: NOTEBOOK_ID,
          ...(sessionId ? { session_id: sessionId } : {}),
          question: askQuestionText,
        },
        240000
      );
      console.log('\n================ GEMINI NOTEBOOK RESPONSE ================\n');
      console.log(askRes?.data?.answer || JSON.stringify(askRes, null, 2));
      console.log('\n==========================================================\n');
    }
  } finally {
    client.close();
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(`❌ Wiki sync failed: ${err.message}`);
  process.exit(1);
});
