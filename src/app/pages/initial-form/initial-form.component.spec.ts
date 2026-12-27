import { HttpErrorResponse } from '@angular/common/http';
import { convertToParamMap, provideRouter, Router } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import {
  MeApiService,
  type MePreferences,
  type MeState,
} from '../../core/me-api.service';
import { InitialFormComponent } from './initial-form.component';

function usdPreferences(monthlyIncome: number): MePreferences {
  return {
    defaultCurrency: 'USD',
    incomeMode: 'USD',
    monthlyIncome,
    monthlyIncomeUsd: null,
    incomeFixedBs: null,
    incomeReferenceMonth: '2026-12-01',
    monthlyIncomeUsdAtRegistration: monthlyIncome,
    bcvVesPerUsdNow: null,
    bcvRateDateNow: null,
    bcvVesPerUsdAtRegistration: null,
    bcvRateDateAtRegistration: null,
    usdEquivalentDelta: null,
    bsIncomeNarrative: null,
    bcvQuoteIsStale: false,
    carryoverUsd: 0,
    effectiveMonthlyIncomeUsd: monthlyIncome,
    budgetCycle: { mode: 'calendar_month', cutoffDay: 1 },
  };
}

/** Estado mínimo que InitialForm lee al montar (MeState de /me). */
function meState(partial: Partial<MeState> = {}): MeState {
  return {
    preferences: usdPreferences(1500),
    categories: [{ id: 'cat-comida', name: 'Comida' }],
    profiles: [],
    expenses: [],
    incomeSources: [],
    incomes: [],
    activeReferenceMonth: '2026-12-01',
    activePeriod: {
      periodStart: '2026-12-02',
      cutoffDate: '2027-01-01',
      nextPeriodStart: '2027-01-02',
      label: 'Diciembre 2026',
      isCutoffToday: false,
    },
    needsMonthlyIncomeSetup: false,
    monthRenewal: null,
    ...partial,
  };
}

