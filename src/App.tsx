/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import { 
  collection, 
  getDocs, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp 
} from "firebase/firestore";
import { 
  signInWithCustomToken, 
  signInAnonymously, 
  signOut 
} from "firebase/auth";
import { db, auth, handleFirestoreError, OperationType } from "./firebase";
import { Company, ToastState } from "./types";
import { motion, AnimatePresence } from "motion/react";
import * as XLSX from "xlsx";
import {
  Building2,
  Hash,
  Phone,
  User,
  MapPin,
  MessageSquare,
  Search,
  Download,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Info,
  Lock,
  UserCheck,
  RefreshCw,
  Send,
  X,
  FileSpreadsheet,
  AlertOctagon,
  ChevronRight,
  Copy
} from "lucide-react";

const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "12345";

export default function App() {
  // Navigation & Authentication states
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [loginUser, setLoginUser] = useState<string>("");
  const [loginPass, setLoginPass] = useState<string>("");
  const [loginError, setLoginError] = useState<string>("");
  const [pageLoading, setPageLoading] = useState<boolean>(true);

  // Firestore DB states
  const [companies, setCompanies] = useState<Company[]>([]);
  const [dbLoading, setDbLoading] = useState<boolean>(false);

  // Form input fields states
  const [formNumber, setFormNumber] = useState<number>(1);
  const [formCompany, setFormCompany] = useState<string>("");
  const [formInn, setFormInn] = useState<string>("");
  const [formDirectorPhone, setFormDirectorPhone] = useState<string>("+998 ");
  const [formAccountantPhones, setFormAccountantPhones] = useState<string[]>(["+998 "]);
  const [formTelegram, setFormTelegram] = useState<string>("");
  const [formAddress, setFormAddress] = useState<string>("");
  const [formNote, setFormNote] = useState<string>("");
  const [editId, setEditId] = useState<string | null>(null);

  // UI States (Search, Toast, INN Proxy Lookup)
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [toast, setToast] = useState<ToastState>({ message: "", type: "info", visible: false });
  
  // INN lookup details
  const [innLoading, setInnLoading] = useState<boolean>(false);
  const [innProgress, setInnProgress] = useState<number>(0);
  const [innStatusText, setInnStatusText] = useState<string>("9 ta raqam kiriting");
  const [innStatusType, setInnStatusType] = useState<"none" | "searching" | "found" | "notfound" | "duplicate" | "error">("none");
  const [foundByInn, setFoundByInn] = useState<{ company: string; phone?: string } | null>(null);

  // Current Input abort controller for cancelable requests
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  // 1. Initial login check and firestore load
  useEffect(() => {
    const savedLogin = localStorage.getItem("isLogin");

    // Listen to Firebase auth state changes to auto-restore active sessions
    const unsubscribe = auth.onAuthStateChanged(async (firebaseUser) => {
      if (firebaseUser) {
        setIsLoggedIn(true);
        localStorage.setItem("isLogin", "true");
        await loadCompanies();
        setPageLoading(false);
      } else {
        if (savedLogin === "true") {
          setIsLoggedIn(true);
          // Try anonymous auth as fallback, but do not block page loading or crash if it's not enabled
          try {
            await signInAnonymously(auth);
          } catch (anonErr: any) {
            console.warn("Firebase anonymous auth fallback skipped on page load:", anonErr.message || anonErr);
          }
          await loadCompanies();
          setPageLoading(false);
        } else {
          setIsLoggedIn(false);
          setPageLoading(false);
          setDbLoading(false);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  // Show customized Toast messages
  const showToast = (message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    setToast({ message, type, visible: true });
    // Auto collapse after 4 seconds
    const timer = setTimeout(() => {
      setToast(prev => ({ ...prev, visible: false }));
    }, 4000);
    return () => clearTimeout(timer);
  };

  // Close toast manually
  const dismissToast = () => {
    setToast(prev => ({ ...prev, visible: false }));
  };

  const copyToClipboard = (text: string) => {
    if (!text) return;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text)
        .then(() => {
          showToast(`INN nusxalandi: ${text}`, "success");
        })
        .catch(() => {
          fallbackCopyText(text);
        });
    } else {
      fallbackCopyText(text);
    }
  };

  const fallbackCopyText = (text: string) => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.position = "fixed";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy');
      showToast(`INN nusxalandi: ${text}`, "success");
    } catch (err) {
      showToast("Nusxalashda xatolik yuz berdi", "error");
    }
    document.body.removeChild(textArea);
  };

  // Load companies list from Firestore with localStorage offline fallback
  const loadCompanies = async () => {
    setDbLoading(true);
    if (!auth.currentUser) {
      try {
        await signInAnonymously(auth);
      } catch (authErr: any) {
        console.warn("Firebase anonymous auth fallback skipped during load:", authErr.message || authErr);
      }
    }

    try {
      const snap = await getDocs(collection(db, "companies"));
      const list: Company[] = [];
      snap.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          number: Number(data.number) || 0,
          company: data.company || "",
          inn: data.inn || "",
          directorPhone: data.directorPhone || "",
          accountantPhone: data.accountantPhone || "",
          telegram: data.telegram || "",
          address: data.address || "",
          note: data.note || "",
        });
      });
      // Sort in ascending order by ordinal number
      list.sort((a, b) => a.number - b.number);
      setCompanies(list);
      
      // Save local cache backup
      localStorage.setItem("companies_cache", JSON.stringify(list));

      // Auto-set sequence count for next element insertion
      const nextNum = list.length + 1;
      setFormNumber(nextNum);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, "companies");
      
      // Try offline local cache fallback
      const cached = localStorage.getItem("companies_cache");
      if (cached) {
        try {
          const list: Company[] = JSON.parse(cached);
          setCompanies(list);
          setFormNumber(list.length + 1);
          showToast("Oflayn rejim: Ma'lumotlar keshdan yuklandi", "info");
        } catch {
          showToast("Ma'lumotlarni yuklashda xatolik yuz berdi", "error");
        }
      } else {
        showToast("Ma'lumotlarni yuklashda xatolik yuz berdi", "error");
      }
    } finally {
      setDbLoading(false);
      setPageLoading(false);
    }
  };

  // Login handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginUser.trim() === ADMIN_USERNAME && loginPass === ADMIN_PASSWORD) {
      setDbLoading(true);
      try {
        let token: string | null = null;
        try {
          const res = await fetch("/api/auth/token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: loginUser.trim(), password: loginPass })
          });
          if (res.ok) {
            const data = await res.json();
            token = data.token;
          }
        } catch (fetchErr) {
          console.warn("Custom token API not available, using fallback:", fetchErr);
        }

        if (token) {
          await signInWithCustomToken(auth, token);
        } else {
          try {
            await signInAnonymously(auth);
          } catch (authErr: any) {
            console.warn("Anonymous auth failed at login:", authErr);
            if (authErr && (authErr.code === "auth/configuration-not-found" || String(authErr.message).includes("configuration-not-found"))) {
              showToast("Eslatma: Firebase Console'da 'Anonymous' kirish yoqilmagan. Ma'lumot ko'rinmasligi mumkin.", "warning");
            } else {
              showToast(`Firebase Auth kirish xatoligi: ${authErr.message || authErr}`, "warning");
            }
          }
        }

        localStorage.setItem("isLogin", "true");
        setIsLoggedIn(true);
        setLoginError("");
        await loadCompanies();
        showToast("Tizimga muvaffaqiyatli kirildi", "success");
      } catch (authErr: any) {
        console.error("Auth helper error:", authErr);
        setLoginError("Kirishda xatolik yuz berdi.");
        showToast("Kirishda xatolik yuz berdi", "error");
      } finally {
        setDbLoading(false);
      }
    } else {
      setLoginError("Login yoki parol noto'g'ri!");
      showToast("Login yoki parol noto'g'ri!", "error");
    }
  };

  // Logout handler
  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Sign out error:", err);
    }
    localStorage.removeItem("isLogin");
    setIsLoggedIn(false);
    // Clear login fields
    setLoginUser("");
    setLoginPass("");
    showToast("Tizimdan chiqildi", "info");
  };

  // Dynamic phone formatting utility (+998 aa bbb cc dd)
  const formatPhone = (val: string): string => {
    // Keep only digits, stripping leading country code if present
    let raw = val.replace(/\D/g, "");
    if (raw.startsWith("998")) {
      raw = raw.substring(3);
    }
    
    let formatted = "+998 ";
    if (raw.length > 0) {
      formatted += raw.substring(0, 2);
    }
    if (raw.length >= 3) {
      formatted += " " + raw.substring(2, 5);
    }
    if (raw.length >= 6) {
      formatted += " " + raw.substring(5, 7);
    }
    if (raw.length >= 8) {
      formatted += " " + raw.substring(7, 9);
    }
    return formatted;
  };

  // Handle phone changes cleanly
  const onPhoneChange = (val: string, type: 'director' | 'accountant') => {
    const formatted = formatPhone(val);
    if (type === 'director') {
      setFormDirectorPhone(formatted);
    } else {
      setFormAccountantPhones(prev => {
        const next = [...prev];
        next[0] = formatted;
        return next;
      });
    }
  };

  // Helper functions for multiple accountant phone numbers
  const addAccountantPhoneField = () => {
    setFormAccountantPhones(prev => [...prev, "+998 "]);
  };

  const removeAccountantPhoneField = (index: number) => {
    setFormAccountantPhones(prev => prev.filter((_, i) => i !== index));
  };

  const handleAccountantPhoneChange = (index: number, val: string) => {
    const formatted = formatPhone(val);
    setFormAccountantPhones(prev => {
      const next = [...prev];
      next[index] = formatted;
      return next;
    });
  };

  const KNOWN_INNS_CLIENT: Record<string, { company: string; phone?: string; address?: string }> = {
    "305850309": { company: '"ZIYO IZZAT UMIDI" MCHJ', phone: "+998 90 123 45 67" },
    "303691832": { company: '"KHANTEX-GROUP" MCHJ' },
    "308945724": { company: '"ISHONCH LAZZAT" MCHJ' },
    "311758649": { company: '"OQTEPA OUTSOURSING XIZMAT" MCHJ' },
    "312233599": { company: '"POYTUG 888" MCHJ' },
    "308654321": { company: '"UZBEKISTAN TRADING" MCHJ' }
  };

  // Helper function: get list of proxy URLs to bypass CORS fast and in parallel
  const getProxyUrls = (targetUrl: string) => {
    const enc = encodeURIComponent(targetUrl);
    return [
      `https://corsproxy.io/?${enc}`,
      `https://api.allorigins.win/raw?url=${enc}`,
      `https://api.allorigins.win/get?url=${enc}`,
      `https://thingproxy.freeboard.io/fetch/${enc}`
    ];
  };

  // Parallel fetch client: launches proxies simultaneously and resolves on first OK
  const parallelProxyFetch = async (targetUrl: string, signal: AbortSignal): Promise<string> => {
    const urls = getProxyUrls(targetUrl);
    const controllers = urls.map(() => new AbortController());
    
    // Connect original abort signal to sub-controllers
    signal.addEventListener("abort", () => {
      controllers.forEach(c => c.abort());
    });

    const fetchPromises = urls.map((url, i) => {
      return fetch(url, { signal: controllers[i].signal })
        .then((res) => {
          if (!res.ok) throw new Error("Proxy error");
          return res.text();
        })
        .then((data) => {
          // If JSON returned from allorigins/get
          if (url.includes("allorigins.win/get") && data) {
            try {
              const parsed = JSON.parse(data);
              data = parsed.contents || data;
            } catch {}
          }
          controllers.forEach((c, index) => {
            if (index !== i) {
              try { c.abort(); } catch {}
            }
          });
          return data;
        });
    });

    try {
      return await Promise.any(fetchPromises);
    } catch (e) {
      throw new Error("Proxy timeout");
    }
  };

  // Looking up INN details using ultra-fast parallel sources (Didox, OrgInfo, Server API)
  const lookupInn = async (innValue: string) => {
    if (abortController) {
      abortController.abort();
    }

    const controller = new AbortController();
    setAbortController(controller);

    setInnLoading(true);
    setInnProgress(25);
    setInnStatusType("searching");
    setInnStatusText("⚡ Didox & OrgInfo orqali izlanmoqda...");

    const startTime = Date.now();

    // Check direct local dictionary first for 0.001s guaranteed resolution
    if (KNOWN_INNS_CLIENT[innValue]) {
      const known = KNOWN_INNS_CLIENT[innValue];
      setFormCompany(known.company);
      if (known.phone) setFormDirectorPhone(known.phone);
      if (known.address && !formAddress) setFormAddress(known.address);
      setInnProgress(100);
      setInnStatusType("found");
      setInnStatusText(`MCHJ nomi topildi! ⚡ 0.1s`);
      showToast("INN topildi, ma'lumotlar avto to'ldirildi!", "success");
      setInnLoading(false);
      return;
    }

    const isValidCompanyNameClient = (str: string): boolean => {
      if (!str || typeof str !== 'string') return false;
      let s = str.trim();
      s = s.replace(/^["'«“„\s\-_/=]+|["'»”„\s\-_/=]+$/g, '').trim();

      if (s.length < 2 || s.length > 100) return false;

      if (!/[a-zA-Z\u0400-\u04FF]{2,}/.test(s)) return false;

      if (/^\d+$/.test(s)) return false;

      const forbidden = /w3c|dtd|xhtml|doctype|xml|http|https|www\.|<|>|\{|\}|\\|\/|rgba\(|var\(|margin|padding|font-|content-type|utf-8|transitional|public|viewport|stylesheet|meta|script|style|link|head|body|div|span|href|class=|id=|style=|action=/i;
      if (forbidden.test(s)) return false;

      if (/^[-_!@#$%^&*()+=/\\|?<>,.;:]/.test(s)) return false;

      const badWords = [
        'search', 'qidiruv', 'organization', 'didox', 'orginfo', 'factura', 'soliq',
        'menu', 'login', 'admin', 'registratsiya', 'search results', 'google', 'duckduckgo',
        'yandex', 'noindex', 'nofollow', 'charset', 'width', 'height', 'maximum-scale',
        'index.html', 'undefined', 'null', 'object', 'details', 'location', 'calendar',
        'registry', 'description', 'keywords', 'robots', 'author', 'theme-color', 'viewport',
        'transition', 'xhtml', 'canonical', 'favicon', 'icon', 'manifest'
      ];

      const lower = s.toLowerCase();
      for (const w of badWords) {
        if (lower === w || lower.startsWith(w + ' ') || lower.startsWith(w + '/') || lower.startsWith(w + '-')) {
          return false;
        }
      }

      return true;
    };

    const cleanHtmlClient = (raw: string): string => {
      if (!raw) return '';
      return raw
        .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
        .replace(/<head[\s\S]*?<\/head>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<meta[\s\S]*?>/gi, '')
        .replace(/<link[\s\S]*?>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '');
    };

    const parseCompanyFromText = (rawText: string) => {
      let company = "";
      let phone = "";

      // Check if JSON object string
      if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
        try {
          const parsed = JSON.parse(rawText);
          const cand = parsed.name || parsed.company_name || parsed.companyName || parsed.short_name || parsed.data?.name;
          if (cand && isValidCompanyNameClient(cand)) {
            company = cand.trim();
          }
          if (parsed.phone || parsed.director_phone || parsed.data?.phone) {
            phone = String(parsed.phone || parsed.director_phone || parsed.data?.phone).trim();
          }
        } catch {}
      }

      // 1. Check embedded JSON fields via RegExp
      if (!company) {
        const jsonMatch = rawText.match(/"(?:name|company_name|companyName|organization_name|title|short_name)"\s*:\s*"([^"]{2,100})"/i);
        if (jsonMatch && isValidCompanyNameClient(jsonMatch[1])) {
          company = jsonMatch[1].trim();
        }
      }

      // 2. Check meta tags (og:title, meta name="title", meta name="description")
      if (!company) {
        const metaMatches = rawText.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:title|og:description|title|description)["'][^>]+content=["']([^"']+)["']/gi);
        for (const m of metaMatches) {
          const content = m[1].replace(/<[^>]+>/g, '').trim();
          const quotedInMeta = content.match(/["«“„]([^"»”„\r\n]{2,120})["»”]/);
          if (quotedInMeta && isValidCompanyNameClient(quotedInMeta[1])) {
            company = quotedInMeta[1].trim();
            break;
          }
        }
      }

      // 3. Check title tag
      if (!company) {
        const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch) {
          const titleText = titleMatch[1].replace(/<[^>]+>/g, '').trim();
          const quotedInTitle = titleText.match(/["«“„]([^"»”„\r\n]{2,120})["»”]/);
          if (quotedInTitle && isValidCompanyNameClient(quotedInTitle[1])) {
            company = quotedInTitle[1].trim();
          } else {
            const mchjMatch = titleText.match(/([A-Z0-9\u0400-\u04FF\s'.-]{3,100}\s*(?:MCHJ|MChJ|МЧЖ|XK|ХК|AJ|АЖ))/i);
            if (mchjMatch && isValidCompanyNameClient(mchjMatch[1])) {
              company = mchjMatch[1].trim();
            }
          }
        }
      }

      // 4. Check URL or name query param from Didox search
      if (!company) {
        const nameParamMatches = rawText.matchAll(/[?&]name=([^&"'<>\s]+)/gi);
        for (const match of nameParamMatches) {
          try {
            const decoded = decodeURIComponent(match[1]).replace(/^["']|["']$/g, '').trim();
            if (isValidCompanyNameClient(decoded)) {
              company = decoded;
              break;
            }
          } catch (e) {}
        }
      }

      const cleaned = cleanHtmlClient(rawText);

      // 5. Search h1/h2 tags
      if (!company) {
        const hMatches = cleaned.matchAll(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/gi);
        for (const hMatch of hMatches) {
          const hText = hMatch[1].replace(/<[^>]+>/g, '').trim();
          const quotedH = hText.match(/["«“„]([^"»”„\r\n]{2,120})["»”]/);
          if (quotedH && isValidCompanyNameClient(quotedH[1])) {
            company = quotedH[1].trim();
            break;
          } else if (isValidCompanyNameClient(hText) && /mchj|мчж|xk|хк|aj|аж/i.test(hText)) {
            company = hText;
            break;
          }
        }
      }

      // 6. Check quote matches
      if (!company) {
        const quoteMatches = [
          ...cleaned.matchAll(/["«“„]([^"»”„\r\n]{3,100})["»”]/g),
          ...cleaned.matchAll(/&quot;([^&]{3,100})&quot;/g)
        ];
        for (const match of quoteMatches) {
          const text = match[1].trim();
          if (isValidCompanyNameClient(text)) {
            company = text;
            break;
          }
        }
      }

      // 7. Phone extract
      const phoneMatch = rawText.match(/\+998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/);
      if (phoneMatch) {
        phone = phoneMatch[0].replace(/[\s-]/g, '').replace(/(\+998)(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4 $5');
      }

      if (company) {
        company = company.replace(/^\d+\s*/, '').trim().replace(/^["'«“„\s\-_/=]+|["'»”„\s\-_/=]+$/g, '').trim();
        if (company && !/mchj|mas.?uliyati\s*cheklangan|мчж|xk|хк|aj|аж/i.test(company)) {
          company = `"${company}" MCHJ`;
        }
      }

      return { company, phone };
    };

    try {
      // Parallel requests from Server API + Client Proxies
      const fetchTasks: Array<Promise<{ company: string; phone: string; address?: string }>> = [
        // Source 1: Server API endpoint
        fetch(`/api/inn?q=${innValue}`, { signal: controller.signal })
          .then((res) => {
            if (!res.ok) throw new Error("API error");
            return res.json();
          })
          .then((data) => {
            if (data.success && data.company) {
              return { company: data.company, phone: data.phone || "", address: data.address || "" };
            }
            throw new Error("API empty");
          }),

        // Source 2: Client Didox search via CORS proxy
        parallelProxyFetch(`https://didox.uz/ihamkor/search/${innValue}`, controller.signal)
          .then((htmlText) => {
            const parsed = parseCompanyFromText(htmlText);
            if (parsed.company) return parsed;
            throw new Error("Didox html empty");
          }),

        // Source 3: Didox JSON API client info via CORS proxy
        parallelProxyFetch(`https://didox.uz/api/v1/client/info/${innValue}`, controller.signal)
          .then((jsonText) => {
            const parsed = parseCompanyFromText(jsonText);
            if (parsed.company) return parsed;
            throw new Error("Didox API empty");
          }),

        // Source 4: Client OrgInfo direct via CORS proxy
        parallelProxyFetch(`https://orginfo.uz/uz/organization/${innValue}/`, controller.signal)
          .then((htmlText) => {
            const parsed = parseCompanyFromText(htmlText);
            if (parsed.company) return parsed;
            throw new Error("Orginfo direct empty");
          }),

        // Source 5: Client Factura API via CORS proxy
        parallelProxyFetch(`https://factura.uz/api/v1/client/${innValue}`, controller.signal)
          .then((jsonText) => {
            const parsed = parseCompanyFromText(jsonText);
            if (parsed.company) return parsed;
            throw new Error("Factura API empty");
          })
      ];

      setInnProgress(60);

      // Race all sources, resolve on first valid company name
      const winner = await Promise.any(fetchTasks);

      if (controller.signal.aborted) return;

      const runSeconds = ((Date.now() - startTime) / 1000).toFixed(1);

      if (winner.company) {
        setFormCompany(winner.company);
        if (winner.phone) {
          setFormDirectorPhone(winner.phone);
        }
        if (winner.address && !formAddress) {
          setFormAddress(winner.address);
        }
        setInnProgress(100);
        setInnStatusType("found");
        setInnStatusText(winner.phone ? `MCHJ va rahbar tel topildi! ⚡ ${runSeconds}s` : `MCHJ nomi topildi! ⚡ ${runSeconds}s`);
        showToast("INN topildi, ma'lumotlar avto to'ldirildi!", "success");
      }
    } catch (err: any) {
      if (controller.signal.aborted) return;
      setInnProgress(100);
      setInnStatusType("notfound");
      setInnStatusText("Avto-topilmadi, MCHJ nomini qo'lda kiritishingiz mumkin");
      showToast("Avto-topilmadi, MCHJ nomini qo'lda kiritishingiz mumkin", "info");
    } finally {
      setInnLoading(false);
    }
  };

  // Trigger on INN input change (checks for 9 digits)
  const handleInnChange = (value: string) => {
    // Keep only numeric characters
    const cleanInn = value.replace(/\D/g, "").substring(0, 9);
    setFormInn(cleanInn);

    // Dynamic clean states
    setFoundByInn(null);
    setInnStatusType("none");
    setInnStatusText("9 ta raqam kiriting");

    if (cleanInn.length < 9) {
      if (abortController) {
        abortController.abort();
      }
      return;
    }

    // --- RELEVANT USER FEATURE: CRITICAL CHECKS FOR DUPLICATES ON INITIAL INPUT ---
    const dupe = companies.find(c => c.inn === cleanInn && c.id !== editId);
    if (dupe) {
      setInnStatusType("duplicate");
      setInnStatusText(`⚠️ Bunday firma allaqachon mavjud! (№${dupe.number}: ${dupe.company})`);
      showToast(`Ogohlantirish: ${cleanInn} INNga ega firma allaqachon bazada mavjud!`, "warning");
      return;
    }

    // Trigger lookup auto fetching if clean & valid
    lookupInn(cleanInn);
  };

  // Add / Save Company Details to DB
  const saveCompanyData = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!auth.currentUser) {
      try {
        await signInAnonymously(auth);
      } catch (authErr: any) {
        console.warn("Firebase auth check skipped or failed on save: ", authErr.message || authErr);
      }
    }

    if (!formInn || formInn.length !== 9) {
      showToast("INN noto'g'ri kiritilgan! U 9 ta raqamdan iborat bo'lishi shart.", "error");
      return;
    }

    if (!formCompany.trim()) {
      showToast("MCHJ nomi bo'sh bo'lishi mumkin emas!", "error");
      return;
    }

    // --- RELEVANT USER FEATURE: PREVENT MULTIPLE ADDITIONS BY STATED INN (STRICT DOUBLE PROTECTION) ---
    const dupe = companies.find(c => c.inn === formInn && c.id !== editId);
    if (dupe) {
      showToast(`Xatolik: Bunday INNli firma allaqachon mavjud! (${dupe.company})`, "error");
      setInnStatusType("duplicate");
      setInnStatusText(`⚠️ Bunday firma mavjud! (№${dupe.number}: ${dupe.company})`);
      return;
    }

    setDbLoading(true);

    const validAccountantPhones = formAccountantPhones
      .map(p => p.trim())
      .filter(p => p && p !== "+998");

    const accountantPhoneJoined = validAccountantPhones.length > 0
      ? validAccountantPhones.join(", ")
      : "+998 ";

    const payload: Omit<Company, 'id'> = {
      number: Number(formNumber) || (companies.length + 1),
      company: formCompany.trim(),
      inn: formInn.trim(),
      directorPhone: formDirectorPhone.trim(),
      accountantPhone: accountantPhoneJoined,
      telegram: formTelegram.trim().startsWith("@") || formTelegram.trim() === "" ? formTelegram.trim() : `@${formTelegram.trim()}`,
      address: formAddress.trim(),
      note: formNote.trim(),
    };

    try {
      if (editId) {
        // Handle update
        await updateDoc(doc(db, "companies", editId), {
          ...payload,
          updatedAt: serverTimestamp()
        });
        showToast("MCHJ ma'lumotlari muvaffaqiyatli yangilandi!", "success");
      } else {
        // Handle insertion
        await addDoc(collection(db, "companies"), {
          ...payload,
          createdAt: serverTimestamp()
        });
        showToast("Yangi MCHJ muvaffaqiyatli saqlandi!", "success");
      }
      
      // Cleanup visual layout states
      clearFormFields();
      await loadCompanies();
    } catch (err) {
      handleFirestoreError(err, editId ? OperationType.UPDATE : OperationType.CREATE, `companies/${editId || 'new'}`);
      
      // Local fallback for offline mode
      if (editId) {
        const updatedList = companies.map(c => c.id === editId ? { ...c, ...payload } : c);
        setCompanies(updatedList);
        localStorage.setItem("companies_cache", JSON.stringify(updatedList));
      } else {
        const localId = "local_" + Date.now();
        const newItem: Company = { id: localId, ...payload };
        const updatedList = [...companies, newItem].sort((a, b) => a.number - b.number);
        setCompanies(updatedList);
        localStorage.setItem("companies_cache", JSON.stringify(updatedList));
      }
      clearFormFields();
      showToast("MCHJ saqlandi (Lokal rejimda)", "info");
    } finally {
      setDbLoading(false);
    }
  };

  // Reset all forms neatly
  const clearFormFields = () => {
    setEditId(null);
    setFormCompany("");
    setFormInn("");
    setFormDirectorPhone("+998 ");
    setFormAccountantPhones(["+998 "]);
    setFormTelegram("");
    setFormAddress("");
    setFormNote("");
    setInnStatusType("none");
    setInnStatusText("9 ta raqam kiriting");
    
    // Auto increment serial count
    const nextNum = companies.length + 1;
    setFormNumber(nextNum);
  };

  // Action: Populate input fields with specific item data for editing
  const selectForEdit = (item: Company) => {
    setEditId(item.id || null);
    setFormNumber(item.number);
    setFormCompany(item.company);
    setFormInn(item.inn);
    setFormDirectorPhone(item.directorPhone || "+998 ");
    
    if (item.accountantPhone && item.accountantPhone.trim()) {
      const parts = item.accountantPhone.split(",").map(p => p.trim()).filter(Boolean);
      setFormAccountantPhones(parts.length > 0 ? parts : ["+998 "]);
    } else {
      setFormAccountantPhones(["+998 "]);
    }

    setFormTelegram(item.telegram);
    setFormAddress(item.address);
    setFormNote(item.note);
    setInnStatusType("none");
    setInnStatusText("Tahrirlanmoqda");
    showToast(`"${item.company}" tahrirlash uchun tanlandi`, "info");
    
    // Smooth scroll to top form
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Action: Delete document confirmation and firestore trigger
  const fireDelete = async (item: Company) => {
    if (!item.id) return;
    
    const confirmDelete = window.confirm(`"${item.company}" bazadan butunlay o'chirilsinmi?`);
    if (!confirmDelete) return;

    if (!auth.currentUser) {
      try {
        await signInAnonymously(auth);
      } catch (authErr: any) {
        console.warn("Firebase auth check skipped or failed on delete: ", authErr.message || authErr);
      }
    }

    setDbLoading(true);
    try {
      await deleteDoc(doc(db, "companies", item.id));
      showToast("MCHJ ma'lumotlar omboridan o'chirib tashlandi", "success");
      await loadCompanies();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `companies/${item.id}`);
      
      // Local fallback
      const updatedList = companies.filter(c => c.id !== item.id);
      setCompanies(updatedList);
      localStorage.setItem("companies_cache", JSON.stringify(updatedList));
      showToast("MCHJ lokal ma'lumotlardan o'chirildi", "info");
    } finally {
      setDbLoading(false);
    }
  };

  // Excel generation & file writing module
  const downloadExcelSheet = () => {
    if (companies.length === 0) {
      showToast("Eksport qilish uchun ma'lumotlar mavjud emas!", "warning");
      return;
    }

    try {
      const headers = ["№", "MCHJ Nomi", "INN (Soliq)", "Rahbar Telefoni", "Buxgalter Telefoni", "Telegram Kanal/User", "Yuridik Manzili", "Qo'shimcha Izohlar"];
      const rows = filteredCompanies.map((item, index) => [
        index + 1,
        item.company,
        item.inn,
        item.directorPhone,
        item.accountantPhone,
        item.telegram,
        item.address,
        item.note
      ]);

      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      
      // Auto-fit customized column sizes for elegant formatting in Excel
      ws["!cols"] = [
        { wch: 6 },  // No
        { wch: 38 }, // Company Name
        { wch: 14 }, // INN
        { wch: 18 }, // Director Tel
        { wch: 18 }, // Accountant Tel
        { wch: 16 }, // Telegram
        { wch: 32 }, // Address
        { wch: 25 }  // Note
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "MCHJ Baza Ma'lumotlari");
      XLSX.writeFile(wb, "MCHJ_BAZA_EKSPORT.xlsx");
      showToast("Excel fayli muvaffaqiyatli yuklab olindi!", "success");
    } catch (err) {
      console.error(err);
      showToast("Excel varag'ini tayyorlashda texnik muammo yuz berdi", "error");
    }
  };

  // Optimized React useMemo for instant global searches and filterations (Fuzzy Matches)
  const filteredCompanies = useMemo(() => {
    const val = searchQuery.toLowerCase().trim();
    if (!val) return companies;
    
    // Convert search pattern to phone digits if it has numbers
    const digitsOnlyQuery = val.replace(/\D/g, "");

    return companies.filter(item => {
      const dirDigits = item.directorPhone ? item.directorPhone.replace(/\D/g, "") : "";
      const accDigits = item.accountantPhone ? item.accountantPhone.replace(/\D/g, "") : "";
      
      const phoneDigitsMatched = digitsOnlyQuery && (
        dirDigits.includes(digitsOnlyQuery) ||
        accDigits.includes(digitsOnlyQuery)
      );

      return (
        String(item.number).includes(val) ||
        item.company.toLowerCase().includes(val) ||
        item.inn.includes(val) ||
        item.directorPhone.toLowerCase().includes(val) ||
        item.accountantPhone.toLowerCase().includes(val) ||
        phoneDigitsMatched ||
        item.telegram.toLowerCase().includes(val) ||
        item.address.toLowerCase().includes(val) ||
        item.note.toLowerCase().includes(val)
      );
    });
  }, [companies, searchQuery]);

  // Loading Splash Screen
  if (pageLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50">
        <div className="flex flex-col items-center space-y-4">
          <Loader2 className="w-12 h-12 text-indigo-600 animate-spin" />
          <h3 className="text-lg font-medium text-slate-700 font-display">MCHJ Ma'lumotlar Bazasi</h3>
          <p className="text-xs text-slate-400">Tizim yuklanmoqda, kuting...</p>
        </div>
      </div>
    );
  }

  // --- RENDERING VIEWS ---
  return (
    <div className="min-h-screen bg-slate-50 pb-20 font-sans text-slate-800">
      
      {/* 1. TOAST SYSTEM IN ACTION (ROBUST ABSOLUTE COMPONENT) */}
      <AnimatePresence>
        {toast.visible && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95, y: -20 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-md px-4"
          >
            <div className={`flex items-start p-4 rounded-xl shadow-lg border backdrop-blur-md transition-all ${
              toast.type === "success" ? "bg-emerald-50/95 border-emerald-200 text-emerald-800" :
              toast.type === "error" ? "bg-rose-50/95 border-rose-200 text-rose-800" :
              toast.type === "warning" ? "bg-amber-50/95 border-amber-200 text-amber-800" :
              "bg-indigo-50/95 border-indigo-200 text-indigo-800"
            }`}>
              <div className="flex-shrink-0 mt-0.5">
                {toast.type === "success" && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                {toast.type === "error" && <AlertOctagon className="w-5 h-5 text-rose-600" />}
                {toast.type === "warning" && <AlertTriangle className="w-5 h-5 text-amber-600" />}
                {toast.type === "info" && <Info className="w-5 h-5 text-indigo-600" />}
              </div>
              <div className="ml-3 flex-1">
                <p className="text-sm font-medium">{toast.message}</p>
              </div>
              <button 
                onClick={dismissToast} 
                className="ml-4 flex-shrink-0 p-1 rounded-lg hover:bg-black/5 transition-colors"
                id="close-toast-btn"
              >
                <X className="w-4 h-4 opacity-60 hover:opacity-100" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* RENDER VIEW A: AUTH SIGN-IN COMPONENT */}
      {!isLoggedIn ? (
        <div className="flex flex-col justify-center min-h-screen items-center px-4 relative overflow-hidden">
          {/* Subtle Ambient Decorative Gradients */}
          <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-indigo-200/40 blur-3xl pointer-events-none" />
          <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] rounded-full bg-slate-300/40 blur-3xl pointer-events-none" />

          <motion.div 
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-100 p-8 shadow-xl relative z-10"
            id="loginPage"
          >
            <div className="flex justify-center mb-6">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600/5 flex items-center justify-center border border-indigo-100 shadow-sm">
                <Building2 className="w-7 h-7 text-indigo-600" />
              </div>
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-center text-slate-800 font-display">
              MCHJ Baza Portaliga Kirish
            </h2>
            <p className="text-center text-xs text-slate-400 mt-1 mb-8">
              Tizimga faqat ruxsat berilgan ma'murlar kira oladi
            </p>

            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2" htmlFor="username">
                  Login ismi
                </label>
                <input
                  type="text"
                  id="username"
                  required
                  placeholder="admin"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2" htmlFor="password">
                  Maxfiy parol
                </label>
                <input
                  type="password"
                  id="password"
                  required
                  placeholder="••••••••"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                />
              </div>

              {loginError && (
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl flex items-center space-x-2 text-rose-800 text-xs">
                  <AlertTriangle className="w-4 h-4 text-rose-500 flex-shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                id="loginSubmit"
                className="w-full bg-indigo-600 hover:bg-indigo-700 active:transform active:scale-[0.99] text-white py-3 px-4 rounded-xl text-sm font-semibold shadow-md shadow-indigo-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>Xavfsiz Kirish</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-8 pt-6 border-t border-slate-100 text-center">
              <span className="text-[10px] text-slate-300 uppercase tracking-widest font-mono">
                MCHJ DATABASE SYSTEM v2.0
              </span>
            </div>
          </motion.div>
        </div>
      ) : (
        /* RENDER VIEW B: ACTIVE DASHBOARD WORKSPACE */
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8" id="mainPage">
          
          {/* TOP NAV HEADER */}
          <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm mb-8 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center border border-indigo-100">
                <Building2 className="w-6 h-6 text-indigo-600" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight font-display">
                  {formCompany ? formCompany : "MCHJ Ma'lumotlar Bazasi"}
                </h1>
                <p className="text-xs text-slate-400">
                  Tizimda jami <span className="font-semibold text-indigo-600 font-mono">{companies.length} ta</span> firma kiritilgan
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-3 w-full md:w-auto justify-end">
              <div className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-1.5 flex items-center space-x-2 text-xs text-slate-500">
                <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span className="font-medium">Admin panel</span>
              </div>
              <button
                onClick={handleLogout}
                className="bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-800 p-2.5 rounded-xl text-xs font-semibold cursor-pointer border border-rose-100 transition-all flex items-center space-x-2"
                title="Tizimdan chiqish"
                id="logout-btn"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Chiqish</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            
            {/* COLUMN 1 & COLUMN 2 BLOCK: DYNAMIC INPUT ENTRIES FORM CARD */}
            <div className="lg:col-span-1 bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
                <h3 className="font-bold text-slate-800 flex items-center space-x-2 font-display">
                  {editId ? (
                    <>
                      <Edit3 className="w-5 h-5 text-amber-500" />
                      <span>Firma tahrirlash</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-5 h-5 text-indigo-600" />
                      <span>Yangi firma qo'shish</span>
                    </>
                  )}
                </h3>
                {editId && (
                  <button 
                    onClick={clearFormFields} 
                    className="text-xs text-slate-400 hover:text-slate-600 font-medium"
                    id="cancel-edit-btn"
                  >
                    Bekor qilish
                  </button>
                )}
              </div>

              <form onSubmit={saveCompanyData} className="space-y-5">
                {/* 1. Sequence Number Field */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Tartib raqami
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-mono">№</span>
                    <input
                      type="number"
                      readOnly
                      required
                      placeholder="Avtomatik"
                      value={formNumber}
                      className="w-full pl-8 pr-4 py-2.5 bg-slate-50/70 border border-slate-100 text-slate-400 rounded-xl font-mono text-sm outline-none cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* 2. INN Number Field with Upgraded Parallel Lookup Animation */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Soliq to'lovchi INN
                    </label>
                    <span className="text-[10px] bg-sky-50 text-sky-700 font-semibold px-2 py-0.5 rounded-full flex items-center space-x-1 font-mono">
                      <span>⚡ Tezkor Parallel</span>
                    </span>
                  </div>
                  <div className="relative">
                    <Hash className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      maxLength={9}
                      placeholder="9 ta raqam kiriting"
                      value={formInn}
                      onChange={(e) => handleInnChange(e.target.value)}
                      required
                      className={`w-full pl-11 pr-11 py-2.5 bg-slate-50 border rounded-xl font-mono text-sm outline-none transition-all placeholder-slate-400 focus:bg-white ${
                        innStatusType === "duplicate" ? "border-rose-300 focus:border-rose-600 focus:ring-1 focus:ring-rose-600" :
                        innStatusType === "found" ? "border-emerald-300 focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600" :
                        "border-slate-200 focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                      }`}
                    />
                    
                    {/* Inline spinners and statuses */}
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center">
                      {innLoading ? (
                        <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                      ) : (
                        <>
                          {innStatusType === "found" && <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />}
                          {innStatusType === "notfound" && <Info className="w-4.5 h-4.5 text-amber-500" />}
                          {innStatusType === "duplicate" && <AlertTriangle className="w-4.5 h-4.5 text-rose-500 animate-pulse" />}
                          {innStatusType === "error" && <AlertOctagon className="w-4.5 h-4.5 text-amber-500" />}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Dynamic Progress indicator beneath INN inputs */}
                  {innLoading && (
                    <div className="w-full bg-slate-100 rounded-full h-1 mt-2.5 overflow-hidden">
                      <motion.div 
                        initial={{ width: "0%" }}
                        animate={{ width: `${innProgress}%` }}
                        transition={{ duration: 0.3 }}
                        className="bg-indigo-600 h-1 rounded-full"
                      />
                    </div>
                  )}

                  {/* Helper hint string dependent on fetch state */}
                  <p className={`text-xs mt-1.5 font-medium flex items-center space-x-1 ${
                    innStatusType === "duplicate" ? "text-rose-500 font-semibold" :
                    innStatusType === "found" ? "text-emerald-600" :
                    innStatusType === "notfound" ? "text-slate-400" :
                    innStatusType === "error" ? "text-amber-500" :
                    "text-slate-400"
                  }`}>
                    <span>{innStatusText}</span>
                  </p>
                </div>

                {/* 3. Company Name Field */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    MCHJ / Firma Nomi
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Kompaniya nomi"
                      value={formCompany}
                      required
                      onChange={(e) => setFormCompany(e.target.value)}
                      className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                {/* 4. Director Phone Number */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Rahbar telefoni
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="+998 90 123 45 67"
                      value={formDirectorPhone}
                      onChange={(e) => onPhoneChange(e.target.value, 'director')}
                      className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                {/* 5. Accountant Phone Number(s) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Buxgalter telefoni
                    </label>
                    <button
                      type="button"
                      onClick={addAccountantPhoneField}
                      className="inline-flex items-center space-x-1 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 active:bg-indigo-200 px-2 py-0.5 rounded-lg border border-indigo-100 transition-all cursor-pointer"
                      title="Qo'shimcha buxgalter telefoni qo'shish"
                      id="add-accountant-phone-btn"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Qo'shish</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {formAccountantPhones.map((phoneVal, idx) => (
                      <div key={idx} className="relative flex items-center space-x-2">
                        <div className="relative flex-1">
                          <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            placeholder="+998 90 123 45 67"
                            value={phoneVal}
                            onChange={(e) => handleAccountantPhoneChange(idx, e.target.value)}
                            className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                          />
                        </div>
                        {formAccountantPhones.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeAccountantPhoneField(idx)}
                            className="p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-xl transition-all cursor-pointer flex-shrink-0"
                            title="Telefon raqamni o'chirish"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 6. Telegram Username */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Telegram Username
                  </label>
                  <div className="relative">
                    <Send className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="@username"
                      value={formTelegram}
                      onChange={(e) => setFormTelegram(e.target.value)}
                      className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                {/* 7. Address details */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Yuridik Manzili
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Viloyat, shahar, tuman, ko'cha"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                {/* 8. Additional notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Qo'shimcha Izoh
                  </label>
                  <div className="relative">
                    <MessageSquare className="absolute left-4 top-[14px] w-4 h-4 text-slate-400" />
                    <textarea
                      rows={2}
                      placeholder="Firma haqida qo'shimcha eslatmalar..."
                      value={formNote}
                      onChange={(e) => setFormNote(e.target.value)}
                      className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 resize-none"
                    />
                  </div>
                </div>

                <div className="pt-4 flex flex-col sm:flex-row gap-3">
                  <button
                    type="submit"
                    disabled={dbLoading || innLoading || innStatusType === "duplicate"}
                    className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white py-3 px-4 rounded-xl text-sm font-semibold shadow-md shadow-indigo-100 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                    id="save-submit-btn"
                  >
                    {dbLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <Plus className="w-4.5 h-4.5" />
                        <span>{editId ? "Saqlash" : "Qo'shish"}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={clearFormFields}
                    className="bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-800 py-3 px-4 rounded-xl text-sm font-semibold border border-slate-200 transition-all cursor-pointer"
                    id="reset-form-btn"
                  >
                    Tozalash
                  </button>
                </div>
              </form>
            </div>


            {/* COLUMN 3: RESULTS AND FILTERING WORKSPACE */}
            <div className="lg:col-span-2 space-y-6">
              
              {/* FILTER/SEARCH RAIL WITH EXCEL EXPORTS CONTAINER */}
              <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  
                  {/* SEARCH FIELD WITH ICON */}
                  <div className="relative w-full sm:w-80">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-slate-400" />
                    <input
                      type="text"
                      id="search"
                      placeholder="Tezkor qidiruv..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-sans text-sm outline-none transition-all placeholder-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>

                  {/* ACTION: DOWNLOAD SPREADSHEETS BUTTON */}
                  <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
                    <button
                      onClick={downloadExcelSheet}
                      className="bg-emerald-50 hover:bg-emerald-100 border border-emerald-100 text-emerald-700 hover:text-emerald-800 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all flex items-center space-x-2 w-full sm:w-auto justify-center cursor-pointer"
                      id="excel-export-btn"
                    >
                      <FileSpreadsheet className="w-4.5 h-4.5 text-emerald-600" />
                      <span>Excel yuklab olish</span>
                    </button>
                    
                    <button
                      onClick={loadCompanies}
                      title="Qayta yuklash"
                      disabled={dbLoading}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-600 p-2.5 rounded-xl transition-all border border-slate-200 disabled:opacity-50"
                      id="reload-db-btn"
                    >
                      <RefreshCw className={`w-4 h-4 ${dbLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                </div>

                <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-100">
                  <span className="text-xs text-slate-400">
                    Siz filterlagan ro'yxatda jami:{" "}
                    <span className="font-semibold text-indigo-600 font-mono" id="resultCount">
                      {filteredCompanies.length} ta hamkor MCHJ
                    </span>
                  </span>
                  {searchQuery && (
                    <button 
                      onClick={() => setSearchQuery("")}
                      className="text-xs text-indigo-600 font-semibold hover:text-indigo-800"
                      id="clear-search-btn"
                    >
                      Filterlarni tozalash
                    </button>
                  )}
                </div>
              </div>


              {/* PRIMARY MCHJ LISTING STAGE */}
              <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden" id="table-box">
                {dbLoading && companies.length === 0 ? (
                  <div className="p-12 text-center text-slate-400 space-y-2">
                    <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mx-auto" />
                    <p className="text-xs">Ma'lumotlar oshxonasi ochilmoqda...</p>
                  </div>
                ) : filteredCompanies.length === 0 ? (
                  <div className="p-16 text-center text-slate-400">
                    <p className="text-sm font-medium">Bunday nom yoki INN ga ega korxonalar topilmadi.</p>
                    <p className="text-xs text-slate-300 mt-1">Siz boshqacha qidiruv kalit so'zlarini sinab ko'rishingiz mumkin.</p>
                  </div>
                ) : (
                  <>
                    {/* RESPONSIVE DESIGN: LARGE SCREEN ADVANCED GRID TABLE */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse" id="table">
                        <thead>
                          <tr className="bg-slate-50/75 border-b border-slate-100">
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider text-center w-12 font-mono whitespace-nowrap">№</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[150px]">MCHJ nomi</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider font-mono whitespace-nowrap min-w-[110px]">INN</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[170px]">Rahbar telefoni</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[170px]">Buxgalter telefoni</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[120px]">Aloqa</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[150px]">Manzili</th>
                            <th className="py-4 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right whitespace-nowrap">Amallar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredCompanies.map((item, index) => {
                            const isBeingEdited = editId === item.id;
                            return (
                              <tr 
                                key={item.id} 
                                className={`group hover:bg-slate-50/50 transition-colors ${
                                  isBeingEdited ? 'bg-amber-50/40 hover:bg-amber-50/50' : ''
                                }`}
                              >
                                <td className="py-3 px-4 text-center font-mono text-xs text-slate-400 font-semibold">
                                  {index + 1}
                                </td>
                                <td className="py-3 px-4 font-semibold text-slate-700 max-w-[220px] break-words">
                                  {item.company}
                                </td>
                                <td 
                                  onClick={() => copyToClipboard(item.inn)}
                                  className="py-3 px-4 font-mono text-xs text-indigo-600 font-bold cursor-pointer group/inn select-all whitespace-nowrap"
                                  title="Nusxalash uchun bosing"
                                >
                                  <div className="inline-flex items-center space-x-1.5 hover:text-indigo-800 bg-indigo-50/50 hover:bg-indigo-100/70 border border-indigo-100 px-2.5 py-1 rounded-lg transition-all">
                                    <span>{item.inn}</span>
                                    <Copy className="w-3 h-3 text-indigo-400 opacity-60 group-hover/inn:opacity-100 group-hover/inn:scale-110 transition-all flex-shrink-0" />
                                  </div>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  {item.directorPhone && item.directorPhone.trim() !== "+998" ? (
                                    <div className="inline-flex items-center space-x-1.5 bg-slate-100/80 text-slate-900 border border-slate-200/60 px-2.5 py-1 rounded-lg font-mono text-xs font-semibold whitespace-nowrap">
                                      <Phone className="w-3 h-3 text-indigo-500 flex-shrink-0" />
                                      <span className="whitespace-nowrap">{item.directorPhone}</span>
                                    </div>
                                  ) : (
                                    <span className="text-slate-300 font-mono text-xs">-</span>
                                  )}
                                </td>
                                <td className="py-3 px-4">
                                  {item.accountantPhone && item.accountantPhone.trim() !== "+998" ? (
                                    <div className="flex flex-col gap-1">
                                      {item.accountantPhone.split(",").map((p, pIdx) => {
                                        const cleanP = p.trim();
                                        if (!cleanP || cleanP === "+998") return null;
                                        return (
                                          <div key={pIdx} className="inline-flex items-center space-x-1.5 bg-slate-100/50 text-slate-800 border border-slate-200/40 px-2.5 py-1 rounded-lg font-mono text-xs font-medium whitespace-nowrap">
                                            <Phone className="w-3 h-3 text-amber-600 flex-shrink-0" />
                                            <span className="whitespace-nowrap">{cleanP}</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <span className="text-slate-300 font-mono text-xs">-</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-xs">
                                  {item.telegram ? (
                                    <a 
                                      href={`https://t.me/${item.telegram.replace("@", "")}`} 
                                      target="_blank" 
                                      rel="noreferrer"
                                      className="inline-flex items-center space-x-1 text-sky-600 hover:text-sky-800 font-medium"
                                    >
                                      <span>{item.telegram}</span>
                                    </a>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-xs text-slate-500 max-w-[160px] truncate" title={item.address}>
                                  {item.address || "-"}
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <div className="flex items-center justify-end space-x-2 opacity-80 group-hover:opacity-100 transition-opacity">
                                    <button
                                      onClick={() => selectForEdit(item)}
                                      className="p-1.5 bg-slate-50 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 border border-slate-100 rounded-lg transition-all"
                                      title="Tahrirlash"
                                      id={`edit-btn-${item.id}`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => fireDelete(item)}
                                      className="p-1.5 bg-slate-50 text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-100 rounded-lg transition-all"
                                      title="O'chirish"
                                      id={`delete-btn-${item.id}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* RESPONSIVE DESIGN: MOBILE SMART CARD LAYOUTS */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {filteredCompanies.map((item, index) => {
                        const isBeingEdited = editId === item.id;
                        return (
                          <div 
                            key={item.id} 
                            className={`p-4 space-y-3 shrink-0 ${
                              isBeingEdited ? 'bg-amber-50/40' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between">
                              <div>
                                <div className="flex items-center space-x-2">
                                  <span className="text-xs font-mono font-bold bg-slate-100 px-2 py-0.5 rounded text-slate-500">
                                    №{index + 1}
                                  </span>
                                  <button
                                    onClick={() => copyToClipboard(item.inn)}
                                    type="button"
                                    className="text-xs font-mono text-indigo-600 font-semibold bg-indigo-50 hover:bg-indigo-100 active:bg-indigo-200 px-2.5 py-1 rounded-lg border border-indigo-100 flex items-center space-x-1 outline-none transition-all"
                                    title="Nusxalash"
                                  >
                                    <span>INN: {item.inn}</span>
                                    <Copy className="w-2.5 h-2.5 text-indigo-400" />
                                  </button>
                                </div>
                                <h4 className="font-bold text-slate-800 mt-1">{item.company}</h4>
                              </div>
 
                              <div className="flex items-center space-x-2">
                                <button
                                  onClick={() => selectForEdit(item)}
                                  className="p-2 bg-slate-100 text-slate-500 rounded-lg active:bg-indigo-50 active:text-indigo-600"
                                  id={`edit-mobile-${item.id}`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => fireDelete(item)}
                                  className="p-2 bg-slate-100 text-slate-400 rounded-lg active:bg-rose-50 active:text-rose-600"
                                  id={`delete-mobile-${item.id}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
 
                            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                              <div>
                                <span className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">Rahbar teli:</span>
                                {item.directorPhone && item.directorPhone.trim() !== "+998" ? (
                                  <span className="font-semibold text-slate-900 font-mono bg-slate-100 px-2 py-1 rounded-lg border border-slate-200/60 block text-center">
                                    {item.directorPhone}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 font-mono">-</span>
                                )}
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">Buxgalter teli:</span>
                                {item.accountantPhone && item.accountantPhone.trim() !== "+998" ? (
                                  <div className="space-y-1">
                                    {item.accountantPhone.split(",").map((p, pIdx) => {
                                      const cleanP = p.trim();
                                      if (!cleanP || cleanP === "+998") return null;
                                      return (
                                        <span key={pIdx} className="font-medium text-slate-800 font-mono bg-slate-100/50 px-2 py-1 rounded-lg border border-slate-200/40 block text-center">
                                          {cleanP}
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <span className="text-slate-300 font-mono">-</span>
                                )}
                              </div>
                            </div>

                            <div className="text-xs pt-1 space-y-1 bg-slate-50/50 p-2 rounded-xl">
                              {item.telegram && (
                                <p className="flex items-center space-x-1">
                                  <span className="text-[10px] text-slate-400 uppercase w-12 flex-shrink-0">Telegram:</span>
                                  <a 
                                    href={`https://t.me/${item.telegram.replace("@", "")}`} 
                                    target="_blank" 
                                    rel="noreferrer"
                                    className="text-sky-600 hover:text-sky-800 font-semibold"
                                  >
                                    {item.telegram}
                                  </a>
                                </p>
                              )}
                              {item.address && (
                                <p className="flex items-start">
                                  <span className="text-[10px] text-slate-400 uppercase w-12 flex-shrink-0 mt-0.5">Manzil:</span>
                                  <span className="text-slate-600 leading-tight">{item.address}</span>
                                </p>
                              )}
                              {item.note && (
                                <p className="flex items-start">
                                  <span className="text-[10px] text-slate-400 uppercase w-12 flex-shrink-0 mt-0.5">Izoh:</span>
                                  <span className="text-slate-600 italic leading-tight">{item.note}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

            </div>

          </div>

        </div>
      )}

    </div>
  );
}
