import { formatDurationMs, type VideoProject } from '@prisma-app/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/icons/Icon';
import { Page } from '../../components/Page/Page';
import { Panel } from '../../components/Panel/Panel';
import {
  useImportVideo,
  useRemoveVideo,
  useToolsStatus,
  useVideoProjects,
} from '../../hooks/useVideo';
import { errorMessage } from '../../services/api/client';
import {
  TOOL_NEEDS,
  canUseVideo,
  fpsLabel,
  mediaUrl,
  missingTools,
  resolutionLabel,
  sizeLabel,
  projectListMeta,
} from '../../services/video';
import { TranscriptPanel } from './TranscriptPanel';
import { VideoEditor } from './VideoEditor';
import styles from './Video.module.css';

const SUBTITLE =
  'Montaggio dalla trascrizione, ritaglio 9:16 / 1:1 / 16:9, sottotitoli e FilmCraft.';

/** Editor video, passo 3a: libreria dei progetti con import e anteprima. */
export function VideoScreen() {
  if (!canUseVideo()) {
    return (
      <Page title="Editor video" subtitle={SUBTITLE}>
        <Panel label="Solo nell’app desktop">
          <p className={styles.note}>
            I video usano FFmpeg e Whisper sul computer: apri Prisma come app desktop.
          </p>
        </Panel>
      </Page>
    );
  }
  return <VideoRoute />;
}

/** `/video` mostra la libreria, `/video/:id` l'editor del progetto. */
function VideoRoute() {
  const { projectId } = useParams();
  const projects = useVideoProjects();
  if (!projectId) return <VideoLibrary />;
  const project = projects.data?.find((p) => p.id === projectId);
  if (!project) {
    return (
      <Page title="Editor video" subtitle={SUBTITLE} breadcrumb={<Link to="/video">Video</Link>}>
        <Panel label="Stato">
          <p className={styles.note}>
            {projects.isLoading ? 'Carico il progetto…' : 'Progetto non trovato.'}
          </p>
        </Panel>
      </Page>
    );
  }
  return <VideoEditor key={project.id} project={project} />;
}

function VideoLibrary() {
  const projects = useVideoProjects();
  const tools = useToolsStatus();
  const importer = useImportVideo();
  const remove = useRemoveVideo();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const askRemove = (project: VideoProject) =>
    remove.mutate(
      { project, onConfirmed: () => setRemovingId(project.id) },
      { onSettled: () => setRemovingId(null) },
    );
  const list = projects.data ?? [];
  const selected = list.find((p) => p.id === selectedId) ?? list[0] ?? null;
  const missingForImport = tools.data ? missingTools(tools.data, TOOL_NEEDS.import) : [];
  const missingForWork = tools.data ? missingTools(tools.data, TOOL_NEEDS.transcribe) : [];

  return (
    <Page
      title="Editor video"
      subtitle={SUBTITLE}
      actions={
        <Button
          disabled={importer.isPending || missingForImport.length > 0}
          title={missingForImport.length ? `Serve ${missingForImport.join(', ')}` : undefined}
          onClick={() =>
            importer.mutate(undefined, {
              onSuccess: (project) => project && setSelectedId(project.id),
            })
          }
        >
          {importer.isPending ? 'Leggo il video…' : 'Importa video'}
        </Button>
      }
    >
      {missingForWork.length > 0 && (
        <p className={styles.banner}>
          Mancano {missingForWork.join(', ')}: indicali in{' '}
          <Link to="/impostazioni/video">Impostazioni › Strumenti video</Link>.
        </p>
      )}
      {importer.error || remove.error || projects.error ? (
        <p role="alert" className={styles.error}>
          {errorMessage(importer.error ?? remove.error ?? projects.error)}
        </p>
      ) : null}

      <div className={styles.layout}>
        <section aria-labelledby="h-progetti" className={styles.list}>
          <h2 id="h-progetti" className={styles.listTitle}>
            Progetti · {list.length}
          </h2>
          {list.map((project) => (
            <div key={project.id} className={styles.itemRow}>
              <button
                type="button"
                aria-pressed={project.id === selected?.id}
                className={`${styles.item} ${project.id === selected?.id ? styles.itemOn : ''}`}
                onClick={() => setSelectedId(project.id)}
              >
                <span className={styles.itemTitle}>{project.title}</span>
                <span className={`${styles.itemMeta} mono`}>{projectListMeta(project)}</span>
              </button>
              <button
                type="button"
                className={styles.itemDelete}
                aria-label={`Elimina il video ${project.title}`}
                title="Elimina il video"
                disabled={remove.isPending}
                onClick={() => askRemove(project)}
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
          ))}
          {projects.data && list.length === 0 && (
            <p className={styles.note}>
              Nessun video: importa una registrazione per trascriverla e montarla.
            </p>
          )}
        </section>

        {selected && (
          <ProjectPreview
            key={selected.id}
            project={selected}
            busy={remove.isPending}
            // Il video in eliminazione può essere un altro che usa lo stesso file.
            releasePlayer={removingId !== null}
            onRemove={() => askRemove(selected)}
          />
        )}
      </div>
    </Page>
  );
}

function ProjectPreview(props: {
  project: VideoProject;
  busy: boolean;
  releasePlayer: boolean;
  onRemove: () => void;
}) {
  const { project } = props;
  const { source } = project;
  return (
    <section aria-label={`Anteprima di ${project.title}`} className={styles.preview}>
      <div className={styles.player}>
        {!props.releasePlayer && <SourcePlayer url={mediaUrl(project.id)} />}
      </div>
      <div className={styles.details}>
        <h2 className={styles.detailsTitle}>{project.title}</h2>
        <dl className={styles.meta}>
          <dt>Durata</dt>
          <dd className="mono">{formatDurationMs(source.durationMs)}</dd>
          <dt>Formato</dt>
          <dd className="mono">
            {resolutionLabel(source.width, source.height)} · {fpsLabel(source.fps)}
          </dd>
          <dt>File</dt>
          <dd className="mono">
            {source.fileName} · {sizeLabel(source.sizeBytes)}
            {source.videoCodec ? ` · ${source.videoCodec}` : ''}
            {source.hasAudio ? '' : ' · senza audio'}
          </dd>
        </dl>
        <OpenEditorButton projectId={project.id} />
        <TranscriptPanel project={project} />
        <Button variant="secondary" size={32} disabled={props.busy} onClick={props.onRemove}>
          Elimina video
        </Button>
      </div>
    </section>
  );
}

/**
 * Player del sorgente. Togliendolo si svuota `src`: altrimenti Chromium tiene aperto il file
 * finché non libera l'elemento, e Windows non lo lascia eliminare.
 */
function SourcePlayer({ url }: { url: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.src = url;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }, [url]);
  return <video ref={ref} className={styles.video} controls preload="metadata" />;
}

function OpenEditorButton({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  return (
    <Button size={32} onClick={() => navigate(`/video/${projectId}`)}>
      Apri editor
    </Button>
  );
}
