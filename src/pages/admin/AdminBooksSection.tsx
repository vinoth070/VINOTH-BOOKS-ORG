import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckSquare,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest, uploadFileWithProgress, type UploadProgressInfo } from '../../services/api/client';
import {
  BookCoverArtwork as BookCoverArt,
  BookSpineArtwork as BookSpineArt,
} from '../../components/book/BookArtwork';
import { formatBytes, formatINR } from '../../utils/currency';
import type { AuthorProfile, Book, Category, CoverStylePreset, MediaAsset } from '../../types';

const COVER_PRESETS: Array<{ value: CoverStylePreset; label: string }> = [
  { value: 'editorial-navy', label: 'Editorial Navy' },
  { value: 'geometric-crimson', label: 'Geometric Crimson' },
  { value: 'botanical-slate', label: 'Botanical Slate' },
  { value: 'minimal-ochre', label: 'Minimal Ochre' },
  { value: 'monolith-ink', label: 'Monolith Ink' },
  { value: 'linen-sage', label: 'Linen Sage' },
  { value: 'archway', label: 'Archway' },
  { value: 'lighthouse', label: 'Lighthouse' },
];

type UploadFieldKey = 'cover' | 'spine' | 'sample' | 'ebook';

interface UploadTaskState {
  status: 'idle' | 'uploading' | 'done' | 'error';
  progress: UploadProgressInfo | null;
  error?: string;
  lastFile?: File;
}

const EMPTY_BOOK_FORM = {
  title: '',
  subtitle: '',
  author: '',
  categoryId: '',
  tags: '',
  description: '',
  fullDescription: '',
  sampleExcerpt: '',
  price: 299,
  discountPrice: '',
  publicationDate: new Date().toISOString().slice(0, 10),
  pages: 220,
  language: 'English',
  isbn: '',
  coverUrl: '',
  spineUrl: '',
  coverStyle: 'editorial-navy' as CoverStylePreset,
  spineColor: '#25313D',
  spineTextColor: '#F5EFE6',
  spineAccentColor: '#D4AE6A',
  editionLabel: 'FIRST DIGITAL EDITION',
  sampleFileUrl: '',
  ebookFileReference: '',
  ebookFileName: '',
  ebookFileSize: 0,
  ebookChecksum: '',
  fileFormat: 'PDF' as 'PDF' | 'EPUB',
  featured: false,
  published: true,
  available: true,
  seoTitle: '',
  seoDescription: '',
};

