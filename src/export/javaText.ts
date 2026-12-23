/** Small helpers for writing Java. Names typed by people end up in it, so nothing they type may become code. */

/** A Java string, whatever is in it. */
export function quote(text: string): string {
  let out = '"';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (text[i] === '"' || text[i] === '\\') out += `\\${text[i]}`;
    else out += c >= 32 && c < 127 ? text[i] : `\\u${c.toString(16).padStart(4, '0')}`;
  }
  return `${out}"`;
}

/** Words for a comment, without anything that could end it or that Java reads as code. */
export const plain = (text: string): string => text.replace(/[^\w .,()'%/&+-]/g, ' ').replace(/\*?\/+\*?/g, ' ').replace(/ +/g, ' ').trim();

/** A number exactly as the simulator has it. */
export function num(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`Not a number: ${value}`);
  return Object.is(value, -0) ? '0' : String(value);
}

/** Rounded, for numbers that people read and change. */
export const short = (value: number, digits = 2): string => num(Number(value.toFixed(digits)));
