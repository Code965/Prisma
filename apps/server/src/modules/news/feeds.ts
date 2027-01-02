import type { NewsSource } from '@prisma-app/shared';
import { parseDocument } from 'htmlparser2';

/**
 * Fonti delle notizie: feed RSS/Atom pubblicati dai siti stessi, provati il 2 gennaio 2027, più la
 * prima pagina di Hacker News (API di Algolia, la stessa del radar). Anthropic non ha un feed.
 */
export const FEED_URLS: Record<Exclude<NewsSource, 'hackernews'>, string> = {
  openai: 'https://openai.com/news/rss.xml',
  deepmind: 'https://deepmind.google/blog/rss.xml',
  'google-ai': 'https://blog.google/technology/ai/rss/',
  huggingface: 'https://huggingface.co/blog/feed.xml',
  mistral: 'https://mistral.ai/rss.xml',
  simonwillison: 'https://simonwillison.net/atom/everything/',
  infoq: 'https://feed.infoq.com/',
  stackoverflow: 'https://stackoverflow.blog/feed/',
  github: 'https://github.blog/feed/',
  'github-changelog': 'https://github.blog/changelog/feed/',
  vscode: 'https://code.visualstudio.com/feed.xml',
  dotnet: 'https://devblogs.microsoft.com/dotnet/feed/',
  typescript: 'https://devblogs.microsoft.com/typescript/feed/',
  nodejs: 'https://nodejs.org/en/feed/blog.xml',
  python: 'https://blog.python.org/feeds/posts/default',
  rust: 'https://blog.rust-lang.org/feed.xml',
  go: 'https://go.dev/blog/feed.atom',
  react: 'https://react.dev/rss.xml',
  chrome: 'https://developer.chrome.com/static/blog/feed.xml',
  webdev: 'https://web.dev/static/blog/feed.xml',
  cloudflare: 'https://blog.cloudflare.com/rss/',
  kubernetes: 'https://kubernetes.io/feed.xml',
  docker: 'https://www.docker.com/blog/feed/',
  postgresql: 'https://www.postgresql.org/news.rss',
};

export const HACKER_NEWS_URL =
  'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=50';
/** Dalla prima pagina di Hacker News solo le discussioni più votate. */
export const HACKER_NEWS_MIN_POINTS = 150;

export interface FeedEntry {
  title: string;
  url: string;
  excerpt: string | null;
  publishedAt: Date;
  points: number | null;
  comments: number | null;
}

type XmlNode = ReturnType<typeof parseDocument>['children'][number];
type XmlElement = Extract<XmlNode, { attribs: unknown }>;

const isElement = (node: XmlNode): node is XmlElement => 'attribs' in node;
const childrenOf = (node: XmlElement) => (node.children as XmlNode[]).filter(isElement);

function textOf(node: XmlNode): string {
  if ('data' in node && !('attribs' in node) && node.type !== 'comment') return String(node.data);
  return 'children' in node ? (node.children as XmlNode[]).map(textOf).join('') : '';
}

/** Parti della pagina che non sono l'articolo. */
const SKIPPED = new Set(
  'script style noscript svg nav header footer aside form button iframe template'.split(' '),
);
const BLOCKS = new Set(
  'p div section article li ul ol h1 h2 h3 h4 h5 h6 pre blockquote br tr table'.split(' '),
);

function readable(node: XmlNode): string {
  if (!isElement(node)) return textOf(node);
  if (SKIPPED.has(node.name)) return '';
  const inner = (node.children as XmlNode[]).map(readable).join('');
  return BLOCKS.has(node.name) ? `\n${inner}\n` : inner;
}

const tidy = (text: string) =>
  text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

/** Testo semplice da un frammento HTML (gli estratti dei feed lo contengono spesso). */
export const htmlToText = (html: string): string =>
  tidy((parseDocument(html).children as XmlNode[]).map(readable).join(''));

/** Testo principale di una pagina: l'`<article>` più lungo, poi `<main>`, poi tutto il corpo. */
export function articleText(html: string): string {
  const document = parseDocument(html);
  const found: Record<string, string[]> = { article: [], main: [], body: [] };
  const visit = (node: XmlNode) => {
    if (!isElement(node)) return;
    if (node.name in found) {
      found[node.name]!.push(tidy((node.children as XmlNode[]).map(readable).join('')));
    }
    (node.children as XmlNode[]).forEach(visit);
  };
  (document.children as XmlNode[]).forEach(visit);
  const longest = (list: string[]) => list.sort((a, b) => b.length - a.length)[0] ?? '';
  for (const name of ['article', 'main']) {
    const text = longest(found[name]!);
    if (text.length >= 400) return text;
  }
  return longest(found.body!) || htmlToText(html);
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Voci di un feed RSS 2.0, RDF o Atom; quelle senza titolo, link https o data si saltano. */
export function parseNewsFeed(xml: string): FeedEntry[] {
  const document = parseDocument(xml, { xmlMode: true });
  const entries: XmlElement[] = [];
  const collect = (node: XmlNode) => {
    if (!isElement(node)) return;
    if (node.name === 'item' || node.name === 'entry') entries.push(node);
    else (node.children as XmlNode[]).forEach(collect);
  };
  (document.children as XmlNode[]).forEach(collect);

  return entries.flatMap((entry) => {
    const children = childrenOf(entry);
    const field = (...names: string[]): string => {
      for (const name of names) {
        const node = children.find((child) => child.name === name);
        const value = node ? textOf(node).trim() : '';
        if (value) return value;
      }
      return '';
    };
    const links = children.filter((child) => child.name === 'link');
    const atomLink =
      links.find((l) => l.attribs.href && (l.attribs.rel ?? 'alternate') === 'alternate') ?? null;
    const url = atomLink?.attribs.href ?? field('link');
    // I titoli possono contenere HTML o entità codificate due volte.
    const title = htmlToText(field('title')).replace(/\n/g, ' ');
    const publishedAt = new Date(field('pubDate', 'published', 'updated', 'dc:date'));
    if (!title || !/^https:\/\//i.test(url) || Number.isNaN(publishedAt.getTime())) return [];
    const excerpt = htmlToText(
      field('description', 'summary', 'content', 'content:encoded'),
    ).replace(/\n/g, ' ');
    return [
      {
        title: clip(title, 300),
        url,
        excerpt: excerpt && excerpt !== title ? clip(excerpt, 600) : null,
        publishedAt,
        points: null,
        comments: null,
      },
    ];
  });
}

interface HackerNewsHit {
  objectID: string;
  title?: string | null;
  url?: string | null;
  points?: number | null;
  num_comments?: number | null;
  created_at_i?: number;
}

export function parseHackerNews(body: { hits?: HackerNewsHit[] }): FeedEntry[] {
  return (body.hits ?? [])
    .filter((hit) => hit.title && hit.created_at_i && (hit.points ?? 0) >= HACKER_NEWS_MIN_POINTS)
    .map((hit) => ({
      title: clip(hit.title!, 300),
      url: hit.url?.startsWith('https://')
        ? hit.url
        : `https://news.ycombinator.com/item?id=${hit.objectID}`,
      excerpt: null,
      publishedAt: new Date(hit.created_at_i! * 1000),
      points: hit.points ?? null,
      comments: hit.num_comments ?? null,
    }));
}
