import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ImageLightboxProps {
  src: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  src,
  title,
  subtitle,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-stone-950/88 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn cursor-zoom-out"
    >
      <button
        type="button"
        onClick={onClose}
        title="Chiudi (Esc)"
        className="fixed top-4 right-4 z-[71] w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-md transition cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="max-w-4xl max-h-[90vh] flex flex-col items-center cursor-default"
      >
        <img
          src={src}
          alt={title || 'Foto capo'}
          className="max-w-full max-h-[80vh] w-auto h-auto object-contain rounded-2xl shadow-2xl bg-stone-900"
        />
        {(title || subtitle) && (
          <div className="mt-3 text-center text-white">
            {title && <p className="text-sm font-semibold">{title}</p>}
            {subtitle && <p className="text-xs text-stone-300 mt-0.5">{subtitle}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
