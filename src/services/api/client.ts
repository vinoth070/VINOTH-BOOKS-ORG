// In-memory auth token holder (never written to localStorage or sessionStorage)
let authTokenMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  authTokenMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenMemory;
}

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    isFormData?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (authTokenMemory) {
    headers['Authorization'] = `Bearer ${authTokenMemory}`;
  }
  if (!options.isFormData && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.isFormData
      ? (options.body as FormData)
      : options.body !== undefined
        ? typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body)
        : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? ((await res.json()) as Record<string, unknown>)
    : ({ message: await res.text() } as Record<string, unknown>);

  if (!res.ok) {
    throw new ApiError(
      String(data.error || data.message || `Request failed (${res.status})`),
      res.status,
      data
    );
  }
  return data as T;
}

export interface UploadProgressInfo {
  loaded: number;
  total: number;
  percent: number;
}

export function uploadFileWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress?: (info: UploadProgressInfo) => void
): { promise: Promise<T>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<T>((resolve, reject) => {
    xhr.open('POST', url, true);
    if (authTokenMemory) {
      xhr.setRequestHeader('Authorization', `Bearer ${authTokenMemory}`);
    }
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress({
          loaded: evt.loaded,
          total: evt.total,
          percent: Math.round((evt.loaded / evt.total) * 100),
        });
      }
    };
    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as T);
        } else {
          reject(new ApiError(String(parsed.error || `Upload failed (${xhr.status})`), xhr.status, parsed));
        }
      } catch {
        reject(new ApiError(`Upload failed (${xhr.status})`, xhr.status));
      }
    };
    xhr.onerror = () => reject(new ApiError('Network error during file upload.', 0));
    xhr.onabort = () => reject(new ApiError('Upload cancelled.', 0));
    xhr.send(formData);
  });
  return { promise, abort: () => xhr.abort() };
}

