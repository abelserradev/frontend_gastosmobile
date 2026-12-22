import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { NativeSessionTokenService } from './native/native-session-token.service';

const GASTOS_CLIENT_HEADER = 'x-gastos-client';
const GASTOS_CLIENT_CAPACITOR = 'capacitor';

/** Rutas donde un 401 es esperado y no debe limpiar sesión local. */
const AUTH_PUBLIC_SUBSTRINGS = [
  '/auth/login',
  '/auth/register',
  '/auth/firebase',
  '/auth/forgot-password',
] as const;

function isPublicAuthUrl(url: string): boolean {
  return AUTH_PUBLIC_SUBSTRINGS.some((s) => url.includes(s));
}

/**
 * Credenciales (cookies) en todas las peticiones al API para enviar/recibir la cookie HttpOnly del JWT.
 */
export const apiCredentialsInterceptor: HttpInterceptorFn = (req, next) => {
  const base = environment.apiUrl;
  // En APK el origen es capacitor://; cookies HttpOnly no aplican — usamos Bearer (nativeAuthInterceptor).
  if (req.url.startsWith(base) && !Capacitor.isNativePlatform()) {
    return next(req.clone({ withCredentials: true }));
  }
  return next(req);
};

/**
 * Si el token en cookie expiró o es inválido, limpia el perfil guardado en el cliente (sin secretos).
 */
export const apiUnauthorizedInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        !isPublicAuthUrl(req.url)
      ) {
        auth.clearClientSession();
      }
      return throwError(() => err);
    }),
  );
};

/**
 * Capacitor: identifica el cliente y envía Bearer porque la cookie HttpOnly no persiste.
 */
export const nativeAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const base = environment.apiUrl;
  if (!req.url.startsWith(base) || !Capacitor.isNativePlatform()) {
    return next(req);
  }
  const nativeToken = inject(NativeSessionTokenService);
  const headers: Record<string, string> = {
    [GASTOS_CLIENT_HEADER]: GASTOS_CLIENT_CAPACITOR,
  };
  const bearer = nativeToken.read();
  if (bearer) {
    headers['Authorization'] = `Bearer ${bearer}`;
  }
  return next(req.clone({ setHeaders: headers }));
};

export const apiKeyInterceptor: HttpInterceptorFn = (req, next) => {
  const base = environment.apiUrl;
  const apikey = (environment as { apikey?: string }).apikey?.trim() ?? '';
  if (!apikey && !environment.production) {
    console.warn('[apiKeyInterceptor] Falta credenciales.');
  }
  if (!apikey) {
    return next(req);
  }
  if (req.url.startsWith(base)) {
    return next(
      req.clone({
        setHeaders: {
          'x-api-key': apikey,
        },
      }),
    );
  }
  return next(req);
};
