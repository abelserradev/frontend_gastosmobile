import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Observable, catchError, map, of, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { FirebaseAuthService } from './firebase-auth.service';
import { NativeSessionTokenService } from './native/native-session-token.service';

const STORAGE_KEY = 'gastos_auth';

/** Cookies solo en web; en Capacitor el JWT va en accessToken + Bearer. */
function webCookieOptions(): { withCredentials: true } | undefined {
  return Capacitor.isNativePlatform() ? undefined : { withCredentials: true };
}

/** Solo datos no sensibles para el UI; el JWT vive en cookie HttpOnly. */
interface ClientAuthPayload {
  userId: string;
  email: string;
  name: string | null;
  /** Migración: si falta en JSON viejo se asume true hasta próximo /auth/me. */
  hasPassword?: boolean;
}

export interface AuthApiUser {
  id: string;
  email: string;
  name: string;
  /** Si el backend aún no envía el campo (despliegues viejos), el cliente asume true. */
  hasPassword?: boolean;
}

export interface AuthSessionResponse {
  user: AuthApiUser;
  /** Presente en APK cuando el backend detecta cliente Capacitor. */
  accessToken?: string;
}

/**
 * Sesión: JWT en cookie HttpOnly (servidor). Aquí solo reflejamos usuario para el UI y guards locales.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly firebaseAuth = inject(FirebaseAuthService);
  private readonly nativeToken = inject(NativeSessionTokenService);

  readonly userId = signal<string | null>(null);
  readonly email = signal<string | null>(null);
  readonly displayName = signal<string | null>(null);
  /** Alineado con backend: false ⇒ debe pasar por /setup-password o enlace del correo. */
  readonly hasPassword = signal(true);

  constructor() {
    this.hydrateFromStorage();
  }

  hasSession(): boolean {
    return this.userId() !== null && this.userId()!.length > 0;
  }

  /**
   * Si la cookie HttpOnly sigue válida, recupera el usuario (p. ej. localStorage borrado).
   * 401 sin sesión es esperado: completa en false sin error (evita console ERROR).
   */
  restoreActiveSession(): Observable<boolean> {
    return this.http
      .get<AuthSessionResponse>(`${environment.apiUrl}/auth/me`)
      .pipe(
        tap((res) => this.persistUser(res.user)),
        map(() => true),
        catchError((err: unknown) => {
          if (
            err instanceof HttpErrorResponse &&
            (err.status === 401 || err.status === 403)
          ) {
            return of(false);
          }
          return throwError(() => err);
        }),
      );
  }

  registerRemote(
    email: string,
    password: string,
    name: string,
  ): Observable<AuthSessionResponse> {
    return this.http
      .post<AuthSessionResponse>(`${environment.apiUrl}/auth/register`, {
        email,
        password,
        name,
      })
      .pipe(
        tap((res) => this.persistSession(res)),
        catchError((err) => throwError(() => err)),
      );
  }

  loginRemote(
    email: string,
    password: string,
  ): Observable<AuthSessionResponse> {
    return this.http
      .post<AuthSessionResponse>(`${environment.apiUrl}/auth/login`, {
        email,
        password,
      })
      .pipe(
        tap((res) => this.persistSession(res)),
        catchError((err) => throwError(() => err)),
      );
  }

  /** Solicitud genérica: no revela si el correo existe (solo cuentas con contraseña reciben mail). */
  requestPasswordReset(email: string): Observable<{ ok: true }> {
    return this.http.post<{ ok: true }>(
      `${environment.apiUrl}/auth/forgot-password`,
      { email },
    );
  }

  requestAccountUnlock(email: string): Observable<{ ok: true }> {
    return this.http.post<{ ok: true }>(
      `${environment.apiUrl}/auth/unlock/request`,
      { email },
    );
  }

  verifyAccountUnlock(email: string, code: string): Observable<{ ok: true }> {
    return this.http.post<{ ok: true }>(
      `${environment.apiUrl}/auth/unlock/verify`,
      { email, code },
    );
  }

  resetPassword(token: string, password: string): Observable<{ ok: true }> {
    return this.http.post<{ ok: true }>(
      `${environment.apiUrl}/auth/reset-password`,
      { token, password },
    );
  }

  /** Primera contraseña con sesión Google ya iniciada (cookie JWT). */
  setupPasswordRemote(password: string): Observable<AuthSessionResponse> {
    return this.http
      .post<AuthSessionResponse>(`${environment.apiUrl}/auth/password/setup`, {
        password,
      })
      .pipe(
        tap((res) => this.persistSession(res)),
        catchError((err) => throwError(() => err)),
      );
  }

  /** Intercambia ID token de Firebase (Google) por sesión JWT en cookie. */
  loginWithFirebase(idToken: string): Observable<AuthSessionResponse> {
    return this.http
      .post<AuthSessionResponse>(
        `${environment.apiUrl}/auth/firebase`,
        { idToken },
        webCookieOptions(),
      )
      .pipe(
        tap((res) => this.persistSession(res)),
        catchError((err) => throwError(() => err)),
      );
  }

  /** Pide al servidor borrar la cookie y limpia el cliente. */
  logout(): Observable<void> {
    this.firebaseAuth.signOutFirebase();
    globalThis.sessionStorage.setItem('gastos_skip_restore_once', '1');
    return this.http
      .post<{ ok: boolean }>(
        `${environment.apiUrl}/auth/logout`,
        {},
        webCookieOptions(),
      )
      .pipe(
        tap(() => this.clearClientSession()),
        map(() => undefined),
        catchError(() => {
          this.clearClientSession();
          return of(undefined);
        }),
      );
  }

  /** Sin llamada HTTP (p. ej. tras 401). */
  clearClientSession(): void {
    this.nativeToken.clear();
    localStorage.removeItem(STORAGE_KEY);
    this.userId.set(null);
    this.email.set(null);
    this.displayName.set(null);
    this.hasPassword.set(true);
  }

  private persistSession(res: AuthSessionResponse): void {
    this.persistUser(res.user);
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    const token = res.accessToken?.trim();
    if (token) {
      this.nativeToken.save(token);
      return;
    }
    // Sin token el siguiente GET /me/state devuelve 401 en APK
    console.error(
      '[AuthService] APK sin accessToken en respuesta de login; redespliega el backend.',
    );
  }

  private persistUser(user: AuthApiUser): void {
    const payload: ClientAuthPayload = {
      userId: user.id,
      email: user.email,
      name: user.name?.trim() ? user.name : null,
      hasPassword: user.hasPassword ?? true,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    this.userId.set(payload.userId);
    this.email.set(payload.email);
    this.displayName.set(payload.name);
    this.hasPassword.set(user.hasPassword ?? true);
  }

  private hydrateFromStorage(): void {
    if (typeof globalThis.localStorage === 'undefined') {
      return;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return;
    }
    try {
      const p = JSON.parse(raw) as Partial<ClientAuthPayload> & {
        accessToken?: string;
      };
      if (p.accessToken) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      if (p?.userId && p?.email) {
        this.userId.set(p.userId);
        this.email.set(p.email);
        this.displayName.set(p.name ?? null);
        this.hasPassword.set(
          typeof p.hasPassword === 'boolean' ? p.hasPassword : true,
        );
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
}
