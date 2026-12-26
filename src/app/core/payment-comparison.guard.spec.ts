import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppContextService } from './app-context.service';
import { MeApiService } from './me-api.service';
import { paymentComparisonEnabledGuard } from './payment-comparison.guard';

describe('paymentComparisonEnabledGuard', () => {
  let ctx: AppContextService;
  let meApi: { getState: jasmine.Spy };
  let router: Router;

  beforeEach(() => {
    meApi = { getState: jasmine.createSpy('getState') };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        AppContextService,
        { provide: MeApiService, useValue: meApi },
      ],
    });
    ctx = TestBed.inject(AppContextService);
    router = TestBed.inject(Router);
  });

  function runGuard() {
    return TestBed.runInInjectionContext(() =>
      paymentComparisonEnabledGuard({} as never, {} as never),
    );
  }

  it('deja pasar si el contexto ya tiene la comparación activa', () => {
    ctx.setPaymentComparisonEnabled(true);
    expect(runGuard()).toBeTrue();
    expect(meApi.getState).not.toHaveBeenCalled();
  });

  it('consulta /me y deja pasar cuando el flag viene activo', (done) => {
    meApi.getState.and.returnValue(
      of({ features: { paymentComparison: true } }),
    );
    const result = runGuard();
    expect(typeof result).not.toBe('boolean');
    (result as ReturnType<typeof of>).subscribe((value) => {
      expect(value).toBeTrue();
      expect(ctx.paymentComparisonEnabled()).toBeTrue();
      done();
    });
  });

  it('redirige a gastos si el flag está apagado', (done) => {
    meApi.getState.and.returnValue(
      of({ features: { paymentComparison: false } }),
    );
    const result = runGuard();
    (result as ReturnType<typeof of>).subscribe((value) => {
      expect(router.serializeUrl(value as never)).toContain(
        'feature=comparar-no-disponible',
      );
      done();
    });
  });

  it('redirige a gastos si /me falla', (done) => {
    meApi.getState.and.returnValue(throwError(() => new Error('sin estado')));
    const result = runGuard();
    (result as ReturnType<typeof of>).subscribe((value) => {
      expect(router.serializeUrl(value as never)).toContain('/expenses');
      done();
    });
  });
});
