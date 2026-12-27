import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { AuthService } from './core/auth.service';
import { ChatApiService } from './core/chat-api.service';
import {
  MeApiService,
  type MePreferences,
  type MeState,
} from './core/me-api.service';
import { SeoMetaService } from './core/seo-meta.service';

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

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it(`should have the Spend$ave title`, () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.title).toEqual('Spend$ave');
  });
});

describe('AppComponent títulos al navegar (S8)', () => {
  let title: Title;
  let router: Router;

  beforeEach(async () => {
    const state = onboardedState();
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        {
          provide: AuthService,
          useValue: {
            hasSession: () => true,
            hasPassword: () => true,
            displayName: () => 'QA',
            email: () => 'qa@example.com',
            restoreActiveSession: () => of(undefined),
          },
        },
        {
          provide: MeApiService,
          useValue: {
            getState: () => of(state),
            listProfiles: () => of(state.profiles),
            listInvitations: () => of([]),
            getBcvOfficialRateResilient: () =>
              of({
                date: '2026-12-27',
                vesPerUsd: 36.5,
                rateDate: '2026-12-27',
                stale: false,
                fromLocalCache: false,
              }),
            getTelegramLinkStatus: () =>
              of({ linked: false, username: null, linkedAt: null }),
            rolloverMonth: () => of(state.preferences),
          },
        },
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

    title = TestBed.inject(Title);
    router = TestBed.inject(Router);
  });

  async function arriveFromLoginTitle(path: string): Promise<void> {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    TestBed.inject(SeoMetaService).setPublicPage({
      title: 'Iniciar sesión',
      description: 'Accede a Spend$ave.',
      path: '/login',
    });
    expect(title.getTitle()).toBe('Iniciar sesión | Spend$ave');
    await router.navigateByUrl(path);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function expectScreenTitle(screenName: RegExp): void {
    const current = title.getTitle();
    expect(current)
      .withContext(
        'el título no debe quedarse en Iniciar sesión | Spend$ave tras navegar',
      )
      .not.toBe('Iniciar sesión | Spend$ave');
    expect(current).toContain('Spend$ave');
    expect(current).toMatch(screenName);
  }

  it('S8: al navegar a /setup document.title nombra la pantalla y Spend$ave', async () => {
    await arriveFromLoginTitle('/setup');
    expectScreenTitle(/ingreso|configur|setup/i);
  });

  it('S8: al navegar a /profiles document.title nombra la pantalla y Spend$ave', async () => {
    await arriveFromLoginTitle('/profiles');
    expectScreenTitle(/perfil/i);
  });

  it('S8: al navegar a /expenses document.title nombra la pantalla y Spend$ave', async () => {
    await arriveFromLoginTitle('/expenses');
    expectScreenTitle(/gasto/i);
  });
});
