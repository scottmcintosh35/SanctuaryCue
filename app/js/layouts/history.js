"use strict";
/* --- Screen layouts (1.38): the designer's undo and redo. -------------------------------------------------------------
   Snapshots of the draft (JSON). Changes with the same merge key close together (typing in a field, nudging with the
   arrows, dragging) are one step. Separate from the library's own undo (Ctrl+Z outside the designer). Unit tested. --- */
function slHistory(max = 80, mergeMs = 900){
  const h = {past: [], future: [], cur: null, key: '', t: 0};
  return {
    reset(state){ h.past = []; h.future = []; h.cur = JSON.stringify(state); h.key = ''; h.t = 0; },
    // the state after a change; mergeKey: a change of the same kind straight after the last one is the same step
    push(state, mergeKey = '', now = Date.now()){
      const j = JSON.stringify(state); if (j === h.cur) return false;
      const merge = mergeKey && mergeKey === h.key && now - h.t < mergeMs && h.past.length;
      if (!merge && h.cur !== null) h.past.push(h.cur);
      while (h.past.length > max) h.past.shift();
      h.cur = j; h.future = []; h.key = mergeKey; h.t = now; return true;
    },
    undo(){ if (!h.past.length) return null; h.future.push(h.cur); h.cur = h.past.pop(); h.key = ''; return JSON.parse(h.cur); },
    redo(){ if (!h.future.length) return null; h.past.push(h.cur); h.cur = h.future.pop(); h.key = ''; return JSON.parse(h.cur); },
    get canUndo(){ return h.past.length > 0; }, get canRedo(){ return h.future.length > 0; },
    get size(){ return h.past.length; },
  };
}
