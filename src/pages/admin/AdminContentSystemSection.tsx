import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  CreditCard,
  Download,
  FileSpreadsheet,
  HardDrive,
  History,
  Lock,
  Monitor,
  Moon,
  Paintbrush,
  RefreshCw,
  Save,
  Send,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest, getAuthToken, uploadFileWithProgress } from '../../services/api/client';
import { formatBytes } from '../../utils/currency';
import type {
  Announcement,
  AuditLogEntry,
  HomepageContent,
  MediaAsset,
  PublicUser,
  RazorpayConfigStatus,
  SiteSettings,
  StorageUsageReport,
  UserRole,
} from '../../types';

export function AdminContentSystemSection({
  section,
}: {
  section:
    | 'design'
    | 'announcements'
    | 'media'
    | 'razorpay'
    | 'settings'
    | 'storage'
    | 'staff'
    | 'audit'
    | 'reports';
}) {
  const { user, notify, refreshStorefront } = useApp();

  // Website Design Studio state
  const [designForm, setDesignForm] = useState<HomepageContent | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [designHistory, setDesignHistory] = useState<HomepageContent[]>([]);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');
  const [designBusy, setDesignBusy] = useState(false);

  // Razorpay state
  const [rzStatus, setRzStatus] = useState<RazorpayConfigStatus | null>(null);
  const [rzTesting, setRzTesting] = useState(false);
  const [confirmLiveModal, setConfirmLiveModal] = useState(false);

  // Settings state
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Storage & Media state
  const [storage, setStorage] = useState<StorageUsageReport | null>(null);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState<number | null>(null);

  // Announcements, Staff, Audit
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [staff, setStaff] = useState<PublicUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const loadSection = async () => {
    try {
      if (section === 'design') {
        const res = await apiRequest<{
          published: HomepageContent;
          draft: HomepageContent | null;
          history: HomepageContent[];
        }>('/api/admin/design');
        setDesignForm(res.draft || res.published);
        setHasDraft(Boolean(res.draft));
        setDesignHistory(res.history || []);
      } else if (section === 'razorpay') {
        const res = await apiRequest<{ status: RazorpayConfigStatus }>('/api/admin/razorpay/status');
        setRzStatus(res.status);
      } else if (section === 'settings') {
        const res = await apiRequest<{ settings: SiteSettings }>('/api/admin/settings');
        setSiteSettings(res.settings);
      } else if (section === 'storage') {
        const res = await apiRequest<StorageUsageReport>('/api/admin/storage');
        setStorage(res);
      } else if (section === 'media') {
        const res = await apiRequest<{ media: MediaAsset[] }>('/api/admin/media');
        setMedia(res.media);
      } else if (section === 'announcements') {
        const res = await apiRequest<{ announcements: Announcement[] }>('/api/admin/announcements');
        setAnnouncements(res.announcements);
      } else if (section === 'staff') {
        const res = await apiRequest<{ staff: PublicUser[] }>('/api/admin/staff');
        setStaff(res.staff);
      } else if (section === 'audit') {
        const res = await apiRequest<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs');
        setAuditLogs(res.logs);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load section.', 'error');
    }
  };

  useEffect(() => {
    void loadSection();
  }, [section]);

  /* ==================== WEBSITE DESIGN STUDIO ==================== */
  if (section === 'design') {
    if (!designForm) return <p className="text-sm text-[var(--muted)]">Loading Design Studio...</p>;

    const saveDraft = async () => {
      setDesignBusy(true);
      try {
        const res = await apiRequest<{ draft: HomepageContent; message: string }>(
          '/api/admin/design/draft',
          { method: 'PUT', body: designForm }
        );
        setDesignForm(res.draft);
        setHasDraft(true);
        notify(res.message, 'info');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save draft.', 'error');
      } finally {
        setDesignBusy(false);
      }
    };

    const publishLive = async () => {
      setDesignBusy(true);
      try {
        const res = await apiRequest<{
          homepage: HomepageContent;
          history: HomepageContent[];
          message: string;
        }>('/api/admin/design/publish', { method: 'POST', body: designForm });
        setDesignForm(res.homepage);
        setDesignHistory(res.history);
        setHasDraft(false);
        await refreshStorefront();
        notify(res.message, 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to publish design.', 'error');
      } finally {
        setDesignBusy(false);
      }
    };

    const restoreVersion = async (index: number) => {
      setDesignBusy(true);
      try {
        const res = await apiRequest<{ homepage: HomepageContent; history: HomepageContent[] }>(
          `/api/admin/design/restore/${index}`,
          { method: 'POST' }
        );
        setDesignForm(res.homepage);
        setDesignHistory(res.history);
        setHasDraft(false);
        await refreshStorefront();
        notify('Restored previous design version live across all visitors.', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Restore failed.', 'error');
      } finally {
        setDesignBusy(false);
      }
    };

    return (
      <div className="space-y-6">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-strong)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2.5">
            <Paintbrush size={17} className="text-[var(--accent)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--text-strong)]">
                Website Design Studio{' '}
                {hasDraft && (
                  <span className="ml-2 border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-800 uppercase dark:text-amber-300">
                    Unpublished Draft
                  </span>
                )}
              </p>
              <p className="text-[11px] text-[var(--muted)]">
                Edit hero, animated background, 3D bookshelf lighting, and footer. Publishing syncs
                instantly to all open devices via SSE.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={designBusy}
              onClick={saveDraft}
              className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-xs font-semibold uppercase hover:border-[var(--accent)]"
            >
              <Save size={13} /> Save Draft
            </button>
            <button
              type="button"
              disabled={designBusy}
              onClick={publishLive}
              className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
            >
              <Send size={13} /> Publish Live
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Controls Column */}
          <div className="space-y-5 lg:col-span-7">
            {/* Hero & Promo Banner */}
            <div className="space-y-3 border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="font-editorial text-lg font-semibold text-[var(--text-strong)]">
                Hero &amp; Announcement Banner
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase">Hero Label</label>
                  <input
                    type="text"
                    value={designForm.heroLabel}
                    onChange={(e) => setDesignForm({ ...designForm, heroLabel: e.target.value })}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase">Hero Heading</label>
                  <input
                    type="text"
                    value={designForm.heroHeading}
                    onChange={(e) => setDesignForm({ ...designForm, heroHeading: e.target.value })}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase">Hero Subtitle</label>
                <textarea
                  rows={2}
                  value={designForm.heroSubtitle}
                  onChange={(e) => setDesignForm({ ...designForm, heroSubtitle: e.target.value })}
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={designForm.promoBannerEnabled}
                    onChange={(e) =>
                      setDesignForm({ ...designForm, promoBannerEnabled: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  Enable Top Promo Banner
                </label>
              </div>
              {designForm.promoBannerEnabled && (
                <input
                  type="text"
                  value={designForm.promoBannerText}
                  onChange={(e) => setDesignForm({ ...designForm, promoBannerText: e.target.value })}
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
              )}
            </div>

            {/* Background & 3D Bookshelf Controls */}
            <div className="space-y-4 border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="font-editorial text-lg font-semibold text-[var(--text-strong)]">
                Animated Background &amp; 3D Bookshelf Physics
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex justify-between text-[11px] font-semibold uppercase">
                    <span>Ambient Light Intensity</span>
                    <span className="font-mono-tabular">{designForm.ambientLightIntensity.toFixed(2)}</span>
                  </label>
                  <input
                    type="range"
                    min={0.3}
                    max={1.5}
                    step={0.05}
                    value={designForm.ambientLightIntensity}
                    onChange={(e) =>
                      setDesignForm({ ...designForm, ambientLightIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase">
                    Particle Density
                  </label>
                  <select
                    value={designForm.particleDensity}
                    onChange={(e) =>
                      setDesignForm({
                        ...designForm,
                        particleDensity: e.target.value as 'low' | 'balanced' | 'rich',
                      })
                    }
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs"
                  >
                    <option value="low">Low (Subtle)</option>
                    <option value="balanced">Balanced (Recommended)</option>
                    <option value="rich">Rich Atmospheric</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-[11px] font-semibold uppercase">
                    <span>3D Shelf Height Scale</span>
                    <span className="font-mono-tabular">{designForm.shelfHeightScale.toFixed(2)}x</span>
                  </label>
                  <input
                    type="range"
                    min={0.85}
                    max={1.15}
                    step={0.02}
                    value={designForm.shelfHeightScale}
                    onChange={(e) =>
                      setDesignForm({ ...designForm, shelfHeightScale: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-[11px] font-semibold uppercase">
                    <span>3D Shadow Intensity</span>
                    <span className="font-mono-tabular">{designForm.shelfShadowIntensity.toFixed(2)}</span>
                  </label>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.05}
                    value={designForm.shelfShadowIntensity}
                    onChange={(e) =>
                      setDesignForm({ ...designForm, shelfShadowIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                {(
                  [
                    ['showAmbientParticles', 'Ambient Particles'],
                    ['showFloatingMarks', 'Editorial Marks (§ ¶ ✦)'],
                    ['showEditorialGrid', 'Architectural Grid'],
                    ['showPaperTexture', 'Paper Grain Texture'],
                    ['shelfSpotlightEnabled', 'Active Book Spotlight'],
                    ['performanceMode', 'Performance Mode'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(designForm[key])}
                      onChange={(e) => setDesignForm({ ...designForm, [key]: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {/* Footer & Copyright */}
            <div className="space-y-3 border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="font-editorial text-lg font-semibold text-[var(--text-strong)]">
                Footer &amp; Editorial Identity
              </h3>
              <input
                type="text"
                value={designForm.contactEmail}
                onChange={(e) => setDesignForm({ ...designForm, contactEmail: e.target.value })}
                placeholder="Contact email"
                className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={designForm.copyrightText}
                onChange={(e) => setDesignForm({ ...designForm, copyrightText: e.target.value })}
                placeholder="Copyright text"
                className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Live Preview & Version Restore Column */}
          <div className="space-y-5 lg:col-span-5">
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider uppercase">Live Preview</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`border p-1.5 ${previewDevice === 'desktop' ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--border)] text-[var(--muted)]'}`}
                  >
                    <Monitor size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`border p-1.5 ${previewDevice === 'mobile' ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--border)] text-[var(--muted)]'}`}
                  >
                    <Smartphone size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                    className="border border-[var(--border)] p-1.5 text-[var(--muted)]"
                  >
                    {previewTheme === 'light' ? <Sun size={13} /> : <Moon size={13} />}
                  </button>
                </div>
              </div>

              <div
                className={`mx-auto overflow-hidden border border-[var(--border-strong)] transition-all ${
                  previewDevice === 'mobile' ? 'max-w-[280px]' : 'w-full'
                }`}
                style={{
                  background:
                    previewTheme === 'dark'
                      ? 'linear-gradient(160deg, #161311 0%, #0E0C0B 100%)'
                      : 'linear-gradient(160deg, #FAF7F0 0%, #EFE8DC 100%)',
                  color: previewTheme === 'dark' ? '#F3ECE1' : '#1E1A17',
                }}
              >
                {designForm.promoBannerEnabled && (
                  <div className="bg-[#C43D30] px-3 py-1.5 text-center text-[10px] font-medium text-white">
                    {designForm.promoBannerText}
                  </div>
                )}
                <div className="p-5 text-center">
                  <p className="text-[9px] font-semibold tracking-[0.2em] uppercase opacity-65">
                    {designForm.heroLabel}
                  </p>
                  <h4 className="font-editorial mt-1.5 text-xl font-semibold">
                    {designForm.heroHeading}
                  </h4>
                  <p className="mt-1.5 text-[11px] opacity-75">{designForm.heroSubtitle}</p>
                  <div className="mt-5 flex items-end justify-center gap-1.5 border-b-4 border-amber-900/40 pb-2">
                    {[
                      { h: 72, c: '#25313D' },
                      { h: 80, c: '#7A2721' },
                      { h: 76, c: '#2D4A43' },
                      { h: 82, c: '#42362C' },
                      { h: 74, c: '#1E252D' },
                    ].map((b, i) => (
                      <div
                        key={i}
                        style={{
                          height: `${Math.round(b.h * designForm.shelfHeightScale)}px`,
                          backgroundColor: b.c,
                          boxShadow: `0 ${Math.round(8 * designForm.shelfShadowIntensity)}px 16px rgba(0,0,0,0.35)`,
                        }}
                        className="w-7 border border-white/15"
                      />
                    ))}
                  </div>
                  <p className="mt-3 text-[9px] opacity-60">{designForm.copyrightText}</p>
                </div>
              </div>
            </div>

            {/* Version History */}
            <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase">
                <History size={14} className="text-[var(--accent)]" />
                Version History ({designHistory.length})
              </div>
              {designHistory.length === 0 ? (
                <p className="mt-2 text-xs text-[var(--muted)]">
                  Publish changes to record restorable design snapshots.
                </p>
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {designHistory.map((snap, idx) => (
                    <div
                      key={`${snap.updatedAt}_${idx}`}
                      className="flex items-center justify-between border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-strong)]">{snap.heroHeading}</p>
                        <p className="font-mono-tabular text-[10px] text-[var(--muted)]">
                          {new Date(snap.updatedAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void restoreVersion(idx)}
                        className="border border-[var(--border-strong)] px-2.5 py-1 text-[10px] font-semibold uppercase hover:border-[var(--accent)]"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== RAZORPAY SETTINGS ==================== */
  if (section === 'razorpay') {
    if (!rzStatus) return <p className="text-sm text-[var(--muted)]">Loading Razorpay status...</p>;

    const webhookFullUrl = `${window.location.origin}${rzStatus.webhookEndpointPath}`;

    const updateRazorpay = async (payload: {
      enabled?: boolean;
      mode?: 'test' | 'live';
      confirmLiveMode?: boolean;
    }) => {
      try {
        const res = await apiRequest<{ status: RazorpayConfigStatus }>('/api/admin/razorpay/settings', {
          method: 'PUT',
          body: payload,
        });
        setRzStatus(res.status);
        setConfirmLiveModal(false);
        await refreshStorefront();
        notify('Razorpay gateway settings updated.', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to update Razorpay settings.', 'error');
      }
    };

    const runConnectionTest = async () => {
      setRzTesting(true);
      try {
        const res = await apiRequest<{ message: string; status: RazorpayConfigStatus }>(
          '/api/admin/razorpay/test',
          { method: 'POST' }
        );
        setRzStatus(res.status);
        notify(res.message, 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Razorpay test failed.', 'error');
        await loadSection();
      } finally {
        setRzTesting(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 border border-[var(--border-strong)] bg-[var(--surface)] p-6 lg:col-span-7">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--accent)] uppercase">
                  <CreditCard size={14} /> Razorpay INR Payment Gateway
                </span>
                <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--text-strong)]">
                  Gateway Status &amp; Mode Controls
                </h2>
              </div>
              <span
                className={`border px-2.5 py-1 text-[11px] font-semibold uppercase ${
                  rzStatus.mode === 'live'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                }`}
              >
                {rzStatus.mode === 'live' ? 'Live Mode (INR)' : 'Test Mode (INR)'}
              </span>
            </div>

            {/* Masked Credential Telemetry (Secrets NEVER exposed) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[10px] tracking-wider text-[var(--muted)] uppercase">Key ID (Masked)</p>
                <p className="font-mono-tabular mt-1 font-semibold text-[var(--text-strong)]">
                  {rzStatus.keyIdConfigured ? rzStatus.keyIdMasked : 'Not Set (Sandbox)'}
                </p>
              </div>
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[10px] tracking-wider text-[var(--muted)] uppercase">Key Secret</p>
                <p className="mt-1 font-semibold text-[var(--text-strong)]">
                  {rzStatus.keySecretConfigured ? 'Configured (Server Only)' : 'Missing in Secrets'}
                </p>
              </div>
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5">
                <p className="text-[10px] tracking-wider text-[var(--muted)] uppercase">Webhook Secret</p>
                <p className="mt-1 font-semibold text-[var(--text-strong)]">
                  {rzStatus.webhookSecretConfigured ? 'Configured (Server Only)' : 'Missing in Secrets'}
                </p>
              </div>
            </div>

            {/* Mode & Enable Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4 border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
              <div>
                <p className="text-xs font-semibold text-[var(--text-strong)]">Gateway Availability</p>
                <p className="text-[11px] text-[var(--muted)]">
                  Temporarily disable checkout or switch between Test Mode and verified Live Mode.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void updateRazorpay({ enabled: !rzStatus.enabled })}
                  className="border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold uppercase"
                >
                  {rzStatus.enabled ? 'Disable Gateway' : 'Enable Gateway'}
                </button>
                {rzStatus.mode === 'live' ? (
                  <button
                    type="button"
                    onClick={() => void updateRazorpay({ mode: 'test' })}
                    className="border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-800 uppercase dark:text-amber-300"
                  >
                    Switch to Test Mode
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmLiveModal(true)}
                    className="bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white uppercase"
                  >
                    Enable Live Mode
                  </button>
                )}
              </div>
            </div>

            {/* Webhook Endpoint URL */}
            <div className="border border-[var(--border)] bg-[var(--bg)] p-4 text-xs">
              <p className="font-semibold text-[var(--text-strong)]">Razorpay Webhook Endpoint</p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                Register this URL in Razorpay Dashboard → Webhooks for <code>payment.captured</code>,{' '}
                <code>payment.failed</code>, <code>order.paid</code>, and <code>refund.processed</code>.
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={webhookFullUrl}
                  className="font-mono-tabular flex-1 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(webhookFullUrl);
                    notify('Webhook URL copied.', 'success');
                  }}
                  className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 font-semibold uppercase"
                >
                  <Clipboard size={12} /> Copy
                </button>
              </div>
            </div>

            {/* Test Configuration Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={rzTesting}
                onClick={runConnectionTest}
                className="inline-flex items-center gap-2 bg-[var(--text-strong)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase hover:bg-[var(--accent)] disabled:opacity-50"
              >
                <RefreshCw size={13} className={rzTesting ? 'animate-spin' : ''} />
                {rzTesting ? 'Testing Razorpay...' : 'Test Configuration'}
              </button>
              {rzStatus.lastTestMessage && (
                <p className="flex-1 text-xs text-[var(--muted)]">{rzStatus.lastTestMessage}</p>
              )}
            </div>
          </div>

          {/* Live Checklist Column */}
          <div className="space-y-4 border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-5">
            <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
              Live Production Checklist
            </h3>
            <div className="space-y-2.5">
              {rzStatus.checklist.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2.5 border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                >
                  {item.completed ? (
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="font-semibold text-[var(--text-strong)]">{item.label}</p>
                    <p className="text-[11px] text-[var(--muted)]">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5 text-[11px] leading-relaxed text-[var(--muted)]">
              <p className="flex items-center gap-1.5 font-semibold text-[var(--text-strong)]">
                <Lock size={12} /> Security Architecture
              </p>
              <p className="mt-1">
                Configure <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, and{' '}
                <code>RAZORPAY_WEBHOOK_SECRET</code> in your server environment / Secrets panel.
                Secrets are never saved in Firestore, never rendered in this UI, and never sent to browsers.
              </p>
            </div>
          </div>
        </div>

        {/* Explicit Live Mode Confirmation Modal */}
        {confirmLiveModal && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
            <div className="max-w-md border border-[var(--border-strong)] bg-[var(--surface)] p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)] uppercase">
                <AlertTriangle size={15} /> Confirm Razorpay Live Mode
              </div>
              <h3 className="font-editorial mt-2 text-2xl font-semibold text-[var(--text-strong)]">
                Switch to Real INR Payments?
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                Enabling Live Mode requires live <code>rzp_live_*</code> credentials, Key Secret,
                and Webhook Secret in server environment variables. Real Indian Rupee charges will
                be processed.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLiveModal(false)}
                  className="border border-[var(--border-strong)] px-4 py-2 text-xs font-semibold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void updateRazorpay({ mode: 'live', confirmLiveMode: true })}
                  className="bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white uppercase"
                >
                  Confirm Live Mode
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ==================== STORAGE USAGE MONITOR ==================== */
  if (section === 'storage') {
    if (!storage) return <p className="text-sm text-[var(--muted)]">Loading Storage Monitor...</p>;

    return (
      <div className="space-y-6">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <HardDrive size={20} className="text-[var(--accent)]" />
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                  Ebook &amp; Asset Storage Monitor
                </h2>
                <p className="font-mono-tabular text-xs text-[var(--muted)]">
                  {formatBytes(storage.totalBytes)} used of {formatBytes(storage.quotaBytes)} (
                  {storage.usagePercent}%)
                </p>
              </div>
            </div>
            <span
              className={`border px-3 py-1 text-xs font-semibold uppercase ${
                storage.warningThresholdReached
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              Storage: {storage.providerStatus}
            </span>
          </div>

          <div className="mt-4 h-3 w-full bg-[var(--border)]">
            <div
              className={`h-full transition-all ${
                storage.warningThresholdReached ? 'bg-amber-500' : 'bg-[var(--accent)]'
              }`}
              style={{ width: `${Math.min(100, Math.max(2, storage.usagePercent))}%` }}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            {(
              [
                ['Protected Ebooks', storage.counts.ebooks, storage.breakdownBytes.ebooks],
                ['Book Covers', storage.counts.covers, storage.breakdownBytes.covers],
                ['Book Spines', storage.counts.spines, storage.breakdownBytes.spines],
                ['Sample PDFs', storage.counts.samples, storage.breakdownBytes.samples],
                ['Previews', storage.counts.previews, storage.breakdownBytes.previews],
                ['Other Assets', storage.counts.other, storage.breakdownBytes.other],
              ] as const
            ).map(([label, count, bytes]) => (
              <div key={label} className="border border-[var(--border)] bg-[var(--bg)] p-3">
                <p className="text-[10px] tracking-wider text-[var(--muted)] uppercase">{label}</p>
                <p className="font-mono-tabular mt-1 text-lg font-semibold text-[var(--text-strong)]">
                  {count}
                </p>
                <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                  {formatBytes(bytes)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {storage.recentFailures.length > 0 && (
          <div className="border border-amber-500/40 bg-amber-500/10 p-5 text-xs">
            <p className="font-semibold text-amber-900 dark:text-amber-300">
              Recent Rejected / Failed Uploads ({storage.recentFailures.length})
            </p>
            <div className="mt-2 space-y-1.5">
              {storage.recentFailures.map((f) => (
                <p key={f.id} className="text-[var(--muted)]">
                  <strong>{f.fileName}</strong>: {f.reason} (
                  {new Date(f.createdAt).toLocaleString('en-IN')})
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ==================== MEMBERSHIP & SITE SETTINGS ==================== */
  if (section === 'settings') {
    if (!siteSettings) return <p className="text-sm text-[var(--muted)]">Loading Settings...</p>;

    const handleSaveSettings = async (e: React.FormEvent) => {
      e.preventDefault();
      setSavingSettings(true);
      try {
        const res = await apiRequest<{ settings: SiteSettings }>('/api/admin/settings', {
          method: 'PUT',
          body: siteSettings,
        });
        setSiteSettings(res.settings);
        await refreshStorefront();
        notify('Membership & Site Settings saved and synced live.', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
      } finally {
        setSavingSettings(false);
      }
    };

    return (
      <form onSubmit={handleSaveSettings} className="max-w-3xl space-y-6">
        <div className="space-y-4 border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
            Membership Control Policy
          </h2>
          <div className="space-y-3 text-xs">
            {(
              [
                ['requireApproval', 'Require administrator approval for new reader registrations'],
                ['registrationsOpen', 'Allow public reader registration requests'],
                ['allowInvitations', 'Allow administrators to create invited members with setup links'],
                ['requireEmailVerification', 'Require email verification before membership activation'],
                ['adminCreatedRequiresVerification', 'Require email verification on admin-created members'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(siteSettings.membership[key])}
                  onChange={(e) =>
                    setSiteSettings({
                      ...siteSettings,
                      membership: { ...siteSettings.membership, [key]: e.target.checked },
                    })
                  }
                  className="accent-[var(--accent)]"
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-4 border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
            Storefront Identity &amp; Preferences
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase">Store Name</label>
              <input
                type="text"
                value={siteSettings.storeName}
                onChange={(e) => setSiteSettings({ ...siteSettings, storeName: e.target.value })}
                className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase">Default Theme</label>
              <select
                value={siteSettings.defaultTheme}
                onChange={(e) =>
                  setSiteSettings({
                    ...siteSettings,
                    defaultTheme: e.target.value as 'system' | 'light' | 'dark',
                  })
                }
                className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                <option value="system">System Preference</option>
                <option value="light">Warm Ivory Light</option>
                <option value="dark">Obsidian Dark</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-6 text-xs">
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={siteSettings.enableCustomCursor}
                onChange={(e) =>
                  setSiteSettings({ ...siteSettings, enableCustomCursor: e.target.checked })
                }
                className="accent-[var(--accent)]"
              />
              Editorial Custom Cursor
            </label>
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={siteSettings.enableReviews}
                onChange={(e) =>
                  setSiteSettings({ ...siteSettings, enableReviews: e.target.checked })
                }
                className="accent-[var(--accent)]"
              />
              Allow Verified Reader Reviews
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="inline-flex items-center gap-2 bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-white uppercase disabled:opacity-50"
        >
          <Save size={14} />
          {savingSettings ? 'Saving...' : 'Save Settings & Sync Live'}
        </button>
      </form>
    );
  }

  /* ==================== ANNOUNCEMENTS ==================== */
  if (section === 'announcements') {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiRequest('/api/admin/announcements', {
              method: 'POST',
              body: { title: annTitle, message: annMsg, active: true, priority: 'highlight' },
            });
            setAnnTitle('');
            setAnnMsg('');
            notify('Announcement published live.', 'success');
            await Promise.all([loadSection(), refreshStorefront()]);
          }}
          className="space-y-3 border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-5"
        >
          <h2 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
            Publish Announcement
          </h2>
          <input
            type="text"
            required
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder="Announcement title"
            className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <textarea
            required
            rows={3}
            value={annMsg}
            onChange={(e) => setAnnMsg(e.target.value)}
            placeholder="Message to readers..."
            className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full bg-[var(--accent)] py-2.5 text-xs font-semibold tracking-wider text-white uppercase"
          >
            Publish Live
          </button>
        </form>

        <div className="space-y-3 lg:col-span-7">
          {announcements.map((a) => (
            <div
              key={a.id}
              className="flex items-start justify-between border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
            >
              <div>
                <p className="font-semibold text-[var(--text-strong)]">{a.title}</p>
                <p className="mt-1 text-[var(--muted)]">{a.message}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
                  await Promise.all([loadSection(), refreshStorefront()]);
                }}
                className="text-[var(--muted)] hover:text-[var(--accent)]"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ==================== MEDIA LIBRARY ==================== */
  if (section === 'media') {
    const uploadAsset = async (file: File) => {
      const fd = new FormData();
      fd.append('category', file.name.endsWith('.pdf') || file.name.endsWith('.epub') ? 'ebook' : 'cover');
      fd.append('file', file);
      setUploadingMedia(0);
      try {
        const { promise } = uploadFileWithProgress('/api/admin/upload', fd, (p) =>
          setUploadingMedia(p.percent)
        );
        await promise;
        notify(`Uploaded "${file.name}".`, 'success');
        await loadSection();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Upload failed.', 'error');
      } finally {
        setUploadingMedia(null);
      }
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--muted)]">
            {media.length} stored assets across public &amp; protected buckets.
          </p>
          <label className="inline-flex cursor-pointer items-center gap-1.5 bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white uppercase">
            <Upload size={13} />
            {uploadingMedia !== null ? `Uploading ${uploadingMedia}%` : 'Upload Asset'}
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf,.epub"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadAsset(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="overflow-x-auto border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[10px] text-[var(--muted)] uppercase">
              <tr>
                <th className="px-4 py-3">File</th>
                <th className="px-4 py-3">Visibility</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">SHA-256</th>
                <th className="px-4 py-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {media.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[var(--text-strong)]">{m.originalName}</p>
                    <p className="font-mono-tabular text-[10px] text-[var(--muted)]">{m.storagePath}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="border border-[var(--border-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                      {m.visibility} · {m.category}
                    </span>
                  </td>
                  <td className="font-mono-tabular px-4 py-3">{formatBytes(m.sizeBytes)}</td>
                  <td className="font-mono-tabular px-4 py-3 text-[10px] text-[var(--muted)]">
                    {m.checksum ? `${m.checksum.slice(0, 14)}…` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiRequest(`/api/admin/media/${m.id}`, { method: 'DELETE' });
                          await loadSection();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Cannot delete file.', 'error');
                        }
                      }}
                      className="text-[var(--muted)] hover:text-[var(--accent)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* ==================== STAFF & ROLES ==================== */
  if (section === 'staff') {
    const canAssign = user?.role === 'owner';
    return (
      <div className="overflow-x-auto border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[10px] text-[var(--muted)] uppercase">
            <tr>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Current Role</th>
              <th className="px-4 py-3 text-right">Role Assignment (Owner Only)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {staff.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[var(--text-strong)]">{u.name}</p>
                  <p className="font-mono-tabular text-[11px] text-[var(--muted)]">{u.email}</p>
                </td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1 border border-[var(--border-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                    <Shield size={11} /> {u.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {u.role === 'owner' ? (
                    <span className="text-[11px] text-[var(--muted)]">Protected Owner</span>
                  ) : (
                    <select
                      disabled={!canAssign}
                      value={u.role}
                      onChange={async (e) => {
                        try {
                          await apiRequest(`/api/admin/staff/${u.id}/role`, {
                            method: 'PATCH',
                            body: { role: e.target.value as UserRole },
                          });
                          notify(`Updated role for ${u.email}.`, 'success');
                          await loadSection();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Role update failed.', 'error');
                        }
                      }}
                      className="border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1 text-xs disabled:opacity-50"
                    >
                      <option value="customer">Customer</option>
                      <option value="support">Support</option>
                      <option value="editor">Editor</option>
                      <option value="admin">Admin</option>
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  /* ==================== AUDIT LOGS ==================== */
  if (section === 'audit') {
    return (
      <div className="space-y-2 border border-[var(--border)] bg-[var(--surface)] p-5 text-xs">
        {auditLogs.length === 0 ? (
          <p className="py-8 text-center text-[var(--muted)]">No audit events yet.</p>
        ) : (
          auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] py-2.5"
            >
              <div>
                <span className="font-mono-tabular mr-2 border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                  {log.action}
                </span>
                <span className="text-[var(--text-strong)]">{log.summary}</span>
                <span className="ml-2 text-[11px] text-[var(--muted)]">by {log.actorEmail}</span>
              </div>
              <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                {new Date(log.createdAt).toLocaleString('en-IN')}
              </span>
            </div>
          ))
        )}
      </div>
    );
  }

  /* ==================== INR CSV REPORTS ==================== */
  const downloadCsv = async (type: 'sales' | 'orders' | 'customers' | 'books') => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/admin/reports/export?type=${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to export CSV report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vinoth-books-${type}-inr-report.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`Exported ${type} INR CSV report.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {(
        [
          ['sales', 'INR Sales & Razorpay Settlement CSV', 'All captured payments with Razorpay IDs, INR amount, and paise'],
          ['orders', 'Orders Ledger CSV', 'Complete order numbers, customer emails, coupons, and fulfilment status'],
          ['customers', 'Members & Membership Standing CSV', 'Registered and invited readers, approval status, and roles'],
          ['books', 'Catalog & INR Pricing CSV', 'All editions, INR prices, publication status, and sales counts'],
        ] as const
      ).map(([type, title, desc]) => (
        <div
          key={type}
          className="flex flex-col justify-between border border-[var(--border)] bg-[var(--surface)] p-6"
        >
          <div>
            <FileSpreadsheet size={20} className="text-[var(--accent)]" />
            <h3 className="font-editorial mt-3 text-xl font-semibold text-[var(--text-strong)]">
              {title}
            </h3>
            <p className="mt-1 text-xs text-[var(--muted)]">{desc}</p>
          </div>
          <button
            type="button"
            onClick={() => void downloadCsv(type)}
            className="mt-5 inline-flex items-center justify-center gap-2 border border-[var(--border-strong)] bg-[var(--bg)] py-2.5 text-xs font-semibold tracking-wider uppercase hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <Download size={14} /> Download CSV
          </button>
        </div>
      ))}
    </div>
  );
}
