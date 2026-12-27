import { Routes } from '@angular/router';
import {
  requiresPasswordGuard,
  setupPasswordFlowGuard,
} from './core/auth-flow.guards';
import { paymentComparisonEnabledGuard } from './core/payment-comparison.guard';
import { AppAndroidPageComponent } from './pages/app-android/app-android-page.component';
import { ExpensesPageComponent } from './pages/expenses/expenses-page.component';
import { InitialFormComponent } from './pages/initial-form/initial-form.component';
import { LoginPageComponent } from './pages/login/login-page.component';
import { ProfilesPageComponent } from './pages/profiles/profiles-page.component';
import { ResetPasswordPageComponent } from './pages/reset-password/reset-password-page.component';
import { SetupPasswordPageComponent } from './pages/setup-password/setup-password-page.component';
import { HistorialPageComponent } from './pages/historial/historial-page.component';
import { InventoryPageComponent } from './pages/inventory/inventory-page.component';
import { InvitationsPageComponent } from './pages/invitations/invitations-page.component';
import { SplashPageComponent } from './pages/splash/splash-page.component';
import { HomeEntryComponent } from './pages/home/home-entry.component';
import { DescargarPageComponent } from './pages/descargar/descargar-page.component';
import { PaymentComparisonPageComponent } from './pages/payment-comparison/payment-comparison-page.component';
import { legalPublicRoutes } from './pages/legal/legal.routes';

/**
 * Rutas de Spend$ave (mobile).
 *
 * - '/' → Splash screen con animación y verificación de sesión
 * - '/login' → Login/Registro mobile-optimizado
 * - Rutas protegidas requieren sesión válida
 */
export const routes: Routes = [
  { path: '', component: HomeEntryComponent },
  { path: 'splash', component: SplashPageComponent },
  { path: 'login', component: LoginPageComponent },
  { path: 'descargar', component: DescargarPageComponent },
  ...legalPublicRoutes,
  {
    path: 'setup-password',
    component: SetupPasswordPageComponent,
    canActivate: [setupPasswordFlowGuard],
  },
  { path: 'reset-password', component: ResetPasswordPageComponent },
  {
    path: 'setup',
    component: InitialFormComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Ingreso mensual | Spend$ave',
  },
  {
    path: 'profiles',
    component: ProfilesPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Perfiles | Spend$ave',
  },
  {
    path: 'expenses',
    component: ExpensesPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Gastos | Spend$ave',
  },
  {
    path: 'comparar/:id',
    component: PaymentComparisonPageComponent,
    canActivate: [requiresPasswordGuard, paymentComparisonEnabledGuard],
    title: 'Comparar pagos | Spend$ave',
  },
  {
    path: 'comparar',
    component: PaymentComparisonPageComponent,
    canActivate: [requiresPasswordGuard, paymentComparisonEnabledGuard],
    title: 'Comparar pagos | Spend$ave',
  },
  {
    path: 'historial/:ym',
    component: HistorialPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Historial | Spend$ave',
  },
  {
    path: 'historial',
    component: HistorialPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Historial | Spend$ave',
  },
  {
    path: 'invitations',
    component: InvitationsPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Invitaciones | Spend$ave',
  },
  {
    path: 'inventory',
    component: InventoryPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'Inventario | Spend$ave',
  },
  {
    path: 'app-android',
    component: AppAndroidPageComponent,
    canActivate: [requiresPasswordGuard],
    title: 'App Android | Spend$ave',
  },
  { path: '**', redirectTo: 'login' },
];
