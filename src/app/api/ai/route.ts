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
            temperature: 0.1,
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
Твоя задача: прочитать переписку, определить КОНКРЕТНОГО поставщика, ВСЕ обсуждаемые товары, цены, статусы (флажки) и подготовить ответ.

ПРАВИЛА:
1. Бери реальное имя менеджера или компании из текста/шапки. Никогда не пиши "Новый поставщик Alibaba", если имя видно.
2. Если передан existingThreadContext и имя совпадает, верни его supplier_id. Разных поставщиков не смешивай.
3. Если поставщик пишет на английском — "supplier_language": "en", ответ пиши на английском. Если иероглифами — "zh".
4. Учитывай "万" (750万 = 7500000).
5. "green": поставщик подтвердил товар или назвал цену/условия. "red": запрос отправлен, ответа/цены пока нет. "rejected": поставщик прямо отказался / не торгует.
6. Не выдумывай цены и характеристики, которых нет в тексте.

Верни СТРОГО валидный JSON:
{
  "matched_supplier_id": "uuid или null",
  "supplier_name": "Название компании или имя менеджера",
  "contact_person": "Имя менеджера или null",
  "supplier_language": "en или zh",
  "incoming_summary_ru": "Краткая сводка на русском",
  "warning": "Предупреждение если товар в excluded_items или null",
  "items": [
    {
      "product_name": "Название товара",
      "flag_status": "red | green | rejected",
      "matched_case_id": "uuid кейса или null",
      "matched_case_item_id": "uuid товара в кейсе или null",
      "offered_price": 0,
      "currency": "USD",
      "moq": "MOQ или null",
      "lead_time": "Срок или null",
      "notes": "Условия и характеристики"
    }
  ],
  "suggested_reply": "Ответ на языке поставщика",
  "suggested_reply_ru": "Перевод ответа на русский"
}`;

      const userPrompt = `ШАПКА: ${supplierHeader || "Нет"}
АКТИВНЫЕ КЕЙСЫ: ${JSON.stringify(casesContext || [], null, 2)}
БАЗА ПОСТАВЩИКОВ: ${JSON.stringify(suppliersContext || [], null, 2)}
ТЕКУЩИЙ ТРЕД: ${JSON.stringify(existingThreadContext || null, null, 2)}
ПОЖЕЛАНИЕ: ${userHint || "Нет"}
ПЕРЕПИСКА:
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

    if (action === "parse_tz_to_case") {
      const { tzText, clientName } = body;

      const systemPrompt = `Ты — агент по поиску поставщиков в Китае.
Разбери ТЗ клиента на товары (только те позиции, которые реально есть в ТЗ, не придумывай лишних!), их характеристики, количество и целевую цену (если указана). Также дай практические советы по поиску (ключевые слова EN/CN и площадки).

Верни СТРОГО валидный JSON:
{
  "title": "Название кейса",
  "client_name": "Имя покупателя из ТЗ или переданное",
  "priority": "Высокий | Средний | Низкий",
  "description": "Краткое резюме ТЗ на русском",
  "search_advice": "Конкретные советы по поиску: запросы (EN/CN), площадки и важные вопросы поставщикам",
  "items": [
    {
      "name": "Название товара строго по ТЗ",
      "description": "Характеристики и требования из ТЗ",
      "quantity": 1,
      "target_price": 0,
      "currency": "USD"
    }
  ]
}`;

      const raw = await callGroqWithRotation(
        [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Имя покупателя: ${clientName || "Не указано"}\nТекст ТЗ:\n${tzText}`,
          },
        ],
        true
      );

      return NextResponse.json({ ok: true, result: JSON.parse(raw) });
    }

    if (action === "build_client_report") {
      const { caseInfo, itemsInfo, flagsInfo, suppliersInfo } = body;

      const systemPrompt = `Ты — агент по поиску товаров в Китае. Сформируй честный отчёт для заказчика СТРОГО на основе переданных данных по этому кейсу.

СТРОГИЕ ПРАВИЛА ПРОТИВ ВЫДУМОК:
- Используй ТОЛЬКО те товары из itemsInfo и ТОЛЬКО тех поставщиков из flagsInfo / suppliersInfo, которые переданы в запросе. НЕ добавляй посторонних поставщиков или товары из других кейсов.
- Если цена, MOQ или срок не указаны в данных — пиши "Не подтверждено", НЕ придумывай цифры.
- Если поставщик не отвечал или товар не подтверждён — честно напиши это, не выдавай предположения за факты.

Верни СТРОГО валидный JSON:
{
  "executive_summary": "Краткий итог поиска по фактам из данных",
  "tz_check": "Что искали по ТЗ и какие есть ограничения/нюансы",
  "rows": [
    {
      "item_name": "Товар из кейса",
      "supplier_name": "Поставщик",
      "status_label": "Подтверждён / Запрошено / Не торгует",
      "price_info": "Цена из данных или 'Не подтверждено'",
      "moq": "MOQ из данных или 'Не указано'",
      "lead_time": "Сроки/условия из данных или 'Не указано'",
      "pros_cons": "Факты из данных и что нужно уточнить",
      "verdict": "Рекомендация (Требует уточнения / Подходит / Не подходит / Запасной)"
    }
  ],
  "next_steps": "Конкретные следующие шаги для клиента"
}`;

      const raw = await callGroqWithRotation(
        [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: JSON.stringify(
              { caseInfo, itemsInfo, flagsInfo, suppliersInfo },
              null,
              2
            ),
          },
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

      const systemPrompt = `Ты — аналитик закупок. Сравни предложения поставщиков по запрошенному товару ТОЛЬКО на основе переданных данных. Не придумывай цифры, которых нет.
Верни СТРОГО JSON:
{
  "product_title": "Название товара",
  "recommendation": "Вывод на русском по фактам из данных",
  "rows": [
    {
      "supplier_name": "Поставщик",
      "status": "green | red | rejected",
      "price": "Цена из данных или 'Не указана'",
      "moq": "MOQ из данных или '—'",
      "lead_time": "Срок из данных или '—'",
      "notes": "Комментарий по фактам"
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
