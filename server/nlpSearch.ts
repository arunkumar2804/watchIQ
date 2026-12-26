import type { ParsedSearchQuery } from './types.js';

export const GENRE_MAP: Record<string, number> = {
  action: 28,
  adventure: 12,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 14,
  history: 36,
  horror: 27,
  music: 10402,
  mystery: 9648,
  romance: 10749,
  'science fiction': 878,
  'sci-fi': 878,
  thriller: 53,
  war: 10752,
  western: 37,
};

export const GENRE_ID_TO_NAME: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

const GENRE_ALIASES: Array<[RegExp, string, number]> = [
  [/\b(sci[- ]?fi|science fiction|cyberpunk|space|futuristic|time travel)\b/i, 'Sci-Fi', 878],
  [/\b(action|explosive|martial arts|superhero|adrenaline)\b/i, 'Action', 28],
  [/\b(adventure|epic journey|quest|expedition)\b/i, 'Adventure', 12],
  [/\b(animat(ed|ion)|anime|pixar|ghibli|cartoon)\b/i, 'Animation', 16],
  [/\b(comedy|funny|hilarious|rom[- ]?com|satire|parody)\b/i, 'Comedy', 35],
  [/\b(crime|heist|mafia|gangster|noir|detective)\b/i, 'Crime', 80],
  [/\b(documentary|doc|true story doc)\b/i, 'Documentary', 99],
  [/\b(drama|emotional|tearjerker|melodrama)\b/i, 'Drama', 18],
  [/\b(family|kids|wholesome|all ages)\b/i, 'Family', 10751],
  [/\b(fantasy|magical|magic|wizard|mythic|dragon)\b/i, 'Fantasy', 14],
  [/\b(history|historical|period piece|biopic)\b/i, 'History', 36],
  [/\b(horror|scary|terrifying|slasher|ghost|supernatural horror|spooky)\b/i, 'Horror', 27],
  [/\b(musical|music|concert|rock)\b/i, 'Music', 10402],
  [/\b(mystery|whodunit|puzzle|twist)\b/i, 'Mystery', 9648],
  [/\b(romance|romantic|love story|rom[- ]?com)\b/i, 'Romance', 10749],
  [/\b(thriller|suspense|psychological thriller|tense|gripping)\b/i, 'Thriller', 53],
  [/\b(war|military|soldier|ww2|world war)\b/i, 'War', 10752],
  [/\b(western|cowboy|frontier)\b/i, 'Western', 37],
];

const LANGUAGE_ALIASES: Array<[RegExp, string, string]> = [
  [/\b(english|hollywood)\b/i, 'en', 'English'],
  [/\b(hindi|bollywood)\b/i, 'hi', 'Hindi'],
  [/\b(korean|k-?movie|korea)\b/i, 'ko', 'Korean'],
  [/\b(japanese|japan|anime|j-?movie)\b/i, 'ja', 'Japanese'],
  [/\b(tamil|kollywood)\b/i, 'ta', 'Tamil'],
  [/\b(telugu|tollywood)\b/i, 'te', 'Telugu'],
  [/\b(malayalam|mollywood)\b/i, 'ml', 'Malayalam'],
  [/\b(kannada)\b/i, 'kn', 'Kannada'],
  [/\b(french|france)\b/i, 'fr', 'French'],
  [/\b(spanish|spain|latin)\b/i, 'es', 'Spanish'],
  [/\b(german|germany)\b/i, 'de', 'German'],
  [/\b(italian|italy)\b/i, 'it', 'Italian'],
  [/\b(chinese|mandarin|hong kong)\b/i, 'zh', 'Chinese'],
  [/\b(portuguese|brazilian)\b/i, 'pt', 'Portuguese'],
];

export const MOOD_DEFINITIONS: Record<
  string,
  { label: string; description: string; genreIds: number[]; keywords: string[]; color: string }
