// اتصال به Supabase
// این دو مقدار را از داشبورد Supabase بردار: Project Settings ← API
// تا وقتی خالی باشند، برنامه در «حالت نمایشی» و روی حافظهٔ همین مرورگر کار می‌کند.
export const SUPABASE_URL = 'https://ttvappzrovxxmkrckmkz.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR0dmFwcHpyb3Z4eG1rcmNrbWt6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MDkzNDMsImV4cCI6MjExMjM4NTM0M30.GzpJNczvXCBpV7kn3ZeDr-Djf8ubp4sUqc45NoUmBCM';

// درصد کارمزد از هر طرف معامله (۰٫۰۲ = ۲٪). باید با مقدار داخل supabase/schema.sql یکی باشد.
export const FEE_RATE = 0.02;
