/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { lazy, Suspense } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider } from "@/i18n";
import { AuthProvider } from "@/auth/roles";
import { BackToCockpit } from "@/components/BackToCockpit";
import NotFound from "@/pages/not-found";
import { Guard } from "@/admin/Guard";
import { AudioUnlockFab } from "@/components/AudioUnlockFab";
import { JonnyProvider } from "@/contexts/JonnyContext";
import { AudioProvider } from "@/contexts/AudioContext";
import { AudioOrchestratorProvider } from "@/contexts/AudioOrchestrator";
import { PresenterModeProvider } from "@/contexts/PresenterModeContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { IS_PS4 } from "@/hooks/useLowPower";

// Apply PS4 classes immediately (before any render) so CSS vars take effect
if (IS_PS4 && typeof document !== 'undefined') {
  document.documentElement.classList.add('ps4-browser');
  document.body.classList.add('ps4-mode');
}

// ── Static imports: tiny shell pages needed immediately ───────────────────────
import Hub from "@/pages/Hub";
import LoginPage from "@/pages/Login";
import Cockpit from "@/pages/Cockpit";
import ProjectorStandby from "@/pages/ProjectorStandby";

// ── Lazy imports: heavy pages loaded on demand ────────────────────────────────
// Home Mode (the PS4 critical path)
const HomeGame       = lazy(() => import("@/pages/HomeGame"));
const HomeOrbita     = lazy(() => import("@/pages/HomeOrbita"));
const SportArena     = lazy(() => import("@/pages/SportArena"));
const Vlg            = lazy(() => import("@/pages/Vlg"));
const GameHostPage   = lazy(() => import("@/pages/GameHostPage"));
const KaraokePalcoTV = lazy(() => import("@/sezioni/karaoke/KaraokePalcoTV"));
const BiliardoTavolo = lazy(() => import("@/pages/BiliardoTavolo"));
const RouletteSolo   = lazy(() => import("@/pages/tavoli/RouletteSolo"));
const BlackjackSolo  = lazy(() => import("@/pages/tavoli/BlackjackSolo"));
const SetteMezzoSolo = lazy(() => import("@/pages/tavoli/SetteMezzoSolo"));
const BiliardoModelViewer = lazy(() => import("@/pages/BiliardoModelViewer"));
const HomeJoin       = lazy(() => import("@/pages/HomeJoin"));
const UpgradeLive    = lazy(() => import("@/pages/UpgradeLive"));
const HomeSetupPage  = lazy(() => import("@/pages/HomeSetupPage"));
const HomeLobbyPage  = lazy(() => import("@/pages/HomeLobbyPage"));
const GestioneHome    = lazy(() => import("@/pages/GestioneHome"));
const GestioneBurraco = lazy(() => import("@/pages/GestioneBurraco"));
const GestioneCasino  = lazy(() => import("@/pages/GestioneCasino"));
const GestioneLockdown = lazy(() => import("@/pages/GestioneLockdown"));
const JoinPage       = lazy(() => import("@/pages/JoinPage"));

// Game boards (event/party mode)
const Lobby          = lazy(() => import("@/pages/Lobby"));
const Scoreboard     = lazy(() => import("@/pages/Scoreboard"));
const Player         = lazy(() => import("@/pages/Player"));
const ResetPassword  = lazy(() => import("@/pages/ResetPassword"));
const GameCoppie     = lazy(() => import("@/pages/GameCoppie"));
const GameQuizzone   = lazy(() => import("@/pages/GameQuizzone"));
const GamePercorso   = lazy(() => import("@/pages/GamePercorso"));
const SerataCompleta = lazy(() => import("@/pages/SerataCompleta"));
const GameAdultOnly  = lazy(() => import("@/pages/GameAdultOnly"));
const GameBallo      = lazy(() => import("@/pages/GameBallo"));
const GameWordBack   = lazy(() => import("@/pages/GameWordBack"));
const GameKaraoke    = lazy(() => import("@/pages/GameKaraoke"));
const GameFreestyle  = lazy(() => import("@/pages/GameFreestyle"));
const GameSaraMusica = lazy(() => import("@/pages/GameSaraMusica"));

