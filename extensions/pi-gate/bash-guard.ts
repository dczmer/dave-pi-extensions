import { parseBashCommand, collectStatements, extractPathsFromAST, commandText } from '../../src/bash-parser.ts';
import type {
  AstNode,
  AstScript,
  AstCommand,
  AstWord,
  AstCommandExpansion,
  AstLogicalExpression,
  AstPipeline,
  AstFor,
  AstIf,
} from '../../src/bash-parser.ts';
import type { ConfigResult } from './config.ts';
import { saveConfig } from './config.ts';
import { getApprovedBashPatterns, approveBashPattern, isBashEnabled } from './session.ts';
import { matchesGlob } from './matcher.ts';
import { extractPathsFromCommand, normalizePath } from './guards.ts';
import { checkFileAccess } from './file-access.ts';
import { promptPattern, confirmAddToConfigWithTarget } from './prompts.ts';
import type { ExtensionContext } from './prompts.ts';
import { judgeBashCommand } from './judge.ts';
import type { Completer, JudgeOutcome, JudgeVerdictDetails } from './judge.ts';

// ---------------------------------------------------------------------------
// Command parsing
// ---------------------------------------------------------------------------

/**
 * Parse a bash command into individual logical statements.
 *
 * @param command - Raw bash command string.
 * @returns Array of statement text strings, or `null` if parsing failed
 *          (including when heredocs are present, which are not supported).
 */
export function parseCommandStatements(command: string): string[] | null {
  if (command.includes('<<')) return null;
  try {
    const ast = parseBashCommand(command);
    return collectStatements(command, ast);
  } catch {
    return null;
  }
}

/** A statement with its AST node for richer inspection (path extraction). */
export interface StatementEntry {
  text: string;
  cmd: AstCommand | null; // null for raw subshell text
  /** True when the statement appears under a `Subshell` node. */
  inSubshell: boolean;
}

/** Like parseCommandStatements but retains AST nodes for each statement. */
function parseStatementEntries(command: string): StatementEntry[] | null {
  if (command.includes('<<')) return null;

  let ast: AstScript;
  try {
    ast = parseBashCommand(command);
  } catch {
    return null;
  }

  const entries: StatementEntry[] = [];
  const seenSubs = new Set<string>();

  function walk(node: AstNode, inSubshell: boolean): void {
    if (node.type === 'Script' || node.type === 'CompoundList') {
      for (const c of (node as AstScript).commands) walk(c, inSubshell);
      return;
    }

    if (node.type === 'Command') {
      const cmd = node as AstCommand;
      const text = commandText(command, cmd);
      if (text) entries.push({ text, cmd, inSubshell });

      // Emit raw subshell texts
      if (cmd.suffix) {
        for (const s of cmd.suffix) {
          if (s.type !== 'Word') continue;
          const w = s as AstWord;
          if (!w.expansion) continue;
          for (const exp of w.expansion) {
            if (exp.type !== 'CommandExpansion') continue;
            const ce = exp as AstCommandExpansion;
            if (!seenSubs.has(ce.command)) {
              seenSubs.add(ce.command);
              entries.push({ text: ce.command, cmd: null, inSubshell });
            }
          }
        }
      }
      return;
    }

    if (node.type === 'LogicalExpression') {
      const le = node as AstLogicalExpression;
      walk(le.left, inSubshell);
      walk(le.right, inSubshell);
      return;
    }

    if (node.type === 'Pipeline') {
      for (const c of (node as AstPipeline).commands) walk(c, inSubshell);
      return;
    }

    if (node.type === 'For' || node.type === 'While' || node.type === 'Until') {
      walk((node as AstFor).do, inSubshell);
      return;
    }

    if (node.type === 'If') {
      const ifn = node as AstIf;
      walk(ifn.then, inSubshell);
      if (ifn.else) walk(ifn.else, inSubshell);
      return;
    }

    if (node.type === 'Subshell') {
      // A cd inside a subshell cannot affect the parent shell's cwd; flag the
      // entry so cd statements under it escalate instead of being tracked.
      walk((node as unknown as { list: AstNode }).list, true);
      return;
    }

    if (node.type === 'Function') {
      walk((node as unknown as { body: AstNode }).body, inSubshell);
      return;
    }
  }

  walk(ast, false);
  return entries;
}

