import { convertToParamMap, provideRouter, Router } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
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
    monthlyIncome,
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
  let meApi: { getState: jasmine.Spy; rolloverMonth: jasmine.Spy };

  async function mount(opts: {
    query?: Record<string, string>;
    state?: MeState;
  }): Promise<void> {
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    meApi = {
      getState: jasmine
        .createSpy('getState')
        .and.returnValue(of(opts.state ?? meState())),
      rolloverMonth: jasmine
        .createSpy('rolloverMonth')
        .and.returnValue(of(usdPreferences(1500))),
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
        { provide: AuthService, useValue: { hasSession: () => true } },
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
});
