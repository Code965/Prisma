import {
  COVER_SECTION,
  effectiveSection,
  type ArticleImage,
  type VariantMetadata,
} from '@prisma-app/shared';
import { createElement, Fragment, type ReactNode, useMemo } from 'react';
import {
  type ArticleNode,
  articleDate,
  articleText,
  parseArticle,
  readingMinutes,
  readingTimeLabel,
} from '../../services/article-preview';
import { useArticlePhotos } from '../../hooks/useStudio';
import styles from './BlogPreview.module.css';

interface BlogPreviewProps {
  body: string;
  metadata: VariantMetadata;
  author: string;
  date: Date;
}

/**
 * Anteprima dell'articolo in una pagina di lettura neutra (ogni blog ha la sua grafica): data,
 * tempo di lettura, titolo, autore, corpo e come apparirà nei motori di ricerca. Segue il tema
 * di Prisma. L'HTML passa da `parseArticle`, mai da innerHTML.
 */
export function BlogPreview({ body, metadata, author, date }: BlogPreviewProps) {
  const nodes = useMemo(() => parseArticle(body), [body]);
  const minutes = readingMinutes(articleText(nodes));
  const images = metadata.images ?? [];
  const { urls } = useArticlePhotos(images);
  const cover = images.find((image) => image.section === COVER_SECTION);
  const sections = nodes.filter((node) => node.kind === 'element' && node.tag === 'h2').length;
  const figures = (section: number) =>
    images
      .filter(
        (image) =>
          image.section !== COVER_SECTION && effectiveSection(image.section, sections) === section,
      )
      .map((image) => (
        <Figure key={image.pixabayId} image={image} url={urls.get(image.pixabayId)?.downloadUrl} />
      ));

  return (
    <article className={styles.page}>
      <p className={styles.meta}>
        {articleDate(date)} · {readingTimeLabel(minutes)}
      </p>
      <h1 className={styles.title}>{metadata.title || 'Titolo dell’articolo'}</h1>
      <p className={styles.author}>{author}</p>
      {cover && <Photo image={cover} url={urls.get(cover.pixabayId)?.downloadUrl} cover />}
      <div className={styles.body}>
        {nodes.length > 0 ? (
          renderArticle(nodes, figures)
        ) : (
          <p>Il testo dell’articolo apparirà qui.</p>
        )}
        {sections === 0 && figures(0)}
      </div>
      {metadata.description && (
        <p className={styles.snippet}>
          <span className={styles.snippetLabel}>Nei motori di ricerca</span>
          {metadata.description}
        </p>
      )}
    </article>
  );
}

/** Il testo con le foto sotto i titoli, come `placeInArticle` quando si pubblica. */
function renderArticle(nodes: ArticleNode[], figures: (section: number) => ReactNode): ReactNode {
  let section = 0;
  return nodes.map((node, index) => {
    const [rendered] = renderNodes([node]);
    const heading = node.kind === 'element' && node.tag === 'h2';
    return (
      <Fragment key={index}>
        {rendered}
        {heading && figures(++section)}
      </Fragment>
    );
  });
}

interface PhotoProps {
  image: ArticleImage;
  url: string | undefined;
  cover?: boolean;
}

function Photo({ image, url, cover }: PhotoProps) {
  const className = `${styles.photo} ${cover ? styles.cover : ''}`;
  return url ? (
    <img className={className} src={url} alt={image.alt} />
  ) : (
    <span className={`${className} ${styles.photoMissing}`}>{image.alt || 'Foto'}</span>
  );
}

function Figure({ image, url }: PhotoProps) {
  return (
    <figure className={styles.figure}>
      <Photo image={image} url={url} />
      <figcaption>{image.user ? `Foto di ${image.user} da Pixabay` : 'Foto da Pixabay'}</figcaption>
    </figure>
  );
}

function renderNodes(nodes: ArticleNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.kind === 'text') return node.text;
    if (node.tag === 'a') {
      return createElement(
        'a',
        { key: index, href: node.href, target: '_blank', rel: 'noopener noreferrer' },
        renderNodes(node.children),
      );
    }
    if (node.tag === 'br' || node.tag === 'hr') return createElement(node.tag, { key: index });
    return createElement(node.tag, { key: index }, renderNodes(node.children));
  });
}
