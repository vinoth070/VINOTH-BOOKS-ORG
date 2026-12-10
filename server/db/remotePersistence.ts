import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface PersistenceStatus {
  backend: 'firestore' | 'supabase' | 'persistent-disk' | 'local-file';
  durable: boolean;
  dataDir: string;
  renderDetected: boolean;
  hydratedFromRemote: boolean;
  startupFailed?: boolean;
  pendingWrites?: number;
  lastSyncedAt?: string;
  lastError?: string;
}

export class RemotePersistenceError extends Error {
  status?: number;
  transient: boolean;
  code?: string;

  constructor(
    message: string,
    options: { status?: number; transient: boolean; code?: string }
  ) {
    super(message);
    this.name = 'RemotePersistenceError';
    this.status = options.status;
    this.transient = options.transient;
    this.code = options.code;
  }
}

const REMOTE_REQUEST_TIMEOUT_MS = 12_000;

interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
}

const DEFAULT_SUPABASE_STATE_TABLE = 'vinoth_app_state';

let cachedAccessToken: { token: string; expiresAt: number } | null = null;
let cachedInlineSaRaw: string | undefined;
let cachedInlineSaValue: ServiceAccountJson | null = null;
let resolvedSupabaseTableOverride: string | null = null;

function isTransientHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function isTransientError(err: unknown): boolean {
  if (err instanceof RemotePersistenceError) {
    return err.transient;
  }
  if (err instanceof SyntaxError) {
    return false;
  }
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') return true;
    const msg = err.message.toLowerCase();
    if (
      msg.includes('fetch failed') ||
      msg.includes('network') ||
      msg.includes('econnreset') ||
      msg.includes('econnrefused') ||
      msg.includes('etimedout') ||
      msg.includes('enotfound') ||
      msg.includes('socket') ||
      msg.includes('timed out')
    ) {
      return true;
    }
  }
  return false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REMOTE_REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new RemotePersistenceError(
        `Remote persistence request timed out after ${timeoutMs}ms.`,
        { transient: true, code: 'TIMEOUT' }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new RemotePersistenceError(`Remote persistence network error: ${msg}`, {
      transient: isTransientError(err),
      code: 'NETWORK_ERROR',
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractErrorDetails(rawText: string): { summary: string; code?: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return { summary: 'Empty response body' };
  try {
    const parsed = JSON.parse(trimmed) as {
      code?: string;
      message?: string;
      details?: string | null;
      hint?: string | null;
      error?: { message?: string; status?: string };
    };
    const parts: string[] = [];
    if (parsed.code) parts.push(`[${parsed.code}]`);
    if (parsed.message) parts.push(parsed.message);
    else if (parsed.error?.message) parts.push(parsed.error.message);
    if (parsed.hint) parts.push(`Hint: ${parsed.hint}`);
    if (parsed.details) parts.push(`Details: ${parsed.details}`);
    if (parts.length > 0) {
      return {
        summary: parts.join(' ').slice(0, 260),
        code: parsed.code || parsed.error?.status,
      };
    }
  } catch {
    // Plain text response
  }
  return { summary: trimmed.slice(0, 220) };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTransientRetry<T>(
  operation: () => Promise<T>,
  options: { maxAttempts: number; baseDelayMs: number; label: string }
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts);
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const shouldRetry = attempt < maxAttempts && isTransientError(err);
      if (!shouldRetry) {
        throw err;
      }
      const backoff = Math.min(4_000, options.baseDelayMs * Math.pow(2, attempt - 1));
      const jitter = Math.floor(Math.random() * 120);
      const waitMs = backoff + jitter;
      console.warn(
        `[VINOTH BOOKS] Transient error during ${options.label} (attempt ${attempt}/${maxAttempts}), retrying in ${waitMs}ms:`,
        err instanceof Error ? err.message : String(err)
      );
      await sleep(waitMs);
    }
  }
  throw lastError;
}

function readFirebaseConfig(): { projectId?: string; firestoreDatabaseId?: string } {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
    }
  } catch {
    // Ignore parse error
  }
  return {};
}

