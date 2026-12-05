import { NextResponse } from "next/server";

const GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "llama-3.1-8b-instant",
];

function getGroqKeys(): string[] {
  const multi = process.env.GROQ_API_KEYS || "";
  const single = process.env.GROQ_API_KEY || "";
  const keys = multi
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  if (single && !keys.includes(single.trim())) {
    keys.push(single.trim());
  }
  return keys;
}

async function callGroqWithRotation(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  jsonMode = true
) {
  const keys = getGroqKeys();
  if (keys.length === 0) {
    throw new Error("Не заданы ключи Groq (GROQ_API_KEYS).");
  }

  let lastError = "Неизвестная ошибка Groq API";

  for (const apiKey of keys) {
    for (const model of GROQ_MODELS) {
      try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.15,
            ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          }),
        });

        if (res.status === 429 || res.status === 401 || res.status === 403) {
          lastError = `Ключ ...${apiKey.slice(-4)}: статус ${res.status}`;
          break;
        }

        if (!res.ok) {
          const errText = await res.text();
          lastError = `Groq ${res.status}: ${errText.slice(0, 200)}`;
          continue;
        }

        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) return content;
      } catch (err: any) {
        lastError = err?.message || String(err);
      }
    }
  }

  throw new Error(`Все ключи Groq недоступны. Последняя ошибка: ${lastError}`);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    if (action === "analyze_chat") {
      const {
        supplierHeader,
        chatText,
        userHint,
        casesContext,
        suppliersContext,
        existingThreadContext,
      } = body;

      const systemPrompt = `Ты — точный ИИ-аналитик закупок на Alibaba / 1688.
Твоя задача: внимательно прочитать всю переписку, определить КОНКРЕТНОГО поставщика, ВСЕ обсуждаемые товары, цены, статусы (флажки) и подготовить ответ.

КРИТИЧЕСКИ ВАЖНЫЕ ПРАВИЛА:
1. **Идентификация поставщика:**
   - В чатах Alibaba перед сообщением продавца обычно стоит его имя и время (например: "Ivan Huang / 2026-12-04 17:41"), а также может быть передана шапка supplierHeader.
   - НИКОГДА не пиши "Новый поставщик Alibaba" или "Неизвестный поставщик", если в тексте или supplierHeader есть имя менеджера или название компании (например, "Ivan Huang" или "Shenzhen ... Co., Ltd."). Используй реальное имя!
   - Сопоставляй с existingThreadContext или suppliersContext ТОЛЬКО если имя компании или менеджера реально совпадает. Разных поставщиков НИКОГДА не объединяй!

2. **Язык поставщика:**
   - Строки вида "Предоставлено компанией Alibaba Translate" и русский текст под английским сообщением — это встроенный автопереводчик интерфейса Alibaba, а НЕ родной язык поставщика!
   - Если оригинал сообщения поставщика написан на английском (например, "That's a great question...") — ставь "supplier_language": "en" и пиши "suggested_reply" СТРОГО НА АНГЛИЙСКОМ. Ставь "zh" только если сам поставщик писал иероглифами.

3. **Чтение цен и статусов флажков (red / green / rejected):**
   - Внимательно читай ВСЕ сообщения сверху донизу!
   - Учитывай китайские сокращения: "750万" означает 7,500,000 (750 * 10000). Если написано "CNY750万 H200 SERVER", значит поставщик уже назвал цену 7500000 CNY за H200 SERVER!
   - "green": поставщик подтвердил наличие товара ИЛИ назвал цену / характеристики / согласился посчитать конкретный товар.
   - "red": покупатель спросил про товар, а поставщик ещё не ответил по нему или попросил подождать специалиста, не назвав ни наличия, ни цены.
   - "rejected": поставщик прямо написал, что таким товаром НЕ торгует / нет в наличии.

4. **Память об отказах:**
   - Если поставщик в базе уже имеет этот товар в "excluded_items", напиши предупреждение в "warning".

Верни СТРОГО валидный JSON:
{
  "matched_supplier_id": "uuid из suppliersContext только при реальном совпадении имени/компании, иначе null",
  "supplier_name": "Реальное название компании или имя менеджера поставщика (например, Ivan Huang)",
  "contact_person": "Имя менеджера (например, Ivan Huang) или null",
  "supplier_language": "en или zh",
  "incoming_summary_ru": "Точная сводка на русском: что ответил поставщик, какие цены назвал, по каким товарам ждём ответ",
  "warning": "Предупреждение если товар в excluded_items или null",
  "items": [
    {
      "product_name": "Точное название товара",
      "flag_status": "red | green | rejected",
      "matched_case_id": "uuid кейса из casesContext или null",
      "matched_case_item_id": "uuid товара в кейсе или null",
      "offered_price": 7500000,
      "currency": "CNY или USD",
      "moq": "MOQ или null",
      "lead_time": "Срок поставки или null",
      "notes": "Детали предложения поставщика по этому товару"
    }
  ],
  "suggested_reply": "Грамотный ответ на языке поставщика (en или zh)",
  "suggested_reply_ru": "Перевод предлагаемого ответа на русский"
}`;

      const userPrompt = `ШАПКА ВКЛАДКИ ALIBABA: ${supplierHeader || "Не передана"}

АКТИВНЫЕ КЕЙСЫ:
${JSON.stringify(casesContext || [], null, 2)}

БАЗА ПОСТАВЩИКОВ:
${JSON.stringify(suppliersContext || [], null, 2)}

ТЕКУЩИЙ ОТКРЫТЫЙ ТРЕД (если пользователь специально добавил сообщение в открытый чат):
${JSON.stringify(existingThreadContext || null, null, 2)}

ПОЖЕЛАНИЕ МЕНЕДЖЕРА:
${userHint || "Нет"}

ТЕКСТ ПЕРЕПИСКИ:
${chatText}`;

      const raw = await callGroqWithRotation(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        true
      );

      return NextResponse.json({ ok: true, result: JSON.parse(raw) });
    }

    if (action === "refine_reply") {
      const {
        threadHistory,
        currentDraft,
        instruction,
        supplierLanguage,
        supplierName,
        excludedItems,
      } = body;

      const systemPrompt = `Ты — переговорщик по закупкам. Перепиши ответ поставщику по команде менеджера.
Язык ответа: ${supplierLanguage || "en"}. Не спрашивай про товары из excludedItems.
Верни СТРОГО JSON:
{
  "suggested_reply": "Текст ответа на языке поставщика (${supplierLanguage || "en"})",
  "suggested_reply_ru": "Точный перевод на русский"
}`;

      const userPrompt = `Поставщик: ${supplierName}
Исключённые товары: ${JSON.stringify(excludedItems || [])}
История переписки:
${JSON.stringify(threadHistory || [], null, 2)}
Текущий черновик:
${currentDraft || ""}
Команда менеджера:
${instruction}`;

      const raw = await callGroqWithRotation(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        true
      );

      return NextResponse.json({ ok: true, result: JSON.parse(raw) });
    }

    if (action === "compare_product") {
      const { productQuery, flagsContext, suppliersContext } = body;

      const systemPrompt = `Ты — аналитик закупок. Сравни предложения всех поставщиков по запрашиваемому товару.
Верни СТРОГО JSON:
{
  "product_title": "Название товара",
  "recommendation": "Вывод на русском: у кого выгоднее брать",
  "rows": [
    {
      "supplier_name": "Поставщик",
      "status": "green | red | rejected",
      "price": "Цена с валютой",
      "moq": "MOQ",
      "lead_time": "Срок",
      "notes": "Комментарий"
    }
  ]
}`;

      const userPrompt = `Товар: ${productQuery}
Предложения: ${JSON.stringify(flagsContext || [], null, 2)}
Поставщики: ${JSON.stringify(suppliersContext || [], null, 2)}`;

      const raw = await callGroqWithRotation(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        true
      );

      return NextResponse.json({ ok: true, result: JSON.parse(raw) });
    }

    return NextResponse.json({ ok: false, error: "Неизвестное действие" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Ошибка ИИ" },
      { status: 500 }
    );
  }
}