// Live Mode (LiveDashboard replaced by /admin/live)
const LiveJoin       = lazy(() => import("@/pages/LiveJoin"));
const LiveRoom       = lazy(() => import("@/pages/LiveRoom"));
const LiveTV         = lazy(() => import("@/pages/LiveTV"));
const LivePresenter  = lazy(() => import("@/pages/LivePresenter"));

// Misc
const LiveControl    = lazy(() => import("@/pages/LiveControl"));
const EventSetup     = lazy(() => import("@/pages/EventSetup"));
const Presenter      = lazy(() => import("@/pages/Presenter"));
const PresenterLive  = lazy(() => import("@/pages/PresenterLive"));

// Admin (never needed on PS4 / player devices)
const AdminDashboard      = lazy(() => import("@/admin/Dashboard"));
const AdminGames          = lazy(() => import("@/admin/Games"));
const AdminQuizzes        = lazy(() => import("@/admin/Quizzes"));
const AdminMedia          = lazy(() => import("@/admin/Media"));
const AdminTeams          = lazy(() => import("@/admin/Teams"));
const AdminTenants        = lazy(() => import("@/admin/Tenants"));
const AdminBilling        = lazy(() => import("@/admin/Billing"));
const AdminUsers          = lazy(() => import("@/admin/Users"));
const AdminTranslations   = lazy(() => import("@/admin/Translations"));
const AdminSettings       = lazy(() => import("@/admin/Settings"));
const AdminSystem         = lazy(() => import("@/admin/System"));
const AdminCardSets       = lazy(() => import("@/admin/CardSets"));
const AdminQuizPacks      = lazy(() => import("@/admin/QuizPacks"));
const AdminPercorsoRisate = lazy(() => import("@/admin/PercorsoRisate"));
const JonnyCreator        = lazy(() => import("@/admin/JonnyCreator"));
const AdminAdultOnly      = lazy(() => import("@/admin/AdultOnly"));
const AdminBallo          = lazy(() => import("@/admin/Ballo"));
const AdminWordBack       = lazy(() => import("@/admin/WordBack"));
const AdminEvents         = lazy(() => import("@/admin/Events"));
const AdminKaraoke        = lazy(() => import("@/admin/KaraokeBattle"));
const AdminFreestyle      = lazy(() => import("@/admin/FreestyleBattle"));
const AdminSaraMusica     = lazy(() => import("@/admin/SaraMusica"));
const AdminAudioSettings  = lazy(() => import("@/admin/AudioSettings"));
const AdminAudit          = lazy(() => import("@/admin/Audit"));
const AdminJonnyPoses     = lazy(() => import("@/admin/JonnyPoses"));
const AdminContentPacks   = lazy(() => import("@/admin/ContentPacks"));
const AdminGiochiHub      = lazy(() => import("@/admin/GiochiHub"));
const AdminGameContent    = lazy(() => import("@/admin/GameContentPage"));
const AdminLive           = lazy(() => import("@/admin/AdminLive"));