function loadServiceAccount(): ServiceAccountJson | null {
  const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineJson) {
    if (cachedInlineSaRaw === inlineJson) {
      if (cachedInlineSaValue) return cachedInlineSaValue;
    } else {
      cachedInlineSaRaw = inlineJson;
      cachedInlineSaValue = null;
      if (inlineJson.startsWith('{')) {
        try {
          const parsed = JSON.parse(inlineJson) as ServiceAccountJson;
          if (parsed.client_email && parsed.private_key) {
            cachedInlineSaValue = {
              ...parsed,
              private_key: parsed.private_key.replace(/\\n/g, '\n'),
            };
            return cachedInlineSaValue;
          }
        } catch {
          console.warn(
            '[VINOTH BOOKS] Ignoring malformed FIREBASE_SERVICE_ACCOUNT_JSON; expected a valid JSON service account object.'
          );
        }
      } else {
        console.warn(
          '[VINOTH BOOKS] Ignoring FIREBASE_SERVICE_ACCOUNT_JSON because it is not a JSON service account object.'
        );
      }
    }
  }

  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credPath && fs.existsSync(credPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(credPath, 'utf8')) as ServiceAccountJson;
      if (parsed.client_email && parsed.private_key) {
        return {
          ...parsed,
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
    } catch (err) {
      console.error('[VINOTH BOOKS] Failed reading GOOGLE_APPLICATION_CREDENTIALS:', err);
    }
  }

  return null;
}

async function getGoogleAccessToken(sa: ServiceAccountJson): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > nowSec + 60) {
    return cachedAccessToken.token;
  }

  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  ).toString('base64url');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(sa.private_key, 'base64url');
  const assertion = `${header}.${claim}.${signature}`;

  const resp = await fetchWithTimeout(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    const { summary, code } = extractErrorDetails(text);
    throw new RemotePersistenceError(
      `Google OAuth token exchange failed (${resp.status}): ${summary}`,
      { status: resp.status, transient: isTransientHttpStatus(resp.status), code }
    );
  }

  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new RemotePersistenceError('Google OAuth response did not include an access_token.', {
      transient: false,
    });
  }

  cachedAccessToken = {
    token: data.access_token,
    expiresAt: nowSec + (data.expires_in || 3500),
  };
  return data.access_token;
}

