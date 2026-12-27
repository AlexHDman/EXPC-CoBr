'use strict';

// Immutable offsets into the exact Markdown displayed in the panel. A fenced
// block stays intact even if it contains blank lines or a shorter inner fence.
function markdownBlocks(text) {
  const result = [];
  let start, end, fence;
  function finish() {
    if (start !== undefined) result.push([start,end]);
    start = undefined;
  }
  for (const line of text.matchAll(/[^\n]+|\n/g)) {
    if (line[0] === '\n') continue;
    const s = line[0], at = line.index;
    if (!fence && (at > end + 1 || !s.trim())) finish();
    if (!fence && !s.trim()) continue;
    const mark = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(s);
    const heading = !fence && /^ {0,3}#{1,6}\s/.test(s);
    if (!fence && (mark || heading)) finish();
    start ??= at;
    end = at + s.length;
    if (fence) {
      if (mark && !mark[2].trim() && mark[1][0] === fence[0] && mark[1].length >= fence.length) {
        fence = null;
        finish();
      }
    } else if (mark) fence = mark[1];
    else if (heading) finish();
  }
  finish();
  return result;
}

function mergeSpans(spans) {
  const result = [];
  for (const [a,b] of spans.slice().sort((x,y)=>x[0]-y[0])) {
    const last = result.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(b,last[1]);
    else if (a < b) result.push([a,b]);
  }
  return result;
}

function selectedMarkdown(text, spans) {
  let out = '', end;
  for (const [a,b] of mergeSpans(spans)) {
    if (end !== undefined) {
      const gap = text.slice(end,a);
      out += gap.trim() ? '\n\n' : gap;
    }
    out += text.slice(a,b);
    end = b;
  }
  return out;
}

// A selection can cross multiple rendered blocks. Intersect only their text
// nodes, excluding controls, collapsed messages and all other sidebar text.
function panelSelection(root) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return [];
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return [];
  const spans = [];
  for (const el of root.querySelectorAll('.source')) {
    if (!el.getClientRects().length || !range.intersectsNode(el)) continue;
    function offset(node, pos, fallback) {
      if (!el.contains(node)) return fallback;
      const part = document.createRange();
      part.selectNodeContents(el);
      part.setEnd(node,pos);
      return part.toString().length;
    }
    const start = offset(range.startContainer,range.startOffset,0);
    const end = offset(range.endContainer,range.endOffset,el.textContent.length);
    if (end > start) {
      const base = Number(el.dataset.start);
      spans.push([Number(el.dataset.index),base + start,base + end]);
    }
  }
  return spans;
}