> = {
  'mind-bending': {
    label: 'Mind-Bending',
    description: 'Twists, paradoxes & cerebral storytelling',
    genreIds: [878, 9648, 53],
    keywords: ['twist', 'reality', 'dream', 'time', 'memory', 'psychological'],
    color: '#64D2FF',
  },
  'feel-good': {
    label: 'Feel-Good',
    description: 'Warm, uplifting & comforting watches',
    genreIds: [35, 10751, 10749, 16],
    keywords: ['heartwarming', 'uplifting', 'hope', 'friendship', 'family', 'joy'],
    color: '#E8B95B',
  },
  'adrenaline': {
    label: 'High Adrenaline',
    description: 'Relentless pace, stunts & spectacle',
    genreIds: [28, 12, 53],
    keywords: ['chase', 'battle', 'mission', 'action', 'escape', 'survival'],
    color: '#FF6B57',
  },
  'dark-moody': {
    label: 'Dark & Moody',
    description: 'Atmospheric noir, tension & shadow',
    genreIds: [80, 53, 27, 9648],
    keywords: ['noir', 'dark', 'shadow', 'murder', 'gritty', 'haunted', 'obsession'],
    color: '#A78BFA',
  },
  'emotional': {
    label: 'Emotional & Deep',
    description: 'Human connection & unforgettable drama',
    genreIds: [18, 10749, 36],
    keywords: ['love', 'loss', 'life', 'family', 'dream', 'journey', 'story'],
    color: '#F472B6',
  },
  'late-night-chill': {
    label: 'Cozy Late Night',
    description: 'Easy, stylish & immersive midnight vibes',
    genreIds: [35, 10402, 10749, 14],
    keywords: ['night', 'jazz', 'magic', 'dream', 'city', 'music', 'summer'],
    color: '#34D399',
  },
  'epic-scale': {
    label: 'Epic & Grand',
    description: 'Sweeping worlds, IMAX spectacle & sagas',
    genreIds: [12, 14, 878, 10752],
    keywords: ['empire', 'galaxy', 'world', 'war', 'legend', 'kingdom', 'destiny'],
    color: '#F59E0B',
  },
  'edge-of-seat': {
    label: 'Edge of Seat',
    description: 'Pure suspense that never lets go',
    genreIds: [53, 80, 27],
    keywords: ['trapped', 'killer', 'secret', 'conspiracy', 'danger', 'survival'],
    color: '#EF4444',
  },
};

const MOOD_PATTERNS: Array<[RegExp, string]> = [
  [/\b(mind[- ]?bending|brainy|cerebral|trippy|plot twist)\b/i, 'mind-bending'],
  [/\b(feel[- ]?good|heartwarming|uplifting|cozy|comfort|wholesome|cheerful)\b/i, 'feel-good'],
  [/\b(adrenaline|intense|explosive|fast[- ]?paced|high octane)\b/i, 'adrenaline'],
  [/\b(dark|moody|gritty|bleak|noir|atmospheric|brooding)\b/i, 'dark-moody'],
  [/\b(emotional|deep|sad|tearjerker|moving|touching|poignant)\b/i, 'emotional'],
  [/\b(chill|late night|midnight|relaxing|vibey|laid[- ]?back)\b/i, 'late-night-chill'],
  [/\b(epic|grand|sweeping|saga|masterpiece|spectacle)\b/i, 'epic-scale'],
  [/\b(edge of (my |your )?seat|nail[- ]?biting|suspenseful|tense|gripping)\b/i, 'edge-of-seat'],
];

const STOP_PHRASES = [
  /\b(movies?|films?|flicks?|cinema|shows?|recommend|suggest|find|give me|looking for|show me|i want|something|good|great|best|top|watch|to watch|tonight|about|with|featuring|starring|directed by|by|in|from|and|the|a|an|that|are|is|for|me|very|really)\b/gi,
];