// ---------------------------------------------------------------------------
// cd-aware effective-cwd tracking
// ---------------------------------------------------------------------------

/** Outcome of inspecting a statement for working-directory impact. */
export type CdResolution =
  | { kind: 'not-cd' }
  | { kind: 'resolvable'; dir: string }
  | { kind: 'untrackable' }
  | { kind: 'ignored-subshell-cd' };

/**
 * Classify a statement entry's working-directory impact.
 *
 * A plain `cd` with a statically resolvable target (absolute, relative,
 * `~`/`~/path`, or bare `cd` for the home directory) yields
 * `resolvable(dir)` with `dir` normalized to an absolute path against the
 * current effective cwd. Any other cwd-changing construct — dynamic targets
 * (expansion, substitution, glob), `cd -`, `pushd`/`popd`, prefix
 * assignments, redirects, or a `cd` under a subshell node — yields
 * `untrackable`. A `cd` inside a command-expansion subshell (`cmd === null`
 * raw text) yields `ignored-subshell-cd` because it statically cannot affect
 * the parent shell.
 *
 * @param entry - Statement entry produced by `parseStatementEntries`.
 * @param effectiveCwd - Working directory in effect before this statement.
 * @returns The statement's cwd impact.
 */
export function classifyCdImpact(entry: StatementEntry, effectiveCwd: string): CdResolution {
  if (entry.cmd === null) {
    return /^cd(\s|$)/.test(entry.text) ? { kind: 'ignored-subshell-cd' } : { kind: 'not-cd' };
  }

  const cmd = entry.cmd;
  const name = cmd.name?.text;
  if (name === 'pushd' || name === 'popd') return { kind: 'untrackable' };
  if (name !== 'cd') return { kind: 'not-cd' };
  if (entry.inSubshell) return { kind: 'untrackable' };

  // Prefix assignments (FOO=1 cd x) or redirects make this a non-plain cd.
  const prefix = (cmd as { prefix?: unknown[] }).prefix;
  if (prefix && prefix.length > 0) return { kind: 'untrackable' };

  const suffix = cmd.suffix ?? [];
  if (suffix.some((s) => s.type !== 'Word')) return { kind: 'untrackable' };
  const words = suffix as AstWord[];

  // Bare `cd` goes to the home directory; `normalizePath('~', …)` expands it.
  if (words.length === 0) return { kind: 'resolvable', dir: normalizePath('~', effectiveCwd) };
  if (words.length > 1) return { kind: 'untrackable' };

  const target = words[0]!;
  if (target.expansion && target.expansion.length > 0) return { kind: 'untrackable' };
  const text = target.text;
  if (text.startsWith('-')) return { kind: 'untrackable' }; // cd - and options
  if (/[*?[]/.test(text)) return { kind: 'untrackable' }; // glob targets
  return { kind: 'resolvable', dir: normalizePath(text, effectiveCwd) };
}

// ---------------------------------------------------------------------------
// Command checking
// ---------------------------------------------------------------------------

/** Transcript-logging hooks for judge outcomes. */
export interface BashGuardHooks {
  /** Called with each judge outcome that has a transcript message. */
  onJudgeOutcome?(outcome: JudgeOutcome, details?: JudgeVerdictDetails, error?: string): void;
}

/** Optional dependencies for {@link checkBashCommand}. */
export interface BashGuardOptions {
  /** Injected judge completer (tests). */
  complete?: Completer;
  /** Called with each judge outcome that has a transcript message. */
  hooks?: BashGuardHooks;
}

async function checkSingleCommand(
  command: string,
  effectiveCwd: string,
  projectCwd: string,
  configResult: ConfigResult,
  ctx: ExtensionContext,
  cmdNode?: AstCommand,
): Promise<boolean> {
  const config = configResult.merged;
  const allPatterns = [...config.bashAllow, ...getApprovedBashPatterns()];
  // When the bash guard is toggled off, treat every command as matched; file
  // paths inside the command are still checked by the external-path guard.
  const hasMatch = !isBashEnabled() || allPatterns.some((p) => matchesGlob(command, p));

  if (!hasMatch) {
    const pattern = await promptPattern(command, 'Allow command pattern (Esc to reject)', ctx);
    if (!pattern) return false;

    approveBashPattern(pattern);

    const addResult = await confirmAddToConfigWithTarget('bashAllow', ctx, pattern);
    if (addResult.confirmed) {
      if (addResult.target === 'project') {
        configResult.project.bashAllow.push(pattern);
        saveConfig(configResult.project, configResult.projectPath);
      } else {
        configResult.global.bashAllow.push(pattern);
        saveConfig(configResult.global, configResult.globalPath);
      }
      configResult.merged.bashAllow.push(pattern);
    }

    return checkSingleCommand(command, effectiveCwd, projectCwd, configResult, ctx, cmdNode);
  }

  // Extract file paths: prefer AST when available, fall back to string tokenizer
  const paths = cmdNode ? extractPathsFromAST(cmdNode) : extractPathsFromCommand(command);

  for (const filePath of paths) {
    // Resolve against the effective cwd, but classify project-vs-external
    // against the session cwd (the project root).
    const resolved = normalizePath(filePath, effectiveCwd);
    const allowed = await checkFileAccess(resolved, projectCwd, configResult, ctx);
    if (!allowed) {
      ctx.ui.notify(`Blocked: file ${filePath} in command denied`, 'warning');
      return false;
    }
  }

  return true;
}

/**
 * Check whether a bash tool call should be allowed.
 *
 * Splits the command into individual statements, matches each against
 * configured and session bash-allow globs, prompts the user for new commands,
 * and recursively checks any file paths referenced by the command against the
 * file-access policy.
 *
 * An effective working directory is tracked across statements: relative
 * paths are resolved against the directory in effect at each statement, and
 * a statically resolvable plain `cd` updates it for subsequent statements.
 * When the cwd cannot be statically tracked (dynamic `cd` target, `cd -`,
 * `pushd`/`popd`, or `cd` inside a subshell), the whole command escalates to
 * the judge/manual-approval path.
 *
 * @param command - Raw bash command string.
 * @param cwd - Project working directory.
 * @param configResult - Loaded & merged pi-gate config.
 * @param ctx - Pi extension context providing UI and persistence helpers.
 * @param options - Optional injected judge completer and logging hooks.
 * @returns `true` if all statements and their file references are allowed.
 */
export async function checkBashCommand(
  command: string,
  cwd: string,
  configResult: ConfigResult,
  ctx: ExtensionContext,
  options: BashGuardOptions = {},
): Promise<boolean> {
  /** Escalate the whole command to the judge, falling back to manual approval. */
  const escalate = async (notice: string, confirmTitle: string, confirmMessage: string): Promise<boolean> => {
    const result = await judgeBashCommand(command, cwd, configResult, ctx, {
      ...(options.complete ? { complete: options.complete } : {}),
    });
    if (result.outcome) options.hooks?.onJudgeOutcome?.(result.outcome, result.details, result.error);
    if (result.decision === 'allow') return true;
    if (result.decision === 'deny') return false;

    ctx.ui.notify(notice, 'warning');
    return ctx.ui.confirm(confirmTitle, confirmMessage + command);
  };

  const entries = parseStatementEntries(command);
  if (entries === null) {
    return escalate(
      'Command not parsable — manual approval required',
      'pi-gate: unparsable command',
      'Could not parse command. Allow anyway?\n\n',
    );
  }

  let effectiveCwd = cwd;
  for (const entry of entries) {
    const cd = classifyCdImpact(entry, effectiveCwd);
    if (cd.kind === 'untrackable') {
      return escalate(
        'Command working directory not statically trackable — manual approval required',
        'pi-gate: untrackable working directory',
        'Could not statically track the working directory. Allow anyway?\n\n',
      );
    }

    const allowed = await checkSingleCommand(entry.text, effectiveCwd, cwd, configResult, ctx, entry.cmd ?? undefined);
    if (!allowed) return false;

    // A resolvable cd updates the cwd for subsequent statements only.
    if (cd.kind === 'resolvable') effectiveCwd = cd.dir;
  }

  return true;
}
