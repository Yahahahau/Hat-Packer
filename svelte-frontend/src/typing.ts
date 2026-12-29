// Letters rise in while you type, in every text and number field.
// The field itself is never changed: its value, caret, selection and Thai / IME input stay the browser's own. For about
// 0.2 s after a key the browser's text is hidden and an exact copy lies on top, in which only the new letters move; then the
// copy goes away. If anything is unusual (text longer than the field, a mark added to a Thai letter), nothing happens.
import { reduced } from './motion';

type Field = HTMLInputElement;
const LETTER = 190, STEP = 14, MOST = 14;   // ms per letter, ms between letters of one insert, more than this = one block
const last = new WeakMap<Field, string>();
const live = new WeakMap<Field, Copy>();

const seg: { segment(s: string): Iterable<{ segment: string }> } | null = (() => {
    try { const S = (Intl as any).Segmenter; return S ? new S(undefined, { granularity: 'grapheme' }) : null; } catch (e) { return null; }
})();
const letters = (s: string): string[] => seg ? Array.from(seg.segment(s), (g) => g.segment) : Array.from(s);

const isField = (t: EventTarget | null): t is Field => t instanceof HTMLInputElement && (t.type === 'text' || t.type === 'number');

interface Part { text: string; at: number }      // at: when it began to move (0 = at rest)

class Copy
{
    box: HTMLSpanElement; run: HTMLSpanElement;
    parts: Part[] = [];
    timer = 0;
    constructor(public f: Field)
    {
        const cs = getComputedStyle(f);
        this.box = document.createElement('span');
        this.box.className = 'type-copy';
        this.box.setAttribute('aria-hidden', 'true');
        for(const k of [ 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariantNumeric', 'fontFeatureSettings', 'fontKerning', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform',
            'paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom', 'color', 'direction' ] as const) this.box.style[k] = cs[k];
        const end = cs.textAlign === 'center' ? 'center' : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'flex-end' : 'flex-start';
        this.box.style.justifyContent = end;
        this.box.style.borderWidth = cs.borderWidth;
        this.box.style.width = f.offsetWidth + 'px';
        this.box.style.height = f.offsetHeight + 'px';
        this.box.style.left = f.offsetLeft + 'px';
        this.box.style.top = f.offsetTop + 'px';
        this.run = document.createElement('span');
        this.box.appendChild(this.run);
        f.insertAdjacentElement('afterend', this.box);
        // whatever the parents do, the copy ends up exactly on the field
        const a = f.getBoundingClientRect(), b = this.box.getBoundingClientRect();
        if(Math.abs(a.left - b.left) > 0.3) this.box.style.left = f.offsetLeft + a.left - b.left + 'px';
        if(Math.abs(a.top - b.top) > 0.3) this.box.style.top = f.offsetTop + a.top - b.top + 'px';
    }
    draw(now: number)
    {
        this.run.textContent = '';
        let rest = '';
        const flush = () => { if(rest) { this.run.appendChild(document.createTextNode(rest)); rest = ''; } };
        for(const p of this.parts)
        {
            if(p.at === 0 || now - p.at > LETTER) { p.at = 0; rest += p.text; continue; }
            flush();
            const s = document.createElement('span');
            s.className = 'type-letter';
            s.textContent = p.text;
            s.style.animationDelay = p.at - now + 'ms';    // carries on where it was when more letters arrive
            this.run.appendChild(s);
        }
        flush();
    }
    stop()
    {
        window.clearTimeout(this.timer);
        this.box.remove();
        this.f.classList.remove('is-typing');
        if(live.get(this.f) === this) live.delete(this.f);
    }
}

function typed(f: Field)
{
    const before = last.get(f) ?? '', value = f.value;
    last.set(f, value);
    const old = live.get(f);
    if(value === before) return;
    if(!value || reduced() || f.scrollWidth > f.clientWidth + 1) { old?.stop(); return; }

    // what was put in: everything between the unchanged start and the unchanged end
    let caret: number | null = null;
    try { caret = f.selectionStart; } catch (e) { /* number fields have no caret position */ }
    let tail = caret === null ? 0 : value.length - caret;
    if(caret === null) while(tail < Math.min(before.length, value.length) && before[before.length - 1 - tail] === value[value.length - 1 - tail] && !before.startsWith(value.slice(0, value.length - tail - 1))) tail++;
    if(tail > before.length || value.slice(value.length - tail) !== before.slice(before.length - tail)) tail = 0;
    let head = 0;
    const room = Math.min(before.length, value.length) - tail;
    while(head < room && before[head] === value[head]) head++;

    // whole letters only, so a Thai vowel or tone mark never separates from its consonant
    const all = letters(value);
    const now = performance.now();
    const parts: Part[] = [];
    const moving = new Map<number, number>();       // letters still on their way, by position
    if(old) { let i = 0; for(const p of old.parts) { if(p.at) moving.set(i, p.at); i += p.text.length; } }
    const beforeStarts = new Set<number>(); { let i = 0; for(const g of letters(before)) { beforeStarts.add(i); i += g.length; } }
    const grown = value.length - before.length;
    let pos = 0, fresh = 0;
    const isNew = (from: number, g: string) => from + g.length > head && from < value.length - tail && !(from < head && beforeStarts.has(from));
    let count = 0; { let i = 0; for(const g of all) { if(isNew(i, g)) count++; i += g.length; } }
    for(const g of all)
    {
        if(isNew(pos, g)) parts.push({ text: g, at: now + (count > MOST ? 0 : fresh++ * STEP) });
        else parts.push({ text: g, at: moving.get(pos < head ? pos : pos - grown) ?? 0 });
        pos += g.length;
    }
    if(!parts.some((p) => p.at)) { old?.stop(); return; }

    const c = old ?? new Copy(f);
    live.set(f, c);
    c.parts = parts;
    c.draw(now);
    f.classList.add('is-typing');
    window.clearTimeout(c.timer);
    c.timer = window.setTimeout(() => c.stop(), LETTER + Math.min(count, MOST) * STEP + 20);
}

export function initTyping()
{
    document.addEventListener('focusin', (e) => { if(isField(e.target)) last.set(e.target, e.target.value); });
    document.addEventListener('focusout', (e) => { if(isField(e.target)) live.get(e.target)?.stop(); });
    document.addEventListener('beforeinput', (e) => { if(isField(e.target)) last.set(e.target, e.target.value); }, true);
    document.addEventListener('input', (e) => { if(isField(e.target)) typed(e.target); }, true);
}
