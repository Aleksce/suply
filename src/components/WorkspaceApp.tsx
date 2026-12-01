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

const CASE_STATUSES = [
  "Новый",
  "В работе",
  "Ожидание ответа",
  "Предложения получены",
  "Согласование",
  "Завершён",
  "Отменён",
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
  const [section, setSection] = useState<"cases" | "suppliers" | "tasks">("cases");
  const [cases, setCases] = useState<any[]>([]);
  const [allItems, setAllItems] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [caseFiles, setCaseFiles] = useState<any[]>([]);

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [itemStatusFilter, setItemStatusFilter] = useState<string>("ALL");

  // Модалка создания нового кейса (удобная форма для босса или менеджера)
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

  // Редактирование самого кейса и его заметок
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

  // Добавление ещё одного товара внутрь уже открытого кейса
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItemForm, setNewItemForm] = useState<DraftItem>(emptyDraftItem());

  // Карточка выбранного товара — редактирование заметок и статуса по товару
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
  const [savingItem, setSavingItem] = useState(false);
  const [itemSavedToast, setItemSavedToast] = useState("");

  // База поставщиков + умный подбор / поиск
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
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
  const [aiQuery, setAiQuery] = useState("");
  const [aiAnswer, setAiAnswer] = useState<string>("");

  // Задачи
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskCaseId, setNewTaskCaseId] = useState("");
  const [newTaskDeadline, setNewTaskDeadline] = useState("");
  const [newTaskNote, setNewTaskNote] = useState("");

  const loadData = useCallback(async () => {
    const [profRes, casesRes, itemsRes, suppsRes, tasksRes, filesRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", initialUser.id).single(),
      supabase
        .from("cases")
        .select("*")
        .eq("is_archived", false)
        .order("created_at", { ascending: false }),
      supabase.from("case_items").select("*").order("sort_order", { ascending: true }),
      supabase.from("suppliers").select("*").order("created_at", { ascending: false }),
      supabase.from("tasks").select("*, cases(case_code, title)").order("created_at", { ascending: false }),
      supabase.from("files").select("*").order("created_at", { ascending: false }),
    ]);

    if (profRes.data) setProfile(profRes.data);
    setCases(casesRes.data || []);
    setAllItems(itemsRes.data || []);
    setSuppliers(suppsRes.data || []);
    setTasks(tasksRes.data || []);
    setCaseFiles(filesRes.data || []);
  }, [initialUser.id, supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
      alert("Ошибка загрузки фото: " + error.message);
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

    const { error: itemsError } = await supabase.from("case_items").insert(itemsPayload);
    setCreatingCase(false);

    if (itemsError) {
      alert("Кейс создан, но ошибка сохранения товаров: " + itemsError.message);
    }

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

  async function handleAttachCaseFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeCase) return;
    const path = `case-docs/${activeCase.id}/${Date.now()}-${file.name}`;
    const { error } = await supabase.storage.from("supplyflow-files").upload(path, file);
    if (error) return alert("Ошибка прикрепления файла: " + error.message);

    await supabase.from("files").insert({
      storage_path: path,
      original_filename: file.name,
      mime_type: file.type,
      file_size: file.size,
      category: "Таблица / файл",
      case_id: activeCase.id,
      uploaded_by: initialUser.id,
    });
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
    const { error } = await supabase
      .from("case_items")
      .update({ work_status: status, updated_at: new Date().toISOString() })
      .eq("id", itemId);
    if (error) return alert(error.message);
    await loadData();
  }

  async function handleSaveItemDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem) return;
    setSavingItem(true);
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

    setSavingItem(false);
    if (error) return alert("Ошибка сохранения товара: " + error.message);
    setItemSavedToast("Сохранено!");
    await loadData();
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierForm.company_name.trim()) return;

    const payload = {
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
    };

    const res = editingSupplierId
      ? await supabase.from("suppliers").update(payload).eq("id", editingSupplierId)
      : await supabase.from("suppliers").insert(payload);

    if (res.error) return alert("Ошибка сохранения поставщика: " + res.error.message);

    setSupplierModalOpen(false);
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
    await loadData();
  }

  function runSmartSupplierSearch() {
    const q = aiQuery.trim().toLowerCase();
    if (!q) {
      setAiAnswer("Введите товар, цену или условие (например: «платы», «камеры до $5», «WeChat») — я отсортирую поставщиков по вашей базе.");
      return;
    }
    const keywords = q.split(/\s+/).filter(Boolean);
    const ranked = suppliers
      .map((s) => {
        const hay = `${s.company_name || ""} ${s.searched_items || ""} ${s.price_response || ""} ${s.supplier_notes || ""} ${s.city || ""} ${s.country || ""}`.toLowerCase();
        const score = keywords.reduce((acc, kw) => acc + (hay.includes(kw) ? 1 : 0), 0);
        return { s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    if (ranked.length === 0) {
      setAiAnswer(`По запросу «${aiQuery}» совпадений в базе поставщиков пока не найдено. Проверьте написание или добавьте нового поставщика.`);
      return;
    }

    const lines = ranked.slice(0, 5).map(({ s }) => {
      const info = [
        s.searched_items ? `искали: ${s.searched_items}` : null,
        s.price_response ? `ответ/цена: ${s.price_response}` : null,
        s.supplier_notes ? `заметка: ${s.supplier_notes}` : null,
      ]
        .filter(Boolean)
        .join(" | ");
      return `• ${s.company_name}${info ? ` — ${info}` : ""}`;
    });

    setAiAnswer(`Найдено поставщиков (${ranked.length}). Лучшие совпадения:
${lines.join("
")}`);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const fullTitle = newTaskNote.trim()
      ? `${newTaskTitle.trim()} — ${newTaskNote.trim()}`
      : newTaskTitle.trim();

    const { error } = await supabase.from("tasks").insert({
      title: fullTitle,
      case_id: newTaskCaseId || selectedCaseId || null,
      deadline: newTaskDeadline || null,
      status: "В работе",
      created_by: initialUser.id,
    });
    if (error) return alert("Ошибка создания задачи: " + error.message);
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

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) =>
      `${s.company_name || ""} ${s.searched_items || ""} ${s.price_response || ""} ${s.supplier_notes || ""} ${s.country || ""} ${s.city || ""} ${s.contact_person || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [suppliers, searchQuery]);

  const currentCaseFiles = useMemo(
    () => caseFiles.filter((f) => f.case_id === selectedCaseId),
    [caseFiles, selectedCaseId]
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row pb-20 md:pb-0">
      {/* Боковое меню (ПК и планшет) */}
      <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-900 text-white p-4 justify-between no-print shrink-0">
        <div className="space-y-5">
          <div className="border-b border-slate-800 pb-3">
            <div className="text-lg font-bold tracking-tight">SupplyFlow</div>
            <div className="text-xs text-slate-400 mt-1">
              {profile?.full_name || initialUser.email} •{" "}
              <span className="text-emerald-400 font-semibold">
                {profile?.role === "specialist" ? "Закупщик" : "Руководитель / Менеджер"}
              </span>
            </div>
          </div>

          <button
            onClick={() => {
              setDraftItems([emptyDraftItem()]);
              setShowCreateCase(true);
            }}
            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm rounded-xl shadow transition text-center"
          >
            + Создать кейс
          </button>

          <nav className="space-y-1.5">
            {[
              { id: "cases", label: "Кейсы и товары", count: cases.length },
              { id: "suppliers", label: "База поставщиков", count: suppliers.length },
              { id: "tasks", label: "Задачи и пометки", count: tasks.filter((t) => t.status !== "Готово").length },
            ].map((nav) => (
              <button
                key={nav.id}
                onClick={() => {
                  setSection(nav.id as any);
                  setSelectedItemId(null);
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

      {/* Верхняя панель для телефона и планшета */}
      <header className="md:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between no-print sticky top-0 z-30">
        <div>
          <span className="font-bold text-base">SupplyFlow</span>
          <span className="ml-2 text-[11px] bg-blue-800 px-2 py-0.5 rounded-full">
            {cases.length} кейсов
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setDraftItems([emptyDraftItem()]);
              setShowCreateCase(true);
            }}
            className="px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg"
          >
            + Создать кейс
          </button>
          <button onClick={handleLogout} className="text-xs text-slate-300 px-2 py-1">
            Выход
          </button>
        </div>
      </header>

      {/* Основная рабочая область */}
      <main className="flex-1 p-3 sm:p-5 md:p-6 max-w-6xl w-full mx-auto space-y-4">
        {/* Строка поиска (работает в текущем разделе) */}
        <div className="bg-white p-3 rounded-2xl border border-slate-200 flex flex-col sm:flex-row gap-2 no-print">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              section === "suppliers"
                ? "Поиск поставщика по товару, цене, заметке или городу..."
                : "Поиск по кейсам, покупателю, товарам или пометкам..."
            }
            className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl"
            >
              Сбросить
            </button>
          )}
        </div>

        {/* РАЗДЕЛ 1: КЕЙСЫ И ТОВАРЫ */}
        {section === "cases" && !selectedCaseId && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                Заказы и кейсы
              </h1>
              <button
                onClick={() => {
                  setDraftItems([emptyDraftItem()]);
                  setShowCreateCase(true);
                }}
                className="px-4 py-2 bg-blue-950 hover:bg-blue-900 text-white text-xs sm:text-sm font-bold rounded-xl"
              >
                + Создать кейс
              </button>
            </div>

            {filteredCases.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
                <div className="text-sm font-semibold text-slate-700">
                  Кейсов пока нет
                </div>
                <p className="text-xs text-slate-500">
                  Нажмите «Создать кейс», укажите покупателя и добавьте один или несколько товаров с фото.
                </p>
                <button
                  onClick={() => setShowCreateCase(true)}
                  className="px-4 py-2 bg-blue-950 text-white text-xs font-bold rounded-xl"
                >
                  + Создать первый кейс
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredCases.map((c) => {
                  const itemsForCase = allItems.filter((it) => it.case_id === c.id);
                  const doneItemsCount = itemsForCase.filter(
                    (it) => it.work_status === "Есть цена" || it.work_status === "Готово"
                  ).length;

                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedCaseId(c.id);
                        setSelectedItemId(null);
                      }}
                      className="bg-white p-4 rounded-2xl border border-slate-200 hover:border-blue-900 cursor-pointer transition space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-blue-900">
                            КЕЙС #{c.case_code} • Покупатель: {c.client_name}
                          </div>
                          <div className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                            {c.title}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            Приоритет: {c.priority || "Средний"}
                          </span>
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-900">
                            {c.status || "В работе"}
                          </span>
                        </div>
                      </div>

                      {/* Мини-превью фото товаров кейса */}
                      {itemsForCase.length > 0 && (
                        <div className="flex items-center gap-2 overflow-x-auto py-1">
                          {itemsForCase.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 shrink-0"
                            >
                              {it.photo_url ? (
                                <img
                                  src={it.photo_url}
                                  alt={it.name}
                                  className="w-8 h-8 rounded-lg object-cover bg-slate-200"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-slate-200 flex items-center justify-center text-[10px] text-slate-500">
                                  Фото
                                </div>
                              )}
                              <div className="text-xs">
                                <div className="font-semibold text-slate-800 max-w-[150px] truncate">
                                  {it.name}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {it.quantity || 1} шт • {it.target_price ? `${it.target_price} ${it.currency || "USD"}` : "цена не указана"} •{" "}
                                  <span className="font-semibold text-blue-900">
                                    {it.work_status || "Не приступал"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {c.description && (
                        <p className="text-xs text-slate-600 line-clamp-2">{c.description}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
                        <span>
                          Товаров в кейсе: <b>{itemsForCase.length}</b> (с ценой/готово: <b>{doneItemsCount}</b>)
                        </span>
                        <span>Срок: <b>{c.deadline || "не указан"}</b></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ВНУТРИ КЕЙСА: СПИСОК ВСЕХ ТОВАРОВ КЕЙСА, ПАРАМЕТРЫ И ФАЙЛЫ */}
        {section === "cases" && activeCase && !activeItem && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              <button
                onClick={() => {
                  setSelectedCaseId(null);
                  setSelectedItemId(null);
                }}
                className="text-xs sm:text-sm font-bold text-blue-900 hover:underline"
              >
                ← Все кейсы
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setAddItemOpen(true)}
                  className="px-3.5 py-2 bg-blue-950 text-white text-xs font-bold rounded-xl"
                >
                  + Добавить товар в кейс
                </button>
                <button
                  onClick={() => setEditCaseOpen(!editCaseOpen)}
                  className="px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-bold rounded-xl"
                >
                  {editCaseOpen ? "Закрыть правку кейса" : "Изменить кейс / пометки"}
                </button>
              </div>
            </div>

            {/* Карточка самого кейса */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex flex-wrap justify-between items-start gap-2">
                <div>
                  <div className="text-xs font-bold text-blue-900">
                    КЕЙС #{activeCase.case_code} • Покупатель: {activeCase.client_name}
                  </div>
                  <h1 className="text-xl font-bold text-slate-900 mt-0.5">
                    {activeCase.title}
                  </h1>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-900 font-semibold border border-amber-200">
                    Приоритет: {activeCase.priority || "Средний"}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-900 font-semibold">
                    Статус: {activeCase.status || "В работе"}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    Срок: {activeCase.deadline || "не указан"}
                  </span>
                </div>
              </div>

              {activeCase.description && (
                <div className="bg-slate-50 p-3 rounded-xl text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                  <div className="text-[11px] font-bold uppercase text-slate-400 mb-1">
                    Описание кейса от покупателя / руководителя
                  </div>
                  {activeCase.description}
                </div>
              )}

              {activeCase.manager_notes && (
                <div className="bg-emerald-50/70 border border-emerald-200 p-3 rounded-xl text-xs sm:text-sm text-slate-800 whitespace-pre-wrap">
                  <div className="text-[11px] font-bold uppercase text-emerald-800 mb-1">
                    Ваши общие пометки и правки по кейсу
                  </div>
                  {activeCase.manager_notes}
                </div>
              )}

              {/* Файлы / таблицы, прикреплённые к кейсу */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 no-print">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Файлы и таблицы кейса:
                  </span>
                  {currentCaseFiles.length === 0 ? (
                    <span className="text-xs text-slate-400">пока не прикреплены</span>
                  ) : (
                    currentCaseFiles.map((f) => (
                      <button
                        key={f.id}
                        onClick={async () => {
                          const { data } = await supabase.storage
                            .from("supplyflow-files")
                            .createSignedUrl(f.storage_path, 120);
                          if (data?.signedUrl) window.open(data.signedUrl, "_blank");
                        }}
                        className="text-xs bg-slate-100 hover:bg-slate-200 text-blue-950 font-semibold px-2.5 py-1 rounded-lg"
                      >
                        {f.original_filename}
                      </button>
                    ))
                  )}
                </div>

                <label className="cursor-pointer px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl">
                  + Прикрепить файл / таблицу
                  <input type="file" onChange={handleAttachCaseFile} className="hidden" />
                </label>
              </div>

              {/* Форма изменения самого кейса и общих заметок */}
              {editCaseOpen && (
                <form
                  onSubmit={handleSaveCaseEdits}
                  className="pt-3 border-t border-slate-200 space-y-3 bg-slate-50 p-4 rounded-xl"
                >
                  <div className="text-xs font-bold uppercase text-slate-700">
                    Редактирование кейса
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Название кейса</label>
                      <input
                        value={editCaseForm.title}
                        onChange={(e) => setEditCaseForm({ ...editCaseForm, title: e.target.value })}
                        className="w-full p-2.5 bg-white border rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Имя покупателя</label>
                      <input
                        value={editCaseForm.client_name}
                        onChange={(e) => setEditCaseForm({ ...editCaseForm, client_name: e.target.value })}
                        className="w-full p-2.5 bg-white border rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Статус кейса</label>
                      <select
                        value={editCaseForm.status}
                        onChange={(e) => setEditCaseForm({ ...editCaseForm, status: e.target.value })}
                        className="w-full p-2.5 bg-white border rounded-xl"
                      >
                        {CASE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Приоритет</label>
                      <select
                        value={editCaseForm.priority}
                        onChange={(e) => setEditCaseForm({ ...editCaseForm, priority: e.target.value })}
                        className="w-full p-2.5 bg-white border rounded-xl"
                      >
                        <option>Низкий</option>
                        <option>Средний</option>
                        <option>Высокий</option>
                        <option>Срочный</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Сроки</label>
                      <input
                        type="date"
                        value={editCaseForm.deadline}
                        onChange={(e) => setEditCaseForm({ ...editCaseForm, deadline: e.target.value })}
                        className="w-full p-2.5 bg-white border rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="text-xs">
                    <label className="block font-semibold mb-1">Дополнительное описание кейса</label>
                    <textarea
                      rows={2}
                      value={editCaseForm.description}
                      onChange={(e) => setEditCaseForm({ ...editCaseForm, description: e.target.value })}
                      className="w-full p-2.5 bg-white border rounded-xl"
                    />
                  </div>
                  <div className="text-xs">
                    <label className="block font-semibold mb-1">
                      Ваши пометки и правки по кейсу (сохраняются в базу)
                    </label>
                    <textarea
                      rows={3}
                      value={editCaseForm.manager_notes}
                      onChange={(e) => setEditCaseForm({ ...editCaseForm, manager_notes: e.target.value })}
                      placeholder="Например: по платам уточнить ревизию, камеры нужны с ночной подсветкой..."
                      className="w-full p-2.5 bg-white border rounded-xl"
                    />
                  </div>
                  <button className="px-4 py-2.5 bg-blue-950 text-white text-xs font-bold rounded-xl">
                    Сохранить изменения кейса
                  </button>
                </form>
              )}
            </div>

            {/* Фильтр товаров по статусу внутри кейса */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Товары в кейсе ({filteredCaseItems.length}) — нажмите на товар, чтобы открыть заметки
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {["ALL", ...ITEM_STATUSES].map((st) => (
                  <button
                    key={st}
                    onClick={() => setItemStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      itemStatusFilter === st
                        ? "bg-blue-950 text-white"
                        : "bg-white text-slate-600 border border-slate-200"
                    }`}
                  >
                    {st === "ALL" ? "Все товары" : st}
                  </button>
                ))}
              </div>
            </div>

            {/* Список товаров кейса: фото, название, цена, описание, быстрая пометка статуса */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredCaseItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="bg-white p-4 rounded-2xl border border-slate-200 hover:border-blue-900 transition flex flex-col justify-between gap-3"
                >
                  <div
                    onClick={() => setSelectedItemId(item.id)}
                    className="flex gap-3.5 cursor-pointer"
                  >
                    {item.photo_url ? (
                      <img
                        src={item.photo_url}
                        alt={item.name}
                        className="w-20 h-20 rounded-xl object-cover bg-slate-100 shrink-0 border border-slate-200"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-400 shrink-0 border border-slate-200">
                        Нет фото
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-bold text-slate-400">
                        ТОВАР #{idx + 1}
                      </div>
                      <div className="text-base font-bold text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs font-bold text-blue-900 mt-0.5">
                        Кол-во: {item.quantity || 1} шт • Цена:{" "}
                        {item.target_price
                          ? `${item.target_price} ${item.currency || "USD"}`
                          : "не указана"}
                      </div>
                      {item.description && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Краткая сводка заметок по этому товару, если уже внесены */}
                  {(item.supplier_notes || item.quotes_notes || item.chat_notes) && (
                    <div
                      onClick={() => setSelectedItemId(item.id)}
                      className="bg-slate-50 p-2.5 rounded-xl text-xs text-slate-700 space-y-1 cursor-pointer border border-slate-100"
                    >
                      {item.quotes_notes && (
                        <div>
                          <b className="text-slate-900">Цены / предложения:</b> {item.quotes_notes}
                        </div>
                      )}
                      {item.supplier_notes && (
                        <div>
                          <b className="text-slate-900">Кому писал / поставщики:</b> {item.supplier_notes}
                        </div>
                      )}
                      {item.chat_notes && (
                        <div>
                          <b className="text-slate-900">Общение:</b> {item.chat_notes}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Быстрая пометка статуса товара + кнопка открыть карточку товара */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <select
                      value={item.work_status || "Не приступал"}
                      onChange={(e) => handleQuickItemStatus(item.id, e.target.value)}
                      className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                    >
                      {ITEM_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={() => setSelectedItemId(item.id)}
                      className="px-3 py-1.5 bg-blue-950 hover:bg-blue-900 text-white text-xs font-bold rounded-xl"
                    >
                      Открыть товар и заметки →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ВНУТРИ КОНКРЕТНОГО ТОВАРА: ПОМЕТКИ КОМУ ПИСАЛ, КТО СКОЛЬКО ПРЕДЛОЖИЛ, ОБЩЕНИЕ И СТАТУС */}
        {section === "cases" && activeCase && activeItem && (
          <div className="space-y-4">
            <button
              onClick={() => setSelectedItemId(null)}
              className="text-xs sm:text-sm font-bold text-blue-900 hover:underline"
            >
              ← Назад к товарам кейса «{activeCase.title}»
            </button>

            <form
              onSubmit={handleSaveItemDetails}
              className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 space-y-4"
            >
              <div className="flex flex-col sm:flex-row gap-4 items-start border-b border-slate-100 pb-4">
                {itemEditForm.photo_url ? (
                  <img
                    src={itemEditForm.photo_url}
                    alt={itemEditForm.name}
                    className="w-24 h-24 rounded-2xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-2xl bg-slate-100 flex items-center justify-center text-xs text-slate-400 shrink-0">
                    Нет фото
                  </div>
                )}

                <div className="flex-1 space-y-2 w-full">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-blue-900">
                      Карточка товара • Кейс #{activeCase.case_code}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-600">
                        Пометка по товару:
                      </label>
                      <select
                        value={itemEditForm.work_status}
                        onChange={(e) =>
                          setItemEditForm({ ...itemEditForm, work_status: e.target.value })
                        }
                        className="px-3 py-1.5 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-950"
                      >
                        {ITEM_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <input
                    required
                    value={itemEditForm.name}
                    onChange={(e) => setItemEditForm({ ...itemEditForm, name: e.target.value })}
                    placeholder="Название товара"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-base font-bold"
                  />

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-slate-500 mb-0.5">Количество</label>
                      <input
                        type="number"
                        value={itemEditForm.quantity}
                        onChange={(e) => setItemEditForm({ ...itemEditForm, quantity: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-0.5">Цена (ориентир/оффер)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={itemEditForm.target_price}
                        onChange={(e) =>
                          setItemEditForm({ ...itemEditForm, target_price: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 border rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-0.5">Валюта</label>
                      <select
                        value={itemEditForm.currency}
                        onChange={(e) => setItemEditForm({ ...itemEditForm, currency: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-xl bg-white"
                      >
                        <option>USD</option>
                        <option>CNY</option>
                        <option>EUR</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <label className="cursor-pointer px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-xs font-semibold rounded-xl">
                      Заменить / загрузить фото товара
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const url = await uploadPhotoToStorage(file, "items");
                          if (url) setItemEditForm((prev) => ({ ...prev, photo_url: url }));
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-xs sm:text-sm">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Описание и требования к товару
                  </label>
                  <textarea
                    rows={2}
                    value={itemEditForm.description}
                    onChange={(e) => setItemEditForm({ ...itemEditForm, description: e.target.value })}
                    placeholder="Характеристики, размеры, ревизия, упаковка..."
                    className="w-full p-3 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Кому я написал по этому товару (поставщики, ссылки, контакты)
                  </label>
                  <textarea
                    rows={3}
                    value={itemEditForm.supplier_notes}
                    onChange={(e) =>
                      setItemEditForm({ ...itemEditForm, supplier_notes: e.target.value })
                    }
                    placeholder="Например: написал в Shenzhen Star Electronics (Alibaba), запросил прайс на 100 шт..."
                    className="w-full p-3 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Кто сколько предложил (цены, MOQ, доставка, сроки)
                  </label>
                  <textarea
                    rows={3}
                    value={itemEditForm.quotes_notes}
                    onChange={(e) =>
                      setItemEditForm({ ...itemEditForm, quotes_notes: e.target.value })
                    }
                    placeholder="Например: Поставщик 1 — $4.20/шт FOB, MOQ 50; Поставщик 2 — 28 CNY/шт..."
                    className="w-full p-3 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Процесс общения и детали переговоров
                  </label>
                  <textarea
                    rows={3}
                    value={itemEditForm.chat_notes}
                    onChange={(e) => setItemEditForm({ ...itemEditForm, chat_notes: e.target.value })}
                    placeholder="Что ответили, какие вопросы остались, что уточнить завтра..."
                    className="w-full p-3 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2.5 bg-blue-950 hover:bg-blue-900 text-white text-sm font-bold rounded-xl"
                >
                  {savingItem ? "Сохранение..." : "Сохранить все пометки по товару"}
                </button>
                {itemSavedToast && (
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl">
                    {itemSavedToast}
                  </span>
                )}
              </div>
            </form>
          </div>
        )}

        {/* РАЗДЕЛ 2: ОТДЕЛЬНАЯ БАЗА ПОСТАВЩИКОВ + УМНЫЙ ПОИСК */}
        {section === "suppliers" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                  База поставщиков ({filteredSuppliers.length})
                </h1>
                <p className="text-xs text-slate-500">
                  Все внесённые поставщики с пометками, что искали и какие цены предложили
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
                className="px-4 py-2 bg-blue-950 text-white text-xs sm:text-sm font-bold rounded-xl"
              >
                + Добавить поставщика
              </button>
            </div>

            {/* Лёгкий умный помощник по вашей базе без платных ключей и сложной настройки */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
              <div className="text-xs font-bold uppercase text-blue-950">
                Умный подбор по внесённым поставщикам
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder="Напишите что ищете, например: платы, камеры, цена, склад..."
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm"
                />
                <button
                  onClick={runSmartSupplierSearch}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
                >
                  Подобрать из базы
                </button>
              </div>
              {aiAnswer && (
                <pre className="text-xs bg-slate-50 border border-slate-200 p-3 rounded-xl whitespace-pre-wrap font-sans text-slate-800">
                  {aiAnswer}
                </pre>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredSuppliers.map((s) => (
                <div
                  key={s.id}
                  className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-base text-slate-900">
                        {s.company_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {[s.country, s.city, s.contact_person].filter(Boolean).join(" • ") || "Контакты не указаны"}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setEditingSupplierId(s.id);
                        setSupplierForm({
                          company_name: s.company_name || "",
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
                      className="text-xs font-bold text-blue-900 hover:underline shrink-0"
                    >
                      Изменить
                    </button>
                  </div>

                  {s.searched_items && (
                    <div className="text-xs bg-slate-50 p-2.5 rounded-xl">
                      <span className="font-bold text-slate-700">Что искали у поставщика: </span>
                      <span className="text-slate-800">{s.searched_items}</span>
                    </div>
                  )}

                  {s.price_response && (
                    <div className="text-xs bg-blue-50/70 p-2.5 rounded-xl">
                      <span className="font-bold text-blue-950">Ответ и цена: </span>
                      <span className="text-slate-900">{s.price_response}</span>
                    </div>
                  )}

                  {s.supplier_notes && (
                    <div className="text-xs text-slate-600">
                      <b>Пометки:</b> {s.supplier_notes}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3 text-xs pt-1 text-slate-500">
                    {s.wechat && <span>WeChat: <b>{s.wechat}</b></span>}
                    {s.whatsapp && <span>WhatsApp: <b>{s.whatsapp}</b></span>}
                    {s.alibaba_url && (
                      <a
                        href={s.alibaba_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-900 font-semibold underline"
                      >
                        Alibaba
                      </a>
                    )}
                    {s.url_1688 && (
                      <a
                        href={s.url_1688}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-900 font-semibold underline"
                      >
                        1688
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* РАЗДЕЛ 3: ЗАДАЧИ И ПОМЕТКИ */}
        {section === "tasks" && (
          <div className="space-y-4">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Задачи и пометки по кейсам
            </h1>

            <form
              onSubmit={handleCreateTask}
              className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm"
            >
              <input
                required
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Что нужно сделать (например: запросить цену на платы)..."
                className="p-2.5 border border-slate-300 rounded-xl"
              />
              <select
                value={newTaskCaseId}
                onChange={(e) => setNewTaskCaseId(e.target.value)}
                className="p-2.5 border border-slate-300 rounded-xl bg-white"
              >
                <option value="">Привязать к кейсу (необязательно)</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.case_code} — {c.title}
                  </option>
                ))}
              </select>
              <input
                value={newTaskNote}
                onChange={(e) => setNewTaskNote(e.target.value)}
                placeholder="Пометка к задаче (кто, какие детали, нюансы)..."
                className="p-2.5 border border-slate-300 rounded-xl"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={newTaskDeadline}
                  onChange={(e) => setNewTaskDeadline(e.target.value)}
                  className="flex-1 p-2.5 border border-slate-300 rounded-xl"
                />
                <button className="px-4 py-2.5 bg-blue-950 text-white font-bold rounded-xl shrink-0">
                  + Задача
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              {tasks.map((t) => {
                const done = t.status === "Готово";
                return (
                  <div
                    key={t.id}
                    className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div
                        className={`text-sm font-bold ${
                          done ? "line-through text-slate-400" : "text-slate-900"
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {t.cases ? `Кейс #${t.cases.case_code}: ${t.cases.title}` : "Общая задача"}
                        {t.deadline ? ` • Срок: ${t.deadline}` : ""}
                      </div>
                    </div>
                    <button
                      onClick={() => toggleTaskStatus(t)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 ${
                        done
                          ? "bg-slate-100 text-slate-700"
                          : "bg-emerald-600 text-white"
                      }`}
                    >
                      {done ? "Вернуть в работу" : "Выполнено"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Нижнее меню для телефона */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 flex justify-around py-2.5 z-40 no-print">
        {[
          { id: "cases", label: "Кейсы" },
          { id: "suppliers", label: "Поставщики" },
          { id: "tasks", label: "Задачи" },
        ].map((nav) => (
          <button
            key={nav.id}
            onClick={() => {
              setSection(nav.id as any);
              setSelectedItemId(null);
            }}
            className={`text-xs font-bold px-3 py-1 rounded-lg ${
              section === nav.id ? "bg-blue-950 text-white" : "text-slate-500"
            }`}
          >
            {nav.label}
          </button>
        ))}
      </nav>

      {/* МОДАЛКА СОЗДАНИЯ НОВОГО КЕЙСА (с кнопкой "+ Добавить ещё товар" и загрузкой фото к каждому товару) */}
      {showCreateCase && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-3 sm:p-4 z-50">
          <form
            onSubmit={handleCreateCaseSubmit}
            className="bg-white rounded-2xl max-w-2xl w-full p-5 max-h-[92vh] overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Создать кейс
                </h2>
                <p className="text-xs text-slate-500">
                  Укажите покупателя, добавьте товары с фото, ценами и описанием
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateCase(false)}
                className="text-xs font-bold text-slate-500 px-2.5 py-1 rounded-lg bg-slate-100"
              >
                Закрыть
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
              <div>
                <label className="block font-bold mb-1">1. Название кейса *</label>
                <input
                  required
                  value={caseForm.title}
                  onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })}
                  placeholder="Например: Заказ на платы и камеры"
                  className="w-full p-2.5 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">2. Имя покупателя *</label>
                <input
                  required
                  value={caseForm.client_name}
                  onChange={(e) => setCaseForm({ ...caseForm, client_name: e.target.value })}
                  placeholder="Имя клиента / покупателя"
                  className="w-full p-2.5 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Приоритет кейса</label>
                <select
                  value={caseForm.priority}
                  onChange={(e) => setCaseForm({ ...caseForm, priority: e.target.value })}
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-white"
                >
                  <option>Низкий</option>
                  <option>Средний</option>
                  <option>Высокий</option>
                  <option>Срочный</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Сроки</label>
                <input
                  type="date"
                  value={caseForm.deadline}
                  onChange={(e) => setCaseForm({ ...caseForm, deadline: e.target.value })}
                  className="w-full p-2.5 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            {/* Товары внутри кейса */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs sm:text-sm font-bold text-slate-900">
                  Товары в кейсе ({draftItems.length})
                </label>
                <button
                  type="button"
                  onClick={() => setDraftItems((prev) => [...prev, emptyDraftItem()])}
                  className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-950 border border-blue-200 text-xs font-bold rounded-xl"
                >
                  + Добавить ещё товар в кейс
                </button>
              </div>

              {draftItems.map((it, idx) => (
                <div
                  key={idx}
                  className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700">Товар #{idx + 1}</span>
                    {draftItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-red-600 font-semibold"
                      >
                        Удалить
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      required
                      value={it.name}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      placeholder="Название товара (напр. 100 плат) *"
                      className="p-2 bg-white border rounded-xl sm:col-span-2"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        value={it.quantity}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantity: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Кол-во"
                        className="w-20 p-2 bg-white border rounded-xl"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={it.target_price}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, target_price: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Цена"
                        className="flex-1 p-2 bg-white border rounded-xl"
                      />
                      <select
                        value={it.currency}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, currency: e.target.value } : row
                            )
                          )
                        }
                        className="p-2 bg-white border rounded-xl"
                      >
                        <option>USD</option>
                        <option>CNY</option>
                        <option>EUR</option>
                      </select>
                    </div>
                  </div>

                  <input
                    value={it.description}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Описание товара (характеристики, модель, детали)"
                    className="w-full p-2 bg-white border rounded-xl"
                  />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <label className="cursor-pointer px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-800">
                      {it.photo_url ? "Фото прикреплено ✓ (заменить)" : "+ Прикрепить фото товара"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleDraftPhotoChange(idx, e)}
                        className="hidden"
                      />
                    </label>
                    {it.photo_url && (
                      <img
                        src={it.photo_url}
                        alt={it.name || "preview"}
                        className="w-11 h-11 rounded-lg object-cover border"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="text-xs">
              <label className="block font-semibold mb-1">
                Дополнительное описание именно к кейсу
              </label>
              <textarea
                rows={2}
                value={caseForm.description}
                onChange={(e) => setCaseForm({ ...caseForm, description: e.target.value })}
                placeholder="Любые дополнительные пожелания к заказу в целом..."
                className="w-full p-2.5 border border-slate-300 rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={creatingCase}
              className="w-full py-3 bg-blue-950 hover:bg-blue-900 text-white text-sm font-bold rounded-xl"
            >
              {creatingCase ? "Создаём кейс..." : "Сохранить и создать кейс"}
            </button>
          </form>
        </div>
      )}

      {/* МОДАЛКА ДОБАВЛЕНИЯ ТОВАРА В УЖЕ СУЩЕСТВУЮЩИЙ КЕЙС */}
      {addItemOpen && activeCase && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleAddItemToExistingCase}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <b className="text-sm">Добавить товар в кейс #{activeCase.case_code}</b>
              <button
                type="button"
                onClick={() => setAddItemOpen(false)}
                className="text-slate-500 font-bold"
              >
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
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                value={newItemForm.quantity}
                onChange={(e) => setNewItemForm({ ...newItemForm, quantity: e.target.value })}
                placeholder="Кол-во"
                className="p-2.5 border rounded-xl"
              />
              <input
                type="number"
                step="0.01"
                value={newItemForm.target_price}
                onChange={(e) => setNewItemForm({ ...newItemForm, target_price: e.target.value })}
                placeholder="Цена"
                className="p-2.5 border rounded-xl"
              />
              <select
                value={newItemForm.currency}
                onChange={(e) => setNewItemForm({ ...newItemForm, currency: e.target.value })}
                className="p-2.5 border rounded-xl bg-white"
              >
                <option>USD</option>
                <option>CNY</option>
                <option>EUR</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={newItemForm.description}
              onChange={(e) => setNewItemForm({ ...newItemForm, description: e.target.value })}
              placeholder="Описание товара"
              className="w-full p-2.5 border rounded-xl"
            />
            <label className="inline-block cursor-pointer px-3 py-2 bg-slate-100 rounded-xl font-semibold">
              {newItemForm.photo_url ? "Фото загружено ✓" : "+ Загрузить фото товара"}
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const url = await uploadPhotoToStorage(file, "items");
                  if (url) setNewItemForm((prev) => ({ ...prev, photo_url: url }));
                }}
                className="hidden"
              />
            </label>
            <button className="w-full py-2.5 bg-blue-950 text-white font-bold rounded-xl">
              Добавить товар
            </button>
          </form>
        </div>
      )}

      {/* МОДАЛКА ДОБАВЛЕНИЯ / РЕДАКТИРОВАНИЯ ПОСТАВЩИКА */}
      {supplierModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveSupplier}
            className="bg-white rounded-2xl max-w-lg w-full p-5 max-h-[90vh] overflow-y-auto space-y-2.5 text-xs"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <b className="text-sm">
                {editingSupplierId ? "Редактировать поставщика" : "Новый поставщик в базу"}
              </b>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="text-slate-500 font-bold"
              >
                Закрыть
              </button>
            </div>

            <input
              required
              value={supplierForm.company_name}
              onChange={(e) => setSupplierForm({ ...supplierForm, company_name: e.target.value })}
              placeholder="Название поставщика / компании *"
              className="w-full p-2.5 border rounded-xl"
            />

            <div>
              <label className="block font-bold mb-1">Что я искал у этого поставщика</label>
              <input
                value={supplierForm.searched_items}
                onChange={(e) => setSupplierForm({ ...supplierForm, searched_items: e.target.value })}
                placeholder="Например: платы управления, камеры 1080p, разъёмы..."
                className="w-full p-2.5 border rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold mb-1">Ответ поставщика и цена</label>
              <textarea
                rows={2}
                value={supplierForm.price_response}
                onChange={(e) => setSupplierForm({ ...supplierForm, price_response: e.target.value })}
                placeholder="Например: предложил $3.80 за штуку при заказе от 100 шт, срок 10 дней"
                className="w-full p-2.5 border rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Дополнительные пометки по поставщику</label>
              <textarea
                rows={2}
                value={supplierForm.supplier_notes}
                onChange={(e) => setSupplierForm({ ...supplierForm, supplier_notes: e.target.value })}
                placeholder="Надёжность, нюансы по доставке, общению..."
                className="w-full p-2.5 border rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                value={supplierForm.contact_person}
                onChange={(e) => setSupplierForm({ ...supplierForm, contact_person: e.target.value })}
                placeholder="Контактное лицо"
                className="p-2 border rounded-xl"
              />
              <input
                value={supplierForm.city}
                onChange={(e) => setSupplierForm({ ...supplierForm, city: e.target.value })}
                placeholder="Город (напр. Shenzhen)"
                className="p-2 border rounded-xl"
              />
              <input
                value={supplierForm.wechat}
                onChange={(e) => setSupplierForm({ ...supplierForm, wechat: e.target.value })}
                placeholder="WeChat"
                className="p-2 border rounded-xl"
              />
              <input
                value={supplierForm.whatsapp}
                onChange={(e) => setSupplierForm({ ...supplierForm, whatsapp: e.target.value })}
                placeholder="WhatsApp"
                className="p-2 border rounded-xl"
              />
            </div>

            <input
              value={supplierForm.alibaba_url}
              onChange={(e) => setSupplierForm({ ...supplierForm, alibaba_url: e.target.value })}
              placeholder="Ссылка на Alibaba"
              className="w-full p-2 border rounded-xl"
            />

            <button className="w-full py-2.5 bg-blue-950 text-white text-sm font-bold rounded-xl">
              Сохранить поставщика
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
