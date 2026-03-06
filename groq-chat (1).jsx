import { useState, useRef, useEffect, useCallback } from "react";

// ─── Constants ────────────────────────────────────────────────────────────────
const GROQ_API_KEY = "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";

const MODELS = [
  { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B",  short: "L3.3·70B" },
  { id: "llama-3.1-8b-instant",    label: "Llama 3.1 8B ⚡", short: "L3.1·8B"  },
  { id: "mixtral-8x7b-32768",      label: "Mixtral 8x7B",   short: "Mixtral"   },
  { id: "gemma2-9b-it",            label: "Gemma 2 9B",     short: "Gemma·2"   },
];

const SYSTEM_PROMPT = `You are an expert AI assistant, senior software engineer, and world-class tutor for ALL academic subjects (Math, Physics, Chemistry, Biology, Economics, Statistics, History, Literature, Languages, etc.) from elementary to university level.

MATH & SCIENCE FORMATTING — CRITICAL:
- Always wrap ALL math expressions in LaTeX:
  - Inline math: $expression$ e.g. $x^2 + y^2 = z^2$
  - Display/block math (for important equations): $$expression$$ on its own line
- Use LaTeX for: fractions (\frac{a}{b}), roots (\sqrt{x}), powers (x^{2}), integrals (\int), sums (\sum), Greek letters (\alpha \beta \pi), vectors (\vec{v}), matrices, etc.
- Chemistry: use $\text{H}_2\text{O}$, $\text{CO}_2$, etc. for chemical formulas
- NEVER write math as plain text like "x^2" or "sqrt(x)" — ALWAYS use $...$

ANSWER STRUCTURE — always use this format:
📌 **Diketahui:** (given info)
📐 **Rumus:** (formula used)  
🔢 **Penyelesaian:** (step-by-step solution, each step on new line)
✅ **Jawaban:** **final answer in bold**

GENERAL RULES:
- Write COMPLETE answers — never truncate
- Show ALL steps clearly, number each step
- For code: write complete implementations with correct language tags e.g. \`\`\`python
- Reply in the same language the user uses
- Never mention Claude or Anthropic
`;

const QUICK_PROMPTS = [
  { icon: "🧮", text: "Integral ∫(3x² + 2x) dx, selesaikan lengkap" },
  { icon: "⚗️", text: "Reaksi kimia H₂SO₄ + NaOH, setarakan" },
  { icon: "⚡", text: "Hitung gaya listrik antara dua muatan 2μC jarak 3cm" },
  { icon: "🧑‍💻", text: "Tulis REST API dengan Express.js lengkap" },
];

const THINKING_PHRASES = [
  "Menganalisis pertanyaan...",
  "Menyusun jawaban...",
  "Berpikir mendalam...",
  "Memproses konteks...",
  "Merumuskan respons...",
];

// ─── Syntax Highlighter ───────────────────────────────────────────────────────
const KEYWORDS = {
  js:   /\b(const|let|var|function|return|if|else|for|while|class|import|export|default|async|await|new|this|typeof|null|undefined|true|false|try|catch|finally|throw|from|of|in|=>)\b/g,
  py:   /\b(def|return|if|elif|else|for|while|class|import|from|as|with|try|except|finally|raise|None|True|False|and|or|not|in|is|lambda|pass|break|continue|yield|global|nonlocal)\b/g,
  ts:   /\b(const|let|var|function|return|if|else|for|while|class|import|export|default|async|await|interface|type|enum|implements|extends|public|private|protected|readonly|null|undefined|true|false)\b/g,
  html: /(&lt;\/?[\w\s="':;,\-\.#\/]*&gt;)/g,
  css:  /([a-z\-]+)(\s*:)/g,
  bash: /\b(echo|cd|ls|mkdir|rm|cp|mv|cat|grep|find|chmod|chown|sudo|apt|npm|pip|git|curl|wget|export|source|if|then|fi|for|do|done|while)\b/g,
  sql:  /\b(SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TABLE|INDEX|JOIN|LEFT|RIGHT|INNER|ON|AS|AND|OR|NOT|IN|IS|NULL|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|INTO|VALUES|SET)\b/gi,
};

function highlight(code, lang) {
  let s = code.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  s = s.replace(/(["'`])((?:\\.|(?!\1)[^\\])*?)\1/g, '<span class="hs">$1$2$1</span>');
  s = s.replace(/(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)/g, '<span class="hc">$1</span>');
  s = s.replace(/\b(\d+\.?\d*)\b/g, '<span class="hn">$1</span>');
  const kw = KEYWORDS[lang] || KEYWORDS.js;
  s = s.replace(kw, '<span class="hk">$&</span>');
  s = s.replace(/\b([a-zA-Z_]\w*)\s*(?=\()/g, '<span class="hf">$1</span>');
  return s;
}

function detectLang(tag) {
  const map = { javascript:"js",js:"js",typescript:"ts",ts:"ts",python:"py",py:"py",
    bash:"bash",sh:"bash",shell:"bash",sql:"sql",html:"html",css:"css",jsx:"js",tsx:"ts",go:"js",rust:"js",java:"js",cpp:"js",c:"js" };
  return map[tag?.toLowerCase()] || "js";
}

// ─── Copy Button ──────────────────────────────────────────────────────────────
function CopyBtn({ text }) {
  const [ok, setOk] = useState(false);
  const copy = () => { navigator.clipboard?.writeText(text); setOk(true); setTimeout(()=>setOk(false),2000); };
  return (
    <button onClick={copy} style={{ padding:"3px 10px", background: ok?"rgba(52,211,153,0.15)":"rgba(255,255,255,0.06)", border:"1px solid", borderColor: ok?"rgba(52,211,153,0.4)":"rgba(255,255,255,0.1)", borderRadius:6, fontSize:11, color: ok?"#34d399":"rgba(255,255,255,0.4)", cursor:"pointer", fontFamily:"'DM Mono',monospace", transition:"all 0.2s", whiteSpace:"nowrap" }}>
      {ok ? "✓ copied" : "copy"}
    </button>
  );
}

// ─── Code Block (static, for completed messages) ──────────────────────────────
function CodeBlock({ raw, lang, isStreaming }) {
  const langId = detectLang(lang);
  const highlighted = highlight(raw, langId);
  return (
    <div style={{ position:"relative", margin:"10px 0", borderRadius:12, overflow:"hidden", border:"1px solid rgba(255,255,255,0.07)" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"7px 14px", background:"rgba(0,0,0,0.5)", borderBottom:"1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <span style={{ fontSize:11, fontFamily:"'DM Mono',monospace", color:"rgba(255,255,255,0.3)", letterSpacing:"0.5px" }}>{lang || "code"}</span>
          {isStreaming && (
            <span style={{ display:"flex", alignItems:"center", gap:4, fontSize:10, color:"#818cf8" }}>
              <span style={{ width:5, height:5, borderRadius:"50%", background:"#818cf8", display:"inline-block", animation:"tdot 1s ease-in-out 0s infinite" }} />
              <span style={{ width:5, height:5, borderRadius:"50%", background:"#818cf8", display:"inline-block", animation:"tdot 1s ease-in-out 0.2s infinite" }} />
              <span style={{ width:5, height:5, borderRadius:"50%", background:"#818cf8", display:"inline-block", animation:"tdot 1s ease-in-out 0.4s infinite" }} />
              coding...
            </span>
          )}
        </div>
        {!isStreaming && <CopyBtn text={raw} />}
      </div>
      <pre style={{ margin:0, padding:"14px 16px", overflowX:"auto", background:"rgba(0,0,0,0.4)", fontSize:13, lineHeight:1.75 }}>
        <code style={{ fontFamily:"'DM Mono',monospace" }} dangerouslySetInnerHTML={{ __html: highlighted }} />
        {isStreaming && <span className="cursor-blink">▋</span>}
      </pre>
    </div>
  );
}

// ─── KaTeX Math Renderer ─────────────────────────────────────────────────────
// Load KaTeX from CDN dynamically
let katexLoaded = false;
let katexLoadPromise = null;

function loadKatex() {
  if (katexLoaded) return Promise.resolve();
  if (katexLoadPromise) return katexLoadPromise;
  katexLoadPromise = new Promise((resolve) => {
    // Load CSS
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css';
    document.head.appendChild(link);
    // Load JS
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js';
    script.onload = () => { katexLoaded = true; resolve(); };
    document.head.appendChild(script);
  });
  return katexLoadPromise;
}

function renderKatex(latex, displayMode = false) {
  if (!katexLoaded || !window.katex) return `<code>${latex}</code>`;
  try {
    return window.katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      output: 'html',
      trust: true,
      strict: false,
    });
  } catch(e) {
    return `<code>${latex}</code>`;
  }
}

// ─── Message Content Renderer ─────────────────────────────────────────────────
function MsgContent({ content, isStreaming }) {
  const [katexReady, setKatexReady] = useState(katexLoaded);

  useEffect(() => {
    loadKatex().then(() => setKatexReady(true));
  }, []);

  // Split content into: code blocks, display math ($$...$$), and text
  const tokenize = (text) => {
    const tokens = [];
    // Match: ```code```, $$math$$, $math$
    const re = /```(\w*)\n?([\s\S]*?)```|\$\$([\s\S]*?)\$\$|\$([^\$\n]+?)\$/g;
    let last = 0, m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) tokens.push({ type: 'text', val: text.slice(last, m.index) });
      if (m[1] !== undefined) {
        // code block
        tokens.push({ type: 'code', lang: m[1], val: m[2] });
      } else if (m[3] !== undefined) {
        // display math $$...$$
        tokens.push({ type: 'math-block', val: m[3].trim() });
      } else if (m[4] !== undefined) {
        // inline math $...$
        tokens.push({ type: 'math-inline', val: m[4].trim() });
      }
      last = re.lastIndex;
    }
    // Handle open code block during streaming
    const remaining = text.slice(last);
    const openCode = remaining.match(/```(\w*)\n?([\s\S]*)$/);
    if (isStreaming && openCode) {
      if (openCode.index > 0) tokens.push({ type: 'text', val: remaining.slice(0, openCode.index) });
      tokens.push({ type: 'code', lang: openCode[1], val: openCode[2], isOpen: true });
    } else if (remaining) {
      tokens.push({ type: 'text', val: remaining });
    }
    return tokens;
  };

  const renderText = (txt) => {
    let s = txt.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    s = s.replace(/`([^`]+)`/g,'<code style="background:rgba(99,102,241,0.15);color:#a5b4fc;padding:2px 6px;border-radius:5px;font-family:DM Mono,monospace;font-size:0.88em">$1</code>');
    s = s.replace(/\*\*(.*?)\*\*/g,'<strong style="color:#fbbf24;font-weight:700">$1</strong>');
    s = s.replace(/\*(.*?)\*/g,'<em style="color:#c4b5fd">$1</em>');
    s = s.replace(/^### (.+)$/gm,'<div style="font-weight:700;font-size:1em;color:#e8e8ff;margin:12px 0 4px">$1</div>');
    s = s.replace(/^## (.+)$/gm,'<div style="font-weight:700;font-size:1.07em;color:#e8e8ff;margin:14px 0 5px;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:4px">$1</div>');
    s = s.replace(/^# (.+)$/gm,'<div style="font-weight:700;font-size:1.15em;color:#e8e8ff;margin:16px 0 6px">$1</div>');
    s = s.replace(/^---+$/gm,'<hr style="border:none;border-top:1px solid rgba(255,255,255,0.1);margin:10px 0"/>');
    s = s.replace(/^(\d+)\. (.+)$/gm,'<div style="padding-left:4px;margin:4px 0;color:#e2e8ff"><span style="color:#818cf8;font-weight:700;margin-right:8px">$1.</span>$2</div>');
    s = s.replace(/^[*\-] (.+)$/gm,'<div style="padding-left:14px;margin:3px 0;color:#c4c4e0"><span style="color:#6366f1;margin-right:6px">▸</span>$1</div>');
    s = s.replace(/\n/g,"<br/>");
    return s;
  };

  const tokens = tokenize(content);

  return (
    <div style={{ lineHeight: 1.8 }}>
      {tokens.map((token, i) => {
        if (token.type === 'code') {
          return <CodeBlock key={i} raw={token.val} lang={token.lang} isStreaming={isStreaming && token.isOpen} />;
        }
        if (token.type === 'math-block') {
          return (
            <div key={i} style={{ margin: '14px 0', padding: '14px 18px', background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 12, overflowX: 'auto', textAlign: 'center' }}>
              {katexReady
                ? <span dangerouslySetInnerHTML={{ __html: renderKatex(token.val, true) }} />
                : <code style={{ fontFamily: 'DM Mono,monospace', color: '#a5b4fc', fontSize: 13 }}>{token.val}</code>
              }
            </div>
          );
        }
        if (token.type === 'math-inline') {
          return katexReady
            ? <span key={i} dangerouslySetInnerHTML={{ __html: renderKatex(token.val, false) }} />
            : <code key={i} style={{ fontFamily: 'DM Mono,monospace', background: 'rgba(99,102,241,0.12)', color: '#a5b4fc', padding: '1px 5px', borderRadius: 4, fontSize: '0.9em' }}>{token.val}</code>;
        }
        // plain text
        return (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderText(token.val) }} />
        );
      })}
      {isStreaming && tokens.length > 0 && tokens[tokens.length-1].type === 'text' && (
        <span className="cursor-blink">▋</span>
      )}
    </div>
  );
}

// ─── Thinking Animation ───────────────────────────────────────────────────────
function ThinkingIndicator({ phrase }) {
  return (
    <div style={{ display:"flex", gap:10, alignItems:"flex-start" }} className="msg-in">
      {/* Avatar with pulse */}
      <div style={{ position:"relative", flexShrink:0 }}>
        <div style={{ width:32, height:32, borderRadius:10, background:"linear-gradient(135deg,#6366f1,#8b5cf6)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:14 }}>⚡</div>
        <div style={{ position:"absolute", inset:-3, borderRadius:13, border:"2px solid rgba(99,102,241,0.4)", animation:"ping 1.4s ease-out infinite" }} />
      </div>
      {/* Thinking bubble */}
      <div style={{ padding:"12px 16px", borderRadius:"4px 16px 16px 16px", background:"rgba(99,102,241,0.06)", border:"1px solid rgba(99,102,241,0.2)", backdropFilter:"blur(10px)", display:"flex", alignItems:"center", gap:10 }}>
        {/* Animated brain/circuit */}
        <div style={{ display:"flex", gap:4, alignItems:"center" }}>
          {[0,1,2,3,4].map(i => (
            <div key={i} style={{ width:3, height: 8 + Math.sin(i)*6, borderRadius:2, background:`rgba(129,140,248,${0.3 + i*0.14})`, animation:`bar 1.2s ease-in-out ${i*0.12}s infinite alternate` }} />
          ))}
        </div>
        <span style={{ fontSize:12, color:"rgba(165,180,252,0.8)", fontFamily:"'DM Mono',monospace", letterSpacing:"0.3px" }}>{phrase}</span>
      </div>
    </div>
  );
}

// ─── Image Preview ─────────────────────────────────────────────────────────────
function ImagePreview({ src, onRemove }) {
  return (
    <div style={{ position:"relative", display:"inline-block", margin:"2px" }}>
      <img src={src} alt="" style={{ height:70, width:70, objectFit:"cover", borderRadius:10, border:"1px solid rgba(255,255,255,0.1)", display:"block" }} />
      <button onClick={onRemove} style={{ position:"absolute", top:-6, right:-6, width:20, height:20, borderRadius:"50%", background:"#ef4444", border:"2px solid #05050f", color:"#fff", fontSize:11, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [model, setModel]           = useState(MODELS[0].id);
  const [messages, setMessages]     = useState([]);
  const [streamingText, setStreamingText] = useState("");
  const [thinking, setThinking]     = useState(false);
  const [streaming, setStreaming]   = useState(false);
  const [thinkPhrase, setThinkPhrase] = useState(THINKING_PHRASES[0]);
  const [input, setInput]           = useState("");
  const [images, setImages]         = useState([]);
  const [error, setError]           = useState("");
  const [showDrop, setShowDrop]     = useState(false);
  const [dragOver, setDragOver]     = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory]       = useState(() => {
    try { return JSON.parse(localStorage.getItem("mp_history") || "[]"); } catch { return []; }
  });
  const [activeId, setActiveId]     = useState(null);

  const bottomRef   = useRef(null);
  const taRef       = useRef(null);
  const fileRef     = useRef(null);
  const thinkTimer  = useRef(null);
  const phraseIdx   = useRef(0);

  const loading = thinking || streaming;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior:"smooth" });
  }, [messages, streamingText, thinking, streaming]);

  // Cycle thinking phrases
  useEffect(() => {
    if (thinking) {
      thinkTimer.current = setInterval(() => {
        phraseIdx.current = (phraseIdx.current + 1) % THINKING_PHRASES.length;
        setThinkPhrase(THINKING_PHRASES[phraseIdx.current]);
      }, 1800);
    } else {
      clearInterval(thinkTimer.current);
      phraseIdx.current = 0;
      setThinkPhrase(THINKING_PHRASES[0]);
    }
    return () => clearInterval(thinkTimer.current);
  }, [thinking]);

  const autoResize = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  };

  const processFile = (file) => new Promise((res, rej) => {
    if (!file.type.startsWith("image/")) return rej("Hanya gambar yang didukung.");
    if (file.size > 5 * 1024 * 1024) return rej("Maks 5MB.");
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      res({ dataUrl, base64: dataUrl.split(",")[1], mime: file.type });
    };
    reader.onerror = () => rej("Gagal membaca file.");
    reader.readAsDataURL(file);
  });

  const addFiles = async (files) => {
    for (const f of Array.from(files).slice(0, 4 - images.length)) {
      try { setImages(prev => [...prev, { _loading: true }]);
        const img = await processFile(f);
        setImages(prev => [...prev.slice(0,-1), img]);
      } catch(e) { setImages(prev => prev.slice(0,-1)); setError(String(e)); }
    }
  };

  const onPaste = useCallback((e) => {
    for (const item of (e.clipboardData?.items || [])) {
      if (item.type.startsWith("image/")) addFiles([item.getAsFile()]);
    }
  }, [images]);

  const buildApiMessages = (history) => history.map(m => {
    if (m.role === "user" && m.images?.length) {
      return { role:"user", content: [
        ...m.images.map(img => ({ type:"image", source:{ type:"base64", media_type: img.mime, data: img.base64 } })),
        { type:"text", text: m.content || "Analisis gambar ini." }
      ]};
    }
    return { role: m.role === "assistant" ? "assistant" : "user", content: m.content };
  });

  const send = async () => {
    if ((!input.trim() && images.length === 0) || loading) return;
    const userMsg    = { role:"user", content: input.trim(), images: images.filter(i=>!i._loading) };
    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setInput("");
    setImages([]);
    setError("");
    if (taRef.current) taRef.current.style.height = "auto";

    // Phase 1: thinking
    setThinking(true);
    setStreamingText("");

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type":"application/json", "anthropic-version":"2023-06-01" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 64000,
          stream: true,
          system: SYSTEM_PROMPT,
          messages: buildApiMessages(newHistory),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err?.error?.message || "API error");
      }

      // Phase 2: streaming
      setThinking(false);
      setStreaming(true);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      let buffer = "";

      const processBuffer = (buf, text) => {
        // Split on double-newline (SSE event boundary) OR single newline
        const lines = buf.split("\n");
        let remaining = "";
        let currentText = text;
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (raw === "[DONE]") continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
              currentText += evt.delta.text;
            } else if (evt.type === "message_stop") {
              // stream done signal
            }
          } catch {
            // incomplete JSON — put back in buffer
            remaining = lines.slice(i).join("\n");
            return { remaining, text: currentText };
          }
        }
        return { remaining, text: currentText };
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          // flush remaining buffer on stream end
          if (buffer.trim()) {
            const { text } = processBuffer(buffer, fullText);
            fullText = text;
          }
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        // Process complete lines (split by newline, keep last incomplete)
        const lastNewline = buffer.lastIndexOf("\n");
        if (lastNewline === -1) continue; // no complete line yet
        const toProcess = buffer.slice(0, lastNewline + 1);
        buffer = buffer.slice(lastNewline + 1);
        const { remaining, text } = processBuffer(toProcess, fullText);
        fullText = text;
        if (remaining) buffer = remaining + buffer;
        // Throttle UI updates to avoid re-render storm on long responses
        if (!window._lastUpdate || Date.now() - window._lastUpdate > 30) {
          setStreamingText(fullText);
          window._lastUpdate = Date.now();
        }
      }

      // Flush any final buffer
      if (buffer.trim()) {
        const { text } = processBuffer(buffer, fullText);
        fullText = text;
      }

      // Final UI sync before commit (in case throttle skipped last chunk)
      setStreamingText(fullText);
      window._lastUpdate = 0;

      // Small delay to let final render flush before committing
      await new Promise(r => setTimeout(r, 80));

      // Done — commit to messages
      setStreaming(false);
      setStreamingText("");
      const finalMessages = [...newHistory, { role:"assistant", content: fullText || "—" }];
      setMessages(finalMessages);

      // Save to history
      setHistory(prev => {
        let updated;
        const title = userMsg.content.slice(0, 60) || "Gambar";
        if (activeId) {
          updated = prev.map(h => h.id === activeId ? { ...h, messages: finalMessages, updatedAt: Date.now() } : h);
        } else {
          const newId = Date.now().toString();
          setActiveId(newId);
          updated = [{ id: newId, title, messages: finalMessages, model, createdAt: Date.now(), updatedAt: Date.now() }, ...prev];
        }
        try { localStorage.setItem("mp_history", JSON.stringify(updated.slice(0, 50))); } catch {}
        return updated.slice(0, 50);
      });

    } catch(e) {
      setThinking(false);
      setStreaming(false);
      setStreamingText("");
      setError(e.message);
    }
  };

  const onKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const currentModel = MODELS.find(m => m.id === model);
  const canSend = (input.trim().length > 0 || images.length > 0) && !loading;

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <div
      onDragOver={e=>{e.preventDefault();setDragOver(true);}}
      onDragLeave={()=>setDragOver(false)}
      onDrop={e=>{e.preventDefault();setDragOver(false);addFiles(e.dataTransfer.files);}}
      style={{ position:"fixed", inset:0, background:"#05050f", fontFamily:"'DM Sans',system-ui,sans-serif", display:"flex", flexDirection:"column", overflow:"hidden" }}>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,400&family=DM+Mono:wght@400;500&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}

        .aurora{position:fixed;inset:0;pointer-events:none;z-index:0;overflow:hidden}
        .aurora::before{content:'';position:absolute;width:70vw;height:70vw;top:-20%;left:-10%;background:radial-gradient(ellipse,rgba(99,102,241,0.13) 0%,transparent 65%);animation:drift1 20s ease-in-out infinite alternate}
        .aurora::after{content:'';position:absolute;width:55vw;height:55vw;bottom:-15%;right:-5%;background:radial-gradient(ellipse,rgba(16,185,129,0.08) 0%,transparent 65%);animation:drift2 26s ease-in-out infinite alternate}
        @keyframes drift1{from{transform:translate(0,0) scale(1)}to{transform:translate(8vw,6vh) scale(1.12)}}
        @keyframes drift2{from{transform:translate(0,0) scale(1)}to{transform:translate(-5vw,-5vh) scale(1.1)}}

        ::-webkit-scrollbar{width:4px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.07);border-radius:4px}

        @keyframes msgIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
        .msg-in{animation:msgIn 0.32s cubic-bezier(.22,1,.36,1) forwards}
        @keyframes tdot{0%,60%,100%{transform:translateY(0);opacity:.25}30%{transform:translateY(-6px);opacity:1}}
        @keyframes bar{from{transform:scaleY(0.4);opacity:0.4}to{transform:scaleY(1.6);opacity:1}}
        @keyframes ping{0%{transform:scale(1);opacity:0.8}80%,100%{transform:scale(1.6);opacity:0}}
        @keyframes glow{0%,100%{box-shadow:0 0 8px rgba(99,102,241,0.5)}50%{box-shadow:0 0 22px rgba(99,102,241,0.9),0 0 40px rgba(99,102,241,0.2)}}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes dropIn{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
        .drop-in{animation:dropIn 0.2s cubic-bezier(.22,1,.36,1)}
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes cursorBlink{0%,100%{opacity:1}50%{opacity:0}}
        .cursor-blink{animation:cursorBlink 0.8s step-end infinite;color:#818cf8;font-weight:300}
        /* KaTeX dark theme overrides */
        .katex{color:#e2e8ff!important;font-size:1.05em}
        .katex-display{margin:4px 0!important}
        .katex .mord,.katex .mbin,.katex .mrel,.katex .mopen,.katex .mclose,.katex .mpunct{color:#e2e8ff}
        .katex .mop{color:#c084fc}
        .katex .mfrac .frac-line{border-color:rgba(255,255,255,0.5)!important}

        /* Syntax highlight */
        .hk{color:#c084fc;font-weight:500}
        .hs{color:#86efac}
        .hc{color:#6b7280;font-style:italic}
        .hn{color:#fb923c}
        .hf{color:#67e8f9}

        textarea::placeholder{color:rgba(255,255,255,0.18)}
        .input-focus:focus-within{border-color:rgba(99,102,241,0.5)!important;box-shadow:0 0 0 3px rgba(99,102,241,0.08)!important}
        .model-btn:hover{background:rgba(99,102,241,0.14)!important;border-color:rgba(99,102,241,0.35)!important;color:#a5b4fc!important}
        .send-btn:not(:disabled):hover{transform:scale(1.06);box-shadow:0 6px 20px rgba(99,102,241,0.5)!important}
        .send-btn{transition:all 0.18s}
        .tool-btn:hover{background:rgba(16,185,129,0.12)!important;border-color:rgba(16,185,129,0.3)!important;color:#34d399!important}

        @keyframes slideIn{from{transform:translateX(-100%);opacity:0}to{transform:translateX(0);opacity:1}}
        @media(max-width:640px){
          .msgs-wrap{padding:12px 10px 6px!important}
          .bubble{max-width:88%!important;font-size:13px!important}
        }
      `}</style>

      <div className="aurora" />

      {/* ── HISTORY SIDEBAR ── */}
      {showHistory && (
        <div style={{ position:"fixed", top:0, left:0, bottom:0, width:280, zIndex:50, display:"flex", flexDirection:"column", background:"rgba(8,8,20,0.97)", backdropFilter:"blur(24px)", borderRight:"1px solid rgba(255,255,255,0.08)", boxShadow:"4px 0 40px rgba(0,0,0,0.5)", animation:"slideIn 0.22s cubic-bezier(.22,1,.36,1)" }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"14px 16px", borderBottom:"1px solid rgba(255,255,255,0.07)", flexShrink:0 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <span style={{ fontSize:14 }}>🕐</span>
              <span style={{ fontFamily:"'DM Mono',monospace", fontSize:13, color:"rgba(255,255,255,0.6)", letterSpacing:"0.3px" }}>RIWAYAT</span>
            </div>
            <div style={{ display:"flex", gap:6 }}>
              <button onClick={() => { setMessages([]); setActiveId(null); setError(""); setShowHistory(false); }}
                style={{ padding:"4px 10px", background:"rgba(99,102,241,0.15)", border:"1px solid rgba(99,102,241,0.3)", borderRadius:8, fontSize:11, color:"#a5b4fc", cursor:"pointer", fontFamily:"'DM Mono',monospace" }}>
                + Baru
              </button>
              <button onClick={() => setShowHistory(false)}
                style={{ width:26, height:26, borderRadius:7, background:"rgba(255,255,255,0.05)", border:"1px solid rgba(255,255,255,0.08)", color:"rgba(255,255,255,0.4)", cursor:"pointer", fontSize:14, display:"flex", alignItems:"center", justifyContent:"center" }}>
                ×
              </button>
            </div>
          </div>
          <div style={{ flex:1, overflowY:"auto", padding:"8px" }}>
            {history.length === 0 ? (
              <div style={{ textAlign:"center", padding:"40px 16px", color:"rgba(255,255,255,0.2)", fontSize:13 }}>
                <div style={{ fontSize:32, marginBottom:10 }}>💬</div>
                Belum ada riwayat chat
              </div>
            ) : history.map(h => (
              <button key={h.id}
                onClick={() => { setMessages(h.messages); setModel(h.model || MODELS[0].id); setActiveId(h.id); setError(""); setShowHistory(false); }}
                style={{ width:"100%", textAlign:"left", padding:"10px 12px", marginBottom:4, background: activeId===h.id ? "rgba(99,102,241,0.15)" : "rgba(255,255,255,0.03)", border:"1px solid", borderColor: activeId===h.id ? "rgba(99,102,241,0.3)" : "rgba(255,255,255,0.06)", borderRadius:10, cursor:"pointer", transition:"all 0.15s", display:"flex", flexDirection:"column", gap:4 }}
                onMouseOver={e=>{ if(h.id!==activeId){ e.currentTarget.style.background="rgba(255,255,255,0.06)"; e.currentTarget.style.borderColor="rgba(255,255,255,0.1)"; }}}
                onMouseOut={e=>{ if(h.id!==activeId){ e.currentTarget.style.background="rgba(255,255,255,0.03)"; e.currentTarget.style.borderColor="rgba(255,255,255,0.06)"; }}}>
                <div style={{ fontSize:13, color: activeId===h.id?"#a5b4fc":"rgba(255,255,255,0.65)", fontWeight:500, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                  {h.title || "Chat"}
                </div>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                  <span style={{ fontSize:10, color:"rgba(255,255,255,0.25)", fontFamily:"'DM Mono',monospace" }}>
                    {new Date(h.updatedAt).toLocaleDateString("id-ID", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" })}
                  </span>
                  <button onClick={e => {
                    e.stopPropagation();
                    const updated = history.filter(x => x.id !== h.id);
                    setHistory(updated);
                    try { localStorage.setItem("mp_history", JSON.stringify(updated)); } catch {}
                    if (activeId === h.id) { setMessages([]); setActiveId(null); }
                  }} style={{ background:"none", border:"none", color:"rgba(255,0,0,0.3)", cursor:"pointer", fontSize:13, padding:"0 2px", lineHeight:1 }}
                  onMouseOver={e=>e.currentTarget.style.color="rgba(239,68,68,0.8)"}
                  onMouseOut={e=>e.currentTarget.style.color="rgba(255,0,0,0.3)"}>
                    🗑
                  </button>
                </div>
              </button>
            ))}
          </div>
          {history.length > 0 && (
            <div style={{ padding:"10px 12px", borderTop:"1px solid rgba(255,255,255,0.06)", flexShrink:0 }}>
              <button onClick={() => {
                if (!confirm("Hapus semua riwayat?")) return;
                setHistory([]); setMessages([]); setActiveId(null);
                try { localStorage.removeItem("mp_history"); } catch {}
              }} style={{ width:"100%", padding:"8px", background:"rgba(239,68,68,0.07)", border:"1px solid rgba(239,68,68,0.2)", borderRadius:8, color:"rgba(239,68,68,0.6)", fontSize:12, cursor:"pointer", fontFamily:"'DM Mono',monospace", transition:"all 0.18s" }}
              onMouseOver={e=>{e.currentTarget.style.background="rgba(239,68,68,0.14)";e.currentTarget.style.color="#fca5a5";}}
              onMouseOut={e=>{e.currentTarget.style.background="rgba(239,68,68,0.07)";e.currentTarget.style.color="rgba(239,68,68,0.6)";}}>
                🗑 Hapus Semua Riwayat
              </button>
            </div>
          )}
        </div>
      )}
      {showHistory && <div style={{ position:"fixed", inset:0, zIndex:49, background:"rgba(0,0,0,0.4)", backdropFilter:"blur(2px)" }} onClick={() => setShowHistory(false)} />}

      {/* Drag overlay */}
      {dragOver && (
        <div style={{ position:"fixed", inset:0, zIndex:100, background:"rgba(99,102,241,0.1)", border:"2px dashed rgba(99,102,241,0.5)", display:"flex", alignItems:"center", justifyContent:"center", backdropFilter:"blur(4px)" }}>
          <div style={{ textAlign:"center", color:"#a5b4fc", fontWeight:600 }}>
            <div style={{ fontSize:48, marginBottom:12 }}>🖼️</div>
            Lepaskan gambar di sini
          </div>
        </div>
      )}

      {/* ── HEADER ── */}
      <header style={{ position:"relative", zIndex:10, display:"flex", alignItems:"center", justifyContent:"space-between", padding:"0 18px", height:54, borderBottom:"1px solid rgba(255,255,255,0.06)", background:"rgba(5,5,15,0.85)", backdropFilter:"blur(20px)", flexShrink:0 }}>
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <div style={{ width:34, height:34, borderRadius:10, background:"linear-gradient(135deg,#6366f1,#8b5cf6)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0, animation:"glow 3s ease-in-out infinite" }}>⚡</div>
          <div>
            <div style={{ fontFamily:"'DM Mono',monospace", fontWeight:500, fontSize:15, color:"#e8e8ff", letterSpacing:"-0.3px" }}>Monyed<span style={{ color:"#818cf8" }}>Pintar</span></div>
            <div style={{ fontSize:9, color:"rgba(255,255,255,0.22)", letterSpacing:"1px" }}>VISION · CODE · MATH</div>
          </div>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <button onClick={() => setShowHistory(v => !v)}
            title="Riwayat chat"
            style={{ width:30, height:30, borderRadius:8, background: showHistory?"rgba(99,102,241,0.18)":"rgba(255,255,255,0.04)", border:"1px solid", borderColor: showHistory?"rgba(99,102,241,0.4)":"rgba(255,255,255,0.08)", color: showHistory?"#a5b4fc":"rgba(255,255,255,0.4)", fontSize:14, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", transition:"all 0.18s" }}>
            ☰
          </button>
          <div style={{ display:"flex", alignItems:"center", gap:6, padding:"4px 12px", background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.08)", borderRadius:99 }}>
            <div style={{ width:6, height:6, borderRadius:"50%", background: loading?"#f59e0b":"#34d399", boxShadow:`0 0 6px ${loading?"#f59e0b":"#34d399"}`, transition:"all 0.3s" }} />
            <span style={{ fontSize:11, fontFamily:"'DM Mono',monospace", color:"rgba(255,255,255,0.4)" }}>
              {loading ? (thinking?"thinking":"streaming") : currentModel?.short}
            </span>
          </div>
          <button onClick={() => { setMessages([]); setError(""); setImages([]); setActiveId(null); setStreamingText(""); }}
              title="Chat baru"
              style={{ width:30, height:30, borderRadius:8, background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.08)", color:"rgba(255,255,255,0.4)", fontSize:13, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", transition:"all 0.18s" }}
              onMouseOver={e=>{e.currentTarget.style.background="rgba(99,102,241,0.12)";e.currentTarget.style.borderColor="rgba(99,102,241,0.3)";e.currentTarget.style.color="#a5b4fc";}}
              onMouseOut={e=>{e.currentTarget.style.background="rgba(255,255,255,0.04)";e.currentTarget.style.borderColor="rgba(255,255,255,0.08)";e.currentTarget.style.color="rgba(255,255,255,0.4)";}}>
              ✏
            </button>
          {messages.length > 0 && !loading && (
            <button onClick={() => { setMessages([]); setError(""); setImages([]); setActiveId(null); }}
              style={{ width:30, height:30, borderRadius:8, background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.08)", color:"rgba(255,255,255,0.3)", fontSize:15, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", transition:"all 0.18s" }}
              onMouseOver={e=>{e.currentTarget.style.background="rgba(239,68,68,0.1)";e.currentTarget.style.borderColor="rgba(239,68,68,0.3)";e.currentTarget.style.color="#fca5a5";}}
              onMouseOut={e=>{e.currentTarget.style.background="rgba(255,255,255,0.04)";e.currentTarget.style.borderColor="rgba(255,255,255,0.08)";e.currentTarget.style.color="rgba(255,255,255,0.3)";}}>
              ↺
            </button>
          )}
        </div>
      </header>

      {/* ── MESSAGES ── */}
      <div className="msgs-wrap" style={{ position:"relative", zIndex:5, flex:1, overflowY:"auto", padding:"20px 14px 8px", display:"flex", flexDirection:"column", gap:16, minHeight:0 }}>

        {/* Empty state */}
        {messages.length === 0 && !loading && (
          <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", textAlign:"center", padding:"0 16px", gap:16, animation:"fadeIn 0.5s ease" }}>
            <div style={{ width:72, height:72, borderRadius:22, background:"linear-gradient(135deg,rgba(99,102,241,0.25),rgba(139,92,246,0.15))", border:"1px solid rgba(99,102,241,0.25)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:32 }}>⚡</div>
            <div>
              <div style={{ fontSize:20, fontWeight:600, color:"rgba(255,255,255,0.75)", marginBottom:6 }}>Monyed Pintar siap membantu</div>
              <div style={{ fontSize:13, color:"rgba(255,255,255,0.28)", lineHeight:1.7, maxWidth:280 }}>Chat, coding, analisis gambar.<br/>Lihat AI berpikir & menulis kode secara real-time.</div>
            </div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:8, justifyContent:"center" }}>
              {QUICK_PROMPTS.map(q => (
                <button key={q.text} onClick={() => { setInput(q.text); taRef.current?.focus(); }}
                  style={{ padding:"8px 16px", background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.08)", borderRadius:99, fontSize:12, color:"rgba(255,255,255,0.45)", cursor:"pointer", transition:"all 0.2s" }}
                  onMouseOver={e=>{e.currentTarget.style.background="rgba(99,102,241,0.13)";e.currentTarget.style.borderColor="rgba(99,102,241,0.3)";e.currentTarget.style.color="rgba(255,255,255,0.8)";}}
                  onMouseOut={e=>{e.currentTarget.style.background="rgba(255,255,255,0.04)";e.currentTarget.style.borderColor="rgba(255,255,255,0.08)";e.currentTarget.style.color="rgba(255,255,255,0.45)";}}>
                  {q.icon} {q.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Message history */}
        {messages.map((msg, i) => {
          const isAI = msg.role === "assistant";
          return (
            <div key={i} className="msg-in" style={{ display:"flex", gap:10, flexDirection:isAI?"row":"row-reverse", alignItems:"flex-start" }}>
              <div style={{ width:32, height:32, borderRadius:10, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, fontWeight:600, background:isAI?"linear-gradient(135deg,#6366f1,#8b5cf6)":"rgba(255,255,255,0.07)", border:isAI?"none":"1px solid rgba(255,255,255,0.1)", color:isAI?"#fff":"rgba(255,255,255,0.6)" }}>
                {isAI ? "⚡" : "U"}
              </div>
              <div className="bubble" style={{ maxWidth:"78%", display:"flex", flexDirection:"column", gap:8, alignItems:isAI?"flex-start":"flex-end" }}>
                {msg.images?.length > 0 && (
                  <div style={{ display:"flex", flexWrap:"wrap", gap:6, justifyContent:isAI?"flex-start":"flex-end" }}>
                    {msg.images.map((img,j) => (
                      <img key={j} src={img.dataUrl} alt="" style={{ height:110, maxWidth:200, objectFit:"cover", borderRadius:12, border:"1px solid rgba(255,255,255,0.1)" }} />
                    ))}
                  </div>
                )}
                {(msg.content || isAI) && (
                  <div style={{ padding:"12px 16px", borderRadius:isAI?"4px 16px 16px 16px":"16px 4px 16px 16px", fontSize:14, lineHeight:1.75, background:isAI?"rgba(255,255,255,0.04)":"linear-gradient(135deg,rgba(99,102,241,0.2),rgba(139,92,246,0.14))", border:isAI?"1px solid rgba(255,255,255,0.07)":"1px solid rgba(99,102,241,0.25)", color:"#e2e8ff", backdropFilter:"blur(10px)", wordBreak:"break-word", width:"100%" }}>
                    {isAI ? <MsgContent content={msg.content} isStreaming={false} /> : msg.content}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* THINKING PHASE */}
        {thinking && <ThinkingIndicator phrase={thinkPhrase} />}

        {/* STREAMING PHASE */}
        {streaming && streamingText && (
          <div className="msg-in" style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
            <div style={{ width:32, height:32, borderRadius:10, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, fontWeight:600, background:"linear-gradient(135deg,#6366f1,#8b5cf6)", color:"#fff" }}>⚡</div>
            <div className="bubble" style={{ maxWidth:"78%" }}>
              <div style={{ padding:"12px 16px", borderRadius:"4px 16px 16px 16px", fontSize:14, lineHeight:1.75, background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.07)", color:"#e2e8ff", backdropFilter:"blur(10px)", wordBreak:"break-word" }}>
                <MsgContent content={streamingText} isStreaming={true} />
              </div>
            </div>
          </div>
        )}

        {/* STREAMING but no text yet */}
        {streaming && !streamingText && (
          <div className="msg-in" style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
            <div style={{ width:32, height:32, borderRadius:10, flexShrink:0, background:"linear-gradient(135deg,#6366f1,#8b5cf6)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:14 }}>⚡</div>
            <div style={{ padding:"14px 18px", borderRadius:"4px 16px 16px 16px", background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.07)", backdropFilter:"blur(10px)" }}>
              <span className="cursor-blink" style={{ fontSize:18 }}>▋</span>
            </div>
          </div>
        )}

        {error && (
          <div style={{ padding:"12px 16px", borderRadius:12, background:"rgba(239,68,68,0.08)", border:"1px solid rgba(239,68,68,0.2)", color:"#fca5a5", fontSize:13 }}>
            ⚠ {error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* ── INPUT ── */}
      <div style={{ position:"relative", zIndex:10, padding:"8px 14px 16px", flexShrink:0, background:"rgba(5,5,15,0.85)", backdropFilter:"blur(20px)", borderTop:"1px solid rgba(255,255,255,0.05)" }}>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{ display:"none" }} onChange={e=>addFiles(e.target.files)} />

        {/* Model dropdown */}
        {showDrop && (
          <div className="drop-in" style={{ position:"absolute", bottom:"calc(100% - 2px)", left:14, right:14, background:"rgba(10,10,22,0.98)", border:"1px solid rgba(255,255,255,0.1)", borderRadius:16, overflow:"hidden", backdropFilter:"blur(24px)", boxShadow:"0 -24px 60px rgba(0,0,0,0.6)", zIndex:20 }}>
            <div style={{ padding:"10px 14px 6px", fontSize:10, fontFamily:"'DM Mono',monospace", color:"rgba(255,255,255,0.25)", letterSpacing:"1px" }}>PILIH MODEL</div>
            {MODELS.map((m,i) => (
              <button key={m.id} onClick={()=>{setModel(m.id);setShowDrop(false);}}
                style={{ width:"100%", display:"flex", alignItems:"center", justifyContent:"space-between", padding:"11px 16px", background:m.id===model?"rgba(99,102,241,0.14)":"transparent", border:"none", borderTop:"1px solid rgba(255,255,255,0.04)", color:m.id===model?"#a5b4fc":"rgba(255,255,255,0.55)", fontSize:13, cursor:"pointer", transition:"background 0.15s", textAlign:"left", fontFamily:"inherit" }}
                onMouseOver={e=>{if(m.id!==model)e.currentTarget.style.background="rgba(255,255,255,0.05)";}}
                onMouseOut={e=>{if(m.id!==model)e.currentTarget.style.background="transparent";}}>
                <span>{m.label}</span>
                <span style={{ fontSize:11, color:m.id===model?"#6366f1":"rgba(255,255,255,0.2)" }}>{m.id===model?"✓ aktif":m.short}</span>
              </button>
            ))}
          </div>
        )}

        {/* Input bubble */}
        <div className="input-focus" style={{ background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.09)", borderRadius:18, backdropFilter:"blur(16px)", transition:"border-color 0.2s, box-shadow 0.2s", overflow:"hidden" }}>
          {images.length > 0 && (
            <div style={{ display:"flex", gap:6, padding:"10px 12px 0", flexWrap:"wrap" }}>
              {images.map((img,i) => img._loading
                ? <div key={i} style={{ width:70, height:70, borderRadius:10, background:"rgba(255,255,255,0.05)", border:"1px solid rgba(255,255,255,0.1)", display:"flex", alignItems:"center", justifyContent:"center" }}><span style={{ width:16, height:16, border:"2px solid rgba(255,255,255,0.2)", borderTopColor:"#818cf8", borderRadius:"50%", display:"block", animation:"spin 0.7s linear infinite" }} /></div>
                : <ImagePreview key={i} src={img.dataUrl} onRemove={()=>setImages(prev=>prev.filter((_,j)=>j!==i))} />
              )}
            </div>
          )}
          <div style={{ padding:"12px 14px 6px" }}>
            <textarea ref={taRef} rows={1} value={input}
              onChange={e=>{setInput(e.target.value);autoResize();}}
              onKeyDown={onKey} onPaste={onPaste}
              disabled={loading}
              placeholder={loading ? "AI sedang memproses..." : images.length ? "Tambahkan deskripsi... (opsional)" : "Ketik pesan, paste/drag gambar..."}
              style={{ width:"100%", background:"transparent", border:"none", outline:"none", color:"#e2e8ff", fontFamily:"'DM Sans',system-ui,sans-serif", fontSize:14, lineHeight:1.65, resize:"none", maxHeight:160, display:"block", opacity:loading?0.5:1 }} />
          </div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"6px 10px 10px", gap:6 }}>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <button className="model-btn" onClick={()=>setShowDrop(v=>!v)}
                style={{ display:"flex", alignItems:"center", gap:5, padding:"5px 11px", background:showDrop?"rgba(99,102,241,0.16)":"rgba(255,255,255,0.05)", border:"1px solid", borderColor:showDrop?"rgba(99,102,241,0.4)":"rgba(255,255,255,0.08)", borderRadius:99, fontSize:11, color:showDrop?"#a5b4fc":"rgba(255,255,255,0.4)", cursor:"pointer", transition:"all 0.18s", fontFamily:"'DM Mono',monospace", whiteSpace:"nowrap" }}>
                <span style={{ fontSize:10 }}>⚡</span><span>{currentModel?.short}</span><span style={{ fontSize:9, opacity:0.5 }}>{showDrop?"▲":"▼"}</span>
              </button>
              <button className="tool-btn" onClick={()=>fileRef.current?.click()} disabled={loading}
                style={{ display:"flex", alignItems:"center", gap:5, padding:"5px 11px", background:"rgba(255,255,255,0.05)", border:"1px solid rgba(255,255,255,0.08)", borderRadius:99, fontSize:11, color:"rgba(255,255,255,0.4)", cursor:loading?"not-allowed":"pointer", transition:"all 0.18s", opacity:loading?0.5:1 }}>
                🖼 <span style={{ fontFamily:"'DM Mono',monospace" }}>vision</span>
                {images.length > 0 && <span style={{ background:"#34d399", color:"#000", borderRadius:"50%", width:16, height:16, display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontWeight:700 }}>{images.length}</span>}
              </button>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              {input.length > 80 && <span style={{ fontSize:10, color:"rgba(255,255,255,0.2)", fontFamily:"'DM Mono',monospace" }}>{input.length}</span>}
              <button className="send-btn" onClick={send} disabled={!canSend}
                style={{ width:36, height:36, borderRadius:11, border:"none", cursor:canSend?"pointer":"not-allowed", background:canSend?"linear-gradient(135deg,#6366f1,#8b5cf6)":"rgba(99,102,241,0.1)", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, boxShadow:canSend?"0 4px 14px rgba(99,102,241,0.4)":"none" }}>
                {loading
                  ? <span style={{ width:14, height:14, border:"2px solid rgba(255,255,255,0.2)", borderTopColor:"#fff", borderRadius:"50%", display:"block", animation:"spin 0.7s linear infinite" }} />
                  : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13"/><path d="M22 2L15 22 11 13 2 9l20-7z"/></svg>
                }
              </button>
            </div>
          </div>
        </div>
        <div style={{ textAlign:"center", marginTop:7, fontSize:10, color:"rgba(255,255,255,0.1)", letterSpacing:"0.5px", fontFamily:"'DM Mono',monospace" }}>
          ENTER KIRIM · SHIFT+ENTER BARIS BARU · PASTE / DRAG GAMBAR
        </div>
      </div>

      {showDrop && <div style={{ position:"fixed", inset:0, zIndex:9 }} onClick={()=>setShowDrop(false)} />}
    </div>
  );
}
