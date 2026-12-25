import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/* بازار هوشمند سرقفلی‌دار · کارگر انتشار در شبکه‌های اجتماعی
   - صف sq_publish_jobs (وضعیت queued) را می‌خواند، فقط برای شبکه‌ای می‌فرستد که مالک حجره
     اجازهٔ فعال (sq_publish_consents.granted=true و revoked_at خالی) داده باشد.
   - شبکه‌ها: تلگرام و بله (Bot API)، ایتا (ایتایار)، اینستاگرام (Graph API) و واتس‌اپ (Cloud API).
   - اگر توکن شبکه روی سرور ثبت نشده باشد، کار با پیام فارسی روشن failed می‌شود و
     صف متوقف نمی‌ماند. هر نتیجه در sq_publish_events هم ثبت می‌شود.
   - اجرا فقط با کلید کارگر (x-worker-key) که در sq_server_config نگه داشته می‌شود.
   - کلیدها در Secrets: TELEGRAM_BOT_TOKEN, BALE_BOT_TOKEN, EITAA_BOT_TOKEN,
     INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_USER_ID, WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
     WHATSAPP_TEMPLATE_NAME (اختیاری، پیش‌فرض bazaar_offer), WHATSAPP_TEMPLATE_LANG (پیش‌فرض fa),
     PUBLIC_SITE_URL (برای عکس‌های نسبی). */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLIC_SITE_URL = (Deno.env.get("PUBLIC_SITE_URL") ?? "").replace(/\/+$/, "");
const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") ?? "v21.0";

const NETWORKS: Record<string, { label: string; secret: string }> = {
  telegram: { label: "تلگرام", secret: "TELEGRAM_BOT_TOKEN" },
  bale: { label: "بله", secret: "BALE_BOT_TOKEN" },
  eitaa: { label: "ایتا", secret: "EITAA_BOT_TOKEN" },
  instagram: { label: "اینستاگرام", secret: "INSTAGRAM_ACCESS_TOKEN" },
  whatsapp: { label: "واتس‌اپ", secret: "WHATSAPP_TOKEN" },
};

function headers() {
  return { apikey: SERVICE_ROLE, Authorization: `Bearer ${SERVICE_ROLE}` };
}

async function configValue(key: string): Promise<string> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/sq_server_config?key=eq.${encodeURIComponent(key)}&select=value`,
    { headers: headers() },
  );
  if (!res.ok) return "";
  const rows = await res.json();
  return rows?.[0]?.value ?? "";
}

async function patchJob(id: string, changes: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sq_publish_jobs?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(changes),
  });
  if (!res.ok) throw new Error(`به‌روزرسانی کار ${id} انجام نشد`);
}

async function logEvent(job: Job, event: string, detail: string) {
  await fetch(`${SUPABASE_URL}/rest/v1/sq_publish_events`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      stall_id: job.stall_id,
      campaign_id: job.campaign_id,
      network: job.network,
      event,
      detail: detail.slice(0, 500),
    }),
  }).catch(() => undefined);
}

async function consentActive(stallId: number, network: string): Promise<boolean> {
  const params = new URLSearchParams({
    select: "granted",
    stall_id: `eq.${stallId}`,
    network: `eq.${network}`,
    granted: "eq.true",
    revoked_at: "is.null",
    limit: "1",
  });
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sq_publish_consents?${params}`, { headers: headers() });
  if (!res.ok) return false;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0;
}

async function finalizeCampaigns() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/sq_worker_finalize_campaigns`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: "{}",
  });
  if (!res.ok) console.error("finalize campaigns failed:", await res.text());
}

/* عکس ممکن است نشانی کامل، مسیر نسبی سایت، یا مسیر فایل در باکت sq-product-photos باشد. */
function absoluteImageUrl(imageUrl: string): string {
  if (!imageUrl) return "";
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  if (imageUrl.startsWith("/")) return PUBLIC_SITE_URL ? PUBLIC_SITE_URL + imageUrl : "";
  return `${SUPABASE_URL}/storage/v1/object/public/sq-product-photos/${imageUrl.replace(/^\/+/, "")}`;
}

/* ---------- تلگرام، بله، ایتا ---------- */

async function sendToBot(apiBase: string, token: string, chatId: string, caption: string, imageUrl: string) {
  const method = imageUrl && /^https:\/\//.test(imageUrl) ? "sendPhoto" : "sendMessage";
  const payload: Record<string, unknown> = { chat_id: chatId, caption };
  if (method === "sendPhoto") payload.photo = imageUrl;
  else payload.text = caption;
  const res = await fetch(`https://${apiBase}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || (data && data.ok === false)) {
    const description = data?.description ?? `سرویس پاسخ ${res.status} داد`;
    throw new Error(description);
  }
}

