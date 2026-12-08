import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AdminService } from '../services/admin.service';

export const adminAuthGuard: CanActivateFn = async () => {
  const adminService = inject(AdminService);
  const router = inject(Router);

  if (adminService.isSessionExpired()) {
    await adminService.logout();
    router.navigate(['/admin/login'], { queryParams: { reason: 'idle' } });
    return false;
  }

  if (adminService.isAuthenticated()) {
    adminService.touchSessionActivity();
    return true;
  }

  const restored = await adminService.restoreSessionFromSupabase();
  if (restored) {
    return true;
  }

  router.navigate(['/admin/login']);
  return false;
};
