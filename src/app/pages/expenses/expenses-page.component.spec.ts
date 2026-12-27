import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ChatApiService } from '../../core/chat-api.service';
import {
  MeApiService,
  type MePreferences,
  type MeState,
} from '../../core/me-api.service';
import { ExpensesPageComponent } from './expenses-page.component';

function onboardedState(): MeState {
  const preferences: MePreferences = {
    defaultCurrency: 'USD',
    monthlyIncome: 1500,
    incomeFixedBs: null,
    incomeReferenceMonth: '2026-12-01',
    monthlyIncomeUsdAtRegistration: 1500,
    bcvVesPerUsdNow: null,
    bcvRateDateNow: null,
    bcvVesPerUsdAtRegistration: null,
    bcvRateDateAtRegistration: null,
    usdEquivalentDelta: null,
    bsIncomeNarrative: null,
    bcvQuoteIsStale: false,
    carryoverUsd: 0,
    effectiveMonthlyIncomeUsd: 1500,
    budgetCycle: { mode: 'calendar_month', cutoffDay: 1 },
  };
  return {
    preferences,
    categories: [{ id: 'cat-comida', name: 'Comida' }],
    profiles: [{ id: 'p1', name: 'Casa', type: 'familiar' }],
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
    features: { paymentComparison: false },
  };
}

describe('ExpensesPageComponent', () => {
  async function openExpenses(url: string): Promise<HTMLElement> {
    const meApi = {
      getState: () => of(onboardedState()),
      getBcvOfficialRateResilient: () =>
        of({
          date: '2026-12-27',
          vesPerUsd: 36.5,
          rateDate: '2026-12-27',
          stale: false,
          fromLocalCache: false,
        }),
      listInvitations: () => of([]),
      getTelegramLinkStatus: () =>
        of({ linked: false, username: null, linkedAt: null }),
    };

    await TestBed.configureTestingModule({
      imports: [ExpensesPageComponent],
      providers: [
        provideRouter([{ path: 'expenses', component: ExpensesPageComponent }]),
        provideHttpClient(),
        {
          provide: AuthService,
          useValue: {
            hasSession: () => true,
            displayName: () => 'QA',
            email: () => 'qa@example.com',
          },
        },
        { provide: MeApiService, useValue: meApi },
        {
          provide: ChatApiService,
          useValue: {
            readSessionId: () => null,
            fetchConfig: async () => ({
              brandName: 'Spend$ave',
              disclaimer: '',
              suggestions: [],
            }),
          },
        },
      ],
    }).compileComponents();

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ExpensesPageComponent);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  it('S5: con ?feature=comparar-no-disponible muestra un aviso en español de que la comparación no está disponible', async () => {
    const page = await openExpenses('/expenses?feature=comparar-no-disponible');
    const visible = (page.textContent ?? '').replace(/\s+/g, ' ');

    expect(visible)
      .withContext(
        'el guard redirige a este query; la UI debe avisar en español',
      )
      .toMatch(/comparaci[oó]n/i);
    expect(visible).toMatch(/no (est[aá] )?disponible/i);
  });

  it('S5 regresión: sin el query feature no muestra el aviso de comparación no disponible', async () => {
    const page = await openExpenses('/expenses');
    const visible = (page.textContent ?? '').replace(/\s+/g, ' ');
    expect(visible).not.toMatch(/comparaci[oó]n no (est[aá] )?disponible/i);
  });
});