function getFirestoreDocumentUrl(sa: ServiceAccountJson): string {
  const fbCfg = readFirebaseConfig();
  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    fbCfg.projectId ||
    sa.project_id ||
    '';
  const databaseId =
    process.env.FIRESTORE_DATABASE_ID?.trim() ||
    fbCfg.firestoreDatabaseId ||
    '(default)';
  if (!projectId) {
    throw new RemotePersistenceError(
      'Firebase projectId could not be resolved for Firestore persistence.',
      { transient: false }
    );
  }
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/serverState/vinoth_books_store`;
}

function getSupabaseServerConfig(): { url: string; serviceRoleKey: string; table: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceRoleKey) return null;
  const configuredTable = (process.env.SUPABASE_STATE_TABLE || DEFAULT_SUPABASE_STATE_TABLE).trim();
  const table = resolvedSupabaseTableOverride || configuredTable || DEFAULT_SUPABASE_STATE_TABLE;
  return { url, serviceRoleKey, table };
}

export function detectConfiguredRemoteBackend(): 'firestore' | 'supabase' | null {
  if (loadServiceAccount()) return 'firestore';
  if (getSupabaseServerConfig()) return 'supabase';
  return null;
}

export async function readRemoteSnapshot(options?: {
  maxAttempts?: number;
  baseDelayMs?: number;
}): Promise<{ found: boolean; json?: string }> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 400;

  const sa = loadServiceAccount();
  if (sa) {
    return withTransientRetry(
      async () => {
        const token = await getGoogleAccessToken(sa);
        const url = getFirestoreDocumentUrl(sa);
        const resp = await fetchWithTimeout(url, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.status === 404) {
          return { found: false };
        }
        if (!resp.ok) {
          const text = await resp.text();
          const { summary, code } = extractErrorDetails(text);
          throw new RemotePersistenceError(`Firestore read failed (${resp.status}): ${summary}`, {
            status: resp.status,
            transient: isTransientHttpStatus(resp.status),
            code,
          });
        }
        const doc = (await resp.json()) as {
          fields?: {
            payload?: { stringValue?: string };
          };
        };
        const payload = doc.fields?.payload?.stringValue;
        if (!payload) {
          throw new RemotePersistenceError(
            'Firestore state document exists but has an empty payload.',
            { transient: false, code: 'EMPTY_PAYLOAD' }
          );
        }
        return { found: true, json: payload };
      },
      { maxAttempts, baseDelayMs, label: 'Firestore state read' }
    );
  }

  const sb = getSupabaseServerConfig();
  if (sb) {
    return withTransientRetry(
      async () => {
        const fetchTableRow = (tableName: string) =>
          fetchWithTimeout(
            `${sb.url}/rest/v1/${encodeURIComponent(tableName)}?id=eq.primary&select=payload`,
            {
              method: 'GET',
              headers: {
                apikey: sb.serviceRoleKey,
                Authorization: `Bearer ${sb.serviceRoleKey}`,
                Accept: 'application/json',
              },
            }
          );

        let resp = await fetchTableRow(sb.table);
        if (!resp.ok) {
          const text = await resp.text();
          const { summary, code } = extractErrorDetails(text);
          if (
            resp.status === 404 &&
            code === 'PGRST205' &&
            sb.table !== DEFAULT_SUPABASE_STATE_TABLE
          ) {
            console.warn(
              `[VINOTH BOOKS] Configured SUPABASE_STATE_TABLE "${sb.table}" was not found (PGRST205); checking canonical table "${DEFAULT_SUPABASE_STATE_TABLE}".`
            );
            const fallbackResp = await fetchTableRow(DEFAULT_SUPABASE_STATE_TABLE);
            if (fallbackResp.ok) {
              resolvedSupabaseTableOverride = DEFAULT_SUPABASE_STATE_TABLE;
              resp = fallbackResp;
            } else {
              const fbText = await fallbackResp.text();
              const fbErr = extractErrorDetails(fbText);
              throw new RemotePersistenceError(
                `Supabase state read failed (${fallbackResp.status}): ${fbErr.summary}`,
                {
                  status: fallbackResp.status,
                  transient: isTransientHttpStatus(fallbackResp.status),
                  code: fbErr.code,
                }
              );
            }
          } else {
            throw new RemotePersistenceError(
              `Supabase state read failed (${resp.status}): ${summary}`,
              {
                status: resp.status,
                transient: isTransientHttpStatus(resp.status),
                code,
              }
            );
          }
        }
        const rows = (await resp.json()) as Array<{ payload?: unknown }>;
        if (!Array.isArray(rows)) {
          throw new RemotePersistenceError(
            'Supabase state read returned a non-array response.',
            { transient: false, code: 'INVALID_RESPONSE' }
          );
        }
        if (rows.length === 0) {
          return { found: false };
        }
        if (rows[0]?.payload === null || rows[0]?.payload === undefined || rows[0]?.payload === '') {
          throw new RemotePersistenceError(
            "Supabase state row 'primary' exists but has an empty payload. Refusing to overwrite with defaults.",
            { transient: false, code: 'EMPTY_PAYLOAD' }
          );
        }
        const payload =
          typeof rows[0].payload === 'string'
            ? rows[0].payload
            : JSON.stringify(rows[0].payload);
        return { found: true, json: payload };
      },
      { maxAttempts, baseDelayMs, label: 'Supabase state read' }
    );
  }

  return { found: false };
}

export async function writeRemoteSnapshot(
  jsonPayload: string,
  options?: { maxAttempts?: number; baseDelayMs?: number }
): Promise<void> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 300;

  const sa = loadServiceAccount();
  if (sa) {
    await withTransientRetry(
      async () => {
        const token = await getGoogleAccessToken(sa);
        const url = getFirestoreDocumentUrl(sa);
        const resp = await fetchWithTimeout(url, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fields: {
              payload: { stringValue: jsonPayload },
              updatedAt: { stringValue: new Date().toISOString() },
            },
          }),
        });
        if (!resp.ok) {
          const text = await resp.text();
          const { summary, code } = extractErrorDetails(text);
          throw new RemotePersistenceError(`Firestore save failed (${resp.status}): ${summary}`, {
            status: resp.status,
            transient: isTransientHttpStatus(resp.status),
            code,
          });
        }
      },
      { maxAttempts, baseDelayMs, label: 'Firestore state save' }
    );
    return;
  }

  const sb = getSupabaseServerConfig();
  if (sb) {
    let parsedPayload: unknown;
    try {
      parsedPayload = JSON.parse(jsonPayload);
    } catch (err) {
      throw new RemotePersistenceError(
        `Invalid JSON payload for Supabase save: ${err instanceof Error ? err.message : String(err)}`,
        { transient: false, code: 'INVALID_JSON' }
      );
    }

    await withTransientRetry(
      async () => {
        const resp = await fetchWithTimeout(
          `${sb.url}/rest/v1/${encodeURIComponent(sb.table)}?on_conflict=id`,
          {
            method: 'POST',
            headers: {
              apikey: sb.serviceRoleKey,
              Authorization: `Bearer ${sb.serviceRoleKey}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify({
              id: 'primary',
              payload: parsedPayload,
              updated_at: new Date().toISOString(),
            }),
          }
        );
        if (!resp.ok) {
          const text = await resp.text();
          const { summary, code } = extractErrorDetails(text);
          throw new RemotePersistenceError(`Supabase save failed (${resp.status}): ${summary}`, {
            status: resp.status,
            transient: isTransientHttpStatus(resp.status),
            code,
          });
        }
      },
      { maxAttempts, baseDelayMs, label: 'Supabase state save' }
    );
  }
}

