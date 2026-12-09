import React from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { ThemeProvider } from './app/providers/ThemeProvider';
import { AppProvider, useApp } from './app/providers/AppProvider';
import { CinematicBackground } from './components/background/CinematicBackground';
import { CustomCursor } from './components/ui/CustomCursor';
import { ToastStack } from './components/ui/ToastStack';
import { OfflineNotice } from './components/pwa/OfflineNotice';
import { BrandIntro } from './components/intro/BrandIntro';
import { Navbar } from './components/navigation/Navbar';
import { Footer } from './components/navigation/Footer';
import { SearchOverlay } from './components/navigation/SearchOverlay';
import { CartDrawer } from './components/navigation/CartDrawer';
import { BookDetailModal } from './components/book/BookDetailModal';
import { SampleReaderModal } from './components/book/SampleReaderModal';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { AboutPage, AccountDeletionPage, LegalPage } from './pages/AboutAndLegalPages';
import { AuthPage } from './pages/AuthPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-[var(--text)]">
          <div className="max-w-md border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center">
            <h1 className="font-editorial text-3xl font-semibold text-[var(--text-strong)]">
              Something Interrupted the Reading Room
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 bg-[var(--accent)] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
            >
              Reload Bookstore
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const {
    view,
    homepage,
    settings,
    activeDetailBook,
    detailOriginRect,
    closeBookDetail,
    sampleReaderBook,
    setSampleReaderBook,
  } = useApp();

  const isStandaloneLayout =
    view === 'signin' ||
    view === 'signup' ||
    view === 'forgot-password' ||
    view === 'invite' ||
    view === 'admin-login' ||
    view === 'admin';

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[var(--bg)] text-[var(--text)]">
      {!isStandaloneLayout && (
        <CinematicBackground
          showParticles={homepage?.showAmbientParticles ?? true}
          showFloatingMarks={homepage?.showFloatingMarks ?? true}
          showGrid={homepage?.showEditorialGrid ?? true}
          showPaperTexture={homepage?.showPaperTexture ?? true}
          ambientLightIntensity={homepage?.ambientLightIntensity ?? 1}
          particleDensity={homepage?.particleDensity ?? 'balanced'}
          performanceMode={homepage?.performanceMode ?? false}
        />
      )}

      <CustomCursor enabled={(settings?.enableCustomCursor ?? true) && view !== 'admin'} />

      {!isStandaloneLayout && <Navbar />}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          {view === 'home' && <HomePage />}
          {view === 'explore' && <ExplorePage />}
          {view === 'about' && <AboutPage />}
          {view === 'legal-privacy' && <LegalPage type="privacy" />}
          {view === 'legal-terms' && <LegalPage type="terms" />}
          {view === 'legal-refund' && <LegalPage type="refund" />}
          {view === 'account-deletion' && <AccountDeletionPage />}
          {view === 'checkout' && <CheckoutPage />}
          {view === 'account' && <AccountPage />}

          {view === 'signin' && <AuthPage mode="signin" />}
          {view === 'signup' && <AuthPage mode="signup" />}
          {view === 'forgot-password' && <AuthPage mode="forgot-password" />}
          {view === 'invite' && <AuthPage mode="invite" />}
          {view === 'admin-login' && <AuthPage mode="admin-login" />}
          {view === 'admin' && <AdminPage />}
        </motion.div>
      </AnimatePresence>

      {!isStandaloneLayout && <Footer />}

      {/* Global Overlays */}
      <SearchOverlay />
      <CartDrawer />
      {activeDetailBook && (
        <BookDetailModal
          book={activeDetailBook}
          originRect={detailOriginRect}
          onClose={closeBookDetail}
        />
      )}
      {sampleReaderBook && (
        <SampleReaderModal
          book={sampleReaderBook}
          onClose={() => setSampleReaderBook(null)}
        />
      )}
      <ToastStack />
      <OfflineNotice />
      <BrandIntro currentView={view} />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <AppProvider>
            <AppShell />
          </AppProvider>
        </ThemeProvider>
      </MotionConfig>
    </AppErrorBoundary>
  );
}
