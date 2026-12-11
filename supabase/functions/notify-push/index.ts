/* بازار هوشمند · ارسال اعلان گوشی (Edge Function روی Supabase)
   یک Database Webhook روی insert جدول notifications این تابع را صدا می‌زند و
   هدر x-webhook-secret باید با WEBHOOK_SECRET در Secrets یکی باشد،
   پس هیچ کاربری نمی‌تواند از مرورگر برای دیگران اعلان بفرستد.

   کلیدها (Supabase ← Edge Functions ← Secrets):
     VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (مثل mailto:you@example.com)
     WEBHOOK_SECRET (یک رشتهٔ تصادفی بلند)
     SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (خودِ Edge Function دارد) */

import webpush from 'npm:web-push@3.6.7';

const PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com';
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function reply(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

type Subscription = { endpoint: string; p256dh: string; auth: string };

async function subscriptionsOf(userId: string): Promise<Subscription[]> {
  const params = new URLSearchParams({ select: 'endpoint,p256dh,auth', user_id: `eq.${userId}`, limit: '50' });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?${params}`, {
    headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` },
  });
  if (!response.ok) return [];
  return await response.json();
}

/* اشتراک منقضی (۴۰۴/۴۱۰) از پایگاه‌داده پاک می‌شود تا دفعهٔ بعد فرستاده نشود. */
async function forget(endpoint: string): Promise<void> {
  const params = new URLSearchParams({ endpoint: `eq.${endpoint}` });
  await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?${params}`, {
    method: 'DELETE',
    headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` },
  }).catch(() => undefined);
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return reply({ error: 'فقط POST پذیرفته می‌شود.' }, 405);
  if (!PUBLIC_KEY || !PRIVATE_KEY) return reply({ error: 'کلیدهای VAPID در Secrets ثبت نشده‌اند.' }, 503);
  if (!WEBHOOK_SECRET || request.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
    return reply({ error: 'این تابع فقط از webhook پایگاه‌داده پذیرفته می‌شود.' }, 401);
  }

  let body: { record?: { user_id?: string; text?: string; id?: string } } = {};
  try {
    body = await request.json();
  } catch {
    return reply({ error: 'بدنهٔ webhook خوانده نشد.' }, 400);
  }

  const userId = body.record?.user_id;
  const text = String(body.record?.text ?? '').trim().slice(0, 300);
  if (!userId || !text) return reply({ ok: true, sent: 0 });

  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);

  const subscriptions = await subscriptionsOf(userId);
  const payload = JSON.stringify({ title: 'بازار هوشمند', text, url: 'index.html#notifications', tag: body.record?.id ?? 'bazaar' });

  let sent = 0;
  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        payload
      );
      sent += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await forget(subscription.endpoint);
    }
  }
  return reply({ ok: true, sent, total: subscriptions.length }, 200);
});
