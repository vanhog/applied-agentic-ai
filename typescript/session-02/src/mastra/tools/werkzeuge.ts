// Die Tools deines Assistenten · Woche 03 · Übung 04: Webseite lesen
// Datei: src/mastra/tools/werkzeuge.ts ? ersetzt die Fassung aus der vorigen Übung.

import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

// Die Tools arbeiten nur im Ordner ablage in deinem Projektordner. Mastra Studio läuft in einem Unterordner ? npm merkt sich in INIT_CWD, wo du npm run dev gestartet hast.
const FOLDER = resolve(process.env.INIT_CWD ?? process.cwd(), 'ablage');

// Ein Pfad in der Ablage ? oder null, wenn er aus der Ablage hinausführt.
function inFolder(path: string): string | null {
  const target = resolve(FOLDER, path);
  return target === FOLDER || target.startsWith(FOLDER + sep) ? target : null;
}

async function allFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, {
    withFileTypes: true,
    recursive: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br)\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export const dateiLesen = createTool({
  id: 'datei_lesen',
  description:
    'Liest eine Textdatei aus der Ablage und gibt ihren Inhalt zurück.',
  inputSchema: z.object({
    pfad: z
      .string()
      .describe(
        'Pfad relativ zum Ordner ablage, etwa notizen/kickoff-krume.md',
      ),
  }),
  execute: async ({ pfad }) => {
    const target = inFolder(pfad);
    if (!target)
      return `Fehler: ${pfad} liegt außerhalb der Ablage. Erlaubt sind nur Dateien im Ordner ablage.`;
    if (!existsSync(target))
      return `Fehler: ${pfad} gibt es nicht. Mit dateien_auflisten siehst du, was in der Ablage liegt.`;
    return await readFile(target, 'utf8');
  },
});

// Überschreiben nur nach Freigabe: Gibt es die Datei schon, fragt Mastra Studio Lea, bevor das Tool läuft.
export const dateiSchreiben = createTool({
  id: 'datei_schreiben',
  description:
    'Schreibt eine Textdatei in die Ablage. Gibt es die Datei schon, fragt die Anwendung Lea vorher.',
  inputSchema: z.object({
    pfad: z
      .string()
      .describe(
        'Pfad relativ zum Ordner ablage, etwa notizen/kickoff-krume.md',
      ),
    inhalt: z.string().describe('Der vollständige neue Text der Datei'),
  }),
  requireApproval: async ({ pfad }) => {
    const target = inFolder(pfad);
    return target !== null && existsSync(target);
  },
  execute: async ({ pfad, inhalt }) => {
    const target = inFolder(pfad);
    if (!target)
      return `Fehler: ${pfad} liegt außerhalb der Ablage. Erlaubt sind nur Dateien im Ordner ablage.`;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, inhalt, 'utf8');
    return `Gespeichert: ${pfad}`;
  },
});

export const dateienAuflisten = createTool({
  id: 'dateien_auflisten',
  description: 'Listet die Dateien in der Ablage auf, auch in Unterordnern.',
  inputSchema: z.object({
    ordner: z
      .string()
      .optional()
      .describe('Unterordner der Ablage, leer für alle Dateien'),
  }),
  execute: async ({ ordner }) => {
    const start = inFolder(ordner ?? '.');
    if (!start)
      return `Fehler: ${ordner} liegt außerhalb der Ablage. Erlaubt sind nur Dateien im Ordner ablage.`;
    if (!existsSync(start)) return 'Die Ablage ist leer.';
    const files = await allFiles(start);
    return files.length
      ? files.map((file) => relative(FOLDER, file)).join('\n')
      : 'Die Ablage ist leer.';
  },
});

// Höchstens 20 Treffer ? gibt es mehr, sagt ein Hinweis, wie das Modell genauer suchen kann.
export const dateienDurchsuchen = createTool({
  id: 'dateien_durchsuchen',
  description:
    'Durchsucht alle Textdateien der Ablage und gibt jeden Treffer als Datei:Zeile: Textstelle zurück.',
  inputSchema: z.object({
    suchbegriff: z
      .string()
      .describe('Wort oder Satzteil, nach dem gesucht wird'),
  }),
  execute: async ({ suchbegriff }) => {
    const hits: string[] = [];
    for (const file of existsSync(FOLDER) ? await allFiles(FOLDER) : []) {
      if (!/\.(md|txt|csv|json)$/i.test(file)) continue;
      const lines = (await readFile(file, 'utf8')).split('\n');
      lines.forEach((line, index) => {
        if (line.toLowerCase().includes(suchbegriff.toLowerCase()))
          hits.push(`${relative(FOLDER, file)}:${index + 1}: ${line.trim()}`);
      });
    }
    if (hits.length === 0)
      return `Keine Treffer für ?${suchbegriff}?. Versuch ein anderes Wort.`;
    const shown = hits.slice(0, 20).join('\n');
    return hits.length > 20
      ? `${shown}\n${hits.length - 20} weitere Treffer. Such genauer, etwa mit einem zweiten Begriff.`
      : shown;
  },
});

// Aus dem HTML wird lesbarer Text: Skripte, Styles und Tags fliegen raus, lange Seiten werden mit Hinweis gekürzt.
export const webseiteLesen = createTool({
  id: 'webseite_lesen',
  description:
    'Ruft eine Webseite ab und gibt ihren lesbaren Text zurück. Lange Seiten werden gekürzt.',
  inputSchema: z.object({
    url: z
      .string()
      .url()
      .describe('Die vollständige Adresse der Seite, mit https://'),
  }),
  execute: async ({ url }) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok)
      return `Fehler: Die Seite antwortet mit ${response.status}.`;
    const text = htmlToText(await response.text());
    if (text.length <= 20000) return text;
    return `${text.slice(0, 20000)}\n[Gekürzt: Die Seite hat ${text.length - 20000} Zeichen mehr. Frag gezielt nach, wenn dir etwas fehlt.]`;
  },
});
