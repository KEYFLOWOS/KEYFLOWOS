/**
 * Reading a file another process is still writing (V1-FU-CI-WINDOWS-PROOF-HANG). On Windows, while PowerShell holds
 * a worker's log open, readFileSync can throw EBUSY (or EPERM). A poll that waits for a line must read that as "not
 * yet" and look again; it must not fail the proof on it. Every other error still throws, naming the file. Assertions
 * read strictly (plain readFileSync), so a file that stays busy fails them. No side effects on import.
 *
 * @param {string} file
 * @param {{ existsSync: (f: string) => boolean, readFileSync: (f: string, enc: string) => string }} [io]
 * @returns {string | null} the text, '' when the file does not exist yet, or null while it is busy
 */
import fs from 'node:fs';

const BUSY = new Set(['EBUSY', 'EPERM']);

export function readWhileWritten(file, io = fs) {
  if (!io.existsSync(file)) return '';
  try {
    return io.readFileSync(file, 'utf8');
  } catch (error) {
    if (error && BUSY.has(error.code)) return null;
    throw new Error(`reading ${file}: ${error && (error.code || error.message)}`, { cause: error });
  }
}
