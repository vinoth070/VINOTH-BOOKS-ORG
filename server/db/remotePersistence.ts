import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface PersistenceStatus {
  backend: 'firestore' | 'supabase' | 'persistent-disk' | 'local-file';
  durable: boolean;
  dataDir: string;
  renderDetected: boolean;
  hydratedFromRemote: boolean;
  lastSyncedAt?: string;
  lastError?: string;
}

interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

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
    try {
      const parsed = JSON.parse(inlineJson) as ServiceAccountJson;
      if (parsed.client_email && parsed.private_key) {
        return {
          ...parsed,
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
    } catch (err) {
      console.error('[VINOTH BOOKS] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err);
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

  const resp = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Google OAuth token exchange failed (${resp.status}): ${text.slice(0, 200)}`);
  }

  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google OAuth response did not include an access_token.');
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
    throw new Error('Firebase projectId could not be resolved for Firestore persistence.');
  }
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/serverState/vinoth_books_store`;
}

function getSupabaseServerConfig(): { url: string; serviceRoleKey: string; table: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceRoleKey) return null;
  const table = (process.env.SUPABASE_STATE_TABLE || 'vinoth_app_state').trim();
  return { url, serviceRoleKey, table };
}

export function detectConfiguredRemoteBackend(): 'firestore' | 'supabase' | null {
  if (loadServiceAccount()) return 'firestore';
  if (getSupabaseServerConfig()) return 'supabase';
  return null;
}

export async function readRemoteSnapshot(): Promise<{ found: boolean; json?: string }> {
  const sa = loadServiceAccount();
  if (sa) {
    const token = await getGoogleAccessToken(sa);
    const url = getFirestoreDocumentUrl(sa);
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.status === 404) {
      return { found: false };
    }
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Firestore read failed (${resp.status}): ${text.slice(0, 220)}`);
    }
    const doc = (await resp.json()) as {
      fields?: {
        payload?: { stringValue?: string };
      };
    };
    const payload = doc.fields?.payload?.stringValue;
    if (!payload) {
      return { found: false };
    }
    return { found: true, json: payload };
  }

  const sb = getSupabaseServerConfig();
  if (sb) {
    const resp = await fetch(
      `${sb.url}/rest/v1/${encodeURIComponent(sb.table)}?id=eq.primary&select=payload`,
      {
        method: 'GET',
        headers: {
          apikey: sb.serviceRoleKey,
          Authorization: `Bearer ${sb.serviceRoleKey}`,
          Accept: 'application/json',
        },
      }
    );
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Supabase state read failed (${resp.status}): ${text.slice(0, 220)}`);
    }
    const rows = (await resp.json()) as Array<{ payload?: unknown }>;
    if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.payload) {
      return { found: false };
    }
    const payload =
      typeof rows[0].payload === 'string'
        ? rows[0].payload
        : JSON.stringify(rows[0].payload);
    return { found: true, json: payload };
  }

  return { found: false };
}

export async function writeRemoteSnapshot(jsonPayload: string): Promise<void> {
  const sa = loadServiceAccount();
  if (sa) {
    const token = await getGoogleAccessToken(sa);
    const url = getFirestoreDocumentUrl(sa);
    const resp = await fetch(url, {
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
      throw new Error(`Firestore save failed (${resp.status}): ${text.slice(0, 220)}`);
    }
    return;
  }

  const sb = getSupabaseServerConfig();
  if (sb) {
    const resp = await fetch(`${sb.url}/rest/v1/${encodeURIComponent(sb.table)}`, {
      method: 'POST',
      headers: {
        apikey: sb.serviceRoleKey,
        Authorization: `Bearer ${sb.serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        id: 'primary',
        payload: JSON.parse(jsonPayload),
        updated_at: new Date().toISOString(),
      }),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Supabase save failed (${resp.status}): ${text.slice(0, 220)}`);
    }
  }
}
