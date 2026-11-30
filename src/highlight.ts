/** Lightweight syntax coloring for the framed editor (no runtime dependency). */

export function languageFromPath(path: string): string {
  const name = path.toLowerCase().split(/[/\\]/).pop() ?? "";
  if (name === "dockerfile" || name.startsWith("makefile")) return "shell";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";
  switch (ext) {
    case "ts":
    case "tsx":
    case "mts":
    case "cts":
      return "ts";
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return "js";
    case "rs":
      return "rs";
    case "py":
      return "py";
    case "json":
    case "jsonc":
      return "json";
    case "toml":
      return "toml";
    case "yml":
    case "yaml":
      return "yaml";
    case "md":
    case "mdx":
      return "md";
    case "css":
    case "scss":
      return "css";
    case "html":
    case "htm":
    case "svg":
      return "html";
    case "sh":
    case "bash":
    case "zsh":
    case "fish":
      return "shell";
    case "go":
      return "go";
    case "c":
    case "h":
    case "cc":
    case "cpp":
    case "hpp":
      return "c";
    default:
      return "plain";
  }
}

const KEYWORDS: Record<string, string[]> = {
  ts: [
    "abstract","as","async","await","break","case","catch","class","const","continue","debugger","default","delete","do","else","enum","export","extends","false","finally","for","from","function","get","if","implements","import","in","instanceof","interface","let","new","null","of","package","private","protected","public","return","set","static","super","switch","this","throw","true","try","type","typeof","undefined","var","void","while","with","yield",
  ],
  js: [
    "async","await","break","case","catch","class","const","continue","debugger","default","delete","do","else","export","extends","false","finally","for","from","function","if","import","in","instanceof","let","new","null","of","return","static","super","switch","this","throw","true","try","typeof","undefined","var","void","while","with","yield",
  ],
  rs: [
    "as","async","await","break","const","continue","crate","dyn","else","enum","extern","false","fn","for","if","impl","in","let","loop","match","mod","move","mut","pub","ref","return","self","Self","static","struct","super","trait","true","type","unsafe","use","where","while",
  ],
  py: [
    "and","as","assert","async","await","break","class","continue","def","del","elif","else","except","False","finally","for","from","global","if","import","in","is","lambda","None","nonlocal","not","or","pass","raise","return","True","try","while","with","yield",
  ],
  go: [
    "break","case","chan","const","continue","default","defer","else","fallthrough","for","func","go","goto","if","import","interface","map","package","range","return","select","struct","switch","type","var","true","false","nil",
  ],
  c: [
    "auto","break","case","char","const","continue","default","do","double","else","enum","extern","float","for","goto","if","inline","int","long","register","restrict","return","short","signed","sizeof","static","struct","switch","typedef","union","unsigned","void","volatile","while","true","false","nullptr",
  ],
  shell: [
    "if","then","else","elif","fi","for","while","do","done","case","esac","function","return","in","select","time","until","export","local","readonly","declare","typeset","alias","unalias","set","unset","shift","break","continue","exit","return","source",
  ],
};

export function highlightCode(text: string, language: string): string {
  if (!text) return "";
  if (language === "plain") return escapeHtml(text);
  if (language === "json") return colorJson(text);
  if (language === "md") return colorMarkdown(text);
  if (language === "css") return colorCss(text);
  if (language === "html") return colorHtml(text);
  if (language === "toml" || language === "yaml") return colorConfig(text, language);
  return colorCode(text, language);
}

function colorCode(text: string, language: string): string {
  const words = new Set(KEYWORDS[language] ?? KEYWORDS.js);
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "/" && text[i + 1] === "/" && language !== "py" && language !== "shell") {
      const end = text.indexOf("\n", i);
      const slice = end === -1 ? text.slice(i) : text.slice(i, end);
      out.push(span("comment", slice));
      i += slice.length;
      continue;
    }
    if (ch === "#" && (language === "py" || language === "shell")) {
      const end = text.indexOf("\n", i);
      const slice = end === -1 ? text.slice(i) : text.slice(i, end);
      out.push(span("comment", slice));
      i += slice.length;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const slice = end === -1 ? text.slice(i) : text.slice(i, end + 2);
      out.push(span("comment", slice));
      i += slice.length;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === "\\") {
          j += 2;
          continue;
        }
        if (text[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      out.push(span("string", text.slice(i, j)));
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) && (i === 0 || /[^\w$]/.test(text[i - 1] ?? ""))) {
      let j = i + 1;
      while (j < text.length && /[0-9_.xXa-fA-F]/.test(text[j])) j += 1;
      out.push(span("number", text.slice(i, j)));
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /[\w$]/.test(text[j])) j += 1;
      const word = text.slice(i, j);
      out.push(words.has(word) ? span("keyword", word) : escapeHtml(word));
      i = j;
      continue;
    }
    out.push(escapeHtml(ch));
    i += 1;
  }
  return out.join("");
}

function colorJson(text: string): string {
  return text.replace(
    /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    (match, str, colon, lit) => {
      if (str && colon) return `${span("key", str)}${colon}`;
      if (str) return span("string", str);
      if (lit) return span("keyword", lit);
      return span("number", match);
    },
  );
}

function colorMarkdown(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      if (/^#{1,6}\s/.test(line)) return span("keyword", line);
      if (/^>\s?/.test(line)) return span("comment", line);
      if (/^(\s*[-*+]|\s*\d+\.)\s/.test(line)) {
        return line.replace(/^(\s*(?:[-*+]|\d+\.)\s)/, (m) => span("keyword", m)) +
          escapeHtml(line.replace(/^\s*(?:[-*+]|\d+\.)\s/, "")).replace(
            /`([^`]+)`/g,
            (_, code) => span("string", `\`${code}\``),
          );
      }
      return escapeHtml(line).replace(/`([^`]+)`/g, (_, code) => span("string", `\`${code}\``));
    })
    .join("\n");
}

function colorCss(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => span("comment", m))
    .replace(/#[0-9a-fA-F]{3,8}\b/g, (m) => span("number", m))
    .replace(/\b[\w-]+(?=\s*:)/g, (m) => span("key", m))
    .replace(/"[^"]*"|'[^']*'/g, (m) => span("string", m));
}

function colorHtml(text: string): string {
  return escapeHtml(text)
    .replace(/&lt;!--[\s\S]*?--&gt;/g, (m) => span("comment", m))
    .replace(/&lt;\/?([\w:-]+)/g, (full, name) => full.replace(name, span("keyword", name)))
    .replace(/\s([\w:-]+)=/g, (_m, name) => ` ${span("key", name)}=`)
    .replace(/&quot;[^&]*&quot;/g, (m) => span("string", m));
}

function colorConfig(text: string, language: string): string {
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || (language === "toml" && trimmed.startsWith(";"))) {
        return span("comment", line);
      }
      if (/^\[[^\]]+\]/.test(trimmed) || trimmed.startsWith("[[")) return span("keyword", line);
      const eq = line.indexOf("=");
      const colon = line.indexOf(":");
      const split = language === "yaml" ? (colon >= 0 ? colon : eq) : eq;
      if (split > 0) {
        return span("key", line.slice(0, split)) + escapeHtml(line.slice(split, split + 1)) + span("string", line.slice(split + 1));
      }
      return escapeHtml(line);
    })
    .join("\n");
}

function span(kind: string, value: string): string {
  return `<span class="tok-${kind}">${escapeHtml(value)}</span>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
