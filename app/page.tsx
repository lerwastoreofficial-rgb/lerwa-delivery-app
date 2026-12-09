"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { supabase } from "../lib/supabase";

type TabType = "recent" | "delivered" | "return_exchange" | "cancelled";

const DISPATCHED_STATUSES = new Set([
  "out_for_delivery",
  "out for delivery",
  "dispatched",
]);
const CANCELLED_STATUSES = new Set(["cancelled", "canceled", "rejected", "void"]);

const DELIVERY_QR_PREFIX = "LERWA_DELIVERY_QR";

const buildDeliveryQrPayload = (orderId: string) => {
  const cleanId = String(orderId || "").trim();
  let hash = 2166136261;
  const seed = `${DELIVERY_QR_PREFIX}:${cleanId.toUpperCase()}:LERWA_STORE_SECRET`;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const sig = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return `${DELIVERY_QR_PREFIX}|${cleanId}|${sig}`;
};

const verifyAndExtractDeliveryQr = (rawCode: string): string | null => {
  const trimmed = String(rawCode || "").trim();
  if (!trimmed) return null;

  if (trimmed.toUpperCase().startsWith(`${DELIVERY_QR_PREFIX}|`)) {
    const parts = trimmed.split("|");
    if (parts.length < 3) return null;
    const orderId = String(parts[1] || "").trim();
    const sig = String(parts[2] || "").trim().toUpperCase();
    if (!orderId || !sig) return null;
    const expectedFull = buildDeliveryQrPayload(orderId);
    const expectedSig = expectedFull.split("|")[2];
    if (sig !== expectedSig) return null;
    return orderId.toUpperCase();
  }

  return null;
};

const formatDateObj = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

const getSafeTodayStr = () => {
  if (typeof window === "undefined") return "2026-12-09";
  return formatDateObj(new Date());
};

const getSafeSixMonthsAgoStr = () => {
  if (typeof window === "undefined") return "2026-06-09";
  const n = new Date();
  const sixAgo = new Date(n.getFullYear(), n.getMonth() - 6, n.getDate());
  return formatDateObj(sixAgo);
};

const getOrderDay = (o: any) => {
  const raw = o.delivered_at || o.updated_at || o.created_at;
  if (!raw) return "";
  const d = new Date(raw);
  return isNaN(d.getTime()) ? "" : formatDateObj(d);
};

const formatOrderDate = (o: any) => {
  const raw = o.delivered_at || o.updated_at || o.created_at;
  if (!raw) return "";
  const d = new Date(raw);
  return isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
};

