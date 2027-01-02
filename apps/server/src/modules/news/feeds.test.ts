import { NEWS_SOURCES, NEWS_SOURCE_INFO } from '@prisma-app/shared';
import { describe, expect, it, vi } from 'vitest';
import { FEED_URLS, articleText, parseHackerNews, parseNewsFeed } from './feeds.js';
import { isPrivateAddress, readArticle } from './reader.js';

describe('feed delle notizie', () => {
  it('ogni fonte ha un feed https e un argomento', () => {
    for (const source of NEWS_SOURCES) {
      expect(NEWS_SOURCE_INFO[source].label).toBeTruthy();
      if (source !== 'hackernews') expect(FEED_URLS[source]).toMatch(/^https:\/\//);
    }
  });

  it('legge RSS con CDATA, HTML ed entità, e scarta le voci incomplete', () => {
    const xml = `<?xml version="1.0"?><rss><channel><title>Blog</title><link>https://a.dev</link>
      <item><title><![CDATA[Rust &amp; WebAssembly]]></title><link>https://a.dev/1</link>
        <pubDate>Wed, 30 Dec 2026 16:00:00 +0000</pubDate>
        <description><![CDATA[<p>Prima <b>riga</b>.</p><script>alert(1)</script><p>Seconda.</p>]]></description></item>
      <item><title>Senza data</title><link>https://a.dev/2</link></item>
      <item><title>Link non sicuro</title><link>javascript:alert(1)</link><pubDate>Wed, 30 Dec 2026 16:00:00 +0000</pubDate></item>
    </channel></rss>`;
    expect(parseNewsFeed(xml)).toEqual([
      {
        title: 'Rust & WebAssembly',
        url: 'https://a.dev/1',
        excerpt: 'Prima riga. Seconda.',
        publishedAt: new Date('2026-12-30T16:00:00Z'),
        points: null,
        comments: null,
      },
    ]);
  });

  it('legge Atom con il link alternate', () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Go</title><entry>
      <title>Go 1.30</title><link rel="self" href="https://go.dev/self"/><link href="https://go.dev/blog/go130"/>
      <published>2026-12-17T00:00:00+00:00</published><updated>2026-12-18T00:00:00Z</updated>
      <summary type="html">&lt;p&gt;Novità&lt;/p&gt;</summary></entry></feed>`;
    expect(parseNewsFeed(xml)[0]).toMatchObject({
      title: 'Go 1.30',
      url: 'https://go.dev/blog/go130',
      excerpt: 'Novità',
      publishedAt: new Date('2026-12-17T00:00:00Z'),
    });
  });

  it('di Hacker News tiene solo le discussioni più votate', () => {
    const hit = { title: 'T', created_at_i: 1_798_000_000, num_comments: 3 };
    expect(
      parseHackerNews({
        hits: [
          { ...hit, objectID: '1', points: 300, url: 'https://x.dev/a' },
          { ...hit, objectID: '2', points: 400, url: null },
          { ...hit, objectID: '3', points: 20, url: 'https://x.dev/b' },
        ],
      }).map(({ url, points }) => [url, points]),
    ).toEqual([
      ['https://x.dev/a', 300],
      ['https://news.ycombinator.com/item?id=2', 400],
    ]);
  });
});

describe('lettura di un articolo', () => {
  const body = 'Testo dell’articolo. '.repeat(40);
  const page = `<html><body><nav>Menu</nav><article><h1>Titolo</h1><p>${body}</p><script>x()</script></article><footer>Note</footer></body></html>`;
  const html = (content: string, init: ResponseInit = {}) =>
    new Response(content, { headers: { 'content-type': 'text/html; charset=utf-8' }, ...init });
  const lookup = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]) as never;

  it('prende l’articolo senza menu, script e piè di pagina', () => {
    const text = articleText(page);
    expect(text).toContain('Titolo\nTesto dell’articolo.');
    expect(text).not.toMatch(/Menu|x\(\)|Note/);
  });

  it('segue i rinvii pubblici', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: '/nuovo' } }))
      .mockResolvedValueOnce(html(page));
    expect(await readArticle('https://a.dev/vecchio', { fetch: fetchFn, lookup })).toContain(
      'Titolo',
    );
    expect(fetchFn.mock.calls[1]![0]).toBe('https://a.dev/nuovo');
  });

  it('non va mai verso il computer o la rete locale, nemmeno con un rinvio', async () => {
    const privateLookup = (async () => [{ address: '192.168.1.1', family: 4 }]) as never;
    const fetchFn = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/segreto' } }),
    );
    await expect(readArticle('https://a.dev', { fetch: fetchFn, lookup })).rejects.toThrow(
      'non ammesso',
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
    for (const url of ['http://a.dev', 'https://a.dev:8443', 'https://[::1]/', 'https://10.0.0.5/'])
      await expect(readArticle(url, { fetch: fetchFn, lookup })).rejects.toThrow('non ammesso');
    await expect(
      readArticle('https://casa.dev', { fetch: fetchFn, lookup: privateLookup }),
    ).rejects.toThrow('non ammesso');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateAddress('::ffff:7f00:1')).toBe(true);
    expect(isPrivateAddress('2606:4700::1111')).toBe(false);
  });
});
