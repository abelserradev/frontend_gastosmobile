import { CommonModule } from '@angular/common';
import { Component, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, ActivatedRoute } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  cameFromExpenses,
  subpageBackTarget,
} from '../../core/app-navigation.util';
import {
  AppContextService,
  CurrencyCode,
} from '../../core/app-context.service';
import { AuthService } from '../../core/auth.service';
import { formatApiHttpError } from '../../core/http-error.util';
import {
  MeApiService,
  type IncomeMode,
  type MePreferences,
  type MePreferencesPut,
} from '../../core/me-api.service';
import { routePathForMeState } from '../../core/me-route.util';
import { getStateWithAutoRollover } from '../../core/month-renewal.util';
import {
  effectiveCutoffDayForYmd,
  todayYmdCaracas,
} from '../../core/caracas-date';

@Component({
  selector: 'app-initial-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './initial-form.component.html',
})
export class InitialFormComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly appContext = inject(AppContextService);
  private readonly meApi = inject(MeApiService);
  private readonly auth = inject(AuthService);

  /** Modo de cobro. Distinto de `currency`, que es la moneda de captura. */
  incomeMode: IncomeMode = 'USD';
  /** Moneda para registrar gastos e ingresos extra. En USD/BS coincide con el modo. */
  currency: CurrencyCode = 'USD';
  income = '';
  incomeUsd = '';
  incomeBs = '';
  categoryInput = '';
  categoryDraftError: string | null = null;
  /** Bs por 1 USD (DolarApi); hace falta si hay parte en bolívares. */
  bcvVesPerUsd: number | null = null;
  bcvRateDisplayDate = '';
  bcvLoading = false;
  bcvError: string | null = null;
  bcvStale = false;
  loadError: string | null = null;
  saveError: string | null = null;
  saving = false;
  categories: string[] = [
    'Comida',
    'Mantenimiento Vehicular',
    'Salidas',
    'Varios',
  ];

  /** True cuando ya hay preferencias pero hay que revalidar ingreso por mes nuevo (Caracas). */
  monthlyRenewal = false;
  surplusUsd = 0;
  applySurplus: boolean | null = null;

  /** FEAT-001: Opciones de días de corte (1-31). */
  readonly cutoffDayOptions = Array.from({ length: 31 }, (_, i) => i + 1);
  /** FEAT-001: Día de corte seleccionado (default 1 = comportamiento calendario). */
  cutoffDay = 1;

  get effectiveCutoffThisMonth(): number {
    const configured = Number(this.cutoffDay);
    return effectiveCutoffDayForYmd(todayYmdCaracas(), configured);
  }

  get cutoffDiffersFromEffectiveThisMonth(): boolean {
    return Number(this.cutoffDay) !== this.effectiveCutoffThisMonth;
  }

  get fromExpenses(): boolean {
    return cameFromExpenses(this.route);
  }

  /** Solo actualiza ingreso (renovación mensual o edición desde gastos). */
  get preferencesOnly(): boolean {
    return this.monthlyRenewal || this.fromExpenses;
  }

  get hasSurplusPrompt(): boolean {
    return this.monthlyRenewal && this.surplusUsd > 0;
  }

  get needsBcvRate(): boolean {
    return this.incomeMode === 'BS' || this.incomeMode === 'MIXED';
  }

  ngOnInit(): void {
    if (!this.auth.hasSession()) {
      void this.router.navigate(['/login']);
      return;
    }
    getStateWithAutoRollover(this.meApi).subscribe({
      next: (s) => {
        this.loadError = null;
        // El atrás del navegador y profiles.goBack llegan a /setup sin query.
        // Si ya hay preferencias, el formulario tiene que quedarse para corregir el ingreso.
        this.monthlyRenewal =
          s.preferences != null &&
          Boolean(s.monthRenewal?.requiresSurplusPrompt);
        this.surplusUsd = s.monthRenewal?.surplusUsd ?? 0;
        // FEAT-001: Sincronizar periodo activo y preferencias
        this.appContext.syncActivePeriod(s.activePeriod ?? null);

        if (s.preferences) {
          this.applyLoadedPreferences(s.preferences);
        } else {
          this.appContext.setBsIncomeContext({
            incomeFixedBs: null,
            narrative: null,
            stale: false,
          });
        }
        if (s.categories.length > 0) {
          this.categories = s.categories.map((c) => c.name);
          this.appContext.setCategories(
            s.categories.map((c) => ({ id: c.id, name: c.name })),
          );
        }
      },
      error: (err: unknown) => {
        this.loadError =
          'No se pudo cargar tu configuración. Verifica que el backend esté activo en http://localhost:3088 y vuelve a intentar.';
        this.loadError += ` (${formatApiHttpError(err)})`;
      },
    });
  }

  handleAddCategory(): void {
    this.categoryDraftError = null;
    const trimmed = this.categoryInput.trim();
    if (!trimmed) {
      this.categoryDraftError = 'Escribe un nombre para la categoría';
      return;
    }
    const duplicate = this.categories.some(
      (c) => c.localeCompare(trimmed, 'es', { sensitivity: 'accent' }) === 0,
    );
    if (duplicate) {
      this.categoryDraftError = 'Esa categoría ya está en la lista';
      return;
    }
    this.categories = [...this.categories, trimmed];
    this.categoryInput = '';
  }

  handleRemoveCategory(category: string): void {
    this.categoryDraftError = null;
    this.categories = this.categories.filter((c) => c !== category);
  }

  onCategoryKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.handleAddCategory();
    }
  }

  selectIncomeMode(mode: IncomeMode): void {
    // Si venía de un solo monto, no perder lo ya escrito al pasar a parte y parte.
    if (mode === 'MIXED' && this.incomeMode !== 'MIXED' && this.income) {
      if (this.incomeMode === 'USD' && !this.incomeUsd) {
        this.incomeUsd = this.income;
      }
      if (this.incomeMode === 'BS' && !this.incomeBs) {
        this.incomeBs = this.income;
      }
    }
    this.incomeMode = mode;
    if (mode === 'USD' || mode === 'BS') {
      this.currency = mode;
    }
    if (this.needsBcvRate) {
      this.loadBcvRate();
    } else {
      this.bcvError = null;
    }
  }

  selectCaptureCurrency(code: CurrencyCode): void {
    this.currency = code;
  }

  private applyLoadedPreferences(pref: MePreferences): void {
    const mode =
      pref.incomeMode ?? (pref.defaultCurrency === 'BS' ? 'BS' : 'USD');
    this.incomeMode = mode;
    // La captura sigue en USD o BS aunque el cobro sea mixto.
    this.currency = pref.defaultCurrency === 'BS' ? 'BS' : 'USD';
    this.appContext.syncFromMePreferences(pref);
    // FEAT-001: Cargar día de corte configurado (default 1)
    this.cutoffDay = Number(pref.budgetCycle?.cutoffDay ?? 1);
    if (mode === 'MIXED') {
      this.incomeUsd =
        pref.monthlyIncomeUsd != null ? String(pref.monthlyIncomeUsd) : '';
      this.incomeBs =
        pref.incomeFixedBs != null ? String(pref.incomeFixedBs) : '';
      this.loadBcvRate();
      return;
    }
    if (mode === 'BS') {
      const storedNominalBs = pref.incomeFixedBs;
      if (storedNominalBs === null) {
        // Cliente viejo: solo quedó el USD congelado; se reconstruye el nominal con la tasa de hoy.
        this.loadBcvRate(() => {
          if (this.bcvVesPerUsd !== null && pref.monthlyIncome > 0) {
            this.income = (pref.monthlyIncome * this.bcvVesPerUsd).toFixed(2);
          }
        });
      } else {
        this.income = String(storedNominalBs);
        this.loadBcvRate();
      }
      return;
    }
    this.income = String(pref.monthlyIncome);
  }

  private loadBcvRate(after?: () => void): void {
    this.bcvLoading = true;
    this.bcvError = null;
    this.bcvStale = false;
    this.meApi.getBcvOfficialRateResilient().subscribe({
      next: (r) => {
        this.bcvVesPerUsd = r.vesPerUsd;
        this.bcvRateDisplayDate = r.date;
        this.bcvStale = r.stale || r.fromLocalCache;
        this.bcvLoading = false;
        if (r.fromLocalCache) {
          this.bcvError =
            'Mostrando la última tasa guardada en este dispositivo (servidor no disponible).';
        } else if (r.stale) {
          this.bcvError =
            'Tasa de respaldo: DolarApi no respondió; se usa la última cotización conocida.';
        }
        after?.();
      },
      error: () => {
        this.bcvLoading = false;
        this.bcvVesPerUsd = null;
        this.bcvStale = false;
        this.bcvError =
          'No se pudo cargar la tasa BCV. Revisa la conexión o intenta más tarde.';
      },
    });
  }

  /** Monto numérico del input de ingreso de un solo modo. */
  get incomeAmount(): number {
    return this.parseAmount(this.income);
  }

  get incomeUsdAmount(): number {
    return this.parseAmount(this.incomeUsd);
  }

  get incomeBsAmount(): number {
    return this.parseAmount(this.incomeBs);
  }

  /** Equivalente en USD si el ingreso está en Bs (mismo día que la tasa). */
  get incomeUsdEquivalent(): number | null {
    if (
      this.incomeMode !== 'BS' ||
      this.bcvVesPerUsd == null ||
      this.bcvVesPerUsd <= 0
    ) {
      return null;
    }
    return this.incomeAmount / this.bcvVesPerUsd;
  }

  get mixedBsUsdEquivalent(): number | null {
    if (
      this.incomeMode !== 'MIXED' ||
      this.bcvVesPerUsd == null ||
      this.bcvVesPerUsd <= 0
    ) {
      return null;
    }
    return this.incomeBsAmount / this.bcvVesPerUsd;
  }

  get mixedTotalUsd(): number | null {
    const bsUsd = this.mixedBsUsdEquivalent;
    if (bsUsd == null) {
      return null;
    }
    return this.incomeUsdAmount + bsUsd;
  }

  handleSubmit(): void {
    this.saveError = null;
    if (this.categories.length === 0) {
      this.saveError = 'Por favor completa todos los campos requeridos';
      return;
    }
    if (this.hasSurplusPrompt && this.applySurplus === null) {
      this.saveError =
        'Indica si deseas sumar el saldo sobrante al mes entrante';
      return;
    }
    const putBody = this.buildPreferencesPut();
    if (!putBody) {
      return;
    }
    if (this.hasSurplusPrompt && this.applySurplus !== null) {
      putBody.applySurplus = this.applySurplus;
    }
    // FEAT-001: Incluir configuración de ciclo presupuestario (solo si es corte personalizado)
    // Con cutoffDay=1 usamos modo calendario (legacy), con cualquier otro valor usamos monthly_cutoff
    putBody.budgetCycle = {
      mode: this.cutoffDay === 1 ? 'calendar_month' : 'monthly_cutoff',
      cutoffDay: this.cutoffDay,
    };
    if (this.preferencesOnly) {
      this.saving = true;
      forkJoin([
        this.meApi.updatePreferences(putBody),
        this.meApi.replaceCategories(this.categories),
      ]).subscribe({
        next: ([pref, cats]) => {
          this.saving = false;
          this.appContext.syncFromMePreferences(pref);
          this.appContext.setCategories(
            cats.map((c) => ({ id: c.id, name: c.name })),
          );
          if (this.fromExpenses) {
            void this.router.navigate(['/expenses']);
            return;
          }
          this.meApi.getState().subscribe({
            next: (st) => void this.router.navigate([routePathForMeState(st)]),
            error: (err: unknown) => this.handleSaveFailure(err),
          });
        },
        error: (err: unknown) => this.handleSaveFailure(err),
      });
      return;
    }
    this.saving = true;
    forkJoin([
      this.meApi.updatePreferences(putBody),
      this.meApi.replaceCategories(this.categories),
    ]).subscribe({
      next: ([pref, cats]) => {
        this.saving = false;
        this.appContext.syncFromMePreferences(pref);
        this.appContext.setCategories(
          cats.map((c) => ({ id: c.id, name: c.name })),
        );
        void this.router.navigate(['/profiles']);
      },
      error: (err: unknown) => this.handleSaveFailure(err),
    });
  }

  private buildPreferencesPut(): MePreferencesPut | null {
    if (this.incomeMode === 'MIXED') {
      if (!this.incomeUsd || !this.incomeBs) {
        this.saveError = 'Por favor completa todos los campos requeridos';
        return null;
      }
      if (this.incomeUsdAmount <= 0 || this.incomeBsAmount <= 0) {
        this.saveError =
          'Los montos en USD y en bolívares deben ser mayores que cero';
        return null;
      }
      if (!this.hasUsableBcvRate()) {
        this.saveError =
          'Espera la tasa BCV o revisa la conexión antes de guardar.';
        return null;
      }
      return {
        incomeMode: 'MIXED',
        defaultCurrency: this.currency,
        monthlyIncome: this.incomeUsdAmount,
        monthlyIncomeBs: this.incomeBsAmount,
      };
    }
    if (this.incomeMode === 'BS') {
      if (!this.income) {
        this.saveError = 'Por favor completa todos los campos requeridos';
        return null;
      }
      if (this.incomeAmount <= 0) {
        this.saveError = 'El ingreso mensual debe ser mayor que cero';
        return null;
      }
      if (!this.hasUsableBcvRate()) {
        this.saveError =
          'Espera la tasa BCV o revisa la conexión antes de guardar.';
        return null;
      }
      return {
        incomeMode: 'BS',
        defaultCurrency: 'BS',
        monthlyIncomeBs: this.incomeAmount,
      };
    }
    if (!this.income) {
      this.saveError = 'Por favor completa todos los campos requeridos';
      return null;
    }
    const raw = Number.parseFloat(this.income);
    if (Number.isNaN(raw) || raw <= 0) {
      this.saveError = 'El ingreso mensual debe ser mayor que cero';
      return null;
    }
    return {
      incomeMode: 'USD',
      defaultCurrency: 'USD',
      monthlyIncome: raw,
    };
  }

  private hasUsableBcvRate(): boolean {
    return this.bcvVesPerUsd != null && this.bcvVesPerUsd > 0;
  }

  private parseAmount(value: string): number {
    const n = Number.parseFloat(String(value).replace(',', '.'));
    return Number.isNaN(n) ? 0 : n;
  }

  private handleSaveFailure(err: unknown): void {
    this.saving = false;
    if (err instanceof HttpErrorResponse && err.status === 401) {
      this.auth.clearClientSession();
      this.saveError =
        'Tu sesión expiró. Inicia sesión de nuevo e intenta guardar otra vez.';
      void this.router.navigate(['/login']);
      return;
    }
    this.saveError = formatApiHttpError(err);
    if (
      err instanceof HttpErrorResponse &&
      (err.status === 0 || err.message.includes('Unknown Error'))
    ) {
      this.saveError =
        'No se pudo conectar con el backend (http://localhost:3088). Comprueba que esté en ejecución.';
    }
  }

  goBack(): void {
    void this.router.navigate([subpageBackTarget(this.fromExpenses)]);
  }

  setApplySurplus(value: boolean): void {
    this.applySurplus = value;
  }
}
