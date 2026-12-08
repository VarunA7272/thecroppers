import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AdminService } from '../../../core/services/admin.service';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ReactiveFormsModule],
  template: `
    <div class="admin-wrapper">
      <!-- Admin Top Bar -->
      <header class="admin-nav-bar">
        <div class="container admin-nav-container">
          <!-- Top Row: Brand on left, User Controls on right -->
          <div class="admin-top-row">
            <div class="admin-brand-group">
              <span class="admin-logo-mark">TC</span>
              <div class="admin-title">
                <strong>The Croppers</strong>
                <span class="admin-sub">Jabalpur Operations</span>
              </div>
            </div>

            <!-- Top Right: Admin Badge, User Info, Change Password, and Sign Out Button -->
            <div class="admin-user-group">
              <span class="admin-badge" [class.staff-badge]="adminService.isStaff()">
                {{ adminService.isSuperadmin() ? 'SUPERADMIN' : 'STAFF' }}
              </span>
              <div class="admin-user-info">
                <span class="user-name">{{ adminService.currentUser()?.name || 'Administrator' }}</span>
                <span class="user-role">{{ adminService.isSuperadmin() ? 'Owner' : 'Staff' }}</span>
              </div>
              <button type="button" class="btn btn-outline btn-sm change-pw-btn" (click)="openPasswordModal()" title="Change Password">
                <svg class="logout-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                <span class="logout-text">Password</span>
              </button>
              <button type="button" class="btn btn-outline btn-sm logout-btn" (click)="onLogout()" title="Sign Out">
                <svg class="logout-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
                <span class="logout-text">Sign Out</span>
              </button>
            </div>
          </div>

          <!-- Mobile-Optimized Horizontal Pill Navigation -->
          <nav class="admin-links" aria-label="Admin Navigation">
            <a routerLink="/admin/dashboard" routerLinkActive="active">
              <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="7" height="9"></rect>
                <rect x="14" y="3" width="7" height="5"></rect>
                <rect x="14" y="12" width="7" height="9"></rect>
                <rect x="3" y="16" width="7" height="5"></rect>
              </svg>
              <span>Today's Floor</span>
            </a>
            <a routerLink="/admin/my-schedule" routerLinkActive="active">
              <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
              <span>My Schedule</span>
            </a>
            <a routerLink="/admin/appointments" routerLinkActive="active">
              <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              <span>Appointments</span>
            </a>
            <a routerLink="/admin/customers" routerLinkActive="active">
              <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <span>Clients</span>
            </a>
            
            <!-- Superadmin Setup Tabs -->
            @if (adminService.isSuperadmin()) {
              <span class="nav-group-divider" aria-hidden="true"></span>
              <a routerLink="/admin/services" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="6" cy="6" r="3"></circle>
                  <circle cx="6" cy="18" r="3"></circle>
                  <line x1="20" y1="4" x2="8.12" y2="15.88"></line>
                  <line x1="14.47" y1="14.48" x2="20" y2="20"></line>
                  <line x1="8.12" y1="8.12" x2="12" y2="12"></line>
                </svg>
                <span>Services</span>
              </a>
              <a routerLink="/admin/media" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                  <circle cx="8.5" cy="8.5" r="1.5"></circle>
                  <polyline points="21 15 16 10 5 21"></polyline>
                </svg>
                <span>Media</span>
              </a>
              <a routerLink="/admin/staff" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
                <span>Staff & Payroll</span>
              </a>
              <a routerLink="/admin/export" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>
                <span>Reports</span>
              </a>
              <a routerLink="/admin/settings" routerLinkActive="active">
                <svg class="nav-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="3"></circle>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                </svg>
                <span>Settings</span>
              </a>
            }
          </nav>
        </div>
      </header>

      <!-- Admin View Container -->
      <main class="admin-content-area">
        <router-outlet></router-outlet>
      </main>

      @if (pwToast()) {
        <div class="pw-toast" role="status">{{ pwToast() }}</div>
      }

      @if (isPasswordModalOpen()) {
        <div class="pw-modal-backdrop" (click)="closePasswordModal()">
          <div class="pw-modal-card" (click)="$event.stopPropagation()">
            <div class="pw-modal-header">
              <h3>Change Your Password</h3>
              <button type="button" class="pw-close-btn" (click)="closePasswordModal()" aria-label="Close">✕</button>
            </div>

            <form [formGroup]="passwordForm" (ngSubmit)="submitPasswordChange()" class="pw-modal-body">
              <p class="pw-modal-sub">
                Update login password for <strong>{{ adminService.currentUser()?.email }}</strong>.
              </p>

              <div class="form-group">
                <label class="form-label" for="ownNewPassword">New Password (min 6 chars)</label>
                <div class="password-input-wrap">
                  <input
                    [type]="showNewPassword() ? 'text' : 'password'"
                    id="ownNewPassword"
                    formControlName="newPassword"
                    class="form-control"
                    placeholder="Enter new password">
                  <button
                    type="button"
                    class="toggle-password-btn"
                    (click)="showNewPassword.set(!showNewPassword())"
                    [attr.aria-label]="showNewPassword() ? 'Hide password' : 'Show password'">
                    @if (showNewPassword()) {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
                        <line x1="1" y1="1" x2="23" y2="23"/>
                      </svg>
                    } @else {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    }
                  </button>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label" for="ownConfirmPassword">Confirm New Password</label>
                <div class="password-input-wrap">
                  <input
                    [type]="showConfirmPassword() ? 'text' : 'password'"
                    id="ownConfirmPassword"
                    formControlName="confirmPassword"
                    class="form-control"
                    placeholder="Re-enter new password">
                  <button
                    type="button"
                    class="toggle-password-btn"
                    (click)="showConfirmPassword.set(!showConfirmPassword())"
                    [attr.aria-label]="showConfirmPassword() ? 'Hide confirm password' : 'Show confirm password'">
                    @if (showConfirmPassword()) {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
                        <line x1="1" y1="1" x2="23" y2="23"/>
                      </svg>
                    } @else {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    }
                  </button>
                </div>
                @if (passwordForm.hasError('passwordMismatch') && (passwordForm.get('confirmPassword')?.dirty || passwordForm.get('confirmPassword')?.touched)) {
                  <span class="field-error-hint">Passwords do not match</span>
                }
              </div>

              @if (pwError()) {
                <div class="pw-error-banner">{{ pwError() }}</div>
              }

              <div class="pw-modal-actions">
                <button type="button" class="btn btn-outline btn-sm" (click)="closePasswordModal()">Cancel</button>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="passwordForm.invalid || isSavingPassword()">
                  {{ isSavingPassword() ? 'Updating...' : 'Update Password' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
  styleUrl: './admin-layout.component.css'
})
export class AdminLayoutComponent implements OnInit, OnDestroy {
  readonly adminService = inject(AdminService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  private idleCheckTimer: ReturnType<typeof setInterval> | null = null;
  private lastTouchMs = 0;

  private readonly onUserActivity = (): void => {
    const now = Date.now();
    if (now - this.lastTouchMs > 15000) {
      this.lastTouchMs = now;
      this.adminService.touchSessionActivity();
    }
  };

  private readonly onVisibilityOrFocus = (): void => {
    if (document.visibilityState === 'visible') {
      void this.checkIdleTimeout();
    }
  };

  ngOnInit(): void {
    this.adminService.touchSessionActivity();
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.onUserActivity, { passive: true });
      window.addEventListener('keydown', this.onUserActivity, { passive: true });
      window.addEventListener('touchstart', this.onUserActivity, { passive: true });
      window.addEventListener('scroll', this.onUserActivity, { passive: true });
      document.addEventListener('visibilitychange', this.onVisibilityOrFocus);
      this.idleCheckTimer = setInterval(() => {
        void this.checkIdleTimeout();
      }, 60 * 1000);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onUserActivity);
      window.removeEventListener('keydown', this.onUserActivity);
      window.removeEventListener('touchstart', this.onUserActivity);
      window.removeEventListener('scroll', this.onUserActivity);
      document.removeEventListener('visibilitychange', this.onVisibilityOrFocus);
    }
    if (this.idleCheckTimer) {
      clearInterval(this.idleCheckTimer);
      this.idleCheckTimer = null;
    }
  }

  private async checkIdleTimeout(): Promise<void> {
    if (this.adminService.isAuthenticated() && this.adminService.isSessionExpired()) {
      await this.adminService.logout();
      this.router.navigate(['/admin/login'], { queryParams: { reason: 'idle' } });
    }
  }

  readonly isPasswordModalOpen = signal<boolean>(false);
  readonly isSavingPassword = signal<boolean>(false);
  readonly showNewPassword = signal<boolean>(false);
  readonly showConfirmPassword = signal<boolean>(false);
  readonly pwError = signal<string | null>(null);
  readonly pwToast = signal<string | null>(null);

  passwordForm: FormGroup = this.fb.group(
    {
      newPassword: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required]]
    },
    {
      validators: (group: FormGroup) => {
        const p1 = group.get('newPassword')?.value || '';
        const p2 = group.get('confirmPassword')?.value || '';
        return p1 && p2 && p1 !== p2 ? { passwordMismatch: true } : null;
      }
    }
  );

  openPasswordModal(): void {
    this.pwError.set(null);
    this.showNewPassword.set(false);
    this.showConfirmPassword.set(false);
    this.passwordForm.reset({ newPassword: '', confirmPassword: '' });
    this.isPasswordModalOpen.set(true);
  }

  closePasswordModal(): void {
    this.isPasswordModalOpen.set(false);
  }

  async submitPasswordChange(): Promise<void> {
    if (this.passwordForm.invalid) return;
    this.isSavingPassword.set(true);
    this.pwError.set(null);

    const newPassword = this.passwordForm.value.newPassword || '';
    const res = await this.adminService.changeOwnPassword(newPassword);

    this.isSavingPassword.set(false);
    if (!res.success) {
      this.pwError.set(res.error || 'Could not update password.');
      return;
    }

    this.closePasswordModal();
    this.pwToast.set('Password updated successfully.');
    setTimeout(() => this.pwToast.set(null), 3500);
  }

  async onLogout(): Promise<void> {
    await this.adminService.logout();
    this.router.navigate(['/admin/login']);
  }
}
