import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminService } from '../../../core/services/admin.service';
import { AdminAppointment } from '../../../core/models/admin.model';

interface ClockArcItem {
  apt: AdminAppointment;
  path: string;
  color: string;
  startMin: number;
  endMin: number;
}

interface TimelineEntry {
  type: 'appointment' | 'gap';
  apt?: AdminAppointment;
  gapMinutes?: number;
  gapStart?: string;
  gapEnd?: string;
}

@Component({
  selector: 'app-admin-my-schedule',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="container schedule-container">
      <!-- Header -->
      <div class="schedule-header">
        <div>
          <span class="section-eyebrow">Day-at-a-Glance</span>
          <h1 class="schedule-title">My Schedule</h1>
          <p class="schedule-subtitle">
            {{ selectedDateLabel() }} • {{ myDayAppointments().length }} booking{{ myDayAppointments().length === 1 ? '' : 's' }}
          </p>
        </div>

        <div class="schedule-controls">
          @if (adminService.isSuperadmin()) {
            <div class="scope-pills">
              <button
                type="button"
                class="pill-btn"
                [class.active]="ownerScope() === 'mine'"
                (click)="ownerScope.set('mine')">
                My Bookings
              </button>
              <button
                type="button"
                class="pill-btn"
                [class.active]="ownerScope() === 'all'"
                (click)="ownerScope.set('all')">
                Whole Salon
              </button>
            </div>
          }

          <div class="date-pills">
            <button
              type="button"
              class="pill-btn"
              [class.active]="selectedDate() === todayIso"
              (click)="setDate(todayIso)">
              Today
            </button>
            <button
              type="button"
              class="pill-btn"
              [class.active]="selectedDate() === tomorrowIso"
              (click)="setDate(tomorrowIso)">
              Tomorrow
            </button>
            <input
              type="date"
              class="form-control date-input-sm"
              [value]="selectedDate()"
              (change)="onDateChange($event)">
          </div>

          <button type="button" class="btn btn-outline btn-sm" (click)="loadSchedule()">
            🔄 Refresh
          </button>
        </div>
      </div>

      @if (toastMessage(); as msg) {
        <div class="croppers-alert alert-success">
          <span>✓ {{ msg }}</span>
        </div>
      }

      <!-- Main Split: Chrono-Dial Clock (Left) + Day Timeline (Right) -->
      <div class="schedule-grid">
        <!-- LEFT: THE SALON DAY CLOCK -->
        <section class="croppers-card clock-card" aria-label="Salon Day Clock">
          <div class="clock-card-head">
            <span class="clock-badge">🕒 Salon Day Dial (10 AM – 9 PM)</span>
            <span class="clock-live-time">{{ currentTimeFormatted() }}</span>
          </div>

          <div class="dial-wrapper">
            <svg viewBox="0 0 320 320" class="day-clock-svg" role="img" aria-label="Visual day schedule clock">
              <!-- Outer dial track (10 AM to 9 PM) -->
              <path
                [attr.d]="fullTrackPath"
                fill="none"
                stroke="#ede8df"
                stroke-width="22"
                stroke-linecap="round" />

              <!-- Appointment time arcs -->
              @for (arc of clockArcs(); track arc.apt.id) {
                <path
                  [attr.d]="arc.path"
                  fill="none"
                  [attr.stroke]="arc.color"
                  [attr.stroke-width]="selectedAptId() === arc.apt.id ? 26 : 20"
                  stroke-linecap="round"
                  class="clock-arc"
                  (click)="selectedAptId.set(arc.apt.id)">
                  <title>{{ arc.apt.customer.name }} • {{ arc.apt.service.name }} ({{ formatTime12(arc.apt.startTime) }})</title>
                </path>
              }

              <!-- Hour ticks & labels -->
              @for (tick of hourTicks; track tick.label) {
                <line
                  [attr.x1]="tick.x1"
                  [attr.y1]="tick.y1"
                  [attr.x2]="tick.x2"
                  [attr.y2]="tick.y2"
                  stroke="#a8a29e"
                  stroke-width="1.5" />
                <text
                  [attr.x]="tick.lx"
                  [attr.y]="tick.ly"
                  text-anchor="middle"
                  dominant-baseline="middle"
                  class="dial-hour-label">
                  {{ tick.label }}
                </text>
              }

              <!-- Live NOW hand (shown on Today) -->
              @if (selectedDate() === todayIso && nowHand(); as hand) {
                <line
                  x1="160"
                  y1="160"
                  [attr.x2]="hand.x"
                  [attr.y2]="hand.y"
                  stroke="#1c1917"
                  stroke-width="2.5"
                  stroke-linecap="round" />
                <circle cx="160" cy="160" r="5" fill="#b58840" />
              }

              <!-- Center summary circle -->
              <circle cx="160" cy="160" r="68" fill="#ffffff" stroke="rgba(181, 136, 64, 0.25)" stroke-width="1.5" />
            </svg>

            <!-- Center HTML overlay for crisp typography -->
            <div class="dial-center-readout">
              <span class="dial-eyebrow">{{ dialCenterStatus().eyebrow }}</span>
              <strong class="dial-main">{{ dialCenterStatus().headline }}</strong>
              <span class="dial-sub">{{ dialCenterStatus().sub }}</span>
            </div>
          </div>

          <!-- Legend -->
          <div class="clock-legend">
            <span class="legend-item"><i class="dot dot-booked"></i> Booked</span>
            <span class="legend-item"><i class="dot dot-checkin"></i> Checked In</span>
            <span class="legend-item"><i class="dot dot-inprogress"></i> In Chair</span>
            <span class="legend-item"><i class="dot dot-completed"></i> Completed</span>
          </div>

          <!-- Quick Day Stats -->
          <div class="clock-stats-row">
            <div class="c-stat">
              <span>Completed</span>
              <strong>{{ completedCount() }} / {{ myDayAppointments().length }}</strong>
            </div>
            <div class="c-stat">
              <span>Booked Hours</span>
              <strong>{{ totalBookedHours() }}</strong>
            </div>
            <div class="c-stat">
              <span>Day Value</span>
              <strong class="text-gold">₹{{ dayRevenue() | number }}</strong>
            </div>
          </div>
        </section>

        <!-- RIGHT: CHRONOLOGICAL TIMELINE WITH FREE GAPS -->
        <section class="croppers-card timeline-card" aria-label="Chronological Schedule">
          <div class="timeline-head">
            <h2 class="timeline-heading">Day Flow &amp; Open Windows</h2>
            <a routerLink="/admin/appointments" class="view-link">All Bookings →</a>
          </div>

          @if (timelineEntries().length === 0) {
            <div class="empty-schedule">
              <span class="empty-icon">🗓️</span>
              <h3>Clear Schedule</h3>
              <p>No bookings scheduled for {{ selectedDateLabel() }}.</p>
            </div>
          } @else {
            <div class="timeline-list">
              @for (entry of timelineEntries(); track $index) {
                @if (entry.type === 'gap') {
                  <div class="gap-divider">
                    <span class="gap-pill">
                      ☕ {{ entry.gapMinutes }} min open window ({{ formatTime12(entry.gapStart!) }} – {{ formatTime12(entry.gapEnd!) }})
                    </span>
                  </div>
                } @else if (entry.apt; as apt) {
                  <div
                    class="timeline-slot-card"
                    [class]="'slot-' + apt.status"
                    [class.highlighted]="selectedAptId() === apt.id"
                    (click)="selectedAptId.set(apt.id)">
                    <div class="slot-time-col">
                      <strong>{{ formatTime12(apt.startTime) }}</strong>
                      <span>{{ apt.service.durationMinutes }}m</span>
                    </div>

                    <div class="slot-main-col">
                      <div class="slot-top-line">
                        <strong class="slot-client">{{ apt.customer.name }}</strong>
                        <span class="slot-status-tag" [class]="'tag-' + apt.status">
                          {{ apt.status === 'booked' ? 'Booked'
                           : apt.status === 'checked_in' ? 'Checked In'
                           : apt.status === 'in_progress' ? 'In Chair'
                           : apt.status === 'completed' ? 'Done ✓'
                           : apt.status === 'cancelled' ? 'Cancelled'
                           : 'No-Show' }}
                        </span>
                      </div>
                      <div class="slot-service">{{ apt.service.name }} • ₹{{ apt.netRevenue ?? apt.totalPrice ?? apt.service.price }}</div>
                      <div class="slot-meta">
                        <span>📞 {{ apt.customer.phone }}</span>
                        @if (adminService.isSuperadmin() && ownerScope() === 'all') {
                          <span>• ✂️ {{ getStylistNames(apt) }}</span>
                        }
                      </div>
                    </div>

                    <div class="slot-actions-col" (click)="$event.stopPropagation()">
                      @if (apt.status === 'booked' || apt.status === 'checked_in' || apt.status === 'in_progress') {
                        @if (apt.status === 'booked' && selectedDate() <= todayIso) {
                          <button
                            type="button"
                            class="btn btn-outline btn-sm"
                            (click)="quickUpdateStatus(apt, 'in_progress')">
                            ✂️ Seat
                          </button>
                        }
                        @if (selectedDate() <= todayIso) {
                          <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            (click)="quickUpdateStatus(apt, 'completed')">
                            ✓ Done
                          </button>
                        }
                      }
                    </div>
                  </div>
                }
              }
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styleUrl: './admin-my-schedule.component.css'
})
export class AdminMyScheduleComponent implements OnInit, OnDestroy {
  readonly adminService = inject(AdminService);

  readonly todayIso = new Date().toISOString().split('T')[0];
  readonly tomorrowIso = new Date(Date.now() + 86400000).toISOString().split('T')[0];

  readonly selectedDate = signal<string>(this.todayIso);
  readonly ownerScope = signal<'mine' | 'all'>('mine');
  readonly dayAppointments = signal<AdminAppointment[]>([]);
  readonly selectedAptId = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);
  readonly nowTick = signal<Date>(new Date());

  private timerId?: ReturnType<typeof setInterval>;

  // Dial constants: 10:00 AM (600m) -> 9:00 PM (1260m) mapped across -150 deg .. +150 deg
  private readonly startMin = 600;
  private readonly endMin = 1260;
  private readonly totalSpanMin = 660;
  private readonly startDeg = -150;
  private readonly totalSpanDeg = 300;
  private readonly cx = 160;
  private readonly cy = 160;
  private readonly dialRadius = 116;

  readonly fullTrackPath = this.describeArc(this.cx, this.cy, this.dialRadius, -150, 150);

  readonly hourTicks = Array.from({ length: 12 }, (_, idx) => {
    const hour24 = 10 + idx;
    const min = hour24 * 60;
    const deg = this.minToDeg(min);
    const rad = (deg * Math.PI) / 180;
    const label = hour24 === 12 ? '12p' : hour24 > 12 ? `${hour24 - 12}p` : `${hour24}a`;
    return {
      label,
      x1: this.cx + 98 * Math.sin(rad),
      y1: this.cy - 98 * Math.cos(rad),
      x2: this.cx + 104 * Math.sin(rad),
      y2: this.cy - 104 * Math.cos(rad),
      lx: this.cx + 142 * Math.sin(rad),
      ly: this.cy - 142 * Math.cos(rad)
    };
  });

  readonly selectedDateLabel = computed(() => {
    const d = this.selectedDate();
    if (d === this.todayIso) return 'Today';
    if (d === this.tomorrowIso) return 'Tomorrow';
    return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  });

  readonly currentTimeFormatted = computed(() => {
    return this.nowTick().toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit'
    });
  });

  readonly myDayAppointments = computed(() => {
    const all = this.dayAppointments();
    let filtered = all;

    if (this.adminService.isSuperadmin() && this.ownerScope() === 'mine') {
      const user = this.adminService.currentUser();
      const myStaffId = this.adminService.currentStaffId();
      const myEmail = (user?.email || '').toLowerCase().trim();
      const myName = (user?.name || '').toLowerCase().split(' ')[0];
      const mine = all.filter(a =>
        a.assignedStaff.some(s =>
          (myStaffId && s.id === myStaffId) ||
          (myEmail && (s.email || '').toLowerCase().trim() === myEmail) ||
          (myName && s.name.toLowerCase().includes(myName))
        )
      );
      filtered = mine;
    }

    return [...filtered]
      .filter(a => a.status !== 'cancelled')
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  });

  readonly clockArcs = computed<ClockArcItem[]>(() => {
    const colorMap: Record<string, string> = {
      booked: '#b58840',
      checked_in: '#3b82f6',
      in_progress: '#7c3aed',
      completed: '#22c55e',
      no_show: '#9ca3af'
    };

    return this.myDayAppointments().map(apt => {
      const sMin = this.timeToMinutes(apt.startTime);
      const eMin = Math.max(sMin + 15, this.timeToMinutes(apt.endTime) || sMin + apt.service.durationMinutes);
      const d1 = this.minToDeg(sMin);
      const d2 = Math.max(d1 + 6, this.minToDeg(eMin));
      return {
        apt,
        path: this.describeArc(this.cx, this.cy, this.dialRadius, d1, d2),
        color: colorMap[apt.status] || '#b58840',
        startMin: sMin,
        endMin: eMin
      };
    });
  });

  readonly nowHand = computed(() => {
    const now = this.nowTick();
    const m = now.getHours() * 60 + now.getMinutes();
    if (m < this.startMin || m > this.endMin) return null;
    const rad = (this.minToDeg(m) * Math.PI) / 180;
    return {
      x: this.cx + 96 * Math.sin(rad),
      y: this.cy - 96 * Math.cos(rad)
    };
  });

  readonly dialCenterStatus = computed(() => {
    const apts = this.myDayAppointments();
    const inChair = apts.find(a => a.status === 'in_progress');
    if (inChair) {
      return {
        eyebrow: 'IN CHAIR NOW',
        headline: inChair.customer.name.split(' ')[0],
        sub: inChair.service.name
      };
    }

    const next = apts.find(a => a.status === 'checked_in' || a.status === 'booked');
    if (next) {
      return {
        eyebrow: next.status === 'checked_in' ? 'WAITING NOW' : 'NEXT SLOT',
        headline: this.formatTime12(next.startTime),
        sub: `${next.customer.name.split(' ')[0]} • ${next.service.name}`
      };
    }

    if (apts.length > 0) {
      return {
        eyebrow: 'DAY COMPLETE',
        headline: 'All Done ✓',
        sub: `${this.completedCount()} clients served`
      };
    }

    return {
      eyebrow: 'OPEN DAY',
      headline: 'Free Chair',
      sub: 'No bookings yet'
    };
  });

  readonly completedCount = computed(() =>
    this.myDayAppointments().filter(a => a.status === 'completed').length
  );

  readonly dayRevenue = computed(() =>
    this.myDayAppointments()
      .filter(a => a.status === 'completed')
      .reduce((sum, a) => sum + Number(a.netRevenue ?? a.totalPrice ?? a.service.price ?? 0), 0)
  );

  readonly totalBookedHours = computed(() => {
    const mins = this.myDayAppointments().reduce((sum, a) => sum + (a.service.durationMinutes || 30), 0);
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
  });

  readonly timelineEntries = computed<TimelineEntry[]>(() => {
    const list = this.myDayAppointments();
    const entries: TimelineEntry[] = [];

    for (let i = 0; i < list.length; i++) {
      const current = list[i];
      if (i > 0) {
        const prev = list[i - 1];
        const prevEnd = this.timeToMinutes(prev.endTime) || (this.timeToMinutes(prev.startTime) + prev.service.durationMinutes);
        const currStart = this.timeToMinutes(current.startTime);
        const gap = currStart - prevEnd;
        if (gap >= 20) {
          entries.push({
            type: 'gap',
            gapMinutes: gap,
            gapStart: prev.endTime || this.minutesToTime(prevEnd),
            gapEnd: current.startTime
          });
        }
      }
      entries.push({ type: 'appointment', apt: current });
    }

    return entries;
  });

  async ngOnInit(): Promise<void> {
    this.timerId = setInterval(() => this.nowTick.set(new Date()), 60000);
    await this.loadSchedule();
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
  }

  async loadSchedule(): Promise<void> {
    const apts = await this.adminService.getAppointments({ date: this.selectedDate() });
    this.dayAppointments.set(apts);
  }

  async setDate(dateIso: string): Promise<void> {
    this.selectedDate.set(dateIso);
    this.selectedAptId.set(null);
    await this.loadSchedule();
  }

  async onDateChange(event: Event): Promise<void> {
    const val = (event.target as HTMLInputElement).value;
    if (val) await this.setDate(val);
  }

  async quickUpdateStatus(apt: AdminAppointment, status: 'in_progress' | 'completed'): Promise<void> {
    const ok = await this.adminService.updateAppointmentStatus(apt.id, status);
    if (ok) {
      this.toastMessage.set(
        status === 'completed'
          ? `✓ Completed ${apt.customer.name}`
          : `✂️ Seated ${apt.customer.name} in chair`
      );
      setTimeout(() => this.toastMessage.set(null), 3000);
      await this.loadSchedule();
    }
  }

  getStylistNames(apt: AdminAppointment): string {
    return apt.assignedStaff.length > 0
      ? apt.assignedStaff.map(s => s.name).join(', ')
      : 'Unassigned';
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

  private timeToMinutes(t: string): number {
    if (!t) return 0;
    const parts = t.split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1] || '0', 10);
  }

  private minutesToTime(totalMin: number): string {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
  }

  private minToDeg(min: number): number {
    const clamped = Math.max(this.startMin, Math.min(this.endMin, min));
    return this.startDeg + ((clamped - this.startMin) / this.totalSpanMin) * this.totalSpanDeg;
  }

  private describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
    const sRad = (startAngle * Math.PI) / 180;
    const eRad = (endAngle * Math.PI) / 180;
    const x1 = cx + r * Math.sin(sRad);
    const y1 = cy - r * Math.cos(sRad);
    const x2 = cx + r * Math.sin(eRad);
    const y2 = cy - r * Math.cos(eRad);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
}
