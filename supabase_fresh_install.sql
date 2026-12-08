-- ============================================================
-- THE CROPPERS - COMPLETE FRESH INSTALL SQL FOR NEW SUPABASE
-- ============================================================
-- Run this once in a BRAND-NEW empty Supabase project (SQL Editor).
-- Creates all tables, constraints, RLS policies, grants, and seed data.
-- Safe to run multiple times (idempotent).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. CORE TABLES
-- ============================================================

-- Salons
CREATE TABLE IF NOT EXISTS public.salons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT,
    city TEXT,
    phone TEXT,
    timezone TEXT DEFAULT 'Asia/Kolkata',
    currency TEXT DEFAULT 'INR',
    currency_code TEXT DEFAULT 'INR',
    country TEXT DEFAULT 'India',
    media_config JSONB,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Service Categories
CREATE TABLE IF NOT EXISTS public.service_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (salon_id, name)
);

-- Services
CREATE TABLE IF NOT EXISTS public.services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
    category_id UUID REFERENCES public.service_categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    price NUMERIC NOT NULL DEFAULT 0,
    duration_minutes INT NOT NULL DEFAULT 30,
    description TEXT,
    image_url TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Staff
CREATE TABLE IF NOT EXISTS public.staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
    employee_code TEXT,
    name TEXT,
    full_name TEXT,
    role TEXT DEFAULT 'Stylist',
    designation TEXT DEFAULT 'Stylist',
    specialization TEXT DEFAULT 'all',
    email TEXT,
    phone TEXT,
    status TEXT DEFAULT 'active',
    is_active BOOLEAN DEFAULT true,
    base_salary NUMERIC DEFAULT 22000,
    incentive_percentage NUMERIC DEFAULT 15,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Customers (includes Phase 2 preference_notes)
CREATE TABLE IF NOT EXISTS public.customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID REFERENCES public.salons(id) ON DELETE CASCADE,
    name TEXT,
    full_name TEXT,
    phone TEXT NOT NULL,
    email TEXT,
    preference_notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Appointments (includes Phase 1 lifecycle statuses & Phase 2 financial breakdown)
CREATE TABLE IF NOT EXISTS public.appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    reference_number TEXT,
    date DATE NOT NULL,
    appointment_date DATE,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status TEXT NOT NULL DEFAULT 'booked'
        CHECK (status IN ('booked', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show')),
    total_price NUMERIC DEFAULT 0,
    gross_amount NUMERIC,
    discount_amount NUMERIC DEFAULT 0,
    net_revenue NUMERIC,
    gst_amount NUMERIC DEFAULT 0,
    tip_amount NUMERIC DEFAULT 0,
    payment_method TEXT DEFAULT 'cash',
    booking_source TEXT DEFAULT 'online',
    booked_by_staff_name TEXT,
    owner_approval_status TEXT DEFAULT 'approved',
    custom_price_note TEXT,
    status_changed_by TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Appointment Services Junction
CREATE TABLE IF NOT EXISTS public.appointment_services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
    service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Appointment Service Staff Junction
CREATE TABLE IF NOT EXISTS public.appointment_service_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_service_id UUID NOT NULL REFERENCES public.appointment_services(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Salon Opening Hours
CREATE TABLE IF NOT EXISTS public.salon_hours (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    opening_time TIME DEFAULT '10:00',
    closing_time TIME DEFAULT '20:00',
    open_time TIME DEFAULT '10:00',
    close_time TIME DEFAULT '20:00',
    opens_at TIME DEFAULT '10:00',
    closes_at TIME DEFAULT '20:00',
    is_closed BOOLEAN DEFAULT false,
    UNIQUE (salon_id, day_of_week)
);

-- Attendance
CREATE TABLE IF NOT EXISTS public.attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID REFERENCES public.salons(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES public.staff(id) ON DELETE CASCADE,
    date DATE,
    attendance_date DATE,
    check_in TIME DEFAULT '10:00:00',
    check_out TIME DEFAULT '20:00:00',
    hours_worked NUMERIC DEFAULT 9.5,
    status TEXT DEFAULT 'Present',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Staff Incentives
CREATE TABLE IF NOT EXISTS public.staff_incentives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    salon_id UUID REFERENCES public.salons(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES public.staff(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    services_completed INT DEFAULT 0,
    total_revenue NUMERIC DEFAULT 0,
    rate_percentage NUMERIC DEFAULT 15,
    incentive_amount NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Pending',
    created_at TIMESTAMPTZ DEFAULT now()
);


-- ============================================================
-- 2. ENABLE RLS & OPEN POLICIES FOR APP ACCESS
-- ============================================================

ALTER TABLE public.salons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_service_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salon_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_incentives ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'salons', 'service_categories', 'services', 'staff',
        'customers', 'appointments', 'appointment_services',
        'appointment_service_staff', 'salon_hours', 'attendance', 'staff_incentives'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Public full access" ON public.%I', tbl);
        EXECUTE format(
            'CREATE POLICY "Public full access" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
            tbl
        );
        EXECUTE format('GRANT ALL ON TABLE public.%I TO anon, authenticated, service_role', tbl);
    END LOOP;
END $$;


-- ============================================================
-- 3. SEED SALON, CATEGORIES, SERVICES, STAFF & HOURS
-- ============================================================

INSERT INTO public.salons (
    id, name, slug, city, phone, timezone, currency, currency_code, country, is_active
)
VALUES (
    'f8d3c307-37a2-465c-902f-e023974aa562',
    'The Croppers',
    'the-croppers',
    'Shop No.-309, 2nd Floor, Mangalam Tower, Behind Shree Shivam, Gorakhpur Main Road, Gorakhpur, Jabalpur-482001, Madhya Pradesh',
    '+917848827245',
    'Asia/Kolkata',
    'INR',
    'INR',
    'India',
    true
)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    city = EXCLUDED.city,
    phone = EXCLUDED.phone,
    updated_at = now();

-- Service Categories
INSERT INTO public.service_categories (salon_id, name, description, display_order, is_active)
VALUES
    ('f8d3c307-37a2-465c-902f-e023974aa562', 'Hair', 'Hair cutting, washing, spa and colouring services', 1, true),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 'Beard', 'Beard trimming and shaving services', 2, true),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 'Skin', 'Facial and skin care services', 3, true)
ON CONFLICT (salon_id, name) DO UPDATE SET
    description = EXCLUDED.description,
    display_order = EXCLUDED.display_order;

-- Services
INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Haircut', 200, 30, 'Classic tailored haircut & finish', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Haircut');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Hair Wash', 100, 20, 'Refreshing hair wash & conditioning', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair Wash');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Hair Spa', 500, 60, 'Deep botanical nourishment hair spa', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair Spa');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Hair Colour', 800, 90, 'Ammonia-free dimensional hair colouring', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Hair Colour');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Beard Trim', 100, 15, 'Sculpted beard trim & hot towel finish', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Beard'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Beard Trim');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Shave', 100, 15, 'Classic straight-razor shave', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Beard'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Shave');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Facial', 700, 60, 'Signature skin facial therapy', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Skin'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Facial');

