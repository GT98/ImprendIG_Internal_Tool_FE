import { salesGuard } from './auth/sales.guard';
import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { adminGuard } from './auth/admin.guard';
import { clientGuard } from './auth/client.guard';
import { notClientGuard } from './auth/not-client.guard';
import { setterGuard } from './auth/setter.guard';
import { AuthService } from './auth/auth.service';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login.component').then(m => m.LoginComponent),
    title: 'Accedi',
  },
  {
    path: 'prenota/gestisci/:token',
    loadComponent: () =>
      import('./features/prenota/gestisci.component').then(m => m.GestisciComponent),
    title: 'La tua call',
  },
  {
    path: 'gestisci/:token',
    loadComponent: () =>
      import('./features/prenota/gestisci.component').then(m => m.GestisciComponent),
    title: 'La tua call',
  },
  {
    path: 'grazie/:token',
    loadComponent: () =>
      import('./features/prenota/grazie.component').then(m => m.GrazieComponent),
    title: 'Ci siamo!',
  },
  {
    path: 'prenota/:academy',
    loadComponent: () =>
      import('./features/prenota/prenota.component').then(m => m.PrenotaComponent),
    title: 'Prenota una call',
  },
  {
    path: 'w/:token',
    loadComponent: () =>
      import('./features/seller-task/seller-task.component').then(m => m.SellerTaskComponent),
    title: 'Messaggio pronto',
  },
  {
    path: 'form/:token',
    loadComponent: () =>
      import('./features/onboarding-form/onboarding-form.component').then(m => m.OnboardingFormComponent),
    title: 'Form onboarding',
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/shell/shell.component').then(m => m.ShellComponent),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => {
          const role = inject(AuthService).currentUser()?.role;
          if (role === 'admin') return 'dashboard';
          if (role === 'client') return 'area-cliente';
          return 'chiamate';
        },
      },
      {
        path: 'notifiche-whatsapp',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/notifiche-wa/notifiche-wa.component').then(m => m.NotificheWaComponent),
        title: 'Notifiche WhatsApp',
      },
      {
        path: 'area-cliente',
        canActivate: [clientGuard],
        loadComponent: () =>
          import('./features/area-cliente/area-cliente.component').then(m => m.AreaClienteComponent),
        title: 'La mia area',
      },
      {
        path: 'area-cliente/leads',
        canActivate: [clientGuard],
        loadComponent: () =>
          import('./features/area-cliente/area-cliente-leads.component').then(m => m.AreaClienteLeadsComponent),
        title: 'I miei lead',
      },
      {
        path: 'area-cliente/clienti',
        canActivate: [clientGuard],
        loadComponent: () =>
          import('./features/area-cliente/area-cliente-clienti.component').then(m => m.AreaClienteClientiComponent),
        title: 'Le mie clienti',
      },
      { path: 'area-cliente/vendite', redirectTo: 'area-cliente/clienti' },
      {
        path: 'dashboard',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
        title: 'Dashboard',
      },
      {
        path: 'chiamate',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/calls/calls.component').then(m => m.CallsComponent),
        title: 'Chiamate',
      },
      {
        path: 'provvigioni',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/commissions/commissions.component').then(m => m.CommissionsComponent),
        title: 'Provvigioni',
      },
      {
        path: 'clienti',
        // venditrici/admin; tra i client solo quelli in SALES_PAGE_CLIENT_IDS
        canActivate: [salesGuard],
        loadComponent: () =>
          import('./features/clients/clients.component').then(m => m.ClientsComponent),
        title: 'Vendite',
      },
      {
        path: 'catalogo',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/catalog/catalog.component').then(m => m.CatalogComponent),
        title: 'Catalogo',
      },
      {
        path: 'bundle',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/bundle/bundle-generator.component').then(
            m => m.BundleGeneratorComponent,
          ),
        title: 'Generatore bundle',
      },
      {
        path: 'onboarding',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/onboarding/onboarding.component').then(m => m.OnboardingComponent),
        title: 'Onboarding',
      },
      {
        path: 'team',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/team/team.component').then(m => m.TeamComponent),
        title: 'Team',
      },
      {
        path: 'customers',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/customers/customers-list.component').then(m => m.CustomersListComponent),
        title: 'Clienti',
      },
      {
        path: 'leads',
        canActivate: [setterGuard],
        loadComponent: () =>
          import('./features/leads/leads-list.component').then(m => m.LeadsListComponent),
        title: 'Lead',
      },
      // TODO: implementare Task Tracker
      // {
      //   path: 'task-tracker',
      //   loadComponent: () =>
      //     import('./features/tasks/tasks.component').then(m => m.TasksComponent),
      //   title: 'Attività',
      // },
      {
        path: 'commesse',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/commesse/commesse.component').then(m => m.CommesseComponent),
        title: 'Commesse',
      },
      {
        path: 'formazione',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/formazione/formazione.component').then(m => m.FormazioneComponent),
        title: 'Formazione vendita',
      },
      {
        path: 'rendicontazioni',
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/rendicontazioni/rendicontazioni.component').then(m => m.RendicontazioniComponent),
        title: 'Rendicontazioni',
      },
      {
        path: 'rendicontazioni/print',
        loadComponent: () =>
          import('./features/rendicontazioni/report-print.component').then(m => m.ReportPrintComponent),
        title: 'Report PDF',
      },
      // TODO: implementare Bot AI
      // {
      //   path: 'bot-log',
      //   loadComponent: () =>
      //     import('./features/bot-log/bot-log.component').then(m => m.BotLogComponent),
      //   title: 'Attività Bot',
      // },
      {
        path: 'lead-ads',
        // anteprima di prova per admin e setter
        canActivate: [setterGuard],
        loadComponent: () =>
          import('./features/turno/turno.component').then(m => m.TurnoComponent),
        title: 'Lead ADS',
      },
      { path: 'turno', redirectTo: 'lead-ads' },
      {
        path: 'turni',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/turno/turni-admin.component').then(m => m.TurniAdminComponent),
        title: 'Turni setter',
      },
      {
        path: 'disponibilita',
        // venditrici e setter inseriscono i propri orari; l'admin quelli di tutte
        canActivate: [notClientGuard],
        loadComponent: () =>
          import('./features/agenda/disponibilita.component').then(m => m.DisponibilitaComponent),
        title: 'Disponibilità',
      },
      {
        path: 'prenotazioni',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/agenda/prenotazioni-config.component').then(m => m.PrenotazioniConfigComponent),
        title: 'Prenotazioni',
      },
      {
        path: 'wix-routing',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/wix-routing/wix-routing.component').then(m => m.WixRoutingComponent),
        title: 'Automazioni Wix',
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/profile/profile.component').then(m => m.ProfileComponent),
        title: 'Il mio profilo',
      },
    ],
  },
  // Link corti per i clienti (bookings.imprendig.com/travel): in fondo, così le
  // pagine del portale hanno sempre la precedenza
  {
    path: ':academy',
    loadComponent: () =>
      import('./features/prenota/prenota.component').then(m => m.PrenotaComponent),
    title: 'Prenota una call',
  },
];
