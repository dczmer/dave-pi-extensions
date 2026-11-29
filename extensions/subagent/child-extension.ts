/**
 * Companion extension injected into subagent child processes via `--extension`.
 *
 * Registers the child-only `contact_supervisor` tool. In the child's RPC mode,
 * `ctx.ui.input` emits an `extension_ui_request` on stdout and blocks; the
 * parent's runner relays it to the primary session's TUI and writes the
 * response back to the child's stdin. No separate channel needed.
 */
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';

/**
 * Register the child-only `contact_supervisor` tool with the subagent child session.
 *
 * @param pi - The pi extension API of the child process.
 */
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: 'contact_supervisor',
    label: 'Contact Supervisor',
    description:
      'Ask the supervising pi session a question when blocked (e.g. an ambiguity, ' +
      'a destructive action you are unsure about). Blocks until the supervisor answers.',
    parameters: Type.Object({
      question: Type.String({ description: 'The question to ask the supervisor' }),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!ctx.hasUI) {
        return { content: [{ type: 'text', text: 'No supervisor channel available.' }], details: undefined };
      }
      if (params.question.trim() === '') {
        return {
          content: [
            {
              type: 'text',
              text: 'Invalid question: a non-empty question is required. Retry with the actual question you need answered.',
            },
          ],
          details: undefined,
        };
      }
      // The question goes in the title: pi's ExtensionInputComponent never
      // renders the placeholder argument, so it must not carry content.
      const answer = await ctx.ui.input(`Subagent asks: ${params.question}`, 'Type your answer');
      if (answer === undefined || answer.trim() === '') {
        return {
          content: [
            {
              type: 'text',
              text:
                'No answer from supervisor (question dismissed or empty response). ' +
                'Proceed autonomously with your best judgment; do not treat this as confirmation or approval.',
            },
          ],
          details: undefined,
        };
      }
      return { content: [{ type: 'text', text: `Supervisor reply: ${answer}` }], details: undefined };
    },
  });
}
