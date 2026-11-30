import { strictEqual, deepStrictEqual } from 'node:assert';
import { mock, test } from 'node:test';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import type { ExtensionUIContext } from '@earendil-works/pi-coding-agent';
import { checkBashCommand, parseCommandStatements } from '../../../extensions/pi-gate/bash-guard.ts';
import {
  resetSessionState,
  approveBashPattern,
  setBashEnabled,
  setExternalEnabled,
} from '../../../extensions/pi-gate/session.ts';
import { withTempDir } from '../../utils/temp-dir.ts';
import {
  createQueuedUIContext,
  createAssistantMessage,
  createModelRegistryStub,
  createUIContext,
  createExtensionContext,
} from '../../utils/pi-context.ts';
import type { Model } from '@earendil-works/pi-ai';
import { createConfigResult } from './utils/config.ts';

const JUDGE_YES_RESPONSE = `VERDICT: YES
SUMMARY: Echoes the current user.
AFFECTED PATHS: none
REASON: Benign output command.`;

const fakeJudgeModel = { provider: 'p', id: 'm' } as unknown as Model<any>;

/** Queued context whose registry resolves the judge model `p/m`. */
function createJudgeUIContext() {
  return createQueuedUIContext({ modelRegistry: createModelRegistryStub({ models: [fakeJudgeModel] }) });
}