export function parseNaturalLanguageQuery(raw: string): ParsedSearchQuery {
  const originalQuery = raw.trim();
  const insights: string[] = [];
  const genres: string[] = [];
  const genreIds: number[] = [];
  const languages: string[] = [];
  const moods: string[] = [];
  let yearFrom: number | null = null;
  let yearTo: number | null = null;
  let minRating: number | null = null;
  let personHint: string | null = null;
  let similarToTitle: string | null = null;
  let sortBy: string | null = null;

  if (!originalQuery) {
    return {
      originalQuery: '',
      cleanQuery: '',
      genres,
      genreIds,
      languages,
      moods,
      yearFrom,
      yearTo,
      minRating,
      personHint,
      similarToTitle,
      sortBy,
      insights,
    };
  }

  // "like <Movie>" or "similar to <Movie>"
  const likeMatch = originalQuery.match(/\b(?:like|similar to)\s+([a-zA-Z0-9:'\- ]{2,40}?)(?:\s+(?:from|in|with|after|before)\b|$)/i);
  if (likeMatch?.[1]) {
    similarToTitle = likeMatch[1].trim();
    insights.push(`Similar to "${similarToTitle}"`);
  }

  // "directed by X" or "starring X" or "X movies"
  const dirMatch = originalQuery.match(/\b(?:directed by|starring|featuring|with actor)\s+([a-zA-Z.'\- ]{3,35}?)(?:\s+(?:from|in|after|before|movies?|films?)\b|$)/i);
  if (dirMatch?.[1]) {
    personHint = dirMatch[1].trim();
    insights.push(`Person: ${personHint}`);
  }

  // Genres
  for (const [regex, name, id] of GENRE_ALIASES) {
    if (regex.test(originalQuery) && !genreIds.includes(id)) {
      genres.push(name);
      genreIds.push(id);
      insights.push(`Genre: ${name}`);
    }
  }

  // Languages
  for (const [regex, code, label] of LANGUAGE_ALIASES) {
    if (regex.test(originalQuery) && !languages.includes(code)) {
      languages.push(code);
      insights.push(`Language: ${label}`);
    }
  }

  // Moods
  for (const [regex, moodKey] of MOOD_PATTERNS) {
    if (regex.test(originalQuery) && !moods.includes(moodKey)) {
      moods.push(moodKey);
      const moodDef = MOOD_DEFINITIONS[moodKey];
      if (moodDef) {
        insights.push(`Mood: ${moodDef.label}`);
      }
    }
  }

  // Decades: e.g. 90s, 1990s, 2000s, 2020s
  const decadeMatch = originalQuery.match(/\b(19[5-9]0|20[0-2]0)s\b|\b([5-9]0)s\b/i);
  if (decadeMatch) {
    const rawDec = decadeMatch[1] || `19${decadeMatch[2]}`;
    const startYear = Number.parseInt(rawDec, 10);
    if (!Number.isNaN(startYear)) {
      yearFrom = startYear;
      yearTo = startYear + 9;
      insights.push(`Era: ${startYear}s`);
    }
  }

  // After / before / since year
  const afterMatch = originalQuery.match(/\b(?:after|since|from)\s+(19\d{2}|20\d{2})\b/i);
  if (afterMatch?.[1]) {
    yearFrom = Number.parseInt(afterMatch[1], 10);
    insights.push(`From ${yearFrom}+`);
  }
  const beforeMatch = originalQuery.match(/\b(?:before|until|pre[- ]?)\s*(19\d{2}|20\d{2})\b/i);
  if (beforeMatch?.[1]) {
    yearTo = Number.parseInt(beforeMatch[1], 10);
    insights.push(`Before ${yearTo}`);
  }

  // Single exact year (if no range matched)
  if (yearFrom === null && yearTo === null) {
    const exactYear = originalQuery.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
    if (exactYear?.[1]) {
      const y = Number.parseInt(exactYear[1], 10);
      yearFrom = y;
      yearTo = y;
      insights.push(`Year: ${y}`);
    }
  }

  // Rating hints
  const ratingMatch = originalQuery.match(/\b(?:rated?|above|over|min(?:imum)?)\s*(\d(?:\.\d)?)\b/i);
  if (ratingMatch?.[1]) {
    const r = Number.parseFloat(ratingMatch[1]);
    if (r >= 1 && r <= 10) {
      minRating = r;
      insights.push(`Rating ${r}+`);
    }
  } else if (/\b(critically acclaimed|oscar|masterpiece|award[- ]?winning|highest rated|top rated|best)\b/i.test(originalQuery)) {
    minRating = 7.5;
    sortBy = 'vote_average.desc';
    insights.push('Highly Rated (7.5+)');
  } else if (/\b(newest|latest|recent|new releases?)\b/i.test(originalQuery)) {
    sortBy = 'primary_release_date.desc';
    insights.push('Sorted by Newest');
  } else if (/\b(classic|vintage|retro|old)\b/i.test(originalQuery) && yearTo === null) {
    yearTo = 1999;
    insights.push('Classic Era');
  }

  // Extract remaining clean query for direct title/keyword search
  let residual = originalQuery;
  if (similarToTitle) {
    residual = '';
  } else {
    for (const [regex] of GENRE_ALIASES) residual = residual.replace(regex, ' ');
    for (const [regex] of LANGUAGE_ALIASES) residual = residual.replace(regex, ' ');
    for (const [regex] of MOOD_PATTERNS) residual = residual.replace(regex, ' ');
    residual = residual
      .replace(/\b(19[5-9]0|20[0-2]0)s\b|\b([5-9]0)s\b/gi, ' ')
      .replace(/\b(?:after|since|from|before|until)\s+(?:19\d{2}|20\d{2})\b/gi, ' ')
      .replace(/\b(?:rated?|above|over|min(?:imum)?)\s*\d(?:\.\d)?\b/gi, ' ')
      .replace(/\b(critically acclaimed|oscar|masterpiece|award[- ]?winning|highest rated|top rated|newest|latest|recent|new releases?|classic|vintage|retro|old)\b/gi, ' ');
    for (const stop of STOP_PHRASES) residual = residual.replace(stop, ' ');
    residual = residual.replace(/\s+/g, ' ').trim();
  }

  // If no semantic filters were extracted, preserve the full original query for title/actor lookup
  const hasFilters =
    genres.length > 0 ||
    languages.length > 0 ||
    moods.length > 0 ||
    yearFrom !== null ||
    yearTo !== null ||
    minRating !== null ||
    similarToTitle !== null;

  const cleanQuery = hasFilters ? residual : originalQuery;

  return {
    originalQuery,
    cleanQuery,
    genres,
    genreIds,
    languages,
    moods,
    yearFrom,
    yearTo,
    minRating,
    personHint,
    similarToTitle,
    sortBy,
    insights,
  };
}
