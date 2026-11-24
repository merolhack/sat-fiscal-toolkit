#!/usr/bin/env node
/**
 * Purges failed or orphaned sources from the canonical Gemini Notebook (435c9e9d-043d-4be8-b175-2f179b116dbd).
 */

import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

const NOTEBOOK_ID = 'sat-fiscal-toolkit';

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
      clientInfo: { name: 'sat-purge-client', version: '1.0.0' },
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

async function run() {
  console.log('🚀 Conectando a NotebookLM MCP...');
  const client = new McpStdioClient();
  try {
    await client.start();
    const health = await client.callTool('get_health', {});
    console.log('🩺 Health check:', health?.data?.status, 'Auth:', health?.data?.authenticated);
    if (!health?.data?.authenticated) {
      throw new Error('NotebookLM no está autenticado.');
    }

    console.log('📋 Listando fuentes de sat-fiscal-toolkit...');
    const listRes = await client.callTool('list_sources', { notebook_id: NOTEBOOK_ID });
    const allSources = listRes?.data?.sources || [];
    console.log(`📊 Total fuentes actuales en notebook: ${allSources.length}`);

    const toDelete = allSources.filter((s) => {
      if (s.status === 'failed') return true;
      if (!s.id) return false;
      return false;
    });

    console.log(`🎯 Fuentes fallidas identificadas para eliminación: ${toDelete.length}`);
    if (toDelete.length === 0) {
      console.log('✅ No hay fuentes basura por eliminar. El cuaderno está limpio.');
      return;
    }

    const deleteIds = toDelete.map((s) => s.id).filter(Boolean);
    console.log(`🧹 Iniciando purga por lotes...`);

    const BATCH_SIZE = 40;
    for (let i = 0; i < deleteIds.length; i += BATCH_SIZE) {
      const chunk = deleteIds.slice(i, i + BATCH_SIZE);
      console.log(`🗑️ Eliminando lote ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(deleteIds.length / BATCH_SIZE)} (${chunk.length} fuentes)...`);
      await client.callTool('delete_source', {
        notebook_id: NOTEBOOK_ID,
        source: chunk.join(','),
        confirm: true,
      });
    }

    console.log('🔄 Verificando estado final...');
    const finalList = await client.callTool('list_sources', { notebook_id: NOTEBOOK_ID });
    const remaining = finalList?.data?.sources || [];
    console.log(`🎉 Limpieza concluida! Total fuentes restantes: ${remaining.length}`);
  } catch (err) {
    console.error('❌ Error durante la purga:', err.message);
  } finally {
    client.close();
  }
}

run();