export default function LerwaDeliveryApp() {
  const [partner, setPartner] = useState<any>(null);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [lang, setLang] = useState<"hi" | "en">("hi");

  const [logoError, setLogoError] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [earningOpen, setEarningOpen] = useState(false);
  const [earningFilter, setEarningFilter] = useState<"today" | "7days" | "date">(
    "today"
  );
  const [earningFrom, setEarningFrom] = useState("2026-06-09");
  const [earningTo, setEarningTo] = useState("2026-12-09");

  const [showChangePwd, setShowChangePwd] = useState(false);
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [showOldPwd, setShowOldPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  const [orders, setOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>("recent");
  const [codModalOpen, setCodModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<"today" | "7days" | "date">(
    "today"
  );
  const [historyFrom, setHistoryFrom] = useState("2026-06-09");
  const [historyTo, setHistoryTo] = useState("2026-12-09");

  const [scannedOrderId, setScannedOrderId] = useState<string | null>(null);
  const [scannedIds, setScannedIds] = useState<string[]>([]);
  const [pickupDoneIds, setPickupDoneIds] = useState<string[]>([]);
  const [recentOutIds, setRecentOutIds] = useState<string[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [todayIds, setTodayIds] = useState<string[]>([]);
  const [todayKey, setTodayKey] = useState("2026-12-09");
  const [sixMonthsMinKey, setSixMonthsMinKey] = useState("2026-06-09");

  const [scanActionModal, setScanActionModal] = useState<{
    order: any;
    step: "pickup" | "delivery";
  } | null>(null);

  const [scanInput, setScanInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);
  const scannerRef = useRef<any>(null);
  const scanLockRef = useRef<boolean>(false);

  const persistList = (key: string, ids: string[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(Array.from(new Set(ids))));
    } catch {}
  };

  useEffect(() => {
    const tStr = getSafeTodayStr();
    const sStr = getSafeSixMonthsAgoStr();
    setTodayKey(tStr);
    setSixMonthsMinKey(sStr);
    setEarningFrom(sStr);
    setEarningTo(tStr);
    setHistoryFrom(sStr);
    setHistoryTo(tStr);

    const saved = localStorage.getItem("lerwa_delivery_partner");
    if (saved) {
      try {
        setPartner(JSON.parse(saved));
      } catch {}
    }

    try {
      const savedPickups = localStorage.getItem("lerwa_picked_up_orders");
      if (savedPickups) {
        const parsed = JSON.parse(savedPickups);
        if (Array.isArray(parsed)) setPickupDoneIds(parsed.map(String));
      }
    } catch {}

    try {
      const savedRecentOut = localStorage.getItem("lerwa_recent_out_orders");
      if (savedRecentOut) {
        const parsed = JSON.parse(savedRecentOut);
        if (Array.isArray(parsed)) setRecentOutIds(parsed.map(String));
      }
    } catch {}

    try {
      const savedToday = localStorage.getItem(`lerwa_today_delivered_${tStr}`);
      if (savedToday) {
        const parsed = JSON.parse(savedToday);
        if (Array.isArray(parsed)) setTodayIds(parsed.map(String));
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!partner) return;
    fetchOrders();
    const poll = setInterval(() => {
      fetchOrders();
    }, 8000);
    const timer = setInterval(() => {
      const localDay = getSafeTodayStr();
      const sStr = getSafeSixMonthsAgoStr();
      setSixMonthsMinKey(sStr);
      setTodayKey((prev) => {
        if (prev !== localDay) {
          setTodayIds([]);
          return localDay;
        }
        return prev;
      });
    }, 15000);
    return () => {
      clearInterval(poll);
      clearInterval(timer);
    };
  }, [partner]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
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
    const list = Array.isArray(data) ? data : [];
    setOrders(list);
    setLoadingOrders(false);
    return list;
  };

  const isDeliveryCancelled = (statusRaw: string) => {
    const s = String(statusRaw || "")
      .toLowerCase()
      .trim();
    return (
      CANCELLED_STATUSES.has(s) || s.includes("cancel") || s.includes("reject")
    );
  };

  const isPickupCompleted = (order: any) => {
    const idStr = String(order.id);
    if (pickupDoneIds.includes(idStr)) return true;
    if (order.picked_up_at || order.pickup_confirmed) return true;
    const stage = String(order.qr_stage || "")
      .toUpperCase()
      .trim();
    if (stage === "OUT_FOR_DELIVERY" || stage === "DELIVERED") return true;
    const s = String(order.status || "")
      .toLowerCase()
      .trim();
    return (
      s === "out_for_delivery" ||
      s === "out for delivery" ||
      s === "delivered" ||
      s === "returned_to_shop" ||
      s === "picked_up_return"
    );
  };

  const getBucket = (order: any) => {
    const s = String(order?.status || "")
      .toLowerCase()
      .trim();
    if (!s) return "pickup";
    if (isDeliveryCancelled(s)) return "cancelled";
    if (s === "delivered" || s === "returned_to_shop") return "delivered";
    if (
      s.includes("return") ||
      s.includes("exchange") ||
      s === "picked_up_return"
    ) {
      return "return_exchange";
    }
    if (DISPATCHED_STATUSES.has(s) && isPickupCompleted(order)) return "out";
    return "pickup";
  };

  const isAssignedToCurrentPartner = (order: any) => {
    if (!partner?.id) return false;
    return String(order.delivery_partner_id || "") === String(partner.id);
  };

  const isCodOrder = (o: any) => {
    const pm = String(o.payment_method || o.payment_type || "")
      .toLowerCase()
      .trim();
    if (!pm) return true;
    if (
      pm.includes("paid") ||
      pm.includes("online") ||
      pm.includes("prepaid") ||
      pm.includes("upi") ||
      pm.includes("card") ||
      pm.includes("razorpay")
    ) {
      return false;
    }
    return pm.includes("cod") || pm.includes("cash");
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
          ? "??? ?????? ???? ?? ???????! ????? ?? ?? ??? ID ??????"
          : "Invalid mobile number or password!"
      );
      return;
    }
    if (data.status === "blocked") {
      setLoginError(
        lang === "hi"
          ? "???? ?????? ????? ?????? ????? ???? ??? ???"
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
    setEarningOpen(false);
    setCodModalOpen(false);
    setHistoryOpen(false);
    setShowChangePwd(false);
    setScanActionModal(null);
    setScannedOrderId(null);
    setScannedIds([]);
    setPartner(null);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (!oldPwd.trim() || !newPwd.trim() || !confirmPwd.trim()) {
      setPwdFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "????? ????? ????? ?????"
            : "Please fill all three fields.",
      });
      return;
    }
    if (oldPwd.trim() !== String(partner?.password || "").trim()) {
      setPwdFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "?????? ??????? ??? ??!"
            : "Old password is incorrect!",
      });
      return;
    }
    if (newPwd.trim().length < 4) {
      setPwdFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "??? ??????? ?? ?? ?? 4 ??????? ?? ?????"
            : "New password must be at least 4 characters.",
      });
      return;
    }
    if (newPwd.trim() !== confirmPwd.trim()) {
      setPwdFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "????? ?? ??????? ??? ??? ??? ???? ?? ???!"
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
    localStorage.setItem(
      "lerwa_delivery_partner",
      JSON.stringify(updatedPartner)
    );
    setPartner(updatedPartner);
    setOldPwd("");
    setNewPwd("");
    setConfirmPwd("");
    setPwdFeedback({
      type: "ok",
      msg:
        lang === "hi"
          ? "??????? ??????????? ??? ???? ??? ??!"
          : "Password changed successfully!",
    });
  };

  const updateOrderStatus = async (
    orderId: string,
    newStatus: string,
    markPickup = false
  ): Promise<boolean> => {
    const idStr = String(orderId);
    const targetOrder = orders.find((o) => String(o.id) === idStr);
    if (!targetOrder) return false;

    const currentStatus = String(targetOrder.status || "")
      .toLowerCase()
      .trim();
    if (isDeliveryCancelled(currentStatus)) {
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "??????? ????? ?? ???????? ???? ?? ?????"
            : "Cancelled orders cannot be processed.",
      });
      return false;
    }

    if (
      newStatus === "delivered" &&
      !isPickupCompleted(targetOrder) &&
      !markPickup
    ) {
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "???? ????? ???????? ????, ??? ??????? ?? ?????!"
            : "Confirm pickup first before marking delivered!",
      });
      return false;
    }

    setUpdatingId(idStr);
    const nowIso = new Date().toISOString();
    const todayStr = getSafeTodayStr();
    const qrToken = buildDeliveryQrPayload(idStr);

    const localMeta: Record<string, any> = {
      status: newStatus,
      delivery_partner_id: partner?.id || null,
      delivery_partner_name: partner?.name || "",
      updated_at: nowIso,
    };

    if (markPickup || DISPATCHED_STATUSES.has(newStatus)) {
      localMeta.pickup_confirmed = true;
      localMeta.picked_up_at = targetOrder.picked_up_at || nowIso;
      localMeta.dispatched_at = nowIso;
      localMeta.qr_stage =
        newStatus === "delivered" ? "DELIVERED" : "OUT_FOR_DELIVERY";
      localMeta.delivery_qr_code = qrToken;

      const nextRecentOut = Array.from(new Set([...recentOutIds, idStr]));
      setRecentOutIds(nextRecentOut);
      persistList("lerwa_recent_out_orders", nextRecentOut);
    }

    if (newStatus === "delivered") {
      localMeta.pickup_confirmed = true;
      localMeta.picked_up_at = targetOrder.picked_up_at || nowIso;
      localMeta.delivered_at = nowIso;
      localMeta.qr_stage = "DELIVERED";

      const filteredRecent = recentOutIds.filter((x) => x !== idStr);
      setRecentOutIds(filteredRecent);
      persistList("lerwa_recent_out_orders", filteredRecent);

      const nextToday = Array.from(new Set([...todayIds, idStr]));
      setTodayIds(nextToday);
      persistList(`lerwa_today_delivered_${todayStr}`, nextToday);
    }

    if (isDeliveryCancelled(newStatus)) {
      localMeta.cancelled_at = nowIso;
      localMeta.qr_stage = "CANCELLED";

      const filteredRecent = recentOutIds.filter((x) => x !== idStr);
      setRecentOutIds(filteredRecent);
      persistList("lerwa_recent_out_orders", filteredRecent);
    }

    // Primary update so Customer App & Delivery App share the exact status in Supabase
    const { data: updatedRows, error } = await supabase.from("orders").update({ status: newStatus, delivery_partner_id: partner?.id || null, delivery_partner_name: partner?.name || "" }).eq("id", orderId).select();

    if (error) {
      await supabase
        .from("orders")
        .update({
          status: newStatus,
          delivery_partner_id: partner?.id || null,
          delivery_partner_name: partner?.name || "",
        })
        .eq("id", orderId);
    }

    setOrders((prev) =>
      prev.map((o) => (String(o.id) === idStr ? { ...o, ...localMeta } : o))
    );

    setUpdatingId(null);
    await fetchOrders();
    return true;
  };

  const handleConfirmPickupPopup = async (order: any) => {
    const idStr = String(order.id);
    const nextPickups = Array.from(new Set([...pickupDoneIds, idStr]));
    setPickupDoneIds(nextPickups);
    persistList("lerwa_picked_up_orders", nextPickups);

    setScannedIds((prev) => (prev.includes(idStr) ? prev : [...prev, idStr]));
    const ok = await updateOrderStatus(order.id, "out_for_delivery", true);
    if (ok) {
      setScannedOrderId(order.id);
      setActiveTab("recent");
      setScanActionModal(null);
      setScanFeedback({
        type: "ok",
        msg:
          lang === "hi"
            ? `#${idStr.slice(
                0,
                8
              )} ????? ???????? ?? ?????? ????? ??? ???? ??? — ?????? ?? ??? ?? Out for Delivery ????? ?? ??? ??!`
            : `#${idStr.slice(
                0,
                8
              )} pickup confirmed — added to Recent Orders & synced to Customer App!`,
      });
    }
  };

  const handleConfirmDeliveryPopup = async (order: any) => {
    const idStr = String(order.id);
    const ok = await updateOrderStatus(order.id, "delivered", false);
    if (ok) {
      if (String(scannedOrderId) === idStr) {
        setScannedOrderId(null);
      }
      setActiveTab("delivered");
      setScanActionModal(null);
      setScanFeedback({
        type: "ok",
        msg:
          lang === "hi"
            ? `#${idStr.slice(
                0,
                8
              )} ?????? ???????? ?? ??? — ??????/COD ????? ?? ?????? ?? ????? ????? ?? ??!`
            : `#${idStr.slice(
                0,
                8
              )} delivered — COD count & Customer App updated!`,
      });
    }
  };

  const processScanOrId = async (rawCode: string) => {
    const verifiedOrderId = verifyAndExtractDeliveryQr(rawCode);
    if (!verifiedOrderId) {
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? "?? QR ????? ???? ??! ???? Lerwa Delivery App ?? ??? ??? ????? ??? QR ?? ????? ?????"
            : "Unauthorized or invalid QR! Only Lerwa Store delivery QR codes are accepted by this app.",
      });
      return;
    }

    const latestOrders = await fetchOrders();
    const pool = latestOrders.length > 0 ? latestOrders : orders;

    const matched = pool.find((o) => {
      const idStr = String(o.id || "").toUpperCase();
      const shortId = idStr.slice(0, 8);
      const orderNum = String(o.order_number || "")
        .trim()
        .toUpperCase();
      return (
        idStr === verifiedOrderId ||
        shortId === verifiedOrderId ||
        (orderNum && orderNum === verifiedOrderId) ||
        idStr.startsWith(verifiedOrderId)
      );
    });

    if (!matched) {
      setScannedOrderId(null);
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? `????? "${verifiedOrderId}" ??????? ??? ???? ????!`
            : `Order "${verifiedOrderId}" not found!`,
      });
      return;
    }

    const matchedIdStr = String(matched.id);
    const bucket = getBucket(matched);
    const s = String(matched.status || "")
      .toLowerCase()
      .trim();
    const shortTag = `#${matchedIdStr.slice(0, 8)}`;

    if (bucket === "cancelled") {
      setScannedOrderId(matched.id);
      setActiveTab("cancelled");
      setScanFeedback({
        type: "err",
        msg:
          lang === "hi"
            ? `?? ????? (${shortTag}) ???? ?? ?????? ?? ???? ???`
            : `Order (${shortTag}) is already Cancelled.`,
      });
    } else if (!isPickupCompleted(matched)) {
      setScannedOrderId(matched.id);
      setActiveTab("recent");
      setScanActionModal({ order: matched, step: "pickup" });
      setScanFeedback(null);
    } else if (bucket === "out") {
      if (matched.delivery_partner_id && !isAssignedToCurrentPartner(matched)) {
        setScanFeedback({
          type: "err",
          msg:
            lang === "hi"
              ? `?? ????? (${shortTag}) ????? ??????? ??? ?? ??? Out for Delivery ???`
              : `Order ${shortTag} is out for delivery with another partner.`,
        });
        return;
      }
      setScannedIds((prev) =>
        prev.includes(matchedIdStr) ? prev : [...prev, matchedIdStr]
      );
      setScannedOrderId(matched.id);
      setActiveTab("recent");
      setScanActionModal({ order: matched, step: "delivery" });
      setScanFeedback(null);
    } else if (bucket === "return_exchange") {
      setScannedIds((prev) =>
        prev.includes(matchedIdStr) ? prev : [...prev, matchedIdStr]
      );
      setScannedOrderId(matched.id);
      setActiveTab("return_exchange");
      setScanFeedback({
        type: "ok",
        msg:
          lang === "hi"
            ? `??????/???????? ????? (${shortTag}) ???? — ${
                s === "picked_up_return"
                  ? "????? ?? ??? ????"
                  : "?????? ?? ????? ????"
              }?`
            : `Return/Exchange order (${shortTag}) found.`,
      });
    } else {
      setScannedOrderId(matched.id);
      setActiveTab("delivered");
      setScanFeedback({
        type: "ok",
        msg:
          lang === "hi"
            ? `????? (${shortTag}) ???? ?? ?????? ?? ???? ???`
            : `Order ${shortTag} is already delivered.`,
      });
    }

    setScanInput("");
  };

  useEffect(() => {
    if (!scannerOpen) {
      scanLockRef.current = false;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    scanLockRef.current = false;

    import("html5-qrcode")
      .then(({ Html5Qrcode }) => {
        if (cancelled) return;
        const qr = new Html5Qrcode("lerwa-qr-reader");
        scannerRef.current = qr;
        qr.start(
          { facingMode: "environment" },
          {
            fps: 15,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
              const size = Math.max(200, Math.floor(minEdge * 0.72));
              return { width: size, height: size };
            },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            if (scanLockRef.current) return;
            scanLockRef.current = true;
            setScannerOpen(false);
            processScanOrId(decodedText);
          },
          () => {}
        ).catch(() => {
          setScanFeedback({
            type: "err",
            msg:
              lang === "hi"
                ? "????? ?????? ???? ???? — ???? ??? ??????? QR ??? ????? Scan / Check ??????"
                : "Camera permission unavailable — enter valid delivery QR and click Scan / Check.",
          });
          setScannerOpen(false);
        });
      })
      .catch(() => {
        setScanFeedback({
          type: "err",
          msg:
            lang === "hi"
              ? "????? ?????? ??? ???? ?? ??? — ???? ??? ??????? QR ??? ????? Scan / Check ??????"
              : "Camera scanner unavailable — enter valid delivery QR and click Scan / Check.",
        });
        setScannerOpen(false);
      });

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [scannerOpen]);

  const handleScanCheckClick = () => {
    if (scanInput.trim()) {
      processScanOrId(scanInput);
    } else {
      setScannerOpen(true);
    }
  };

  const buildWhatsAppLink = (order: any) => {
    const rawPhone = String(
      order.customer_phone || order.phone || ""
    ).replace(/\D/g, "");
    const fullPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
    const shortId = String(order.id || "").slice(0, 8);
    const custName = order.customer_name || "Customer";
    const bucket = getBucket(order);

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

  // Persists across app close/reopen via recentOutIds + Supabase out_for_delivery state
  const recentOrders = useMemo(() => {
    return orders.filter((o) => {
      const idStr = String(o.id);
      const b = getBucket(o);
      if (b !== "out") return false;
      const inPersistedRecent = recentOutIds.includes(idStr);
      const wasScanned =
        scannedIds.includes(idStr) ||
        String(o.id) === String(scannedOrderId || "");
      return (
        isAssignedToCurrentPartner(o) || inPersistedRecent || wasScanned
      );
    });
  }, [orders, scannedIds, scannedOrderId, partner, pickupDoneIds, recentOutIds]);

  const returnExchangeOrders = useMemo(() => {
    return orders.filter(
      (o) =>
        getBucket(o) === "return_exchange" &&
        (scannedIds.includes(String(o.id)) ||
          String(o.id) === String(scannedOrderId || "") ||
          isAssignedToCurrentPartner(o))
    );
  }, [orders, scannedIds, scannedOrderId, partner, pickupDoneIds]);

  const cancelledOrders = useMemo(() => {
    return orders.filter((o) => {
      if (getBucket(o) !== "cancelled") return false;
      return (
        Boolean(o.out_for_delivery_at) ||
        Boolean(o.dispatched_at) ||
        isAssignedToCurrentPartner(o) ||
        scannedIds.includes(String(o.id))
      );
    });
  }, [orders, partner, scannedIds, pickupDoneIds]);

  const allDelivered = useMemo(() => {
    return orders.filter((o) => {
      if (getBucket(o) !== "delivered") return false;
      const idStr = String(o.id);
      return isAssignedToCurrentPartner(o) || todayIds.includes(idStr);
    });
  }, [orders, partner, pickupDoneIds, todayIds]);

  const todayDeliveredOrders = useMemo(() => {
    return allDelivered.filter((o) => {
      const idStr = String(o.id);
      if (todayIds.includes(idStr)) return true;
      const day = getOrderDay(o);
      return Boolean(todayKey && day === todayKey);
    });
  }, [allDelivered, todayIds, todayKey]);

  const todayCodDeliveredCount = useMemo(() => {
    return todayDeliveredOrders.filter((o) => isCodOrder(o)).length;
  }, [todayDeliveredOrders]);

  const todayPrepaidDeliveredCount = useMemo(() => {
    return todayDeliveredOrders.filter((o) => !isCodOrder(o)).length;
  }, [todayDeliveredOrders]);

  const todayReturnExchangeCount = useMemo(() => {
    return returnExchangeOrders.filter(
      (o) => todayKey && getOrderDay(o) === todayKey
    ).length;
  }, [returnExchangeOrders, todayKey]);

  const codCollected = todayDeliveredOrders.reduce((sum, o) => {
    const s = String(o.status || "").toLowerCase();
    if (s === "returned_to_shop") return sum;
    return isCodOrder(o)
      ? sum + Number(o.total_amount || o.price || 0)
      : sum;
  }, 0);

  const filterByRange = (
    dayStr: string,
    mode: "today" | "7days" | "date",
    fromVal: string,
    toVal: string
  ) => {
    if (!dayStr) return false;
    if (dayStr < sixMonthsMinKey) return false;

    if (mode === "today") {
      return Boolean(todayKey) && dayStr === todayKey;
    }

    if (mode === "7days") {
      const base = new Date(`${todayKey || "2026-12-09"}T00:00:00`);
      const sevenAgo = new Date(base.getTime() - 7 * 24 * 60 * 60 * 1000);
      const sevenStr = formatDateObj(sevenAgo);
      return dayStr >= sevenStr && dayStr <= (todayKey || "2026-12-09");
    }

    const start = fromVal < sixMonthsMinKey ? sixMonthsMinKey : fromVal;
    const end = toVal || todayKey || "2026-12-09";
    return dayStr >= start && dayStr <= end;
  };

  const historyOrders = useMemo(() => {
    return allDelivered.filter((o) =>
      filterByRange(getOrderDay(o), historyFilter, historyFrom, historyTo)
    );
  }, [
    allDelivered,
    historyFilter,
    historyFrom,
    historyTo,
    todayKey,
    sixMonthsMinKey,
  ]);

  const perDeliveryRate = Number(partner?.earning_per_delivery || 25);
  const perReturnRate = Number(partner?.earning_per_return || 20);

  const earningHistoryRows = useMemo(() => {
    const rows: {
      id: string;
      orderShortId: string;
      title: string;
      typeLabel: string;
      amount: number;
      day: string;
      dateLabel: string;
    }[] = [];

    for (const o of allDelivered) {
      const day = getOrderDay(o);
      if (!day) continue;
      rows.push({
        id: `del_${o.id}`,
        orderShortId: `#${String(o.id).slice(0, 8)}`,
        title: o.product_name || o.title || "Garment Order",
        typeLabel: lang === "hi" ? "???????" : "Delivery",
        amount: perDeliveryRate,
        day,
        dateLabel: formatOrderDate(o),
      });
    }

    for (const o of returnExchangeOrders) {
      const s = String(o.status || "").toLowerCase();
      if (s === "picked_up_return" || s === "returned_to_shop") {
        const day = getOrderDay(o);
        if (!day) continue;
        rows.push({
          id: `ret_${o.id}`,
          orderShortId: `#${String(o.id).slice(0, 8)}`,
          title: o.product_name || o.title || "Return / Exchange",
          typeLabel: lang === "hi" ? "?????? / ????????" : "Return / Exchange",
          amount: perReturnRate,
          day,
          dateLabel: formatOrderDate(o),
        });
      }
    }

    return rows.sort((a, b) => b.day.localeCompare(a.day));
  }, [allDelivered, returnExchangeOrders, perDeliveryRate, perReturnRate, lang]);

  const filteredEarningRows = useMemo(() => {
    return earningHistoryRows.filter((r) =>
      filterByRange(r.day, earningFilter, earningFrom, earningTo)
    );
  }, [
    earningHistoryRows,
    earningFilter,
    earningFrom,
    earningTo,
    todayKey,
    sixMonthsMinKey,
  ]);

  const totalEarningDisplay = useMemo(() => {
    return filteredEarningRows.reduce((sum, r) => sum + r.amount, 0);
  }, [filteredEarningRows]);

  const visibleOrders =
    activeTab === "recent"
      ? recentOrders
      : activeTab === "delivered"
      ? todayDeliveredOrders
      : activeTab === "return_exchange"
      ? returnExchangeOrders
      : cancelledOrders;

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
              {lang === "hi" ? "English" : "?????"}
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
                ? "??????? ??????? ????? (?????? ???? ?? ???????)"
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
                {lang === "hi" ? "?????? ????" : "Mobile Number"}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10 ????? ?? ?????? ????"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm font-semibold focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">
                {lang === "hi" ? "???????" : "Password"}
              </label>
              <div className="relative">
                <input
                  type={showLoginPwd ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 border border-slate-300 text-sm font-semibold focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPwd(!showLoginPwd)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 text-sm cursor-pointer"
                >
                  {showLoginPwd ? "??" : "???"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm shadow-md cursor-pointer transition"
            >
              {loginLoading
                ? lang === "hi"
                  ? "????? ?? ??? ??..."
                  : "Logging in..."
                : lang === "hi"
                ? "????? ???? ?"
                : "Login to Dashboard ?"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 font-sans">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-2.5 py-2.5 flex items-center justify-between gap-1.5 shadow-xs">
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {!logoError ? (
            <img
              src="/logo.png"
              alt="Lerwa Store Logo"
              onError={() => setLogoError(true)}
              className="w-8 h-8 rounded-full object-contain bg-white border border-slate-200 p-0.5 flex-shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-amber-500 text-white font-black text-xs flex items-center justify-center flex-shrink-0">
              LS
            </div>
          )}
          <div className="leading-none">
            <div className="font-black text-[12px] sm:text-sm text-slate-900 whitespace-nowrap">
              LERWA STORE
            </div>
            <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wide mt-0.5 whitespace-nowrap">
              DELIVERY APP
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => setEarningOpen(true)}
            className="px-2 py-1.5 rounded-full border border-emerald-300 bg-emerald-50 text-emerald-900 text-[11px] font-black cursor-pointer whitespace-nowrap"
          >
            My Earning
          </button>

          <button
            onClick={() => setLang(lang === "hi" ? "en" : "hi")}
            className="px-2 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer whitespace-nowrap"
          >
            {lang === "hi" ? "?????" : "EN"}
          </button>

          <button
            onClick={fetchOrders}
            className="w-7 h-7 rounded-full border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 flex items-center justify-center cursor-pointer"
          >
            {loadingOrders ? "..." : "?"}
          </button>

          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => {
                setProfileOpen(!profileOpen);
                setPwdFeedback(null);
              }}
              aria-label="Profile"
              className="w-8 h-8 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center cursor-pointer shadow-xs border border-slate-700"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="w-4 h-4"
              >
                <path
                  fillRule="evenodd"
                  d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 space-y-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                      {lang === "hi" ? "??????? ???" : "DELIVERY BOY"}
                    </span>
                    <span className="text-[10px] font-mono font-bold text-slate-500">
                      ID: #
                      {String(partner?.partner_code || partner?.id || "").slice(
                        0,
                        8
                      )}
                    </span>
                  </div>
                  <div className="font-black text-sm text-slate-900 pt-1">
                    {partner?.name || "Delivery Partner"}
                  </div>
                  <div className="text-xs font-bold text-slate-600">
                    {partner?.phone || "-"}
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
                      {lang === "hi" ? "??????? ?????" : "Change Password"}
                    </span>
                    <span>{showChangePwd ? "?" : "?"}</span>
                  </button>

                  {showChangePwd && (
                    <form
                      onSubmit={handleChangePassword}
                      className="mt-2.5 space-y-2"
                    >
                      <div className="relative">
                        <input
                          type={showOldPwd ? "text" : "password"}
                          value={oldPwd}
                          onChange={(e) => setOldPwd(e.target.value)}
                          placeholder={
                            lang === "hi" ? "?????? ???????" : "Old Password"
                          }
                          className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowOldPwd(!showOldPwd)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs cursor-pointer"
                        >
                          {showOldPwd ? "??" : "???"}
                        </button>
                      </div>

                      <div className="relative">
                        <input
                          type={showNewPwd ? "text" : "password"}
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                          placeholder={
                            lang === "hi" ? "??? ???????" : "New Password"
                          }
                          className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPwd(!showNewPwd)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs cursor-pointer"
                        >
                          {showNewPwd ? "??" : "???"}
                        </button>
                      </div>

                      <div className="relative">
                        <input
                          type={showConfirmPwd ? "text" : "password"}
                          value={confirmPwd}
                          onChange={(e) => setConfirmPwd(e.target.value)}
                          placeholder={
                            lang === "hi"
                              ? "??? ??????? ?????? ?????"
                              : "Re-enter New Password"
                          }
                          className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPwd(!showConfirmPwd)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs cursor-pointer"
                        >
                          {showConfirmPwd ? "??" : "???"}
                        </button>
                      </div>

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
                            ? "??? ?? ??? ??..."
                            : "Updating..."
                          : lang === "hi"
                          ? "Confirm ????"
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
                  {lang === "hi" ? "?????? ????" : "Logout"}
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
              {lang === "hi" ? "??????? ???????" : "DELIVERY PARTNER"}
            </div>
            <div className="font-black text-sm text-slate-900">
              {partner.name} • {partner.phone || "-"}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black">
            ? ACTIVE
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-emerald-200 rounded-2xl p-3 shadow-2xs">
            <div className="text-[10px] font-extrabold text-slate-500 uppercase">
              {lang === "hi" ? "?? ??? ???????" : "TODAY DELIVERIES"}
            </div>
            <div className="text-xl font-black text-emerald-700 mt-0.5">
              {todayDeliveredOrders.length}
            </div>
          </div>
          <div className="bg-white border border-rose-200 rounded-2xl p-3 shadow-2xs">
            <div className="text-[10px] font-extrabold text-slate-500 uppercase">
              {lang === "hi" ? "?? ?????? / ????????" : "TODAY RETURN / EXCHANGE"}
            </div>
            <div className="text-xl font-black text-rose-700 mt-0.5">
              {todayReturnExchangeCount}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800">
              {lang === "hi"
                ? "Lerwa ??? QR ????? ???? (????? / ???????)"
                : "Scan Lerwa Bill QR (Pickup / Deliver)"}
            </span>
            {scannerOpen && (
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-black cursor-pointer"
              >
                {lang === "hi" ? "? ??? ????" : "? Close"}
              </button>
            )}
          </div>

          {scannerOpen && (
            <div className="rounded-xl overflow-hidden border border-slate-300 bg-black">
              <div id="lerwa-qr-reader" className="w-full min-h-[260px]" />
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && processScanOrId(scanInput)
              }
              placeholder={
                lang === "hi"
                  ? "LERWA_DELIVERY_QR ??? ?????..."
                  : "Enter LERWA_DELIVERY_QR code..."
              }
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={handleScanCheckClick}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black cursor-pointer"
            >
              Scan / Check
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
            {lang === "hi" ? "????? ????????" : "ORDER DASHBOARD"}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setActiveTab("recent")}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "recent"
                  ? "bg-amber-100 border-amber-400 shadow-xs"
                  : "bg-amber-50/60 border-amber-200"
              }`}
            >
              <div className="text-2xl font-black text-slate-900">
                {recentOrders.length}
              </div>
              <div className="text-[11px] font-extrabold text-slate-700 mt-0.5">
                {lang === "hi" ? "?????? ?????" : "RECENT ORDERS"}
              </div>
            </button>

            <button
              onClick={() => {
                setActiveTab("delivered");
                setCodModalOpen(true);
              }}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "delivered"
                  ? "bg-emerald-100 border-emerald-400 shadow-xs"
                  : "bg-emerald-50/60 border-emerald-200"
              }`}
            >
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">
                  {todayDeliveredOrders.length}
                </span>
                <span className="text-xs font-black text-emerald-800">
                  ?{codCollected}
                </span>
              </div>
              <div className="text-[11px] font-extrabold text-slate-700 mt-0.5">
                {lang === "hi" ? "?????? ? COD ?????" : "DELIVERED & COD"}
              </div>
            </button>

            <button
              onClick={() => setActiveTab("return_exchange")}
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
                {lang === "hi" ? "?????? / ????????" : "RETURN / EXCHANGE"}
              </div>
            </button>

            <button
              onClick={() => setActiveTab("cancelled")}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                activeTab === "cancelled"
                  ? "bg-slate-200 border-slate-500 shadow-xs"
                  : "bg-slate-100/80 border-slate-200"
              }`}
            >
              <div className="text-2xl font-black text-slate-900">
                {cancelledOrders.length}
              </div>
              <div className="text-[11px] font-extrabold text-slate-800 mt-0.5">
                {lang === "hi" ? "???????" : "CANCELLED"}
              </div>
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          {visibleOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500 font-semibold">
              {activeTab === "recent"
                ? lang === "hi"
                  ? "?? ?? QR ????? ???? ????? ???????? ??????, ????? ???-?-??? ???? ? ??????"
                  : "Orders will appear here automatically after QR pickup confirmation."
                : activeTab === "cancelled"
                ? lang === "hi"
                  ? "?????? ??? ?? ????? ???? ????????"
                  : "Cancelled orders will appear here."
                : lang === "hi"
                ? "?? ?????? ??? ??? ??? ????? ???? ???"
                : "No orders in this section right now."}
            </div>
          ) : (
            visibleOrders.map((o) => {
              const amount = o.total_amount || o.price || 0;
              const isCod = isCodOrder(o);
              const custPhone = o.customer_phone || o.phone || "";
              const s = String(o.status || "")
                .toLowerCase()
                .trim();
              const isExchange = s.includes("exchange");
              const isDispatchedReady =
                DISPATCHED_STATUSES.has(s) && isPickupCompleted(o);

              return (
                <div
                  key={o.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-mono font-black text-slate-500">
                          #{String(o.id).slice(0, 8)}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">
                          - Lerwa Fashion
                        </span>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
                          {isDispatchedReady ? "Out for Delivery" : o.status}
                        </span>
                      </div>
                      <h3 className="font-black text-sm text-slate-900 mt-0.5">
                        {o.product_name || o.title || "Garment Order"}
                      </h3>
                      <div className="text-xs text-slate-700 font-bold mt-0.5">
                        {lang === "hi" ? "?????? (Qty):" : "Qty:"}{" "}
                        {o.quantity || 1}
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
                        {isCod
                          ? `${
                              activeTab === "delivered" && formatOrderDate(o)
                                ? `${formatOrderDate(o)} | COD ?`
                                : "COD ?"
                            }${amount}`
                          : `PAID ?${amount}`}
                      </span>
                    )}
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        {o.customer_name || "Customer"}
                      </span>
                      {custPhone && (
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`tel:${custPhone}`}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                          >
                            Call
                          </a>
                          <a
                            href={buildWhatsAppLink(o)}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px]"
                          >
                            WhatsApp Hi
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="text-slate-600 font-medium">
                      {o.address || o.delivery_address || "Pathrol / Madhupur"}
                      {o.pincode ? ` - ${o.pincode}` : ""}
                    </div>
                  </div>

                  {activeTab === "recent" && isDispatchedReady && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={async () => {
                          const ok = await updateOrderStatus(
                            o.id,
                            "delivered",
                            false
                          );
                          if (ok) {
                            if (String(scannedOrderId) === String(o.id)) {
                              setScannedOrderId(null);
                            }
                            setActiveTab("delivered");
                          }
                        }}
                        disabled={updatingId === o.id}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer shadow-xs"
                      >
                        {updatingId === o.id
                          ? "..."
                          : lang === "hi"
                          ? "?????? ???? ???"
                          : "Mark Delivered"}
                      </button>

                      <button
                        onClick={async () => {
                          const ok = await updateOrderStatus(
                            o.id,
                            "cancelled",
                            false
                          );
                          if (ok) {
                            setActiveTab("cancelled");
                          }
                        }}
                        disabled={updatingId === o.id}
                        className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs cursor-pointer shadow-xs"
                      >
                        {updatingId === o.id
                          ? "..."
                          : lang === "hi"
                          ? "? ??????"
                          : "? Cancel"}
                      </button>
                    </div>
                  )}

                  {activeTab === "return_exchange" && (
                    <>
                      {s === "picked_up_return" ? (
                        <button
                          onClick={() =>
                            updateOrderStatus(o.id, "returned_to_shop", false)
                          }
                          disabled={updatingId === o.id}
                          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs cursor-pointer shadow-xs"
                        >
                          {updatingId === o.id
                            ? "..."
                            : lang === "hi"
                            ? "????? (Lerwa Fashion) ?? ???? ??? ???? ?"
                            : "Confirm Drop-Off at Shop ?"}
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            updateOrderStatus(o.id, "picked_up_return", false)
                          }
                          disabled={updatingId === o.id}
                          className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer shadow-xs"
                        >
                          {updatingId === o.id
                            ? "..."
                            : lang === "hi"
                            ? "?????? ?? ????? ???????? ???? ?"
                            : "Confirm Customer Pickup ?"}
                        </button>
                      )}
                    </>
                  )}

                  {activeTab === "delivered" && (
                    <div className="text-center py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-black">
                      {s === "returned_to_shop"
                        ? "????? ?? ???? ??? ?? ???? ??"
                        : "??????????? ?????? ?? ???? ??"}
                    </div>
                  )}

                  {activeTab === "cancelled" && (
                    <div className="text-center py-1.5 rounded-xl bg-red-50 text-red-700 text-xs font-black">
                      {lang === "hi" ? "???????" : "CANCELLED"}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </main>

      {scanActionModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <span
                className={`text-[11px] font-black px-2.5 py-1 rounded-full ${
                  scanActionModal.step === "pickup"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {scanActionModal.step === "pickup"
                  ? lang === "hi"
                    ? "????? ?????"
                    : "PICKUP SCAN"
                  : lang === "hi"
                  ? "??????? ?????"
                  : "DELIVERY SCAN"}
              </span>
              <button
                type="button"
                onClick={() => setScanActionModal(null)}
                className="w-8 h-8 rounded-full bg-slate-100 font-black text-xs cursor-pointer"
              >
                ?
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-mono font-black text-slate-500">
                #{String(scanActionModal.order.id).slice(0, 8)} •{" "}
                {isCodOrder(scanActionModal.order)
                  ? `COD ?${
                      scanActionModal.order.total_amount ||
                      scanActionModal.order.price ||
                      0
                    }`
                  : `PAID ?${
                      scanActionModal.order.total_amount ||
                      scanActionModal.order.price ||
                      0
                    }`}
              </div>
              <h3 className="text-base font-black text-slate-900">
                {scanActionModal.order.product_name ||
                  scanActionModal.order.title ||
                  "Garment Order"}
              </h3>
              <div className="text-xs font-bold text-slate-700">
                {lang === "hi" ? "?????? (Qty):" : "Qty:"}{" "}
                {scanActionModal.order.quantity || 1}
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs space-y-0.5 mt-2">
                <div className="font-bold text-slate-900">
                  {scanActionModal.order.customer_name || "Customer"}
                </div>
                <div className="text-slate-600">
                  {scanActionModal.order.address ||
                    scanActionModal.order.delivery_address ||
                    "Pathrol / Madhupur"}
                </div>
              </div>
            </div>

            {scanActionModal.step === "pickup" ? (
              <button
                type="button"
                disabled={updatingId === scanActionModal.order.id}
                onClick={() => handleConfirmPickupPopup(scanActionModal.order)}
                className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black text-sm cursor-pointer shadow-md"
              >
                {updatingId === scanActionModal.order.id
                  ? "..."
                  : lang === "hi"
                  ? "??????? ?????"
                  : "Confirm Pickup"}
              </button>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={updatingId === scanActionModal.order.id}
                  onClick={() => handleConfirmDeliveryPopup(scanActionModal.order)}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm cursor-pointer shadow-md"
                >
                  {updatingId === scanActionModal.order.id
                    ? "..."
                    : lang === "hi"
                    ? "??????? ???????? ????"
                    : "Confirm Delivery"}
                </button>
                <button
                  type="button"
                  disabled={updatingId === scanActionModal.order.id}
                  onClick={async () => {
                    const ok = await updateOrderStatus(
                      scanActionModal.order.id,
                      "cancelled",
                      false
                    );
                    if (ok) {
                      setScanActionModal(null);
                      setActiveTab("cancelled");
                    }
                  }}
                  className="w-full py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-xs cursor-pointer"
                >
                  {lang === "hi" ? "? ??????" : "? Cancel"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {codModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-black text-slate-900">
                {lang === "hi" ? "?????? ? COD ?????" : "Delivered & COD"}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCodModalOpen(false);
                    setHistoryOpen(true);
                  }}
                  className="px-3 py-1 rounded-xl bg-slate-900 text-amber-400 text-xs font-black cursor-pointer"
                >
                  {lang === "hi" ? "????????" : "History"}
                </button>
                <button
                  type="button"
                  onClick={() => setCodModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 font-black text-xs cursor-pointer"
                >
                  ?
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-1">
                <div className="text-xs font-black text-slate-800">COD</div>
                <div className="text-2xl font-black text-amber-800">
                  {todayCodDeliveredCount}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-1">
                <div className="text-xs font-black text-slate-800">
                  {lang === "hi" ? "???????" : "PREPAID"}
                </div>
                <div className="text-2xl font-black text-emerald-800">
                  {todayPrepaidDeliveredCount}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {historyOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl max-h-[88vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-black text-slate-900">
                {lang === "hi" ? "????????" : "History"}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 font-black text-xs cursor-pointer"
              >
                ?
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setHistoryFilter("today")}
                className={`py-2 px-2 rounded-xl text-xs font-black cursor-pointer ${
                  historyFilter === "today"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {lang === "hi" ? "??" : "Today"}
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter("7days")}
                className={`py-2 px-2 rounded-xl text-xs font-black cursor-pointer ${
                  historyFilter === "7days"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {lang === "hi" ? "????? 7 ???" : "Last 7 Days"}
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter("date")}
                className={`py-2 px-2 rounded-xl text-xs font-black cursor-pointer ${
                  historyFilter === "date"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {lang === "hi" ? "??? ???????" : "Date Filter"}
              </button>
            </div>

            {historyFilter === "date" && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <div className="text-[11px] font-bold text-amber-900">
                  {lang === "hi"
                    ? "????? 6 ????? ?? ?? ????? (From Date ?? To Date) ?????:"
                    : "Select From Date to To Date (up to last 6 months):"}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      From Date
                    </label>
                    <input
                      type="date"
                      min={sixMonthsMinKey}
                      max={historyTo || todayKey}
                      value={historyFrom}
                      onChange={(e) => setHistoryFrom(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      To Date
                    </label>
                    <input
                      type="date"
                      min={historyFrom || sixMonthsMinKey}
                      max={todayKey}
                      value={historyTo}
                      onChange={(e) => setHistoryTo(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {historyOrders.length === 0 ? (
                <div className="p-5 text-center text-xs font-semibold text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
                  {lang === "hi"
                    ? "?? ???? ??? ??? ??????? ???? ???"
                    : "No records in this range."}
                </div>
              ) : (
                historyOrders.map((o) => (
                  <div
                    key={o.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-black text-slate-900">
                        #{String(o.id).slice(0, 8)} •{" "}
                        {isCodOrder(o) ? "COD" : "Prepaid"}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {o.product_name || o.title || "Garment Order"}
                      </div>
                      <div className="text-[10px] font-bold text-slate-400">
                        {formatOrderDate(o)}
                      </div>
                    </div>
                    <span className="font-black text-emerald-700 text-sm">
                      ?{o.total_amount || o.price || 0}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {earningOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl max-h-[88vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-black text-slate-900">My Earning</h3>
              <button
                type="button"
                onClick={() => setEarningOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 font-black text-xs cursor-pointer"
              >
                ?
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-amber-300">
                  {lang === "hi" ? "??? ????" : "Total Earning"}
                </div>
                <div className="text-2xl font-black mt-0.5">
                  ?{totalEarningDisplay}
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-300 font-semibold">
                <div>
                  {lang === "hi" ? "???????:" : "Delivery:"} ?{perDeliveryRate}
                </div>
                <div>
                  {lang === "hi" ? "??????/????????:" : "Return/Ex:"} ?
                  {perReturnRate}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setEarningFilter("today")}
                className={`py-2 px-2 rounded-xl text-xs font-black cursor-pointer ${
                  earningFilter === "today"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {lang === "hi" ? "??" : "Today"}
              </button>
              <button
                type="button"
                onClick={() => setEarningFilter("7days")}
                className={`py-2 px-2 rounded-xl text-xs font-black cursor-pointer ${
                  earningFilter === "7days"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {lang === "hi" ? "????? 7 ???" : "Last 7 Days"}
              </button>
              <button
                type="button"
                onClick={() => setEarningFilter("date")}
                className={`py-2 px-2 rounded-xl text-xs font-black cursor-pointer ${
                  earningFilter === "date"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {lang === "hi" ? "??? ???????" : "Date Filter"}
              </button>
            </div>

            {earningFilter === "date" && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <div className="text-[11px] font-bold text-amber-900">
                  {lang === "hi"
                    ? "????? 6 ????? ?? ?? ????? (From Date ?? To Date) ?????:"
                    : "Select From Date to To Date (up to last 6 months):"}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      From Date
                    </label>
                    <input
                      type="date"
                      min={sixMonthsMinKey}
                      max={earningTo || todayKey}
                      value={earningFrom}
                      onChange={(e) => setEarningFrom(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      To Date
                    </label>
                    <input
                      type="date"
                      min={earningFrom || sixMonthsMinKey}
                      max={todayKey}
                      value={earningTo}
                      onChange={(e) => setEarningTo(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-black text-slate-800">
                {lang === "hi" ? "??????? ????????" : "Earning History"} (
                {filteredEarningRows.length})
              </div>

              {filteredEarningRows.length === 0 ? (
                <div className="p-5 text-center text-xs font-semibold text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
                  {lang === "hi"
                    ? "?? ???? ??? ??? ??????? ???????? ???? ???"
                    : "No earning records in this range."}
                </div>
              ) : (
                filteredEarningRows.map((row) => (
                  <div
                    key={row.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-black text-slate-900">
                        {row.orderShortId} • {row.typeLabel}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {row.title}
                      </div>
                      <div className="text-[10px] font-bold text-slate-400">
                        {row.dateLabel}
                      </div>
                    </div>
                    <span className="font-black text-emerald-700 text-sm">
                      +?{row.amount}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}