export function AdminBooksSection({
  mode,
  createTrigger,
}: {
  mode: 'books' | 'categories';
  createTrigger: number;
}) {
  const { notify, refreshStorefront } = useApp();

  const [books, setBooks] = useState<Book[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [authors, setAuthors] = useState<AuthorProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_BOOK_FORM);
  const [saving, setSaving] = useState(false);

  // Per-field XHR upload state & abort handles
  const [uploads, setUploads] = useState<Record<UploadFieldKey, UploadTaskState>>({
    cover: { status: 'idle', progress: null },
    spine: { status: 'idle', progress: null },
    sample: { status: 'idle', progress: null },
    ebook: { status: 'idle', progress: null },
  });
  const abortRefs = useRef<Partial<Record<UploadFieldKey, () => void>>>({});

  // Category & Author creation
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newAuthorName, setNewAuthorName] = useState('');
  const [newAuthorBio, setNewAuthorBio] = useState('');
  const [newAuthorLoc, setNewAuthorLoc] = useState('Chennai, India');

  const loadData = async () => {
    setLoading(true);
    try {
      const [bRes, cRes, aRes] = await Promise.all([
        apiRequest<{ books: Book[] }>('/api/admin/books'),
        apiRequest<{ categories: Category[] }>('/api/admin/categories'),
        apiRequest<{ authors: AuthorProfile[] }>('/api/admin/authors'),
      ]);
      setBooks(bRes.books);
      setCategories(cRes.categories);
      setAuthors(aRes.authors);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load catalog.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (createTrigger > 0 && mode === 'books') {
      openCreateModal();
    }
  }, [createTrigger, mode]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_BOOK_FORM,
      categoryId: categories[0]?.id || '',
    });
    setUploads({
      cover: { status: 'idle', progress: null },
      spine: { status: 'idle', progress: null },
      sample: { status: 'idle', progress: null },
      ebook: { status: 'idle', progress: null },
    });
    setEditorOpen(true);
  };

  const openEditModal = (book: Book) => {
    setEditingId(book.id);
    setForm({
      title: book.title,
      subtitle: book.subtitle || '',
      author: book.author,
      categoryId: book.categoryId,
      tags: book.tags.join(', '),
      description: book.description,
      fullDescription: book.fullDescription,
      sampleExcerpt: book.sampleExcerpt,
      price: book.price,
      discountPrice: book.discountPrice !== undefined ? String(book.discountPrice) : '',
      publicationDate: book.publicationDate || new Date().toISOString().slice(0, 10),
      pages: book.pages,
      language: book.language || 'English',
      isbn: book.isbn || '',
      coverUrl: book.coverUrl || '',
      spineUrl: book.spineUrl || '',
      coverStyle: book.coverStyle || 'editorial-navy',
      spineColor: book.spineColor || '#25313D',
      spineTextColor: book.spineTextColor || '#F5EFE6',
      spineAccentColor: book.spineAccentColor || '#D4AE6A',
      editionLabel: book.editionLabel || 'FIRST DIGITAL EDITION',
      sampleFileUrl: book.sampleFileUrl || '',
      ebookFileReference: book.ebookFileReference || '',
      ebookFileName: book.ebookFileName || '',
      ebookFileSize: book.ebookFileSize || 0,
      ebookChecksum: book.ebookChecksum || '',
      fileFormat: book.fileFormat || 'PDF',
      featured: book.featured,
      published: book.published,
      available: book.available,
      seoTitle: book.seoTitle || '',
      seoDescription: book.seoDescription || '',
    });
    setUploads({
      cover: { status: 'idle', progress: null },
      spine: { status: 'idle', progress: null },
      sample: { status: 'idle', progress: null },
      ebook: { status: 'idle', progress: null },
    });
    setEditorOpen(true);
  };

  const handleFileUpload = async (field: UploadFieldKey, file: File) => {
    const targetBookId = editingId;
    const fd = new FormData();
    fd.append('category', field);
    fd.append('originalName', file.name);
    fd.append('file', file);

    setUploads((prev) => ({
      ...prev,
      [field]: { status: 'uploading', progress: { loaded: 0, total: file.size, percent: 0 }, lastFile: file },
    }));

    const { promise, abort } = uploadFileWithProgress<{ asset: MediaAsset; reference: string }>(
      '/api/admin/upload',
      fd,
      (info) => {
        setUploads((prev) => ({
          ...prev,
          [field]: { ...prev[field], status: 'uploading', progress: info },
        }));
      }
    );
    abortRefs.current[field] = abort;

    try {
      const res = await promise;
      if (field === 'cover') {
        const permanentCoverUrl = (res.reference || '').trim();
        if (!permanentCoverUrl || /^(blob:|data:|javascript:)/i.test(permanentCoverUrl)) {
          throw new Error('Cover upload did not return a permanent public URL.');
        }

        if (targetBookId) {
          const syncRes = await apiRequest<{ book: Book }>(
            `/api/admin/books/${targetBookId}/cover`,
            {
              method: 'PATCH',
              body: { coverUrl: permanentCoverUrl },
            }
          );
          const syncedCoverUrl = syncRes.book.coverUrl || permanentCoverUrl;
          setForm((f) => ({ ...f, coverUrl: syncedCoverUrl }));
          setBooks((prev) => prev.map((b) => (b.id === syncRes.book.id ? syncRes.book : b)));
          setUploads((prev) => ({
            ...prev,
            cover: {
              status: 'done',
              progress: { loaded: file.size, total: file.size, percent: 100 },
              lastFile: file,
            },
          }));
          await Promise.all([loadData(), refreshStorefront()]);
          notify(`Cover updated and published live for "${syncRes.book.title}".`, 'success');
        } else {
          setForm((f) => ({ ...f, coverUrl: permanentCoverUrl }));
          setUploads((prev) => ({
            ...prev,
            cover: {
              status: 'done',
              progress: { loaded: file.size, total: file.size, percent: 100 },
              lastFile: file,
            },
          }));
          notify(`Uploaded cover "${file.name}". Click "Create Edition" to publish this book.`, 'success');
        }
        return;
      }

      setUploads((prev) => ({
        ...prev,
        [field]: { status: 'done', progress: { loaded: file.size, total: file.size, percent: 100 }, lastFile: file },
      }));
      if (field === 'spine') {
        setForm((f) => ({ ...f, spineUrl: res.reference }));
      } else if (field === 'sample') {
        setForm((f) => ({ ...f, sampleFileUrl: res.reference }));
      } else if (field === 'ebook') {
        const isEpub = file.name.toLowerCase().endsWith('.epub');
        setForm((f) => ({
          ...f,
          ebookFileReference: res.reference,
          ebookFileName: res.asset.originalName,
          ebookFileSize: res.asset.sizeBytes,
          ebookChecksum: res.asset.checksum || '',
          fileFormat: isEpub ? 'EPUB' : 'PDF',
        }));
      }
      notify(`Uploaded ${field} asset "${file.name}".`, 'success');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Upload failed.';
      setUploads((prev) => ({
        ...prev,
        [field]: {
          status: 'error',
          progress: null,
          error: errorMessage,
          lastFile: file,
        },
      }));
      if (field === 'cover') {
        notify(`Cover update failed: ${errorMessage}`, 'error');
      }
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploads.cover.status === 'uploading') {
      notify('Please wait for the cover image upload to complete before saving.', 'info');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: Number(form.price),
        discountPrice: form.discountPrice !== '' ? Number(form.discountPrice) : undefined,
        pages: Number(form.pages) || 180,
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };
      if (editingId) {
        await apiRequest(`/api/admin/books/${editingId}`, { method: 'PUT', body: payload });
        notify(`Updated "${form.title}". Storefront synced live.`, 'success');
      } else {
        await apiRequest('/api/admin/books', { method: 'POST', body: payload });
        notify(`Created "${form.title}". Storefront synced live.`, 'success');
      }
      setEditorOpen(false);
      await Promise.all([loadData(), refreshStorefront()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save book.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await apiRequest(`/api/admin/books/${id}/duplicate`, { method: 'POST' });
      notify('Book duplicated as draft.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to duplicate book.', 'error');
    }
  };

  const handleDelete = async (book: Book) => {
    try {
      await apiRequest(`/api/admin/books/${book.id}`, { method: 'DELETE' });
      notify(`Removed "${book.title}".`, 'info');
      await Promise.all([loadData(), refreshStorefront()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete book.', 'error');
    }
  };

  const handleBulkAction = async (action: 'publish' | 'unpublish' | 'archive' | 'delete') => {
    if (selectedIds.length === 0) return;
    try {
      await apiRequest('/api/admin/books/bulk', {
        method: 'POST',
        body: { bookIds: selectedIds, action },
      });
      notify(`Applied "${action}" to ${selectedIds.length} edition(s).`, 'success');
      setSelectedIds([]);
      await Promise.all([loadData(), refreshStorefront()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk action failed.', 'error');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: { name: newCatName.trim(), description: newCatDesc.trim(), featured: true },
      });
      setNewCatName('');
      setNewCatDesc('');
      notify('Category created.', 'success');
      await Promise.all([loadData(), refreshStorefront()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create category.', 'error');
    }
  };

  const handleCreateAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAuthorName.trim()) return;
    try {
      await apiRequest('/api/admin/authors', {
        method: 'POST',
        body: { name: newAuthorName.trim(), bio: newAuthorBio.trim(), location: newAuthorLoc.trim() },
      });
      setNewAuthorName('');
      setNewAuthorBio('');
      notify('Author profile added.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create author.', 'error');
    }
  };

  if (mode === 'categories') {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Categories */}
        <section className="border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
            Book Categories ({categories.length})
          </h2>
          <form onSubmit={handleCreateCategory} className="mt-4 space-y-3 border-b border-[var(--border)] pb-5">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category name (e.g. Literary Essays)"
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              placeholder="Short curatorial description"
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="bg-[var(--accent)] px-4 py-2 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
            >
              Add Category
            </button>
          </form>
          <div className="mt-4 space-y-2.5">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--text-strong)]">{cat.name}</p>
                  <p className="text-[var(--muted)]">{cat.description}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
                    await Promise.all([loadData(), refreshStorefront()]);
                  }}
                  className="text-[var(--muted)] hover:text-[var(--accent)]"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Authors */}
        <section className="border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
            Publishing House Authors ({authors.length})
          </h2>
          <form onSubmit={handleCreateAuthor} className="mt-4 space-y-3 border-b border-[var(--border)] pb-5">
            <input
              type="text"
              required
              value={newAuthorName}
              onChange={(e) => setNewAuthorName(e.target.value)}
              placeholder="Author full name"
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={newAuthorLoc}
              onChange={(e) => setNewAuthorLoc(e.target.value)}
              placeholder="City, Country"
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={newAuthorBio}
              onChange={(e) => setNewAuthorBio(e.target.value)}
              placeholder="Short author biography"
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="bg-[var(--accent)] px-4 py-2 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
            >
              Add Author
            </button>
          </form>
          <div className="mt-4 space-y-2.5">
            {authors.map((a) => (
              <div
                key={a.id}
                className="flex items-start justify-between border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--text-strong)]">{a.name}</p>
                  <p className="text-[var(--muted)]">{a.location}</p>
                  {a.bio && <p className="mt-1 text-[var(--muted)]">{a.bio}</p>}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/authors/${a.id}`, { method: 'DELETE' });
                    await loadData();
                  }}
                  className="text-[var(--muted)] hover:text-[var(--accent)]"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const filteredBooks = books.filter((b) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.title.toLowerCase().includes(q) ||
      b.author.toLowerCase().includes(q) ||
      (b.categoryName || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (statusFilter === 'published') return b.published && !b.archived;
    if (statusFilter === 'draft') return !b.published && !b.archived;
    if (statusFilter === 'archived') return Boolean(b.archived);
    return true;
  });

  const editingBook = editingId ? books.find((b) => b.id === editingId) : undefined;
  const previewBook: Book = {
    id: editingId || 'preview',
    slug: 'preview',
    title: form.title || 'Untitled Edition',
    subtitle: form.subtitle,
    author: form.author || 'VINOTH BOOKS Author',
    categoryId: form.categoryId,
    categoryName: categories.find((c) => c.id === form.categoryId)?.name || 'Edition',
    tags: [],
    description: form.description,
    fullDescription: form.fullDescription,
    sampleExcerpt: form.sampleExcerpt,
    price: Number(form.price) || 0,
    discountPrice: form.discountPrice ? Number(form.discountPrice) : undefined,
    currency: 'INR',
    publicationDate: form.publicationDate,
    pages: Number(form.pages) || 200,
    language: form.language,
    coverUrl: form.coverUrl,
    spineUrl: form.spineUrl,
    coverStyle: form.coverStyle,
    spineColor: form.spineColor,
    spineTextColor: form.spineTextColor,
    spineAccentColor: form.spineAccentColor,
    editionLabel: form.editionLabel,
    fileFormat: form.fileFormat,
    featured: form.featured,
    published: form.published,
    available: form.available,
    salesCount: 0,
    createdAt: editingBook?.createdAt || '',
    updatedAt: editingBook?.updatedAt || '',
  };

  const renderUploadBox = (
    field: UploadFieldKey,
    label: string,
    accept: string,
    currentLabel: string,
    helper: string
  ) => {
    const st = uploads[field];
    return (
      <div className="border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--text-strong)]">{label}</span>
          <label className="inline-flex cursor-pointer items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold uppercase hover:border-[var(--accent)]">
            <Upload size={12} />
            Choose File
            <input
              type="file"
              accept={accept}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileUpload(field, file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <p className="mt-1 text-[11px] text-[var(--muted)]">{helper}</p>
        {currentLabel && (
          <p className="font-mono-tabular mt-1.5 truncate text-[11px] text-emerald-700 dark:text-emerald-300">
            Active: {currentLabel}
          </p>
        )}
        {st.status === 'uploading' && st.progress && (
          <div className="mt-2 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono-tabular">
                {st.progress.percent}% · {formatBytes(st.progress.loaded)} / {formatBytes(st.progress.total)}
              </span>
              <button
                type="button"
                onClick={() => abortRefs.current[field]?.()}
                className="text-[var(--accent)] underline"
              >
                Cancel
              </button>
            </div>
            <div className="h-1.5 w-full bg-[var(--border)]">
              <div
                className="h-full bg-[var(--accent)] transition-all"
                style={{ width: `${st.progress.percent}%` }}
              />
            </div>
          </div>
        )}
        {st.status === 'error' && (
          <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--accent)]">
            <span>{st.error}</span>
            {st.lastFile && (
              <button
                type="button"
                onClick={() => void handleFileUpload(field, st.lastFile!)}
                className="inline-flex items-center gap-1 underline"
              >
                <RefreshCw size={11} />
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, authors, categories..."
              className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2 pr-3 pl-9 text-xs text-[var(--text-strong)]"
            />
          </div>
          <div className="inline-flex border border-[var(--border-strong)] bg-[var(--surface)]">
            {(['all', 'published', 'draft', 'archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-2 text-[11px] font-semibold uppercase ${
                  statusFilter === st
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
        >
          <Plus size={14} />
          Add New Book
        </button>
      </div>

      {/* Bulk Action Strip */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs">
          <span className="font-semibold text-[var(--text-strong)]">
            {selectedIds.length} book(s) selected
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleBulkAction('publish')}
              className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 font-semibold uppercase"
            >
              <Eye size={12} /> Publish
            </button>
            <button
              type="button"
              onClick={() => void handleBulkAction('unpublish')}
              className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 font-semibold uppercase"
            >
              <EyeOff size={12} /> Unpublish
            </button>
            <button
              type="button"
              onClick={() => void handleBulkAction('archive')}
              className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 font-semibold uppercase"
            >
              <Archive size={12} /> Archive
            </button>
            <button
              type="button"
              onClick={() => void handleBulkAction('delete')}
              className="inline-flex items-center gap-1 bg-[var(--accent)] px-3 py-1 font-semibold text-white uppercase"
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>
        </div>
      )}

      {/* Catalog Table */}
      <div className="overflow-x-auto border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[10px] tracking-wider text-[var(--muted)] uppercase">
            <tr>
              <th className="w-9 px-3 py-3">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === filteredBooks.length
                        ? []
                        : filteredBooks.map((b) => b.id)
                    )
                  }
                >
                  {selectedIds.length === filteredBooks.length && filteredBooks.length > 0 ? (
                    <CheckSquare size={15} />
                  ) : (
                    <Square size={15} />
                  )}
                </button>
              </th>
              <th className="px-3 py-3">Edition</th>
              <th className="px-3 py-3">Price (INR)</th>
              <th className="px-3 py-3">Artwork &amp; File</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Sales</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {loading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[var(--muted)]">
                  Loading catalog...
                </td>
              </tr>
            ) : filteredBooks.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[var(--muted)]">
                  No books match this filter.
                </td>
              </tr>
            ) : (
              filteredBooks.map((book) => {
                const checked = selectedIds.includes(book.id);
                return (
                  <tr key={book.id} className="hover:bg-[var(--surface-elevated)]/60">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIds((prev) =>
                            checked ? prev.filter((id) => id !== book.id) : [...prev, book.id]
                          )
                        }
                      >
                        {checked ? (
                          <CheckSquare size={15} className="text-[var(--accent)]" />
                        ) : (
                          <Square size={15} className="text-[var(--muted)]" />
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-14 w-10 shrink-0 overflow-hidden border border-[var(--border)]">
                          <BookCoverArt book={book} className="h-full w-full" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-editorial truncate text-sm font-semibold text-[var(--text-strong)]">
                            {book.title}
                          </p>
                          <p className="text-[11px] text-[var(--muted)]">
                            {book.author} · {book.categoryName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="font-mono-tabular px-3 py-3">
                      <p className="font-semibold text-[var(--text-strong)]">
                        {formatINR(book.discountPrice ?? book.price)}
                      </p>
                      {book.discountPrice && (
                        <p className="text-[10px] text-[var(--muted)] line-through">
                          {formatINR(book.price)}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-[var(--muted)]">
                      <p className="flex items-center gap-1">
                        <ImageIcon size={12} />
                        {book.coverUrl ? 'Custom Cover' : 'Default VINOTH Cover'}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1">
                        <FileText size={12} />
                        {book.ebookFileName
                          ? `${book.fileFormat} (${formatBytes(book.ebookFileSize || 0)})`
                          : `${book.fileFormat} (Archival Generator)`}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-block border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          book.archived
                            ? 'border-[var(--border)] text-[var(--muted)]'
                            : book.published
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {book.archived ? 'Archived' : book.published ? 'Live' : 'Draft'}
                      </span>
                    </td>
                    <td className="font-mono-tabular px-3 py-3 font-semibold text-[var(--text-strong)]">
                      {book.salesCount}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(book)}
                          className="border border-[var(--border-strong)] p-1.5 hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          title="Edit book"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(book.id)}
                          className="border border-[var(--border-strong)] p-1.5 hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          title="Duplicate as draft"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(book)}
                          className="border border-[var(--border-strong)] p-1.5 hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          title="Delete book"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Book Drawer Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col border border-[var(--border-strong)] bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                  {editingId ? 'Edit Digital Edition' : 'Publish New Digital Edition'}
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Prices in Indian Rupees (INR). Cover &amp; spine artwork are optional — branded
                  VINOTH BOOKS default artwork renders automatically when omitted.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 text-[var(--muted)] hover:text-[var(--text-strong)]"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveBook} className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-12">
              {/* Left Live Artwork Preview Column */}
              <div className="space-y-4 lg:col-span-4">
                <div className="border border-[var(--border)] bg-[var(--bg)] p-4">
                  <p className="mb-3 text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
                    Live Cover &amp; 3D Spine Preview
                  </p>
                  <div className="flex items-end justify-center gap-4">
                    <div className="h-52 w-12 overflow-hidden border border-[var(--border)] shadow-md">
                      <BookSpineArt book={previewBook} />
                    </div>
                    <div className="h-52 w-36 overflow-hidden border border-[var(--border)] shadow-lg">
                      <BookCoverArt book={previewBook} className="h-full w-full" />
                    </div>
                  </div>
                  <p className="mt-3 text-center text-[11px] text-[var(--muted)]">
                    {form.coverUrl
                      ? 'Custom cover image active'
                      : 'Default VINOTH BOOKS clothbound cover active (optional upload)'}
                  </p>
                </div>

                {/* File Upload Controls with Real-time XHR Progress */}
                {renderUploadBox(
                  'cover',
                  'Book Cover Image (Optional)',
                  'image/png,image/jpeg,image/webp',
                  form.coverUrl ? 'Custom Cover Linked' : '',
                  editingId
                    ? 'PNG/JPG/WebP up to 15 MB. Saves & syncs live to the storefront immediately.'
                    : 'PNG/JPG/WebP up to 15 MB. Leave blank for default clothbound cover.'
                )}
                {renderUploadBox(
                  'spine',
                  'Book Spine Image (Optional)',
                  'image/png,image/jpeg,image/webp',
                  form.spineUrl ? 'Custom Spine Linked' : '',
                  'Optional custom spine artwork; otherwise rendered from spine colors.'
                )}
                {renderUploadBox(
                  'ebook',
                  'Protected Ebook PDF / EPUB',
                  '.pdf,.epub,application/pdf,application/epub+zip',
                  form.ebookFileName
                    ? `${form.ebookFileName} (${formatBytes(form.ebookFileSize || 0)})`
                    : '',
                  'Stored in protected storage; verified by magic bytes & SHA-256.'
                )}
                {renderUploadBox(
                  'sample',
                  'Public Sample PDF (Optional)',
                  '.pdf,application/pdf',
                  form.sampleFileUrl ? 'Sample PDF Attached' : '',
                  'Optional public excerpt PDF for visitors.'
                )}
              </div>

              {/* Right Metadata Form Column */}
              <div className="space-y-4 lg:col-span-8">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Title *</label>
                    <input
                      type="text"
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Subtitle</label>
                    <input
                      type="text"
                      value={form.subtitle}
                      onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Author *</label>
                    <input
                      type="text"
                      required
                      value={form.author}
                      onChange={(e) => setForm({ ...form, author: e.target.value })}
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Category *</label>
                    <select
                      required
                      value={form.categoryId}
                      onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Price (INR ₹) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      step={1}
                      value={form.price}
                      onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                      className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">
                      Sale Price (INR ₹, Optional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={form.discountPrice}
                      onChange={(e) => setForm({ ...form, discountPrice: e.target.value })}
                      placeholder="Leave empty for regular price"
                      className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Pages</label>
                    <input
                      type="number"
                      min={1}
                      value={form.pages}
                      onChange={(e) => setForm({ ...form, pages: Number(e.target.value) })}
                      className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase">Format</label>
                    <select
                      value={form.fileFormat}
                      onChange={(e) => setForm({ ...form, fileFormat: e.target.value as 'PDF' | 'EPUB' })}
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    >
                      <option value="PDF">PDF</option>
                      <option value="EPUB">EPUB</option>
                    </select>
                  </div>
                </div>

                {/* Spine & Default Cover Styling */}
                <div className="grid grid-cols-2 gap-3 border border-[var(--border)] bg-[var(--bg)] p-3.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase">Default Style</label>
                    <select
                      value={form.coverStyle}
                      onChange={(e) => setForm({ ...form, coverStyle: e.target.value as CoverStylePreset })}
                      className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1.5 text-xs"
                    >
                      {COVER_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase">Spine Cloth</label>
                    <input
                      type="color"
                      value={form.spineColor}
                      onChange={(e) => setForm({ ...form, spineColor: e.target.value })}
                      className="h-8 w-full cursor-pointer border border-[var(--border-strong)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase">Spine Ink</label>
                    <input
                      type="color"
                      value={form.spineTextColor}
                      onChange={(e) => setForm({ ...form, spineTextColor: e.target.value })}
                      className="h-8 w-full cursor-pointer border border-[var(--border-strong)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase">Foil Accent</label>
                    <input
                      type="color"
                      value={form.spineAccentColor}
                      onChange={(e) => setForm({ ...form, spineAccentColor: e.target.value })}
                      className="h-8 w-full cursor-pointer border border-[var(--border-strong)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase">Short Summary *</label>
                  <textarea
                    required
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase">Full Editorial Synopsis</label>
                  <textarea
                    rows={3}
                    value={form.fullDescription}
                    onChange={(e) => setForm({ ...form, fullDescription: e.target.value })}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase">Sample Reading Excerpt</label>
                  <textarea
                    rows={3}
                    value={form.sampleExcerpt}
                    onChange={(e) => setForm({ ...form, sampleExcerpt: e.target.value })}
                    placeholder="Opening chapter excerpt shown in the Sample Reader modal..."
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex flex-wrap gap-5 pt-1 text-xs">
                  <label className="inline-flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={form.published}
                      onChange={(e) => setForm({ ...form, published: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    Publish Live on Bookshelf
                  </label>
                  <label className="inline-flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={form.featured}
                      onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    Featured Collection
                  </label>
                  <label className="inline-flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={form.available}
                      onChange={(e) => setForm({ ...form, available: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    Available for Purchase
                  </label>
                </div>

                <div className="flex justify-end gap-3 border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="border border-[var(--border-strong)] px-5 py-2.5 text-xs font-semibold tracking-wider uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploads.cover.status === 'uploading'}
                    className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase disabled:opacity-50"
                  >
                    <BookOpen size={14} />
                    {uploads.cover.status === 'uploading'
                      ? 'Uploading Cover...'
                      : saving
                        ? 'Saving...'
                        : editingId
                          ? 'Save & Sync Live'
                          : 'Create Edition'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
