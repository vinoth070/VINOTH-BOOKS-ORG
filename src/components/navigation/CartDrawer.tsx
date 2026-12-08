import { ArrowRight, ShoppingBag, Trash2, X } from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { formatINR } from '../../utils/currency';
import { BookCoverArtwork } from '../book/BookArtwork';

export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, removeFromCart, user, navigate, notify } = useApp();
  if (!cartOpen) return null;

  const subtotal = cart.reduce(
    (sum, item) => sum + (item.book.discountPrice ?? item.book.price),
    0
  );

  const handleCheckout = () => {
    setCartOpen(false);
    if (!user) {
      notify('Please sign in with an approved membership to proceed to checkout.', 'info');
      navigate('signin');
      return;
    }
    const isStaff = ['owner', 'admin', 'editor', 'support'].includes(user.role);
    if (!isStaff && user.membershipStatus !== 'approved') {
      notify('Your membership must be approved by an administrator before completing checkout.', 'error');
      navigate('account', { accountTab: 'membership' });
      return;
    }
    navigate('checkout');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reading bag"
      className="fixed inset-0 z-[100] flex justify-end bg-black/50 backdrop-blur-xs"
      onClick={() => setCartOpen(false)}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-5">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
              Reading Bag
            </h2>
            <p className="font-mono-tabular text-xs text-[var(--muted)]">
              {cart.length} {cart.length === 1 ? 'edition' : 'editions'} selected
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close bag"
            className="p-2 text-[var(--muted)] transition-colors hover:text-[var(--text)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingBag size={28} strokeWidth={1.4} className="mb-3 text-[var(--muted)]" />
              <p className="font-editorial text-2xl text-[var(--text-strong)]">
                Your reading bag is empty
              </p>
              <p className="mt-1.5 max-w-xs text-sm text-[var(--muted)]">
                Explore the 3D bookshelf to add curated digital editions to your collection.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('explore');
                }}
                className="mt-6 border border-[var(--border-strong)] px-5 py-2.5 text-xs font-semibold tracking-wider uppercase hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                Explore Catalog
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {cart.map(({ book }) => {
                const price = book.discountPrice ?? book.price;
                return (
                  <div key={book.id} className="flex gap-4 py-4">
                    <div className="h-20 w-14 shrink-0 overflow-hidden shadow-xs">
                      <BookCoverArtwork book={book} size="thumb" />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <h3 className="font-editorial truncate text-lg font-semibold text-[var(--text-strong)]">
                          {book.title}
                        </h3>
                        <p className="truncate text-xs text-[var(--muted)]">
                          {book.author} · {book.fileFormat}
                        </p>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular text-sm font-semibold text-[var(--text-strong)]">
                          {formatINR(price)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFromCart(book.id)}
                          className="inline-flex items-center gap-1 text-xs text-[var(--muted)] transition-colors hover:text-[var(--danger)]"
                        >
                          <Trash2 size={12} />
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {cart.length > 0 && (
          <div className="border-t border-[var(--border)] bg-[var(--bg)] px-6 py-5">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-[var(--muted)]">Estimated Subtotal</span>
              <span className="font-mono-tabular text-xl font-semibold text-[var(--text-strong)]">
                {formatINR(subtotal)}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Coupons and final totals are verified securely at checkout.
            </p>
            <button
              type="button"
              onClick={handleCheckout}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 bg-[var(--accent)] text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)]"
            >
              Proceed to Checkout
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
