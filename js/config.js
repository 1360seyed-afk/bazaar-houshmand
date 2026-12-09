// اتصال به Supabase
// این دو مقدار را از داشبورد Supabase بردار: Project Settings ← API
// تا وقتی خالی باشند، برنامه در «حالت نمایشی» و روی حافظهٔ همین مرورگر کار می‌کند.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

// درصد کارمزد از هر طرف معامله (۰٫۰۲ = ۲٪). باید با مقدار داخل supabase/schema.sql یکی باشد.
export const FEE_RATE = 0.02;
