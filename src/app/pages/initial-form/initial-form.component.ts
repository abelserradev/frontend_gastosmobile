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
import { MeApiService, type MePreferencesPut } from '../../core/me-api.service';
import { routePathForMeState } from '../../core/me-route.util';
import {
  getStateWithAutoRollover,
  needsSetupScreen,
} from '../../core/month-renewal.util';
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

  currency: CurrencyCode = 'USD';
  income = '';
  categoryInput = '';
  categoryDraftError: string | null = null;
  /** Bs por 1 USD (DolarApi); solo cuando moneda es BS. */
  bcvVesPerUsd: number | null = null;
  bcvRateDisplayDate = '';
  bcvLoading = false;
  bcvError: string | null = null;
  bcvStale = false;
  loadError: string | null = null;
  saveError: string | null = null;
  saving = false;
  /** Evita flash del formulario vacío (0.00) mientras llega /me/state. */
  stateReady = false;
  redirectingAway = false;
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

  ngOnInit(): void {
    if (!this.auth.hasSession()) {
      void this.router.navigate(['/login']);
      return;
    }
    getStateWithAutoRollover(this.meApi).subscribe({
      next: (s) => {
        this.loadError = null;
        if (!needsSetupScreen(s) && !this.fromExpenses) {
          this.redirectingAway = true;
          void this.router.navigate([routePathForMeState(s)]);
          return;
        }
        this.monthlyRenewal =
          s.preferences != null &&
          Boolean(s.monthRenewal?.requiresSurplusPrompt);
        this.surplusUsd = s.monthRenewal?.surplusUsd ?? 0;
        // FEAT-001: Sincronizar periodo activo y preferencias
        this.appContext.syncActivePeriod(s.activePeriod ?? null);

        if (s.preferences) {
          this.currency = s.preferences.defaultCurrency;
          this.appContext.syncFromMePreferences(s.preferences);
          // FEAT-001: Cargar día de corte configurado (default 1)
          this.cutoffDay = Number(s.preferences.budgetCycle?.cutoffDay ?? 1);
          const incomeUsd = s.preferences.monthlyIncome;
          if (this.currency === 'BS') {
            const storedNominalBs = s.preferences.incomeFixedBs;
            if (storedNominalBs === null) {
              this.loadBcvRate(() => {
                if (this.bcvVesPerUsd !== null && incomeUsd > 0) {
                  this.income = (incomeUsd * this.bcvVesPerUsd).toFixed(2);
                }
              });
            } else {
              this.income = String(storedNominalBs);
              this.loadBcvRate();
            }
          } else {
            this.income = String(incomeUsd);
          }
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
        this.stateReady = true;
      },
      error: (err: unknown) => {
        this.loadError =
          'No se pudo cargar tu configuración. Verifica que el backend esté activo y vuelve a intentar.';
        this.loadError += ` (${formatApiHttpError(err)})`;
        this.stateReady = true;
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

  selectCurrency(code: CurrencyCode): void {
    this.currency = code;
    if (code === 'BS') {
      this.loadBcvRate();
    } else {
      this.bcvError = null;
    }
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

  /** Monto numérico del input de ingreso. */
  get incomeAmount(): number {
    const n = Number.parseFloat(String(this.income).replace(',', '.'));
    return Number.isNaN(n) ? 0 : n;
  }

  /** Equivalente en USD si el ingreso está en Bs (mismo día que la tasa). */
  get incomeUsdEquivalent(): number | null {
    if (
      this.currency !== 'BS' ||
      this.bcvVesPerUsd == null ||
      this.bcvVesPerUsd <= 0
    ) {
      return null;
    }
    return this.incomeAmount / this.bcvVesPerUsd;
  }

  handleSubmit(): void {
    this.saveError = null;
    if (!this.income || this.categories.length === 0) {
      this.saveError = 'Por favor completa todos los campos requeridos';
      return;
    }
    if (this.hasSurplusPrompt && this.applySurplus === null) {
      this.saveError =
        'Indica si deseas sumar el saldo sobrante al mes entrante';
      return;
    }
    let putBody: MePreferencesPut;
    if (this.currency === 'BS') {
      if (this.bcvVesPerUsd == null || this.bcvVesPerUsd <= 0) {
        this.saveError =
          'Espera la tasa BCV o revisa la conexión antes de guardar.';
        return;
      }
      putBody = { defaultCurrency: 'BS', monthlyIncomeBs: this.incomeAmount };
    } else {
      const raw = Number.parseFloat(this.income);
      if (Number.isNaN(raw)) {
        this.saveError = 'Ingreso mensual no válido';
        return;
      }
      putBody = { defaultCurrency: 'USD', monthlyIncome: raw };
    }
    if (this.hasSurplusPrompt && this.applySurplus !== null) {
      putBody = { ...putBody, applySurplus: this.applySurplus };
    }
    // FEAT-001: Incluir configuración de ciclo presupuestario (solo si es corte personalizado)
    // Con cutoffDay=1 usamos modo calendario (legacy), con cualquier otro valor usamos monthly_cutoff
    putBody = {
      ...putBody,
      budgetCycle: {
        mode: this.cutoffDay === 1 ? 'calendar_month' : 'monthly_cutoff',
        cutoffDay: this.cutoffDay,
      },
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
