import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdminService } from '../../../core/services/admin.service';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  template: `
    <div class="admin-login-wrapper">
      <div class="login-card croppers-card">
        <div class="login-header">
          <div class="admin-mark">TC</div>
          <h1 class="login-title">The Croppers</h1>
          <span class="login-subtitle">Internal Portal Authentication</span>
          <p class="login-desc">Sign in with your salon email &amp; password. Your role (Owner or Staff) is detected automatically.</p>
        </div>

        @if (errorMessage()) {
          <div class="croppers-alert alert-danger">
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <form [formGroup]="loginForm" (ngSubmit)="onSubmit()" class="login-form">
          <div class="form-group">
            <label class="form-label" for="adminEmail">Salon Email</label>
            <input 
              type="email" 
              id="adminEmail" 
              formControlName="email" 
              class="form-control" 
              placeholder="e.g. varunrajore@live.com">
          </div>

          <div class="form-group">
            <label class="form-label" for="adminPassword">Password</label>
            <div class="password-input-wrap">
              <input 
                [type]="showPassword() ? 'text' : 'password'" 
                id="adminPassword" 
                formControlName="password" 
                class="form-control" 
                placeholder="••••••••">
              <button
                type="button"
                class="toggle-password-btn"
                (click)="showPassword.set(!showPassword())"
                [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
                [title]="showPassword() ? 'Hide password' : 'Show password'">
                @if (showPassword()) {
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

          <div class="login-actions">
            <button 
              type="submit" 
              class="btn btn-primary btn-block" 
              [disabled]="loginForm.invalid || isLoading()">
              @if (isLoading()) {
                <span>Verifying...</span>
              } @else {
                <span>Sign In</span>
              }
            </button>
          </div>
        </form>

        <div class="login-footer">
          <a routerLink="/" class="back-link">
            ← Return to Customer Website
          </a>
        </div>
      </div>
    </div>
  `,
  styleUrl: './admin-login.component.css'
})
export class AdminLoginComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly showPassword = signal<boolean>(false);

  ngOnInit(): void {
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'idle') {
      this.errorMessage.set('Your session expired after 25 minutes of inactivity. Please sign in again.');
    }
  }

  loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]]
  });

  async onSubmit(): Promise<void> {
    if (this.loginForm.invalid) return;

    this.isLoading.set(true);
    this.errorMessage.set(null);

    const { email, password } = this.loginForm.value;
    const res = await this.adminService.login(email, password);

    this.isLoading.set(false);
    if (res.success) {
      this.router.navigate(['/admin/dashboard']);
    } else {
      this.errorMessage.set(res.error || 'Failed to authenticate. Please check your credentials.');
    }
  }
}

