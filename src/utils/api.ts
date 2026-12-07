export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const { method = 'GET', body } = options;
  const headers: Record<string, string> = {
    'X-Requested-With': 'InventaPro',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || 'Ocurrió un error al procesar la solicitud.', res.status);
  }

  return data as T;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadImageFile(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Selecciona una imagen PNG, JPG o WEBP.');
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error('La imagen no puede superar los 3 MB.');
  }
  const dataUrl = await readFileAsDataUrl(file);
  const res = await apiRequest<{ url: string }>('/api/uploads', {
    method: 'POST',
    body: { dataUrl },
  });
  return res.url;
}