describe('InitialFormComponent', () => {
  let fixture: ComponentFixture<InitialFormComponent>;
  let navigate: jasmine.Spy;
  let meApi: {
    getState: jasmine.Spy;
    rolloverMonth: jasmine.Spy;
    updatePreferences: jasmine.Spy;
    replaceCategories: jasmine.Spy;
    getBcvOfficialRateResilient: jasmine.Spy;
  };

  async function mount(opts: {
    query?: Record<string, string>;
    state?: MeState;
    session?: boolean;
    loadFail?: boolean;
    bcv?: {
      vesPerUsd: number;
      fail?: boolean;
      stale?: boolean;
      fromLocalCache?: boolean;
    };
  }): Promise<void> {
    TestBed.resetTestingModule();
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    const rate = opts.bcv?.vesPerUsd ?? 40;
    meApi = {
      getState: jasmine
        .createSpy('getState')
        .and.returnValue(
          opts.loadFail
            ? throwError(() => new Error('offline'))
            : of(opts.state ?? meState()),
        ),
      rolloverMonth: jasmine
        .createSpy('rolloverMonth')
        .and.returnValue(of(usdPreferences(1500))),
      updatePreferences: jasmine
        .createSpy('updatePreferences')
        .and.returnValue(of(usdPreferences(1500))),
      replaceCategories: jasmine
        .createSpy('replaceCategories')
        .and.returnValue(of([{ id: 'cat-comida', name: 'Comida' }])),
      getBcvOfficialRateResilient: jasmine
        .createSpy('getBcvOfficialRateResilient')
        .and.returnValue(
          opts.bcv?.fail
            ? throwError(() => new Error('bcv'))
            : of({
                date: '2026-12-27',
                vesPerUsd: rate,
                rateDate: '2026-12-27',
                stale: opts.bcv?.stale ?? false,
                fromLocalCache: opts.bcv?.fromLocalCache ?? false,
              }),
        ),
    };

    await TestBed.configureTestingModule({
      imports: [InitialFormComponent],
      providers: [
        provideRouter([]),
        { provide: Router, useValue: { navigate } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(opts.query ?? {}) },
          },
        },
        {
          provide: AuthService,
          useValue: {
            hasSession: () => opts.session ?? true,
            clearClientSession: jasmine.createSpy('clearClientSession'),
          },
        },
        { provide: MeApiService, useValue: meApi },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InitialFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function incomeField(): HTMLInputElement | null {
    const host = fixture.nativeElement as HTMLElement;
    return host.querySelector('#monthly-income');
  }

  function navigatedToOnboardingDestinations(): string[] {
    return navigate.calls
      .allArgs()
      .map((args) => String((args[0] as string[])?.[0] ?? args[0]))
      .filter((path) => path === '/profiles' || path === '/expenses');
  }

  it('S2: con preferencias ya guardadas y sin from=expenses deja editar el ingreso y no rebota a /profiles ni /expenses', async () => {
    await mount({
      state: meState({
        preferences: usdPreferences(1500),
        needsMonthlyIncomeSetup: false,
        monthRenewal: {
          closingMonthYmd: '2026-11-01',
          surplusUsd: 0,
          requiresSurplusPrompt: false,
        },
      }),
    });

    const destinos = navigatedToOnboardingDestinations();
    expect(destinos)
      .withContext(
        'al volver a /setup tras Guardar y Continuar no debe rebotar; hoy develop navega fuera',
      )
      .toEqual([]);

    const field = incomeField();
    expect(field)
      .withContext('el formulario de ingreso mensual debe seguir visible')
      .toBeTruthy();
    expect(field?.value)
      .withContext('el ingreso 1500 debe quedar cargado para poder editarlo')
      .toMatch(/1500/);
    expect(fixture.componentInstance.income).toMatch(/1500/);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Guardar y Continuar',
    );
  });

  it('S2b: con query from=expenses y preferencias guardadas sigue mostrando el formulario', async () => {
    await mount({
      query: { from: 'expenses' },
      state: meState({
        preferences: usdPreferences(1500),
        needsMonthlyIncomeSetup: false,
        monthRenewal: null,
        profiles: [{ id: 'p1', name: 'Casa', type: 'familiar' }],
      }),
    });

    expect(navigatedToOnboardingDestinations()).toEqual([]);
    expect(incomeField()?.value).toMatch(/1500/);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Guardar cambios',
    );
  });

  it('S2c: mes nuevo con sobrante permanece en el formulario y marca monthlyRenewal', async () => {
    await mount({
      state: meState({
        preferences: usdPreferences(1500),
        needsMonthlyIncomeSetup: true,
        monthRenewal: {
          closingMonthYmd: '2026-11-01',
          surplusUsd: 80,
          requiresSurplusPrompt: true,
        },
      }),
    });

    expect(navigatedToOnboardingDestinations()).toEqual([]);
    expect(fixture.componentInstance.monthlyRenewal).toBeTrue();
    expect(incomeField()?.value).toMatch(/1500/);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Saldo sobrante',
    );
  });

  it('S1: /setup muestra USD, BS y Parte y parte', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('USD ($)');
    expect(text).toContain('BS (Bs.)');
    expect(text).toContain('Parte y parte');
  });

  it('S3: parte y parte recarga ambos montos y muestra el total en USD', async () => {
    await mount({
      state: meState({
        preferences: {
          ...usdPreferences(600),
          defaultCurrency: 'BS',
          incomeMode: 'MIXED',
          monthlyIncome: 600,
          monthlyIncomeUsd: 400,
          incomeFixedBs: 8000,
          effectiveMonthlyIncomeUsd: 600,
        },
      }),
      bcv: { vesPerUsd: 40 },
    });
    fixture.detectChanges();

    const usd = (fixture.nativeElement as HTMLElement).querySelector(
      '#monthly-income-usd',
    ) as HTMLInputElement | null;
    const bs = (fixture.nativeElement as HTMLElement).querySelector(
      '#monthly-income-bs',
    ) as HTMLInputElement | null;
    expect(usd?.value).toMatch(/400/);
    expect(bs?.value).toMatch(/8000/);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Moneda para registrar gastos',
    );
    expect((fixture.nativeElement as HTMLElement).textContent).toMatch(
      /600\.00|\$600/,
    );
  });

  it('S4: parte y parte con un monto en cero no guarda y avisa en español', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40 },
    });
    fixture.componentInstance.selectIncomeMode('MIXED');
    fixture.componentInstance.incomeUsd = '400';
    fixture.componentInstance.incomeBs = '0';
    fixture.componentInstance.handleSubmit();
    fixture.detectChanges();

    expect(meApi.updatePreferences).not.toHaveBeenCalled();
    expect(fixture.componentInstance.saveError).toMatch(/mayores que cero/i);
  });

  it('S4: parte y parte sin tasa BCV no guarda', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40, fail: true },
    });
    fixture.componentInstance.selectIncomeMode('MIXED');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.incomeUsd = '400';
    fixture.componentInstance.incomeBs = '8000';
    fixture.componentInstance.handleSubmit();

    expect(meApi.updatePreferences).not.toHaveBeenCalled();
    expect(fixture.componentInstance.saveError).toMatch(/tasa BCV/i);
  });

  it('S6: parte y parte envía la moneda de captura aparte del modo mixto', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40 },
    });
    fixture.componentInstance.selectIncomeMode('MIXED');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.selectCaptureCurrency('BS');
    fixture.componentInstance.incomeUsd = '400';
    fixture.componentInstance.incomeBs = '8000';
    fixture.componentInstance.handleSubmit();

    expect(meApi.updatePreferences).toHaveBeenCalled();
    const body = meApi.updatePreferences.calls.mostRecent().args[0] as {
      incomeMode: string;
      defaultCurrency: string;
      monthlyIncome: number;
      monthlyIncomeBs: number;
    };
    expect(body.incomeMode).toBe('MIXED');
    expect(body.defaultCurrency).toBe('BS');
    expect(body.monthlyIncome).toBe(400);
    expect(body.monthlyIncomeBs).toBe(8000);
  });

  it('sin sesión manda a login y no carga preferencias', async () => {
    await mount({ session: false });

    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(meApi.getState).not.toHaveBeenCalled();
  });

  it('si /me falla deja el error de carga en español', async () => {
    await mount({ loadFail: true });

    expect(fixture.componentInstance.loadError).toContain(
      'No se pudo cargar tu configuración',
    );
  });

  it('cubre alta, duplicado y baja de categorías', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    const form = fixture.componentInstance;

    form.categoryInput = '   ';
    form.handleAddCategory();
    expect(form.categoryDraftError).toContain('Escribe un nombre');

    form.categoryInput = 'comida';
    form.handleAddCategory();
    expect(form.categoryDraftError).toContain('ya está en la lista');

    form.categoryInput = 'Mascotas';
    form.onCategoryKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(form.categories).toContain('Mascotas');
    form.handleRemoveCategory('Mascotas');
    expect(form.categories).not.toContain('Mascotas');
    form.onCategoryKeydown(new KeyboardEvent('keydown', { key: 'Tab' }));
  });

  it('al pasar a parte y parte conserva el monto ya escrito', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    const form = fixture.componentInstance;
    form.income = '250';
    form.selectIncomeMode('MIXED');
    expect(form.incomeUsd).toBe('250');

    form.selectIncomeMode('BS');
    form.income = '9000';
    form.selectIncomeMode('MIXED');
    expect(form.incomeBs).toBe('9000');

    form.selectIncomeMode('USD');
    expect(form.currency).toBe('USD');
    expect(form.bcvError).toBeNull();
  });

  it('recarga ingreso en BS con nominal y el equivalente en USD', async () => {
    await mount({
      state: meState({
        preferences: {
          ...usdPreferences(200),
          defaultCurrency: 'BS',
          incomeMode: 'BS',
          incomeFixedBs: 8000,
          monthlyIncome: 200,
        },
      }),
      bcv: { vesPerUsd: 40 },
    });
    const form = fixture.componentInstance;
    expect(form.income).toBe('8000');
    expect(form.incomeUsdEquivalent).toBe(200);
    expect(form.effectiveCutoffThisMonth).toBeGreaterThan(0);
    expect(typeof form.cutoffDiffersFromEffectiveThisMonth).toBe('boolean');
  });

  it('un cliente viejo en BS reconstruye el nominal con la tasa de hoy', async () => {
    await mount({
      state: meState({
        preferences: {
          ...usdPreferences(200),
          defaultCurrency: 'BS',
          incomeMode: undefined,
          incomeFixedBs: null,
          monthlyIncome: 200,
        },
      }),
      bcv: { vesPerUsd: 40 },
    });

    expect(fixture.componentInstance.incomeMode).toBe('BS');
    expect(fixture.componentInstance.income).toBe('8000.00');
  });

  it('parte y parte sin montos guardados deja los campos vacíos', async () => {
    await mount({
      state: meState({
        preferences: {
          ...usdPreferences(0),
          incomeMode: 'MIXED',
          monthlyIncomeUsd: null,
          incomeFixedBs: null,
        },
      }),
      bcv: { vesPerUsd: 40 },
    });

    expect(fixture.componentInstance.incomeUsd).toBe('');
    expect(fixture.componentInstance.incomeBs).toBe('');
  });

  it('avisa si la tasa BCV viene de caché o de respaldo', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40, fromLocalCache: true },
    });
    fixture.componentInstance.selectIncomeMode('BS');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.bcvError).toContain(
      'última tasa guardada',
    );

    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40, stale: true },
    });
    fixture.componentInstance.selectIncomeMode('BS');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.bcvError).toContain('Tasa de respaldo');
  });

  it('sin tasa, los totales mixtos quedan en null', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 0 },
    });
    const form = fixture.componentInstance;
    form.selectIncomeMode('MIXED');
    expect(form.mixedBsUsdEquivalent).toBeNull();
    expect(form.mixedTotalUsd).toBeNull();
    expect(form.incomeUsdEquivalent).toBeNull();
  });

  it('no guarda si faltan categorías o el sobrante del mes nuevo', async () => {
    await mount({
      state: meState({
        preferences: usdPreferences(1500),
        monthRenewal: {
          closingMonthYmd: '2026-11-01',
          surplusUsd: 80,
          requiresSurplusPrompt: true,
        },
      }),
    });
    const form = fixture.componentInstance;
    form.categories = [];
    form.handleSubmit();
    expect(form.saveError).toContain('completa todos los campos');

    form.categories = ['Comida'];
    form.handleSubmit();
    expect(form.saveError).toContain('saldo sobrante');
    expect(meApi.updatePreferences).not.toHaveBeenCalled();
  });

  it('guarda USD y BS cuando el monto es válido', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    const form = fixture.componentInstance;
    form.income = '180';
    form.handleSubmit();
    expect(meApi.updatePreferences).toHaveBeenCalled();
    expect(meApi.updatePreferences.calls.mostRecent().args[0].incomeMode).toBe(
      'USD',
    );

    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40 },
    });
    fixture.componentInstance.selectIncomeMode('BS');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.income = '8000';
    fixture.componentInstance.handleSubmit();
    const bsBody = meApi.updatePreferences.calls.mostRecent().args[0] as {
      incomeMode: string;
      monthlyIncomeBs: number;
    };
    expect(bsBody.incomeMode).toBe('BS');
    expect(bsBody.monthlyIncomeBs).toBe(8000);
  });

  it('rechaza ingreso vacío o en cero en USD, BS y parte y parte', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    const usd = fixture.componentInstance;
    usd.income = '';
    usd.handleSubmit();
    expect(usd.saveError).toContain('completa todos los campos');
    usd.income = '0';
    usd.handleSubmit();
    expect(usd.saveError).toContain('mayor que cero');

    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
      bcv: { vesPerUsd: 40, fail: true },
    });
    const bs = fixture.componentInstance;
    bs.selectIncomeMode('BS');
    bs.income = '';
    bs.handleSubmit();
    expect(bs.saveError).toContain('completa todos los campos');
    bs.income = '0';
    bs.handleSubmit();
    expect(bs.saveError).toContain('mayor que cero');
    bs.income = '8000';
    bs.handleSubmit();
    expect(bs.saveError).toContain('tasa BCV');

    bs.selectIncomeMode('MIXED');
    bs.incomeUsd = '';
    bs.incomeBs = '8000';
    bs.handleSubmit();
    expect(bs.saveError).toContain('completa todos los campos');
  });

  it('en edición desde gastos guarda y vuelve a /expenses', async () => {
    await mount({
      query: { from: 'expenses' },
      state: meState({ preferences: usdPreferences(1500) }),
    });
    const form = fixture.componentInstance;
    form.cutoffDay = 15;
    form.income = '1600';
    form.handleSubmit();
    await fixture.whenStable();

    expect(
      meApi.updatePreferences.calls.mostRecent().args[0].budgetCycle,
    ).toEqual({ mode: 'monthly_cutoff', cutoffDay: 15 });
    expect(navigate).toHaveBeenCalledWith(['/expenses']);
  });

  it('en renovación con sobrante envía applySurplus y relee el estado', async () => {
    await mount({
      state: meState({
        preferences: usdPreferences(1500),
        monthRenewal: {
          closingMonthYmd: '2026-11-01',
          surplusUsd: 80,
          requiresSurplusPrompt: true,
        },
      }),
    });
    const form = fixture.componentInstance;
    form.setApplySurplus(false);
    form.income = '1500';
    form.handleSubmit();
    await fixture.whenStable();

    expect(
      meApi.updatePreferences.calls.mostRecent().args[0].applySurplus,
    ).toBe(false);
    expect(meApi.getState).toHaveBeenCalled();
    form.goBack();
    expect(navigate).toHaveBeenCalled();
  });

  it('si guardar responde 401 cierra la sesión', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    meApi.updatePreferences.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }),
      ),
    );
    fixture.componentInstance.income = '180';
    fixture.componentInstance.handleSubmit();
    await fixture.whenStable();

    expect(fixture.componentInstance.saveError).toContain('sesión expiró');
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('si guardar no llega al API muestra el aviso de conexión', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    meApi.updatePreferences.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 0,
            statusText: 'Unknown Error',
          }),
      ),
    );
    fixture.componentInstance.income = '180';
    fixture.componentInstance.handleSubmit();
    await fixture.whenStable();

    expect(fixture.componentInstance.saveError).toContain(
      'No se pudo conectar',
    );
  });

  it('si el periodo o el ciclo no vienen, el formulario igual carga', async () => {
    const pref = usdPreferences(1500);
    await mount({
      state: meState({
        preferences: {
          ...pref,
          budgetCycle: undefined as unknown as typeof pref.budgetCycle,
        },
        activePeriod: null as unknown as MeState['activePeriod'],
      }),
    });

    expect(fixture.componentInstance.cutoffDay).toBe(1);
    expect(fixture.componentInstance.income).toMatch(/1500/);
  });

  it('si falla el guardado de renovación deja el error y no navega', async () => {
    await mount({
      state: meState({
        preferences: usdPreferences(1500),
        monthRenewal: {
          closingMonthYmd: '2026-11-01',
          surplusUsd: 80,
          requiresSurplusPrompt: true,
        },
      }),
    });
    meApi.updatePreferences.and.returnValue(
      throwError(() => new Error('renewal')),
    );
    fixture.componentInstance.setApplySurplus(true);
    fixture.componentInstance.income = '1500';
    fixture.componentInstance.handleSubmit();
    await fixture.whenStable();

    expect(fixture.componentInstance.saveError).toContain('renewal');
    expect(navigate).not.toHaveBeenCalledWith(['/expenses']);
  });

  it('si la relectura posterior a renovar falla muestra el error', async () => {
    await mount({
      state: meState({
        preferences: usdPreferences(1500),
        monthRenewal: {
          closingMonthYmd: '2026-11-01',
          surplusUsd: 80,
          requiresSurplusPrompt: true,
        },
      }),
    });
    meApi.getState.and.returnValue(throwError(() => new Error('releer')));
    fixture.componentInstance.setApplySurplus(true);
    fixture.componentInstance.income = '1500';
    fixture.componentInstance.handleSubmit();
    await fixture.whenStable();

    expect(fixture.componentInstance.saveError).toContain('releer');
  });

  it('un error HTTP con Unknown Error usa el aviso de conexión', async () => {
    await mount({
      state: meState({ preferences: null, needsMonthlyIncomeSetup: true }),
    });
    meApi.updatePreferences.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 502,
            statusText: 'Unknown Error',
          }),
      ),
    );
    fixture.componentInstance.income = '180';
    fixture.componentInstance.handleSubmit();
    await fixture.whenStable();

    expect(fixture.componentInstance.saveError).toContain(
      'No se pudo conectar',
    );
  });
});
