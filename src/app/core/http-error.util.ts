import { HttpErrorResponse } from '@angular/common/http';

function readUnknownMessage(err: unknown): string | null {
  if (err instanceof Error) {
    const msg = err.message?.trim();
    return msg || null;
  }
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const raw = (err as { message: unknown }).message;
    if (typeof raw === 'string') {
      const msg = raw.trim();
      return msg || null;
    }
  }
  return null;
}

function isAngularHttpFailureMessage(msg: string): boolean {
  // Angular: "Http failure response for https://…: 429 OK"
  return /^Http failure response for /i.test(msg);
}

/** Mensaje seguro para mostrar al usuario (sin asumir forma del body). */
export function formatApiHttpError(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) {
      return 'No se pudo conectar con el servidor. Revisa tu internet o que la app tenga acceso al API.';
    }
    if (err.status === 429) {
      return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
    }
    if (err.status === 404) {
      return 'El recurso no está disponible en este momento.';
    }
    const body = err.error as { message?: string | string[] } | undefined;
    if (body?.message) {
      const fromBody = Array.isArray(body.message)
        ? body.message.join(', ')
        : body.message;
      if (fromBody.trim() && !isAngularHttpFailureMessage(fromBody)) {
        return fromBody;
      }
    }
    // Nunca mostrar el string crudo de HttpErrorResponse al usuario
    if (err.status >= 500) {
      return 'El servidor no responde correctamente. Intenta más tarde.';
    }
    if (err.status === 401 || err.status === 403) {
      return 'No tienes permiso para esta acción. Vuelve a iniciar sesión si hace falta.';
    }
    return 'No se pudo completar la solicitud. Intenta de nuevo.';
  }
  const direct = readUnknownMessage(err);
  if (direct && !isAngularHttpFailureMessage(direct)) {
    return direct;
  }
  return 'Error de red. Revisa tu conexión e inténtalo otra vez.';
}

export function getApiErrorCode(err: unknown): string | null {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as { code?: string } | undefined;
    return body?.code ?? null;
  }
  return null;
}

export function isAccountLockedError(err: unknown): boolean {
  return getApiErrorCode(err) === 'ACCOUNT_LOCKED';
}