INSERT INTO public.services (salon_id, category_id, name, price, duration_minutes, description, is_active)
SELECT 'f8d3c307-37a2-465c-902f-e023974aa562', id, 'Cleanup', 400, 45, 'Deep pore cleansing treatment', true
FROM public.service_categories WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Skin'
AND NOT EXISTS (SELECT 1 FROM public.services WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND name = 'Cleanup');

-- Staff Roster (Salon Owner Alok + Varun & Shruti)
INSERT INTO public.staff (
    salon_id, employee_code, name, full_name, role, designation, specialization, email, status, is_active, base_salary, incentive_percentage
)
SELECT
    'f8d3c307-37a2-465c-902f-e023974aa562', 'OWNER', 'Alok', 'Alok', 'Owner & Master Stylist', 'Owner & Master Stylist', 'all', 'thecropperz@gmail.com', 'active', true, 0, 0
WHERE NOT EXISTS (
    SELECT 1 FROM public.staff WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND (email = 'thecropperz@gmail.com' OR employee_code = 'OWNER')
);

INSERT INTO public.staff (
    salon_id, employee_code, name, full_name, role, designation, specialization, status, is_active, base_salary, incentive_percentage
)
SELECT
    'f8d3c307-37a2-465c-902f-e023974aa562', 'VARUN', 'Varun', 'Varun', 'Senior Stylist', 'Senior Stylist', 'hair', 'active', true, 25000, 15
WHERE NOT EXISTS (
    SELECT 1 FROM public.staff WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND (name = 'Varun' OR employee_code = 'VARUN')
);

INSERT INTO public.staff (
    salon_id, employee_code, name, full_name, role, designation, specialization, status, is_active, base_salary, incentive_percentage
)
SELECT
    'f8d3c307-37a2-465c-902f-e023974aa562', 'SHRUTI', 'Shruti', 'Shruti', 'Skin & Hair Stylist', 'Skin & Hair Stylist', 'skin', 'active', true, 24000, 15
WHERE NOT EXISTS (
    SELECT 1 FROM public.staff WHERE salon_id = 'f8d3c307-37a2-465c-902f-e023974aa562' AND (name = 'Shruti' OR employee_code = 'SHRUTI')
);

-- Salon Opening Hours (0 = Sunday .. 6 = Saturday)
INSERT INTO public.salon_hours (salon_id, day_of_week, opening_time, closing_time, open_time, close_time, opens_at, closes_at, is_closed)
VALUES
    ('f8d3c307-37a2-465c-902f-e023974aa562', 0, '10:00', '18:00', '10:00', '18:00', '10:00', '18:00', false),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 1, '10:00', '20:00', '10:00', '20:00', '10:00', '20:00', false),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 2, '10:00', '20:00', '10:00', '20:00', '10:00', '20:00', false),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 3, '10:00', '20:00', '10:00', '20:00', '10:00', '20:00', false),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 4, '10:00', '20:00', '10:00', '20:00', '10:00', '20:00', false),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 5, '10:00', '20:00', '10:00', '20:00', '10:00', '20:00', false),
    ('f8d3c307-37a2-465c-902f-e023974aa562', 6, '10:00', '21:00', '10:00', '21:00', '10:00', '21:00', false)
ON CONFLICT (salon_id, day_of_week) DO UPDATE SET
    opening_time = EXCLUDED.opening_time,
    closing_time = EXCLUDED.closing_time,
    open_time = EXCLUDED.open_time,
    close_time = EXCLUDED.close_time,
    opens_at = EXCLUDED.opens_at,
    closes_at = EXCLUDED.closes_at,
    is_closed = EXCLUDED.is_closed;

COMMIT;
