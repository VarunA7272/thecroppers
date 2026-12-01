import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AdminService } from '../../../core/services/admin.service';
import { CustomerCrmProfile } from '../../../core/models/admin.model';

@Component({
  selector: 'app-admin-customers',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="container crm-container">
      <div class="page-title-row">
        <div>
          <span class="section-eyebrow">
            {{ adminService.isSuperadmin() ? 'Client Intelligence & Retention' : 'My Regulars & Style Notes' }}
          </span>
          <h1 class="page-title">Customer CRM Profiles</h1>
          <p class="page-subtitle">
            {{ adminService.isSuperadmin()
              ? 'Full salon visit history, lifetime spend, preferred stylists, and private stylist notes.'
              : 'Clients you have served, their visit history with you, and style preference notes.' }}
          </p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="loadProfiles()">
          🔄 Refresh Clients
        </button>
      </div>

      @if (toastMessage(); as msg) {
        <div class="croppers-alert alert-success">
          <span>✓ {{ msg }}</span>
        </div>
      }

      <!-- Summary KPIs -->
      <div class="crm-kpi-grid">
        <div class="croppers-card crm-kpi-card">
          <span class="kpi-label">Total Clients</span>
          <strong class="kpi-val">{{ profiles().length }}</strong>
        </div>
        <div class="croppers-card crm-kpi-card">
          <span class="kpi-label">Repeat / VIP (2+ Visits)</span>
          <strong class="kpi-val text-gold">{{ repeatClientCount() }}</strong>
        </div>
        <div class="croppers-card crm-kpi-card">
          <span class="kpi-label">Due for Re-Book (25+ Days)</span>
          <strong class="kpi-val text-warning">{{ dueForRebookCount() }}</strong>
        </div>
        <div class="croppers-card crm-kpi-card">
          <span class="kpi-label">Tracked Lifetime Spend</span>
          <strong class="kpi-val text-success">₹{{ totalTrackedSpend() | number }}</strong>
        </div>
      </div>

      <!-- Search & Filter Bar -->
      <div class="croppers-card crm-filter-bar">
        <div class="crm-search-wrap">
          <span class="search-icon">🔍</span>
          <input
            type="text"
            class="form-control crm-search-input"
            placeholder="Search by client name, phone number, or stylist note..."
            [value]="searchTerm()"
            (input)="onSearch($event)">
        </div>
        <div class="crm-filter-pills">
          <button
            type="button"
            class="status-pill-btn"
            [class.active]="filterMode() === 'all'"
            (click)="filterMode.set('all')">
            All ({{ profiles().length }})
          </button>
          <button
            type="button"
            class="status-pill-btn"
            [class.active]="filterMode() === 'vip'"
            (click)="filterMode.set('vip')">
            Repeat / VIP ({{ repeatClientCount() }})
          </button>
          <button
            type="button"
            class="status-pill-btn"
            [class.active]="filterMode() === 'due'"
            (click)="filterMode.set('due')">
            Due for Trim ({{ dueForRebookCount() }})
          </button>
        </div>
      </div>

      <!-- Master-Detail CRM Grid -->
      @if (filteredProfiles().length === 0) {
        <div class="croppers-card empty-crm-card">
          <p>No client profiles match your current search or filter.</p>
        </div>
      } @else {
        <div class="crm-split-grid">
          <!-- Left: Client Directory -->
          <div class="crm-directory-list">
            @for (client of filteredProfiles(); track client.phone) {
              <button
                type="button"
                class="croppers-card client-list-card"
                [class.selected]="selectedClient()?.phone === client.phone"
                (click)="selectClient(client)">
                <div class="client-list-top">
                  <div class="client-avatar">{{ client.name.charAt(0) }}</div>
                  <div class="client-list-meta">
                    <strong class="client-list-name">{{ client.name }}</strong>
                    <span class="client-list-phone">+91 {{ client.phone }}</span>
                  </div>
                  <div class="client-spend-badge">₹{{ client.lifetimeSpend | number }}</div>
                </div>

                <div class="client-list-tags">
                  <span class="mini-tag">{{ client.totalVisits }} visit{{ client.totalVisits > 1 ? 's' : '' }}</span>
                  @if (client.daysSinceLastVisit !== null && client.daysSinceLastVisit >= 25) {
                    <span class="mini-tag due-tag">⏰ {{ client.daysSinceLastVisit }}d ago</span>
                  } @else if (client.lastVisitDate) {
                    <span class="mini-tag">Last: {{ client.lastVisitDate }}</span>
                  }
                  @if (client.preferenceNotes) {
                    <span class="mini-tag note-tag">📝 Has Notes</span>
                  }
                </div>
              </button>
            }
          </div>

          <!-- Right: Client Profile Detail -->
          @if (selectedClient(); as activeClient) {
            <div class="croppers-card client-detail-panel">
              <div class="detail-header">
                <div class="detail-identity">
                  <div class="detail-avatar-lg">{{ activeClient.name.charAt(0) }}</div>
                  <div>
                    <h2 class="detail-name">{{ activeClient.name }}</h2>
                    <a [href]="'tel:' + activeClient.phone" class="detail-phone">📞 +91 {{ activeClient.phone }}</a>
                  </div>
                </div>
                <div class="detail-ltv-box">
                  <span class="ltv-label">Lifetime Spend</span>
                  <strong class="ltv-val text-gold">₹{{ activeClient.lifetimeSpend | number }}</strong>
                </div>
              </div>

              <!-- Quick Profile Stats -->
              <div class="detail-stats-row">
                <div class="d-stat">
                  <span class="d-label">Total / Completed</span>
                  <strong>{{ activeClient.totalVisits }} / {{ activeClient.completedVisits }}</strong>
                </div>
                <div class="d-stat">
                  <span class="d-label">Preferred Stylist</span>
                  <strong>{{ activeClient.preferredStylist }}</strong>
                </div>
                <div class="d-stat">
                  <span class="d-label">Last Visit</span>
                  <strong>
                    {{ activeClient.lastVisitDate || '—' }}
                    @if (activeClient.daysSinceLastVisit !== null) {
                      <small>({{ activeClient.daysSinceLastVisit }}d ago)</small>
                    }
                  </strong>
                </div>
              </div>

              @if (activeClient.topServices.length > 0) {
                <div class="top-services-strip">
                  <span class="strip-label">Top Services:</span>
                  @for (srv of activeClient.topServices; track srv) {
                    <span class="service-chip">{{ srv }}</span>
                  }
                </div>
              }

              <!-- Stylist Preference Notes (The Secret Weapon) -->
              <div class="notes-editor-box">
                <div class="notes-header">
                  <label class="notes-title" for="crmPreferenceNotes">📝 Stylist Preference Notes</label>
                  <span class="notes-hint">Saved across all future visits</span>
                </div>

                <div class="quick-note-tags">
                  @for (tag of quickNoteTags; track tag) {
                    <button type="button" class="quick-tag-btn" (click)="appendQuickTag(tag)">
                      + {{ tag }}
                    </button>
                  }
                </div>

                <textarea
                  id="crmPreferenceNotes"
                  rows="3"
                  class="form-control notes-textarea"
                  placeholder="e.g. Likes low skin fade on sides, sensitive scalp, prefers black coffee..."
                  [value]="draftNotes()"
                  (input)="onNotesInput($event)"></textarea>

                <div class="notes-actions">
                  <button type="button" class="btn btn-primary btn-sm" (click)="saveNotes(activeClient)">
                    Save Preference Notes
                  </button>
                </div>
              </div>

              <!-- Visit History Timeline -->
              <div class="visit-history-section">
                <h3 class="history-heading">Visit History ({{ activeClient.appointments.length }})</h3>
                <div class="visit-timeline">
                  @for (apt of activeClient.appointments; track apt.id) {
                    <div class="visit-row">
                      <div class="visit-date-col">
                        <strong>{{ apt.date }}</strong>
                        <span>{{ formatTime12(apt.startTime) }}</span>
                      </div>
                      <div class="visit-info-col">
                        <div class="visit-srv">{{ apt.service.name }}</div>
                        <div class="visit-meta">
                          Stylist: {{ getStylistNames(apt.assignedStaff) }} • {{ apt.referenceNumber }}
                        </div>
                      </div>
                      <div class="visit-amount-col">
                        <span class="visit-status" [class]="'vs-' + apt.status">{{ apt.status }}</span>
                        <strong>₹{{ apt.netRevenue ?? apt.totalPrice ?? apt.service.price | number }}</strong>
                      </div>
                    </div>
                  }
                </div>
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './admin-customers.component.css'
})
export class AdminCustomersComponent implements OnInit {
  readonly adminService = inject(AdminService);

  readonly profiles = signal<CustomerCrmProfile[]>([]);
  readonly searchTerm = signal<string>('');
  readonly filterMode = signal<'all' | 'vip' | 'due'>('all');
  readonly selectedClientPhone = signal<string | null>(null);
  readonly draftNotes = signal<string>('');
  readonly toastMessage = signal<string | null>(null);

  readonly quickNoteTags = [
    'Low skin fade',
    'Scissor trim only on top',
    'Sensitive scalp',
    'Hot towel finish',
    'Black coffee'
  ];

  readonly repeatClientCount = computed(() =>
    this.profiles().filter(p => p.totalVisits >= 2).length
  );

  readonly dueForRebookCount = computed(() =>
    this.profiles().filter(p => p.daysSinceLastVisit !== null && p.daysSinceLastVisit >= 25).length
  );

  readonly totalTrackedSpend = computed(() =>
    this.profiles().reduce((sum, p) => sum + p.lifetimeSpend, 0)
  );

  readonly filteredProfiles = computed(() => {
    let list = this.profiles();
    const mode = this.filterMode();
    if (mode === 'vip') {
      list = list.filter(p => p.totalVisits >= 2);
    } else if (mode === 'due') {
      list = list.filter(p => p.daysSinceLastVisit !== null && p.daysSinceLastVisit >= 25);
    }

    const q = this.searchTerm().trim().toLowerCase();
    if (q) {
      list = list.filter(
        p =>
          p.name.toLowerCase().includes(q) ||
          p.phone.includes(q) ||
          p.preferenceNotes.toLowerCase().includes(q)
      );
    }
    return list;
  });

  readonly selectedClient = computed(() => {
    const list = this.filteredProfiles();
    if (list.length === 0) return null;
    const phone = this.selectedClientPhone();
    return list.find(p => p.phone === phone) || list[0];
  });

  async ngOnInit(): Promise<void> {
    await this.loadProfiles();
  }

  async loadProfiles(): Promise<void> {
    const list = await this.adminService.getCustomerCrmProfiles();
    this.profiles.set(list);
    const current = this.selectedClient();
    if (current) {
      this.selectedClientPhone.set(current.phone);
      this.draftNotes.set(current.preferenceNotes);
    }
  }

  selectClient(client: CustomerCrmProfile): void {
    this.selectedClientPhone.set(client.phone);
    this.draftNotes.set(client.preferenceNotes);
  }

  onSearch(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
    const active = this.selectedClient();
    if (active) {
      this.draftNotes.set(active.preferenceNotes);
    }
  }

  onNotesInput(event: Event): void {
    this.draftNotes.set((event.target as HTMLTextAreaElement).value);
  }

  appendQuickTag(tag: string): void {
    const current = this.draftNotes().trim();
    if (current.toLowerCase().includes(tag.toLowerCase())) return;
    this.draftNotes.set(current ? `${current}, ${tag}` : tag);
  }

  saveNotes(client: CustomerCrmProfile): void {
    const notes = this.draftNotes().trim();
    this.adminService.saveCustomerPreferenceNotes(client.phone, notes);
    this.profiles.update(list =>
      list.map(p => (p.phone === client.phone ? { ...p, preferenceNotes: notes } : p))
    );
    this.toastMessage.set(`Saved preference notes for ${client.name}.`);
    setTimeout(() => this.toastMessage.set(null), 3000);
  }

  getStylistNames(staffList: { name: string }[]): string {
    if (!staffList || staffList.length === 0) return 'Unassigned';
    return staffList.map(s => s.name).join(', ');
  }

  formatTime12(timeStr: string): string {
    if (!timeStr) return '';
    const parts = timeStr.split(':');
    let hour = parseInt(parts[0], 10);
    const minute = parts[1] || '00';
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    if (hour === 0) hour = 12;
    return `${hour}:${minute} ${ampm}`;
  }
}
