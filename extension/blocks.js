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
