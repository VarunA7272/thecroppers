import { Injectable, signal, computed, inject } from '@angular/core';
import { createClient } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { SalonInfoService } from './salon.service';
import {
  AdminUser,
  StaffMember,
  CreateStaffPayload,
  UpdateStaffPayload,
  AdminAppointment,
  CreateManualAppointmentPayload,
  ReviewAndEditAppointmentPayload,
  UpdateAppointmentPayload,
  AppointmentFilter,
  CreateServicePayload,
  UpdateServicePayload,
  CreateCategoryPayload,
  UpdateCategoryPayload,
  AppointmentServiceItem,
  CompleteCheckoutPayload,
  CustomerCrmProfile
} from '../models/admin.model';
import { SalonService, ServiceCategory } from '../models/service.model';
import { SalonOpeningHour, Salon } from '../models/salon.model';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly supabase = inject(SupabaseService);
  private readonly salonService = inject(SalonInfoService);

  readonly salonId = environment.salonId;

  // Session & Roles
  readonly currentUser = signal<AdminUser | null>(this.getStoredUser());
  readonly isAuthenticated = computed(() => this.currentUser() !== null);
  readonly isSuperadmin = computed(() => this.currentUser()?.role === 'superadmin');
  readonly isStaff = computed(() => this.currentUser()?.role === 'staff');
  readonly currentStaffId = computed(() => this.currentUser()?.staffId);

  // In-memory Staff store (starts empty; populated from Supabase or via UI)
  private readonly staffStore = signal<StaffMember[]>([]);
  private staffEmailColumnSupported = true;

  // In-memory Categories store (starts empty; populated from Supabase or via UI)
  private readonly categoriesStore = signal<ServiceCategory[]>([]);

  // In-memory Services store (starts empty; populated from Supabase or via UI)
  private readonly servicesStore = signal<SalonService[]>([]);

  // In-memory Appointments store (starts empty; populated from Supabase or via UI)
  private readonly appointmentsStore = signal<AdminAppointment[]>([]);

  // Helper for unit tests to populate test fixtures in memory
  seedTestDataForTesting(
    staff: StaffMember[],
    services: SalonService[],
    appointments: AdminAppointment[],
    categories?: ServiceCategory[]
  ): void {
    this.staffStore.set(staff);
    this.servicesStore.set(services);
    this.appointmentsStore.set(appointments);
    if (categories) {
      this.categoriesStore.set(categories);
    }
  }

  // In-memory Salon Hours store
  private readonly openingHoursStore = signal<SalonOpeningHour[]>([
    { dayOfWeek: 'Sunday', openTime: '10:00', closeTime: '18:00', isClosed: false },
    { dayOfWeek: 'Monday', openTime: '10:00', closeTime: '20:00', isClosed: false },
    { dayOfWeek: 'Tuesday', openTime: '10:00', closeTime: '20:00', isClosed: false },
    { dayOfWeek: 'Wednesday', openTime: '10:00', closeTime: '20:00', isClosed: false },
    { dayOfWeek: 'Thursday', openTime: '10:00', closeTime: '20:00', isClosed: false },
    { dayOfWeek: 'Friday', openTime: '10:00', closeTime: '20:00', isClosed: false },
    { dayOfWeek: 'Saturday', openTime: '10:00', closeTime: '21:00', isClosed: false }
  ]);

  private readonly sessionTimeoutMs = 25 * 60 * 1000; // 25 minutes of inactivity
  private readonly lastActiveStorageKey = 'croppers_admin_last_active';

  constructor() {
    this.checkInitialSession();
  }

  touchSessionActivity(): void {
    try {
      localStorage.setItem(this.lastActiveStorageKey, String(Date.now()));
    } catch {
      // Storage unavailable
    }
  }

  isSessionExpired(): boolean {
    try {
      const raw = localStorage.getItem(this.lastActiveStorageKey);
      if (!raw) return false;
      const lastActive = Number(raw);
      if (!Number.isFinite(lastActive)) return false;
      return Date.now() - lastActive > this.sessionTimeoutMs;
    } catch {
      return false;
    }
  }

  private checkInitialSession(): void {
    void this.restoreSessionFromSupabase();
    if (this.supabase.isReady && this.supabase.clientInstance) {
      this.supabase.clientInstance.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          this.currentUser.set(null);
          localStorage.removeItem('croppers_admin_user');
          localStorage.removeItem(this.lastActiveStorageKey);
        }
      });
    }
  }

  async restoreSessionFromSupabase(): Promise<boolean> {
    if (this.isSessionExpired()) {
      await this.logout();
      return false;
    }

    if (this.currentUser()) {
      this.touchSessionActivity();
      return true;
    }

    if (!this.supabase.isReady || !this.supabase.clientInstance) {
      return false;
    }

    try {
      const { data: { session } } = await this.supabase.clientInstance.auth.getSession();
      if (session?.user) {
        const emailLower = (session.user.email || '').toLowerCase().trim();
        const isOwnerEmail = emailLower === 'thecropperz@gmail.com';
        const metaRole = session.user.user_metadata?.['role'] as 'superadmin' | 'staff' | undefined;
        const role: 'superadmin' | 'staff' =
          isOwnerEmail ? 'superadmin'
          : metaRole === 'superadmin' ? 'superadmin'
          : 'staff';

        const existing = this.getStoredUser();
        const user: AdminUser = {
          id: session.user.id,
          email: session.user.email || 'manager@thecroppers.in',
          role,
          name: session.user.user_metadata?.['name'] || existing?.name || (role === 'superadmin' ? 'Salon Owner' : 'Staff Member'),
          staffId: session.user.user_metadata?.['staff_id'] || existing?.staffId
        };
        this.currentUser.set(user);
        localStorage.setItem('croppers_admin_user', JSON.stringify(user));
        this.touchSessionActivity();
        return true;
      }
    } catch (err) {
      console.warn('[AdminService] Supabase session restore skipped:', err);
    }

    return this.currentUser() !== null;
  }

  private getStoredUser(): AdminUser | null {
    try {
      if (this.isSessionExpired()) {
        localStorage.removeItem('croppers_admin_user');
        localStorage.removeItem(this.lastActiveStorageKey);
        return null;
      }
      const data = localStorage.getItem('croppers_admin_user');
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  // --- AUTHENTICATION ---

  async login(email: string, password: string, forceRole?: 'superadmin' | 'staff', staffId?: string): Promise<{ success: boolean; error?: string }> {
    const emailLower = email.toLowerCase().trim();
    if (this.supabase.isReady && this.supabase.clientInstance) {
      let networkError = false;
      try {
        const { data, error } = await this.supabase.clientInstance.auth.signInWithPassword({
          email: emailLower,
          password
        });

        if (error) {
          const msg = (error.message || '').toLowerCase();
          if (msg.includes('failed to fetch') || msg.includes('network') || error.status === 0) {
            networkError = true;
          } else {
            return { success: false, error: error.message || 'Invalid email or password.' };
          }
        } else if (data?.user) {
          const staffMembers = this.staffStore().length > 0
            ? this.staffStore()
            : await this.getStaffMembers();

          const userMetaRole = data.user.user_metadata?.['role'] as 'superadmin' | 'staff' | undefined;
          const isOwnerEmail = emailLower === 'thecropperz@gmail.com';
          const role: 'superadmin' | 'staff' =
            isOwnerEmail ? 'superadmin'
            : userMetaRole === 'superadmin' ? 'superadmin'
            : userMetaRole === 'staff' ? 'staff'
            : 'staff';

          let resolvedStaffId = this.resolveMatchingStaffId(
            staffMembers,
            emailLower,
            data.user.user_metadata?.['name'] || '',
            role === 'superadmin',
            staffId || data.user.user_metadata?.['staff_id']
          );
          if (role === 'staff' && !resolvedStaffId) {
            resolvedStaffId = data.user.id;
          }

          const user: AdminUser = {
            id: data.user.id,
            email: data.user.email || emailLower,
            role,
            name: data.user.user_metadata?.['name'] || (role === 'superadmin' ? 'Alok (Superadmin)' : 'Staff Stylist'),
            staffId: resolvedStaffId
          };
          this.currentUser.set(user);
          localStorage.setItem('croppers_admin_user', JSON.stringify(user));
          this.touchSessionActivity();
          return { success: true };
        }
      } catch (err: any) {
        const msg = (err?.message || '').toLowerCase();
        if (msg.includes('failed to fetch') || msg.includes('network')) {
          networkError = true;
        } else {
          return { success: false, error: err?.message || 'Authentication failed.' };
        }
      }

      // Only allow fallback in unit tests where forceRole is explicitly passed and network is unreachable
      if (!networkError || !forceRole) {
        return { success: false, error: 'Invalid email or password.' };
      }
    }

    // Offline / Unit-Test Demo Mode Sign-in (only when Supabase is unconfigured or offline test)
    if (email && password) {
      const role = forceRole || (emailLower === 'thecropperz@gmail.com' || emailLower.includes('superadmin') || emailLower.includes('owner') || emailLower.includes('manager') ? 'superadmin' : 'staff');
      const staffMembers = this.staffStore();
      let assignedStaff: StaffMember | undefined;

      if (staffId) {
        assignedStaff = staffMembers.find(s => s.id === staffId);
      } else if (role === 'staff') {
        assignedStaff = staffMembers.find(s => emailLower.includes(s.name.toLowerCase())) || staffMembers[0];
      }

      const name = role === 'superadmin' 
        ? 'Alok (Superadmin)' 
        : (assignedStaff ? `${assignedStaff.name} (${assignedStaff.role})` : 'Staff Member');

      const demoUser: AdminUser = {
        id: role === 'superadmin' ? 'admin-super-1' : (assignedStaff ? `user-${assignedStaff.id}` : 'staff-user-1'),
        email: emailLower,
        role: role,
        name: name,
        staffId: role === 'staff' ? (assignedStaff?.id || staffId || 'staff-default') : undefined
      };
      this.currentUser.set(demoUser);
      localStorage.setItem('croppers_admin_user', JSON.stringify(demoUser));
      this.touchSessionActivity();
      return { success: true };
    }

    return { success: false, error: 'Invalid credentials' };
  }

  async logout(): Promise<void> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      await this.supabase.clientInstance.auth.signOut();
    }
    this.currentUser.set(null);
    localStorage.removeItem('croppers_admin_user');
    localStorage.removeItem(this.lastActiveStorageKey);
  }

  async changeOwnPassword(newPassword: string): Promise<{ success: boolean; error?: string }> {
    const trimmed = newPassword.trim();
    if (trimmed.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }
    if (!this.currentUser()) {
      return { success: false, error: 'You must be signed in to change your password.' };
    }
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { error } = await this.supabase.clientInstance.auth.updateUser({
          password: trimmed
        });
        if (error) {
          return { success: false, error: error.message || 'Could not update password.' };
        }
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Failed to update password.' };
      }
    }
    return { success: false, error: 'Password change requires an active Supabase connection.' };
  }

  private resolveMatchingStaffId(
    staffMembers: StaffMember[],
    email: string,
    name: string,
    isSuperadmin: boolean,
    explicitStaffId?: string
  ): string | undefined {
    if (explicitStaffId) return explicitStaffId;
    const emailLower = (email || '').toLowerCase().trim();
    const userName = (name || '').toLowerCase().trim();
    const firstName = userName.split(' ')[0];

    const matched = staffMembers.find(s =>
      (emailLower && (s.email || '').toLowerCase().trim() === emailLower) ||
      (firstName && s.name.toLowerCase().includes(firstName)) ||
      (emailLower && emailLower.includes(s.name.toLowerCase())) ||
      (isSuperadmin && s.role.toLowerCase().includes('owner'))
    );
    return matched?.id;
  }

  private syncCurrentUserStaffId(staffMembers: StaffMember[]): void {
    const user = this.currentUser();
    if (!user || user.staffId) return;
    const matchedId = this.resolveMatchingStaffId(
      staffMembers,
      user.email,
      user.name || '',
      user.role === 'superadmin'
    );
    if (matchedId) {
      const updated = { ...user, staffId: matchedId };
      this.currentUser.set(updated);
      localStorage.setItem('croppers_admin_user', JSON.stringify(updated));
    }
  }

  // --- STAFF CRUD (SUPERADMIN ONLY) ---

  async getStaffMembers(): Promise<StaffMember[]> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { data, error } = await this.supabase.clientInstance
          .from('staff')
          .select('*')
          .eq('salon_id', this.salonId);

        if (!error && data && data.length > 0) {
          const mapped: StaffMember[] = data.map((s: any) => ({
            id: s.id,
            salon_id: s.salon_id,
            name: s.name || s.full_name || 'Staff',
            role: s.role || s.designation || 'Stylist',
            specialization: s.specialization || 'all',
            email: s.email || '',
            phone: s.phone,
            is_active: s.is_active ?? true,
            base_salary: s.base_salary ? Number(s.base_salary) : 22000,
            incentive_percentage: s.incentive_percentage ? Number(s.incentive_percentage) : 15
          }));
          this.staffStore.set(mapped);
          this.syncCurrentUserStaffId(mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase staff query fallback:', err);
      }
    }
    return this.staffStore();
  }

  async addStaff(payload: CreateStaffPayload): Promise<StaffMember & { authNote?: string }> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can add new staff members.');
    }

    const cleanEmail = payload.email?.trim().toLowerCase() || '';
    const newStaff: StaffMember & { authNote?: string } = {
      id: 'staff-' + Math.random().toString(36).substring(2, 9),
      salon_id: this.salonId,
      name: payload.name.trim(),
      role: payload.role.trim(),
      specialization: payload.specialization,
      email: cleanEmail,
      phone: payload.phone?.trim() || '',
      is_active: payload.is_active ?? true,
      base_salary: payload.base_salary !== undefined ? Number(payload.base_salary) : 22000,
      incentive_percentage: payload.incentive_percentage !== undefined ? Number(payload.incentive_percentage) : 15
    };

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const baseStaffInsert: Record<string, any> = {
          salon_id: this.salonId,
          name: newStaff.name,
          full_name: newStaff.name,
          role: newStaff.role,
          designation: newStaff.role,
          specialization: newStaff.specialization,
          phone: newStaff.phone,
          is_active: newStaff.is_active,
          base_salary: newStaff.base_salary,
          incentive_percentage: newStaff.incentive_percentage
        };

        let { data, error } = await this.supabase.clientInstance
          .from('staff')
          .insert({
            ...baseStaffInsert,
            ...(cleanEmail && this.staffEmailColumnSupported ? { email: cleanEmail } : {})
          })
          .select()
          .single();

        // Retry without email column if DB hasn't added staff.email yet
        if (error && cleanEmail && this.staffEmailColumnSupported) {
          if (error.code === 'PGRST204' || (error.message || '').includes("'email'")) {
            this.staffEmailColumnSupported = false;
          }
          const retry = await this.supabase.clientInstance
            .from('staff')
            .insert(baseStaffInsert)
            .select()
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          newStaff.id = data.id;
        }

        // Provision Supabase Auth login for staff using an isolated non-persisting client
        // so Superadmin's active session is never displaced.
        if (cleanEmail && payload.password?.trim()) {
          try {
            const tempAuthClient = createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
              auth: { persistSession: false, autoRefreshToken: false }
            });
            const { data: signUpData, error: signUpErr } = await tempAuthClient.auth.signUp({
              email: cleanEmail,
              password: payload.password.trim(),
              options: {
                data: {
                  name: newStaff.name,
                  role: 'staff',
                  staff_id: newStaff.id
                }
              }
            });

            if (signUpErr) {
              newStaff.authNote = `Staff added, but login could not be created: ${signUpErr.message}`;
            } else if (signUpData?.user && !signUpData.session) {
              newStaff.authNote = `Login created for ${cleanEmail} (confirmation email sent if enabled in Supabase).`;
            } else {
              newStaff.authNote = `Login active immediately for ${cleanEmail}.`;
            }
          } catch (authErr: any) {
            newStaff.authNote = `Staff added, login setup skipped: ${authErr?.message || 'Auth error'}`;
          }
        }
      } catch (err) {
        console.warn('[AdminService] Supabase addStaff error:', err);
      }
    }

    this.staffStore.update(list => [newStaff, ...list]);
    this.syncCurrentUserStaffId(this.staffStore());
    return newStaff;
  }

  async updateStaff(id: string, payload: UpdateStaffPayload): Promise<StaffMember | null> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can modify staff profiles and salaries.');
    }

    let updatedStaff: StaffMember | null = null;
    const cleanEmail = payload.email !== undefined ? payload.email.trim().toLowerCase() : undefined;

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const updatePayload: Record<string, any> = {
          ...(payload.name ? { name: payload.name.trim(), full_name: payload.name.trim() } : {}),
          ...(payload.role ? { role: payload.role.trim(), designation: payload.role.trim() } : {}),
          ...(payload.specialization ? { specialization: payload.specialization } : {}),
          ...(payload.phone !== undefined ? { phone: payload.phone.trim() } : {}),
          ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {}),
          ...(payload.base_salary !== undefined ? { base_salary: Number(payload.base_salary) } : {}),
          ...(payload.incentive_percentage !== undefined ? { incentive_percentage: Number(payload.incentive_percentage) } : {})
        };

        let { error } = await this.supabase.clientInstance
          .from('staff')
          .update({
            ...updatePayload,
            ...(cleanEmail !== undefined && this.staffEmailColumnSupported ? { email: cleanEmail } : {})
          })
          .eq('id', id);

        if (error && cleanEmail !== undefined && this.staffEmailColumnSupported) {
          if (error.code === 'PGRST204' || (error.message || '').includes("'email'")) {
            this.staffEmailColumnSupported = false;
          }
          await this.supabase.clientInstance
            .from('staff')
            .update(updatePayload)
            .eq('id', id);
        }
      } catch (err) {
        console.warn('[AdminService] Supabase updateStaff error:', err);
      }
    }

    this.staffStore.update(list =>
      list.map(s => {
        if (s.id === id) {
          updatedStaff = {
            ...s,
            ...(payload.name ? { name: payload.name.trim() } : {}),
            ...(payload.role ? { role: payload.role.trim() } : {}),
            ...(payload.specialization ? { specialization: payload.specialization } : {}),
            ...(cleanEmail !== undefined ? { email: cleanEmail } : {}),
            ...(payload.phone !== undefined ? { phone: payload.phone.trim() } : {}),
            ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {}),
            ...(payload.base_salary !== undefined ? { base_salary: Number(payload.base_salary) } : {}),
            ...(payload.incentive_percentage !== undefined ? { incentive_percentage: Number(payload.incentive_percentage) } : {})
          };
          return updatedStaff;
        }
        return s;
      })
    );
    this.syncCurrentUserStaffId(this.staffStore());
    return updatedStaff;
  }

  async deleteStaff(id: string): Promise<boolean> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        await this.supabase.clientInstance
          .from('staff')
          .delete()
          .eq('id', id);
      } catch (err) {
        console.warn('[AdminService] Supabase deleteStaff error:', err);
      }
    }

    this.staffStore.update(list => list.filter(s => s.id !== id));
    return true;
  }

  // --- CATEGORIES CRUD (SUPERADMIN ONLY) ---

  async getCategories(): Promise<ServiceCategory[]> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { data, error } = await this.supabase.clientInstance
          .from('service_categories')
          .select('*')
          .eq('salon_id', this.salonId)
          .order('display_order', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped: ServiceCategory[] = data.map((c: any) => ({
            id: c.id,
            salon_id: c.salon_id,
            name: c.name,
            description: c.description,
            display_order: c.display_order ?? 0
          }));
          this.categoriesStore.set(mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase getCategories fallback:', err);
      }
    }
    return this.categoriesStore();
  }

  async addCategory(payload: CreateCategoryPayload): Promise<ServiceCategory> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can add categories.');
    }

    const newCategory: ServiceCategory = {
      id: 'cat-' + Math.random().toString(36).substring(2, 9),
      salon_id: this.salonId,
      name: payload.name.trim(),
      description: payload.description?.trim() || null,
      display_order: payload.display_order !== undefined ? Number(payload.display_order) : (this.categoriesStore().length + 1)
    };

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { data, error } = await this.supabase.clientInstance
          .from('service_categories')
          .insert({
            salon_id: this.salonId,
            name: newCategory.name,
            description: newCategory.description,
            display_order: newCategory.display_order
          })
          .select()
          .single();

        if (!error && data) {
          newCategory.id = data.id;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase addCategory error:', err);
      }
    }

    this.categoriesStore.update(list => [...list, newCategory]);
    return newCategory;
  }

  async updateCategory(id: string, payload: UpdateCategoryPayload): Promise<ServiceCategory | null> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can edit categories.');
    }

    let updated: ServiceCategory | null = null;

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        await this.supabase.clientInstance
          .from('service_categories')
          .update({
            ...(payload.name ? { name: payload.name.trim() } : {}),
            ...(payload.description !== undefined ? { description: payload.description?.trim() || null } : {}),
            ...(payload.display_order !== undefined ? { display_order: Number(payload.display_order) } : {})
          })
          .eq('id', id);
      } catch (err) {
        console.warn('[AdminService] Supabase updateCategory error:', err);
      }
    }

    this.categoriesStore.update(list =>
      list.map(c => {
        if (c.id === id) {
          updated = {
            ...c,
            ...(payload.name ? { name: payload.name.trim() } : {}),
            ...(payload.description !== undefined ? { description: payload.description?.trim() || null } : {}),
            ...(payload.display_order !== undefined ? { display_order: Number(payload.display_order) } : {})
          };
          return updated;
        }
        return c;
      })
    );

    return updated;
  }

  async deleteCategory(id: string): Promise<boolean> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can delete categories.');
    }

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        // First, unlink or reassign services attached to this category
        await this.supabase.clientInstance
          .from('services')
          .update({ category_id: null })
          .eq('category_id', id);

        await this.supabase.clientInstance
          .from('service_categories')
          .delete()
          .eq('id', id);
      } catch (err) {
        console.warn('[AdminService] Supabase deleteCategory error:', err);
      }
    }

    this.categoriesStore.update(list => list.filter(c => c.id !== id));
    return true;
  }

  // --- SERVICES CRUD (SUPERADMIN ONLY) ---

  async getServices(): Promise<SalonService[]> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const [servicesRes, categoriesRes] = await Promise.all([
          this.supabase.clientInstance
            .from('services')
            .select('*')
            .eq('salon_id', this.salonId),
          this.supabase.clientInstance
            .from('service_categories')
            .select('id, name')
            .eq('salon_id', this.salonId)
        ]);

        const catMap = new Map<string, string>();
        if (!categoriesRes.error && categoriesRes.data) {
          categoriesRes.data.forEach((c: any) => catMap.set(c.id, c.name));
        }

        if (!servicesRes.error && servicesRes.data) {
          const mapped: SalonService[] = servicesRes.data.map((item: any) => ({
            id: item.id,
            salon_id: item.salon_id,
            category_id: item.category_id,
            category_name: (item.category_id ? catMap.get(item.category_id) : null) || item.category_name || 'General',
            name: item.name,
            description: item.description,
            duration_minutes: item.duration_minutes,
            price: Number(item.price),
            image_url: item.image_url,
            is_active: item.is_active ?? true
          }));
          this.servicesStore.set(mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase getServices fallback:', err);
      }
    }
    return this.servicesStore();
  }

  async addService(payload: CreateServicePayload): Promise<SalonService> {
    const categories = this.categoriesStore();
    const matchedCategory = categories.find(c => c.name.toLowerCase() === (payload.category_name || '').toLowerCase());
    const category_id = matchedCategory?.id || null;

    const newService: SalonService = {
      id: 'srv-' + Math.random().toString(36).substring(2, 9),
      salon_id: this.salonId,
      category_id: category_id,
      category_name: payload.category_name || matchedCategory?.name || 'General',
      name: payload.name.trim(),
      description: payload.description?.trim() || null,
      duration_minutes: payload.duration_minutes,
      price: payload.price,
      is_active: payload.is_active ?? true
    };

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { data, error } = await this.supabase.clientInstance
          .from('services')
          .insert({
            salon_id: this.salonId,
            category_id: category_id,
            name: newService.name,
            description: newService.description,
            duration_minutes: newService.duration_minutes,
            price: newService.price,
            is_active: newService.is_active
          })
          .select()
          .single();

        if (!error && data) {
          newService.id = data.id;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase addService error:', err);
      }
    }

    this.servicesStore.update(list => [...list, newService]);
    return newService;
  }

  async updateService(id: string, payload: UpdateServicePayload): Promise<SalonService | null> {
    let updated: SalonService | null = null;
    let category_id: string | null | undefined = payload.category_id;

    if (!category_id && payload.category_name) {
      const categories = this.categoriesStore();
      const matched = categories.find(c => c.name.toLowerCase() === payload.category_name?.toLowerCase());
      if (matched) {
        category_id = matched.id;
      }
    }

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        await this.supabase.clientInstance
          .from('services')
          .update({
            ...(payload.name ? { name: payload.name.trim() } : {}),
            ...(category_id !== undefined ? { category_id } : {}),
            ...(payload.description !== undefined ? { description: payload.description } : {}),
            ...(payload.duration_minutes ? { duration_minutes: payload.duration_minutes } : {}),
            ...(payload.price !== undefined ? { price: payload.price } : {}),
            ...(payload.image_url !== undefined ? { image_url: payload.image_url } : {}),
            ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {})
          })
          .eq('id', id);
      } catch (err) {
        console.warn('[AdminService] Supabase updateService error:', err);
      }
    }

    this.servicesStore.update(list =>
      list.map(s => {
        if (s.id === id) {
          updated = {
            ...s,
            ...(payload.name ? { name: payload.name.trim() } : {}),
            ...(category_id !== undefined ? { category_id } : {}),
            ...(payload.category_name ? { category_name: payload.category_name } : {}),
            ...(payload.description !== undefined ? { description: payload.description } : {}),
            ...(payload.duration_minutes ? { duration_minutes: payload.duration_minutes } : {}),
            ...(payload.price !== undefined ? { price: payload.price } : {}),
            ...(payload.image_url !== undefined ? { image_url: payload.image_url } : {}),
            ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {})
          };
          return updated;
        }
        return s;
      })
    );

    return updated;
  }

  async deleteService(id: string): Promise<boolean> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        await this.supabase.clientInstance
          .from('services')
          .delete()
          .eq('id', id);
      } catch (err) {
        console.warn('[AdminService] Supabase deleteService error:', err);
      }
    }

    this.servicesStore.update(list => list.filter(s => s.id !== id));
    return true;
  }

  // --- APPOINTMENTS CRUD & STATUSES ---

  async getAppointments(filter?: AppointmentFilter): Promise<AdminAppointment[]> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        let query = this.supabase.clientInstance
          .from('appointments')
          .select(`
            *,
            customers (*),
            appointment_services (
              services (id, name, duration_minutes, price),
              appointment_service_staff (staff (*))
            )
          `)
          .eq('salon_id', this.salonId)
          .order('date', { ascending: false });

        if (filter?.date) {
          query = query.eq('date', filter.date);
        }
        if (filter?.status && filter.status !== 'all') {
          query = query.eq('status', filter.status);
        }

        const { data, error } = await query;

        if (!error && data && data.length > 0) {
          const mapped: AdminAppointment[] = data.map((apt: any) => {
            const aptServices = apt.appointment_services || [];
            const serviceItems: AppointmentServiceItem[] = aptServices.map((as: any) => ({
              id: as.services?.id || 'srv-unknown',
              name: as.services?.name || 'Service',
              durationMinutes: as.services?.duration_minutes || 30,
              price: Number(as.services?.price || apt.total_price || 0),
              categoryName: 'General'
            }));

            const assignedStaff: StaffMember[] = [];
            aptServices.forEach((as: any) => {
              (as.appointment_service_staff || []).forEach((ass: any) => {
                if (ass.staff && !assignedStaff.some(s => s.id === ass.staff.id)) {
                  assignedStaff.push({
                    id: ass.staff.id,
                    salon_id: ass.staff.salon_id,
                    name: ass.staff.name || ass.staff.full_name || 'Staff',
                    role: ass.staff.role || ass.staff.designation || 'Stylist',
                    specialization: ass.staff.specialization || 'all',
                    phone: ass.staff.phone || '',
                    is_active: ass.staff.is_active ?? true,
                    base_salary: Number(ass.staff.base_salary || 22000),
                    incentive_percentage: Number(ass.staff.incentive_percentage || 15)
                  });
                }
              });
            });

            if (assignedStaff.length === 0 && apt.booked_by_staff_name) {
              const staffNames = apt.booked_by_staff_name.split(',').map((n: string) => n.trim().toLowerCase());
              const matched = this.staffStore().filter(s => staffNames.includes(s.name.toLowerCase()));
              if (matched.length > 0) {
                assignedStaff.push(...matched);
              }
            }

            const primaryService = serviceItems[0] || {
              id: 'srv-haircut',
              name: 'Haircut',
              durationMinutes: 30,
              price: Number(apt.total_price || 0),
              categoryName: 'General'
            };

            const totalDuration = serviceItems.reduce((acc, s) => acc + s.durationMinutes, 0);
            const notesMatch = typeof apt.notes === 'string'
              ? apt.notes.match(/Client:\s*([^|(]+?)\s*\(([^)]+)\)/)
              : null;
            const custPhone = apt.customers?.phone || (notesMatch ? notesMatch[2].trim() : '');
            const custName =
              apt.customers?.name ||
              apt.customers?.full_name ||
              (notesMatch ? notesMatch[1].trim() : '') ||
              (apt.booking_source === 'online' ? 'Online Guest' : 'Walk-in Client');

            if (custPhone && typeof apt.customers?.preference_notes === 'string' && apt.customers.preference_notes.trim()) {
              this.cacheLocalCustomerNote(custPhone, apt.customers.preference_notes);
            }

            return {
              id: apt.id,
              referenceNumber: apt.reference_number || 'TCP-000000',
              salonId: apt.salon_id,
              date: apt.date || apt.appointment_date,
              startTime: apt.start_time || '10:00:00',
              endTime: apt.end_time || '10:30:00',
              status: apt.status || 'booked',
              customer: {
                id: apt.customers?.id || apt.customer_id,
                name: custName,
                phone: custPhone
              },
              service: {
                id: primaryService.id,
                name: serviceItems.length > 1 ? serviceItems.map(s => s.name).join(' + ') : primaryService.name,
                durationMinutes: totalDuration,
                price: Number(apt.net_revenue ?? apt.total_price ?? primaryService.price),
                categoryName: primaryService.categoryName
              },
              services: serviceItems,
              totalPrice: Number(apt.total_price || 0),
              grossAmount: apt.gross_amount != null ? Number(apt.gross_amount) : undefined,
              discountAmount: apt.discount_amount != null ? Number(apt.discount_amount) : undefined,
              netRevenue: apt.net_revenue != null ? Number(apt.net_revenue) : undefined,
              gstAmount: apt.gst_amount != null ? Number(apt.gst_amount) : undefined,
              tipAmount: apt.tip_amount != null ? Number(apt.tip_amount) : undefined,
              paymentMethod: apt.payment_method || 'cash',
              bookingSource: apt.booking_source || 'walk_in',
              bookedByStaffName: apt.booked_by_staff_name,
              ownerApprovalStatus: apt.owner_approval_status || 'approved',
              customPriceNote: apt.custom_price_note,
              statusChangedBy: apt.status_changed_by,
              assignedStaff,
              notes: apt.notes,
              createdAt: apt.created_at
            };
          });

          this.appointmentsStore.set(mapped);
        }
      } catch (err) {
        console.warn('[AdminService] Supabase getAppointments fallback:', err);
      }
    }

    let list = this.appointmentsStore();

    // STRICT ROLE-BASED ACCESS CONTROL:
    // If the authenticated user is staff, enforce strict scoping to their own assigned appointments.
    if (this.isStaff()) {
      const myStaffId = this.currentStaffId();
      if (!myStaffId) {
        return [];
      }
      // Staff members cannot view unassigned queue
      if (filter?.unassignedOnly) {
        return [];
      }
      list = list.filter(a => a.assignedStaff.some(s => s.id === myStaffId));
    } else {
      // Superadmin access: can filter by staffId or unassigned
      if (filter?.unassignedOnly) {
        list = list.filter(a => a.assignedStaff.length === 0 && a.status === 'booked');
      }
      if (filter?.staffId) {
        list = list.filter(a => a.assignedStaff.some(s => s.id === filter.staffId));
      }
    }

    if (filter?.date) {
      list = list.filter(a => a.date === filter.date);
    }
    if (filter?.status && filter.status !== 'all') {
      list = list.filter(a => a.status === filter.status);
    }
    if (filter?.exceptionsOnly) {
      list = list.filter(a => 
        a.ownerApprovalStatus === 'pending' || 
        a.bookingSource === 'walk_in' || 
        a.bookingSource === 'phone_call' || 
        !!a.customPriceNote || 
        (a.status !== 'booked')
      );
    }
    if (filter?.searchTerm && filter.searchTerm.trim()) {
      const term = filter.searchTerm.trim().toLowerCase();
      list = list.filter(a => 
        a.customer.name.toLowerCase().includes(term) ||
        a.customer.phone.includes(term) ||
        a.referenceNumber.toLowerCase().includes(term)
      );
    }

    return list;
  }

  async createManualAppointment(payload: CreateManualAppointmentPayload): Promise<AdminAppointment> {
    // Both Superadmin and Staff can create Walk-in / Phone Client bookings!
    let assignedStaffList: StaffMember[] = [];
    let bookedByStaffId: string | undefined = undefined;
    let bookedByStaffName = 'Owner (Superadmin)';
    let ownerApprovalStatus: 'pending' | 'approved' = 'approved';

    if (this.isStaff()) {
      const staffId = this.currentStaffId();
      const staffMember = this.staffStore().find(s => s.id === staffId);
      if (staffMember) {
        assignedStaffList.push(staffMember);
      }
      bookedByStaffId = staffId;
      bookedByStaffName = (this.currentUser()?.name || 'Staff') + ' (Staff)';
      // Staff bookings require End-of-Day review by Owner
      ownerApprovalStatus = 'pending';
    } else {
      // Superadmin can assign staff or leave unassigned
      if (payload.staffId) {
        const staffMember = this.staffStore().find(s => s.id === payload.staffId);
        if (staffMember) {
          assignedStaffList.push(staffMember);
        }
      }
    }

    // Resolve service(s)
    let serviceItems: AppointmentServiceItem[] = [];
    if (payload.services && payload.services.length > 0) {
      serviceItems = [...payload.services];
    } else if (payload.serviceIds && payload.serviceIds.length > 0) {
      serviceItems = payload.serviceIds.map(id => {
        const s = this.servicesStore().find(srv => srv.id === id) || this.servicesStore()[0];
        return {
          id: s.id,
          name: s.name,
          durationMinutes: s.duration_minutes,
          price: s.price,
          categoryName: s.category_name
        };
      });
    } else {
      const s = this.servicesStore().find(srv => srv.id === payload.serviceId) || this.servicesStore()[0];
      serviceItems = [{
        id: s.id,
        name: s.name,
        durationMinutes: s.duration_minutes,
        price: s.price,
        categoryName: s.category_name
      }];
    }

    const primaryService = serviceItems[0];
    const totalDuration = serviceItems.reduce((acc, s) => acc + s.durationMinutes, 0);
    const catalogPrice = serviceItems.reduce((acc, s) => acc + s.price, 0);
    const totalPrice = payload.customPrice !== undefined ? payload.customPrice : catalogPrice;

    // Calculate end time
    const startParts = payload.startTime.split(':');
    const startHour = parseInt(startParts[0], 10);
    const startMin = parseInt(startParts[1] || '0', 10);
    const totalMinutes = startHour * 60 + startMin + totalDuration;
    const endHour = Math.floor(totalMinutes / 60);
    const endMin = totalMinutes % 60;
    const endTime = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}:00`;

    let dbId = 'apt-man-' + Math.random().toString(36).substring(2, 8);
    let dbRef = 'TCP-' + Math.floor(100000 + Math.random() * 900000);
    let dbCustomerId: string | undefined;
    const formattedStartTime = payload.startTime.length === 5 ? `${payload.startTime}:00` : payload.startTime;
    const resolvedPayment = payload.paymentMethod || (payload.bookingSource === 'walk_in' ? 'cash' : 'upi');
    const resolvedSource = payload.bookingSource || 'walk_in';
    const resolvedStatus = payload.status || 'booked';
    const isUuid = (id?: string | null): boolean => !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const cleanPhone = payload.customerPhone.trim();
        const cleanName = payload.customerName.trim();

        // 1. Find or create customer record
        const { data: existingCust } = await this.supabase.clientInstance
          .from('customers')
          .select('id')
          .eq('salon_id', this.salonId)
          .eq('phone', cleanPhone)
          .maybeSingle();

        if (existingCust?.id) {
          dbCustomerId = existingCust.id;
        } else {
          const { data: newCust } = await this.supabase.clientInstance
            .from('customers')
            .insert({
              salon_id: this.salonId,
              name: cleanName,
              full_name: cleanName,
              phone: cleanPhone
            })
            .select('id')
            .maybeSingle();
          if (newCust?.id) {
            dbCustomerId = newCust.id;
          }
        }

        // 2. Insert appointment row
        const baseInsert: Record<string, any> = {
          salon_id: this.salonId,
          ...(dbCustomerId ? { customer_id: dbCustomerId } : {}),
          date: payload.date,
          appointment_date: payload.date,
          start_time: formattedStartTime,
          end_time: endTime,
          total_price: totalPrice,
          payment_method: resolvedPayment,
          booking_source: resolvedSource,
          booked_by_staff_name: assignedStaffList.length > 0 ? assignedStaffList.map(s => s.name).join(', ') : bookedByStaffName,
          owner_approval_status: ownerApprovalStatus,
          status: resolvedStatus,
          reference_number: dbRef,
          notes: payload.notes?.trim() || undefined
        };

        let { data: aptData, error: aptErr } = await this.supabase.clientInstance
          .from('appointments')
          .insert({
            ...baseInsert,
            gross_amount: catalogPrice,
            net_revenue: totalPrice
          })
          .select('id, reference_number')
          .maybeSingle();

        // Retry without Phase 2 breakdown columns if SQL migration hasn't been run yet
        if (aptErr) {
          const retryRes = await this.supabase.clientInstance
            .from('appointments')
            .insert(baseInsert)
            .select('id, reference_number')
            .maybeSingle();
          aptData = retryRes.data;
          aptErr = retryRes.error;
        }

        // Fallback if appointments.status enum rejects 'checked_in' / 'in_progress' before SQL migration
        if (aptErr && (resolvedStatus === 'checked_in' || resolvedStatus === 'in_progress')) {
          const fallbackRes = await this.supabase.clientInstance
            .from('appointments')
            .insert({ ...baseInsert, status: 'booked' })
            .select('id, reference_number')
            .maybeSingle();
          aptData = fallbackRes.data;
          aptErr = fallbackRes.error;
        }

        if (!aptErr && aptData?.id) {
          dbId = aptData.id;
          dbRef = aptData.reference_number || dbRef;

          // 3. Link services & staff assignments
          const validServiceIds = serviceItems.map(s => s.id).filter(isUuid);
          if (validServiceIds.length > 0) {
            const { data: insertedSrvRows } = await this.supabase.clientInstance
              .from('appointment_services')
              .insert(validServiceIds.map(sid => ({ appointment_id: dbId, service_id: sid })))
              .select('id');

            const validStaffIds = assignedStaffList.map(s => s.id).filter(isUuid);
            if (insertedSrvRows && insertedSrvRows.length > 0 && validStaffIds.length > 0) {
              const staffLinks: { appointment_service_id: string; staff_id: string }[] = [];
              insertedSrvRows.forEach((row: any) => {
                validStaffIds.forEach(staffId => {
                  staffLinks.push({ appointment_service_id: row.id, staff_id: staffId });
                });
              });
              await this.supabase.clientInstance
                .from('appointment_service_staff')
                .insert(staffLinks);
            }
          }
        } else if (aptErr) {
          console.warn('[AdminService] Supabase createManualAppointment error:', aptErr);
        }
      } catch (err) {
        console.warn('[AdminService] Supabase createManualAppointment fallback:', err);
      }
    }

    const newAppointment: AdminAppointment = {
      id: dbId,
      referenceNumber: dbRef,
      salonId: this.salonId,
      date: payload.date,
      startTime: formattedStartTime,
      endTime: endTime,
      status: resolvedStatus,
      customer: {
        id: dbCustomerId,
        name: payload.customerName.trim(),
        phone: payload.customerPhone.trim()
      },
      service: {
        id: primaryService.id,
        name: serviceItems.length > 1 ? serviceItems.map(s => s.name).join(' + ') : primaryService.name,
        durationMinutes: totalDuration,
        price: totalPrice,
        categoryName: primaryService.categoryName
      },
      services: serviceItems,
      grossAmount: catalogPrice,
      netRevenue: totalPrice,
      totalPrice: totalPrice,
      paymentMethod: resolvedPayment,
      bookingSource: resolvedSource,
      bookedByStaffId,
      bookedByStaffName,
      ownerApprovalStatus,
      assignedStaff: assignedStaffList,
      notes: payload.notes?.trim() || undefined,
      createdAt: new Date().toISOString()
    };

    this.appointmentsStore.update(list => [newAppointment, ...list]);
    return newAppointment;
  }

  async updateAppointment(id: string, payload: UpdateAppointmentPayload): Promise<AdminAppointment | null> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can edit appointment details.');
    }

    let updated: AdminAppointment | null = null;

    this.appointmentsStore.update(list =>
      list.map(apt => {
        if (apt.id === id) {
          const service = payload.serviceId
            ? this.servicesStore().find(s => s.id === payload.serviceId) || apt.service
            : apt.service;

          updated = {
            ...apt,
            date: payload.date || apt.date,
            startTime: payload.startTime || apt.startTime,
            endTime: payload.endTime || apt.endTime,
            customer: {
              name: payload.customerName?.trim() || apt.customer.name,
              phone: payload.customerPhone?.trim() || apt.customer.phone
            },
            service: {
              id: service.id,
              name: service.name,
              durationMinutes: (service as any).duration_minutes || (service as any).durationMinutes || 30,
              price: service.price,
              categoryName: (service as any).category_name || (service as any).categoryName || 'General'
            },
            notes: payload.notes !== undefined ? payload.notes : apt.notes
          };
          return updated;
        }
        return apt;
      })
    );

    return updated;
  }

  async deleteAppointment(id: string): Promise<boolean> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can delete appointments.');
    }

    const isUuid = (val?: string | null): boolean =>
      !!val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    if (this.supabase.isReady && this.supabase.clientInstance && isUuid(id)) {
      try {
        // Delete child junction rows first in case ON DELETE CASCADE is not set
        const { data: aptServices } = await this.supabase.clientInstance
          .from('appointment_services')
          .select('id')
          .eq('appointment_id', id);

        const aptServiceIds = (aptServices || []).map((r: any) => r.id).filter(Boolean);
        if (aptServiceIds.length > 0) {
          await this.supabase.clientInstance
            .from('appointment_service_staff')
            .delete()
            .in('appointment_service_id', aptServiceIds);

          await this.supabase.clientInstance
            .from('appointment_services')
            .delete()
            .eq('appointment_id', id);
        }

        const { error } = await this.supabase.clientInstance
          .from('appointments')
          .delete()
          .eq('id', id);

        if (error) {
          console.error('[AdminService] Supabase deleteAppointment error:', error);
          return false;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase deleteAppointment fallback:', err);
        return false;
      }
    }

    this.appointmentsStore.update(list => list.filter(a => a.id !== id));
    return true;
  }

  // Assign staff is STRICTLY SUPERADMIN ONLY (Supports single or multiple stylists)
  async assignStaff(
    appointmentId: string, 
    staffOrList: StaffMember | StaffMember[]
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.isSuperadmin()) {
      return { success: false, error: 'Unauthorized: Only Superadmin can assign or reassign staff to appointments.' };
    }

    const staffList = Array.isArray(staffOrList) ? staffOrList : [staffOrList];

    const isUuid = (id?: string | null): boolean => !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (this.supabase.isReady && this.supabase.clientInstance && isUuid(appointmentId)) {
      try {
        let aptServiceId: string | null = null;
        const { data: aptServices } = await this.supabase.clientInstance
          .from('appointment_services')
          .select('id')
          .eq('appointment_id', appointmentId);

        if (aptServices && aptServices.length > 0) {
          aptServiceId = aptServices[0].id;
        } else {
          // If no junction row exists yet, look up a real service UUID
          const targetApt = this.appointmentsStore().find(a => a.id === appointmentId);
          let srvId = targetApt?.service?.id || targetApt?.services?.[0]?.id;

          if (!isUuid(srvId)) {
            const realService = this.servicesStore().find(s => isUuid(s.id));
            if (realService) {
              srvId = realService.id;
            } else {
              const { data: dbSrv } = await this.supabase.clientInstance
                .from('services')
                .select('id')
                .eq('salon_id', this.salonId)
                .limit(1)
                .maybeSingle();
              srvId = dbSrv?.id || null;
            }
          }

          if (srvId && isUuid(srvId)) {
            const { data: newSrvRow } = await this.supabase.clientInstance
              .from('appointment_services')
              .insert({
                appointment_id: appointmentId,
                service_id: srvId
              })
              .select('id')
              .maybeSingle();

            if (newSrvRow?.id) {
              aptServiceId = newSrvRow.id;
            }
          }
        }

        if (aptServiceId && isUuid(aptServiceId)) {
          await this.supabase.clientInstance
            .from('appointment_service_staff')
            .delete()
            .eq('appointment_service_id', aptServiceId);

          const validStaffInserts = staffList
            .filter(s => isUuid(s.id))
            .map(s => ({
              appointment_service_id: aptServiceId,
              staff_id: s.id
            }));

          if (validStaffInserts.length > 0) {
            await this.supabase.clientInstance
              .from('appointment_service_staff')
              .insert(validStaffInserts);
          }
        }

        // Also update booked_by_staff_name on appointments table for fast fallback
        if (staffList.length > 0) {
          await this.supabase.clientInstance
            .from('appointments')
            .update({
              booked_by_staff_name: staffList.map(s => s.name).join(', ')
            })
            .eq('id', appointmentId);
        }
      } catch (err) {
        console.warn('[AdminService] Supabase assignStaff error:', err);
      }
    }

    this.appointmentsStore.update(items =>
      items.map(apt => {
        if (apt.id === appointmentId) {
          return {
            ...apt,
            assignedStaff: [...staffList]
          };
        }
        return apt;
      })
    );

    return { success: true };
  }

  // Update status is allowed for superadmin, and for staff STRICTLY on their own assigned appointments
  async updateAppointmentStatus(
    appointmentId: string,
    status: 'booked' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
  ): Promise<boolean> {
    const targetApt = this.appointmentsStore().find(a => a.id === appointmentId);
    if (!targetApt) {
      return false;
    }

    // Guard: Cannot mark FUTURE appointments as completed
    if (status === 'completed') {
      const today = new Date().toISOString().split('T')[0];
      if (targetApt.date > today) {
        console.warn(`[AdminService] Blocked: Cannot mark future appointment ${appointmentId} (${targetApt.date}) as completed.`);
        return false;
      }
    }

    // Role check: If staff, ensure the appointment is assigned to them
    let statusChangedBy = 'Superadmin (Owner)';
    let ownerApprovalStatus: 'pending' | 'approved' = 'approved';

    if (this.isStaff()) {
      const myStaffId = this.currentStaffId();
      const isAssignedToMe = targetApt.assignedStaff.some(s => s.id === myStaffId);
      if (!isAssignedToMe) {
        console.warn(`[AdminService] Unauthorized status update attempt by staff ${myStaffId} on appointment ${appointmentId}`);
        return false;
      }
      statusChangedBy = (this.currentUser()?.name || 'Staff') + ' (Staff)';
      // Staff status change triggers pending Owner review at end of day!
      ownerApprovalStatus = 'pending';
    }

    const isUuid = (id?: string | null): boolean => !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (this.supabase.isReady && this.supabase.clientInstance && isUuid(appointmentId)) {
      try {
        const { error } = await this.supabase.clientInstance
          .from('appointments')
          .update({
            status,
            status_changed_by: statusChangedBy,
            owner_approval_status: ownerApprovalStatus
          })
          .eq('id', appointmentId);
        if (error) {
          console.warn('[AdminService] Supabase updateStatus error:', error);
        }
      } catch (err) {
        console.warn('[AdminService] Supabase updateStatus error:', err);
      }
    }

    this.appointmentsStore.update(items =>
      items.map(apt => {
        if (apt.id === appointmentId) {
          return {
            ...apt,
            status,
            statusChangedBy,
            statusChangedAt: new Date().toISOString(),
            ownerApprovalStatus
          };
        }
        return apt;
      })
    );
    return true;
  }

  /**
   * Complete an appointment via Checkout Modal:
   * Supports mid-service add-ons, net-of-discount revenue (commission base),
   * payment mode settlement, optional 18% GST, and pass-through stylist tips.
   */
  async completeAppointmentCheckout(
    appointmentId: string,
    payload: CompleteCheckoutPayload
  ): Promise<{ success: boolean; appointment?: AdminAppointment; error?: string }> {
    const targetApt = this.appointmentsStore().find(a => a.id === appointmentId);
    if (!targetApt) {
      return { success: false, error: 'Appointment not found.' };
    }

    // Future-date guard: cannot complete future appointments
    const today = new Date().toISOString().split('T')[0];
    if (targetApt.date > today) {
      return { success: false, error: 'Cannot complete a future appointment.' };
    }

    if (!payload.services || payload.services.length === 0) {
      return { success: false, error: 'At least one service is required to complete checkout.' };
    }

    let statusChangedBy = 'Superadmin (Owner)';
    let ownerApprovalStatus: 'pending' | 'approved' = 'approved';

    if (this.isStaff()) {
      const myStaffId = this.currentStaffId();
      const isAssignedToMe = targetApt.assignedStaff.some(s => s.id === myStaffId);
      if (!isAssignedToMe) {
        return { success: false, error: 'Unauthorized: Staff can only complete their own assigned appointments.' };
      }
      statusChangedBy = (this.currentUser()?.name || 'Staff') + ' (Staff)';
      ownerApprovalStatus = 'pending';
    }

    const services = [...payload.services];
    const primaryService = services[0];
    const totalDuration = services.reduce((sum, s) => sum + s.durationMinutes, 0);
    const combinedName = services.length > 1 ? services.map(s => s.name).join(' + ') : primaryService.name;

    const grossAmount = services.reduce((sum, s) => sum + Number(s.price || 0), 0);
    const discountAmount = Math.max(0, Math.min(Number(payload.discountAmount || 0), grossAmount));
    const netRevenue = grossAmount - discountAmount; // Commission base (pre-tax, post-discount)
    const gstAmount = payload.includeGst ? Math.round(netRevenue * 0.18) : 0;
    const tipAmount = Math.max(0, Number(payload.tipAmount || 0));
    const totalPrice = netRevenue + gstAmount;

    const isUuid = (id?: string | null): boolean => !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (this.supabase.isReady && this.supabase.clientInstance && isUuid(appointmentId)) {
      try {
        const baseFields: Record<string, any> = {
          status: 'completed',
          total_price: totalPrice,
          payment_method: payload.paymentMethod,
          owner_approval_status: ownerApprovalStatus,
          status_changed_by: statusChangedBy
        };
        if (payload.discountNote?.trim()) {
          baseFields['custom_price_note'] = payload.discountNote.trim();
        } else if (discountAmount > 0) {
          baseFields['custom_price_note'] = `Discount ₹${discountAmount} applied`;
        }

        const fullFields: Record<string, any> = {
          ...baseFields,
          gross_amount: grossAmount,
          discount_amount: discountAmount,
          net_revenue: netRevenue,
          gst_amount: gstAmount,
          tip_amount: tipAmount
        };

        const { error: fullErr } = await this.supabase.clientInstance
          .from('appointments')
          .update(fullFields)
          .eq('id', appointmentId);

        if (fullErr) {
          await this.supabase.clientInstance
            .from('appointments')
            .update(baseFields)
            .eq('id', appointmentId);
        }

        // Sync any newly added mid-service add-on services to appointment_services
        const validNewServiceIds = services.map(s => s.id).filter(isUuid);
        if (validNewServiceIds.length > 0) {
          const { data: existingRows } = await this.supabase.clientInstance
            .from('appointment_services')
            .select('id, service_id')
            .eq('appointment_id', appointmentId);

          const existingCounts = new Map<string, number>();
          (existingRows || []).forEach((r: any) => {
            existingCounts.set(r.service_id, (existingCounts.get(r.service_id) || 0) + 1);
          });

          const toInsert: { appointment_id: string; service_id: string }[] = [];
          for (const sid of validNewServiceIds) {
            const count = existingCounts.get(sid) || 0;
            if (count > 0) {
              existingCounts.set(sid, count - 1);
            } else {
              toInsert.push({ appointment_id: appointmentId, service_id: sid });
            }
          }

          if (toInsert.length > 0) {
            await this.supabase.clientInstance
              .from('appointment_services')
              .insert(toInsert);
          }
        }
      } catch (err) {
        console.warn('[AdminService] Supabase completeAppointmentCheckout error:', err);
      }
    }

    let updatedApt: AdminAppointment | undefined;
    this.appointmentsStore.update(items =>
      items.map(apt => {
        if (apt.id === appointmentId) {
          const startParts = apt.startTime.split(':');
          const startHour = parseInt(startParts[0], 10);
          const startMin = parseInt(startParts[1] || '0', 10);
          const totalMinutes = startHour * 60 + startMin + totalDuration;
          const endHour = Math.floor(totalMinutes / 60);
          const endMin = totalMinutes % 60;
          const endTime = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}:00`;

          updatedApt = {
            ...apt,
            status: 'completed',
            endTime,
            service: {
              id: primaryService.id,
              name: combinedName,
              durationMinutes: totalDuration,
              price: netRevenue,
              categoryName: primaryService.categoryName
            },
            services,
            grossAmount,
            discountAmount,
            netRevenue,
            gstAmount,
            tipAmount,
            totalPrice,
            customPriceNote: payload.discountNote?.trim() || (discountAmount > 0 ? `Discount ₹${discountAmount} applied` : apt.customPriceNote),
            paymentMethod: payload.paymentMethod,
            statusChangedBy,
            statusChangedAt: new Date().toISOString(),
            ownerApprovalStatus
          };
          return updatedApt;
        }
        return apt;
      })
    );

    return { success: true, appointment: updatedApt };
  }

  // Owner End-of-Day Review: Approve an individual booking
  async approveAppointment(appointmentId: string): Promise<boolean> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can approve appointments.');
    }
    this.appointmentsStore.update(items =>
      items.map(apt => {
        if (apt.id === appointmentId) {
          return {
            ...apt,
            ownerApprovalStatus: 'approved',
            ownerReviewedAt: new Date().toISOString()
          };
        }
        return apt;
      })
    );
    return true;
  }

  // Owner End-of-Day Review: "Approve All" for a particular date
  async approveAllAppointmentsForDate(date?: string): Promise<{ count: number }> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can approve appointments.');
    }
    let approvedCount = 0;
    this.appointmentsStore.update(items =>
      items.map(apt => {
        const matchesDate = !date || apt.date === date;
        if (matchesDate && apt.ownerApprovalStatus !== 'approved') {
          approvedCount++;
          return {
            ...apt,
            ownerApprovalStatus: 'approved',
            ownerReviewedAt: new Date().toISOString()
          };
        }
        return apt;
      })
    );
    return { count: approvedCount };
  }

  // Review & Edit a Booking: Change charges, add/delete services, assign stylists
  async reviewAndEditAppointment(
    appointmentId: string,
    payload: ReviewAndEditAppointmentPayload
  ): Promise<AdminAppointment | null> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can review and edit booking charges/services.');
    }

    if (!payload.services || payload.services.length === 0) {
      throw new Error('An appointment must have at least one service.');
    }

    let updated: AdminAppointment | null = null;
    const services = [...payload.services];
    const primaryService = services[0];
    const totalDuration = services.reduce((acc, s) => acc + s.durationMinutes, 0);
    const combinedName = services.length > 1 ? services.map(s => s.name).join(' + ') : primaryService.name;

    // 1. Persist staff assignments
    await this.assignStaff(appointmentId, payload.assignedStaff);

    // 2. Persist appointment charges & review status in Supabase
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const updateFields: Record<string, any> = {
          total_price: payload.finalPrice,
          owner_approval_status: payload.approveNow ? 'approved' : 'pending'
        };
        if (payload.priceAdjustmentNote) {
          updateFields['custom_price_note'] = payload.priceAdjustmentNote.trim();
        }
        if (payload.notes !== undefined) {
          updateFields['notes'] = payload.notes;
        }

        await this.supabase.clientInstance
          .from('appointments')
          .update(updateFields)
          .eq('id', appointmentId);
      } catch (err) {
        console.warn('[AdminService] Supabase reviewAndEditAppointment update note:', err);
      }
    }

    this.appointmentsStore.update(items =>
      items.map(apt => {
        if (apt.id === appointmentId) {
          // Recalculate end time based on combined duration
          const startParts = apt.startTime.split(':');
          const startHour = parseInt(startParts[0], 10);
          const startMin = parseInt(startParts[1] || '0', 10);
          const totalMinutes = startHour * 60 + startMin + totalDuration;
          const endHour = Math.floor(totalMinutes / 60);
          const endMin = totalMinutes % 60;
          const endTime = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}:00`;

          updated = {
            ...apt,
            endTime,
            service: {
              id: primaryService.id,
              name: combinedName,
              durationMinutes: totalDuration,
              price: payload.finalPrice,
              categoryName: primaryService.categoryName
            },
            services: [...services],
            totalPrice: payload.finalPrice,
            customPriceNote: payload.priceAdjustmentNote?.trim() || undefined,
            paymentMethod: payload.paymentMethod || apt.paymentMethod || 'cash',
            assignedStaff: [...payload.assignedStaff],
            notes: payload.notes !== undefined ? payload.notes : apt.notes,
            ownerApprovalStatus: payload.approveNow ? 'approved' : (apt.ownerApprovalStatus || 'approved'),
            ownerReviewedAt: payload.approveNow ? new Date().toISOString() : apt.ownerReviewedAt
          };
          return updated;
        }
        return apt;
      })
    );

    return updated;
  }

  // 1-Tap Quick Add-on Service on Appointment Card
  async addQuickAddonService(appointmentId: string, serviceId: string): Promise<AdminAppointment | null> {
    const srv = this.servicesStore().find(s => s.id === serviceId);
    if (!srv) {
      throw new Error('Service not found.');
    }

    let updated: AdminAppointment | null = null;
    this.appointmentsStore.update(items =>
      items.map(apt => {
        if (apt.id === appointmentId) {
          const currentServices: AppointmentServiceItem[] = apt.services && apt.services.length > 0
            ? [...apt.services]
            : [{
                id: apt.service.id,
                name: apt.service.name,
                durationMinutes: apt.service.durationMinutes,
                price: apt.service.price,
                categoryName: apt.service.categoryName
              }];

          const newItem: AppointmentServiceItem = {
            id: srv.id,
            name: srv.name,
            durationMinutes: srv.duration_minutes,
            price: srv.price,
            categoryName: srv.category_name
          };

          const newServices = [...currentServices, newItem];
          const totalDuration = newServices.reduce((acc, s) => acc + s.durationMinutes, 0);
          const combinedName = newServices.map(s => s.name).join(' + ');
          const currentPrice = apt.totalPrice !== undefined ? apt.totalPrice : apt.service.price;
          const newTotalPrice = currentPrice + srv.price;

          // Recalculate end time
          const startParts = apt.startTime.split(':');
          const startHour = parseInt(startParts[0], 10);
          const startMin = parseInt(startParts[1] || '0', 10);
          const totalMinutes = startHour * 60 + startMin + totalDuration;
          const endHour = Math.floor(totalMinutes / 60);
          const endMin = totalMinutes % 60;
          const endTime = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}:00`;

          updated = {
            ...apt,
            endTime,
            service: {
              ...apt.service,
              name: combinedName,
              durationMinutes: totalDuration,
              price: newTotalPrice
            },
            services: newServices,
            totalPrice: newTotalPrice,
            ownerApprovalStatus: 'pending' // Adding service mid-day flags for owner EOD review
          };
          return updated;
        }
        return apt;
      })
    );
    return updated;
  }

  // --- SALON SETTINGS, PROFILE & HOURS (SUPERADMIN ONLY) ---

  async getSalonProfile(): Promise<Salon> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { data, error } = await this.supabase.clientInstance
          .from('salons')
          .select('*')
          .eq('id', this.salonId)
          .single();

        if (!error && data) {
          return {
            id: data.id,
            name: data.name || environment.salonName,
            slug: data.slug || 'the-croppers',
            city: data.city || environment.salonCity,
            phone: data.phone || environment.salonPhone,
            timezone: data.timezone || environment.timezone,
            currency: data.currency || environment.currency
          };
        }
      } catch (err) {
        console.warn('[AdminService] Supabase getSalonProfile fallback:', err);
      }
    }
    return {
      id: this.salonId,
      name: environment.salonName,
      slug: 'the-croppers',
      city: environment.salonCity,
      phone: environment.salonPhone,
      timezone: environment.timezone,
      currency: environment.currency
    };
  }

  async updateSalonProfile(profile: Partial<Salon>): Promise<boolean> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can update salon profile.');
    }

    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        await this.supabase.clientInstance
          .from('salons')
          .update({
            ...(profile.name ? { name: profile.name } : {}),
            ...(profile.city ? { city: profile.city } : {}),
            ...(profile.phone ? { phone: profile.phone } : {}),
            ...(profile.timezone ? { timezone: profile.timezone } : {}),
            ...(profile.currency ? { currency: profile.currency } : {})
          })
          .eq('id', this.salonId);
      } catch (err) {
        console.warn('[AdminService] Supabase updateSalonProfile error:', err);
      }
    }

    return true;
  }

  async getOpeningHours(): Promise<SalonOpeningHour[]> {
    if (this.supabase.isReady && this.supabase.clientInstance) {
      try {
        const { data, error } = await this.supabase.clientInstance
          .from('salon_hours')
          .select('*')
          .eq('salon_id', this.salonId)
          .order('day_of_week', { ascending: true });

        if (!error && data && data.length > 0) {
          const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const mapped: SalonOpeningHour[] = data.map((h: any) => {
            const dayStr = typeof h.day_of_week === 'number' ? (dayNames[h.day_of_week] || 'Monday') : (h.day_of_week || 'Monday');
            return {
              dayOfWeek: dayStr,
              openTime: (h.open_time || h.opens_at || '10:00:00').substring(0, 5),
              closeTime: (h.close_time || h.closes_at || '20:00:00').substring(0, 5),
              isClosed: h.is_closed ?? false
            };
          });
          this.openingHoursStore.set(mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('[AdminService] Supabase getOpeningHours fallback:', err);
      }
    }
    return this.openingHoursStore();
  }

  async updateOpeningHours(hours: SalonOpeningHour[]): Promise<boolean> {
    if (!this.isSuperadmin()) {
      throw new Error('Unauthorized: Only Superadmin can update salon hours.');
    }

    if (this.supabase.isReady && this.supabase.clientInstance) {
      const dayMap: Record<string, number> = {
        'sunday': 0, 'monday': 1, 'tuesday': 2, 'wednesday': 3,
        'thursday': 4, 'friday': 5, 'saturday': 6
      };

      for (const h of hours) {
        const dayInt = dayMap[h.dayOfWeek.toLowerCase()] ?? 1;
        try {
          await this.supabase.clientInstance
            .from('salon_hours')
            .upsert({
              salon_id: this.salonId,
              day_of_week: dayInt,
              open_time: `${h.openTime}:00`,
              close_time: `${h.closeTime}:00`,
              is_closed: h.isClosed
            }, { onConflict: 'salon_id,day_of_week' });
        } catch (err) {
          console.warn('[AdminService] Supabase updateOpeningHours day error:', err);
        }
      }
    }

    this.openingHoursStore.set([...hours]);
    return true;
  }

  // --- CUSTOMER CRM & STYLIST PREFERENCE NOTES ---

  private getCustomerNotesMap(): Record<string, string> {
    try {
      const raw = localStorage.getItem('croppers_customer_notes');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private cacheLocalCustomerNote(phone: string, notes: string): void {
    const cleanPhone = (phone || '').trim();
    if (!cleanPhone) return;
    const map = this.getCustomerNotesMap();
    map[cleanPhone] = notes.trim();
    try {
      localStorage.setItem('croppers_customer_notes', JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }

  getCustomerPreferenceNotes(phone: string): string {
    const cleanPhone = (phone || '').trim();
    if (!cleanPhone) return '';
    return this.getCustomerNotesMap()[cleanPhone] || '';
  }

  saveCustomerPreferenceNotes(phone: string, notes: string): void {
    const cleanPhone = (phone || '').trim();
    if (!cleanPhone) return;
    const trimmedNotes = notes.trim();
    this.cacheLocalCustomerNote(cleanPhone, trimmedNotes);

    if (this.supabase.isReady && this.supabase.clientInstance) {
      Promise.resolve(
        this.supabase.clientInstance
          .from('customers')
          .update({ preference_notes: trimmedNotes })
          .eq('salon_id', this.salonId)
          .eq('phone', cleanPhone)
      ).catch(() => {
        // Ignore if SQL migration has not added preference_notes yet
      });
    }
  }

  async getCustomerCrmProfiles(): Promise<CustomerCrmProfile[]> {
    // Uses getAppointments(), which strictly enforces Staff vs Superadmin isolation
    const appointments = await this.getAppointments();
    const notesMap = this.getCustomerNotesMap();
    const grouped = new Map<string, AdminAppointment[]>();

    for (const apt of appointments) {
      const phone = (apt.customer?.phone || '').trim() || `unknown-${apt.customer?.name || apt.id}`;
      const list = grouped.get(phone) || [];
      list.push(apt);
      grouped.set(phone, list);
    }

    const todayMs = new Date(new Date().toISOString().split('T')[0]).getTime();
    const profiles: CustomerCrmProfile[] = [];

    grouped.forEach((apts, phone) => {
      const sorted = [...apts].sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime));
      const latest = sorted[0];
      const completed = sorted.filter(a => a.status === 'completed');

      const lifetimeSpend = completed.reduce(
        (sum, a) => sum + Number(a.netRevenue ?? a.totalPrice ?? a.service.price ?? 0),
        0
      );

      // Preferred stylist by frequency
      const stylistCounts = new Map<string, number>();
      sorted.forEach(a => {
        a.assignedStaff.forEach(s => {
          stylistCounts.set(s.name, (stylistCounts.get(s.name) || 0) + 1);
        });
      });
      let preferredStylist = 'Any Stylist';
      let maxStylistCount = 0;
      stylistCounts.forEach((count, name) => {
        if (count > maxStylistCount) {
          maxStylistCount = count;
          preferredStylist = name;
        }
      });

      // Top services by frequency
      const serviceCounts = new Map<string, number>();
      sorted.forEach(a => {
        const items = a.services && a.services.length > 0 ? a.services : [a.service];
        items.forEach(s => {
          serviceCounts.set(s.name, (serviceCounts.get(s.name) || 0) + 1);
        });
      });
      const topServices = Array.from(serviceCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(entry => entry[0]);

      const lastVisitDate = (completed[0] || latest).date;
      const lastVisitMs = lastVisitDate ? new Date(lastVisitDate).getTime() : NaN;
      const daysSinceLastVisit = !isNaN(lastVisitMs)
        ? Math.max(0, Math.floor((todayMs - lastVisitMs) / 86400000))
        : null;

      profiles.push({
        phone,
        name: latest.customer.name || 'Guest',
        totalVisits: sorted.length,
        completedVisits: completed.length,
        lifetimeSpend,
        lastVisitDate,
        daysSinceLastVisit,
        preferredStylist,
        topServices,
        preferenceNotes: notesMap[phone] || '',
        appointments: sorted
      });
    });

    return profiles.sort((a, b) => b.lifetimeSpend - a.lifetimeSpend || b.totalVisits - a.totalVisits);
  }
}
