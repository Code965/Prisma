<p align="center">
  <img src="design/brand/png/prisma-icona-app-128.png" width="96" height="96" alt="Prisma" />
</p>

<h1 align="center">Prisma</h1>
<p align="center"><b>Social studio</b> · Un’idea, quattro piattaforme.</p>

<p align="center">
  <a href="https://github.com/Code965/Prisma/releases/latest/download/Prisma-Setup.exe"><b>⬇ Scarica Prisma per Windows</b></a>
  ·
  <a href="https://github.com/Code965/Prisma/releases">Tutte le versioni</a>
</p>

---

Prisma è un’app desktop personale per chi crea contenuti tech. Parti da un’idea grezza e Prisma la
trasforma in post pronti per **LinkedIn, Instagram, TikTok, YouTube** e il **blog personale**, li fa
rivedere, li pianifica sul calendario, li pubblica da solo all’orario giusto e poi ne misura i risultati.

Come la luce in un prisma: un’idea entra al centro ed esce divisa in quattro facce, una per piattaforma.

> **Regola fondamentale:** niente viene pubblicato senza la tua approvazione esplicita. Si può
> programmare solo una bozza approvata, e qualsiasi modifica la riporta a bozza.

## Cosa fa

|                       |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Idee**              | Scrivi le idee, dai un argomento, scegli le piattaforme; elimini quelle che non vanno.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Studio**            | L’AI scrive una bozza per piattaforma con la tua voce; la correggi a mano o scrivendo («accorcia», «più tecnico»), con il confronto riga per riga e l’annulla.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Caroselli**         | Slide generate dal testo del post, template con i colori del tuo brand kit, export in JPEG e PDF.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Video**             | Importi un video, Whisper lo trascrive in locale, tagli dal testo (frasi e silenzi), scegli formato e sottotitoli, esporti con FFmpeg. «Monta con l’AI» toglie pause e riempitivi e aggiunge titolo, parole chiave e zoom; «Crea video» trasforma un’idea in un video verticale con voce locale e slide del brand kit; la voce si ripulisce e il volume si uniforma, con musica dalla tua cartella che si abbassa quando parli; «Aggiungi B-roll e testi» mette schede con i colori del brand e spezzoni dalla tua cartella o da Pixabay; registri webcam e schermo nell’app e scegli il layout (anche 9:16 diviso), con l’inquadratura che segue il volto; «Genera Short» trova i momenti migliori; FilmCraft per il montaggio avanzato. |
| **Calendario e coda** | Trascini le bozze approvate sugli orari consigliati; lo scheduler pubblica, riprova se serve e non pubblica mai due volte.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Analytics**         | Copertura, follower e interazioni per piattaforma, contenuti migliori, orari consigliati dai tuoi dati e suggerimenti settimanali dell’AI.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Come è fatto

- **App desktop** (Windows): Electron + React. Tutto gira sul tuo PC: i dati stanno in un database SQLite nella cartella dell’app, e video e file si lavorano con FFmpeg, whisper.cpp e FilmCraft.
- **Motore** (dentro l’app): Fastify + SQLite. Tiene i token delle piattaforme (cifrati), chiama l’AI che scegli tu (Ollama o LM Studio gratis sul tuo PC, il tuo abbonamento ChatGPT, Claude o Google AI tramite la CLI ufficiale, oppure DeepSeek, OpenAI, OpenRouter… con la tua chiave) e fa girare lo scheduler.
- **Piattaforme**: API ufficiali di LinkedIn, Instagram, YouTube e TikTok, più la [Blog API](docs/blog-api.md) per pubblicare sul tuo blog personale. File da pubblicare su Cloudflare R2.

Dettagli tecnici, scelte e stato dei lavori sono in [CLAUDE.md](CLAUDE.md).

## Installazione

