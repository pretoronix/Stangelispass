/**
 * Runs the workflows of the weekly job on a small project of its own.
 *
 * Needs `glob`, like the job (see .github/workflows/weekly-agents.yml):
 *   node --test agents/lib/__tests__/roadmap-sync.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SwarmOrchestrator } from '../swarm-orchestrator.js';

const CONFIG = fileURLToPath(new URL('../../config/swarm-agents.json', import.meta.url));
const ROADMAP = 'docs/planning/strategy/feature_roadmap.md';
const START = `# Plan

## ✅ Completed

### ✅ Phase 1: First (COMPLETED)
#### 1. Moon Landing ✅

### ✅ Phase 2: Second (COMPLETED)
#### 2. Time Travel ✅

## 🤖 Swarm Sync Log
`;

let root;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'roadmap-sync-'));
  await mkdir(path.join(root, path.dirname(ROADMAP)), { recursive: true });
  await mkdir(path.join(root, 'docs/features'), { recursive: true });
  await writeFile(path.join(root, ROADMAP), START);
  await writeFile(
    path.join(root, 'docs/features/ideas.md'),
    '- [ ] Paper cups\n- [ ] Paper cups\n',
  );
});
afterEach(() => rm(root, { recursive: true, force: true }));

const run = async (workflow) => {
  const orchestrator = new SwarmOrchestrator(CONFIG, root);
  await orchestrator.loadConfiguration(CONFIG);
  return orchestrator.executeWorkflow(workflow, false);
};
const withoutIdeas = () => rm(path.join(root, 'docs/features/ideas.md'));
const roadmap = () => readFile(path.join(root, ROADMAP), 'utf-8');

test('proposes each feature of the roadmap once', async () => {
  await withoutIdeas();
  const { proposals } = await run('roadmap_update');
  assert.deepEqual(proposals.map((p) => p.title).sort(), [
    'Update roadmap status for: Moon Landing',
    'Update roadmap status for: Time Travel',
  ]);
});

test('does not log status changes that it did not make', async () => {
  await withoutIdeas();
  const execution = await run('roadmap_update');
  assert.ok(execution.consensus_results.some((c) => c.approved));
  assert.deepEqual(execution.changes_applied, []);
  assert.equal(await roadmap(), START);
});

test('logs a new idea when it adds it, and only then', async () => {
  const first = await run('feature_brainstorm');
  assert.deepEqual(first.changes_applied, ['Ideas: Paper cups']);
  const content = await roadmap();
  assert.equal(content.match(/^- \[ \] Ideas: Paper cups/gm)?.length, 1);
  assert.match(content, /: Added 1 proposal to the backlog\n {2}- Ideas: Paper cups\n/);

  const second = await run('feature_brainstorm');
  assert.deepEqual(second.changes_applied, []);
  assert.equal(await roadmap(), content);
});
