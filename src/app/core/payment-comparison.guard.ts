import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map, catchError, of } from 'rxjs';
import { AppContextService } from './app-context.service';
import { MeApiService } from './me-api.service';

/**
 * Comparación de pago puede estar apagada en backend (PAYMENT_COMPARISON_ENABLED).
 * Evita mostrar el formulario que terminaría en 404.
 */
export const paymentComparisonEnabledGuard: CanActivateFn = () => {
  const ctx = inject(AppContextService);
  const meApi = inject(MeApiService);
  const router = inject(Router);

  if (ctx.paymentComparisonEnabled()) {
    return true;
  }

  return meApi.getState().pipe(
    map((s) => {
      const enabled = s.features?.paymentComparison ?? false;
      ctx.setPaymentComparisonEnabled(enabled);
      if (enabled) {
        return true;
      }
      return router.createUrlTree(['/expenses'], {
        queryParams: { feature: 'comparar-no-disponible' },
      });
    }),
    catchError(() =>
      of(
        router.createUrlTree(['/expenses'], {
          queryParams: { feature: 'comparar-no-disponible' },
        }),
      ),
    ),
  );
};
