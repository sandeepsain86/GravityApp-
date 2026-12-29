import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PlatformRegistration } from '../../../../core/models/user.model';
import { AdminApiService } from '../../../../core/services/admin-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { OperationsService, type Company } from '../../../../core/services/operations.service';
import { DashboardPage } from './dashboard-page';

function registration(
  id: string,
  app: PlatformRegistration['app'],
  rating: number | null,
  experienceYears: string | null,
  ratingCount = rating === null ? 0 : 1,
  avatarUrl: string | null = null,
): PlatformRegistration {
  return {
    id,
    registrationId: id,
    app,
    name: id,
    email: null,
    phone: null,
    role: 'technician',
    status: 'active',
    registeredAt: null,
    profile: {
      businessName: null,
      companyName: null,
      registeredAddress: null,
      serviceAreas: [],
      specializations: [],
      experienceYears,
      qualification: null,
      online: null,
      busy: false,
      completedServices: 0,
      totalServices: 0,
      totalEarnings: null,
      pendingEarnings: null,
      rating,
      ratingCount,
      ratings: [],
      avatarUrl,
      latestService: null,
    },
  };
}

describe('DashboardPage', () => {
  let fixture: ComponentFixture<DashboardPage>;
  let page: DashboardPage;
  const auth = { canAccess: vi.fn((_page: string) => false) };
  const api = {
    getRegistrations: vi.fn(),
    getUsers: vi.fn(),
    getOperations: vi.fn(),
    getCompanyPortfolio: vi.fn(),
  };
  const operations = {
    companies: [] as Company[],
    slaRiskJobs: () => [],
    liveJobs: () => [],
    invoices: () => [],
    pendingPayouts: () => [],
    pendingApprovals: () => 0,
    openDisputes: () => [],
    lowStockItems: () => [],
    pendingPayoutTotal: () => 0,
    expiringAmcContracts: () => [],
    expiringAmcs: vi.fn(() => []),
    unassignedJobs: () => [],
  };

  beforeEach(async () => {
    auth.canAccess.mockReset().mockReturnValue(false);
    api.getOperations.mockReset();
    api.getCompanyPortfolio.mockReset();
    operations.companies = [];
    operations.expiringAmcs.mockReset().mockReturnValue([]);
    await TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [
        { provide: AdminApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: OperationsService, useValue: operations },
        provideRouter([]),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardPage);
    page = fixture.componentInstance;
  });

  it('ranks every Energy Hub provider and keeps unrated providers below rated ones', () => {
    page.registrations.set([
      registration('rated-low', 'energy-hub', 3.5, '2 years'),
      registration('unrated', 'energy-hub', null, '10 years'),
      registration('rated-high', 'energy-hub', 4.8, '1 year'),
      registration('service-user', 'service-admin', 5, '20 years'),
      registration('rated-mid', 'energy-hub', 4.2, '3 years'),
      registration('rated-other', 'energy-hub', 4, '4 years'),
      registration('rated-last', 'energy-hub', 3, '1 year'),
    ]);

    expect(page.providerPerformance().map((provider) => provider.id)).toEqual([
      'rated-high',
      'rated-mid',
      'rated-other',
      'rated-low',
      'rated-last',
      'unrated',
    ]);
  });

  it('uses review count to break rating ties and selects only rated providers for the podium', () => {
    page.registrations.set([
      registration('high-volume', 'energy-hub', 4.8, '1 year', 8),
      registration('low-volume', 'energy-hub', 4.8, '10 years', 2, 'data:image/png;base64,abc'),
      registration('third', 'energy-hub', 4.7, '5 years', 1),
      registration('unrated', 'energy-hub', null, '20 years'),
    ]);

    expect(page.providerPerformance().map((provider) => provider.id)).toEqual([
      'high-volume',
      'low-volume',
      'third',
      'unrated',
    ]);
    expect(page.topRatedProviders().map((provider) => provider.id)).toEqual([
      'high-volume',
      'low-volume',
      'third',
    ]);
    expect(page.topRatedProviders()[1].profile.avatarUrl).toBe('data:image/png;base64,abc');
    expect(page.topRatedProviders()[0].barHeight).toBe(86);
  });

  it('uses provider name and registration ID as deterministic final rating tie-breakers', () => {
    page.registrations.set([
      registration('Beta', 'energy-hub', 4.5, '2 years', 3),
      registration('Alpha', 'energy-hub', 4.5, '2 years', 3),
    ]);

    expect(page.providerPerformance().map((provider) => provider.id)).toEqual([
      'Alpha',
      'Beta',
    ]);
  });

  it('uses initials when a podium provider has no profile photo', () => {
    expect(page.providerInitials('Ravi Kumar')).toBe('RK');
    expect(page.providerInitials('Ravi')).toBe('R');
    expect(page.providerInitials('  ')).toBe('?');
  });

  it('hides test accounts by default and flags 60-day inactivity and over-50% concentration', async () => {
    const oldActivity = new Date(Date.now() - 61 * 24 * 60 * 60_000).toISOString();
    const recentActivity = new Date(Date.now() - 5 * 24 * 60 * 60_000).toISOString();
    const companies: Company[] = [
      { id: '1', name: 'Acme', gst: '', sites: 1, users: 2, amc: 'Active', totalJobs: 4, revenue: 60, lastActivityAt: oldActivity },
      { id: '2', name: 'Beta', gst: '', sites: 1, users: 1, amc: 'Active', totalJobs: 2, revenue: 40, lastActivityAt: recentActivity },
      { id: '3', name: 'Sandbox Demo', gst: '', sites: 0, users: 0, amc: 'None', totalJobs: 0, revenue: 1000, lastActivityAt: null },
    ];
    auth.canAccess.mockImplementation((pageKey) => pageKey === 'companies');
    api.getOperations.mockImplementation(async (domain: string) => ({
      items: domain === 'companies' ? companies : [],
      sourceStatus: 'connected',
    }));
    operations.companies = companies;

    expect(page.portfolioCompanies()).toHaveLength(2);

    expect(page.portfolioCompanies().map((company) => company.name)).toEqual(['Acme', 'Beta']);
    expect(page.customerSummary().churnRisk).toBe(1);
    expect(page.smartInsights().some((insight) => insight.title.includes('60%'))).toBe(true);

    const showTestAccounts = document.createElement('input');
    showTestAccounts.type = 'checkbox';
    showTestAccounts.checked = true;
    page.setShowTestAccounts({ target: showTestAccounts } as unknown as Event);
    expect(page.portfolioCompanies()).toHaveLength(3);
  });
});
