import { useState, useEffect } from 'react';

interface SearchBarProps {
  onSearch: (query: string) => void;
}

export function SearchBar({ onSearch }: SearchBarProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    onSearch(query);
  }, [query, onSearch]);

  return (
    <div className="w-full">
      <input
        type="text"
        placeholder="Vyhledat píseň nebo interpreta…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Vyhledat píseň nebo interpreta"
        className="h-8 w-full rounded-lg border border-h-border bg-h-elevated px-2.5 text-xs text-h-text placeholder:text-h-muted focus-visible:outline-2 focus-visible:outline-h-brand"
      />
    </div>
  );
}
