import React from 'react';
import { Lock, Sparkles, MapPin } from 'lucide-react';
import { CATEGORY_LABELS, STATUS_LABELS, type Garment } from '../types';

interface GarmentCardProps {
  garment: Garment;
  isLocked?: boolean;
  onSelect: (g: Garment) => void;
  onToggleLock?: (g: Garment) => void;
}

export const GarmentCard: React.FC<GarmentCardProps> = ({
  garment,
  isLocked,
  onSelect,
  onToggleLock,
}) => {
  const statusColor =
    garment.status === 'disponibile'
      ? 'bg-emerald-500/90 text-white'
      : garment.status === 'in_lavaggio'
        ? 'bg-sky-500/90 text-white'
        : garment.status === 'prestato'
          ? 'bg-amber-500/90 text-white'
          : 'bg-stone-500/90 text-white';

  return (
    <div
      onClick={() => onSelect(garment)}
      className={`group relative bg-white rounded-2xl border overflow-hidden cursor-pointer transition-all hover:shadow-md ${
        isLocked
          ? 'border-amber-500 ring-2 ring-amber-400/40'
          : 'border-stone-200/80 hover:border-stone-300'
      }`}
    >
      <div className="aspect-[4/5] bg-stone-100 relative overflow-hidden">
        <img
          src={garment.thumbUrl}
          alt={garment.title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        {garment.status !== 'disponibile' && (
          <span
            className={`absolute top-2.5 left-2.5 text-[10px] font-medium px-2 py-0.5 rounded-full backdrop-blur-sm ${statusColor}`}
          >
            {STATUS_LABELS[garment.status]}
          </span>
        )}

        {onToggleLock && garment.status === 'disponibile' && (
          <button
            type="button"
            title={
              isLocked
                ? 'Sblocca capo per abbinamenti'
                : 'Blocca capo per generare outfit attorno ad esso'
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleLock(garment);
            }}
            className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md transition cursor-pointer ${
              isLocked
                ? 'bg-amber-500 text-white shadow'
                : 'bg-white/85 text-stone-600 hover:bg-stone-900 hover:text-white'
            }`}
          >
            {isLocked ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
          </button>
        )}

        <div className="absolute bottom-2 left-2 flex items-center gap-1">
          {garment.colors.slice(0, 3).map((c, idx) => (
            <span
              key={`${c.hex}-${idx}`}
              title={c.name}
              style={{ backgroundColor: c.hex }}
              className="w-4 h-4 rounded-full border border-white/90 shadow-sm"
            />
          ))}
        </div>
      </div>

      <div className="p-3">
        <p className="text-sm font-medium text-stone-900 truncate">
          {garment.title}
        </p>
        <div className="flex items-center justify-between mt-1 text-[11px] text-stone-500">
          <span className="truncate">
            {garment.subcategory || CATEGORY_LABELS[garment.category]}
          </span>
          <span className="shrink-0 ml-2">
            {garment.wearCount > 0 ? `${garment.wearCount}×` : 'Nuovo'}
          </span>
        </div>
        {garment.location && (
          <div className="mt-1 flex items-center gap-1 text-[10px] text-stone-400 truncate">
            <MapPin className="w-3 h-3 shrink-0 text-amber-600/80" />
            <span className="truncate">{garment.location}</span>
          </div>
        )}
      </div>
    </div>
  );
};
