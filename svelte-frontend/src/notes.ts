import { detectName } from './poses/model';

// Every animation gets the colour of its arrow in the game: left purple, down cyan, up green, right red.
// Idle / dance frames are neutral, everything else (hey, death, props, ...) is amber.
export type Note = 'idle' | 'left' | 'down' | 'up' | 'right' | 'other';

const memo = new Map<string, Note>();
export function noteOf(prefix: string): Note
{
    let n = memo.get(prefix);
    if(!n)
    {
        const d = detectName(prefix) ?? '';
        const m = d.match(/^sing(LEFT|DOWN|UP|RIGHT)/);
        n = m ? m[1].toLowerCase() as Note : /^(idle|dance)/.test(d) ? 'idle' : 'other';
        memo.set(prefix, n);
    }
    return n;
}