async function sendToEitaa(token: string, chatId: string, caption: string) {
  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("text", caption);
  const res = await fetch(`https://eitaayar.ir/api/${token}/sendMessage`, { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok || (data && data.status && data.status !== 200)) {
    const message = data?.message ?? `سرویس ایتا پاسخ ${res.status} داد`;
    throw new Error(message);
  }
}

/* ---------- اینستاگرام (Graph API · Content Publishing) ---------- */

async function sendToInstagram(token: string, caption: string, imageUrl: string) {
  const userId = Deno.env.get("INSTAGRAM_USER_ID") ?? "";
  if (!userId) throw new Error("شناسهٔ حساب اینستاگرام (INSTAGRAM_USER_ID) روی سرور ثبت نشده است");
  if (!/^https:\/\//.test(imageUrl)) {
    throw new Error("اینستاگرام بدون عکس عمومی (https) منتشر نمی‌شود؛ برای این محتوا عکس لازم است");
  }
  const createRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${userId}/media`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image_url: imageUrl, caption, access_token: token }),
  });
  const created = await createRes.json().catch(() => null);
  if (!createRes.ok || !created?.id) {
    throw new Error(created?.error?.message ?? `ساخت محتوای اینستاگرام ناموفق بود (${createRes.status})`);
  }
  const publishRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${userId}/media_publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ creation_id: created.id, access_token: token }),
  });
  const published = await publishRes.json().catch(() => null);
  if (!publishRes.ok || !published?.id) {
    throw new Error(published?.error?.message ?? `انتشار اینستاگرام ناموفق بود (${publishRes.status})`);
  }
}

/* ---------- واتس‌اپ (WhatsApp Business Cloud API · پیام قالبی) ---------- */

function whatsappNumber(handle: string): string {
  let digits = (handle || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "98" + digits.slice(1);
  else if (digits.startsWith("9") && digits.length === 10) digits = "98" + digits;
  return digits;
}

async function sendToWhatsApp(token: string, handle: string, caption: string) {
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
  if (!phoneId) throw new Error("شناسهٔ شمارهٔ واتس‌اپ (WHATSAPP_PHONE_NUMBER_ID) روی سرور ثبت نشده است");
  const to = whatsappNumber(handle);
  if (to.length < 11) throw new Error("شمارهٔ واتس‌اپ حجره درست نیست");
  const template = Deno.env.get("WHATSAPP_TEMPLATE_NAME") ?? "bazaar_offer";
  const lang = Deno.env.get("WHATSAPP_TEMPLATE_LANG") ?? "fa";
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: template,
        language: { code: lang },
        components: [{ type: "body", parameters: [{ type: "text", text: caption.slice(0, 900) }] }],
      },
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? `ارسال واتس‌اپ ناموفق بود (${res.status})`);
}

type Job = {
  id: string;
  campaign_id: string;
  stall_id: number;
  network: string;
  handle: string;
  caption: string;
  image_url: string;
  attempts: number;
};

async function failJob(job: Job, message: string): Promise<string> {
  const attempts = job.attempts + 1;
  const retry = attempts < 3;
  await patchJob(job.id, { status: retry ? "queued" : "failed", error: message, attempts }).catch(() => undefined);
  await logEvent(job, retry ? "retry" : "failed", message);
  return `${job.network}: ${retry ? "خطا، تلاش دوباره" : message}`;
}

async function processJob(job: Job): Promise<string> {
  const net = NETWORKS[job.network];
  try {
    if (!net) return await failJob(job, "شبکهٔ پشتیبانی‌نشده است");

    // اجازهٔ مالک حجره؛ اگر لغو شده باشد، حتی کارهای قدیمی در صف هم نمی‌روند.
    if (!(await consentActive(job.stall_id, job.network))) {
      await patchJob(job.id, {
        status: "cancelled",
        error: "اجازهٔ انتشار مالک برای این شبکه ثبت نشده یا لغو شده است",
        attempts: job.attempts + 1,
      });
      await logEvent(job, "cancelled_no_consent", "اجازهٔ انتشار فعال نیست");
      return `${job.network}: اجازهٔ انتشار لغو شده`;
    }

    const token = Deno.env.get(net.secret) ?? "";
    if (!token) return await failJob(job, `توکن ${net.label} (${net.secret}) روی سرور ثبت نشده است`);
    if (!job.handle) return await failJob(job, `حساب ${net.label} در بخش شبکه‌های حجره ثبت نشده است`);

    const imageUrl = absoluteImageUrl(job.image_url);

    if (job.network === "eitaa") {
      await sendToEitaa(token, job.handle, job.caption);
    } else if (job.network === "instagram") {
      await sendToInstagram(token, job.caption, imageUrl);
    } else if (job.network === "whatsapp") {
      await sendToWhatsApp(token, job.handle, job.caption);
    } else {
      await sendToBot(
        job.network === "telegram" ? "api.telegram.org" : "tapi.bale.ai",
        token,
        job.handle,
        job.caption,
        imageUrl,
      );
    }
    await patchJob(job.id, {
      status: "sent",
      sent_at: new Date().toISOString(),
      error: "",
      attempts: job.attempts + 1,
    });
    await logEvent(job, "sent", "ارسال شد");
    return `${job.network}: فرستاده شد`;
  } catch (err) {
    const message = err instanceof Error ? err.message : "خطای ناشناخته";
    return await failJob(job, message);
  }
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const provided = req.headers.get("x-worker-key") ?? "";
  const expected = await configValue("worker_key");
  if (!expected || provided !== expected) {
    return Response.json({ error: "کلید کارگر معتبر نیست" }, { status: 401 });
  }

  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "20") || 20, 1), 50);
  const jobsRes = await fetch(
    `${SUPABASE_URL}/rest/v1/sq_publish_jobs?status=eq.queued&order=created_at.asc&limit=${limit}` +
      `&select=id,campaign_id,stall_id,network,handle,caption,image_url,attempts`,
    { headers: headers() },
  );
  if (!jobsRes.ok) {
    return Response.json({ error: "خواندن صف انتشار انجام نشد" }, { status: 502 });
  }
  const jobs: Job[] = await jobsRes.json();
  const results: string[] = [];
  for (const job of jobs) {
    results.push(await processJob(job));
  }
  await finalizeCampaigns();

  return Response.json({ ok: true, processed: jobs.length, results });
});
