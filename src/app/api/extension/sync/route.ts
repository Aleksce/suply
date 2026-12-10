import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

// Выделяем только новую часть переписки, которой ещё нет в сохранённых сообщениях треда
function extractOnlyNewPart(incomingText: string, previousMessages: any[]): string {
  const cleanIncoming = (incomingText || "").trim();
  if (!previousMessages || previousMessages.length === 0) {
    return cleanIncoming.slice(-3800);
  }

  const lastSaved = (previousMessages[previousMessages.length - 1]?.original_text || "").trim();
  if (!lastSaved) {
    return cleanIncoming.slice(-3800);
  }

  // Берём хвост последнего сохранённого сообщения (последние 180 символов) как якорь
  const anchor = lastSaved.slice(-180);
  const anchorPos = cleanIncoming.lastIndexOf(anchor);

  if (anchorPos !== -1) {
    const delta = cleanIncoming.slice(anchorPos + anchor.length).trim();
    if (delta.length > 10) {
      // Оставляем немного контекста перед новыми сообщениями + сами новые сообщения
      const contextStart = Math.max(0, anchorPos - 250);
      return cleanIncoming.slice(contextStart).slice(-3800);
    }
  }

  // Если якорь не совпал (например, интерфейс Alibaba перерисовал блок), берём свежий хвост
  return cleanIncoming.slice(-3800);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { token, supplierHeader, chatText, summaryText, pageUrl } = body;

    const expectedToken = process.env.SYNC_SECRET_TOKEN || "suply_sync_987654";
    if (token !== expectedToken) {
      return NextResponse.json(
        { ok: false, error: "Неверный токен синхронизации" },
        { status: 401, headers: corsHeaders }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const [casesRes, itemsRes, suppsRes, threadsRes, msgsRes, flagsRes] = await Promise.all([
      supabase.from("cases").select("id, case_code, title").eq("is_archived", false),
      supabase.from("case_items").select("id, case_id, name, quantity, target_price, currency"),
      supabase.from("suppliers").select("id, name, company_name, contact_person, excluded_items, is_verified, searched_items"),
      supabase.from("supplier_threads").select("id, supplier_id, title, supplier_language"),
      supabase.from("thread_messages").select("id, thread_id, sender, original_text, russian_translation").order("created_at", { ascending: true }),
      supabase.from("supplier_product_flags").select("*"),
    ]);

    const cases = casesRes.data || [];
    const allItems = itemsRes.data || [];
    const suppliers = suppsRes.data || [];
    const threads = threadsRes.data || [];
    const allMessages = msgsRes.data || [];
    const productFlags = flagsRes.data || [];

    // Предварительно ищем поставщика по заголовку вкладки, чтобы достать его прошлую переписку
    const headerClean = (supplierHeader || "").trim().toLowerCase();
    const preMatchedSupplier = headerClean
      ? suppliers.find((s) => {
          const sName = (s.company_name || s.name || "").trim().toLowerCase();
          const cPerson = (s.contact_person || "").trim().toLowerCase();
          return (
            (sName.length >= 2 && headerClean.includes(sName)) ||
            (cPerson.length >= 2 && headerClean.includes(cPerson))
          );
        })
      : null;

    const existingThread = preMatchedSupplier
      ? threads.find((t) => t.supplier_id === preMatchedSupplier.id) || null
      : null;

    const existingMsgs = existingThread
      ? allMessages.filter((m) => m.thread_id === existingThread.id && m.sender === "supplier")
      : [];

    const textForAi = extractOnlyNewPart(chatText || "", existingMsgs);

    // Компактный контекст кейсов и поставщиков (экономит тысячи токенов против ошибки 413)
    const casesContext = cases.slice(0, 15).map((c) => ({
      id: c.id,
      code: c.case_code,
      title: c.title,
      items: allItems
        .filter((it) => it.case_id === c.id)
        .map((it) => ({
          id: it.id,
          name: it.name,
          qty: it.quantity,
        })),
    }));

    const suppliersContext = suppliers.slice(0, 30).map((s) => ({
      id: s.id,
      name: s.company_name || s.name,
      contact: s.contact_person,
      excluded: s.excluded_items || [],
    }));

    const existingThreadContext = existingThread
      ? {
          supplier_id: existingThread.supplier_id,
          supplier_name: preMatchedSupplier?.company_name || preMatchedSupplier?.name,
          excluded_items: preMatchedSupplier?.excluded_items || [],
          last_summary: existingMsgs[existingMsgs.length - 1]?.russian_translation || "",
        }
      : null;

    const origin = new URL(req.url).origin;
    const aiRes = await fetch(`${origin}/api/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "analyze_chat",
        supplierHeader: (supplierHeader || "").slice(0, 150),
        chatText: `${summaryText ? `СВОДКА ALIBABA:\n${summaryText.slice(0, 1200)}\n\n` : ""}${textForAi}`,
        userHint: "",
        casesContext,
        suppliersContext,
        existingThreadContext,
      }),
    });

    const aiData = await aiRes.json();
    if (!aiData.ok) {
      return NextResponse.json(
        { ok: false, error: aiData.error || "Ошибка ИИ" },
        { status: 500, headers: corsHeaders }
      );
    }

    const parsed = aiData.result;
    const itemsList = Array.isArray(parsed.items) ? parsed.items : [];
    const hasGreen = itemsList.some((it: any) => it.flag_status === "green");
    const rejectedNames = itemsList
      .filter((it: any) => it.flag_status === "rejected")
      .map((it: any) => it.product_name);
    const greenNames = itemsList
      .filter((it: any) => it.flag_status === "green")
      .map((it: any) => it.product_name);

    const detectedCompany = (
      parsed.supplier_name ||
      supplierHeader ||
      parsed.contact_person ||
      `Поставщик ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`
    ).trim();

    let supplierId = parsed.matched_supplier_id || preMatchedSupplier?.id || null;
    if (!supplierId) {
      const byExactName = suppliers.find(
        (s) =>
          (s.company_name || s.name || "").trim().toLowerCase() ===
          detectedCompany.toLowerCase()
      );
      if (byExactName) supplierId = byExactName.id;
    }

    if (!supplierId) {
      const { data: createdSup, error: supErr } = await supabase
        .from("suppliers")
        .insert({
          name: detectedCompany,
          company_name: detectedCompany,
          contact_person: parsed.contact_person || null,
          alibaba_url: pageUrl || null,
          searched_items: greenNames.join(", ") || null,
          excluded_items: rejectedNames,
          is_verified: hasGreen,
          verification_status: hasGreen
            ? "Подтверждён (есть товар)"
            : "Черновик (ждём ответ)",
        })
        .select()
        .single();

      if (supErr || !createdSup) {
        return NextResponse.json(
          { ok: false, error: supErr?.message || "Не удалось создать поставщика" },
          { status: 500, headers: corsHeaders }
        );
      }
      supplierId = createdSup.id;
    } else {
      const currentSup = suppliers.find((s) => s.id === supplierId);
      const mergedExcluded = Array.from(
        new Set([...(currentSup?.excluded_items || []), ...rejectedNames])
      );
      const existingGreen = (currentSup?.searched_items || "")
        .split(",")
        .map((x: string) => x.trim())
        .filter(Boolean);
      const mergedGreen = Array.from(new Set([...existingGreen, ...greenNames]));

      await supabase
        .from("suppliers")
        .update({
          contact_person: parsed.contact_person || currentSup?.contact_person || null,
          searched_items: mergedGreen.join(", ") || currentSup?.searched_items || null,
          excluded_items: mergedExcluded,
          is_verified: hasGreen ? true : currentSup?.is_verified || false,
          verification_status:
            hasGreen || currentSup?.is_verified
              ? "Подтверждён (есть товар)"
              : "Черновик (ждём ответ)",
        })
        .eq("id", supplierId);
    }

    let threadId = threads.find((t) => t.supplier_id === supplierId)?.id || null;
    if (!threadId) {
      const { data: createdThread } = await supabase
        .from("supplier_threads")
        .insert({
          supplier_id: supplierId,
          title: detectedCompany,
          supplier_language: parsed.supplier_language || "en",
          last_summary: parsed.incoming_summary_ru || "",
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();
      threadId = createdThread?.id;
    } else {
      await supabase
        .from("supplier_threads")
        .update({
          supplier_language: parsed.supplier_language || "en",
          last_summary: parsed.incoming_summary_ru || "",
          updated_at: new Date().toISOString(),
        })
        .eq("id", threadId);
    }

    if (threadId) {
      await supabase.from("thread_messages").insert({
        thread_id: threadId,
        sender: "supplier",
        original_text: textForAi,
        russian_translation: parsed.incoming_summary_ru || "",
        suggested_reply: parsed.suggested_reply || "",
        suggested_reply_ru: parsed.suggested_reply_ru || "",
        is_reply_confirmed: false,
      });
    }

    for (const it of itemsList) {
      const pName = (it.product_name || "").trim();
      if (!pName) continue;

      const existingFlag = productFlags.find(
        (f) =>
          f.supplier_id === supplierId &&
          f.product_name.toLowerCase() === pName.toLowerCase()
      );

      const flagPayload = {
        supplier_id: supplierId,
        thread_id: threadId,
        case_id:
          it.flag_status === "green"
            ? it.matched_case_id || existingFlag?.case_id || null
            : null,
        case_item_id:
          it.flag_status === "green"
            ? it.matched_case_item_id || existingFlag?.case_item_id || null
            : null,
        product_name: pName,
        flag_status: it.flag_status || "red",
        offered_price:
          it.offered_price && Number(it.offered_price) > 0
            ? Number(it.offered_price)
            : existingFlag?.offered_price || null,
        currency: it.currency || existingFlag?.currency || "USD",
        moq: it.moq || existingFlag?.moq || null,
        lead_time: it.lead_time || existingFlag?.lead_time || null,
        notes: it.notes || existingFlag?.notes || null,
        updated_at: new Date().toISOString(),
      };

      if (existingFlag) {
        await supabase
          .from("supplier_product_flags")
          .update(flagPayload)
          .eq("id", existingFlag.id);
      } else {
        await supabase.from("supplier_product_flags").insert(flagPayload);
      }
    }

    return NextResponse.json(
      {
        ok: true,
        supplierName: detectedCompany,
        summary: parsed.incoming_summary_ru,
        itemsCount: itemsList.length,
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Ошибка синхронизации" },
      { status: 500, headers: corsHeaders }
    );
  }
}
