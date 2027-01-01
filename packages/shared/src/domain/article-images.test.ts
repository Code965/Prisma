import { describe, expect, it } from 'vitest';
import { ArticleImagesSchema } from '../schemas/article-images.js';
import { articleSections, placeInArticle } from './article-images.js';

const HTML = '<p>Intro</p><h2>Uno</h2><p>a</p><h2>Due <code>x</code></h2><p>b</p>';

describe('foto nell’articolo', () => {
  it('le mette sotto il titolo della loro sezione', () => {
    expect(articleSections(HTML)).toEqual(['Uno', 'Due x']);
    expect(placeInArticle(HTML, [{ section: 2, html: '[2]' }])).toBe(
      '<p>Intro</p><h2>Uno</h2><p>a</p><h2>Due <code>x</code></h2>[2]<p>b</p>',
    );
  });

  it('se i titoli sono diminuiti vanno sotto l’ultimo, senza titoli in fondo', () => {
    expect(placeInArticle('<h2>Uno</h2><p>a</p>', [{ section: 5, html: '[5]' }])).toBe(
      '<h2>Uno</h2>[5]<p>a</p>',
    );
    expect(placeInArticle('<p>a</p>', [{ section: 1, html: '[1]' }])).toBe('<p>a</p>[1]');
  });

  it('accetta una sola copertina e solo pagine di Pixabay', () => {
    const image = { pixabayId: 1, section: 0, pageUrl: 'https://pixabay.com/photos/id-1/' };
    expect(ArticleImagesSchema.safeParse([image]).success).toBe(true);
    expect(ArticleImagesSchema.safeParse([image, { ...image, pixabayId: 2 }]).success).toBe(false);
    expect(
      ArticleImagesSchema.safeParse([{ ...image, pageUrl: 'https://pixabay.com.altro.test/' }])
        .success,
    ).toBe(false);
  });
});
