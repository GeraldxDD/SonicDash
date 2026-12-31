import { InstallApp } from './InstallApp';
import React, { useEffect, useRef, useState } from 'react';
import { Clock, CloudDownload, Search, X } from 'lucide-react';
import { searchSuggestions } from '../utils/searchRelevance';
import { SonicDashIcon } from './SonicDashIcon';

interface TopBarProps {
  searchQuery: string;
  updateState: 'idle' | 'loading' | 'ready';
  onApplyUpdate: () => void;
  searchHistory: string[];
  onSearchSubmit: (query: string) => void;
  onRemoveHistory: (query: string) => void;
  onLogoClick: () => void;
}

export function TopBar({
  searchQuery,
  updateState,
  onApplyUpdate,
  searchHistory,
  onSearchSubmit,
  onRemoveHistory,
  onLogoClick,
}: TopBarProps) {
  const [inputValue, setInputValue] = useState(searchQuery);
  const [showDropdown, setShowDropdown] = useState(false);
  const [matches, setMatches] = useState<{ query: string; items: string[] }>();
  const query = inputValue.trim();
  const suggestions = matches?.query === query ? matches.items : [];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setInputValue(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        setShowDropdown(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    if (!showDropdown || query.length < 3) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void searchSuggestions(query).then((items) => {
        if (active) setMatches({ query, items });
      });
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, showDropdown]);

  const submit = (term: string) => {
    setInputValue(term);
    setShowDropdown(false);
    inputRef.current?.blur();
    onSearchSubmit(term);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submit(query);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--ytx-border)] bg-[var(--ytx-bg)]/84 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-2.5 px-3 sm:gap-4 sm:px-5 lg:px-8">

        <button
          type="button"
          onClick={onLogoClick}
          className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl py-1 pr-1 text-left transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ytx-accent)] sm:gap-2.5 sm:pr-2"
        >
          <SonicDashIcon size={30} />
          <span className="font-display text-[19px] font-bold tracking-tight text-[var(--ytx-text)] sm:text-[21px]">
            SonicDash
          </span>
        </button>

        <div ref={containerRef} className="relative min-w-0 flex-1 max-w-[540px]">
          <form onSubmit={handleSubmit} className="relative flex items-center">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 text-[var(--ytx-text-muted)] sm:left-4"
            />
            <input
              ref={inputRef}
              type="search"
              value={inputValue}
              onFocus={() => setShowDropdown(true)}
              onChange={(e) => { setInputValue(e.target.value); setShowDropdown(true); }}
              onKeyDown={(e) => { if (e.key === 'Escape') setShowDropdown(false); }}
              placeholder="Artista, canción, video…"
              aria-label="Buscar artista, álbum, canción o URL de YouTube"
              className="h-10 w-full rounded-full border border-[var(--ytx-border-strong)] bg-[var(--ytx-surface)] pr-9 pl-9 text-sm text-[var(--ytx-text)] placeholder:text-[var(--ytx-text-muted)] transition-colors focus:border-[var(--ytx-accent)] focus:outline-none sm:pr-20 sm:pl-11 [&::-webkit-search-cancel-button]:hidden"
            />
            {inputValue && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setInputValue('');
                  onSearchSubmit('');
                  inputRef.current?.focus();
                }}
                className="absolute right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] hover:bg-[var(--ytx-surface-2)] hover:text-[var(--ytx-text)] sm:right-11"
              >
                <X size={15} />
              </button>
            )}
            <button
              type="submit"
              aria-label="Submit search"
              className="absolute right-1.5 hidden h-7 cursor-pointer items-center justify-center rounded-full bg-[var(--ytx-surface-2)] px-3 text-xs font-medium text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-hover)] sm:flex"
            >
              Go
            </button>
          </form>

          {showDropdown && (suggestions.length > 0 || (!query && searchHistory.length > 0)) && (
            <div className="kyant-glass-sheet absolute top-12 right-0 left-0 z-50 overflow-hidden rounded-2xl p-1.5">
              {suggestions.map((item) => (
                <button key={item} type="button" onClick={() => submit(item)}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--ytx-surface-2)]">
                  <Search size={14} aria-hidden="true" className="shrink-0 opacity-60" />
                  <span className="truncate">{item}</span>
                </button>
              ))}
              {!query && searchHistory.map((item) => (
                <div
                  key={item}
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-[var(--ytx-text)] transition-colors hover:bg-[var(--ytx-surface-2)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setInputValue(item);
                      setShowDropdown(false);
                      onSearchSubmit(item);
                    }}
                    className="flex flex-1 cursor-pointer items-center gap-2.5 truncate text-left"
                  >
                    <Clock size={14} className="shrink-0 text-[var(--ytx-text-muted)]" />
                    <span className="truncate">{item}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove "${item}" from search history`}
                    onClick={() => onRemoveHistory(item)}
                    className="ml-2 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ytx-text-muted)] hover:bg-black/15 hover:text-[var(--ytx-text)]"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {updateState !== 'idle' && (
          <button type="button" onClick={onApplyUpdate} disabled={updateState === 'loading'}
            aria-label={updateState === 'loading' ? 'Preparando actualización' : 'Aplicar actualización'}
            title={updateState === 'loading' ? 'Preparando actualización' : 'Aplicar actualización'}
            className={`shrink-0 rounded-full bg-white/10 p-1.5 ${updateState === 'loading' ? 'motion-safe:animate-[pulse_4s_ease-in-out_infinite]' : ''}`}>
            <CloudDownload size={17} />
          </button>
        )}
        <InstallApp />
      </div>
    </header>
  );
}
