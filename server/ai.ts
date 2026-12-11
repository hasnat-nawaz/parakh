// Bedrock wrapper (Converse API). The model id is an env var, so switching chat from
// Claude Haiku to Nova Lite is a settings change only. Bedrock never reads our database:
// we build the prompt here and pass the facts in.
import { ConverseCommand, type ContentBlock, type Message, type Tool } from '@aws-sdk/client-bedrock-runtime';
import { getBedrock } from './aws';
import { cfg } from './config';
import { mockConverse } from './mock';

export interface ConverseArgs {
  system: string;
  messages: Message[];
  maxTokens: number;
  temperature?: number;
  tools?: Tool[];
  timeoutMs: number;
  modelId?: string;
}

export interface ConverseResult {
  content: ContentBlock[];
  text: string;
  stopReason: string;
}

export async function converse(args: ConverseArgs): Promise<ConverseResult> {
  const c = cfg();
  if (c.mock) return mockConverse(args);
  const out = await getBedrock().send(
    new ConverseCommand({
      modelId: args.modelId ?? c.chatModel,
      system: [{ text: args.system }],
      messages: args.messages,
      inferenceConfig: { maxTokens: args.maxTokens, temperature: args.temperature ?? 0.3 },
      toolConfig: args.tools?.length ? { tools: args.tools } : undefined,
    }),
    { abortSignal: AbortSignal.timeout(Math.max(1000, args.timeoutMs)) },
  );
  const content = out.output?.message?.content ?? [];
  const text = content
    .map((b) => ('text' in b && typeof b.text === 'string' ? b.text : ''))
    .join('')
    .trim();
  return { content, text, stopReason: out.stopReason ?? 'end_turn' };
}

/** Take the first "{" to the last "}" and parse it. Returns null instead of throwing. */
export function parseJsonLoose(text: string): unknown {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(text.slice(a, b + 1));
  } catch {
    return null;
  }
}

/** WhatsApp shows *bold* but not **bold** or # headings. Clean model output for WhatsApp. */
export function toWhatsappText(s: string, max = 1200): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}
