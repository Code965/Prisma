const HEADING = /<h2(?:\s[^>]*)?>([\s\S]*?)<\/h2>/gi;

/** I titoli <h2> dell'articolo, in ordine e senza tag: la foto di `section` n sta sotto l'n-esimo. */
export function articleSections(html: string): string[] {
  return [...html.matchAll(HEADING)].map((match) =>
    (match[1] ?? '').replace(/<[^>]*>/g, '').trim(),
  );
}

/** Dove finisce davvero una foto: se l'articolo ora ha meno titoli, va sotto l'ultimo. */
export function effectiveSection(section: number, sections: number): number {
  return Math.min(section, sections);
}

/** Inserisce ogni blocco subito dopo il titolo della sua sezione; senza titoli, in fondo. */
export function placeInArticle(
  html: string,
  blocks: readonly { section: number; html: string }[],
): string {
  const total = articleSections(html).length;
  const at = (section: number) =>
    blocks
      .filter((block) => effectiveSection(block.section, total) === section)
      .map((block) => block.html)
      .join('');
  let section = 0;
  const placed = html.replace(HEADING, (heading) => heading + at(++section));
  return total === 0 ? placed + at(0) : placed;
}
