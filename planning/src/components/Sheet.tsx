import type { ReactNode } from 'react';

export function Sheet({ onClose, children, title }: { onClose: () => void; children: ReactNode; title?: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="backdrop absolute inset-0 bg-black/65" onClick={onClose} />
      <div className="sheet relative max-h-[88dvh] overflow-y-auto no-scrollbar rounded-t-[28px] border-t border-white/5 bg-surface pb-safe shadow-2xl">
        <div className="sticky top-0 z-10 bg-surface/95 backdrop-blur px-5 pt-2.5 pb-2">
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-surface-2" />
          {title && <div className="flex items-center justify-between">{title}</div>}
        </div>
        <div className="px-5 pb-4">{children}</div>
      </div>
    </div>
  );
}

export function Btn({
  children,
  onClick,
  tone = 'default',
  className = '',
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: 'default' | 'primary' | 'danger';
  className?: string;
  type?: 'button' | 'submit';
}) {
  const tones = {
    default: 'bg-surface-2 text-white',
    primary: 'bg-accent text-white shadow-[0_6px_24px_-8px_#7c5cff]',
    danger: 'bg-[#ff453a]/15 text-[#ff6961]',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      className={`rounded-2xl px-4 py-3 text-[15px] font-semibold active:scale-[.97] transition ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}
