import { ZodError, z } from 'zod';
import { toErrorResponse } from '../../http/error-handler.js';

/**
 * Il minimo di MCP (Model Context Protocol, trasporto HTTP senza sessione) che serve a Lume:
 * presentazione, elenco degli strumenti e chiamata. Una richiesta, una risposta JSON.
 */
const PROTOCOLS = ['2025-06-18', '2025-03-26'] as const;

export interface McpTool {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject;
  /** Senza effetti: Lume lo usa senza chiedere conferma. */
  readOnly: boolean;
  run: (input: unknown) => Promise<unknown>;
}

export function defineTool<Input extends z.ZodObject>(
  tool: Omit<McpTool, 'input' | 'run'> & {
    input: Input;
    run: (input: z.output<Input>) => Promise<unknown>;
  },
): McpTool {
  return { ...tool, run: (input) => tool.run(tool.input.parse(input)) };
}

const RequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  /** Assente nelle notifiche, che non hanno risposta. */
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const CallSchema = z.object({ name: z.string(), arguments: z.unknown().optional() });

interface ServerInfo {
  name: string;
  title: string;
  version: string;
  instructions: string;
}

/** null = notifica: niente da rispondere. */
export async function handleMcp(
  tools: readonly McpTool[],
  info: ServerInfo,
  message: unknown,
  onError: (error: unknown) => void = () => {},
): Promise<object | null> {
  const parsed = RequestSchema.safeParse(message);
  if (!parsed.success) return failure(null, -32600, 'Richiesta non valida');
  const { id, method, params } = parsed.data;
  if (id === undefined) return null;

  switch (method) {
    case 'initialize': {
      const { instructions, ...serverInfo } = info;
      const wanted = PROTOCOLS.find((version) => version === params?.['protocolVersion']);
      return success(id, {
        protocolVersion: wanted ?? PROTOCOLS[0],
        capabilities: { tools: {} },
        serverInfo,
        instructions,
      });
    }
    case 'ping':
      return success(id, {});
    case 'tools/list':
      return success(id, { tools: tools.map(describe) });
    case 'tools/call': {
      const call = CallSchema.safeParse(params);
      const tool = call.success && tools.find((item) => item.name === call.data.name);
      if (!tool) return failure(id, -32602, 'Strumento sconosciuto');
      try {
        return success(id, text(await tool.run(call.data.arguments ?? {})));
      } catch (error) {
        const { status, body } = toErrorResponse(error);
        if (status >= 500) onError(error);
        const reason = error instanceof ZodError ? z.prettifyError(error) : body.message;
        return success(id, { ...text({ errore: reason }), isError: true });
      }
    }
    default:
      return failure(id, -32601, 'Metodo non disponibile');
  }
}

function describe({ name, title, description, input, readOnly }: McpTool) {
  const inputSchema = z.toJSONSchema(input, { io: 'input' });
  return {
    name,
    title,
    description,
    inputSchema,
    annotations: { title, readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false },
  };
}

const text = (data: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });
const success = (id: string | number, result: object) => ({ jsonrpc: '2.0', id, result });
const failure = (id: string | number | null, code: number, message: string) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});
