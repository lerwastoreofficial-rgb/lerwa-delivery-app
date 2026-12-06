"use client";

import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

export default function LerwaDeliveryApp() {
  const [partner, setPartner] = useState<any>(null);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [lang, setLang] = useState<"hi" | "en">("hi");

  const [logoError, setLogoError] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  const [orders, setOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [activeTab, setActiveTab] = useState<"pickup" | "out" | "return_exchange" | "delivered">("pickup");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Local map of orderId -> YYYY-MM-DD when marked delivered on this device
  const [deliveredDateMap, setDeliveredDateMap] = useState<Record<string, string>>({});

  // Live current date key (auto-updates at midnight 12:00 AM)
  const getTodayStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const [todayKey, setTodayKey] = useState<string>(getTodayStr);
  const [showCodHistory, setShowCodHistory] = useState(false);
  const [historyDate, setHistoryDate] = useState<string>("");

  const [scanInput, setScanInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const scannerRef = useRef<any>(null);

  const toLocalYMD = (raw?: string | Date | null) => {
    if (!raw) return "";
    const d = new Date(raw);
    if (isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const getOrderDeliveredDay = (order: any) => {
    if (deliveredDateMap[order.id]) return deliveredDateMap[order.id];
    const raw = order.delivered_at || order.updated_at || order.created_at;
    return toLocalYMD(raw);
  };

  useEffect(() => {
    const saved = localStorage.getItem("lerwa_delivery_partner");
    if (saved) {
      try {
        setPartner(JSON.parse(saved));
      } catch {}
    }
    const savedDates = localStorage.getItem("lerwa_delivered_dates");
    if (savedDates) {
      try {
        setDeliveredDateMap(JSON.parse(savedDates));
      } catch {}
    }
  }, []);

  // Auto-reset at midnight (12:00 AM)
  useEffect(() => {
    const timer = setInterval(() => {
      const latest = getTodayStr();
      setTodayKey((prev) => (prev !== latest ? latest : prev));
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (partner) fetchOrders();
  }, [partner]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    if (profileOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [profileOpen]);

  const fetchOrders = async () => {
    setLoadingOrders(true);
    const { data } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    setOrders(Array.isArray(data) ? data : []);
    setLoadingOrders(false);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    const cleanPhone = phone.trim().replace(/\D/g, "");

    const { data, error } = await supabase
      .from("delivery_partners")
      .select("*")
      .eq("phone", cleanPhone)
      .eq("password", password.trim())
      .maybeSingle();

    setLoginLoading(false);
    if (error) {
      setLoginError(error.message);
      return;
    }
    if (!data) {
      setLoginError(
        lang === "hi"
          ? "गलत मोबाइल नंबर या पासवर्ड! एडमिन ऐप से बनी ID डालें।"
          : "Invalid mobile number or password!"
      );
      return;
    }
    if (data.status === "blocked") {
      setLoginError(
        lang === "hi"
          ? "आपका अकाउंट एडमिन द्वारा ब्लॉक किया गया है।"
          : "Your account is blocked by Admin."
      );
      return;
    }

    localStorage.setItem("lerwa_delivery_partner", JSON.stringify(data));
    setPartner(data);
  };

  const handleLogout = () => {
    localStorage.removeItem("lerwa_delivery_partner");
    setProfileOpen(false);
    setShowChangePwd(false);
    setPartner(null);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (!oldPwd.trim() || !newPwd.trim() || !confirmPwd.trim()) {
      setPwdFeedback({
        type: "err",
        msg: lang === "hi" ? "कृपया तीनों बॉक्स भरें।" : "Please fill all three fields.",
      });
      return;
    }

    if (oldPwd.trim() !== String(partner?.password || "").trim()) {
      setPwdFeedback({
        type: "err",
        msg: lang === "hi" ? "पुराना पासवर्ड गलत है!" : "Old password is incorrect!",
      });
      return;
    }

    if (newPwd.trim().length < 4) {
      setPwdFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "नया पासवर्ड कम से कम 4 अक्षरों का रखें।"
            : "New password must be at least 4 characters.",
      });
      return;
    }

    if (newPwd.trim() !== confirmPwd.trim()) {
      setPwdFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "दोनों नए पासवर्ड आपस में मेल नहीं खा रहे!"
            : "New passwords do not match!",
      });
      return;
    }

    setPwdLoading(true);
    const { error } = await supabase
      .from("delivery_partners")
      .update({ password: newPwd.trim() })
      .eq("id", partner.id);

    setPwdLoading(false);

    if (error) {
      setPwdFeedback({ type: "err", msg: error.message });
      return;
    }

    const updatedPartner = { ...partner, password: newPwd.trim() };
    localStorage.setItem("lerwa_delivery_partner", JSON.stringify(updatedPartner));
    setPartner(updatedPartner);
    setOldPwd("");
    setNewPwd("");
    setConfirmPwd("");
    setPwdFeedback({
      type: "ok",
      msg:
        lang === "hi"
          ? "✅ पासवर्ड सफलतापूर्वक बदल दिया गया है!"
          : "✅ Password changed successfully!",
    });
  };

  const getBucket = (statusRaw: string) => {
    const s = String(statusRaw || "").toLowerCase().trim();
    if (s === "delivered" || s === "returned_to_shop") return "delivered";
    if (s === "out_for_delivery" || s === "out for delivery") return "out";
    if (
      s.includes("return") ||
      s.includes("exchange") ||
      s === "picked_up_return"
    ) {
      return "return_exchange";
    }
    return "pickup";
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    setUpdatingId(orderId);
    const nowIso = new Date().toISOString();
    const currentDay = getTodayStr();

    if (newStatus === "delivered" || newStatus === "returned_to_shop") {
      const nextMap = { ...deliveredDateMap, [orderId]: currentDay };
      setDeliveredDateMap(nextMap);
      localStorage.setItem("lerwa_delivered_dates", JSON.stringify(nextMap));
    }

    // Try updating with delivered_at & updated_at, fallback cleanly if columns don't exist
    const { error } = await supabase
      .from("orders")
      .update({
        status: newStatus,
        delivery_partner_id: partner?.id || null,
        delivery_partner_name: partner?.name || "",
        delivered_at: newStatus === "delivered" ? nowIso : undefined,
        updated_at: nowIso,
      })
      .eq("id", orderId);

    if (error) {
      const { error: err2 } = await supabase
        .from("orders")
        .update({
          status: newStatus,
          delivery_partner_id: partner?.id || null,
          delivery_partner_name: partner?.name || "",
        })
        .eq("id", orderId);

      if (err2) {
        await supabase.from("orders").update({ status: newStatus }).eq("id", orderId);
      }
    }

    setUpdatingId(null);
    await fetchOrders();
  };

  const processScanOrId = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase().replace(/^#/, "");
    if (!clean) return;

    const matched = orders.find((o) => {
      const idStr = String(o.id || "").toUpperCase();
      const shortId = idStr.slice(0, 8);
      const orderNum = String(o.order_number || "").toUpperCase();
      return idStr === clean || shortId === clean || orderNum === clean || idStr.startsWith(clean);
    });

    if (!matched) {
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? `ऑर्डर ID "${clean}" नहीं मिला! सही ID या QR स्कैन करें।`
            : `Order ID "${clean}" not found!`,
      });
      return;
    }

    const bucket = getBucket(matched.status);
    const s = String(matched.status || "").toLowerCase();

    if (bucket === "pickup") {
      await updateOrderStatus(matched.id, "out_for_delivery");
      setActiveTab("out");
      setShowCodHistory(false);
      setScanFeedback({
        type: "ok",
        msg:
          lang === "hi"
            ? `✓ #${String(matched.id).slice(0, 8)} दुकान से पिकअप हो गया (Out for Delivery)`
            : `✓ #${String(matched.id).slice(0, 8)} picked up from shop`,
      });
    } else if (bucket === "out") {
      await updateOrderStatus(matched.id, "delivered");
      setActiveTab("delivered");
      setShowCodHistory(false);
      setScanFeedback({
        type: "ok",
        msg:
          lang === "hi"
            ? `✅ #${String(matched.id).slice(0, 8)} सफलतापूर्वक डिलीवर हो गया!`
            : `✅ #${String(matched.id).slice(0, 8)} marked as Delivered!`,
      });
    } else if (bucket === "return_exchange") {
      if (s === "picked_up_return") {
        await updateOrderStatus(matched.id, "returned_to_shop");
        setActiveTab("delivered");
        setShowCodHistory(false);
        setScanFeedback({
          type: "ok",
          msg:
            lang === "hi"
              ? `✅ #${String(matched.id).slice(0, 8)} दुकान (Lerwa Fashion) पर जमा हो गया!`
              : `✅ #${String(matched.id).slice(0, 8)} dropped off at shop!`,
        });
      } else {
        await updateOrderStatus(matched.id, "picked_up_return");
        setActiveTab("return_exchange");
        setShowCodHistory(false);
        setScanFeedback({
          type: "ok",
          msg:
            lang === "hi"
              ? `✓ #${String(matched.id).slice(0, 8)} कस्टमर से पिकअप हो गया — अब दुकान पर जमा करें`
              : `✓ #${String(matched.id).slice(0, 8)} picked up from customer`,
        });
      }
    } else {
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? `यह ऑर्डर (#${String(matched.id).slice(0, 8)}) पहले ही पूरा हो चुका है।`
            : `Order #${String(matched.id).slice(0, 8)} is already completed.`,
      });
    }

    setScanInput("");
  };

  useEffect(() => {
    if (!scannerOpen) {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (cancelled) return;
      const qr = new Html5Qrcode("lerwa-qr-reader");
      scannerRef.current = qr;
      qr.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          setScannerOpen(false);
          processScanOrId(decodedText);
        },
        () => {}
      ).catch(() => {
        setScanFeedback({
          type: "err",
          msg:
            lang === "hi"
              ? "कैमरा अनुमति नहीं मिली — नीचे Order ID टाइप करके Verify दबाएं।"
              : "Camera permission unavailable — enter Order ID below.",
        });
        setScannerOpen(false);
      });
    });

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [scannerOpen]);

  const buildWhatsAppLink = (order: any) => {
    const rawPhone = String(order.customer_phone || order.phone || "").replace(/\D/g, "");
    const fullPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
    const shortId = String(order.id || "").slice(0, 8);
    const custName = order.customer_name || "Customer";
    const bucket = getBucket(order.status);

    let text = `Hi ${custName}, Lerwa Store se aapka order #${shortId} (${
      order.product_name || order.title || "Item"
    }) delivery ke liye aa raha hai.`;

    if (bucket === "return_exchange") {
      text = `Hi ${custName}, Lerwa Store se aapke Return/Exchange order #${shortId} (${
        order.product_name || order.title || "Item"
      }) ke pickup ke liye aa rahe hain.`;
    }
    return `https://wa.me/${fullPhone}?text=${encodeURIComponent(text)}`;
  };

  if (!partner) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4 font-sans">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl p-6 shadow-xl space-y-5"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold px-3 py-1 rounded-full bg-amber-100 text-amber-800">
              DELIVERY PARTNER
            </span>
            <button
              type="button"
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}
              className="px-3 py-1 rounded-full border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50 cursor-pointer"
            >
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
          </div>

          <div className="text-center space-y-1">
            {!logoError ? (
              <img
                src="/logo.png"
                alt="Lerwa Store Logo"
                onError={() => setLogoError(true)}
                className="w-16 h-16 mx-auto rounded-2xl object-contain bg-white border border-slate-200 p-1 shadow-md"
              />
            ) : (
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500 text-white font-black text-xl flex items-center justify-center shadow-md">
                LS
              </div>
            )}
            <h1 className="text-xl font-black tracking-tight text-slate-900 pt-2">
              LERWA STORE
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              {lang === "hi"
                ? "डिलीवरी पार्टनर लॉगिन (मोबाइल नंबर और पासवर्ड)"
                : "Delivery Partner Mobile & Password Login"}
            </p>
          </div>

          {loginError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl">
              {loginError}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">
                {lang === "hi" ? "मोबाइल नंबर" : "Mobile Number"}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10 अंकों का मोबाइल नंबर"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm font-semibold focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">
                {lang === "hi" ? "पासवर्ड" : "Password"}
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm font-semibold focus:outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm shadow-md cursor-pointer transition"
            >
              {loginLoading
                ? lang === "hi"
                  ? "लॉगिन हो रहा है..."
                  : "Logging in..."
                : lang === "hi"
                ? "लॉगिन करें →"
                : "Login to Dashboard →"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const pickupOrders = orders.filter((o) => getBucket(o.status) === "pickup");
  const outOrders = orders.filter((o) => getBucket(o.status) === "out");
  const returnExchangeOrders = orders.filter((o) => getBucket(o.status) === "return_exchange");

  // इस डिलीवरी बॉय से जुड़े डिलीवर ऑर्डर्स (या बिना partner_id वाले पुराने ऑर्डर्स)
  const myDeliveredOrders = orders.filter((o) => {
    if (getBucket(o.status) !== "delivered") return false;
    if (o.delivery_partner_id && partner?.id) {
      return String(o.delivery_partner_id) === String(partner.id);
    }
    return true;
  });

  // 1. केवल आज (Current Date: todayKey) का COD और डिलीवर
  const todayDeliveredOrders = myDeliveredOrders.filter(
    (o) => getOrderDeliveredDay(o) === todayKey
  );

  // 2. आज से पहले (Past Dates < todayKey) का सारा COD और डिलीवर (केवल History में दिखेगा)
  const pastDeliveredOrders = myDeliveredOrders.filter(
    (o) => getOrderDeliveredDay(o) !== todayKey
  );

  const calcCodSum = (list: any[]) =>
    list.reduce((sum, o) => {
      const s = String(o.status || "").toLowerCase();
      if (s === "returned_to_shop") return sum;
      const isCod = !o.payment_method || String(o.payment_method).toLowerCase().includes("cod");
      return isCod ? sum + Number(o.total_amount || o.price || 0) : sum;
    }, 0);

  const todayCodCollected = calcCodSum(todayDeliveredOrders);

  // History सेक्शन के अंदर चुनी गई तारीख़ (या आज से पहले के सभी दिन)
  const historyFilteredOrders = historyDate
    ? pastDeliveredOrders.filter((o) => getOrderDeliveredDay(o) === historyDate)
    : pastDeliveredOrders;
  const historyCodTotal = calcCodSum(historyFilteredOrders);

  const visibleOrders =
    activeTab === "pickup"
      ? pickupOrders
      : activeTab === "out"
      ? outOrders
      : activeTab === "return_exchange"
      ? returnExchangeOrders
      : showCodHistory
      ? historyFilteredOrders
      : todayDeliveredOrders;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 font-sans">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2.5">
          {!logoError ? (
            <img
              src="/logo.png"
              alt="Lerwa Store Logo"
              onError={() => setLogoError(true)}
              className="w-9 h-9 rounded-full object-contain bg-white border border-slate-200 p-0.5"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-amber-500 text-white font-black text-sm flex items-center justify-center">
              LS
            </div>
          )}
          <div>
            <div className="font-black text-sm text-slate-900 leading-tight">
              LERWA STORE
            </div>
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              DELIVERY APP
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setLang(lang === "hi" ? "en" : "hi")}
            className="px-2.5 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            {lang === "hi" ? "हिंदी" : "EN"}
          </button>
          <button
            onClick={fetchOrders}
            className="px-2.5 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            {loadingOrders ? "..." : "↻"}
          </button>

          {/* Top-Right Profile Section */}
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => {
                setProfileOpen(!profileOpen);
                setPwdFeedback(null);
              }}
              className="flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full bg-slate-900 text-white text-xs font-bold cursor-pointer shadow-xs"
            >
              <span className="w-6 h-6 rounded-full bg-amber-500 text-white font-black text-[11px] flex items-center justify-center uppercase">
                {String(partner?.name || "P").charAt(0)}
              </span>
              <span>{lang === "hi" ? "प्रोफ़ाइल" : "Profile"}</span>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 space-y-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                      {lang === "hi" ? "डिलीवरी बॉय" : "DELIVERY BOY"}
                    </span>
                    <span className="text-[10px] font-mono font-bold text-slate-500">
                      ID: #{String(partner?.partner_code || partner?.id || "").slice(0, 8)}
                    </span>
                  </div>
                  <div className="font-black text-sm text-slate-900 pt-1">
                    {partner?.name || "Delivery Partner"}
                  </div>
                  <div className="text-xs font-bold text-slate-600">
                    📱 {partner?.phone || "-"}
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePwd(!showChangePwd);
                      setPwdFeedback(null);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer transition"
                  >
                    <span>
                      🔑 {lang === "hi" ? "पासवर्ड बदलें (Change Password)" : "Change Password"}
                    </span>
                    <span>{showChangePwd ? "▲" : "▼"}</span>
                  </button>

                  {showChangePwd && (
                    <form onSubmit={handleChangePassword} className="mt-2.5 space-y-2">
                      <input
                        type="password"
                        value={oldPwd}
                        onChange={(e) => setOldPwd(e.target.value)}
                        placeholder={lang === "hi" ? "पुराना पासवर्ड (Old Password)" : "Old Password"}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="password"
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder={lang === "hi" ? "नया पासवर्ड (New Password)" : "New Password"}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="password"
                        value={confirmPwd}
                        onChange={(e) => setConfirmPwd(e.target.value)}
                        placeholder={
                          lang === "hi"
                            ? "नया पासवर्ड दोबारा डालें (Re-enter)"
                            : "Re-enter New Password"
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold focus:outline-none focus:border-amber-500"
                      />

                      {pwdFeedback && (
                        <div
                          className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg ${
                            pwdFeedback.type === "ok"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          {pwdFeedback.msg}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={pwdLoading}
                        className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black cursor-pointer shadow-xs"
                      >
                        {pwdLoading
                          ? lang === "hi"
                            ? "सेव हो रहा है..."
                            : "Updating..."
                          : lang === "hi"
                          ? "Confirm करें"
                          : "Confirm"}
                      </button>
                    </form>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black cursor-pointer transition shadow-xs"
                >
                  🚪 {lang === "hi" ? "लॉगआउट करें (Logout)" : "Logout"}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-md mx-auto p-4 space-y-4">
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-extrabold text-amber-800 uppercase">
              {lang === "hi" ? "डिलीवरी पार्टनर" : "DELIVERY PARTNER"}
            </div>
            <div className="font-black text-sm text-slate-900">
              {partner.name} • {partner.phone}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black">
            ● ACTIVE
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800">
              {lang === "hi"
                ? "📷 QR स्कैन या Order ID से पिकअप / डिलीवर करें"
                : "📷 Scan QR or Enter Order ID"}
            </span>
            <button
              type="button"
              onClick={() => setScannerOpen(!scannerOpen)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-black cursor-pointer"
            >
              {scannerOpen
                ? lang === "hi"
                  ? "✕ बंद करें"
                  : "✕ Close"
                : lang === "hi"
                ? "📷 कैमरा स्कैन"
                : "📷 Scan QR"}
            </button>
          </div>

          {scannerOpen && (
            <div className="rounded-xl overflow-hidden border border-slate-300 bg-black">
              <div id="lerwa-qr-reader" className="w-full" />
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && processScanOrId(scanInput)}
              placeholder={
                lang === "hi"
                  ? "Order ID डालें (उदा. 8A12F4...)"
                  : "Enter Order ID..."
              }
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold uppercase focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => processScanOrId(scanInput)}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black cursor-pointer"
            >
              Verify
            </button>
          </div>

          {scanFeedback && (
            <div
              className={`text-xs font-bold px-3 py-2 rounded-xl ${
                scanFeedback.type === "ok"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-red-50 text-red-700 border border-red-200"
              }`}
            >
              {scanFeedback.msg}
            </div>
          )}
        </div>

        <div>
          <div className="text-[11px] font-extrabold text-slate-500 uppercase mb-2 tracking-wider">
            {lang === "hi" ? "ऑर्डर डैशबोर्ड" : "ORDER DASHBOARD"}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => {
                setActiveTab("pickup");
                setShowCodHistory(false);
              }}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "pickup"
                  ? "bg-amber-100 border-amber-400 shadow-xs"
                  : "bg-amber-50/60 border-amber-200"
              }`}
            >
              <div className="text-2xl font-black text-slate-900">{pickupOrders.length}</div>
              <div className="text-[11px] font-extrabold text-slate-700 mt-0.5">
                {lang === "hi" ? "दुकान से पिकअप" : "PICKUP READY"}
              </div>
            </button>

            <button
              onClick={() => {
                setActiveTab("out");
                setShowCodHistory(false);
              }}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "out"
                  ? "bg-sky-100 border-sky-400 shadow-xs"
                  : "bg-sky-50/60 border-sky-200"
              }`}
            >
              <div className="text-2xl font-black text-slate-900">{outOrders.length}</div>
              <div className="text-[11px] font-extrabold text-slate-700 mt-0.5">
                {lang === "hi" ? "रास्ते में (डिलीवरी)" : "OUT FOR DELIVERY"}
              </div>
            </button>

            <button
              onClick={() => {
                setActiveTab("return_exchange");
                setShowCodHistory(false);
              }}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "return_exchange"
                  ? "bg-rose-100 border-rose-400 shadow-xs"
                  : "bg-rose-50/60 border-rose-200"
              }`}
            >
              <div className="text-2xl font-black text-rose-900">
                {returnExchangeOrders.length}
              </div>
              <div className="text-[11px] font-extrabold text-rose-800 mt-0.5">
                {lang === "hi" ? "रिटर्न / एक्सचेंज पिकअप" : "RETURN / EXCHANGE"}
              </div>
            </button>

            {/* TODAY ONLY COD & DELIVERED (Resets to ₹0 at 12:00 AM) */}
            <div
              onClick={() => {
                setActiveTab("delivered");
                setShowCodHistory(false);
              }}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "delivered" && !showCodHistory
                  ? "bg-emerald-100 border-emerald-400 shadow-xs"
                  : "bg-emerald-50/60 border-emerald-200"
              }`}
            >
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">
                  {todayDeliveredOrders.length}
                </span>
                <span className="text-xs font-black text-emerald-800">
                  ₹{todayCodCollected}
                </span>
              </div>
              <div className="text-[11px] font-extrabold text-slate-700 mt-0.5">
                {lang === "hi" ? "आज का डिलीवर व COD" : "TODAY DELIVERED & COD"}
              </div>
              <div className="text-[10px] font-bold text-emerald-700 mt-0.5">
                📅 {todayKey}
              </div>
            </div>
          </div>
        </div>

        {/* COD Section Header + History Toggle (Visible when 4th card is clicked) */}
        {activeTab === "delivered" && (
          <div className="bg-white border border-emerald-300 rounded-2xl p-3.5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-slate-900">
                  {showCodHistory
                    ? lang === "hi"
                      ? "📜 पिछला COD व डिलीवरी हिस्ट्री"
                      : "📜 Past COD & Delivery History"
                    : lang === "hi"
                    ? `💰 आज का COD कैश (${todayKey})`
                    : `💰 Today's COD Cash (${todayKey})`}
                </div>
                <div className="text-[11px] font-bold text-emerald-700">
                  {showCodHistory
                    ? `${lang === "hi" ? "कुल पिछला COD:" : "Past COD Total:"} ₹${historyCodTotal} (${historyFilteredOrders.length})`
                    : `${lang === "hi" ? "आज कलेक्टेड:" : "Collected Today:"} ₹${todayCodCollected} (${todayDeliveredOrders.length})`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCodHistory((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                  showCodHistory
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-900 text-white"
                }`}
              >
                {showCodHistory
                  ? lang === "hi"
                    ? "← आज का COD देखें"
                    : "← Today's COD"
                  : lang === "hi"
                  ? `📜 History (${pastDeliveredOrders.length})`
                  : `📜 History (${pastDeliveredOrders.length})`}
              </button>
            </div>

            {showCodHistory && (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <input
                  type="date"
                  value={historyDate}
                  max={todayKey}
                  onChange={(e) => setHistoryDate(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setHistoryDate("")}
                  className={`px-3 py-2 rounded-xl text-xs font-black cursor-pointer border ${
                    historyDate === ""
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {lang === "hi" ? "सभी पिछला" : "All Past"}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3 pt-1">
          {visibleOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500 font-semibold">
              {activeTab === "delivered" && showCodHistory
                ? lang === "hi"
                  ? "आज से पहले का कोई पुराना COD रिकॉर्ड नहीं मिला।"
                  : "No past COD records found before today."
                : activeTab === "delivered"
                ? lang === "hi"
                  ? "आज अभी तक कोई डिलीवरी नहीं हुई है (आज का COD: ₹0)।"
                  : "No deliveries completed today yet (Today's COD: ₹0)."
                : lang === "hi"
                ? "इस सेक्शन में अभी कोई ऑर्डर नहीं है।"
                : "No orders in this section right now."}
            </div>
          ) : (
            visibleOrders.map((o) => {
              const amount = o.total_amount || o.price || 0;
              const isCod =
                !o.payment_method || String(o.payment_method).toLowerCase().includes("cod");
              const custPhone = o.customer_phone || o.phone || "";
              const s = String(o.status || "").toLowerCase();
              const isExchange = s.includes("exchange");

              return (
                <div
                  key={o.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono font-black text-slate-500">
                          #{String(o.id).slice(0, 8)}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">
                          - Lerwa Fashion
                        </span>
                      </div>
                      <h3 className="font-black text-sm text-slate-900 mt-0.5">
                        {o.product_name || o.title || "Garment Order"}
                      </h3>
                      <div className="text-xs text-slate-500 font-semibold">
                        Qty: {o.quantity || 1} • {getOrderDeliveredDay(o)}
                      </div>
                    </div>

                    {activeTab === "return_exchange" ? (
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-black ${
                          isExchange
                            ? "bg-purple-100 text-purple-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {isExchange ? "EXCHANGE" : "RETURN"}
                      </span>
                    ) : (
                      <span
                        className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                          isCod
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {isCod ? `COD ₹${amount}` : `PAID ₹${amount}`}
                      </span>
                    )}
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        👤 {o.customer_name || "Customer"}
                      </span>
                      {custPhone && (
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`tel:${custPhone}`}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                          >
                            📞 Call
                          </a>
                          <a
                            href={buildWhatsAppLink(o)}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px]"
                          >
                            💬 WhatsApp Hi
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="text-slate-600 font-medium">
                      📍 {o.address || o.delivery_address || "Pathrol / Madhupur"}
                      {o.pincode ? ` - ${o.pincode}` : ""}
                    </div>
                  </div>

                  {activeTab === "pickup" && (
                    <button
                      onClick={() => updateOrderStatus(o.id, "out_for_delivery")}
                      disabled={updatingId === o.id}
                      className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs cursor-pointer shadow-xs"
                    >
                      {updatingId === o.id
                        ? "..."
                        : lang === "hi"
                        ? "📦 दुकान से पिकअप कन्फर्म करें →"
                        : "📦 Confirm Shop Pickup →"}
                    </button>
                  )}

                  {activeTab === "out" && (
                    <button
                      onClick={() => updateOrderStatus(o.id, "delivered")}
                      disabled={updatingId === o.id}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer shadow-xs"
                    >
                      {updatingId === o.id
                        ? "..."
                        : lang === "hi"
                        ? "✅ डिलीवर पूरा हुआ (Mark Delivered)"
                        : "✅ Mark as Delivered"}
                    </button>
                  )}

                  {activeTab === "return_exchange" && (
                    <>
                      {s === "picked_up_return" ? (
                        <button
                          onClick={() => updateOrderStatus(o.id, "returned_to_shop")}
                          disabled={updatingId === o.id}
                          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs cursor-pointer shadow-xs"
                        >
                          {updatingId === o.id
                            ? "..."
                            : lang === "hi"
                            ? "🏪 दुकान (Lerwa Fashion) पर वापस जमा करें →"
                            : "🏪 Confirm Drop-Off at Shop →"}
                        </button>
                      ) : (
                        <button
                          onClick={() => updateOrderStatus(o.id, "picked_up_return")}
                          disabled={updatingId === o.id}
                          className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer shadow-xs"
                        >
                          {updatingId === o.id
                            ? "..."
                            : lang === "hi"
                            ? "🔄 कस्टमर से पिकअप कन्फर्म करें →"
                            : "🔄 Confirm Customer Pickup →"}
                        </button>
                      )}
                    </>
                  )}

                  {activeTab === "delivered" && (
                    <div className="text-center py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-black">
                      {s === "returned_to_shop"
                        ? "✓ दुकान पर वापस जमा हो चुका है"
                        : "✓ सफलतापूर्वक डिलीवर हो चुका है"}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}