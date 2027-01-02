import { NEWS_SOURCE_INFO, type NewsItem, type NewsStudy } from '@prisma-app/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button/Button';
import { useCreateIdea } from '../../hooks/useIdeas';
import { useNewsStatus, useStudyNews } from '../../hooks/useNews';
import { errorMessage } from '../../services/api/client';
import { newsIdea } from '../../services/news';
import styles from './Notizie.module.css';

export function NewsCard({ item, canStudy }: { item: NewsItem; canStudy: boolean }) {
  const study = useStudyNews();
  const status = useNewsStatus();
  const createIdea = useCreateIdea();
  const [open, setOpen] = useState(false);
  const setStatus = (next: NewsItem['status']) => status.mutate({ id: item.id, status: next });
  const error = study.error ?? status.error ?? createIdea.error;

  return (
    <article className={styles.card}>
      <div className={`${styles.meta} mono`}>
        <span>{NEWS_SOURCE_INFO[item.source].label}</span>
        {item.points !== null && <span>{item.points} punti</span>}
        {item.comments !== null && <span>{item.comments} commenti</span>}
        {item.status === 'studiata' && <span className={styles.done}>Studiata</span>}
      </div>
      <h3 className={styles.title}>
        <a href={item.url} target="_blank" rel="noreferrer">
          {item.title}
        </a>
      </h3>
      {item.excerpt && !open && <p className={styles.excerpt}>{item.excerpt}</p>}

      <div className={styles.actions}>
        {item.study ? (
          <Button variant="soft" size={32} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Chiudi la scheda' : 'Apri la scheda'}
          </Button>
        ) : (
          <Button
            variant="soft"
            size={32}
            disabled={!canStudy || study.isPending}
            title={canStudy ? 'Riassunto, concetti e domande in italiano' : 'Serve l’AI'}
            onClick={() => study.mutate(item.id, { onSuccess: () => setOpen(true) })}
          >
            {study.isPending ? 'Preparo la scheda…' : 'Studia'}
          </Button>
        )}
        {item.status === 'nuova' && (
          <TextButton disabled={status.isPending} onClick={() => setStatus('da_studiare')}>
            Salva
          </TextButton>
        )}
        {item.status === 'da_studiare' && (
          <>
            <TextButton disabled={status.isPending} onClick={() => setStatus('studiata')}>
              Segna come studiata
            </TextButton>
            <TextButton disabled={status.isPending} onClick={() => setStatus('nuova')}>
              Togli dai salvati
            </TextButton>
          </>
        )}
        {item.status === 'studiata' && (
          <TextButton disabled={status.isPending} onClick={() => setStatus('da_studiare')}>
            Da ripassare
          </TextButton>
        )}
        {createIdea.isSuccess ? (
          <Link to="/idee" className={styles.textButton}>
            Idea aggiunta · apri le idee
          </Link>
        ) : (
          <TextButton
            disabled={createIdea.isPending}
            onClick={() => createIdea.mutate(newsIdea(item))}
          >
            Crea un’idea
          </TextButton>
        )}
      </div>

      {error ? (
        <p role="alert" className={styles.error}>
          {errorMessage(error)}
        </p>
      ) : null}
      {open && item.study && <StudySheet study={item.study} />}
    </article>
  );
}

function TextButton(props: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      className={styles.textButton}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function StudySheet({ study }: { study: NewsStudy }) {
  return (
    <div className={styles.sheet}>
      <p className={styles.paragraph}>{study.summary}</p>
      <h4 className={styles.sheetTitle}>Perché conta</h4>
      <p className={styles.paragraph}>{study.why}</p>
      <h4 className={styles.sheetTitle}>Concetti</h4>
      <dl className={styles.concepts}>
        {study.concepts.map(({ term, explanation }) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{explanation}</dd>
          </div>
        ))}
      </dl>
      <h4 className={styles.sheetTitle}>Mettiti alla prova</h4>
      {study.questions.map(({ question, answer }) => (
        <details key={question} className={styles.question}>
          <summary>{question}</summary>
          <p className={styles.paragraph}>{answer}</p>
        </details>
      ))}
      <p className={styles.note}>
        Scritta dall’AI ({study.model}){' '}
        {study.basis === 'articolo'
          ? 'dal testo della pagina: per i dettagli apri l’originale.'
          : 'solo dall’estratto, perché il sito non lascia leggere la pagina: apri l’originale.'}
      </p>
    </div>
  );
}
