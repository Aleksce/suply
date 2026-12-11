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

function cleanAlibabaNoise(raw: string): string {
  const lines = (raw || "").split(/\r?\n/);
  const cleaned: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;

    // Отсекаем строки бокового списка чатов (дата + компания/имя)
    if (
      /\b202\d-\d{1,2}-\d{1,2}\b/.test(t) &&
      /(co\.?|ltd\.?|limited|technology|electronic|trade|industrial|components|equipment)/i.test(t)
    ) {
      continue;
    }

    // Отсекаем служебные элементы интерфейса Alibaba и кнопки
    if (
      /^(view history with|keep chats and transactions|learn more|view notes|complete inquiry|create order|press "enter" to send|send|my alibaba|deliver to:|start selling|feedback now|need translation\?|ai mode|⚡ в supplyflow)$/i.test(
        t
      )
    ) {
      continue;
    }

    // Отсекаем одиночные буквы-аватарки из списка контактов
    if (/^[a-zа-яё0-9]{1,2}$/i.test(t)) {
      continue;
    }

    cleaned.push(t);
  }

  return cleaned.join("\n").slice(-3800);
}

function normalizeName(val: string): string {
  return (val || "")
    .toLowerCase()
    .replace(
      /\b(co\.?|ltd\.?|limited|inc\.?|corp\.?|corporation|company|group|factory|industrial|technology|technologies|trading|trade|electronic|electronics)\b/gi,
      " "
    )
    .replace(/[^a-zа-яё0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeProduct(val: string): string {
  return (val || "")
    .toLowerCase()
    .replace(/\b(tubes|tube)\b/gi, "tube")
    .replace(/\b(rods|rod)\b/gi, "rod")
    .replace(/\b(pieces|piece|pcs|pc)\b/gi, "pcs")
    .replace(/[^a-zа-яё0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNewSegment(cleanedText: string, prevTexts: string[]): string {
  if (!prevTexts.length) return cleanedText.slice(-3800);
  const lastPrev = (prevTexts[prevTexts.length - 1] || "").trim();
  if (!lastPrev) return cleanedText.slice(-3800);

  const anchor = lastPrev.slice(-160);
  const idx = cleanedText.lastIndexOf(anchor);
  if (idx !== -1) {
    const start = Math.max(0, idx - 200);
    return cleanedText.slice(start).slice(-3800);
  }
  return cleanedText.slice(-3800);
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
      supabase
        .from("suppliers")
        .select(
          "id, name, company_name, contact_person, excluded_items, is_verified, searched_items, price_response, supplier_notes, alibaba_url"
        )
        .order("created_at", { ascending: true }),
      supabase
        .from("supplier_threads")
        .select("id, supplier_id, title, supplier_language")
        .order("created_at", { ascending: true }),
      supabase
        .from("thread_messages")
        .select("id, thread_id, sender, original_text, russian_translation")
        .order("created_at", { ascending: true }),
      supabase.from("supplier_product_flags").select("*"),
    ]);

    const cases = casesRes.data || [];
    const allItems = itemsRes.data || [];
    const suppliers = suppsRes.data || [];
    const threads = threadsRes.data || [];
    const allMessages = msgsRes.data || [];
    const productFlags = flagsRes.data || [];

    const cleanedChat = cleanAlibabaNoise(chatText || "");
    if (!cleanedChat.trim()) {
      return NextResponse.json(
        { ok: false, error: "Пустой текст переписки после очистки" },
        { status: 400, headers: corsHeaders }
      );
    }

    const headerNorm = normalizeName(supplierHeader || "");

    const matchedSupplier =
      suppliers.find((s) => {
        const comp = (s.company_name || s.name || "").trim();
        const contact = (s.contact_person || "").trim();
        const compNorm = normalizeName(comp);
        const contactNorm = normalizeName(contact);

        if (headerNorm.length >= 3 && compNorm.length >= 3 && headerNorm.includes(compNorm)) {
          return true;
        }
        if (
          headerNorm.length >= 3 &&
          contactNorm.length >= 3 &&
          headerNorm.includes(contactNorm)
        ) {
          return true;
        }
        return false;
      }) || null;

    // Защита от ситуации, когда в запрос прилетел точный хвост чужого чата
    const sampleSignature = cleanedChat.slice(-240).trim();
    const usedByOtherThread =
      sampleSignature.length >= 40 &&
      allMessages.some((m) => {
        if (!m.original_text || !m.original_text.includes(sampleSignature)) return false;
        const ownerThread = threads.find((t) => t.id === m.thread_id);
        return ownerThread && matchedSupplier && ownerThread.supplier_id !== matchedSupplier.id;
      });

    if (usedByOtherThread) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Обнаружен повтор фрагмента другого диалога — переключитесь на нужный чат в Alibaba и нажмите отправку ещё раз.",
        },
        { status: 409, headers: corsHeaders }
      );
    }

    const existingThread = matchedSupplier
      ? threads.find((t) => t.supplier_id === matchedSupplier.id) || null
      : null;

    const prevSupplierMsgs = existingThread
      ? allMessages
          .filter((m) => m.thread_id === existingThread.id && m.sender === "supplier")
          .map((m) => m.original_text || "")
      : [];

    const textForAi = matchedSupplier
      ? extractNewSegment(cleanedChat, prevSupplierMsgs)
      : cleanedChat.slice(-3800);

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

    const existingFlagsForSup = matchedSupplier
      ? productFlags.filter((f) => f.supplier_id === matchedSupplier.id)
      : [];

    const existingThreadContext = matchedSupplier
      ? {
          supplier_id: matchedSupplier.id,
          supplier_name: matchedSupplier.company_name || matchedSupplier.name,
          existing_flags: existingFlagsForSup.map((f) => ({
            product_name: f.product_name,
            status: f.flag_status,
            price: f.offered_price,
            currency: f.currency,
            moq: f.moq,
            lead_time: f.lead_time,
            notes: f.notes,
          })),
          excluded_items: matchedSupplier.excluded_items || [],
        }
      : null;

    const origin = new URL(req.url).origin;
    const aiRes = await fetch(`${origin}/api/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "analyze_chat",
        supplierHeader: (supplierHeader || "").slice(0, 140),
        chatText: `${
          summaryText ? `СВОДКА:\n${cleanAlibabaNoise(summaryText).slice(0, 900)}\n\n` : ""
        }${textForAi}`,
        userHint:
          "Определи ТОЛЬКО основного поставщика активного диалога и его товары. Не бери товары из других диалогов.",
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

    const finalSupplierName = (
      matchedSupplier?.company_name ||
      matchedSupplier?.name ||
      parsed.supplier_name ||
      supplierHeader ||
      parsed.contact_person ||
      "Поставщик Alibaba"
    ).trim();

    const finalNorm = normalizeName(finalSupplierName);

    let supplierId = matchedSupplier?.id || parsed.matched_supplier_id || null;
    if (!supplierId) {
      const foundByNorm = suppliers.find((s) => {
        const sNorm = normalizeName(s.company_name || s.name || "");
        const cNorm = normalizeName(s.contact_person || "");
        return (
          (sNorm.length >= 3 && sNorm === finalNorm) ||
          (cNorm.length >= 3 && cNorm === finalNorm)
        );
      });
      if (foundByNorm) supplierId = foundByNorm.id;
    }

    if (!supplierId) {
      const { data: createdSup, error: supErr } = await supabase
        .from("suppliers")
        .insert({
          name: finalSupplierName,
          company_name: finalSupplierName,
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
          { ok: false, error: supErr?.message || "Ошибка создания поставщика" },
          { status: 500, headers: corsHeaders }
        );
      }
      supplierId = createdSup.id;
    } else {
      const currentSup = suppliers.find((s) => s.id === supplierId);
      const mergedExcluded = Array.from(
        new Set([...(currentSup?.excluded_items || []), ...rejectedNames])
      );
      const prevGreen = (currentSup?.searched_items || "")
        .split(",")
        .map((x: string) => x.trim())
        .filter(Boolean);
      const mergedGreen = Array.from(new Set([...prevGreen, ...greenNames]));

      const mergedNotes = [currentSup?.supplier_notes, parsed.incoming_summary_ru]
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join("\n• ");

      await supabase
        .from("suppliers")
        .update({
          contact_person: parsed.contact_person || currentSup?.contact_person || null,
          alibaba_url: currentSup?.alibaba_url || pageUrl || null,
          searched_items: mergedGreen.join(", ") || currentSup?.searched_items || null,
          excluded_items: mergedExcluded,
          supplier_notes: mergedNotes || currentSup?.supplier_notes || null,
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
          title: finalSupplierName,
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

    if (threadId && textForAi.trim()) {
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

    const supFlags = productFlags.filter((f) => f.supplier_id === supplierId);

    for (const it of itemsList) {
      const pName = (it.product_name || "").trim();
      if (!pName) continue;

      const pKey = normalizeProduct(pName);
      const existingFlag = supFlags.find(
        (f) =>
          f.product_name.toLowerCase() === pName.toLowerCase() ||
          (pKey.length >= 4 && normalizeProduct(f.product_name) === pKey)
      );

      const nextStatus =
        existingFlag?.flag_status === "green" && it.flag_status === "red"
          ? "green"
          : it.flag_status || existingFlag?.flag_status || "red";

      const nextPrice =
        it.offered_price && Number(it.offered_price) > 0
          ? Number(it.offered_price)
          : existingFlag?.offered_price || null;

      const mergedFlagNotes = [existingFlag?.notes, it.notes]
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(" | ");

      const flagPayload = {
        supplier_id: supplierId,
        thread_id: threadId,
        case_id: it.matched_case_id || existingFlag?.case_id || null,
        case_item_id: it.matched_case_item_id || existingFlag?.case_item_id || null,
        product_name: existingFlag?.product_name || pName,
        flag_status: nextStatus,
        offered_price: nextPrice,
        currency: it.currency || existingFlag?.currency || "USD",
        moq: it.moq || existingFlag?.moq || null,
        lead_time: it.lead_time || existingFlag?.lead_time || null,
        notes: mergedFlagNotes || null,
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
        supplierName: finalSupplierName,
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
