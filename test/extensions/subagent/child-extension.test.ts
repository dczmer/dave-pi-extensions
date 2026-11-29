import { strictEqual, ok } from 'node:assert';
import { test, mock } from 'node:test';
import type { ExtensionAPI, ToolDefinition } from '@earendil-works/pi-coding-agent';
import childExtension from '../../../extensions/subagent/child-extension.ts';

/** Minimal fake ExtensionAPI that captures the registered tool definition. */
function registerChildTool(): ToolDefinition {
  const registerTool = mock.fn();
  childExtension({ registerTool } as unknown as ExtensionAPI);
  strictEqual(registerTool.mock.callCount(), 1, 'expected exactly one tool registration');
  const call = registerTool.mock.calls[0];
  ok(call, 'expected a captured registerTool call');
  return call.arguments[0] as ToolDefinition;
}

/** Minimal fake tool-execution context with a mocked `ui.input`. */
function createCtx(inputImpl: () => Promise<string | undefined>, hasUI = true) {
  const input = mock.fn(inputImpl);
  const ctx = { hasUI, ui: { input } };
  return { ctx: ctx as never, input };
}

const NOOP_UPDATE = () => {};

async function executeTool(
  params: { question: string },
  inputImpl: () => Promise<string | undefined>,
  hasUI = true,
): Promise<{ text: string; input: ReturnType<typeof mock.fn> }> {
  const tool = registerChildTool();
  const { ctx, input } = createCtx(inputImpl, hasUI);
  const result = await tool.execute('call-1', params, undefined as never, NOOP_UPDATE, ctx);
  const text = (result as { content: Array<{ type: string; text: string }> }).content[0]?.text;
  ok(typeof text === 'string', 'expected a text content result');
  return { text, input };
}

test('contact_supervisor embeds the question in the ui.input title argument', async () => {
  const { input } = await executeTool({ question: 'Which option?' }, async () => 'Option A');
  strictEqual(input.mock.callCount(), 1, 'expected ui.input to be called once');
  const call = input.mock.calls[0];
  ok(call, 'expected a captured ui.input call');
  const [title, placeholder] = call.arguments as [string, string];
  ok(title.includes('Which option?'), `expected question in title, got: ${title}`);
  ok(!placeholder.includes('Which option?'), 'placeholder must not carry the question');
});

test('contact_supervisor preserves multi-line questions intact in the title', async () => {
  const question = 'Which of these should I do?\n1. Option A\n2. Option B';
  const { input } = await executeTool({ question }, async () => 'Option A');
  const call = input.mock.calls[0];
  ok(call, 'expected a captured ui.input call');
  const [title] = call.arguments as [string, string];
  ok(title.includes(question), `expected full multi-line question in title, got: ${title}`);
});

test('contact_supervisor without UI returns channel-unavailable without calling ui.input', async () => {
  const { text, input } = await executeTool({ question: 'Anyone there?' }, async () => 'unused', false);
  strictEqual(text, 'No supervisor channel available.');
  strictEqual(input.mock.callCount(), 0, 'ui.input must not be called when hasUI is false');
});

test('contact_supervisor returns the supervisor answer in the reply format', async () => {
  const { text } = await executeTool({ question: 'Proceed?' }, async () => 'Yes, proceed');
  strictEqual(text, 'Supervisor reply: Yes, proceed');
});

test('contact_supervisor maps a dismissed dialog to an explicit no-answer result', async () => {
  const { text } = await executeTool({ question: 'Proceed?' }, async () => undefined);
  ok(!text.includes('Supervisor reply:'), `no-answer result must not use the reply prefix, got: ${text}`);
  ok(/no answer/i.test(text), `expected the result to state no answer was provided, got: ${text}`);
  ok(/proceed autonomously/i.test(text), `expected guidance to proceed autonomously, got: ${text}`);
  ok(
    /do not treat this as (confirmation|approval)/i.test(text),
    `expected a warning not to treat it as confirmation or approval, got: ${text}`,
  );
});

test('contact_supervisor maps an empty submission to the same no-answer result', async () => {
  const dismissed = await executeTool({ question: 'Proceed?' }, async () => undefined);
  const empty = await executeTool({ question: 'Proceed?' }, async () => '');
  strictEqual(empty.text, dismissed.text);
});

test('contact_supervisor maps a whitespace-only submission to the same no-answer result', async () => {
  const dismissed = await executeTool({ question: 'Proceed?' }, async () => undefined);
  const whitespace = await executeTool({ question: 'Proceed?' }, async () => '   \n\t ');
  strictEqual(whitespace.text, dismissed.text);
});

test('contact_supervisor rejects an empty question without showing a dialog', async () => {
  const { text, input } = await executeTool({ question: '' }, async () => 'unused');
  ok(/non-empty question/i.test(text), `expected an error requiring a non-empty question, got: ${text}`);
  strictEqual(input.mock.callCount(), 0, 'ui.input must not be called for an empty question');
});

test('contact_supervisor rejects a whitespace-only question without showing a dialog', async () => {
  const { text, input } = await executeTool({ question: '  \n ' }, async () => 'unused');
  ok(/non-empty question/i.test(text), `expected an error requiring a non-empty question, got: ${text}`);
  strictEqual(input.mock.callCount(), 0, 'ui.input must not be called for a whitespace-only question');
});
