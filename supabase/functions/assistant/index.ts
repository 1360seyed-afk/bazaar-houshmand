/* بازار هوشمند · دستیار انتخاب (Edge Function روی Supabase)
   کلید مدل زبانی فقط در env سرور است (OPENAI_API_KEY) و هرگز در مرورگر نیست.
   پیش از پاسخ، کالاها و درخواست‌های مرتبط با پرسش با کلید سرویس خوانده می‌شوند
   تا پاسخ از دادهٔ واقعی بازار ساخته شود، نه از حافظهٔ مدل.

   ثبت کلیدها:
     supabase secrets set OPENAI_API_KEY=... ASSISTANT_MODEL=gpt-4o-mini \
       SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... --project-ref <ref>
   یا در GitHub Secrets و سپس اجرای .github/workflows/deploy-functions.yml */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = Deno.env.get('ASSISTANT_MODEL') ?? 'gpt-4o-mini';
const WINDOW_MS = 60_000;
const LIMIT = 20;
const hits = new Map<string, number[]>();

function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'access-control-allow-origin': origin ?? '*',
    'access-control-allow-headers': 'authorization, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'content-type': 'application/json; charset=utf-8',
    vary: 'origin',
  };
}

function reply(body: Record<string, unknown>, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

type ChatMessage = { role: 'user' | 'assistant'; content: string };

/* ورودی مرورگر ساده و محدود می‌شود: فقط نقش‌های مجاز، حداکثر ۱۰ پیام و ۶۰۰ نویسه. */
function readMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => ({
      role: item?.role === 'assistant' ? 'assistant' as const : 'user' as const,
      content: String(item?.content ?? '').trim().slice(0, 600),
    }))
    .filter((item) => item.content.length > 0)
    .slice(-10);
}

const COLUMNS = 'title,category,city,quantity,unit,price,sale_kind,seller_type';

async function marketRows(table: string, term: string, city: string): Promise<Record<string, unknown>[]> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return [];
  const params = new URLSearchParams({
    select: COLUMNS,
    status: 'eq.active',
    order: 'created_at.desc',
    limit: '30',
  });
  if (term) params.set('title', `ilike.*${term}*`);
  if (city) params.set('city', `eq.${city}`);
  const response = await fetch(`${url}/rest/v1/${table}?${params}`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
  });
  if (!response.ok) return [];
  return await response.json();
}

/* اگر جست‌وجوی واژهٔ پرسش چیزی برنگرداند، تازه‌ترین‌ها فرستاده می‌شوند. */
async function marketContext(question: string): Promise<string> {
  const words = String(question).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter((word) => word.length > 2).slice(0, 2);
  const term = words[0] ?? '';
  const city = ['باغ ملک', 'مبارکه', 'اصفهان', 'تهران'].find((name) => question.includes(name)) ?? '';
  const [matched, recent] = await Promise.all([
    marketRows('listings', term, city),
    marketRows('listings', '', city),
  ]);
  const rows = (matched.length ? matched : recent).slice(0, 20);
  if (!rows.length) return 'دادهٔ فعالی از کالاها در بازار نیست.';
  const lines = rows.map((row) => `- ${row.title} | ${row.category} | ${row.city} | موجودی ${row.quantity} ${row.unit} | ${row.price} تومان برای هر ${row.unit}`
    + `${row.sale_kind === 'surplus' ? ' | فروش فوری مازاد' : ''}${row.sale_kind === 'preharvest' ? ' | پیش‌فروش برداشت' : ''}`
    + `${row.seller_type === 'producer' ? ' | مستقیم از تولیدکننده' : ''}`).join('\n');
  return `کالاهای فعال بازار (${rows.length} مورد):\n${lines}`;
}

Deno.serve(async (request: Request) => {
  const headers = corsHeaders(request.headers.get('origin'));
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ error: 'فقط POST پذیرفته می‌شود.' }, 405, headers);

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (rateLimited(ip)) return reply({ error: 'پرسش‌های زیاد؛ یک دقیقه صبر کن و دوباره بپرس.' }, 429, headers);

  const key = Deno.env.get('OPENAI_API_KEY');
  if (!key) return reply({ error: 'کلید OPENAI_API_KEY در Secrets این Edge Function ثبت نشده است.' }, 503, headers);

  let body: { messages?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return reply({ error: 'بدنهٔ درخواست خوانده نشد.' }, 400, headers);
  }
  const messages = readMessages(body.messages);
  const question = [...messages].reverse().find((item) => item.role === 'user')?.content ?? '';
  if (!question) return reply({ error: 'پرسش خالی است.' }, 400, headers);

  const context = await marketContext(question);
  const system = [
    'تو دستیار «بازار هوشمند» هستی؛ پلتفرمی برای خرید و فروش محلی و مستقیم از تولیدکننده.',
    'فقط از دادهٔ بازار که در ادامه آمده پاسخ بده؛ عدد، موجودی یا فروشندهٔ نبوده نساز.',
    'کوتاه و روشن پاسخ بده، فارسی و با ارقام فارسیانگار طبیعی. حداکثر ۵ خط.',
    'اگر پاسخ در داده نبود، بگو در دادهٔ فعلی چیزی پیدا نشد و پیشنهاد کن چه واژه یا دسته‌ای را جست‌وجو کند.',
    'هزینهٔ پلتفرم ۲٪ از فروشنده و ۲٪ از خریدار است و پرداخت آنلاین هنوز فعال نیست؛ این را در پاسخ‌های مالی یادآوری کن.',
    '',
    context,
  ].join('\n');

  const response = await fetch(OPENAI_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.3,
      max_tokens: 500,
      messages: [{ role: 'system', content: system }, ...messages],
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    console.error('assistant model error', response.status, detail.slice(0, 300));
    return reply({ error: 'مدل زبانی پاسخ نداد؛ پاسخ محلی برنامه استفاده می‌شود.' }, 502, headers);
  }

  const data = await response.json();
  const answer = String(data?.choices?.[0]?.message?.content ?? '').trim();
  if (!answer) return reply({ error: 'پاسخ مدل خالی بود.' }, 502, headers);
  return reply({ answer, source: 'ai' }, 200, headers);
});
