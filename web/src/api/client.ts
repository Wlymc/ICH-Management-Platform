import type {
  ChatLink,
  ChatResponse,
  ChatSource,
  ExploreData,
  ExploreScope,
  FilterOptions,
  HomeData,
  InheritorDetailData,
  InheritorSummary,
  ModelGalleryData,
  NarrationData,
  Organization,
  OrganizationDetailData,
  Paginated,
  ProjectDetailData,
  ProjectSummary,
  VisitGuideData,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE || '/api/public').replace(/\/$/, '');

interface ApiEnvelope<T> {
  ok: boolean;
  data: T;
  error: string | null;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });
  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(`服务器返回异常（HTTP ${response.status}）`, response.status);
  }
  if (!response.ok || !payload?.ok) {
    throw new ApiError(payload?.error || `请求失败（HTTP ${response.status}）`, response.status);
  }
  return payload.data;
}

function queryParams(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  });
  const query = params.toString();
  return query ? `?${query}` : '';
}

export type QueryValues = Record<string, string | number | undefined>;

export interface ChatStreamHandlers {
  onStage?: (stage: { key: string; label: string }) => void;
  onDelta?: (text: string) => void;
  onSources?: (payload: { sources: ChatSource[]; links: ChatLink[] }) => void;
}

interface ChatRequest {
  message: string;
  sessionId: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: { page: string; projectId?: number; projectName?: string };
}

interface ChatFinalPayload {
  ok?: boolean;
  kind?: 'answer' | 'query';
  degraded?: boolean;
  reason?: string;
  error?: string;
  reply?: string;
}

async function streamChat(
  body: ChatRequest,
  handlers: ChatStreamHandlers = {},
): Promise<ChatResponse> {
  let emitted = false;
  try {
    const response = await fetch(`${API_BASE}/ai/chat/stream`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      let message = `请求失败（HTTP ${response.status}）`;
      try {
        const payload = (await response.json()) as ApiEnvelope<unknown>;
        if (payload?.error) message = payload.error;
      } catch {
        // Keep the HTTP fallback message.
      }
      throw new ApiError(message, response.status);
    }
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!response.body || !contentType.includes('text/event-stream')) {
      throw new ApiError('服务器未返回流式响应', response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let streamed = '';
    let sources: ChatSource[] = [];
    let links: ChatLink[] = [];
    let final: ChatFinalPayload | null = null;

    const handleBlock = (block: string) => {
      let event = 'message';
      const dataLines: string[] = [];
      for (const rawLine of block.split(/\r?\n/)) {
        const line = rawLine.trimEnd();
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) return;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
      } catch {
        return;
      }
      if (event === 'stage') {
        handlers.onStage?.({
          key: String(payload.key || ''),
          label: String(payload.label || ''),
        });
      } else if (event === 'delta') {
        const text = String(payload.text || '');
        if (text) {
          emitted = true;
          streamed += text;
          handlers.onDelta?.(text);
        }
      } else if (event === 'sources') {
        sources = Array.isArray(payload.sources) ? (payload.sources as ChatSource[]) : [];
        links = Array.isArray(payload.links) ? (payload.links as ChatLink[]) : [];
        handlers.onSources?.({ sources, links });
      } else if (event === 'done') {
        final = payload as ChatFinalPayload;
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || '';
      for (const block of blocks) handleBlock(block);
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleBlock(buffer);

    const finalPayload = final as ChatFinalPayload | null;
    if (!finalPayload) throw new ApiError('流式连接提前结束', 502);
    if (finalPayload.ok === false) {
      throw new ApiError(
        finalPayload.error || '小遗暂时无法回答。',
        502,
      );
    }
    return {
      reply: String(finalPayload.reply || streamed),
      kind: finalPayload.kind || 'answer',
      sources,
      links,
      degraded: Boolean(finalPayload.degraded),
      reason: String(finalPayload.reason || ''),
    };
  } catch (error) {
    if (!emitted) return request<ChatResponse>('/ai/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    throw error;
  }
}

export const publicApi = {
  home: () => request<HomeData>('/home'),
  models: () => request<ModelGalleryData>('/models'),
  options: () => request<FilterOptions>('/options'),
  projects: (query: QueryValues = {}) =>
    request<Paginated<ProjectSummary>>(`/projects${queryParams(query)}`),
  project: (id: number) => request<ProjectDetailData>(`/projects/${id}`),
  inheritors: (query: QueryValues = {}) =>
    request<Paginated<InheritorSummary>>(`/inheritors${queryParams(query)}`),
  inheritor: (id: number) => request<InheritorDetailData>(`/inheritors/${id}`),
  organizations: (query: QueryValues = {}) =>
    request<Paginated<Organization>>(`/organizations${queryParams(query)}`),
  visitGuide: () => request<VisitGuideData>('/visit'),
  organization: (id: number) => request<OrganizationDetailData>(`/organizations/${id}`),
  explore: (scope: ExploreScope = 'official') =>
    request<ExploreData>(`/explore?scope=${scope}`),
  chat: (body: ChatRequest) =>
    request<ChatResponse>('/ai/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  chatStream: (body: ChatRequest, handlers?: ChatStreamHandlers) =>
    streamChat(body, handlers),
  narrate: (projectId: number, mode: 'brief' | 'detailed' | 'child') =>
    request<NarrationData>(`/ai/narrate?project_id=${projectId}&mode=${mode}`),
};
