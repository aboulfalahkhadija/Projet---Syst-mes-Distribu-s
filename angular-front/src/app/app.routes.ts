import { Routes } from '@angular/router';
import { Home } from './home/home';
import { Customers } from './customers/customers';
import { Accounts } from './accounts/accounts';
import { BotUi } from './bot-ui/bot-ui';
import { CreditNew } from './credit-new/credit-new';
import { MyCredits } from './my-credits/my-credits';
import { AdvisorRequests } from './advisor-requests/advisor-requests';
import { AdvisorDashboard } from './advisor-dashboard/advisor-dashboard';
import { roleGuard } from './guards/role.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: 'home', component: Home, title: 'Accueil · eBankBot', data: { title: 'Vue d’ensemble', section: 'Banque' } },
  { path: 'customers', component: Customers, title: 'Clients · eBankBot', data: { title: 'Clients', section: 'Banque' } },
  { path: 'accounts', component: Accounts, title: 'Comptes · eBankBot', data: { title: 'Comptes & opérations', section: 'Banque' } },
  { path: 'bot', component: BotUi, title: 'Assistant IA · eBankBot', data: { title: 'Assistant IA (MCP)', section: 'Banque' } },
  // Espace client
  { path: 'credit/new', component: CreditNew, title: 'Demander un crédit · eBankBot', canActivate: [roleGuard],
    data: { roles: ['CLIENT'], title: 'Demander un crédit', section: 'Mon crédit' } },
  { path: 'credit/mine', component: MyCredits, title: 'Mes demandes · eBankBot', canActivate: [roleGuard],
    data: { roles: ['CLIENT'], title: 'Mes demandes', section: 'Mon crédit' } },
  // Espace conseiller
  { path: 'advisor/requests', component: AdvisorRequests, title: 'Demandes · eBankBot', canActivate: [roleGuard],
    data: { roles: ['CONSEILLER'], title: 'Demandes à traiter', section: 'Conseiller' } },
  { path: 'advisor/dashboard', component: AdvisorDashboard, title: 'Tableau de bord · eBankBot', canActivate: [roleGuard],
    data: { roles: ['CONSEILLER'], title: 'Tableau de bord crédit', section: 'Conseiller' } },
  { path: '**', redirectTo: 'home' },
];
