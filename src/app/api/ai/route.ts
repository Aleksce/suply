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
            temperature: 0.2,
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
1. **Идентификация поставщика:**
   - Бери реальное имя менеджера или компании из текста/шапки (например, "Peter z", "Ivan Huang"). Никогда не пиши "Новый поставщик Alibaba", если имя видно.
   - Если передан existingThreadContext и имя совпадает (или это дополнение к тому же поставщику), верни его supplier_id. Разных поставщиков не смешивай.
2. **Язык поставщика:**
   - Строки автоперевода Alibaba не меняют родной язык поставщика. Если поставщик пишет по-английски — "supplier_language": "en", ответ пиши на английском. Если иероглифами — "zh".
3. **Цены и флажки (red / green / rejected):**
   - Учитывай "万" (750万 = 7500000).
   - "green": поставщик подтвердил товар или дал цену/условия.
   - "red": запрос отправлен, ответа/цены по товару пока нет.
   - "rejected": поставщик прямо сказал, что таким товаром не торгует.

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

      const systemPrompt = `Ты — опытный агент по поиску товаров в Китае (sourcing agent).
По тексту ТЗ от покупателя сформируй структуру кейса, список товаров с характеристиками и количеством, а также практические советы по поиску (ключевые слова на английском/китайском и где искать: Alibaba, 1688, специализированные площадки, на что обратить внимание).

Верни СТРОГО валидный JSON:
{
  "title": "Короткое понятное название кейса",
  "client_name": "Имя покупателя из ТЗ или переданное",
  "priority": "Высокий | Средний | Низкий",
  "description": "Краткое резюме ТЗ и рыночных нюансов на русском",
  "search_advice": "Конкретные советы по поиску: запросы для поиска (EN/CN), площадки и важные вопросы к поставщикам",
  "items": [
    {
      "name": "Название товара",
      "description": "Ключевые характеристики и требования из ТЗ",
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

      const systemPrompt = `Ты — агент по поиску товаров в Китае. Подготовь финальный отчёт для клиента по завершённому/текущему поиску по кейсу.
Отчёт должен быть понятным покупателю, который не разбирается в тонкостях закупок в Китае: цены, характеристики, MOQ, сроки, плюсы/минусы вариантов, сравнение поставщиков и рекомендация, кого выбрать.

Верни СТРОГО валидный JSON:
{
  "executive_summary": "Краткий итог поиска для клиента на русском: сколько поставщиков проверено, какие ценовые рамки и какой вариант рекомендуем",
  "tz_check": "Фиксация ТЗ и важных нюансов (характеристики, комплектация, рыночные рамки)",
  "rows": [
    {
      "item_name": "Товар",
      "supplier_name": "Поставщик",
      "status_label": "Подтверждён / Запрошено / Не торгует",
      "price_info": "Цена за ед. и валюта",
      "moq": "Мин. партия",
      "lead_time": "Срок / условия",
      "pros_cons": "Плюсы, минусы и нюансы",
      "verdict": "Рекомендация (Лучшая цена / Надёжный выбор / Запасной / Не подходит)"
    }
  ],
  "next_steps": "Что делаем дальше (подтверждение выбранного варианта и передача на оплату/доставку)"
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
