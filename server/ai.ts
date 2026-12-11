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
  /** Force the model to answer with this tool (structured output). */
  forceTool?: string;
}

export interface ConverseResult {
  content: ContentBlock[];
  text: string;
  stopReason: string;
}

// Some newer models refuse a temperature or a forced tool. Remember per model and stop sending it.
const refuses = new Map<string, { temperature?: boolean; forceTool?: boolean }>();

export async function converse(args: ConverseArgs): Promise<ConverseResult> {
  const c = cfg();
  if (c.mock) return mockConverse(args);
  const modelId = args.modelId ?? c.chatModel;
  const no = refuses.get(modelId) ?? {};
  const started = Date.now();
  let out;
  try {
    out = await getBedrock().send(
      new ConverseCommand({
        modelId,
        system: [{ text: args.system }],
        messages: args.messages,
        inferenceConfig: { maxTokens: args.maxTokens, ...(no.temperature ? {} : { temperature: args.temperature ?? 0.3 }) },
        toolConfig: args.tools?.length
          ? { tools: args.tools, ...(args.forceTool && !no.forceTool ? { toolChoice: { tool: { name: args.forceTool } } } : {}) }
          : undefined,
      }),
      { abortSignal: AbortSignal.timeout(Math.max(1000, args.timeoutMs)) },
    );
  } catch (err) {
    const msg = String((err as Error)?.message ?? '');
    if ((err as Error)?.name === 'ValidationException') {
      const fix = { ...no };
      if (!no.temperature && /temperature|sampling|top_p/i.test(msg)) fix.temperature = true;
      else if (args.forceTool && !no.forceTool && /tool/i.test(msg)) fix.forceTool = true;
      if (fix.temperature !== no.temperature || fix.forceTool !== no.forceTool) {
        refuses.set(modelId, fix);
        return converse({ ...args, timeoutMs: args.timeoutMs - (Date.now() - started) });
      }
    }
    throw err;
  }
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