// ── Page loading fallback ─────────────────────────────────────────────────────
function PageFallback() {
  return (
    <div style={{
      position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: '#030010', color: 'rgba(255,255,255,0.3)', fontFamily: 'monospace', fontSize: 14,
    }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>🎮</div>
        <div>Caricamento…</div>
      </div>
    </div>
  );
}

const queryClient = new QueryClient();

// ── Root redirect guard ───────────────────────────────────────────────────────
function RootRoute() {
  const params = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search)
    : new URLSearchParams();
  const isProjector = !!params.get('e');
  if (isProjector) return <Hub />;
  if (typeof window !== 'undefined') {
    // I QR dei tavoli casinò usano URL alla radice (es. /?smplay=CODICE): la pagina
    // che li gestisce è /gestione/casino. Instradali lì conservando la query, altrimenti
    // il redirect alla home li butta via e il giocatore finisce in home-orbita.
    const CASINO_KEYS = [
      'bj', 'bjplay', 'bjregia', 'bjtables', 'bjdealer',
      'sic', 'sicplay', 'sicregia', 'sicdealer',
      'sprint', 'sprintplay', 'sprintregia', 'sprintdealer',
      'pool', 'poolplay', 'pooldealer',
      'sm', 'smplay', 'smregia', 'smtables', 'smdealer',
      'rdealer', 'table', 'seat', 'player', 'code', 'g', 'wall',
    ];
    if (CASINO_KEYS.some(k => params.has(k))) {
      window.location.replace('/gestione/casino' + window.location.search);
      return null;
    }
    // Porta d'ingresso del sito: la NUOVA home planetario (Jonny al centro).
    window.location.replace('/home-orbita');
  }
  return null;
}

/** Reindirizza le vecchie porte del motore Live ritirato al flusso Live-su-Home. */
function ToLive() {
  if (typeof window !== 'undefined') window.location.replace('/home-setup?mode=live');
  return null;
}

