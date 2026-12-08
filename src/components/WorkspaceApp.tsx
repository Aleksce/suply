"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

interface WorkspaceAppProps {
  initialUser: { id: string; email?: string };
  initialProfile: { id: string; full_name?: string; role?: string } | null;
}

const ITEM_STATUSES = [
  "Не приступал",
  "В работе",
  "Ожидание",
  "Есть цена",
  "Готово",
] as const;

interface DraftItem {
  name: string;
  description: string;
  quantity: string;
  target_price: string;
  currency: string;
  photo_url: string;
}

const emptyDraftItem = (): DraftItem => ({
  name: "",
  description: "",
  quantity: "1",
  target_price: "",
  currency: "USD",
  photo_url: "",
});

export default function WorkspaceApp({ initialUser, initialProfile }: WorkspaceAppProps) {
  const router = useRouter();
  const supabase = createClient();

  const [profile, setProfile] = useState(initialProfile);
  const [section, setSection] = useState<"ai_chats" | "cases" | "suppliers" | "tasks">("ai_chats");

  const [cases, setCases] = useState<any[]>([]);
  const [allItems, setAllItems] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);

  // ИИ-чаты и умные флажки
  const [threads, setThreads] = useState<any[]>([]);
  const [threadMessages, setThreadMessages] = useState<any[]>([]);
  const [productFlags, setProductFlags] = useState<any[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [appendToSelectedThread, setAppendToSelectedThread] = useState(false);

  const [pasteChatText, setPasteChatText] = useState("");
  const [pasteUserHint, setPasteUserHint] = useState("");
  const [aiProcessing, setAiProcessing] = useState(false);
  const [aiWarningBanner, setAiWarningBanner] = useState<string | null>(null);

  const [refineInstruction, setRefineInstruction] = useState("");
  const [refiningReply, setRefiningReply] = useState(false);
  const [copiedToast, setCopiedToast] = useState("");

  // Сравнение цен по товару
  const [compareQuery, setCompareQuery] = useState("");
  const [comparingPrices, setComparingPrices] = useState(false);
  const [compareResult, setCompareResult] = useState<any | null>(null);

  // Генерация кейса из ТЗ клиента с помощью ИИ
  const [tzModalOpen, setTzModalOpen] = useState(false);
  const [tzClientName, setTzClientName] = useState("");
  const [tzText, setTzText] = useState("");
  const [tzPhotoUrl, setTzPhotoUrl] = useState("");
  const [parsingTz, setParsingTz] = useState(false);

  // Финальный отчёт для клиента по кейсу
  const [buildingClientReport, setBuildingClientReport] = useState(false);
  const [clientReport, setClientReport] = useState<any | null>(null);

  // Кейсы и товары
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [itemStatusFilter] = useState<string>("ALL");

  const [showCreateCase, setShowCreateCase] = useState(false);
  const [creatingCase, setCreatingCase] = useState(false);
  const [caseForm, setCaseForm] = useState({
    title: "",
    client_name: "",
    priority: "Средний",
    deadline: "",
    description: "",
  });
  const [draftItems, setDraftItems] = useState<DraftItem[]>([emptyDraftItem()]);

  const [editCaseOpen, setEditCaseOpen] = useState(false);
  const [editCaseForm, setEditCaseForm] = useState({
    title: "",
    client_name: "",
    status: "В работе",
    priority: "Средний",
    deadline: "",
    description: "",
    manager_notes: "",
  });

  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItemForm, setNewItemForm] = useState<DraftItem>(emptyDraftItem());

  const [itemEditForm, setItemEditForm] = useState({
    name: "",
    description: "",
    quantity: "1",
    target_price: "",
    currency: "USD",
    photo_url: "",
    work_status: "Не приступал",
    supplier_notes: "",
    quotes_notes: "",
    chat_notes: "",
  });
  const [itemSavedToast, setItemSavedToast] = useState("");

  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [deletingSupplierId, setDeletingSupplierId] = useState<string | null>(null);
  const [supplierForm, setSupplierForm] = useState({
    company_name: "",
    country: "Китай",
    city: "",
    contact_person: "",
    email: "",
    wechat: "",
    whatsapp: "",
    alibaba_url: "",
    url_1688: "",
    searched_items: "",
    price_response: "",
    supplier_notes: "",
    verification_status: "В работе",
  });

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskCaseId, setNewTaskCaseId] = useState("");
  const [newTaskDeadline, setNewTaskDeadline] = useState("");
  const [newTaskNote, setNewTaskNote] = useState("");

  const loadData = useCallback(async () => {
    const [
      profRes,
      casesRes,
      itemsRes,
      suppsRes,
      tasksRes,
      threadsRes,
      msgsRes,
      flagsRes,
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", initialUser.id).single(),
      supabase
        .from("cases")
        .select("*")
        .eq("is_archived", false)
        .order("created_at", { ascending: false }),
      supabase.from("case_items").select("*").order("sort_order", { ascending: true }),
      supabase.from("suppliers").select("*").order("created_at", { ascending: false }),
      supabase
        .from("tasks")
        .select("*, cases(case_code, title)")
        .order("created_at", { ascending: false }),
      supabase
        .from("supplier_threads")
        .select("*, suppliers(*)")
        .order("updated_at", { ascending: false }),
      supabase
        .from("thread_messages")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("supplier_product_flags")
        .select("*, cases(case_code, title)")
        .order("updated_at", { ascending: false }),
    ]);

    if (profRes.data) setProfile(profRes.data);
    setCases(casesRes.data || []);
    setAllItems(itemsRes.data || []);
    setSuppliers(suppsRes.data || []);
    setTasks(tasksRes.data || []);
    setThreads(threadsRes.data || []);
    setThreadMessages(msgsRes.data || []);
    setProductFlags(flagsRes.data || []);
  }, [initialUser.id, supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  const activeThreadMessages = useMemo(
    () => threadMessages.filter((m) => m.thread_id === selectedThreadId),
    [threadMessages, selectedThreadId]
  );

  const latestMessageWithDraft = useMemo(() => {
    for (let i = activeThreadMessages.length - 1; i >= 0; i--) {
      if (activeThreadMessages[i].suggested_reply) return activeThreadMessages[i];
    }
    return null;
  }, [activeThreadMessages]);

  async function handleOneClickPasteAndAnalyze() {
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || !clipText.trim()) {
        alert("Буфер обмена пуст. Сначала скопируйте переписку в Alibaba.");
        return;
      }
      setPasteChatText(clipText);
      await runAiChatAnalysis(clipText, pasteUserHint);
    } catch {
      alert(
        "Браузер не дал доступ к буферу автоматически — вставьте текст в поле ниже и нажмите «Разобрать с ИИ»."
      );
    }
  }

  async function runAiChatAnalysis(rawText: string, hintText: string) {
    if (!rawText.trim()) return;
    setAiProcessing(true);
    setAiWarningBanner(null);

    const casesContext = cases.map((c) => ({
      id: c.id,
      case_code: c.case_code,
      title: c.title,
      client_name: c.client_name,
      items: allItems
        .filter((it) => it.case_id === c.id)
        .map((it) => ({
          id: it.id,
          name: it.name,
          quantity: it.quantity,
          target_price: it.target_price,
          currency: it.currency,
        })),
    }));

    const suppliersContext = suppliers.map((s) => ({
      id: s.id,
      name: s.company_name || s.name,
      contact_person: s.contact_person,
      is_verified: s.is_verified,
      searched_items: s.searched_items,
      excluded_items: s.excluded_items || [],
    }));

    const existingThreadContext =
      appendToSelectedThread && activeThread
        ? {
            thread_id: activeThread.id,
            supplier_id: activeThread.supplier_id,
            supplier_name:
              activeThread.suppliers?.company_name || activeThread.suppliers?.name,
            excluded_items: activeThread.suppliers?.excluded_items || [],
            recent_messages: activeThreadMessages.slice(-6),
          }
        : null;

    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "analyze_chat",
          chatText: rawText,
          userHint: hintText,
          casesContext,
          suppliersContext,
          existingThreadContext,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setAiProcessing(false);
        alert("Ошибка ИИ: " + (data.error || "неизвестная ошибка"));
        return;
      }

      const parsed = data.result;
      if (parsed.warning) {
        setAiWarningBanner(parsed.warning);
      }

      const itemsList = Array.isArray(parsed.items) ? parsed.items : [];
      const hasGreen = itemsList.some((it: any) => it.flag_status === "green");
      const rejectedNames = itemsList
        .filter((it: any) => it.flag_status === "rejected")
        .map((it: any) => it.product_name);
      const greenNames = itemsList
        .filter((it: any) => it.flag_status === "green")
        .map((it: any) => it.product_name);

      let supplierId =
        parsed.matched_supplier_id ||
        (appendToSelectedThread && activeThread ? activeThread.supplier_id : null);

      const cleanSupplierName = (
        parsed.supplier_name ||
        parsed.contact_person ||
        `Поставщик ${new Date().toLocaleTimeString("ru-RU", {
          hour: "2-digit",
          minute: "2-digit",
        })}`
      ).trim();

      if (!supplierId && cleanSupplierName) {
        const existingByName = suppliers.find(
          (s) =>
            (s.company_name || s.name || "").trim().toLowerCase() ===
            cleanSupplierName.toLowerCase()
        );
        if (existingByName) supplierId = existingByName.id;
      }

      if (!supplierId) {
        const { data: createdSup, error: supErr } = await supabase
          .from("suppliers")
          .insert({
            name: cleanSupplierName,
            company_name: cleanSupplierName,
            contact_person: parsed.contact_person || null,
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
          setAiProcessing(false);
          alert("Ошибка сохранения поставщика: " + (supErr?.message || ""));
          return;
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
            name: currentSup?.company_name || currentSup?.name || cleanSupplierName,
            company_name: currentSup?.company_name || currentSup?.name || cleanSupplierName,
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
            title: cleanSupplierName,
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
          original_text: rawText.trim(),
          russian_translation: parsed.incoming_summary_ru || "",
          suggested_reply: parsed.suggested_reply || "",
          suggested_reply_ru: parsed.suggested_reply_ru || "",
          is_reply_confirmed: false,
        });
        setSelectedThreadId(threadId);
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

      setPasteChatText("");
      setPasteUserHint("");
      setAppendToSelectedThread(false);
      await loadData();
    } catch (err: any) {
      alert("Ошибка обработки: " + (err?.message || String(err)));
    } finally {
      setAiProcessing(false);
    }
  }

  async function handleTzFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/")) {
      const url = await uploadPhotoToStorage(file, "tz");
      if (url) setTzPhotoUrl(url);
      return;
    }
    const text = await file.text();
    if (text.trim()) {
      setTzText((prev) => (prev ? `${prev}\n\n${text.trim()}` : text.trim()));
    }
  }

  async function handleCreateCaseFromTz(e: React.FormEvent) {
    e.preventDefault();
    if (!tzText.trim()) return;
    setParsingTz(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "parse_tz_to_case",
          tzText: tzText.trim(),
          clientName: tzClientName.trim(),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        alert("Ошибка разбора ТЗ: " + (data.error || ""));
        return;
      }

      const p = data.result;
      const itemsArr =
        Array.isArray(p.items) && p.items.length > 0
          ? p.items
          : [
              {
                name: p.title || "Товар из ТЗ",
                description: tzText.trim(),
                quantity: 1,
                target_price: 0,
                currency: "USD",
              },
            ];

      const { data: createdCase, error: caseErr } = await supabase
        .from("cases")
        .insert({
          title: (p.title || "Кейс из ТЗ клиента").trim(),
          client_name: (p.client_name || tzClientName || "Покупатель").trim(),
          product_category: itemsArr[0].name,
          required_quantity: Number(itemsArr[0].quantity || 1),
          target_price: Number(itemsArr[0].target_price || 0),
          currency: itemsArr[0].currency || "USD",
          status: "В работе",
          priority: p.priority || "Средний",
          description: p.description || tzText.trim(),
          manager_notes: p.search_advice || null,
          created_by: initialUser.id,
        })
        .select()
        .single();

      if (caseErr || !createdCase) {
        alert("Ошибка создания кейса: " + (caseErr?.message || ""));
        return;
      }

      await supabase.from("case_items").insert(
        itemsArr.map((it: any, idx: number) => ({
          case_id: createdCase.id,
          name: it.name,
          description: it.description || null,
          quantity: Number(it.quantity || 1),
          target_price: Number(it.target_price || 0),
          currency: it.currency || "USD",
          photo_url: idx === 0 && tzPhotoUrl ? tzPhotoUrl : null,
          work_status: "Не приступал",
          sort_order: idx,
        }))
      );

      setTzText("");
      setTzPhotoUrl("");
      setTzModalOpen(false);
      setSection("cases");
      setSelectedCaseId(createdCase.id);
      setClientReport(null);
      await loadData();
    } finally {
      setParsingTz(false);
    }
  }

  // Строгая фильтрация только по товарам и поставщикам активного кейса
  async function handleBuildClientReport() {
    if (!activeCase) return;
    setBuildingClientReport(true);
    try {
      const caseItemIds = new Set(activeCaseItems.map((it) => it.id));
      const caseItemNames = activeCaseItems
        .map((it) => (it.name || "").toLowerCase().trim())
        .filter(Boolean);

      const relevantFlags = productFlags.filter((f) => {
        if (f.case_id === activeCase.id) return true;
        if (f.case_item_id && caseItemIds.has(f.case_item_id)) return true;
        const flagName = (f.product_name || "").toLowerCase().trim();
        return caseItemNames.some(
          (itemName) =>
            itemName.length >= 2 &&
            (flagName.includes(itemName) || itemName.includes(flagName))
        );
      });

      const relevantSupplierIds = new Set(
        relevantFlags.map((f) => f.supplier_id).filter(Boolean)
      );

      const relevantSuppliers = suppliers
        .filter((s) => relevantSupplierIds.has(s.id))
        .map((s) => ({
          id: s.id,
          name: s.company_name || s.name,
          excluded_items: s.excluded_items || [],
          price_response: s.price_response,
          supplier_notes: s.supplier_notes,
        }));

      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "build_client_report",
          caseInfo: activeCase,
          itemsInfo: activeCaseItems,
          flagsInfo: relevantFlags,
          suppliersInfo: relevantSuppliers,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        alert("Ошибка формирования отчёта: " + (data.error || ""));
        return;
      }
      setClientReport(data.result);
    } finally {
      setBuildingClientReport(false);
    }
  }

  async function handleCopyClientReport() {
    if (!clientReport || !activeCase) return;
    const rowsText = (clientReport.rows || [])
      .map(
        (r: any, idx: number) =>
          `${idx + 1}. ${r.item_name} | Поставщик: ${r.supplier_name} (${r.status_label})\n   Цена: ${r.price_info} | MOQ: ${r.moq} | Сроки/условия: ${r.lead_time}\n   Плюсы/минусы: ${r.pros_cons}\n   Итог: ${r.verdict}`
      )
      .join("\n\n");

    const fullText = `ОТЧЁТ ПО ПОИСКУ ТОВАРОВ — КЕЙС #${activeCase.case_code}: ${activeCase.title}
Клиент: ${activeCase.client_name}

ИТОГ ДЛЯ КЛИЕНТА:
${clientReport.executive_summary}

ФИКСАЦИЯ ТЗ И НЮАНСЫ:
${clientReport.tz_check}

СРАВНЕНИЕ ПОСТАВЩИКОВ И ПРЕДЛОЖЕНИЙ:
${rowsText}

ДАЛЬНЕЙШИЕ ШАГИ:
${clientReport.next_steps}`;

    try {
      await navigator.clipboard.writeText(fullText);
      alert("Полный отчёт для клиента скопирован в буфер обмена!");
    } catch {
      alert("Не удалось скопировать автоматически.");
    }
  }

  async function handleRefineDraftReply() {
    if (!activeThread || !latestMessageWithDraft || !refineInstruction.trim()) return;
    setRefiningReply(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refine_reply",
          supplierName:
            activeThread.suppliers?.company_name || activeThread.suppliers?.name,
          supplierLanguage: activeThread.supplier_language || "en",
          excludedItems: activeThread.suppliers?.excluded_items || [],
          threadHistory: activeThreadMessages.slice(-8).map((m) => ({
            sender: m.sender,
            text: m.original_text,
            ru: m.russian_translation,
          })),
          currentDraft: latestMessageWithDraft.suggested_reply,
          instruction: refineInstruction.trim(),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        alert("Ошибка ИИ: " + (data.error || ""));
        return;
      }

      await supabase
        .from("thread_messages")
        .update({
          suggested_reply: data.result.suggested_reply,
          suggested_reply_ru: data.result.suggested_reply_ru,
          is_reply_confirmed: false,
        })
        .eq("id", latestMessageWithDraft.id);

      setRefineInstruction("");
      await loadData();
    } finally {
      setRefiningReply(false);
    }
  }

  async function handleConfirmAndCopyReply(msg: any) {
    if (!msg?.suggested_reply || !activeThread) return;
    try {
      await navigator.clipboard.writeText(msg.suggested_reply);
    } catch {}

    await supabase
      .from("thread_messages")
      .update({ is_reply_confirmed: true })
      .eq("id", msg.id);

    await supabase.from("thread_messages").insert({
      thread_id: activeThread.id,
      sender: "me",
      original_text: msg.suggested_reply,
      russian_translation: msg.suggested_reply_ru || "",
      is_reply_confirmed: true,
    });

    setCopiedToast("Ответ подтверждён, сохранён в историю и скопирован в буфер!");
    setTimeout(() => setCopiedToast(""), 4500);
    await loadData();
  }

  async function handleComparePrices() {
    if (!compareQuery.trim()) return;
    setComparingPrices(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "compare_product",
          productQuery: compareQuery.trim(),
          flagsContext: productFlags,
          suppliersContext: suppliers.map((s) => ({
            id: s.id,
            name: s.company_name || s.name,
            excluded_items: s.excluded_items || [],
            price_response: s.price_response,
            searched_items: s.searched_items,
          })),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        alert("Ошибка сравнения: " + (data.error || ""));
        return;
      }
      setCompareResult(data.result);
    } finally {
      setComparingPrices(false);
    }
  }

  async function handleDeleteSupplier(supplier: any) {
    const label = supplier.company_name || supplier.name || "этого поставщика";
    if (!window.confirm(`Удалить поставщика «${label}» и его переписки?`)) return;

    setDeletingSupplierId(supplier.id);
    try {
      const { error } = await supabase.from("suppliers").delete().eq("id", supplier.id);
      if (error) {
        alert("Ошибка удаления поставщика: " + error.message);
        return;
      }
      if (activeThread?.supplier_id === supplier.id) {
        setSelectedThreadId(null);
      }
      if (editingSupplierId === supplier.id) {
        setEditingSupplierId(null);
        setSupplierModalOpen(false);
      }
      await loadData();
    } finally {
      setDeletingSupplierId(null);
    }
  }

  const activeCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) || null,
    [cases, selectedCaseId]
  );

  const activeCaseItems = useMemo(
    () => allItems.filter((it) => it.case_id === selectedCaseId),
    [allItems, selectedCaseId]
  );

  const activeItem = useMemo(
    () => activeCaseItems.find((it) => it.id === selectedItemId) || null,
    [activeCaseItems, selectedItemId]
  );

  useEffect(() => {
    if (activeItem) {
      setItemEditForm({
        name: activeItem.name || "",
        description: activeItem.description || "",
        quantity: String(activeItem.quantity ?? 1),
        target_price: activeItem.target_price ? String(activeItem.target_price) : "",
        currency: activeItem.currency || "USD",
        photo_url: activeItem.photo_url || "",
        work_status: activeItem.work_status || "Не приступал",
        supplier_notes: activeItem.supplier_notes || "",
        quotes_notes: activeItem.quotes_notes || "",
        chat_notes: activeItem.chat_notes || "",
      });
      setItemSavedToast("");
    }
  }, [activeItem]);

  useEffect(() => {
    if (activeCase) {
      setEditCaseForm({
        title: activeCase.title || "",
        client_name: activeCase.client_name || "",
        status: activeCase.status || "В работе",
        priority: activeCase.priority || "Средний",
        deadline: activeCase.deadline || "",
        description: activeCase.description || "",
        manager_notes: activeCase.manager_notes || "",
      });
    }
  }, [activeCase]);

  async function uploadPhotoToStorage(file: File, folder = "items"): Promise<string | null> {
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const { error } = await supabase.storage.from("supplyflow-files").upload(path, file, {
      upsert: true,
    });
    if (error) {
      alert("Ошибка загрузки файла: " + error.message);
      return null;
    }
    const { data } = supabase.storage.from("supplyflow-files").getPublicUrl(path);
    return data.publicUrl;
  }

  async function handleDraftPhotoChange(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadPhotoToStorage(file, "drafts");
    if (url) {
      setDraftItems((prev) =>
        prev.map((item, idx) => (idx === index ? { ...item, photo_url: url } : item))
      );
    }
  }

  async function handleCreateCaseSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validItems = draftItems.filter((it) => it.name.trim().length > 0);
    if (!caseForm.title.trim() || !caseForm.client_name.trim()) {
      alert("Укажите название кейса и имя покупателя");
      return;
    }
    if (validItems.length === 0) {
      alert("Добавьте хотя бы один товар с названием");
      return;
    }

    setCreatingCase(true);
    const firstQty = Number(validItems[0].quantity || 0);
    const firstPrice = Number(validItems[0].target_price || 0);

    const { data: createdCase, error: caseError } = await supabase
      .from("cases")
      .insert({
        title: caseForm.title.trim(),
        client_name: caseForm.client_name.trim(),
        product_category: validItems[0].name.trim(),
        required_quantity: firstQty,
        target_price: firstPrice,
        currency: validItems[0].currency || "USD",
        status: "Новый",
        priority: caseForm.priority,
        deadline: caseForm.deadline || null,
        description: caseForm.description.trim() || null,
        created_by: initialUser.id,
      })
      .select()
      .single();

    if (caseError || !createdCase) {
      setCreatingCase(false);
      alert("Ошибка создания кейса: " + (caseError?.message || ""));
      return;
    }

    const itemsPayload = validItems.map((it, idx) => ({
      case_id: createdCase.id,
      name: it.name.trim(),
      description: it.description.trim() || null,
      quantity: Number(it.quantity || 1),
      target_price: Number(it.target_price || 0),
      currency: it.currency || "USD",
      photo_url: it.photo_url || null,
      work_status: "Не приступал",
      sort_order: idx,
    }));

    await supabase.from("case_items").insert(itemsPayload);
    setCreatingCase(false);

    setCaseForm({
      title: "",
      client_name: "",
      priority: "Средний",
      deadline: "",
      description: "",
    });
    setDraftItems([emptyDraftItem()]);
    setShowCreateCase(false);
    setSection("cases");
    setSelectedCaseId(createdCase.id);
    setSelectedItemId(null);
    await loadData();
  }

  async function handleSaveCaseEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCase) return;
    const { error } = await supabase
      .from("cases")
      .update({
        title: editCaseForm.title.trim(),
        client_name: editCaseForm.client_name.trim(),
        status: editCaseForm.status,
        priority: editCaseForm.priority,
        deadline: editCaseForm.deadline || null,
        description: editCaseForm.description.trim() || null,
        manager_notes: editCaseForm.manager_notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", activeCase.id);

    if (error) return alert("Ошибка сохранения кейса: " + error.message);
    setEditCaseOpen(false);
    await loadData();
  }

  async function handleAddItemToExistingCase(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCase || !newItemForm.name.trim()) return;
    const { error } = await supabase.from("case_items").insert({
      case_id: activeCase.id,
      name: newItemForm.name.trim(),
      description: newItemForm.description.trim() || null,
      quantity: Number(newItemForm.quantity || 1),
      target_price: Number(newItemForm.target_price || 0),
      currency: newItemForm.currency || "USD",
      photo_url: newItemForm.photo_url || null,
      work_status: "Не приступал",
      sort_order: activeCaseItems.length,
    });
    if (error) return alert("Ошибка добавления товара: " + error.message);
    setNewItemForm(emptyDraftItem());
    setAddItemOpen(false);
    await loadData();
  }

  async function handleQuickItemStatus(itemId: string, status: string) {
    await supabase
      .from("case_items")
      .update({ work_status: status, updated_at: new Date().toISOString() })
      .eq("id", itemId);
    await loadData();
  }

  async function handleSaveItemDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem) return;
    const { error } = await supabase
      .from("case_items")
      .update({
        name: itemEditForm.name.trim(),
        description: itemEditForm.description.trim() || null,
        quantity: Number(itemEditForm.quantity || 1),
        target_price: Number(itemEditForm.target_price || 0),
        currency: itemEditForm.currency || "USD",
        photo_url: itemEditForm.photo_url || null,
        work_status: itemEditForm.work_status,
        supplier_notes: itemEditForm.supplier_notes,
        quotes_notes: itemEditForm.quotes_notes,
        chat_notes: itemEditForm.chat_notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", activeItem.id);

    if (error) return alert("Ошибка сохранения товара: " + error.message);
    setItemSavedToast("Сохранено!");
    await loadData();
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierForm.company_name.trim()) return;

    const payload = {
      name: supplierForm.company_name.trim(),
      company_name: supplierForm.company_name.trim(),
      country: supplierForm.country.trim() || "Китай",
      city: supplierForm.city.trim() || null,
      contact_person: supplierForm.contact_person.trim() || null,
      email: supplierForm.email.trim() || null,
      wechat: supplierForm.wechat.trim() || null,
      whatsapp: supplierForm.whatsapp.trim() || null,
      alibaba_url: supplierForm.alibaba_url.trim() || null,
      url_1688: supplierForm.url_1688.trim() || null,
      searched_items: supplierForm.searched_items.trim() || null,
      price_response: supplierForm.price_response.trim() || null,
      supplier_notes: supplierForm.supplier_notes.trim() || null,
      verification_status: supplierForm.verification_status || "В работе",
      is_verified: true,
    };

    const res = editingSupplierId
      ? await supabase.from("suppliers").update(payload).eq("id", editingSupplierId)
      : await supabase.from("suppliers").insert(payload);

    if (res.error) return alert("Ошибка сохранения поставщика: " + res.error.message);

    setSupplierModalOpen(false);
    setEditingSupplierId(null);
    await loadData();
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const fullTitle = newTaskNote.trim()
      ? `${newTaskTitle.trim()} — ${newTaskNote.trim()}`
      : newTaskTitle.trim();

    await supabase.from("tasks").insert({
      title: fullTitle,
      case_id: newTaskCaseId || selectedCaseId || null,
      deadline: newTaskDeadline || null,
      status: "В работе",
      created_by: initialUser.id,
    });
    setNewTaskTitle("");
    setNewTaskNote("");
    setNewTaskDeadline("");
    await loadData();
  }

  async function toggleTaskStatus(task: any) {
    const isDone = task.status === "Готово";
    await supabase
      .from("tasks")
      .update({ status: isDone ? "В работе" : "Готово" })
      .eq("id", task.id);
    await loadData();
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const verifiedSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (!q) return true;
      return `${s.company_name || s.name || ""} ${s.searched_items || ""} ${s.price_response || ""} ${s.supplier_notes || ""} ${(s.excluded_items || []).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [suppliers, searchQuery]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (!q) return true;
      const itemsText = allItems
        .filter((it) => it.case_id === c.id)
        .map((it) => `${it.name} ${it.description || ""}`)
        .join(" ");
      return `${c.title || ""} ${c.client_name || ""} ${c.description || ""} ${itemsText}`
        .toLowerCase()
        .includes(q);
    });
  }, [cases, allItems, searchQuery]);

  const filteredCaseItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCaseItems.filter((it) => {
      const matchesStatus =
        itemStatusFilter === "ALL" || (it.work_status || "Не приступал") === itemStatusFilter;
      const matchesSearch =
        !q ||
        `${it.name || ""} ${it.description || ""} ${it.supplier_notes || ""} ${it.quotes_notes || ""}`
          .toLowerCase()
          .includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [activeCaseItems, itemStatusFilter, searchQuery]);

  return (
    <div className="min-h-screen flex flex-col md:flex-row pb-20 md:pb-0">
      <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-900 text-white p-4 justify-between no-print shrink-0">
        <div className="space-y-5">
          <div className="border-b border-slate-800 pb-3">
            <div className="text-lg font-bold tracking-tight">SupplyFlow AI</div>
            <div className="text-xs text-slate-400 mt-1">
              {profile?.full_name || initialUser.email} •{" "}
              <span className="text-emerald-400 font-semibold">
                {profile?.role === "specialist" ? "Закупщик" : "Менеджер"}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={() => setTzModalOpen(true)}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow transition text-center"
            >
              ✨ Создать кейс из ТЗ (ИИ)
            </button>
            <button
              onClick={() => {
                setDraftItems([emptyDraftItem()]);
                setShowCreateCase(true);
              }}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow transition text-center"
            >
              + Создать кейс вручную
            </button>
          </div>

          <nav className="space-y-1.5">
            {[
              { id: "ai_chats", label: "ИИ-Ассистент и Чаты", count: threads.length },
              { id: "cases", label: "Кейсы и товары", count: cases.length },
              { id: "suppliers", label: "База поставщиков", count: suppliers.length },
              {
                id: "tasks",
                label: "Задачи и пометки",
                count: tasks.filter((t) => t.status !== "Готово").length,
              },
            ].map((nav) => (
              <button
                key={nav.id}
                onClick={() => {
                  setSection(nav.id as any);
                  setSelectedItemId(null);
                  setClientReport(null);
                  if (nav.id !== "cases") setSelectedCaseId(null);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  section === nav.id
                    ? "bg-slate-800 text-white"
                    : "text-slate-300 hover:bg-slate-800/60"
                }`}
              >
                <span>{nav.label}</span>
                <span className="text-xs bg-slate-700 px-2 py-0.5 rounded-full">
                  {nav.count}
                </span>
              </button>
            ))}
          </nav>
        </div>

        <button
          onClick={handleLogout}
          className="text-xs text-slate-400 hover:text-white text-left px-3 py-2"
        >
          Выйти из аккаунта
        </button>
      </aside>

      <header className="md:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between no-print sticky top-0 z-30">
        <span className="font-bold text-base">SupplyFlow AI</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTzModalOpen(true)}
            className="px-2.5 py-1.5 bg-emerald-600 text-white text-xs font-bold rounded-lg"
          >
            ✨ ТЗ
          </button>
          <button
            onClick={() => {
              setDraftItems([emptyDraftItem()]);
              setShowCreateCase(true);
            }}
            className="px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg"
          >
            + Кейс
          </button>
          <button onClick={handleLogout} className="text-xs text-slate-300 px-2 py-1">
            Выход
          </button>
        </div>
      </header>

      <main className="flex-1 p-3 sm:p-5 md:p-6 max-w-6xl w-full mx-auto space-y-4">
        {section === "ai_chats" && (
          <div className="space-y-4">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                    ИИ-Ассистент по чатам Alibaba
                  </h1>
                  <p className="text-xs text-slate-500">
                    Новый поставщик создаётся отдельной карточкой; чтобы дополнить открытый чат — отметьте «Дополнить этот чат»
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => loadData()}
                    className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl"
                  >
                    ↻ Обновить
                  </button>
                  <button
                    onClick={handleOneClickPasteAndAnalyze}
                    disabled={aiProcessing}
                    className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow transition"
                  >
                    {aiProcessing ? "ИИ анализирует чат..." : "⚡ Вставить чат из буфера (1 клик)"}
                  </button>
                </div>
              </div>

              {activeThread && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={appendToSelectedThread}
                    onChange={(e) => setAppendToSelectedThread(e.target.checked)}
                    className="rounded"
                  />
                  Дополнить открытый диалог с «
                  {activeThread.suppliers?.company_name || activeThread.suppliers?.name}»
                </label>
              )}

              {aiWarningBanner && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-950">
                  ⚠️ Память ИИ: {aiWarningBanner}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <textarea
                  rows={3}
                  value={pasteChatText}
                  onChange={(e) => setPasteChatText(e.target.value)}
                  placeholder="Вставьте сюда текст переписки из Alibaba..."
                  className="md:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
                <div className="flex flex-col justify-between gap-2">
                  <input
                    value={pasteUserHint}
                    onChange={(e) => setPasteUserHint(e.target.value)}
                    placeholder="Пожелание ИИ (напр.: сбей цену, без доставки)..."
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                  />
                  <button
                    onClick={() => runAiChatAnalysis(pasteChatText, pasteUserHint)}
                    disabled={aiProcessing || !pasteChatText.trim()}
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold rounded-xl"
                  >
                    {aiProcessing ? "Обрабатываем..." : "Разобрать текст с ИИ"}
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <span className="text-xs font-bold uppercase text-blue-950 shrink-0">
                  Сравнение цен ИИ:
                </span>
                <input
                  value={compareQuery}
                  onChange={(e) => setCompareQuery(e.target.value)}
                  placeholder="Введите товар для сравнения всех поставщиков..."
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm"
                />
                <button
                  onClick={handleComparePrices}
                  disabled={comparingPrices || !compareQuery.trim()}
                  className="px-4 py-2 bg-blue-950 text-white text-xs font-bold rounded-xl shrink-0"
                >
                  {comparingPrices ? "Собираем таблицу..." : "Сравнить всех поставщиков"}
                </button>
              </div>

              {compareResult && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="text-xs bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-emerald-950">
                    <b>Вывод ИИ по «{compareResult.product_title}»:</b> {compareResult.recommendation}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="p-2.5 border">Поставщик</th>
                          <th className="p-2.5 border">Статус</th>
                          <th className="p-2.5 border">Цена</th>
                          <th className="p-2.5 border">MOQ</th>
                          <th className="p-2.5 border">Срок</th>
                          <th className="p-2.5 border">Комментарий</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(compareResult.rows || []).map((r: any, idx: number) => (
                          <tr key={idx} className="bg-white">
                            <td className="p-2.5 border font-bold">{r.supplier_name}</td>
                            <td className="p-2.5 border">
                              {r.status === "green"
                                ? "🟢 Подтверждён"
                                : r.status === "rejected"
                                ? "⛔ Не торгует"
                                : "🔴 Запрошено"}
                            </td>
                            <td className="p-2.5 border font-bold text-blue-900">{r.price}</td>
                            <td className="p-2.5 border">{r.moq}</td>
                            <td className="p-2.5 border">{r.lead_time}</td>
                            <td className="p-2.5 border text-slate-600">{r.notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <div className="text-xs font-bold uppercase text-slate-500">
                    Диалоги с поставщиками ({threads.length})
                  </div>
                  <button
                    onClick={() => {
                      setSelectedThreadId(null);
                      setAppendToSelectedThread(false);
                      setPasteChatText("");
                    }}
                    className="text-xs font-bold text-blue-900 hover:underline"
                  >
                    + Новый диалог
                  </button>
                </div>

                {threads.length === 0 ? (
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 text-xs text-slate-500">
                    Чатов пока нет.
                  </div>
                ) : (
                  threads.map((t) => {
                    const flagsForSup = productFlags.filter(
                      (f) => f.supplier_id === t.supplier_id
                    );
                    const isSelected = t.id === selectedThreadId;
                    const sup = t.suppliers;

                    return (
                      <div
                        key={t.id}
                        onClick={() => setSelectedThreadId(t.id)}
                        className={`p-3.5 rounded-2xl border cursor-pointer transition space-y-2 ${
                          isSelected
                            ? "bg-blue-950 text-white border-blue-950 shadow"
                            : "bg-white text-slate-900 border-slate-200 hover:border-blue-900"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-sm truncate">
                            {sup?.company_name || sup?.name || t.title}
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              sup?.is_verified
                                ? "bg-emerald-500/20 text-emerald-400"
                                : "bg-red-500/20 text-red-400"
                            }`}
                          >
                            {sup?.is_verified ? "В базе" : "Черновик"}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {flagsForSup.map((f) => (
                            <span
                              key={f.id}
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg ${
                                f.flag_status === "green"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : f.flag_status === "rejected"
                                  ? "bg-slate-200 text-slate-600 line-through"
                                  : "bg-red-100 text-red-900"
                              }`}
                            >
                              {f.flag_status === "green"
                                ? "🟢"
                                : f.flag_status === "rejected"
                                ? "⛔"
                                : "🔴"}{" "}
                              {f.product_name}
                              {f.offered_price
                                ? ` (${Number(f.offered_price).toLocaleString("ru-RU")} ${f.currency})`
                                : ""}
                            </span>
                          ))}
                        </div>

                        {t.last_summary && (
                          <div
                            className={`text-xs line-clamp-2 ${
                              isSelected ? "text-slate-300" : "text-slate-500"
                            }`}
                          >
                            {t.last_summary}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="lg:col-span-2">
                {!activeThread ? (
                  <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
                    Выберите диалог слева или вставьте переписку нового поставщика.
                  </div>
                ) : (
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                    <div className="border-b border-slate-100 pb-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base sm:text-lg font-bold text-slate-900">
                            {activeThread.suppliers?.company_name ||
                              activeThread.suppliers?.name}
                          </h2>
                          <div className="text-xs text-slate-500">
                            Язык ответа:{" "}
                            <b>
                              {activeThread.supplier_language === "zh"
                                ? "Китайский"
                                : "Английский"}
                            </b>{" "}
                            • Статус:{" "}
                            <b>
                              {activeThread.suppliers?.is_verified
                                ? "Подтверждён в базе"
                                : "Черновик"}
                            </b>
                          </div>
                        </div>
                        {activeThread.suppliers && (
                          <button
                            onClick={() => handleDeleteSupplier(activeThread.suppliers)}
                            disabled={deletingSupplierId === activeThread.suppliers.id}
                            className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold rounded-xl"
                          >
                            {deletingSupplierId === activeThread.suppliers.id
                              ? "Удаляем..."
                              : "🗑 Удалить поставщика"}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {productFlags
                          .filter((f) => f.supplier_id === activeThread.supplier_id)
                          .map((f) => (
                            <div
                              key={f.id}
                              className={`text-xs px-2.5 py-1 rounded-xl border ${
                                f.flag_status === "green"
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                                  : f.flag_status === "rejected"
                                  ? "bg-slate-100 border-slate-200 text-slate-500 line-through"
                                  : "bg-red-50 border-red-200 text-red-950"
                              }`}
                            >
                              <b>
                                {f.flag_status === "green"
                                  ? "🟢 Подтверждён:"
                                  : f.flag_status === "rejected"
                                  ? "⛔ Не торгует:"
                                  : "🔴 Запрошено:"}
                              </b>{" "}
                              {f.product_name}
                              {f.cases ? ` → Кейс #${f.cases.case_code}` : ""}
                              {f.offered_price
                                ? ` • ${Number(f.offered_price).toLocaleString("ru-RU")} ${f.currency}`
                                : ""}
                            </div>
                          ))}
                      </div>

                      {Array.isArray(activeThread.suppliers?.excluded_items) &&
                        activeThread.suppliers.excluded_items.length > 0 && (
                          <div className="text-xs bg-slate-100 text-slate-700 px-3 py-2 rounded-xl">
                            <b>Память ИИ (не переспрашивать):</b> поставщик уже сообщил, что не торгует:{" "}
                            {activeThread.suppliers.excluded_items.join(", ")}.
                          </div>
                        )}
                    </div>

                    <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                      {activeThreadMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`p-3 rounded-2xl text-xs sm:text-sm space-y-1.5 ${
                            m.sender === "me"
                              ? "bg-blue-50 border border-blue-200 ml-6"
                              : "bg-slate-50 border border-slate-200 mr-6"
                          }`}
                        >
                          <div className="text-[11px] font-bold uppercase text-slate-400">
                            {m.sender === "me" ? "Вы (отправлено)" : "Переписка / Поставщик"}
                          </div>
                          <div className="whitespace-pre-wrap text-slate-800">
                            {m.original_text}
                          </div>
                          {m.russian_translation && (
                            <div className="text-xs bg-white p-2 rounded-xl border border-slate-100 text-slate-700">
                              <b>Суть / перевод на русский:</b> {m.russian_translation}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {latestMessageWithDraft && (
                      <div className="bg-emerald-50/70 border border-emerald-200 p-4 rounded-2xl space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-emerald-950">
                            Предлагаемый ответ от ИИ (на языке поставщика)
                          </span>
                          {latestMessageWithDraft.is_reply_confirmed && (
                            <span className="text-[11px] font-bold text-emerald-700">
                              ✓ Подтверждено и скопировано
                            </span>
                          )}
                        </div>

                        <div className="p-3 bg-white border border-emerald-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 whitespace-pre-wrap">
                          {latestMessageWithDraft.suggested_reply}
                        </div>

                        {latestMessageWithDraft.suggested_reply_ru && (
                          <div className="text-xs text-slate-700">
                            <b>Перевод вашего ответа на русский:</b>{" "}
                            {latestMessageWithDraft.suggested_reply_ru}
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            value={refineInstruction}
                            onChange={(e) => setRefineInstruction(e.target.value)}
                            placeholder="Команда ИИ: например «сбей цену на 10%», «убери вопрос про доставку»..."
                            className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                          />
                          <button
                            onClick={handleRefineDraftReply}
                            disabled={refiningReply || !refineInstruction.trim()}
                            className="px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl shrink-0"
                          >
                            {refiningReply ? "Переписываем..." : "Пересобрать ответ"}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            onClick={() => handleConfirmAndCopyReply(latestMessageWithDraft)}
                            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow"
                          >
                            ✓ Подтвердить и скопировать ответ
                          </button>
                          {copiedToast && (
                            <span className="text-xs font-bold text-emerald-800">
                              {copiedToast}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {section === "cases" && (
          <div className="space-y-4">
            <div className="bg-white p-3 rounded-2xl border border-slate-200 flex gap-2">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по кейсам, покупателю, товарам..."
                className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
              />
            </div>

            {!selectedCaseId ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                    Заказы и кейсы
                  </h1>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setTzModalOpen(true)}
                      className="px-3.5 py-2 bg-emerald-600 text-white text-xs sm:text-sm font-bold rounded-xl"
                    >
                      ✨ Кейс из ТЗ
                    </button>
                    <button
                      onClick={() => {
                        setDraftItems([emptyDraftItem()]);
                        setShowCreateCase(true);
                      }}
                      className="px-4 py-2 bg-blue-950 text-white text-xs sm:text-sm font-bold rounded-xl"
                    >
                      + Создать кейс
                    </button>
                  </div>
                </div>

                {filteredCases.map((c) => {
                  const itemsForCase = allItems.filter((it) => it.case_id === c.id);
                  const linkedSuppliers = productFlags.filter(
                    (f) => f.case_id === c.id && f.flag_status === "green"
                  );
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedCaseId(c.id);
                        setSelectedItemId(null);
                        setClientReport(null);
                      }}
                      className="bg-white p-4 rounded-2xl border border-slate-200 hover:border-blue-900 cursor-pointer space-y-2"
                    >
                      <div className="flex flex-wrap justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-blue-900">
                            КЕЙС #{c.case_code} • Покупатель: {c.client_name}
                          </div>
                          <div className="text-base font-bold text-slate-900">{c.title}</div>
                        </div>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-900 h-fit">
                          {c.status || "В работе"}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {itemsForCase.map((it) => (
                          <span
                            key={it.id}
                            className="text-xs bg-slate-100 px-2.5 py-1 rounded-lg font-medium"
                          >
                            {it.name} ({it.quantity || 1} шт)
                          </span>
                        ))}
                      </div>

                      {linkedSuppliers.length > 0 && (
                        <div className="text-xs text-emerald-800 font-semibold">
                          🟢 ИИ привязал предложения: {linkedSuppliers.length}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : !activeItem ? (
              <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <button
                    onClick={() => {
                      setSelectedCaseId(null);
                      setClientReport(null);
                    }}
                    className="text-xs sm:text-sm font-bold text-blue-900"
                  >
                    ← Все кейсы
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleBuildClientReport}
                      disabled={buildingClientReport}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl"
                    >
                      {buildingClientReport
                        ? "Собираем отчёт..."
                        : "📊 Отчёт для клиента"}
                    </button>
                    <button
                      onClick={() => setAddItemOpen(true)}
                      className="px-3.5 py-2 bg-blue-950 text-white text-xs font-bold rounded-xl"
                    >
                      + Добавить товар
                    </button>
                    <button
                      onClick={() => setEditCaseOpen(!editCaseOpen)}
                      className="px-3.5 py-2 bg-white border text-xs font-bold rounded-xl"
                    >
                      Изменить кейс
                    </button>
                  </div>
                </div>

                {clientReport && (
                  <div className="bg-white p-5 rounded-2xl border-2 border-emerald-500 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                      <div>
                        <div className="text-xs font-bold uppercase text-emerald-700">
                          Готовый отчёт агента для покупателя (требует вашей проверки перед отправкой)
                        </div>
                        <h2 className="text-base font-bold text-slate-900">
                          Кейс #{activeCase.case_code}: {activeCase.title} ({activeCase.client_name})
                        </h2>
                      </div>
                      <button
                        onClick={handleCopyClientReport}
                        className="px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
                      >
                        📋 Скопировать отчёт клиенту
                      </button>
                    </div>

                    <div className="text-xs bg-emerald-50 p-3 rounded-xl text-emerald-950 space-y-1">
                      <div>
                        <b>Итог поиска:</b> {clientReport.executive_summary}
                      </div>
                      <div>
                        <b>Фиксация ТЗ и нюансы:</b> {clientReport.tz_check}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700">
                            <th className="p-2 border">Товар</th>
                            <th className="p-2 border">Поставщик</th>
                            <th className="p-2 border">Цена</th>
                            <th className="p-2 border">MOQ</th>
                            <th className="p-2 border">Сроки / условия</th>
                            <th className="p-2 border">Плюсы и минусы</th>
                            <th className="p-2 border">Вывод агента</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(clientReport.rows || []).map((r: any, idx: number) => (
                            <tr key={idx}>
                              <td className="p-2 border font-bold">{r.item_name}</td>
                              <td className="p-2 border">
                                {r.supplier_name} <br />
                                <span className="text-[11px] text-slate-500">
                                  ({r.status_label})
                                </span>
                              </td>
                              <td className="p-2 border font-bold text-blue-900">
                                {r.price_info}
                              </td>
                              <td className="p-2 border">{r.moq}</td>
                              <td className="p-2 border">{r.lead_time}</td>
                              <td className="p-2 border">{r.pros_cons}</td>
                              <td className="p-2 border font-semibold text-emerald-900">
                                {r.verdict}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="text-xs bg-slate-50 p-3 rounded-xl text-slate-700">
                      <b>Следующий шаг:</b> {clientReport.next_steps}
                    </div>
                  </div>
                )}

                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="text-xs font-bold text-blue-900">
                    КЕЙС #{activeCase.case_code} • Покупатель: {activeCase.client_name}
                  </div>
                  <h1 className="text-xl font-bold">{activeCase.title}</h1>
                  {activeCase.description && (
                    <p className="text-xs text-slate-600 whitespace-pre-wrap">
                      {activeCase.description}
                    </p>
                  )}
                  {activeCase.manager_notes && (
                    <div className="text-xs bg-blue-50 border border-blue-100 p-3 rounded-xl text-blue-950 whitespace-pre-wrap">
                      <b>Советы ИИ по поиску и пометки:</b>
                      <br />
                      {activeCase.manager_notes}
                    </div>
                  )}

                  {editCaseOpen && (
                    <form onSubmit={handleSaveCaseEdits} className="space-y-3 pt-3 border-t text-xs">
                      <input
                        value={editCaseForm.title}
                        onChange={(e) => setEditCaseForm({ ...editCaseForm, title: e.target.value })}
                        className="w-full p-2 border rounded-xl"
                      />
                      <textarea
                        rows={3}
                        value={editCaseForm.manager_notes}
                        onChange={(e) =>
                          setEditCaseForm({ ...editCaseForm, manager_notes: e.target.value })
                        }
                        placeholder="Советы по поиску и пометки по кейсу"
                        className="w-full p-2 border rounded-xl"
                      />
                      <button className="px-4 py-2 bg-blue-950 text-white font-bold rounded-xl">
                        Сохранить
                      </button>
                    </form>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredCaseItems.map((item) => {
                    const matchedFlags = productFlags.filter(
                      (f) => f.case_item_id === item.id && f.flag_status === "green"
                    );
                    return (
                      <div
                        key={item.id}
                        className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2"
                      >
                        {item.photo_url && (
                          <img
                            src={item.photo_url}
                            alt={item.name}
                            className="w-full h-36 object-cover rounded-xl"
                          />
                        )}
                        <div className="font-bold text-base">{item.name}</div>
                        {item.description && (
                          <div className="text-xs text-slate-600">{item.description}</div>
                        )}
                        <div className="text-xs text-blue-900 font-semibold">
                          {item.quantity || 1} шт • Цель: {item.target_price || "—"} {item.currency}
                        </div>
                        {matchedFlags.length > 0 && (
                          <div className="bg-emerald-50 border border-emerald-200 p-2 rounded-xl text-xs space-y-1">
                            <div className="font-bold text-emerald-900">
                              Предложения поставщиков из чатов:
                            </div>
                            {matchedFlags.map((mf) => {
                              const sup = suppliers.find((s) => s.id === mf.supplier_id);
                              return (
                                <div key={mf.id}>
                                  • <b>{sup?.company_name || sup?.name}</b>:{" "}
                                  {mf.offered_price
                                    ? `${Number(mf.offered_price).toLocaleString("ru-RU")} ${mf.currency}`
                                    : "подтверждён"}{" "}
                                  {mf.notes ? `(${mf.notes})` : ""}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex justify-between pt-2 border-t">
                          <select
                            value={item.work_status || "Не приступал"}
                            onChange={(e) => handleQuickItemStatus(item.id, e.target.value)}
                            className="text-xs border rounded-lg px-2 py-1"
                          >
                            {ITEM_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => setSelectedItemId(item.id)}
                            className="text-xs font-bold text-blue-900"
                          >
                            Заметки →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSaveItemDetails}
                className="bg-white p-5 rounded-2xl border space-y-3 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItemId(null)}
                  className="font-bold text-blue-900"
                >
                  ← Назад к кейсу
                </button>
                <input
                  value={itemEditForm.name}
                  onChange={(e) => setItemEditForm({ ...itemEditForm, name: e.target.value })}
                  className="w-full p-2.5 border rounded-xl font-bold text-sm"
                />
                <textarea
                  rows={2}
                  value={itemEditForm.description}
                  onChange={(e) =>
                    setItemEditForm({ ...itemEditForm, description: e.target.value })
                  }
                  placeholder="Характеристики товара"
                  className="w-full p-2.5 border rounded-xl"
                />
                <textarea
                  rows={3}
                  value={itemEditForm.quotes_notes}
                  onChange={(e) =>
                    setItemEditForm({ ...itemEditForm, quotes_notes: e.target.value })
                  }
                  placeholder="Цены и предложения"
                  className="w-full p-2.5 border rounded-xl"
                />
                <textarea
                  rows={3}
                  value={itemEditForm.supplier_notes}
                  onChange={(e) =>
                    setItemEditForm({ ...itemEditForm, supplier_notes: e.target.value })
                  }
                  placeholder="Поставщики и контакты"
                  className="w-full p-2.5 border rounded-xl"
                />
                <button className="px-4 py-2.5 bg-blue-950 text-white font-bold rounded-xl">
                  Сохранить
                </button>
                {itemSavedToast && (
                  <span className="ml-2 text-emerald-700 font-bold">{itemSavedToast}</span>
                )}
              </form>
            )}
          </div>
        )}

        {section === "suppliers" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                  База поставщиков ({verifiedSuppliers.length})
                </h1>
                <p className="text-xs text-slate-500">
                  Зелёные флажки — подтверждённые товары; красные — ждём ответ; серые — поставщик этим не торгует
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingSupplierId(null);
                  setSupplierForm({
                    company_name: "",
                    country: "Китай",
                    city: "",
                    contact_person: "",
                    email: "",
                    wechat: "",
                    whatsapp: "",
                    alibaba_url: "",
                    url_1688: "",
                    searched_items: "",
                    price_response: "",
                    supplier_notes: "",
                    verification_status: "В работе",
                  });
                  setSupplierModalOpen(true);
                }}
                className="px-4 py-2 bg-blue-950 text-white text-xs font-bold rounded-xl"
              >
                + Добавить поставщика вручную
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {verifiedSuppliers.map((s) => {
                const flags = productFlags.filter((f) => f.supplier_id === s.id);
                return (
                  <div
                    key={s.id}
                    className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="font-bold text-base text-slate-900">
                          {s.company_name || s.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {s.is_verified
                            ? "✅ Подтверждён в базе"
                            : "⏳ Черновик (пока без подтверждённых товаров)"}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          onClick={() => {
                            setEditingSupplierId(s.id);
                            setSupplierForm({
                              company_name: s.company_name || s.name || "",
                              country: s.country || "Китай",
                              city: s.city || "",
                              contact_person: s.contact_person || "",
                              email: s.email || "",
                              wechat: s.wechat || "",
                              whatsapp: s.whatsapp || "",
                              alibaba_url: s.alibaba_url || "",
                              url_1688: s.url_1688 || "",
                              searched_items: s.searched_items || "",
                              price_response: s.price_response || "",
                              supplier_notes: s.supplier_notes || "",
                              verification_status: s.verification_status || "В работе",
                            });
                            setSupplierModalOpen(true);
                          }}
                          className="text-xs font-bold text-blue-900"
                        >
                          Изменить
                        </button>
                        <button
                          onClick={() => handleDeleteSupplier(s)}
                          disabled={deletingSupplierId === s.id}
                          className="text-xs font-bold text-red-600 hover:text-red-800"
                        >
                          {deletingSupplierId === s.id ? "..." : "Удалить"}
                        </button>
                      </div>
                    </div>

                    {flags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {flags.map((f) => (
                          <span
                            key={f.id}
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg ${
                              f.flag_status === "green"
                                ? "bg-emerald-100 text-emerald-900"
                                : f.flag_status === "rejected"
                                ? "bg-slate-200 text-slate-600 line-through"
                                : "bg-red-100 text-red-900"
                            }`}
                          >
                            {f.flag_status === "green"
                              ? "🟢"
                              : f.flag_status === "rejected"
                              ? "⛔"
                              : "🔴"}{" "}
                            {f.product_name}
                            {f.offered_price
                              ? ` — ${Number(f.offered_price).toLocaleString("ru-RU")} ${f.currency}`
                              : ""}
                          </span>
                        ))}
                      </div>
                    )}

                    {Array.isArray(s.excluded_items) && s.excluded_items.length > 0 && (
                      <div className="text-xs bg-slate-100 p-2 rounded-xl text-slate-700">
                        <b>Не торгует:</b> {s.excluded_items.join(", ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === "tasks" && (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">Задачи и пометки</h1>
            <form
              onSubmit={handleCreateTask}
              className="bg-white p-4 rounded-2xl border grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <input
                required
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Задача..."
                className="p-2.5 border rounded-xl"
              />
              <select
                value={newTaskCaseId}
                onChange={(e) => setNewTaskCaseId(e.target.value)}
                className="p-2.5 border rounded-xl bg-white"
              >
                <option value="">Привязать к кейсу</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.case_code} — {c.title}
                  </option>
                ))}
              </select>
              <input
                value={newTaskNote}
                onChange={(e) => setNewTaskNote(e.target.value)}
                placeholder="Пометка..."
                className="p-2.5 border rounded-xl"
              />
              <button className="py-2.5 bg-blue-950 text-white font-bold rounded-xl">
                + Добавить задачу
              </button>
            </form>

            {tasks.map((t) => (
              <div
                key={t.id}
                className="bg-white p-3.5 rounded-2xl border flex justify-between items-center text-xs"
              >
                <span
                  className={
                    t.status === "Готово" ? "line-through text-slate-400" : "font-bold"
                  }
                >
                  {t.title}
                </span>
                <button
                  onClick={() => toggleTaskStatus(t)}
                  className="px-3 py-1.5 bg-emerald-600 text-white font-bold rounded-xl"
                >
                  {t.status === "Готово" ? "Вернуть" : "Готово"}
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t flex justify-around py-2 z-40">
        {[
          { id: "ai_chats", label: "ИИ Чаты" },
          { id: "cases", label: "Кейсы" },
          { id: "suppliers", label: "Поставщики" },
          { id: "tasks", label: "Задачи" },
        ].map((nav) => (
          <button
            key={nav.id}
            onClick={() => setSection(nav.id as any)}
            className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
              section === nav.id ? "bg-blue-950 text-white" : "text-slate-500"
            }`}
          >
            {nav.label}
          </button>
        ))}
      </nav>

      {tzModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateCaseFromTz}
            className="bg-white rounded-2xl max-w-xl w-full p-5 max-h-[90vh] overflow-y-auto space-y-3 text-xs"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <b className="text-base">✨ Создать кейс из ТЗ покупателя</b>
              <button type="button" onClick={() => setTzModalOpen(false)}>
                Закрыть
              </button>
            </div>
            <input
              value={tzClientName}
              onChange={(e) => setTzClientName(e.target.value)}
              placeholder="Имя клиента / покупателя (необязательно)"
              className="w-full p-2.5 border rounded-xl"
            />
            <textarea
              required
              rows={6}
              value={tzText}
              onChange={(e) => setTzText(e.target.value)}
              placeholder="Вставьте сообщение или ТЗ от покупателя: что нужно найти, характеристики, кол-во, бюджет..."
              className="w-full p-2.5 border rounded-xl"
            />
            <div className="flex flex-wrap items-center gap-3">
              <label className="cursor-pointer px-3 py-1.5 bg-slate-100 border rounded-xl font-semibold">
                📎 Прикрепить файл ТЗ или фото товара
                <input
                  type="file"
                  accept=".txt,.csv,.md,image/*"
                  onChange={handleTzFileUpload}
                  className="hidden"
                />
              </label>
              {tzPhotoUrl && <span className="text-emerald-700 font-bold">Фото прикреплено ✓</span>}
            </div>
            <button
              disabled={parsingTz}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl"
            >
              {parsingTz
                ? "ИИ разбирает ТЗ и готовит советы по поиску..."
                : "Разобрать ТЗ и создать кейс"}
            </button>
          </form>
        </div>
      )}

      {showCreateCase && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateCaseSubmit}
            className="bg-white rounded-2xl max-w-xl w-full p-5 max-h-[90vh] overflow-y-auto space-y-3 text-xs"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <b className="text-base">Создать кейс</b>
              <button type="button" onClick={() => setShowCreateCase(false)}>
                Закрыть
              </button>
            </div>
            <input
              required
              value={caseForm.title}
              onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })}
              placeholder="Название кейса *"
              className="w-full p-2.5 border rounded-xl"
            />
            <input
              required
              value={caseForm.client_name}
              onChange={(e) => setCaseForm({ ...caseForm, client_name: e.target.value })}
              placeholder="Имя покупателя *"
              className="w-full p-2.5 border rounded-xl"
            />
            <div className="flex justify-between items-center pt-1">
              <b>Товары в кейсе ({draftItems.length})</b>
              <button
                type="button"
                onClick={() => setDraftItems((p) => [...p, emptyDraftItem()])}
                className="text-blue-900 font-bold"
              >
                + Ещё товар
              </button>
            </div>
            {draftItems.map((it, idx) => (
              <div key={idx} className="p-3 bg-slate-50 border rounded-xl space-y-2">
                <input
                  required
                  value={it.name}
                  onChange={(e) =>
                    setDraftItems((p) =>
                      p.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                    )
                  }
                  placeholder="Название товара *"
                  className="w-full p-2 bg-white border rounded-xl"
                />
                <input
                  value={it.description}
                  onChange={(e) =>
                    setDraftItems((p) =>
                      p.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r))
                    )
                  }
                  placeholder="Характеристики / требования к товару"
                  className="w-full p-2 bg-white border rounded-xl"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={it.quantity}
                    onChange={(e) =>
                      setDraftItems((p) =>
                        p.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                      )
                    }
                    placeholder="Кол-во"
                    className="w-24 p-2 bg-white border rounded-xl"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={it.target_price}
                    onChange={(e) =>
                      setDraftItems((p) =>
                        p.map((r, i) => (i === idx ? { ...r, target_price: e.target.value } : r))
                      )
                    }
                    placeholder="Целевая цена"
                    className="flex-1 p-2 bg-white border rounded-xl"
                  />
                  <select
                    value={it.currency}
                    onChange={(e) =>
                      setDraftItems((p) =>
                        p.map((r, i) => (i === idx ? { ...r, currency: e.target.value } : r))
                      )
                    }
                    className="p-2 bg-white border rounded-xl"
                  >
                    <option>USD</option>
                    <option>CNY</option>
                    <option>EUR</option>
                  </select>
                </div>
                <label className="inline-block cursor-pointer px-2.5 py-1 bg-white border rounded-lg">
                  {it.photo_url ? "Фото загружено ✓" : "+ Фото товара"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleDraftPhotoChange(idx, e)}
                    className="hidden"
                  />
                </label>
              </div>
            ))}
            <button
              disabled={creatingCase}
              className="w-full py-3 bg-blue-950 text-white font-bold rounded-xl"
            >
              {creatingCase ? "Создаём..." : "Создать кейс"}
            </button>
          </form>
        </div>
      )}

      {addItemOpen && activeCase && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleAddItemToExistingCase}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs"
          >
            <div className="flex justify-between">
              <b>Добавить товар в кейс #{activeCase.case_code}</b>
              <button type="button" onClick={() => setAddItemOpen(false)}>
                Закрыть
              </button>
            </div>
            <input
              required
              value={newItemForm.name}
              onChange={(e) => setNewItemForm({ ...newItemForm, name: e.target.value })}
              placeholder="Название товара *"
              className="w-full p-2.5 border rounded-xl"
            />
            <button className="w-full py-2.5 bg-blue-950 text-white font-bold rounded-xl">
              Добавить
            </button>
          </form>
        </div>
      )}

      {supplierModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveSupplier}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs"
          >
            <div className="flex justify-between">
              <b>Поставщик</b>
              <button type="button" onClick={() => setSupplierModalOpen(false)}>
                Закрыть
              </button>
            </div>
            <input
              required
              value={supplierForm.company_name}
              onChange={(e) => setSupplierForm({ ...supplierForm, company_name: e.target.value })}
              placeholder="Название компании *"
              className="w-full p-2.5 border rounded-xl"
            />
            <input
              value={supplierForm.searched_items}
              onChange={(e) => setSupplierForm({ ...supplierForm, searched_items: e.target.value })}
              placeholder="Подтверждённые товары"
              className="w-full p-2.5 border rounded-xl"
            />
            <textarea
              rows={2}
              value={supplierForm.price_response}
              onChange={(e) => setSupplierForm({ ...supplierForm, price_response: e.target.value })}
              placeholder="Цены и условия"
              className="w-full p-2.5 border rounded-xl"
            />
            <button className="w-full py-2.5 bg-blue-950 text-white font-bold rounded-xl">
              Сохранить
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