// Display metadata only. No generated string or normalized offset enters the
// Markdown selection functions. Treat each prose region and text fence separately.
function taskPreviews(text) {
  const tasks = [];
  let lines = [], fence, skipFence, visual, previous = '';
  const example = /^(?:пример|шаблон|образец|(?:code\s+)?example|sample|template)(?:\s|:|$)/iu;
  const report = /^(?:(?:codex\s+)?(?:status|статус)\s*[:|—-]|(?:final report|status report|codex report|результат(?:ы)?|отч[её]т|выполнено|итоги)(?:\s|[:|—-]|$))/iu;
  const verdict = /^(?:status|статус)\s*[:|—-]\s*(?:pass|fail|partial|blocked|released|done|completed|готово|выполнено)(?:\s*(?:[|·—-]|$))/iu;
  function parse(rows) {
    let header = {}, blocked = false;
    function finish() {
      const {project,engine,reasoning,task,legacy,body} = header;
      const description = task || legacy;
      if (!blocked && !report.test(description || '') &&
          ((project && task) || (legacy && (body || project || task)))) {
        const preview = [];
        if (project) {
          const v=header.version;
          const suffix=v && !/^(?:N\/A|UNKNOWN)$/i.test(v) ? (/^\d/.test(v)?'v':'')+v : '';
          preview.push('PROJECT: '+project+(suffix && !project.endsWith(suffix)?', '+suffix:''));
        }
        if (engine || reasoning) preview.push([engine,reasoning].filter(Boolean).join(' | '));
        preview.push(task ? 'TASK: '+task : legacy);
        const card=preview.concat(body || []).slice(0,3);
        // The visual GenUI heading and its immediately following copy block form one task.
        if (fence && visual && visual.at(-1)===card.at(-1) &&
            visual[0].replace(/, /g,' ')===card[0].replace(/, /g,' ')) tasks.pop();
        tasks.push(card);
        visual=undefined;
      }
      header = {};
      blocked = false;
    }
    for (const raw of rows) {
      const line = raw.replace(/[\u200b\u200e\u200f\ufeff]/gu,'').replace(/[\u00a0\u202f]/gu,' ').trim().replace(/^(?:>\s*|#{1,6}\s+|[-*+]\s+)+/u,'')
        .replace(/(?:\*\*|__|\x60)/g,'').replace(/\\$/,'').trim();
      if (!line) continue;
      // GenUI sections describe the assignment and can quote other task headers.
      // Only the metadata before section 01 identifies this copy block.
      if (fence && header.project && header.task && header.engine && /^01\s*\|/.test(line)) break;
      if (header.task && /^(?:approval )?status:\s*(?:owner )?approved\b/i.test(line)) continue;
      if (/^[-=_]{3,}$/.test(line)) {
        if (header.task || blocked) finish();
        continue;
      }
      const legacy = /^(?:codex task(?: copy block)?|задание (?:для )?codex|task(?: amendment)?(?=\s*[|—–-]))(?:\s*[:|—–-]\s*(.*))?$/iu.exec(line);
      const field = /^(project|проект|version|версия|engine|движок|model|current engine\s*\/\s*model|reasoning|current reasoning effort|task|задача|task id\s*\/\s*title)\s*:\s*(.+)$/iu.exec(line);
      if (legacy) {
        if (header.legacy || header.task) finish();
        header.legacy = legacy[1] || line;
      } else if (field) {
        const key = field[1].toLowerCase(), value = field[2].trim();
        if (key==='project' || key==='проект') {
          if (header.project) finish();
          header.project=value;
        } else if (key==='version'||key==='версия') header.version=value;
        else if (key.includes('reasoning')) header.reasoning='REASONING: '+value;
        else if (key.startsWith('task') || key==='задача') header.task=value;
        else header.engine='ENGINE: '+value;
      } else if (verdict.test(line) || (report.test(line) && !header.body)) {
        blocked = true;
      } else if (example.test(line)) {
        if (header.task) finish();
        blocked = true;
      } else if (header.task || header.legacy) {
        header.body ??= [];
        if (header.body.length<2) header.body.push(line);
      }
    }
    finish();
  }
  for (const line of text.split(/\r?\n/)) {
    const mark = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (mark && !mark[2].trim() && mark[1][0]===fence[0] && mark[1].length>=fence.length) {
        parse(lines);
        lines = [];
        fence = null;
        visual=undefined;
        previous = '';
      } else if (!skipFence) lines.push(line);
    } else if (mark) {
      const before=tasks.length;
      parse(lines);
      visual=tasks.length>before ? tasks.at(-1) : undefined;
      lines = [];
      fence = mark[1];
      skipFence = !/^(?:text|txt|plain(?:text)?|md|markdown|codex)?$/i.test(mark[2].trim()) ||
        /(?:пример|шаблон|образец|example|sample|template)[^.!?]*:$/iu.test(previous) || report.test(previous);
    } else {
      if (line.trim()) previous = line.trim();
      lines.push(line);
    }
  }
  parse(lines);
  return tasks;
}

// Adjacent prose and an unfenced header can share one Markdown paragraph.
// Only subdivide that paragraph, never a fence, table or an incoming report.
function messageBlocks(text) {
  const parts = [];
  const header = /^(?:\*\*)?(?:PROJECT|ПРОЕКТ)\s*:[^\n]+\n(?:\*\*)?(?:ENGINE|ДВИЖОК)\s*:[^\n]+\n(?:\*\*)?(?:TASK|ЗАДАЧА)\s*:[^\n]+/gimu;
  for (const [a,b] of markdownBlocks(text)) {
    const raw = text.slice(a,b);
    let cursor = a;
    if (!/^ {0,3}(?:\x60{3,}|~{3,})/.test(raw)) {
      for (const match of raw.matchAll(header)) {
        const start = a+match.index;
        if (cursor < start-1) parts.push([cursor,start-1]);
        const end = start+match[0].length;
        parts.push([start,end]);
        cursor = end+1;
      }
    }
    if (cursor<b) parts.push([cursor,b]);
  }
  return parts;
}
