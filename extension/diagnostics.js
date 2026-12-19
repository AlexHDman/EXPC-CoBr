'use strict';

// Collect counts only. No text, attributes with IDs, storage, or form values.
function inspectStructure() {
  if (location.origin !== 'https://chatgpt.com' || !/\/c\/[a-f\d-]{36}\/?$/i.test(location.pathname)) return null;
  const markers = {
    main: 'main,[role="main"]',
    old: '[data-message-role],[data-message-author-role],[data-turn="assistant"],[data-turn="user"]',
    oldRoot: '[data-assistant-markdown-root],.markdown',
    turnId: '[data-turn-id]',
    turnKey: '[data-turn-key]',
    group: '[data-talvt-turn-state]',
    complete: '[data-talvt-turn-state="complete"]',
    inProgress: '[data-talvt-turn-state="in_progress"]',
    heading: '[data-conversation-role="assistant"]',
    agentStart: '[data-chatgpt-agent-turn-start]',
    assistantUnit: '[data-chatgpt-search-unit-key$=":assistant"]',
    userUnit: '[data-chatgpt-search-unit-key$=":user"]',
    userBubble: '[data-user-message-bubble],.bg-user-message,.rich-text-user-turn',
    body: '[data-response-body]',
    assistantMd: '[data-markdown-text-style="assistant-message"]',
    activity: '[data-spacing="activity"],[data-streaming-response-status]',
    voice: '[data-voice-transcript],[data-assistant-transcript]',
    transcript: '[data-conversation-transcript],[data-rail-chat-transcript]',
    code: 'pre',
    copy: '[data-copy-message],[data-testid="copy-turn-action-button"]',
    mdRoot: '[class*="MarkdownRoot"]',
    actions: '[data-assistant-message-actions]',
    editor: '[data-is-code-block-view="true"],.cm-content',
    article: 'article',
    turnTest: '[data-testid^="conversation-turn-"]',
    frame: 'iframe',
    p: 'p',
    userHeading: '[data-conversation-role="user"]',
    searchIds: '[data-chatgpt-search-message-ids]',
    nestedBody: '[data-chatgpt-search-unit-key$=":assistant"] [data-response-body]',
    nestedStyle: '[data-response-body] [data-markdown-text-style="assistant-message"]',
    unitWithIds: '[data-chatgpt-search-unit-key$=":assistant"][data-chatgpt-search-message-ids]',
    partial: '[data-virtualized-placeholder],[data-testid="scroll-to-bottom-button"],.cm-gap,.cm-virtualLine',
    busy: '[aria-busy="true"],[data-is-streaming="true"],[data-streaming="true"],.result-streaming',
    interim: '[data-message-phase="commentary"],[data-phase="commentary"],[data-testid^="cot-"]',
    matched: '[data-response-body]',
    assistantP: '[data-response-body] p',
    userP: '[data-chatgpt-search-unit-key$=":user"] p',
    editable: '[data-response-body] [contenteditable="true"],[data-response-body] [contenteditable="plaintext-only"]',
    editableP: '[data-response-body] [contenteditable="true"] p',
    textbox: '[data-response-body] [role="textbox"]',
    readOnlyArea: '[data-response-body] textarea[readonly]',
    area: '[data-response-body] textarea',
    writing: '[data-response-body] [data-writing-block],[data-response-body] [data-testid*="writing-block"]',
    prose: '[data-response-body] .ProseMirror,[data-response-body] .tiptap',
    inButton: '[data-response-body] :is(button,[role="button"]) p',
    inOtherUI: '[data-response-body] :is(aside,form,nav,[data-message-content-controls],[data-message-actions],[data-assistant-message-actions]) p',
    inMarkdown: '[data-markdown-text-style="assistant-message"] p',
    overflow: '[data-response-body] *',
    overflowP: '[data-response-body] *',
    shadow: '[data-response-body] *',
    inlineCode: '[data-response-body] code'
  };
  function visible(el) {
    if (el.closest('[hidden],[inert],[aria-hidden=true],template') ||
        getComputedStyle(el).visibility === 'hidden') return false;
    return el.getClientRects().length > 0 ||
      (getComputedStyle(el).display === 'contents' && [...el.children].some(visible));
  }
  const groups = [...document.querySelectorAll('[data-turn-key],[data-turn-id],[data-talvt-turn-state]')];
  const tail = groups.filter(visible).at(-1) || groups.at(-1);
  const counts = {};
  for (const [name, selector] of Object.entries(markers)) {
    let list = [...document.querySelectorAll(selector)];
    if (name === 'overflow' || name === 'overflowP') {
      list = list.filter(el => /auto|scroll/.test(getComputedStyle(el).overflowY));
      if (name === 'overflowP') list = [...new Set(list.flatMap(el => [...el.querySelectorAll('p')]))];
    }
    if (name === 'shadow') list = list.filter(el => el.shadowRoot);
    if (name === 'matched') {
      list = list.filter(el => {
        const group = el.closest('[data-turn-key],[data-turn-id],[data-talvt-turn-state]');
        return group && [...group.querySelectorAll(markers.unitWithIds)].some(unit =>
          unit.dataset.chatgptSearchMessageIds.split(/[\s,]+/).filter(Boolean).includes(el.dataset.responseBody));
      });
    }
    counts[name] = [list.length, list.filter(el => el.closest(markers.main) && visible(el)).length,
      list.filter(el => tail?.contains(el)).length];
  }
  return counts;
}