const DEFAULT_SUPABASE_PUBLIC_MEDIA_BUCKET = 'vinoth-public-media';

/**
 * Uploads a verified public book cover image to Supabase Storage (when Supabase is configured)
 * so cover images persist durably across ephemeral container restarts (e.g. Render) and are
 * publicly readable by every visitor without administrator authentication.
 *
 * Returns null when Supabase is not configured so local-only environments continue using disk storage.
 */
export async function uploadPublicCoverToSupabaseStorage(
  buffer: Buffer,
  objectPath: string,
  mimeType: string
): Promise<{ publicUrl: string; bucket: string; objectPath: string } | null> {
  const sb = getSupabaseServerConfig();
  if (!sb) {
    return null;
  }

  const bucket =
    (process.env.SUPABASE_PUBLIC_MEDIA_BUCKET || DEFAULT_SUPABASE_PUBLIC_MEDIA_BUCKET).trim() ||
    DEFAULT_SUPABASE_PUBLIC_MEDIA_BUCKET;
  const cleanObjectPath = objectPath
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const uploadUrl = `${sb.url}/storage/v1/object/${encodeURIComponent(bucket)}/${cleanObjectPath}`;
  const publicUrl = `${sb.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${cleanObjectPath}`;

  const ensurePublicBucket = async (updateIfExists = false): Promise<void> => {
    const endpoint = updateIfExists
      ? `${sb.url}/storage/v1/bucket/${encodeURIComponent(bucket)}`
      : `${sb.url}/storage/v1/bucket`;
    const resp = await fetchWithTimeout(endpoint, {
      method: updateIfExists ? 'PUT' : 'POST',
      headers: {
        apikey: sb.serviceRoleKey,
        Authorization: `Bearer ${sb.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: bucket,
        name: bucket,
        public: true,
        file_size_limit: 15 * 1024 * 1024,
        allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
      }),
    });
    if (!resp.ok && resp.status !== 409) {
      const text = await resp.text();
      const { summary, code } = extractErrorDetails(text);
      throw new RemotePersistenceError(
        `Supabase public cover bucket setup failed (${resp.status}): ${summary}`,
        { status: resp.status, transient: isTransientHttpStatus(resp.status), code }
      );
    }
  };

  const performUpload = async (): Promise<Response> =>
    fetchWithTimeout(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: sb.serviceRoleKey,
        Authorization: `Bearer ${sb.serviceRoleKey}`,
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
    });

  await withTransientRetry(
    async () => {
      let resp = await performUpload();
      if (!resp.ok) {
        const text = await resp.text();
        const lower = text.toLowerCase();
        if (
          (resp.status === 400 || resp.status === 404) &&
          (lower.includes('bucket') || lower.includes('not found'))
        ) {
          await ensurePublicBucket(false);
          resp = await performUpload();
        } else {
          const { summary, code } = extractErrorDetails(text);
          throw new RemotePersistenceError(
            `Supabase Storage cover upload failed (${resp.status}): ${summary}`,
            { status: resp.status, transient: isTransientHttpStatus(resp.status), code }
          );
        }
      }
      if (!resp.ok) {
        const text = await resp.text();
        const { summary, code } = extractErrorDetails(text);
        throw new RemotePersistenceError(
          `Supabase Storage cover upload failed (${resp.status}): ${summary}`,
          { status: resp.status, transient: isTransientHttpStatus(resp.status), code }
        );
      }
    },
    { maxAttempts: 3, baseDelayMs: 300, label: 'Supabase public cover upload' }
  );

  // Verify the uploaded image is genuinely publicly readable without admin credentials
  let headResp = await fetchWithTimeout(publicUrl, { method: 'HEAD' }, 8_000);
  if (!headResp.ok) {
    // If bucket pre-existed as private, promote it to public and re-verify once
    await ensurePublicBucket(true);
    headResp = await fetchWithTimeout(publicUrl, { method: 'HEAD' }, 8_000);
  }
  if (!headResp.ok) {
    throw new RemotePersistenceError(
      `Uploaded cover image is not publicly accessible (HTTP ${headResp.status}).`,
      { status: headResp.status, transient: isTransientHttpStatus(headResp.status) }
    );
  }

  return { publicUrl, bucket, objectPath };
}