1. Scarica l’ultima versione:
   **[Prisma-Setup.exe](https://github.com/Code965/Prisma/releases/latest/download/Prisma-Setup.exe)**
   (Windows 10/11, 64 bit). Il link porta sempre alla versione più recente; le precedenti sono in
   [Releases](https://github.com/Code965/Prisma/releases).
2. Apri il file: Prisma si installa per il tuo utente, senza permessi di amministratore, e crea il
   collegamento nel menu Start e sul desktop.

Al primo avvio non c’è nulla da configurare per i dati: stanno sul tuo PC. Per pubblicare, in
**Impostazioni › Account** crei e inserisci le tue app di LinkedIn, Instagram, YouTube e TikTok (Prisma ti
guida passo passo) e, per caroselli e video, l’archivio Cloudflare R2. In **Impostazioni › AI** scegli il
servizio che scrive le bozze: Ollama gratis sul PC, il tuo abbonamento tramite Codex CLI, Claude Code o
Antigravity CLI (da installare, con l’accesso già fatto), oppure DeepSeek, OpenAI, OpenRouter… con la tua chiave.

Windows potrebbe mostrare «Editore sconosciuto»: l’installer non è firmato. Scegli _Ulteriori
informazioni › Esegui comunque_.

## Pubblicare a finestra chiusa

Le uscite programmate partono mentre Prisma è attiva: chiudendo la finestra resta nell’area di
notifica e continua a pubblicare. In **Impostazioni › In background** puoi farla avviare con Windows.
Per pubblicare anche a PC spento c’è il server in Docker: [docs/server-docker.md](docs/server-docker.md).

## Prisma sul telefono (Android)

L’app Android è una seconda finestra sulla Prisma del PC: stesse idee, bozze, calendario e coda. Il
lavoro lo fa il PC, che deve essere **acceso con Prisma aperta** (anche nell’area di notifica).

1. Installa [Tailscale](https://tailscale.com/download) sul PC e sul telefono, con lo stesso account:
   collega i due dispositivi senza esporre il PC su internet.
2. Sul PC, in **Impostazioni › Telefono**, premi _Attiva l’accesso_ e poi _Collega un telefono_.
3. Copia l’APK sul telefono, installalo e inquadra il QR. Da lì puoi anche scollegarlo in ogni momento.

Per ora dal telefono non ci sono video, registrazione, dettatura ed export dei caroselli. Chiavi, AI e
account si configurano solo dal PC. L’APK si costruisce dal codice (vedi _Sviluppo_).

## Aggiornamenti

A ogni avvio Prisma controlla le release su GitHub. Se c’è una versione nuova la scarica in
background e mostra **Aggiornamento disponibile** con le novità: _Aggiorna ora_ (si chiude, si
aggiorna e si riapre), _Più tardi_ (si installa alla chiusura) o _Salta questa versione_.
Puoi controllare anche a mano da **Impostazioni › Versione**.

### Pubblicare una nuova versione

È automatico: **a ogni push su `main`** GitHub Actions controlla il codice (lint, tipi, test),
costruisce l’installer e pubblica una nuova release (0.1.0 → 0.1.1 → 0.1.2…), con i messaggi dei
commit come note. Le modifiche alla sola documentazione non creano una release.

Per passare a una versione minor o major:

```powershell
.\scripts\release.ps1 0.2.0
```

Con `-LocalOnly` crea solo l’installer sul tuo PC, senza commit né push.

## Sviluppo

Serve Node ≥ 22 e pnpm.

```powershell
pnpm.cmd install
pnpm.cmd --filter @prisma-app/desktop dev       # app desktop (il server è dentro)
pnpm.cmd dev                                    # solo il server, per l’anteprima nel browser
pnpm.cmd lint; pnpm.cmd typecheck; pnpm.cmd test
```

L’app Android richiede anche Node ≥ 24, l’Android SDK (piattaforma 37) e un JDK 21:

```powershell
pnpm.cmd --filter @prisma-app/mobile apk
```

L’APK è in `apps/mobile/release/Prisma.apk`. La prima volta si crea la chiave di firma in
`%USERPROFILE%\.prisma-android`, fuori dal repository: conservane una copia, perché senza la stessa chiave
Android non accetta gli aggiornamenti.

Copia `.env.example` in `.env` e compila le chiavi: i segreti stanno solo lì, mai nel repository.

## Contribuire

Segnalazioni e pull request sono benvenute. Prima di una pull request: `pnpm lint`, `pnpm typecheck`
e `pnpm test` devono passare (lo controlla anche la CI). Le convenzioni del progetto sono in
[CLAUDE.md](CLAUDE.md).

## Licenza

[GNU AGPL-3.0](LICENSE): puoi usare, modificare e ridistribuire Prisma; chi distribuisce o offre come
servizio una versione modificata deve renderne disponibile il codice con la stessa licenza.
