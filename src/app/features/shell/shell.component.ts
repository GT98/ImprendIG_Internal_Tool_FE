import { Component, computed, effect, inject, signal } from '@angular/core';
import { SALES_PAGE_CLIENT_IDS } from '../../auth/sales.guard';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { SalesStateService } from '../../sales-state.service';
import { AuthService } from '../../auth/auth.service';
import { ThemeService } from '../../theme.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent } from '../../shared/avatar.component';
import { ToastContainerComponent } from '../../shared/toast.component';
import { TimesheetReminderService } from '../../timesheet/timesheet-reminder.service';
import { TrainingAccessService } from '../../training/training-access.service';
import { bannerText } from '../../timesheet/timesheet-due';

interface NavItem  { path: string; label: string; icon: string; adminOnly?: boolean; clientOnly?: boolean; setterOnly?: boolean; hideFromClient?: boolean; exactMatch?: boolean; clientIds?: number[]; employeeOnly?: boolean; trainingOnly?: boolean }
interface NavGroup { id: string; label: string; items: NavItem[]; adminOnly?: boolean; clientOnly?: boolean; hideFromClient?: boolean }

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'cliente', label: 'La mia area', clientOnly: true,
    items: [
      { path: 'area-cliente', label: 'Dashboard', icon: 'home', clientOnly: true, exactMatch: true },
      { path: 'area-cliente/leads', label: 'Lead', icon: 'phone', clientOnly: true },
      { path: 'area-cliente/clienti', label: 'Clienti', icon: 'users', clientOnly: true },
      { path: 'clienti', label: 'Vendite', icon: 'card', clientOnly: true, clientIds: SALES_PAGE_CLIENT_IDS },
    ],
  },
  {
    id: 'commerciale', label: 'Commerciale', hideFromClient: true,
    items: [
      // anteprima per le setter. TODO lancio turni: togliere il banner "anteprima" e SHIFT_NOTIFY=true sul backend
      { path: 'lead-ads', label: 'Lead ADS', icon: 'zap', setterOnly: true },
      { path: 'chiamate', label: 'Chiamate', icon: 'phone' },
      { path: 'disponibilita', label: 'Disponibilità', icon: 'clock' },
      { path: 'clienti', label: 'Vendite', icon: 'users' },
      { path: 'customers', label: 'Clienti', icon: 'users' },
      { path: 'leads', label: 'Lead', icon: 'target', setterOnly: true },
    ],
  },
  {
    id: 'finanza', label: 'Finanza', hideFromClient: true,
    items: [
      { path: 'provvigioni', label: 'Provvigioni', icon: 'chart' },
      { path: 'rendicontazioni', label: 'Rendicontazioni', icon: 'receipt', adminOnly: true },
      // i dipendenti vedono la stessa pagina come "Il mio timesheet": provvigioni del mese, conferma e invio
      { path: 'rendicontazioni', label: 'Il mio timesheet', icon: 'receipt', employeeOnly: true },
    ],
  },
  {
    id: 'strumenti', label: 'Strumenti', hideFromClient: true,
    items: [
      { path: 'catalogo', label: 'Link pagamento', icon: 'card' },
      { path: 'bundle', label: 'Generatore bundle', icon: 'grid' },
      // TODO: implementare Task Tracker
      // { path: 'task-tracker', label: 'Task Tracker', icon: 'checkSquare' },
    ],
  },
  {
    id: 'formazione', label: 'Formazione', hideFromClient: true,
    items: [
      // visibile a chi è abilitato alla formazione (partecipanti, formatrice) e agli admin
      { path: 'formazione', label: 'Formazione vendita', icon: 'trophy', trainingOnly: true },
    ],
  },
  {
    id: 'amministrazione', label: 'Amministrazione', adminOnly: true,
    items: [
      { path: 'dashboard', label: 'Dashboard', icon: 'home' },
      { path: 'commesse', label: 'Commesse', icon: 'edit' },
      // { path: 'onboarding', label: 'Onboarding', icon: 'send' },
      { path: 'team', label: 'Team', icon: 'users' },
      { path: 'prenotazioni', label: 'Prenotazioni', icon: 'calendar', adminOnly: true },
      { path: 'notifiche-whatsapp', label: 'Notifiche WhatsApp', icon: 'send', adminOnly: true },
      { path: 'turni', label: 'Turni setter', icon: 'clock', adminOnly: true },
      { path: 'wix-routing', label: 'Automazioni Wix', icon: 'zap', adminOnly: true },
      // TODO: implementare Bot AI
      // { path: 'bot-log', label: 'Attività Bot', icon: 'activity' },
    ],
  },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, AvatarComponent, ToastContainerComponent],
  templateUrl: './shell.component.html',
  host: { style: 'display:block;height:100%' },
})
export class ShellComponent {
  readonly state = inject(SalesStateService);
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly reminder = inject(TimesheetReminderService);
  readonly training = inject(TrainingAccessService);
  /** Banner del timesheet da inviare: sempre visibile finché non viene inviato */
  readonly tsBanner = computed(() => {
    const due = this.reminder.due();
    return due ? { due, ...bannerText(due) } : null;
  });
  private readonly router = inject(Router);

