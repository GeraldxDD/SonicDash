export function searchKey(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const separators = new Set(['a', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'of', 'the', 'y', 'and', 'by']);
function words(value) { return searchKey(value).split(' ').filter(Boolean); }

function distance(a, b) {
  let prior = Array.from({ length: b.length + 1 }, (_, i) => i);
  let beforePrior;
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(row[j - 1] + 1, prior[j] + 1, prior[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforePrior[j - 2] + 1);
      }
    }
    beforePrior = prior;
    prior = row;
  }
  return prior[b.length];
}

function tokenMatch(query, value) {
  if (query === value) return 4;
  if (query.length >= 4 && value.startsWith(query)) return 2;
  if (query.length >= 4 && query.replace(/qu(?=[ei])/g, 'k') === value.replace(/qu(?=[ei])/g, 'k')) return 2;
  const length = Math.min(query.length, value.length);
  const limit = length >= 7 ? 2 : length >= 4 ? 1 : 0;
  if (!limit || Math.abs(query.length - value.length) > limit) return 0;
  const edits = distance(query, value);
  return edits <= limit ? 3 - edits : 0;
}

export function relevance(item, query) {
  const key = searchKey(query);
  if (!key) return 0;
  const name = searchKey(item.title);
  const artist = searchKey(item.artist);
  const both = name + ' ' + artist;
  const significant = words(key).filter((word) => !separators.has(word));
  const terms = significant.length ? significant : words(key);
  const candidates = words(both + ' ' + (item.genre || ''));
  let score = 0;
  for (const word of terms) {
    const match = candidates.reduce((best, value) => Math.max(best, tokenMatch(word, value)), 0);
    if (!match) return -1;
    score += match;
  }
  return score + (name === key || artist === key ? 24 : 0) +
    ((' ' + both + ' ').includes(' ' + key + ' ') || both.startsWith(key + ' ') ? 12 : 0);
}

export function matchesSearch(item, query) {
  return relevance(item, query) >= 0;
}

export function rankRelevant(items, query) {
  return items.map((item) => [item, relevance(item, query)])
    .filter(([, score]) => score >= 0).sort((a, b) => b[1] - a[1]).map(([item]) => item);
}

export function alternateVersion(title) {
  const text = searchKey(title);
  return /\b(?:remix(?:es|ed)?|mash\s?up|bootleg|rework|sped up|slowed|nightcore|karaoke|tribut(?:e|o)|cover|extended mix|club mix|radio edit|fan edit|preview|tipo beat|type beat|acapella|a cappella)\b/.test(text) ||
    /(?:[([-]\s*|\s-\s)(?:live(?:\s+at)?|en vivo|instrumental|demo|edit|mix|reprise)\b/i.test(title || '');
}

export function recordingKey(item) {
  const title = searchKey(String(item.title || '').replace(/\s*[-([]\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?\s*[)\]]?\s*$/i, ''));
  return searchKey(item.artist) + ':' + title;
}

export function uniqueRecordings(items) {
  const visited = new Set();
  return items.filter((item) => {
    const key = recordingKey(item);
    if (visited.has(key)) return false;
    visited.add(key);
    return true;
  });
}

export function withoutSubstitutions(tracks, official) {
  return tracks.filter((track) => {
    if (alternateVersion(track.title)) return false;
    for (const release of official) {
      const artist = searchKey(release.artist);
      const title = searchKey(release.title);
      const trackTitle = searchKey(track.title);
      if (!artist || !title) continue;
      const sameArtist = searchKey(track.artist) === artist;
      if (sameArtist && track.provider === 'Audius' && recordingKey(track) === recordingKey(release) && !track.verified) return false;
      if (sameArtist) continue;
      // Identical titles by different artists can be legitimate. A title that names
      // the original performer, but a different account owns it, is a substitution.
      if ((' ' + trackTitle + ' ').includes(' ' + artist + ' ') &&
          (' ' + trackTitle + ' ').includes(' ' + title + ' ')) return false;
      if (trackTitle === title && !track.verified) return false;
    }
    return true;
  });
}

const articles = /^(?:the|el|la|los|las) /;
export function artistKey(name) {
  return searchKey(name).replace(articles, '');
}

function artistScore(query, credit) {
  const input = artistKey(query);
  const candidate = artistKey(credit);
  if (!input || !candidate) return 0;
  if (searchKey(query) === searchKey(credit)) return 30;
  if (input === candidate) return 20;
  const target = candidate.split(' ');
  const parts = input.split(' ');
  if (parts.length !== target.length || input.length < 4) return 0;
  const scores = parts.map((part, i) => tokenMatch(part, target[i]));
  return scores.every((score) => score > 0) ? 1 + scores.reduce((a, b) => a + b, 0) / scores.length : 0;
}

export function resolveArtist(query, canonical, media, explicit = false) {
  if (!explicit && /^(?:salsa|rock|pop|jazz|hip hop|electronica|reggaeton|clasica)$/i.test(searchKey(query))) return null;
  const credits = new Map();
  for (const [rows, known] of [[media, false], [canonical, true]]) {
    for (const { artist } of rows) {
      const key = searchKey(artist);
      const score = artistScore(query, artist);
      if (score) credits.set(key, { name: artist, known, score });
    }
  }
  const confidence = ({ score, known }) => score >= 20 ? score + Number(known) : score + (known ? 10 : 0);
  const [best, second] = [...credits.values()].sort((a, b) => confidence(b) - confidence(a));
  if (!best || (second && confidence(best) === confidence(second))) return null;
  return best;
}

export function byArtist(items, name, known = false) {
  return items.filter(({ artist, provider, verified }) =>
    searchKey(artist) === searchKey(name) && (!known || provider !== 'Audius' || verified === true));
}

export function recordingsForQuery(releases, query) {
  const requested = words(query).filter((word) => !separators.has(word));
  if (!requested.length) return [];
  return releases.filter(({ title, artist }) => {
    if (artistScore(query, title)) return true;
    const actual = words(title + ' ' + artist).filter((word) => !separators.has(word));
    if (actual.length !== requested.length) return false;
    const pending = requested.filter((term) => {
      const index = actual.indexOf(term);
      if (index < 0) return true;
      actual.splice(index, 1);
      return false;
    });
    return pending.every((term) => {
      const index = actual.findIndex((word) => tokenMatch(term, word) > 0);
      if (index < 0) return false;
      actual.splice(index, 1);
      return true;
    });
  });
}
