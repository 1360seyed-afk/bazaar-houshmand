import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/* بازار هوشمند سرقفلی‌دار · کارگر کتابخانهٔ عکس محتوا
   - ردیف‌های pending جدول sq_content_images را برمی‌دارد، عکس ۹:۱۶ را از source_url
     می‌گیرد و در باکت عمومی sq-content-images زیر همان storage_path (زنجیرهٔ فایل صنعت)
     ذخیره می‌کند و ردیف را ready می‌کند.
   - اجرا فقط با کلید کارگر (x-worker-key = worker_key در sq_server_config).
   - کرون content-images-fill هر ۵ دقیقه با limit=40 این تابع را صدا می‌زند؛
     با بدنهٔ {"limit": n, "industry": id} هم می‌شود فقط یک صنعت را پر کرد.
   - هر تلاش ناموفق در error ثبت می‌شود و ردیف failed می‌ماند تا از داشبورد دوباره pending شود. */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BUCKET = "sq-content-images";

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

type Row = {
  id: number;
  industry_id: number;
  slot: number;
  storage_path: string;
  source_url: string;
  provider: string;
};

async function patch(id: number, changes: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sq_content_images?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(changes),
  });
  if (!res.ok) throw new Error(`به‌روزرسانی ردیف ${id} انجام نشد`);
}

async function processRow(row: Row): Promise<boolean> {
  try {
    const source = row.source_url;
    if (!source) throw new Error("نشانی منبع عکس خالی است");
    const res = await fetch(source, { redirect: "follow" });
    if (!res.ok) throw new Error(`دریافت عکس ناموفق بود (${res.status})`);
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) throw new Error("پاسخ منبع عکس، تصویر نیست");
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength < 1024) throw new Error("حجم عکس بسیار کم است");

    const upload = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURI(row.storage_path)}`,
      {
        method: "POST",
        headers: { ...headers(), "Content-Type": "image/jpeg", "x-upsert": "true" },
        body: bytes,
      },
    );
    if (!upload.ok) throw new Error(`ذخیره در باکت ناموفق بود (${upload.status})`);

    const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${row.storage_path}`;
    await patch(row.id, {
      status: "ready",
      public_url: publicUrl,
      ready_at: new Date().toISOString(),
      error: "",
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : "خطای ناشناخته";
    await patch(row.id, { status: "failed", error: message.slice(0, 300) }).catch(() => undefined);
    return false;
  }
}

Deno.serve(async (req: Request) => {
  const provided = req.headers.get("x-worker-key") ?? "";
  const expected = await configValue("worker_key");
  if (!expected || provided !== expected) {
    return Response.json({ error: "کلید کارگر معتبر نیست" }, { status: 401 });
  }

  let body: { limit?: number; industry?: number } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const limit = Math.min(Math.max(Number(body.limit ?? 40) || 40, 1), 80);
  let query = `status=eq.pending&order=industry_id.asc,slot.asc&limit=${limit}`;
  if (body.industry) query += `&industry_id=eq.${Number(body.industry)}`;

  const res = await fetch(`${SUPABASE_URL}/rest/v1/sq_content_images?${query}`, { headers: headers() });
  if (!res.ok) return Response.json({ error: "خواندن صف عکس‌ها انجام نشد" }, { status: 502 });
  const rows: Row[] = await res.json();

  let ready = 0;
  let failed = 0;
  for (const row of rows) {
    if (await processRow(row)) ready += 1;
    else failed += 1;
  }
  return Response.json({ ok: true, processed: rows.length, ready, failed });
});
