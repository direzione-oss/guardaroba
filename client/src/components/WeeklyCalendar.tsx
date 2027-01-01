import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Calendar as CalendarIcon,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import type { SavedOutfit, ScheduleEntry } from '../types';

interface WeeklyCalendarProps {
  savedOutfits: SavedOutfit[];
  onGarmentsUpdated: () => void;
}

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const WeeklyCalendar: React.FC<WeeklyCalendarProps> = ({
  savedOutfits,
  onGarmentsUpdated,
}) => {
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      return {
        iso: formatIsoDate(d),
        dayName: d.toLocaleDateString('it-IT', { weekday: 'short' }),
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('it-IT', { month: 'short' }),
        isToday: formatIsoDate(d) === formatIsoDate(new Date()),
      };
    });
  }, [weekStart]);

  const loadSchedule = async () => {
    setLoading(true);
    try {
      const res = await api.listSchedule(days[0].iso, days[6].iso);
      setEntries(res.schedule);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart]);

  const shiftWeek = (deltaDays: number) => {
    const next = new Date(weekStart);
    next.setDate(weekStart.getDate() + deltaDays);
    setWeekStart(next);
  };

  const handleAssign = async (date: string, outfitId: string) => {
    if (!outfitId) return;
    await api.assignSchedule(date, outfitId);
    await loadSchedule();
  };

  const handleMarkWorn = async (entry: ScheduleEntry) => {
    const nextStatus = entry.status === 'worn' ? 'planned' : 'worn';
    await api.updateScheduleStatus(entry.id, nextStatus);
    await loadSchedule();
    if (nextStatus === 'worn') {
      onGarmentsUpdated();
    }
  };

  const handleRemove = async (id: string) => {
    await api.deleteSchedule(id);
    await loadSchedule();
  };

  const entryByDate = new Map(entries.map((e) => [e.date, e]));

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-stone-200 p-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-5 h-5 text-amber-600" />
          <div>
            <h2 className="text-sm font-semibold text-stone-900">
              Pianificazione Settimanale
            </h2>
            <p className="text-xs text-stone-500">
              {days[0].dayNum} {days[0].monthShort} – {days[6].dayNum}{' '}
              {days[6].monthShort}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftWeek(-7)}
            className="p-2 rounded-xl border border-stone-200 hover:bg-stone-100 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(getMonday(new Date()))}
            className="px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-xs font-medium cursor-pointer"
          >
            Oggi
          </button>
          <button
            type="button"
            onClick={() => shiftWeek(7)}
            className="p-2 rounded-xl border border-stone-200 hover:bg-stone-100 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {savedOutfits.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900">
          Suggerimento: salva almeno un outfit nella sezione{' '}
          <strong>Abbinamenti</strong> per poterlo assegnare ai giorni della
          settimana.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        {days.map((day) => {
          const entry = entryByDate.get(day.iso);
          return (
            <div
              key={day.iso}
              className={`bg-white rounded-2xl border p-3 flex flex-col gap-3 ${
                day.isToday
                  ? 'border-stone-900 ring-2 ring-stone-900/10'
                  : 'border-stone-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  {day.dayName}
                </span>
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                    day.isToday
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {day.dayNum}
                </span>
              </div>

              {entry && entry.outfit ? (
                <div className="space-y-2 flex-1 flex flex-col">
                  <div className="grid grid-cols-2 gap-1">
                    {entry.outfit.items.slice(0, 4).map(({ garment }) => (
                      <img
                        key={garment.id}
                        src={garment.thumbUrl}
                        alt={garment.title}
                        className="w-full aspect-square object-cover rounded-lg bg-stone-100"
                      />
                    ))}
                  </div>
                  <p className="text-xs font-medium text-stone-900 line-clamp-2">
                    {entry.outfit.name}
                  </p>

                  <div className="mt-auto flex items-center gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() => handleMarkWorn(entry)}
                      className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                        entry.status === 'worn'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-stone-100 hover:bg-emerald-50 hover:text-emerald-800 text-stone-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {entry.status === 'worn' ? 'Indossato' : 'Segna indossato'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(entry.id)}
                      className="p-1.5 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Rimuovi dal giorno"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-end">
                  <select
                    defaultValue=""
                    disabled={loading || savedOutfits.length === 0}
                    onChange={(e) => {
                      handleAssign(day.iso, e.target.value);
                      e.target.value = '';
                    }}
                    className="w-full px-2 py-2 rounded-xl border border-dashed border-stone-300 text-xs text-stone-600 bg-stone-50/70"
                  >
                    <option value="">+ Assegna outfit</option>
                    {savedOutfits.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
