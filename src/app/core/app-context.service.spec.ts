import { TestBed } from '@angular/core/testing';
import { AppContextService } from './app-context.service';
import type { MePreferences } from './me-api.service';

function preferences(partial: Partial<MePreferences> = {}): MePreferences {
  return {
    defaultCurrency: 'USD',
    monthlyIncome: 100,
    incomeFixedBs: null,
    incomeReferenceMonth: '2026-12-01',
    monthlyIncomeUsdAtRegistration: 100,
    bcvVesPerUsdNow: null,
    bcvRateDateNow: null,
    bcvVesPerUsdAtRegistration: null,
    bcvRateDateAtRegistration: null,
    usdEquivalentDelta: null,
    bsIncomeNarrative: null,
    bcvQuoteIsStale: false,
    carryoverUsd: 0,
    effectiveMonthlyIncomeUsd: 100,
    budgetCycle: { mode: 'calendar_month', cutoffDay: 1 },
    ...partial,
  };
}

describe('AppContextService', () => {
  let ctx: AppContextService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    ctx = TestBed.inject(AppContextService);
  });

  it('sin periodo activo la etiqueta queda vacía', () => {
    expect(ctx.activePeriodLabel()).toBe('');
    ctx.syncActivePeriod({
      periodStart: '2026-12-02',
      cutoffDate: '2027-01-01',
      nextPeriodStart: '2027-01-02',
      label: 'Diciembre 2026',
      isCutoffToday: false,
    });
    expect(ctx.activePeriodLabel()).toBe('Diciembre 2026');
  });

  it('si falta incomeMode lo infiere de la moneda de captura', () => {
    ctx.syncFromMePreferences(
      preferences({ defaultCurrency: 'BS', incomeMode: undefined }),
    );
    expect(ctx.incomeMode()).toBe('BS');
    expect(ctx.monthlyIncomeUsd()).toBeNull();
  });

  it('en mixto sin parte USD deja monthlyIncomeUsd en null', () => {
    ctx.syncFromMePreferences(
      preferences({
        incomeMode: 'MIXED',
        monthlyIncomeUsd: null,
        incomeFixedBs: 8000,
      }),
    );
    expect(ctx.incomeMode()).toBe('MIXED');
    expect(ctx.monthlyIncomeUsd()).toBeNull();
  });

  it('completa arrastre, total y ciclo cuando el API no los manda', () => {
    ctx.syncFromMePreferences(
      preferences({
        carryoverUsd: undefined as unknown as number,
        effectiveMonthlyIncomeUsd: undefined as unknown as number,
        budgetCycle: undefined as unknown as MePreferences['budgetCycle'],
        monthlyIncome: 140,
      }),
    );
    expect(ctx.carryoverUsd()).toBe(0);
    expect(ctx.effectiveMonthlyIncome()).toBe(140);
    expect(ctx.budgetCycle()).toEqual({ mode: 'calendar_month', cutoffDay: 1 });
  });
});
