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
    throw new Error(
      "Не заданы ключи Groq. Добавьте переменную GROQ_API_KEYS в настройках Vercel."
    );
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
          lastError = `Ключ ...${apiKey.slice(-4)} / модель ${model}: статус ${res.status}`;
          break; // Лимит или невалидный ключ — сразу берём следующий аккаунт Groq
        }

        if (!res.ok) {
          const errText = await res.text();
          lastError = `Groq ${res.status}: ${errText.slice(0, 200)}`;
          continue;
        }

        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) {
          return content;
        }
      } catch (err: any) {
        lastError = err?.message || String(err);
      }
    }
  }

  throw new Error(`Все ключи Groq исчерпали лимит или недоступны. Последняя ошибка: ${lastError}`);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    if (action === "analyze_chat") {
      const {
        chatText,
        userHint,
        casesContext,
        suppliersContext,
        existingThreadContext,
      } = body;

      const systemPrompt = `Ты — умный ИИ-ассистент менеджера по закупкам (sourcing agent) на Alibaba / 1688.
Твоя задача: проанализировать вставленную переписку с поставщиком, сопоставить её с существующими поставщиками и активными кейсами, определить статусы (флажки) по КАЖДОМУ запрашиваемому товару и подготовить ответ.

ПРАВИЛА ЛОГИКИ ФЛАЖКОВ:
1. "red" — если менеджер ("me") только написал поставщику про товар и ответа/подтверждения наличия ещё нет. Поставщик по этому товару пока НЕ подтверждён.
2. "green" — если поставщик ("supplier") подтвердил, что товар есть / готов поставить / дал цену или характеристики.
3. "rejected" — если поставщик прямо сказал, что таким товаром НЕ торгует / нет и не будет. Этот товар попадёт в чёрный список поставщика (excluded_items), чтобы менеджер больше никогда не переспрашивал его об этом товаре.
4. Если в одном чате обсуждается несколько товаров (например, 3 позиции: 2 подтвердили, 1 нет), верни в массиве "items" ВСЕ 3 позиции с их индивидуальными статусами ("green", "green", "rejected").
5. Обязательно проверь "excluded_items" у найденного поставщика: если менеджер собирается или спрашивает товар, от которого поставщик уже отказывался ранее, добавь предупреждение в "warning".
6. Определи язык поставщика ("en" или "zh") и напиши черновик ответа ("suggested_reply") на языке поставщика (учитывая пожелание менеджера из userHint, если оно есть), а также точный перевод этого ответа на русский ("suggested_reply_ru").
7. Верни СТРОГО валидный JSON по схеме:
{
  "matched_supplier_id": "uuid из списка поставщиков или null если поставщик новый",
  "supplier_name": "Название компании поставщика (из чата или существующей карточки)",
  "contact_person": "Имя менеджера поставщика или null",
  "supplier_language": "en или zh",
  "incoming_summary_ru": "Краткая суть последних сообщений поставщика на русском",
  "warning": "Предупреждение (например, если товар уже в rejected/excluded_items у этого поставщика) или null",
  "items": [
    {
      "product_name": "Название товара",
      "flag_status": "red | green | rejected",
      "matched_case_id": "uuid подходящего кейса из списка или null",
      "matched_case_item_id": "uuid подходящего товара из кейса или null",
      "offered_price": 0,
      "currency": "USD",
      "moq": "например 50 шт или null",
      "lead_time": "например 7-10 дней или null",
      "notes": "Краткая заметка по условиям"
    }
  ],
  "suggested_reply": "Текст ответа на языке поставщика",
  "suggested_reply_ru": "Перевод предлагаемого ответа на русский"
}`;

      const userPrompt = `АКТИВНЫЕ КЕЙСЫ И ТОВАРЫ В НИХ:
${JSON.stringify(casesContext || [], null, 2)}

СУЩЕСТВУЮЩИЕ ПОСТАВЩИКИ В БАЗЕ (обращай внимание на excluded_items):
${JSON.stringify(suppliersContext || [], null, 2)}

ТЕКУЩИЙ ВЫБРАННЫЙ ТРЕД (если чат открыт):
${JSON.stringify(existingThreadContext || null, null, 2)}

ПОЖЕЛАНИЕ МЕНЕДЖЕРА ПО ОТВЕТУ:
${userHint || "Нет дополнительных пожеланий"}

ТЕКСТ ПЕРЕПИСКИ ИЗ ЧАТА:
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

      const systemPrompt = `Ты — переговорщик по закупкам (Alibaba / Китай). Перепиши черновик ответа поставщику по команде менеджера.
Учитывай всю историю переписки, не повторяй вопросы, на которые поставщик уже ответил, и не спрашивай про товары из excludedItems.
Верни СТРОГО JSON:
{
  "suggested_reply": "Новый текст ответа на языке поставщика (${supplierLanguage || "en"})",
  "suggested_reply_ru": "Точный перевод нового ответа на русский язык"
}`;

      const userPrompt = `Поставщик: ${supplierName}
Язык поставщика: ${supplierLanguage || "en"}
Товары, которыми поставщик НЕ торгует: ${JSON.stringify(excludedItems || [])}
История переписки:
${JSON.stringify(threadHistory || [], null, 2)}

Текущий черновик ответа:
${currentDraft || ""}

Команда менеджера (что изменить/добавить/убрать):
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
  "product_title": "Название сравниваемого товара",
  "recommendation": "Краткий вывод на русском: у кого выгоднее брать и почему",
  "rows": [
    {
      "supplier_name": "Название поставщика",
      "status": "green | red | rejected",
      "price": "Цена с валютой или 'Не названа'",
      "moq": "MOQ или '—'",
      "lead_time": "Срок или '—'",
      "notes": "Комментарий / нюансы"
    }
  ]
}`;

      const userPrompt = `Товар для сравнения: ${productQuery}
Флажки и предложения по товарам:
${JSON.stringify(flagsContext || [], null, 2)}
Поставщики:
${JSON.stringify(suppliersContext || [], null, 2)}`;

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
      { ok: false, error: err?.message || "Ошибка сервера ИИ" },
      { status: 500 }
    );
  }
}
