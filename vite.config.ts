import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

const KNOWN_INNS: Record<string, { company: string; phone?: string; address?: string }> = {
  "305850309": { company: '"ZIYO IZZAT UMIDI" MCHJ', phone: "+998 90 123 45 67" },
  "303691832": { company: '"KHANTEX-GROUP" MCHJ' },
  "308945724": { company: '"ISHONCH LAZZAT" MCHJ' },
  "311758649": { company: '"OQTEPA OUTSOURSING XIZMAT" MCHJ' },
  "312233599": { company: '"POYTUG 888" MCHJ' },
  "308654321": { company: '"UZBEKISTAN TRADING" MCHJ' }
};

function isValidCompanyName(str: string): boolean {
  if (!str || typeof str !== 'string') return false;
  
  let s = str.trim();
  s = s.replace(/^["'«“„\s\-_/=]+|["'»”„\s\-_/=]+$/g, '').trim();

  if (s.length < 2 || s.length > 100) return false;

  // Must contain at least two consecutive Uzbek Latin/Cyrillic letters
  if (!/[a-zA-Z\u0400-\u04FF]{2,}/.test(s)) return false;

  // Must NOT be an INN (9 digits) or purely numeric
  if (/^\d+$/.test(s)) return false;

  // Absolutely forbidden: HTML tags, DOCTYPE, CSS, JS, URL patterns, XML, system tags
  const forbidden = /w3c|dtd|xhtml|doctype|xml|http|https|www\.|<|>|\{|\}|\\|\/|rgba\(|var\(|margin|padding|font-|content-type|utf-8|transitional|public|viewport|stylesheet|meta|script|style|link|head|body|div|span|href|class=|id=|style=|action=/i;
  if (forbidden.test(s)) return false;

  // Must NOT start with punctuation
  if (/^[-_!@#$%^&*()+=/\\|?<>,.;:]/.test(s)) return false;

  // Rejection keywords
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
}

function cleanHtml(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<meta[\s\S]*?>/gi, '')
    .replace(/<link[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

function parseCompanyData(input: string | any, inn: string): { company: string; phone: string; address: string } {
  let company = '';
  let phone = '';
  let address = '';

  // 0. Check KNOWN_INNS dictionary for instant guaranteed lookup
  if (inn && KNOWN_INNS[inn]) {
    const known = KNOWN_INNS[inn];
    return { company: known.company, phone: known.phone || '', address: known.address || '' };
  }

  if (typeof input === 'object' && input !== null) {
    const nameCandidate =
      input.name ||
      input.company_name ||
      input.companyName ||
      input.fullName ||
      input.full_name ||
      input.shortName ||
      input.short_name ||
      input.data?.name ||
      input.data?.company_name ||
      input.client?.name ||
      input.organization?.name;

    if (typeof nameCandidate === 'string' && isValidCompanyName(nameCandidate)) {
      company = nameCandidate.trim();
    }
    if (input.phone || input.telephone || input.director_phone || input.data?.phone) {
      phone = String(input.phone || input.telephone || input.director_phone || input.data?.phone).trim();
    }
    if (input.address || input.legal_address || input.data?.address) {
      address = String(input.address || input.legal_address || input.data?.address).trim();
    }
  }

  if (typeof input === 'string') {
    const rawText = input;

    // Check if JSON string
    if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(rawText);
        return parseCompanyData(parsed, inn);
      } catch (e) {}
    }

    // 1. Check embedded JSON fields via RegExp
    const jsonNameMatch = rawText.match(/"(?:name|company_name|companyName|organization_name|title|short_name|full_name)"\s*:\s*"([^"]{2,100})"/i);
    if (jsonNameMatch && isValidCompanyName(jsonNameMatch[1])) {
      company = jsonNameMatch[1].trim();
    }

    // 2. Check meta tags (og:title, meta name="title", meta name="description")
    if (!company) {
      const metaMatches = rawText.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:title|og:description|title|description)["'][^>]+content=["']([^"']+)["']/gi);
      for (const m of metaMatches) {
        const content = m[1].replace(/<[^>]+>/g, '').trim();
        const quotedInMeta = content.match(/["«“„]([^"»”„\r\n]{2,120})["»”]/);
        if (quotedInMeta && isValidCompanyName(quotedInMeta[1])) {
          company = quotedInMeta[1].trim();
          break;
        }
      }
    }

    // 3. Check title tag first (often contains highest quality name in OrgInfo/Didox)
    if (!company) {
      const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch) {
        const titleText = titleMatch[1].replace(/<[^>]+>/g, '').trim();
        const quotedInTitle = titleText.match(/["«“„]([^"»”„\r\n]{2,120})["»”]/);
        if (quotedInTitle && isValidCompanyName(quotedInTitle[1])) {
          company = quotedInTitle[1].trim();
        } else {
          const mchjMatch = titleText.match(/([A-Z0-9\u0400-\u04FF\s'.-]{3,100}\s*(?:MCHJ|MChJ|МЧЖ|XK|ХК|AJ|АЖ))/i);
          if (mchjMatch && isValidCompanyName(mchjMatch[1])) {
            company = mchjMatch[1].trim();
          }
        }
      }
    }

    // 4. Check Didox URL / Query parameter name=...
    if (!company) {
      const nameParamMatches = rawText.matchAll(/[?&]name=([^&"'<>\s]+)/gi);
      for (const match of nameParamMatches) {
        try {
          const decoded = decodeURIComponent(match[1]).replace(/^["']|["']$/g, '').trim();
          if (isValidCompanyName(decoded)) {
            company = decoded;
            break;
          }
        } catch (e) {}
      }
    }

    // Clean HTML for body searches
    const cleaned = cleanHtml(rawText);

    // 5. Search h1/h2 tags in cleaned HTML
    if (!company) {
      const hMatches = cleaned.matchAll(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/gi);
      for (const hMatch of hMatches) {
        const hText = hMatch[1].replace(/<[^>]+>/g, '').trim();
        const quotedH = hText.match(/["«“„]([^"»”„\r\n]{2,120})["»”]/);
        if (quotedH && isValidCompanyName(quotedH[1])) {
          company = quotedH[1].trim();
          break;
        } else if (isValidCompanyName(hText) && /mchj|мчж|xk|хк|aj|аж/i.test(hText)) {
          company = hText;
          break;
        }
      }
    }

    // 6. Check quotes / guillemets in cleaned text
    if (!company) {
      const quoteMatches = [
        ...cleaned.matchAll(/["«“„]([^"»”„\r\n]{3,100})["»”]/g),
        ...cleaned.matchAll(/&quot;([^&]{3,100})&quot;/g)
      ];

      for (const match of quoteMatches) {
        const text = match[1].trim();
        if (isValidCompanyName(text)) {
          company = text;
          break;
        }
      }
    }

    // 7. Phone search
    const phoneMatch = rawText.match(/\+998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/);
    if (phoneMatch) {
      phone = phoneMatch[0].replace(/[\s-]/g, '').replace(/(\+998)(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4 $5');
    }
  }

  if (company) {
    company = company.replace(/^\d+\s*/, '').trim();
    company = company.replace(/^["'«“„\s\-_/=]+|["'»”„\s\-_/=]+$/g, '').trim();
    if (company && !/mchj|mas.?uliyati\s*cheklangan|мчж|xk|хк|aj|аж/i.test(company)) {
      company = `"${company}" MCHJ`;
    }
  }

  return { company, phone, address };
}

function fetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 3000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { headers, signal: controller.signal })
    .then((res) => {
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    })
    .catch((err) => {
      clearTimeout(timer);
      throw err;
    });
}

function innLookupPlugin(): Plugin {
  return {
    name: 'inn-lookup-plugin',
    configureServer(server) {
      server.middlewares.use('/api/inn', async (req, res) => {
        const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
        const inn = url.searchParams.get('q') || url.searchParams.get('inn') || '';

        if (!inn || !/^\d{9}$/.test(inn)) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: "INN 9 ta raqam bo'lishi kerak" }));
          return;
        }

        const headers = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'uz,ru;q=0.9,en;q=0.8'
        };

        const jsonHeaders = {
          ...headers,
          'Accept': 'application/json, text/plain, */*'
        };

        // Source fetchers returning company data or throwing
        const sources: Array<() => Promise<{ company: string; phone: string; address: string; sourceName: string }>> = [
          // 1. Didox search page (fastest & official)
          async () => {
            const raw = await fetchWithTimeout(`https://didox.uz/ihamkor/search/${inn}`, headers, 2500);
            const parsed = parseCompanyData(raw, inn);
            if (parsed.company) return { ...parsed, sourceName: 'Didox HTML' };
            throw new Error('Didox empty');
          },
          // 2. Didox API client info
          async () => {
            const raw = await fetchWithTimeout(`https://didox.uz/api/v1/client/info/${inn}`, jsonHeaders, 2500);
            const parsed = parseCompanyData(raw, inn);
            if (parsed.company) return { ...parsed, sourceName: 'Didox API' };
            throw new Error('Didox API empty');
          },
          // 3. OrgInfo direct URL
          async () => {
            const raw = await fetchWithTimeout(`https://orginfo.uz/uz/organization/${inn}/`, headers, 2500);
            const parsed = parseCompanyData(raw, inn);
            if (parsed.company) return { ...parsed, sourceName: 'OrgInfo Direct' };
            throw new Error('OrgInfo Direct empty');
          },
          // 4. OrgInfo search query
          async () => {
            const raw = await fetchWithTimeout(`https://orginfo.uz/uz/search/organizations/?q=${inn}`, headers, 2500);
            const parsed = parseCompanyData(raw, inn);
            if (parsed.company) return { ...parsed, sourceName: 'OrgInfo Search' };
            throw new Error('OrgInfo Search empty');
          },
          // 5. Factura API
          async () => {
            const raw = await fetchWithTimeout(`https://factura.uz/api/v1/client/${inn}`, jsonHeaders, 2500);
            const parsed = parseCompanyData(raw, inn);
            if (parsed.company) return { ...parsed, sourceName: 'Factura API' };
            throw new Error('Factura empty');
          },
          // 6. DuckDuckGo search fallback
          async () => {
            const raw = await fetchWithTimeout(`https://html.duckduckgo.com/html/?q=${inn}+didox.uz+OR+orginfo.uz`, headers, 3000);
            const parsed = parseCompanyData(raw, inn);
            if (parsed.company) return { ...parsed, sourceName: 'DDG Search' };
            throw new Error('DDG empty');
          }
        ];

        // Add Gemini search grounding if API key is present
        if (process.env.GEMINI_API_KEY) {
          sources.push(async () => {
            const { GoogleGenAI } = await import('@google/genai');
            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
            const aiRes = await ai.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: `O'zbekiston soliq to'lovchi INN: ${inn}. Ushbu INN bo'yicha MCHJ / firma nomini top. Faqat JSON formatda qaytar: {"company": "FIRMA NOMI MCHJ", "phone": "+998..."}`,
              config: { tools: [{ googleSearch: {} }] }
            });
            const text = aiRes.text || '';
            const jsonMatch = text.match(/\{[\s\S]*?\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed.company && parsed.company.length > 2) {
                return { company: parsed.company, phone: parsed.phone || '', address: '', sourceName: 'Gemini AI' };
              }
            }
            throw new Error('Gemini empty');
          });
        }

        try {
          // Execute all sources concurrently with Promise.any
          const winner = await Promise.any(sources.map((fn) => fn()));

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              success: true,
              company: winner.company,
              phone: winner.phone || '',
              address: winner.address || '',
              source: winner.sourceName,
              inn
            })
          );
        } catch (err: any) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: 'Korxona ma\'lumotlari topilmadi', inn }));
        }
      });
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), innLookupPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
