-- ============================================================
-- THE CROPPERS - PHASE 1 & PHASE 2 DATABASE MIGRATION
-- ============================================================
-- Run this script once in the Supabase Dashboard -> SQL Editor.
-- It is 100% idempotent (safe to run multiple times).
-- ============================================================

-- 1. Support new appointment lifecycle statuses ('checked_in', 'in_progress')
--    Handles both PostgreSQL ENUM columns and TEXT/CHECK-constrained columns.
DO $$
DECLARE
    col_type TEXT;
    col_udt_schema TEXT;
    col_udt_name TEXT;
    c_rec RECORD;
BEGIN
    SELECT data_type, udt_schema, udt_name
    INTO col_type, col_udt_schema, col_udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'appointments'
      AND column_name = 'status';

    IF col_type = 'USER-DEFINED' AND col_udt_name IS NOT NULL THEN
        EXECUTE format('ALTER TYPE %I.%I ADD VALUE IF NOT EXISTS %L', col_udt_schema, col_udt_name, 'checked_in');
        EXECUTE format('ALTER TYPE %I.%I ADD VALUE IF NOT EXISTS %L', col_udt_schema, col_udt_name, 'in_progress');
    ELSE
        FOR c_rec IN
            SELECT conname, pg_get_constraintdef(oid) AS def
            FROM pg_constraint
            WHERE conrelid = 'public.appointments'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%status%'
              AND pg_get_constraintdef(oid) NOT ILIKE '%checked_in%'
        LOOP
            EXECUTE format('ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS %I', c_rec.conname);
        END LOOP;

        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.appointments'::regclass
              AND conname = 'appointments_status_lifecycle_check'
        ) THEN
            ALTER TABLE public.appointments
            ADD CONSTRAINT appointments_status_lifecycle_check
            CHECK (status IN ('booked', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'));
        END IF;
    END IF;
END $$;

-- 2. Add Customer CRM Preference Notes column
ALTER TABLE public.customers
    ADD COLUMN IF NOT EXISTS preference_notes TEXT DEFAULT '';

-- 3. Add Phase 2 Checkout Financial Breakdown columns on appointments
ALTER TABLE public.appointments
    ADD COLUMN IF NOT EXISTS gross_amount NUMERIC,
    ADD COLUMN IF NOT EXISTS discount_amount NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS net_revenue NUMERIC,
    ADD COLUMN IF NOT EXISTS gst_amount NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tip_amount NUMERIC DEFAULT 0;

-- 4. Backfill existing appointments so historical reports remain consistent
UPDATE public.appointments
SET
    gross_amount = COALESCE(gross_amount, total_price),
    net_revenue = COALESCE(net_revenue, total_price),
    discount_amount = COALESCE(discount_amount, 0),
    gst_amount = COALESCE(gst_amount, 0),
    tip_amount = COALESCE(tip_amount, 0)
WHERE total_price IS NOT NULL
  AND (net_revenue IS NULL OR gross_amount IS NULL);

-- 5. Add email column on staff table (for staff login & owner stylist linking)
ALTER TABLE public.staff
    ADD COLUMN IF NOT EXISTS email TEXT;

-- 6. Add media_config JSONB column on salons table (persists hero, about, and gallery images across devices)
ALTER TABLE public.salons
    ADD COLUMN IF NOT EXISTS media_config JSONB;

-- Refresh PostgREST schema cache so API picks up new columns immediately
NOTIFY pgrst, 'reload schema';