test('command allowed by config bashAllow pattern', async () => {
  const configResult = createConfigResult({
    merged: { bashAllow: ['ls *'], externalAllow: [] },
    project: { bashAllow: ['ls *'], externalAllow: [] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();
  const result = await checkBashCommand('ls -la', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test('command allowed by session approved pattern', async () => {
  resetSessionState();
  approveBashPattern('cat *');
  const configResult = createConfigResult({
    merged: { bashAllow: [], externalAllow: [] },
    project: { bashAllow: [], externalAllow: [] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();
  const result = await checkBashCommand('cat file.txt', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test('command with project files all allowed', async () => {
  const configResult = createConfigResult({
    merged: { bashAllow: ['cat *'], externalAllow: [] },
    project: { bashAllow: ['cat *'], externalAllow: [] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();
  const result = await checkBashCommand('cat main.ts', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test('command with external files all allowed', async () => {
  const configResult = createConfigResult({
    merged: { bashAllow: ['cat *'], externalAllow: ['/tmp/*'] },
    project: { bashAllow: ['cat *'], externalAllow: ['/tmp/*'] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();
  const result = await checkBashCommand('cat /tmp/foo.txt', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test('no match prompts user, allows, persists to project, recurses, succeeds', async () => {
  await withTempDir('pi-gate-', async (dir) => {
    const projectPath = join(dir, '.pi', 'pi-gate.json');
    const globalPath = join(dir, 'global.json');
    mkdirSync(dirname(projectPath), { recursive: true });

    const configResult = createConfigResult({ projectPath, globalPath });
    const ctx = createQueuedUIContext();
    ctx.queueEditor('xyz-custom-cmd *');
    ctx.queueSelect('Project');

    const result = await checkBashCommand('xyz-custom-cmd arg', dir, configResult, ctx);
    strictEqual(result, true);
    deepStrictEqual(configResult.project.bashAllow, ['xyz-custom-cmd *']);

    const saved = JSON.parse(readFileSync(projectPath, 'utf-8'));
    deepStrictEqual(saved, { bashAllow: ['xyz-custom-cmd *'], externalAllow: [] });
  });
});

test('no match prompts user, allows, persists to global, recurses, succeeds', async () => {
  await withTempDir('pi-gate-', async (dir) => {
    const projectPath = join(dir, '.pi', 'pi-gate.json');
    const globalPath = join(dir, 'global.json');
    mkdirSync(dirname(projectPath), { recursive: true });

    const configResult = createConfigResult({ projectPath, globalPath });
    const ctx = createQueuedUIContext();
    ctx.queueEditor('abc-global-test-cmd *');
    ctx.queueSelect('Global');

    const result = await checkBashCommand('abc-global-test-cmd arg', dir, configResult, ctx);
    strictEqual(result, true);
    deepStrictEqual(configResult.project.bashAllow, []);
    deepStrictEqual(configResult.global.bashAllow, ['abc-global-test-cmd *']);

    const saved = JSON.parse(readFileSync(globalPath, 'utf-8'));
    deepStrictEqual(saved, { bashAllow: ['abc-global-test-cmd *'], externalAllow: [] });
  });
});

test('no match prompts user, allows, skips persist, recurses, succeeds', async () => {
  await withTempDir('pi-gate-', async (dir) => {
    const projectPath = join(dir, '.pi', 'pi-gate.json');
    const globalPath = join(dir, 'global.json');
    mkdirSync(dirname(projectPath), { recursive: true });

    const configResult = createConfigResult({ projectPath, globalPath });
    const ctx = createQueuedUIContext();
    ctx.queueEditor('def-skip-test-cmd *');
    ctx.queueSelect('No');

    const result = await checkBashCommand('def-skip-test-cmd arg', dir, configResult, ctx);
    strictEqual(result, true);
    deepStrictEqual(configResult.project.bashAllow, []);
    deepStrictEqual(configResult.global.bashAllow, []);

    strictEqual(existsSync(projectPath), false);
    strictEqual(existsSync(globalPath), false);
  });
});

test('user denies command at prompt', async () => {
  const configResult = createConfigResult();
  const ctx = createQueuedUIContext();
  ctx.queueEditor(null);

  const result = await checkBashCommand('rm -rf /', '/fake/cwd', configResult, ctx);
  strictEqual(result, false);
});

test('user allows command but clears pattern', async () => {
  const configResult = createConfigResult();
  const ctx = createQueuedUIContext();
  ctx.queueEditor('');

  const result = await checkBashCommand('rm -rf /', '/fake/cwd', configResult, ctx);
  strictEqual(result, false);
});

test('command with no file arguments', async () => {
  const configResult = createConfigResult({
    merged: { bashAllow: ['ls *'], externalAllow: [] },
    project: { bashAllow: ['ls *'], externalAllow: [] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();
  const result = await checkBashCommand('ls -la', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test("recursion doesn't cause infinite loop", async () => {
  const configResult = createConfigResult();
  const ctx = createQueuedUIContext();
  ctx.queueEditor('custom-cmd *');
  ctx.queueSelect('No');

  const result = await checkBashCommand('custom-cmd arg', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test('parseCommandStatements: simple command', () => {
  const result = parseCommandStatements('ls -la');
  deepStrictEqual(result, ['ls -la']);
});

test('parseCommandStatements: cd && npm test', () => {
  const result = parseCommandStatements('cd /home/dave && npm test');
  deepStrictEqual(result, ['cd /home/dave', 'npm test']);
});

test('parseCommandStatements: cd /path && cmd', () => {
  const result = parseCommandStatements('cd /some/path && ls -la');
  deepStrictEqual(result, ['cd /some/path', 'ls -la']);
});

test('parseCommandStatements: semicolon separator', () => {
  const result = parseCommandStatements('cd /home; ls');
  deepStrictEqual(result, ['cd /home', 'ls']);
});

test('parseCommandStatements: multiple semicolons', () => {
  const result = parseCommandStatements('echo a; echo b; echo c');
  deepStrictEqual(result, ['echo a', 'echo b', 'echo c']);
});

test('parseCommandStatements: || separator', () => {
  const result = parseCommandStatements("cat file || echo 'not found'");
  deepStrictEqual(result, ['cat file', "echo 'not found'"]);
});

test('parseCommandStatements: mixed separators', () => {
  const result = parseCommandStatements('cd /tmp && ls || echo fail; echo done');
  deepStrictEqual(result, ['cd /tmp', 'ls', 'echo fail', 'echo done']);
});

test('parseCommandStatements: command substitution $(...)', () => {
  const result = parseCommandStatements('echo "my name is $(whoami)."');
  deepStrictEqual(result, ['echo "my name is $(whoami)."', 'whoami']);
});

test('parseCommandStatements: multiple substitutions', () => {
  const result = parseCommandStatements('echo $(date) && echo $(pwd)');
  deepStrictEqual(result, ['echo $(date)', 'date', 'echo $(pwd)', 'pwd']);
});

test('parseCommandStatements: nested substitutions', () => {
  const result = parseCommandStatements('echo $(echo $(whoami))');
  strictEqual(result, null);
});

test('parseCommandStatements: handles quoted strings with separators', () => {
  const result = parseCommandStatements('echo "foo && bar" && ls');
  deepStrictEqual(result, ['echo "foo && bar"', 'ls']);
});

test('parseCommandStatements: heredoc with && inside not split', () => {
  const cmd = `cat <<EOF
Fix bug && close issue
Handle edge; case properly
EOF`;
  const result = parseCommandStatements(cmd);
  strictEqual(result, null);
});

test('parseCommandStatements: heredoc with <<- strips leading tabs', () => {
  const cmd = `cat <<-EOF
\t\tcontent with && and ;
\tEOF`;
  const result = parseCommandStatements(cmd);
  strictEqual(result, null);
});

test('parseCommandStatements: quoted heredoc delimiter', () => {
  const cmd = `cat <<'EOF'
Fix bug && close issue
EOF`;
  const result = parseCommandStatements(cmd);
  strictEqual(result, null);
});

test('parseCommandStatements: heredoc followed by && command', () => {
  const cmd = `cat <<EOF
content
EOF && echo done`;
  const result = parseCommandStatements(cmd);
  strictEqual(result, null);
});

test('parseCommandStatements: git commit with heredoc message', () => {
  const cmd = `git commit -F - <<EOF
Fix bug && close issue

Handle edge; case properly
EOF`;
  const result = parseCommandStatements(cmd);
  strictEqual(result, null);
});

test('compound command: all statements allowed', async () => {
  const configResult = createConfigResult({
    merged: { bashAllow: ['cd *', 'ls *'], externalAllow: [] },
    project: { bashAllow: ['cd *', 'ls *'], externalAllow: [] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();
  const result = await checkBashCommand('cd subdir && ls -la', '/fake/cwd', configResult, ctx);
  strictEqual(result, true);
});

test('compound command: one statement denied', async () => {
  const configResult = createConfigResult({
    merged: { bashAllow: ['cd *'], externalAllow: [] },
    project: { bashAllow: ['cd *'], externalAllow: [] },
    global: { bashAllow: [], externalAllow: [] },
  });
  const ctx = createQueuedUIContext();

  const result = await checkBashCommand('cd /home && rm -rf /', '/fake/cwd', configResult, ctx);
  strictEqual(result, false);
});

test('unparsable command: judge YES allows without prompting', async () => {
  resetSessionState();
  const configResult = createConfigResult({
    global: { bashAllow: [], externalAllow: [], commandVerificationModel: 'p/m' },
  });
  const ctx = createJudgeUIContext();
  const outcomes: Array<{ outcome: string; details?: unknown }> = [];

  const result = await checkBashCommand('echo $(echo $(whoami))', '/fake/cwd', configResult, ctx, {
    complete: async () => createAssistantMessage(JUDGE_YES_RESPONSE),
    hooks: {
      onJudgeOutcome: (outcome, details) => outcomes.push({ outcome, details }),
    },
  });

  strictEqual(result, true);
  strictEqual(outcomes.length, 1);
  strictEqual(outcomes[0]!.outcome, 'allowed');
  strictEqual((outcomes[0]!.details as { summary: string }).summary, 'Echoes the current user.');
  strictEqual(ctx._notifications.length, 0);
});

test('unparsable command: judge NO blocks like a denied command', async () => {
  const configResult = createConfigResult({
    global: { bashAllow: [], externalAllow: [], commandVerificationModel: 'p/m' },
  });
  const ctx = createJudgeUIContext();
  const outcomes: string[] = [];

  const result = await checkBashCommand("echo 'unclosed", '/fake/cwd', configResult, ctx, {
    complete: async () => createAssistantMessage('VERDICT: NO\nSUMMARY: broken\nAFFECTED PATHS: none\nREASON: nope'),
    hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
  });

  strictEqual(result, false);
  deepStrictEqual(outcomes, ['denied']);
});

test('unparsable command: no judge configured escalates to manual confirm', async () => {
  const configResult = createConfigResult();
  const ctx = createQueuedUIContext();
  ctx.queueConfirm(true);
  const outcomes: string[] = [];

  const result = await checkBashCommand('echo $(echo $(whoami))', '/fake/cwd', configResult, ctx, {
    hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
  });

  strictEqual(result, true);
  deepStrictEqual(outcomes, ['no-judge']);
  strictEqual(ctx._notifications.length, 1);
  strictEqual(ctx._notifications[0]!.message, 'Command not parsable — manual approval required');
  strictEqual(ctx._notifications[0]!.level, 'warning');
});

test('unparsable command: judge error escalates and manual confirm decides', async () => {
  const configResult = createConfigResult({
    global: { bashAllow: [], externalAllow: [], commandVerificationModel: 'p/m' },
  });
  const ctx = createJudgeUIContext();
  ctx.queueConfirm(false);
  const outcomes: string[] = [];

  const result = await checkBashCommand('echo $(echo $(whoami))', '/fake/cwd', configResult, ctx, {
    complete: async () => {
      throw new Error('judge down');
    },
    hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
  });

  strictEqual(result, false);
  deepStrictEqual(outcomes, ['error']);
  strictEqual(ctx._notifications[0]!.message, 'Command not parsable — manual approval required');
});

test('unparsable command: judge without verdict escalates and manual confirm decides', async () => {
  const configResult = createConfigResult({
    global: { bashAllow: [], externalAllow: [], commandVerificationModel: 'p/m' },
  });
  const ctx = createJudgeUIContext();
  ctx.queueConfirm(true);
  const outcomes: string[] = [];

  const result = await checkBashCommand('echo $(echo $(whoami))', '/fake/cwd', configResult, ctx, {
    complete: async () => createAssistantMessage('hard to say'),
    hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
  });

  strictEqual(result, true);
  deepStrictEqual(outcomes, ['no-verdict']);
});

test('unparsable command: judge still runs when the bash guard is toggled off', async () => {
  resetSessionState();
  setBashEnabled(false);
  try {
    const configResult = createConfigResult({
      global: { bashAllow: [], externalAllow: [], commandVerificationModel: 'p/m' },
    });
    const ctx = createJudgeUIContext();
    const outcomes: string[] = [];

    const result = await checkBashCommand('echo $(echo $(whoami))', '/fake/cwd', configResult, ctx, {
      complete: async () => createAssistantMessage(JUDGE_YES_RESPONSE),
      hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
    });

    strictEqual(result, true);
    deepStrictEqual(outcomes, ['allowed']);
  } finally {
    resetSessionState();
  }
});

test('unknown command allowed without prompting when bash guard is disabled', async () => {
  resetSessionState();
  setBashEnabled(false);
  try {
    const configResult = createConfigResult();
    const ctx = createQueuedUIContext();
    const result = await checkBashCommand('xyz-unknown-cmd arg', '/fake/cwd', configResult, ctx);
    strictEqual(result, true);
    strictEqual(ctx._notifications.length, 0);
  } finally {
    resetSessionState();
  }
});

test('external paths inside a command still checked when bash guard is disabled', async () => {
  resetSessionState();
  setBashEnabled(false);
  try {
    const configResult = createConfigResult();
    const ctx = createQueuedUIContext();
    ctx.queueEditor(null); // reject the external-path pattern prompt
    const result = await checkBashCommand('cat /etc/passwd', '/fake/cwd', configResult, ctx);
    strictEqual(result, false);
  } finally {
    resetSessionState();
  }
});

test('external paths inside a command allowed without prompting when external guard is disabled', async () => {
  resetSessionState();
  setExternalEnabled(false);
  try {
    const configResult = createConfigResult({
      merged: { bashAllow: ['cat *'], externalAllow: [] },
      project: { bashAllow: ['cat *'], externalAllow: [] },
      global: { bashAllow: [], externalAllow: [] },
    });
    const ctx = createQueuedUIContext();
    const result = await checkBashCommand('cat /etc/passwd', '/fake/cwd', configResult, ctx);
    strictEqual(result, true);
    strictEqual(ctx._notifications.length, 0);
  } finally {
    resetSessionState();
  }
});

// ---------------------------------------------------------------------------
// cd-aware path resolution (specs/002-cd-aware-path-resolution)
// Contract rules R1–R6 from contracts/guard-decision-contract.md
// ---------------------------------------------------------------------------

/** Config with cd/touch/echo bash patterns allowed and optional external allowances. */
function createCdTrackingConfig(externalAllow: string[] = []) {
  const merged = { bashAllow: ['cd', 'cd *', 'touch *', 'echo *'], externalAllow: [...externalAllow] };
  return createConfigResult({
    merged,
    project: { bashAllow: [...merged.bashAllow], externalAllow: [...externalAllow] },
    global: { bashAllow: [], externalAllow: [] },
  });
}

/** Context whose editor records prefills and rejects (returns undefined). */
function createPrefillCaptureContext(prefills: Array<string | undefined>) {
  const ui = createUIContext({
    editor: mock.fn(async (_title: string, prefill?: string) => {
      prefills.push(prefill);
      return undefined;
    }) as unknown as ExtensionUIContext['editor'],
  });
  return createExtensionContext({ ui });
}

test('cd tracking (R2): repro — cd test && touch ../README.md resolves to the project README', async () => {
  resetSessionState();
  await withTempDir('pi-gate-', async (dir) => {
    mkdirSync(join(dir, 'test'));
    const ctx = createQueuedUIContext();
    // Empty queues: any prompt would resolve to denial, so `true` proves silence.
    const result = await checkBashCommand('cd test && touch ../README.md', dir, createCdTrackingConfig(), ctx);
    strictEqual(result, true);
    strictEqual(ctx._notifications.length, 0);
  });
});

test('cd tracking (R2): absolute cd target — ../file.txt resolves against /tmp/deep', async () => {
  resetSessionState();
  const prefills: Array<string | undefined> = [];
  const ctx = createPrefillCaptureContext(prefills);
  // '/tmp/deep' approves the cd target exactly; '../file.txt' escapes it.
  const result = await checkBashCommand(
    'cd /tmp/deep && touch ../file.txt',
    '/fake/cwd',
    createCdTrackingConfig(['/tmp/deep']),
    ctx,
  );
  strictEqual(result, false); // external-path prompt rejected
  deepStrictEqual(prefills, ['/tmp/file.txt']); // bug would resolve /fake/cwd/../file.txt
});

test('cd tracking (R1/R3): statements before cd resolve against session cwd, after against the cd target', async () => {
  resetSessionState();
  const prefills: Array<string | undefined> = [];
  const ctx = createPrefillCaptureContext(prefills);
  const result = await checkBashCommand(
    'touch ./README.md && cd /tmp/deep && touch ../file.txt',
    '/fake/cwd',
    createCdTrackingConfig(['/tmp/deep']),
    ctx,
  );
  strictEqual(result, false); // only the escaped path prompts; ./README.md stays project-local
  deepStrictEqual(prefills, ['/tmp/file.txt']);
});

test('cd tracking (R2): chained relative cds compose', async () => {
  resetSessionState();
  await withTempDir('pi-gate-', async (dir) => {
    mkdirSync(join(dir, 'a', 'b', 'c'), { recursive: true });
    const ctx = createQueuedUIContext();
    const result = await checkBashCommand('cd a && cd b/c && touch ../x', dir, createCdTrackingConfig(), ctx);
    strictEqual(result, true); // dir/a/b/x is project-local
    strictEqual(ctx._notifications.length, 0);
  });
});

/** Assert a command escalates whole to the judge instead of per-statement evaluation. */
async function assertEscalatesToJudge(command: string) {
  resetSessionState();
  const configResult = createConfigResult({
    global: { bashAllow: [], externalAllow: [], commandVerificationModel: 'p/m' },
  });
  const ctx = createJudgeUIContext();
  const outcomes: string[] = [];
  const judgedPrompts: string[] = [];

  const result = await checkBashCommand(command, '/fake/cwd', configResult, ctx, {
    complete: async (_model, context) => {
      judgedPrompts.push(JSON.stringify(context));
      return createAssistantMessage(JUDGE_YES_RESPONSE);
    },
    hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
  });

  strictEqual(result, true);
  deepStrictEqual(outcomes, ['allowed']);
  strictEqual(judgedPrompts.length, 1); // judge ran exactly once, for the whole command
  // The command text appears JSON-escaped inside the serialized judge context.
  strictEqual(judgedPrompts[0]!.includes(JSON.stringify(command).slice(1, -1)), true);
}

test('cd tracking (R4): dynamic cd target escalates to the judge', async () => {
  await assertEscalatesToJudge('cd "$(pwd)" && touch x.txt');
});

test('cd tracking (R4): cd - escalates to the judge', async () => {
  await assertEscalatesToJudge('cd - && touch x.txt');
});

test('cd tracking (R4): pushd escalates to the judge', async () => {
  await assertEscalatesToJudge('pushd /tmp && touch x.txt');
});

test('cd tracking (R4): popd escalates to the judge', async () => {
  await assertEscalatesToJudge('popd && touch x.txt');
});

test('cd tracking (R4): cd inside a subshell escalates to the judge', async () => {
  await assertEscalatesToJudge('(cd /tmp) && touch x.txt');
});

test('cd tracking (R4): untrackable cwd without a judge falls back to manual confirm', async () => {
  resetSessionState();
  const configResult = createConfigResult();
  const ctx = createQueuedUIContext();
  ctx.queueConfirm(false);
  const outcomes: string[] = [];

  const result = await checkBashCommand('cd - && touch x.txt', '/fake/cwd', configResult, ctx, {
    hooks: { onJudgeOutcome: (outcome) => outcomes.push(outcome) },
  });

  strictEqual(result, false);
  deepStrictEqual(outcomes, ['no-judge']);
  strictEqual(ctx._notifications.length, 1);
  strictEqual(
    ctx._notifications[0]!.message,
    'Command working directory not statically trackable — manual approval required',
  );
});

test('cd tracking (R5): cd inside command expansion leaves the outer cwd unchanged', async () => {
  resetSessionState();
  await withTempDir('pi-gate-', async (dir) => {
    mkdirSync(join(dir, 'sub'));
    const prefills: Array<string | undefined> = [];
    const ctx = createPrefillCaptureContext(prefills);
    // '../escape.txt' resolves against the unchanged session cwd (dir), not dir/sub.
    const result = await checkBashCommand('echo $(cd sub) && touch ../escape.txt', dir, createCdTrackingConfig(), ctx);
    strictEqual(result, false); // external-path prompt rejected
    deepStrictEqual(prefills, [join(dirname(dir), 'escape.txt')]);
  });
});

test('cd tracking (US3): relative cd with .. resolves against the sibling directory', async () => {
  resetSessionState();
  await withTempDir('pi-gate-', async (dir) => {
    mkdirSync(join(dir, 'project'));
    mkdirSync(join(dir, 'other'));
    const prefills: Array<string | undefined> = [];
    const ctx = createPrefillCaptureContext(prefills);
    // '../other' is external to dir/project and not allow-listed, so the cd
    // itself prompts; the prefill proves the resolution base.
    const result = await checkBashCommand(
      'cd ../other && touch x.txt',
      join(dir, 'project'),
      createCdTrackingConfig(),
      ctx,
    );
    strictEqual(result, false);
    deepStrictEqual(prefills, [join(dir, 'other')]);
  });
});

test('cd tracking (US3): cd ~/projects resolves against the home directory', async () => {
  resetSessionState();
  const prefills: Array<string | undefined> = [];
  const ctx = createPrefillCaptureContext(prefills);
  // '~/projects' expands to $HOME/projects (external), so the cd prompts.
  const result = await checkBashCommand('cd ~/projects && touch x.txt', '/fake/cwd', createCdTrackingConfig(), ctx);
  strictEqual(result, false);
  deepStrictEqual(prefills, [join(homedir(), 'projects')]);
});

test('cd tracking (US3): bare cd resolves against the home directory', async () => {
  resetSessionState();
  const prefills: Array<string | undefined> = [];
  const ctx = createPrefillCaptureContext(prefills);
  // Bare `cd` goes to $HOME; the subsequent touch resolves there.
  const result = await checkBashCommand('cd && touch x.txt', '/fake/cwd', createCdTrackingConfig(), ctx);
  strictEqual(result, false);
  deepStrictEqual(prefills, [join(homedir(), 'x.txt')]);
});
