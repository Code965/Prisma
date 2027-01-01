import type { ArticleImage, StockItem } from '@prisma-app/shared';
import { describe, expect, it } from 'vitest';
import { addPhoto, freeSection, movePhoto, replacePhoto } from './article-images';

const image = (pixabayId: number, section: number): ArticleImage => ({
  pixabayId,
  section,
  alt: `foto ${pixabayId}`,
  user: 'a',
  pageUrl: `https://pixabay.com/photos/id-${pixabayId}/`,
});
const photo = { id: 9, user: 'b', pageUrl: 'https://pixabay.com/photos/id-9/' } as StockItem;
const places = (list: ArticleImage[]) => list.map((i) => `${i.section}:${i.pixabayId}`);

describe('foto dell’articolo', () => {
  it('una foto in più va in copertina se manca, poi nella prima sezione libera', () => {
    expect(freeSection([], 3)).toBe(0);
    expect(freeSection([image(1, 0), image(2, 1)], 3)).toBe(2);
    expect(freeSection([image(1, 0)], 0)).toBe(1);
    expect(places(addPhoto([image(1, 2)], photo, 0))).toEqual(['0:9', '2:1']);
  });

  it('spostare una foto in copertina la scambia con quella che c’era', () => {
    expect(places(movePhoto([image(1, 0), image(2, 3)], 2, 0))).toEqual(['0:2', '3:1']);
  });

  it('cambiare foto tiene il posto e azzera la descrizione', () => {
    expect(replacePhoto([image(1, 2)], 1, photo)[0]).toMatchObject({
      pixabayId: 9,
      section: 2,
      alt: '',
    });
  });
});
