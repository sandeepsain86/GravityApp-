import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../../../../core/services/admin-api.service';
import { OperationsService } from '../../../../core/services/operations.service';
import type { PlatformRegistration } from '../../../../core/models/user.model';

type AppFilter = 'all' | 'energy-hub' | 'service-admin';
type PartnerRoleFilter = 'all' | 'service' | 'repairing' | 'panelmaker' | 'supplier';

const PARTNER_ROLES: Array<{
  id: Exclude<PartnerRoleFilter, 'all'>;
  title: string;
  desc: string;
  icon: 'users' | 'tool' | 'grid' | 'truck';
}> = [
  { id: 'service', title: 'Service Partners', desc: 'Onsite jobs, workflow and earnings', icon: 'users' },
  { id: 'repairing', title: 'Repairing Partners', desc: 'Workshop repairs and job queue', icon: 'tool' },
  { id: 'panelmaker', title: 'Panel Makers', desc: 'Requests and production queue', icon: 'grid' },
  { id: 'supplier', title: 'Suppliers', desc: 'Catalog, products and deliveries', icon: 'truck' },
];

const PARTNER_FLOWS = [
  { title: 'Onboarding', steps: 'Mobile → OTP → Profile → Documents → Review' },
  { title: 'Job lifecycle', steps: 'Incoming → Accepted → Workflow → Success' },
  { title: 'Delivery', steps: 'Delivery job → Confirmation → Success' },
  { title: 'Operations', steps: 'Schedule → Earnings → Profile → Specializations' },
];

@Component({
  selector: 'app-directory-page',
  imports: [RouterLink],
  templateUrl: './directory-page.html',
  styleUrl: './directory-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DirectoryPage {
  private readonly api = inject(AdminApiService);
  readonly operations = inject(OperationsService);

  readonly registrations = signal<PlatformRegistration[]>([]);
  readonly energyHubCount = signal(0);
  readonly serviceAdminCount = signal(0);
  readonly activeFilter = signal<AppFilter>('all');
  readonly search = signal('');
  readonly page = signal(1);
  readonly total = signal(0);
  readonly serverPageCount = signal(1);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly pageSize = 24;
  readonly roleFilter = signal<PartnerRoleFilter>('all');
  readonly partnerRoles = computed(() => PARTNER_ROLES.map((role) => ({
    ...role,
    count: this.operations.partnerRoleCounts().find((item) => item.type === role.id)?.count ?? 0,
  })));
  readonly partnerFlows = PARTNER_FLOWS;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  readonly totalPartners = computed(() =>
    this.operations.partnerRoleCounts().reduce((total, role) => total + role.count, 0),
  );

  readonly filtered = computed(() => {
    return this.registrations();
  });

  readonly onlineCount = computed(
    () => this.registrations().filter(
      (registration) => registration.app === 'energy-hub' && registration.profile.online === true,
    ).length,
  );
  readonly onlineRate = computed(() =>
    this.energyHubCount()
      ? Math.round((this.onlineCount() / this.energyHubCount()) * 100)
      : 0,
  );
  readonly pageCount = computed(() => Math.max(1, this.serverPageCount()));
  readonly visibleRegistrations = computed(() => {
    return this.registrations();
  });
  readonly showingStart = computed(() =>
    this.total() ? (this.page() - 1) * this.pageSize + 1 : 0,
  );
  readonly showingEnd = computed(() =>
    Math.min(this.page() * this.pageSize, this.total()),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await this.api.getRegistrationsPage({
        page: this.page(),
        pageSize: this.pageSize,
        q: this.search().trim(),
        app: this.activeFilter(),
        role: this.roleFilter(),
      });
      this.registrations.set(result.registrations);
      this.total.set(result.total);
      this.serverPageCount.set(result.pageCount);
      this.page.set(result.page);
      this.energyHubCount.set(result.energyHubCount ?? 0);
      this.serviceAdminCount.set(result.serviceAdminCount ?? 0);
    } catch (error) {
      this.error.set(this.api.errorMessage(error, 'Unable to load registered accounts.'));
    } finally {
      this.loading.set(false);
    }
  }

  setFilter(filter: AppFilter): void {
    this.activeFilter.set(filter);
    this.page.set(1);
    void this.load();
  }

  setRoleFilter(filter: PartnerRoleFilter): void {
    this.roleFilter.set(this.roleFilter() === filter ? 'all' : filter);
    this.activeFilter.set(filter === 'all' ? this.activeFilter() : 'energy-hub');
    this.page.set(1);
    void this.load();
  }

  changePage(nextPage: number): void {
    this.page.set(Math.min(Math.max(nextPage, 1), this.pageCount()));
    void this.load();
  }

  updateSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.page.set(1);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { void this.load(); }, 300);
  }

  clearSearch(): void {
    this.search.set('');
    this.page.set(1);
    void this.load();
  }

  clearFilters(): void {
    this.activeFilter.set('all');
    this.roleFilter.set('all');
    this.clearSearch();
  }

  appLabel(app: PlatformRegistration['app']): string {
    return app === 'energy-hub' ? 'Energy Hub' : 'Service Admin';
  }

  appIconName(app: PlatformRegistration['app']): 'pulse' | 'tool' {
    return app === 'energy-hub' ? 'pulse' : 'tool';
  }

  formatLabel(value: string | null | undefined): string {
    if (!value) return 'Not provided';
    return value.replace(/[_-]+/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  }

  formatDate(value: string | null): string {
    if (!value) return 'Not recorded';
    const date = Date.parse(value);
    return Number.isNaN(date)
      ? 'Not recorded'
      : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
  }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(value);
  }
}