  readonly dropdownOpen = signal(false);
  readonly moreSheetOpen = signal(false);

  private readonly _collapsed = signal<Set<string>>(
    new Set(JSON.parse(localStorage.getItem('nav-collapsed') ?? '[]') as string[]),
  );

  readonly visibleGroups = computed(() => {
    const user = this.auth.currentUser();
    const role = user?.role;
    const isAdmin = role === 'admin';
    const isClient = role === 'client';
    const isSetter = isAdmin || user?.setterId != null;
    const isEmployee = !isAdmin && !isClient && user?.sellerId != null;
    return NAV_GROUPS
      .map(g => ({
        ...g,
        items: g.items.filter(i =>
          (!i.adminOnly || isAdmin) &&
          (!i.clientOnly || isClient) &&
          (!i.setterOnly || isSetter) &&
          (!i.employeeOnly || isEmployee) &&
          (!i.trainingOnly || this.training.me()?.visible === true) &&
          (!i.clientIds || (user?.clientId != null && i.clientIds.includes(Number(user.clientId)))),
        ),
      }))
      .filter(g =>
        (!g.adminOnly || isAdmin) &&
        (!g.clientOnly || isClient) &&
        (!g.hideFromClient || !isClient) &&
        g.items.length > 0,
      );
  });

  readonly allNavItems = computed(() => this.visibleGroups().flatMap(g => g.items));
  readonly primaryMobileItems = computed(() => this.allNavItems().slice(0, 4));

  readonly userRoleLabel = computed(() => {
    const role = this.auth.currentUser()?.role ?? '';
    return role.charAt(0).toUpperCase() + role.slice(1);
  });

  readonly navAvatar = computed(() => {
    const u = this.auth.currentUser();
    const first = u?.name?.charAt(0)?.toUpperCase() ?? u?.email?.charAt(0)?.toUpperCase() ?? '?';
    const last = u?.lastName?.charAt(0)?.toUpperCase() ?? '';
    return { initials: first + last, color: '#4f46e5', name: '', id: '', role: '' };
  });

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(e => (e as NavigationEnd).urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  readonly currentPageLabel = computed(() => {
    const url = this.currentUrl();
    return this.allNavItems().find(n => url.includes(n.path))?.label ?? 'Chiamate';
  });

  isCollapsed(id: string): boolean { return this._collapsed().has(id); }

  toggleGroup(id: string): void {
    this._collapsed.update(set => {
      const next = new Set(set);
      next.has(id) ? next.delete(id) : next.add(id);
      localStorage.setItem('nav-collapsed', JSON.stringify([...next]));
      return next;
    });
  }

  toggleDropdown(): void { this.dropdownOpen.update(v => !v); }
  closeDropdown(): void { this.dropdownOpen.set(false); }

  constructor() {
    // a ogni cambio pagina si riverifica (al massimo una volta al minuto)
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => { this.reminder.refresh(); this.training.refresh(); });
    effect(() => {
      document.documentElement.style.setProperty('--accent', this.state.accent());
    });
  }
}
