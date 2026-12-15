import { supabase, supabasePublicKey, supabaseUrl } from './supabase';

export type ApiResult<T = any> = T & { ok: boolean };

async function parseResponse<T>(response: Response): Promise<ApiResult<T>> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    const error = new Error(payload.error || `Error ${response.status}`) as Error & { code?: string; status?: number };
    error.code = payload.code;
    error.status = response.status;
    throw error;
  }
  return payload as ApiResult<T>;
}

export async function portalApi<T = any>(action: string, body: Record<string, unknown> = {}, token?: string | null): Promise<ApiResult<T>> {
  if (!supabaseUrl || !supabasePublicKey) throw new Error('La aplicación todavía no está conectada a Supabase.');
  const response = await fetch(`${supabaseUrl}/functions/v1/portal`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabasePublicKey,
      Authorization: `Bearer ${supabasePublicKey}`,
      ...(token ? { 'x-portal-session': token } : {}),
    },
    body: JSON.stringify({ action, ...body }),
  });
  return parseResponse<T>(response);
}

export async function adminApi<T = any>(
  action: string,
  body: Record<string, unknown> = {},
  extraHeaders: Record<string, string> = {},
): Promise<ApiResult<T>> {
  const emailSession = sessionStorage.getItem('ticketbaxe_admin_email_session');
  const headers = {
    ...(emailSession ? { 'x-admin-email-session': emailSession } : {}),
    ...extraHeaders,
  };
  const { data, error } = await supabase.functions.invoke('admin', { body: { action, ...body }, headers });
  if (error) {
    // FunctionsHttpError keeps the Edge Function Response in error.context.
    // Read a clone so the SDK's original response remains untouched.
    const responseContext = (error as Error & { context?: unknown }).context;
    let errorPayload: { error?: unknown; code?: unknown } | null = null;
    let responseStatus: number | undefined;

    if (responseContext instanceof Response) {
      responseStatus = responseContext.status;
      errorPayload = await responseContext.clone().json().catch(() => null);
    }

    const detail = typeof errorPayload?.error === 'string'
      ? errorPayload.error
      : typeof data?.error === 'string'
        ? data.error
        : error.message;

    const surfacedError = new Error(detail || 'No se pudo completar la operación.') as Error & {
      code?: string;
      status?: number;
    };
    if (typeof errorPayload?.code === 'string') surfacedError.code = errorPayload.code;
    if (responseStatus !== undefined) surfacedError.status = responseStatus;
    throw surfacedError;
  }
  if (data?.ok === false) throw new Error(data.error || 'No se pudo completar la operación.');
  return data as ApiResult<T>;
}
