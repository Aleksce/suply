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

function normalizeSupplierName(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/\b(co\.?|ltd\.?|limited|inc\.?|corp\.?|corporation|company|group|factory|industrial|technology|technologies|trading|trade)\b/gi, " ")
    .replace(/[^a-zа-яё0-9]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeProductKey(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/\b(tubes|tube)\b/gi, "tube")
    .replace(/\b(rods|rod)\b/gi, "rod")
    .replace(/\b(pieces|piece|pcs|pc)\b/gi, "pcs")
    .replace(/[^a-zа-яё0-9]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function extractOnlyNewPart(incomingText: string, previousMessages: any[]): string {
  const cleanIncoming = (incomingText || "").trim();
  if (!previousMessages || previousMessages.length === 0) {
    return cleanIncoming.slice(-3800);
  }

  const lastSaved = (previousMessages[previousMessages.length - 1]?.original_text || "").trim();
  if (!lastSaved) {
    return cleanIncoming.slice(-3800);
  }

  const anchor = lastSaved.slice(-180);
  const anchorPos = cleanIncoming.lastIndexOf(anchor);

  if (anchorPos !== -1) {
    const delta = cleanIncoming.slice(anchorPos + anchor.length).trim();
    if (delta.length > 10) {
      const contextStart = Math.max(0, anchorPos - 250);
      return cleanIncoming.slice(contextStart).slice(-3800);
    }
  }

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
      supabase
        .from("suppliers")
        .select("id, name, company_name, contact_person, excluded_items, is_verified, searched_items, price_response, supplier_notes, alibaba_url")
        .order("created_at", { ascending: true }),
      supabase.from("supplier_threads").select("id, supplier_id, title, supplier_language").order("created_at", { ascending: true }),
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

    const headerClean = (supplierHeader || "").trim().toLowerCase();
    const headerNorm = normalizeSupplierName(supplierHeader || "");

    const preMatchedSupplier =
      suppliers.find((s) => {
        const rawName = (s.company_name || s.name || "").trim();
        const rawLower = rawName.toLowerCase();
        const rawNorm = normalizeSupplierName(rawName);
        const contactLower = (s.contact_person || "").trim().toLowerCase();

        if (rawLower.length >= 3 && headerClean.includes(rawLower)) return true;
        if (contactLower.length >= 3 && headerClean.includes(contactLower)) return true;
        if (rawNorm.length >= 4 && headerNorm.includes(rawNorm)) return true;
        return false;
      }) || null;

    const existingThread = preMatchedSupplier
      ? threads.find((t) => t.supplier_id === preMatchedSupplier.id) || null
      : null;

    const existingMsgs = existingThread
      ? allMessages.filter((m) => m.thread_id === existingThread.id && m.sender === "supplier")
      : [];

    const textForAi = extractOnlyNewPart(chatText || "", existingMsgs);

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

    // Передаём ИИ уже известные данные и флажки этого поставщика, чтобы он понимал, что уже есть, а что новое
    const existingSupplierFlags = preMatchedSupplier
      ? productFlags.filter((f) => f.supplier_id === preMatchedSupplier.id)
      : [];

    const existingThreadContext = preMatchedSupplier
      ? {
          supplier_id: preMatchedSupplier.id,
          supplier_name: preMatchedSupplier.company_name || preMatchedSupplier.name,
          existing_items_and_prices: existingSupplierFlags.map((f) => ({
            product_name: f.product_name,
            status: f.flag_status,
            price: f.offered_price,
            currency: f.currency,
            moq: f.moq,
            lead_time: f.lead_time,
            notes: f.notes,
          })),
          excluded_items: preMatchedSupplier.excluded_items || [],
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
      preMatchedSupplier?.company_name ||
      preMatchedSupplier?.name ||
      parsed.supplier_name ||
      supplierHeader ||
      parsed.contact_person ||
      `Поставщик ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`
    ).trim();

    const detectedNorm = normalizeSupplierName(detectedCompany);

    // Ищем существующего поставщика по ID, точному имени или нормализованному имени
    let supplierId = parsed.matched_supplier_id || preMatchedSupplier?.id || null;
    if (!supplierId) {
      const matchedExisting = suppliers.find((s) => {
        const sRaw = (s.company_name || s.name || "").trim();
        if (sRaw.toLowerCase() === detectedCompany.toLowerCase()) return true;
        const sNorm = normalizeSupplierName(sRaw);
        return sNorm.length >= 4 && sNorm === detectedNorm;
      });
      if (matchedExisting) supplierId = matchedExisting.id;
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

    // Дополняем и обновляем флажки поставщика без дублей по нормализованному названию товара
    const currentSupplierFlags = productFlags.filter((f) => f.supplier_id === supplierId);

    for (const it of itemsList) {
      const pName = (it.product_name || "").trim();
      if (!pName) continue;

      const pKey = normalizeProductKey(pName);
      const existingFlag = currentSupplierFlags.find(
        (f) =>
          f.product_name.toLowerCase() === pName.toLowerCase() ||
          (pKey.length >= 4 && normalizeProductKey(f.product_name) === pKey)
      );

      // Не понижаем "green" на "red", если товар уже подтверждён ранее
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