function Router() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Switch>
        <Route path="/" component={RootRoute} />
        <Route path="/projector" component={ProjectorStandby} />
        <Route path="/home-v4">{() => { window.location.replace('/home-orbita'); return null; }}</Route>
        <Route path="/dev-test">{() => { window.location.replace('/home-orbita'); return null; }}</Route>
        <Route path="/mode-select">{() => { window.location.replace('/home-orbita'); return null; }}</Route>
        <Route path="/passa-a-live" component={UpgradeLive} />
        {/* MOTORE UNICO (2026-09-29): il vecchio motore Live è ritirato. Tutte le
            sue vecchie porte reindirizzano al flusso Live-su-Home (/home-setup?mode=live).
            Le pagine vecchie (Cockpit, LiveControl, Game*, PresenterLive…) restano nel
            repo "da parte" ma non sono più raggiungibili. */}
        <Route path="/cockpit" component={ToLive} />
        {/* Onboarding finto ritirato (21/11/2026): splash, lingua e scelta tenant erano
            pagine dimostrative con dati inventati. La lingua si sceglie nel login, il
            tenant viene dall'account. I vecchi link portano alle pagine vere. */}
        <Route path="/splash">{() => { window.location.replace('/'); return null; }}</Route>
        <Route path="/language">{() => { window.location.replace('/login'); return null; }}</Route>
        <Route path="/tenant">{() => { window.location.replace('/login'); return null; }}</Route>
        <Route path="/login" component={LoginPage} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/event-setup" component={ToLive} />
        <Route path="/control" component={ToLive} />
        <Route path="/demo">{() => { window.location.replace('/home-orbita'); return null; }}</Route>
        <Route path="/coppie" component={ToLive} />
        <Route path="/quizzone" component={ToLive} />
        <Route path="/percorso-risate" component={ToLive} />
        <Route path="/serata-completa" component={ToLive} />
        <Route path="/adult-only" component={ToLive} />
        <Route path="/sfida-ballo" component={ToLive} />
        <Route path="/parola-alle-spalle" component={ToLive} />
        <Route path="/karaoke-battle" component={ToLive} />
        <Route path="/freestyle-battle" component={ToLive} />
        <Route path="/saramusica" component={ToLive} />
        <Route path="/game/:slug" component={ToLive} />
        <Route path="/lobby" component={ToLive} />
        <Route path="/scoreboard" component={ToLive} />
        {/* La schermata permessi era finta (non chiedeva nulla): i permessi veri
            (microfono, movimento) li chiede il telefono entrando in /home/join. */}
        <Route path="/play/permissions">{() => { window.location.replace('/home/join'); return null; }}</Route>
        <Route path="/play" component={ToLive} />
        <Route path="/home-setup" component={HomeSetupPage} />
        <Route path="/home-lobby/:code" component={HomeLobbyPage} />
        <Route path="/join/:code" component={JoinPage} />
        <Route path="/home" component={HomeGame} />
        {/* NUOVA HOME (fondamenta, 2026-12-15): Jonny al centro + giochi in orbita.
            Costruita ACCANTO alla home attuale, non la sostituisce. ART: docs/ART-home-orbita.md */}
        <Route path="/home-orbita" component={HomeOrbita} />
        {/* SPORT ARENA (import dal repo "padel", 2026-12-16): hub dei 6 sport 3D.
            I giochi Three.js sono incapsulati as-is (iframe su /sport-arena/giochi/<id>/),
            three self-hostato offline, classifiche su /api/sport-arena/*. */}
        <Route path="/sport-arena" component={SportArena} />
        {/* VLG — Verso La Gloria (import dal repo "vlg", 2026-12-16): calcio 4v4 3D
            in modalità OSPITE offline (home + partita vs CPU). Motore e sim portati
            in src/pages/vlg/ (sim pura + Three.js), CSS circoscritto sotto .vlg-stage. */}
        <Route path="/vlg" component={Vlg} />
        <Route path="/host/:slug" component={GameHostPage} />
        <Route path="/karaoke-palco" component={KaraokePalcoTV} />
        {/* ANTEPRIMA tavolo 3D biliardo flagship (fisica+regole reali, moviola 360). */}
        <Route path="/biliardo-tavolo" component={BiliardoTavolo} />
        {/* Tavoli dal parco: lanciano il TAVOLO VERO del casinò (QR selfie+nome → seduto) */}
        <Route path="/tavolo/roulette" component={RouletteSolo} />
        <Route path="/tavolo/blackjack" component={BlackjackSolo} />
        <Route path="/tavolo/sette-mezzo" component={SetteMezzoSolo} />
        <Route path="/biliardo-viewer" component={BiliardoModelViewer} />
        {/* Nomi Cose Città: gioco ORIGINALE di Andrea, caricato as-is in
            public/nomicose/ (stanze via /api/ncc-pop/*). La bolla lo apre a
            pagina intera; qui non servono rotte SPA. */}
        <Route path="/home/join" component={HomeJoin} />
        <Route path="/gestione" component={GestioneHome} />
        <Route path="/gestione/burraco" component={GestioneBurraco} />
        <Route path="/gestione/casino" component={GestioneCasino} />
        {/* Il QR del monitor Lockdown (pagina mock) puntava a /gestione/lockdown/join,
            rotta mai registrata → link morto. Reindirizza al join reale della serata. */}
        <Route path="/gestione/lockdown/join">{() => { const casa = new URLSearchParams(window.location.search).get('casa') || ''; window.location.replace('/home/join' + (casa ? ('?s=' + encodeURIComponent(casa)) : '')); return null; }}</Route>
        <Route path="/gestione/lockdown" component={GestioneLockdown} />
        <Route path="/live-dashboard">{() => { window.location.replace('/admin/show'); return null; }}</Route>
        <Route path="/admin/live">{() => { window.location.replace('/admin/show'); return null; }}</Route>
        <Route path="/live-join" component={ToLive} />
        <Route path="/live-control" component={ToLive} />
        <Route path="/live-tv" component={ToLive} />
        <Route path="/live-presenter" component={LivePresenter} />
        <Route path="/presenter-live" component={ToLive} />
        <Route path="/presenter" component={ToLive} />
        <Route path="/admin">{() => { window.location.replace('/admin/dashboard'); return null; }}</Route>
        <Route path="/admin/show">{() => { window.location.replace('/home-setup?mode=live'); return null; }}</Route>
        <Route path="/admin/dashboard"><Guard route="/admin/dashboard"><AdminDashboard /></Guard></Route>
        <Route path="/admin/games"><Guard route="/admin/games"><AdminGames /></Guard></Route>
        <Route path="/admin/quizzes"><Guard route="/admin/quizzes"><AdminQuizzes /></Guard></Route>
        <Route path="/admin/media"><Guard route="/admin/media"><AdminMedia /></Guard></Route>
        <Route path="/admin/teams"><Guard route="/admin/teams"><AdminTeams /></Guard></Route>
        <Route path="/admin/tenants"><Guard route="/admin/tenants"><AdminTenants /></Guard></Route>
        <Route path="/admin/billing"><Guard route="/admin/billing"><AdminBilling /></Guard></Route>
        <Route path="/admin/users"><Guard route="/admin/users"><AdminUsers /></Guard></Route>
        <Route path="/admin/translations"><Guard route="/admin/translations"><AdminTranslations /></Guard></Route>
        <Route path="/admin/settings"><Guard route="/admin/settings"><AdminSettings /></Guard></Route>
        <Route path="/admin/system"><Guard route="/admin/system"><AdminSystem /></Guard></Route>
        <Route path="/admin/card-sets"><Guard route="/admin/card-sets"><AdminCardSets /></Guard></Route>
        <Route path="/admin/quiz-packs"><Guard route="/admin/quiz-packs"><AdminQuizPacks /></Guard></Route>
        <Route path="/admin/percorso-risate"><Guard route="/admin/percorso-risate"><AdminPercorsoRisate /></Guard></Route>
        <Route path="/admin/jonny-creator"><Guard route="/admin/jonny-creator"><JonnyCreator /></Guard></Route>
        <Route path="/admin/adult-only"><Guard route="/admin/adult-only"><AdminAdultOnly /></Guard></Route>
        <Route path="/admin/sfida-ballo"><Guard route="/admin/sfida-ballo"><AdminBallo /></Guard></Route>
        <Route path="/admin/parola-alle-spalle"><Guard route="/admin/parola-alle-spalle"><AdminWordBack /></Guard></Route>
        <Route path="/admin/events"><Guard route="/admin/events"><AdminEvents /></Guard></Route>
        <Route path="/admin/karaoke-battle"><Guard route="/admin/karaoke-battle"><AdminKaraoke /></Guard></Route>
        <Route path="/admin/freestyle-battle"><Guard route="/admin/freestyle-battle"><AdminFreestyle /></Guard></Route>
        <Route path="/admin/saramusica"><Guard route="/admin/saramusica"><AdminSaraMusica /></Guard></Route>
        <Route path="/admin/audio"><Guard route="/admin/audio"><AdminAudioSettings /></Guard></Route>
        <Route path="/admin/audit"><Guard route="/admin/audit"><AdminAudit /></Guard></Route>
        <Route path="/admin/jonny-poses"><Guard route="/admin/jonny-poses"><AdminJonnyPoses /></Guard></Route>
        <Route path="/admin/content-packs"><Guard route="/admin/content-packs"><AdminContentPacks /></Guard></Route>
        <Route path="/admin/giochi"><Guard route="/admin/giochi"><AdminGiochiHub /></Guard></Route>
        <Route path="/admin/giochi/:slug">{(p) => <Guard route="/admin/giochi"><AdminGameContent slug={p.slug} /></Guard>}</Route>
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthProvider>
          <PresenterModeProvider>
          <JonnyProvider>
            <AudioProvider>
            <AudioOrchestratorProvider>
            <TooltipProvider>
              <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                <Router />
                <BackToCockpit />
                <AudioUnlockFab />
              </WouterRouter>
              <Toaster />
            </TooltipProvider>
            </AudioOrchestratorProvider>
            </AudioProvider>
          </JonnyProvider>
          </PresenterModeProvider>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
