import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AdminService } from '../../../core/services/admin.service';
import { ExportService } from '../../../core/services/export.service';
import { AdminAppointment, StaffMember } from '../../../core/models/admin.model';
import { StaffPayrollRecord } from '../../../core/models/export.model';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="container dashboard-container">
      <!-- Toast Feedback Message -->
      @if (actionFeedback(); as feedback) {
        <div class="croppers-alert alert-success">
          <span>✓ {{ feedback }}</span>
        </div>
      }

      <!-- Welcome Header -->
      <div class="dashboard-header-row">
        <div>
          <span class="section-eyebrow">
            {{ adminService.isSuperadmin() ? 'Operations & Dispatch' : 'Personal Chair & Station' }}
          </span>
          <h1 class="dashboard-title">
            {{ adminService.isSuperadmin() ? 'Salon Overview' : 'Welcome, ' + currentStaffName() }}
          </h1>
          <p class="dashboard-subtitle">
            {{ adminService.isSuperadmin() 
              ? 'Real-time bookings, staff assignments, and salon floor status.' 
              : 'Your personalized floor schedule, assigned clients, and chair completion status.' }}
          </p>
        </div>
        <div class="header-actions">
          <a routerLink="/admin/appointments" class="btn btn-primary">
            {{ adminService.isSuperadmin() ? 'Manage All Appointments' : 'View My Appointments' }}
          </a>
        </div>
      </div>

      <!-- SUPERADMIN COMPACT SUMMARY STRIP -->
      @if (adminService.isSuperadmin()) {
        <div class="croppers-card compact-summary-strip">
          <div class="summary-chip">
            <span class="s-label">Bookings</span>
            <strong>{{ totalTodayCount() }} ({{ completedTodayCount() }} Done)</strong>
          </div>
          <div class="summary-chip" [class.highlight-warn]="unassignedCount() > 0">
            <span class="s-label">Unassigned</span>
            <strong>{{ unassignedCount() }}</strong>
          </div>
          <div class="summary-chip">
            <span class="s-label">💵 Cash Drawer</span>
            <strong>₹{{ eodReconciliation().cashTotal | number }}</strong>
          </div>
          <div class="summary-chip">
            <span class="s-label">📱 UPI / Card</span>
            <strong>₹{{ eodReconciliation().digitalTotal | number }}</strong>
          </div>
          <div class="summary-chip total-chip">
            <span class="s-label">Day Revenue</span>
            <strong class="text-gold">₹{{ eodReconciliation().totalRevenue | number }}</strong>
          </div>
        </div>

        <!-- LIVE PER-STYLIST CHAIR VIEW (COMMAND CENTER) -->
        <section class="croppers-card live-floor-section" aria-label="Live Salon Floor Chair Board">
          <div class="floor-header">
            <div class="floor-title-group">
              <div class="floor-live-badge">
                <span class="live-dot-pulse"></span>
                <span>LIVE SALON FLOOR</span>
              </div>
              <h2 class="eod-heading">Stylist Chairs &amp; Queue ({{ todayFormattedDate() }})</h2>
            </div>
            <div class="floor-header-actions">
              <button type="button" class="btn btn-outline btn-sm refresh-floor-btn" (click)="loadData()">
                🔄 Refresh Floor
              </button>
              <a routerLink="/admin/appointments" class="btn btn-primary btn-sm">
                + Book Walk-In
              </a>
            </div>
          </div>

          <div class="chairs-board-grid">
            @for (chair of stylistChairColumns(); track chair.staff.id) {
              <div class="chair-column" [class]="'chair-state-' + chair.chairState">
                <!-- Chair Header -->
                <div class="chair-col-header">
                  <div class="chair-stylist-info">
                    <div class="chair-avatar">{{ chair.staff.name.charAt(0) }}</div>
                    <div>
                      <h3 class="chair-stylist-name">{{ chair.staff.name }}</h3>
                      <span class="chair-stylist-role">{{ chair.staff.role }}</span>
                    </div>
                  </div>
                  <span class="chair-state-pill" [class]="'pill-state-' + chair.chairState">
                    {{ chair.chairState === 'in_chair' ? '🟢 In Chair'
                     : chair.chairState === 'waiting' ? '🔵 Waiting'
                     : chair.chairState === 'booked' ? '🟡 Booked'
                     : '⚪ Open' }}
                  </span>
                </div>

                <!-- Chair Mini Stats -->
                <div class="chair-stats-bar">
                  <span>Done: <strong>{{ chair.completedCount }}</strong></span>
                  <span>•</span>
                  <span>Queue: <strong>{{ chair.pendingCount }}</strong></span>
                  <span>•</span>
                  <span class="text-gold"><strong>₹{{ chair.chairRevenue | number }}</strong></span>
                </div>

                <!-- Active / Now Serving Card -->
                @if (chair.activeClient; as activeApt) {
                  <div class="chair-active-slot">
                    <div class="chair-slot-eyebrow">✂️ CURRENTLY IN CHAIR</div>
                    <div class="chair-slot-client">
                      <strong>{{ activeApt.customer.name }}</strong>
                      <span class="chair-slot-time">{{ formatTime12(activeApt.startTime) }}</span>
                    </div>
                    <div class="chair-slot-service">{{ activeApt.service.name }} ({{ activeApt.service.durationMinutes }}m)</div>
                    <button
                      type="button"
                      class="btn btn-sm complete-action-btn chair-full-btn"
                      (click)="onUpdateStatus(activeApt.id, 'completed', activeApt.customer.name)">
                      ✓ Complete Service (₹{{ activeApt.totalPrice || activeApt.service.price }})
                    </button>
                  </div>
                } @else {
                  <div class="chair-empty-active">
                    <span>🪑 Chair is currently open</span>
                  </div>
                }

                <!-- Stylist Timeline List (Checked In, Booked, Completed) -->
                <div class="chair-timeline-list">
                  @if (chair.timelineAppointments.length === 0 && !chair.activeClient) {
                    <p class="chair-no-apts">No bookings assigned today.</p>
                  } @else {
                    @for (apt of chair.timelineAppointments; track apt.id) {
                      <div class="chair-apt-item" [class]="'chair-apt-' + apt.status">
                        <div class="chair-apt-top">
                          <span class="chair-apt-time">{{ formatTime12(apt.startTime) }}</span>
                          <span class="chair-apt-status-mini" [class]="'mini-' + apt.status">
                            {{ apt.status === 'checked_in' ? '👋 Checked In'
                             : apt.status === 'booked' ? '📅 Booked'
                             : apt.status === 'completed' ? '✓ Done'
                             : apt.status === 'cancelled' ? 'Cancelled'
                             : 'No-Show' }}
                          </span>
                        </div>
                        <div class="chair-apt-client">{{ apt.customer.name }}</div>
                        <div class="chair-apt-srv">{{ apt.service.name }} • ₹{{ apt.totalPrice || apt.service.price }}</div>
                        @if (apt.status === 'booked' || apt.status === 'checked_in') {
                          <div class="chair-quick-actions">
                            <button
                              type="button"
                              class="chair-step-btn step-start"
                              (click)="onUpdateStatus(apt.id, 'in_progress', apt.customer.name)">
                              ✂️ Seat
                            </button>
                            <button
                              type="button"
                              class="chair-step-btn step-done"
                              (click)="onCompleteAppointment(apt.id, apt.customer.name)">
                              ✓ Done
                            </button>
                          </div>
                        }
                      </div>
                    }
                  }
                </div>
              </div>
            }

            <!-- Unassigned / Walk-in Queue Column -->
            <div class="chair-column unassigned-queue-column" [class.has-unassigned]="unassignedFloorQueue().length > 0">
              <div class="chair-col-header">
                <div class="chair-stylist-info">
                  <div class="chair-avatar unassigned-avatar">⏳</div>
                  <div>
                    <h3 class="chair-stylist-name">Unassigned Queue</h3>
                    <span class="chair-stylist-role">Needs Stylist Dispatch</span>
                  </div>
                </div>
                <span class="chair-state-pill" [class.pill-state-waiting]="unassignedFloorQueue().length > 0" [class.pill-state-open]="unassignedFloorQueue().length === 0">
                  {{ unassignedFloorQueue().length }} Waiting
                </span>
              </div>

              <div class="chair-timeline-list">
                @if (unassignedFloorQueue().length === 0) {
                  <div class="chair-empty-active">
                    <span>✓ All today's guests are assigned to a chair!</span>
                  </div>
                } @else {
                  @for (apt of unassignedFloorQueue(); track apt.id) {
                    <div class="chair-apt-item chair-apt-unassigned">
                      <div class="chair-apt-top">
                        <span class="chair-apt-time">{{ formatTime12(apt.startTime) }}</span>
                        <span class="chair-apt-status-mini mini-booked">
                          {{ apt.bookingSource === 'walk_in' ? '🚶 Walk-in' : '🌐 Online' }}
                        </span>
                      </div>
                      <div class="chair-apt-client">{{ apt.customer.name }}</div>
                      <div class="chair-apt-srv">{{ apt.service.name }} • ₹{{ apt.totalPrice || apt.service.price }}</div>

                      <div class="quick-assign-row">
                        <select
                          class="form-control quick-assign-select"
                          [attr.aria-label]="'Assign stylist for ' + apt.customer.name"
                          (change)="onQuickAssign(apt.id, $event, apt.customer.name)">
                          <option value="">Assign Chair →</option>
                          @for (st of staffList(); track st.id) {
                            <option [value]="st.id">{{ st.name }}</option>
                          }
                        </select>
                      </div>
                    </div>
                  }
                }
              </div>
            </div>
          </div>
        </section>
      } @else {
        <!-- STAFF STATION METRIC CARDS -->
        <div class="metrics-grid">
          <div class="croppers-card metric-card">
            <div class="metric-top">
              <span class="metric-label">My Scheduled Today</span>
              <div class="metric-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
              </div>
            </div>
            <div class="metric-value">{{ staffTodayTotal() }}</div>
            <span class="metric-hint">Clients assigned to your chair</span>
          </div>

          <div class="croppers-card metric-card">
            <div class="metric-top">
              <span class="metric-label">My Completed Today</span>
              <div class="metric-icon success-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              </div>
            </div>
            <div class="metric-value text-success">{{ staffCompletedTotal() }}</div>
            <span class="metric-hint">Clients successfully serviced</span>
          </div>

          <div class="croppers-card metric-card">
            <div class="metric-top">
              <span class="metric-label">Next Client Slot</span>
              <div class="metric-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
              </div>
            </div>
            <div class="metric-value next-slot-value">{{ nextClientTime() }}</div>
            <span class="metric-hint">{{ nextClientHint() }}</span>
          </div>

          <div class="croppers-card metric-card">
            <div class="metric-top">
              <span class="metric-label">My Service Value</span>
              <div class="metric-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
                  <line x1="12" y1="1" x2="12" y2="23"></line>
                  <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
                </svg>
              </div>
            </div>
            <div class="metric-value text-gold">₹{{ staffServiceRevenue() }}</div>
            <span class="metric-hint">Today's assigned service total</span>
          </div>
        </div>

        <!-- STYLIST NOW SERVING & NEXT UP FOCUS WIDGET (Feature 5.1 & 5.2) -->
        <div class="croppers-card station-focus-widget">
          <div class="focus-header">
            <div class="focus-title-wrap">
              <span class="live-dot-pulse"></span>
              <span class="focus-title">Active Station Queue</span>
            </div>
            <div class="daily-ticker-chip">
              <span class="ticker-icon">⚡</span>
              <span>Today: <strong>{{ staffCompletedTotal() }} Done</strong> • <strong class="text-gold">+₹{{ todayIncentiveEarned() | number }} Commission Earned</strong></span>
            </div>
          </div>

          <div class="focus-cards-row">
            <!-- Now Serving in Chair -->
            <div class="focus-slot-box now-serving-box">
              @if (nowServingClient(); as currentApt) {
                <div class="slot-badge-label">
                  {{ currentApt.status === 'in_progress' ? '✂️ IN CHAIR NOW (IN PROGRESS)'
                   : currentApt.status === 'checked_in' ? '👋 WAITING AT STATION (CHECKED IN)'
                   : '📅 UP NEXT AT YOUR STATION' }}
                </div>
                <div class="slot-body">
                  <div class="slot-client-info">
                    <h2 class="slot-client-name"><strong>{{ currentApt.customer.name }}</strong></h2>
                    <span class="slot-service-name">{{ currentApt.service.name }}</span>
                    <div class="slot-meta-row">
                      <span class="slot-time">⏰ {{ formatTime12(currentApt.startTime) }} ({{ currentApt.service.durationMinutes }}m)</span>
                      <span>•</span>
                      <a [href]="'tel:' + currentApt.customer.phone" class="slot-phone">📞 {{ currentApt.customer.phone }}</a>
                    </div>
                  </div>
                  @if (currentApt.status === 'booked') {
                    <button
                      type="button"
                      class="btn btn-primary complete-chair-btn"
                      (click)="onUpdateStatus(currentApt.id, 'checked_in', currentApt.customer.name)">
                      👋 Check In Client
                    </button>
                  } @else if (currentApt.status === 'checked_in') {
                    <button
                      type="button"
                      class="btn btn-primary complete-chair-btn"
                      (click)="onUpdateStatus(currentApt.id, 'in_progress', currentApt.customer.name)">
                      ✂️ Start Service
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="btn btn-primary complete-chair-btn"
                      (click)="onCompleteAppointment(currentApt.id, currentApt.customer.name)">
                      ✓ Complete Service
                    </button>
                  }
                </div>
              } @else {
                <div class="slot-badge-label">NOW SERVING (IN CHAIR)</div>
                <div class="slot-empty">
                  <span class="empty-chair-icon">🪑</span>
                  <span>Chair is clear — all clients for today are completed!</span>
                </div>
              }
            </div>

            <!-- Up Next -->
            <div class="focus-slot-box up-next-box">
              <div class="slot-badge-label">UP NEXT</div>
              @if (upNextClient(); as nextApt) {
                <div class="slot-body">
                  <div class="slot-client-info">
                    <h3 class="slot-client-name"><strong>{{ nextApt.customer.name }}</strong></h3>
                    <span class="slot-service-name">{{ nextApt.service.name }}</span>
                    <span class="slot-time">Scheduled at <strong>{{ formatTime12(nextApt.startTime) }}</strong> ({{ nextApt.service.durationMinutes }}m)</span>
                  </div>
                  <span class="up-next-tag">Next in line</span>
                </div>
              } @else {
                <div class="slot-empty">
                  <span>No upcoming clients waiting.</span>
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- Staff Personal Queue & Station Profile (Superadmin uses the Live Floor Board above) -->
      @if (!adminService.isSuperadmin()) {
        <div class="dashboard-split-grid">
          <div class="croppers-card station-card">
            <div class="card-head">
              <h3 class="card-heading">My Station</h3>
              <span class="status-pill active-pill">Active On Floor</span>
            </div>

            <div class="station-profile-box">
              <div class="station-avatar-lg">{{ currentStaffName().charAt(0) }}</div>
              <div class="station-meta">
                <strong class="station-staff-name">{{ currentStaffName() }}</strong>
                <span class="station-specialization">{{ currentStaffRole() }}</span>
                <span class="station-phone">{{ currentStaffPhone() }}</span>
              </div>
            </div>

            <div class="station-earnings-box">
              <div class="card-head" style="margin-bottom: 8px;">
                <span class="guidance-title">My Earnings:</span>
                <span class="status-pill" [class.pill-completed]="staffPayrollSummary()?.payoutStatus === 'Paid' || staffPayrollSummary()?.payoutStatus === 'Approved'">
                  {{ staffPayrollSummary()?.payoutStatus || 'Active' }}
                </span>
              </div>
              <div class="earnings-grid">
                <div class="earnings-col">
                  <span class="earnings-sub">Base Salary</span>
                  <strong class="earnings-num">₹{{ staffBaseSalary() | number }}</strong>
                </div>
                <div class="earnings-col">
                  <span class="earnings-sub">Incentives ({{ staffIncentiveRate() }}%)</span>
                  <strong class="earnings-num text-gold">+₹{{ staffIncentiveEarned() | number }}</strong>
                </div>
                <div class="earnings-col total-col">
                  <span class="earnings-sub">Net Payout</span>
                  <strong class="earnings-num text-success">₹{{ staffNetPayout() | number }}</strong>
                </div>
              </div>
            </div>
          </div>

          <div class="croppers-card queue-card">
            <div class="card-head">
              <h3 class="card-heading">My Clients Today</h3>
              <a routerLink="/admin/appointments" class="view-link">View All →</a>
            </div>

            <div class="queue-list">
              @if (todayAppointments().length === 0) {
                <p class="empty-hint">No appointments assigned to your station today.</p>
              } @else {
                @for (apt of todayAppointments(); track apt.id) {
                  <div class="queue-item">
                    <div class="queue-time">
                      <span class="time-main">{{ formatTime12(apt.startTime) }}</span>
                      <span class="time-dur">{{ apt.service.durationMinutes }}m</span>
                    </div>

                    <div class="queue-info">
                      <div class="queue-client-row">
                        <strong>{{ apt.customer.name }}</strong>
                        <span class="service-pill">{{ apt.service.name }}</span>
                      </div>
                      <span class="queue-phone">+91 {{ apt.customer.phone }}</span>
                    </div>

                    <div class="queue-action-col">
                      @if (apt.status === 'booked' || apt.status === 'checked_in' || apt.status === 'in_progress') {
                        <button
                          type="button"
                          class="btn btn-sm btn-primary complete-action-btn"
                          (click)="onCompleteAppointment(apt.id, apt.customer.name)">
                          ✓ Complete
                        </button>
                      } @else if (apt.status === 'completed') {
                        <span class="status-pill active-pill">Completed ✓</span>
                      } @else if (apt.status === 'cancelled') {
                        <span class="status-pill cancelled-pill">Cancelled</span>
                      } @else if (apt.status === 'no_show') {
                        <span class="status-pill noshow-pill">No-Show</span>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styleUrl: './admin-dashboard.component.css'
})
export class AdminDashboardComponent implements OnInit {
  readonly adminService = inject(AdminService);
  private readonly exportService = inject(ExportService);

  readonly staffList = signal<StaffMember[]>([]);
  readonly todayAppointments = signal<AdminAppointment[]>([]);
  readonly staffPayrollSummary = signal<StaffPayrollRecord | null>(null);
  readonly actionFeedback = signal<string | null>(null);

  readonly todayFormattedDate = computed(() => {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  });

  // Superadmin Metrics
  readonly totalTodayCount = computed(() => this.todayAppointments().length);
  readonly unassignedCount = computed(() => 
    this.todayAppointments().filter(
      a => a.assignedStaff.length === 0 && (a.status === 'booked' || a.status === 'checked_in' || a.status === 'in_progress')
    ).length
  );
  readonly completedTodayCount = computed(() => 
    this.todayAppointments().filter(a => a.status === 'completed').length
  );

  /**
   * Live Per-Stylist Chair Board columns (Superadmin View)
   */
  readonly stylistChairColumns = computed(() => {
    const today = this.todayAppointments();
    const activeStaff = this.staffList().filter(s => s.is_active !== false);

    return activeStaff.map(staff => {
      const chairApts = today
        .filter(a => a.assignedStaff.some(s => s.id === staff.id))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      const activeClient = chairApts.find(a => a.status === 'in_progress') || null;
      const waitingClients = chairApts.filter(a => a.status === 'checked_in');
      const upcomingClients = chairApts.filter(a => a.status === 'booked');
      const completedClients = chairApts.filter(a => a.status === 'completed');

      const chairState: 'in_chair' | 'waiting' | 'booked' | 'open' =
        activeClient ? 'in_chair'
        : waitingClients.length > 0 ? 'waiting'
        : upcomingClients.length > 0 ? 'booked'
        : 'open';

      // Timeline shows all appointments except the currently highlighted activeClient
      const timelineAppointments = chairApts.filter(a => !activeClient || a.id !== activeClient.id);
      const chairRevenue = completedClients.reduce(
        (sum, a) => sum + (a.totalPrice || a.service.price || 0),
        0
      );

      return {
        staff,
        chairState,
        activeClient,
        timelineAppointments,
        completedCount: completedClients.length,
        pendingCount: waitingClients.length + upcomingClients.length,
        chairRevenue
      };
    });
  });

  /**
   * Walk-in & online appointments awaiting stylist assignment today
   */
  readonly unassignedFloorQueue = computed(() => {
    return this.todayAppointments()
      .filter(
        a =>
          a.assignedStaff.length === 0 &&
          a.status !== 'completed' &&
          a.status !== 'cancelled' &&
          a.status !== 'no_show'
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  });

  readonly eodReconciliation = computed(() => {
    const today = this.todayAppointments();
    const completed = today.filter(a => a.status === 'completed');

    const totalRevenue = completed.reduce((sum, a) => sum + (a.totalPrice || a.service.price || 0), 0);
    const cashTotal = completed
      .filter(a => a.paymentMethod === 'cash')
      .reduce((sum, a) => sum + (a.totalPrice || a.service.price || 0), 0);
    const digitalTotal = completed
      .filter(a => a.paymentMethod === 'upi' || a.paymentMethod === 'card')
      .reduce((sum, a) => sum + (a.totalPrice || a.service.price || 0), 0);

    const walkinRevenue = completed
      .filter(a => a.bookingSource === 'walk_in')
      .reduce((sum, a) => sum + (a.totalPrice || a.service.price || 0), 0);
    const onlineRevenue = completed
      .filter(a => a.bookingSource === 'online' || !a.bookingSource)
      .reduce((sum, a) => sum + (a.totalPrice || a.service.price || 0), 0);

    const staffIncentiveLiability = completed.reduce((sum, a) => {
      const rate = a.assignedStaff?.[0]?.incentive_percentage ?? 15;
      const commissionBase = a.netRevenue ?? a.totalPrice ?? a.service.price ?? 0;
      return sum + Math.round((commissionBase * rate) / 100);
    }, 0);

    return {
      totalServices: completed.length,
      totalRevenue,
      cashTotal,
      digitalTotal,
      walkinRevenue,
      onlineRevenue,
      staffIncentiveLiability,
      netSalonRetained: totalRevenue - staffIncentiveLiability
    };
  });

  // Staff Personal Station Metrics
  readonly currentStaffMember = computed(() => {
    const staffId = this.adminService.currentStaffId();
    return this.staffList().find(s => s.id === staffId);
  });

  readonly currentStaffName = computed(() => {
    return this.currentStaffMember()?.name || this.adminService.currentUser()?.name || 'Stylist';
  });

  readonly currentStaffRole = computed(() => {
    const s = this.currentStaffMember();
    return s ? `${s.role} (${s.specialization.toUpperCase()} SPECIALIST)` : 'Hair Stylist';
  });

  readonly currentStaffPhone = computed(() => {
    return this.currentStaffMember()?.phone || '+91 98765 43211';
  });

  readonly staffTodayTotal = computed(() => this.todayAppointments().length);

  readonly staffCompletedTotal = computed(() => 
    this.todayAppointments().filter(a => a.status === 'completed').length
  );

  readonly staffServiceRevenue = computed(() => {
    return this.todayAppointments().reduce((sum, apt) => sum + (apt.service.price || 0), 0);
  });

  readonly staffBaseSalary = computed(() => 
    this.staffPayrollSummary()?.baseSalary ?? (this.currentStaffMember()?.base_salary || 22000)
  );

  readonly staffIncentiveRate = computed(() => 
    this.staffPayrollSummary()?.incentiveRatePercentage ?? (this.currentStaffMember()?.incentive_percentage || 15)
  );

  readonly staffIncentiveEarned = computed(() => 
    this.staffPayrollSummary()?.incentiveAmount ?? 0
  );

  readonly staffNetPayout = computed(() => 
    this.staffPayrollSummary()?.netSalaryPayable ?? this.staffBaseSalary()
  );

  readonly nextClientAppointment = computed(() => {
    const active = this.todayAppointments().filter(
      a => a.status === 'in_progress' || a.status === 'checked_in' || a.status === 'booked'
    );
    if (active.length === 0) return null;

    // Priority: in_progress > checked_in > earliest booked
    const priority: Record<string, number> = {
      in_progress: 0,
      checked_in: 1,
      booked: 2
    };
    return [...active].sort((a, b) => {
      const pDiff = (priority[a.status] ?? 9) - (priority[b.status] ?? 9);
      return pDiff !== 0 ? pDiff : a.startTime.localeCompare(b.startTime);
    })[0];
  });

  readonly nowServingClient = computed(() => {
    return this.nextClientAppointment();
  });

  readonly upNextClient = computed(() => {
    const current = this.nowServingClient();
    const upcoming = this.todayAppointments()
      .filter(a => (a.status === 'checked_in' || a.status === 'booked') && a.id !== current?.id)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return upcoming[0] || null;
  });

  readonly todayIncentiveEarned = computed(() => {
    const rate = this.staffIncentiveRate();
    const completedRevenue = this.todayAppointments()
      .filter(a => a.status === 'completed')
      .reduce((sum, a) => sum + (a.netRevenue ?? a.totalPrice ?? a.service.price ?? 0), 0);
    return Math.round((completedRevenue * rate) / 100);
  });

  readonly nextClientTime = computed(() => {
    const next = this.nextClientAppointment();
    return next ? this.formatTime12(next.startTime) : 'All Done';
  });

  readonly nextClientHint = computed(() => {
    const next = this.nextClientAppointment();
    return next ? `${next.customer.name} (${next.service.name})` : 'No upcoming bookings today';
  });

  async ngOnInit(): Promise<void> {
    await this.loadData();
  }

  async loadData(): Promise<void> {
    const todayStr = new Date().toISOString().split('T')[0];
    const isStaff = this.adminService.isStaff();
    const currentStaffId = this.adminService.currentStaffId();

    const [staff, appointments, summary] = await Promise.all([
      this.adminService.getStaffMembers(),
      this.adminService.getAppointments({ date: todayStr }),
      isStaff && currentStaffId ? this.exportService.getStaffPersonalSummary(currentStaffId) : Promise.resolve(null)
    ]);

    this.staffList.set(staff);
    this.todayAppointments.set(appointments);
    if (summary) {
      this.staffPayrollSummary.set(summary);
    }
  }

  async onUpdateStatus(
    appointmentId: string,
    status: 'booked' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show',
    customerName: string
  ): Promise<void> {
    const success = await this.adminService.updateAppointmentStatus(appointmentId, status);
    if (success) {
      const labels: Record<string, string> = {
        checked_in: 'Checked In',
        in_progress: 'In Chair (In Progress)',
        completed: 'Completed',
        cancelled: 'Cancelled',
        no_show: 'No-Show'
      };
      this.showToast(`${customerName} → ${labels[status] || status}.`);
      await this.loadData();
    }
  }

  async onCompleteAppointment(appointmentId: string, customerName: string): Promise<void> {
    await this.onUpdateStatus(appointmentId, 'completed', customerName);
  }

  async onQuickAssign(appointmentId: string, event: Event, customerName: string): Promise<void> {
    if (!this.adminService.isSuperadmin()) return;
    const select = event.target as HTMLSelectElement;
    const staffId = select.value;
    if (!staffId) return;

    const staff = this.staffList().find(s => s.id === staffId);
    if (!staff) return;

    const res = await this.adminService.assignStaff(appointmentId, staff);
    if (res.success) {
      this.showToast(`Assigned ${customerName} to ${staff.name}'s chair.`);
      await this.loadData();
    }
  }

  private showToast(msg: string): void {
    this.actionFeedback.set(msg);
    setTimeout(() => this.actionFeedback.set(null), 3500);
  }

  getStylistNames(staffList: StaffMember[]): string {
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
