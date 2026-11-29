export const traits = [
  'quiet', 'colorful', 'lively', 'study', 'wifi', 'outdoor', 'coffee', 'dessert', 'meal', 'breakfast',
] as const;
export type Trait = typeof traits[number];
type Category = 'Kafe' | 'Restoran' | 'Bar' | 'Pub';
export const categories = ['Kafe', 'Restoran', 'Bar', 'Pub'] as const;

export type RequestIntent = {
  category: Category | null;
  area: string | null;
  venueName: string | null;
  traits: Trait[];
  avoid: Trait[];
  budgetTier: number | null;
  maxPrice: number | null;
};

type MenuItem = { name: string; category: string | null; price: number | null };
export type Venue = {
  id: string;
  name: string;
  category: string | null;
  location: string | null;
  description: string | null;
  price_level: string | null;
  has_wifi: boolean | null;
  is_outdoor: boolean | null;
  managed: boolean;
  rating: number | null;
  review_count: number;
  menu: MenuItem[];
};

export function normalize(value: string | null | undefined) {
  return (value || '').toLocaleLowerCase('tr-TR').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

const labels: Record<Trait, string> = {
  quiet: 'sakin ortam', colorful: 'renkli ortam', lively: 'hareketli ortam', study: 'çalışma ortamı',
  wifi: 'Wi‑Fi', outdoor: 'açık alan', coffee: 'kahve', dessert: 'tatlı', meal: 'yemek', breakfast: 'kahvaltı',
};
const signals: Record<Trait, RegExp> = {
  quiet: /\b(sakin\w*|sessiz\w*|huzurlu\w*|gurultusuz\w*|kafa dinle\w*|dingin\w*|rahatlay\w*)\b/,
  colorful: /\b(renkli\w*|rengarenk\w*|dekoratif\w*|renkli dekor\w*)\b/,
  lively: /\b(hareketli\w*|eglenceli\w*|canli muzik|kalabalik\w*)\b/,
  study: /\b(ders calis\w*|uzaktan calis\w*|calismaya uygun|calisma alani|coworking\w*|laptop\w*)\b/,
  wifi: /\b(wi fi|wifi\w*|internet\w*)\b/,
  outdoor: /\b(acik hava\w*|acik alan\w*|bahce\w*|teras\w*|balkon\w*)\b/,
  coffee: /\b(kahve\w*|coffee\w*|latte\w*|espresso\w*|americano\w*|mocha\w*|cappuccino\w*|filtre kahve|coffy)\b/,
  dessert: /\b(tatli\w*|cheesecake\w*|pasta\w*|brownie\w*|waffle\w*|san sebastian|tiramisu\w*|sufle\w*|profiterol\w*)\b/,
  meal: /\b(yemek\w*|aksam yemegi|ogle yemegi|burger\w*|makarna\w*|pizza\w*|tost\w*|sandvic\w*|pide\w*|doner\w*)\b/,
  breakfast: /\b(kahvalti\w*|serpme\w*|omlet\w*|menemen\w*|simit\w*)\b/,
};
const food: Trait[] = ['coffee', 'dessert', 'meal', 'breakfast'];
const strict = new Set<Trait>(['wifi', 'outdoor']);
const atmosphere = new Set<Trait>(['quiet', 'colorful', 'lively', 'study']);

function isMenuProduct(item: MenuItem) {
  const name = normalize(item.name);
  return !!name && !/\b(ekstra|extra|ilave|opsiyon|degisim|servis ucreti|surup)\b|^(espresso )?shot\b/.test(name);
}

const numericBudget = /(?:₺\s*([\d][\d.,]*)|([\d][\d.,]*)\s*(?:₺|tl\b|lira\w*))/i;
export function localIntent(text: string): RequestIntent {
  const normalized = normalize(text);
  const avoid: Trait[] = [];
  if (/\b(?:wifi|wi fi|internet) (?:istemiyorum|olmasin|olmasa|yok)\b|\binternetsiz\b/.test(normalized)) avoid.push('wifi');
  if (/\b(?:acik alan|bahce|teras) (?:istemiyorum|olmasin|olmasa)\b|\bkapali alan\b/.test(normalized)) avoid.push('outdoor');
  if (/\b(?:gurultulu|kalabalik) (?:olmasin|istemiyorum)\b/.test(normalized)) avoid.push('lively');
  const budget = text.match(numericBudget) || text.match(/(?:bütçem|bütçe sınırım)\s*[:=]?\s*([\d][\d.,]*)/i);
  const parsedBudget = budget ? Number((budget[1] || budget[2]).replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')) : null;
  const statedPlace = /\b([\p{Lu}][\p{L}-]{2,})(?:['’](?:da|de|ta|te)|\s+(?:semtinde|mahallesinde|ilçesinde))/u.exec(text)?.[1];
  const area = statedPlace || ['kotekli', 'mentese', 'kampus', 'bodrum', 'marmaris', 'fethiye', 'milas', 'akyaka', 'dalaman', 'mugla', 'merkez']
    .find(place => new RegExp('\\b' + place + '\\w*\\b').test(normalized)) || null;
  const category = categories.find(value => {
    const term = normalize(value);
    return new RegExp('\\b' + term + '(?:ye|de|da)?\\b').test(normalized) &&
      !new RegExp('\\b' + term + ' (?:olmasin|istemiyorum|haric)\\b').test(normalized);
  }) || null;
  const selected = traits.filter(trait => signals[trait].test(normalized) && !avoid.includes(trait));
  if (avoid.includes('lively') && !selected.includes('quiet')) selected.push('quiet');
  return {
    category, area, venueName: null, traits: selected, avoid,
    budgetTier: /\b(ucuz\w*|hesapli\w*|ekonomik\w*|ogrenci dostu|uygun fiyat\w*|dusuk butce\w*|butcem (?:az|kisitli))\b/.test(normalized)
      ? 1 : /\b(orta butce\w*|orta fiyat\w*)\b/.test(normalized) ? 2 : null,
    maxPrice: parsedBudget && parsedBudget > 0 && parsedBudget <= 100000 ? parsedBudget : null,
  };
}

export function mergeIntent(text: string, value: unknown): RequestIntent {
  const local = localIntent(text);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return local;
  const model = value as Record<string, unknown>;
  const short = (field: unknown) => typeof field === 'string' && field.trim() && field.trim().length <= 80 ? field.trim() : null;
  const grounded = (field: unknown) => {
    const name = short(field);
    const normalized = normalize(name);
    return normalized && normalize(text).includes(normalized) ? name : null;
  };
  const avoid = [...new Set([...local.avoid, ...traits.filter(trait => Array.isArray(model.avoid) && model.avoid.includes(trait))])];
  const selected = [...new Set([...local.traits, ...traits.filter(trait => Array.isArray(model.traits) && model.traits.includes(trait))])]
    .filter(trait => !avoid.includes(trait));
  const budgetTier = model.budgetTier === 1 || model.budgetTier === 2 || model.budgetTier === 3 ? model.budgetTier : null;
  return {
    category: local.category ?? categories.find(category => category === model.category) ?? null,
    area: grounded(model.area) ?? local.area,
    venueName: grounded(model.venueName),
    traits: selected, avoid, budgetTier: local.budgetTier ?? budgetTier,
    maxPrice: local.maxPrice,
  };
}

function categoryOf(venue: Venue) {
  const category = normalize(venue.category);
  return category === 'cafe' ? 'kafe' : category;
}

function tierOf(value: string | null) {
  const normalized = (value || '').trim();
  if (/^[₺t]{1,3}$/i.test(normalized)) return normalized.length;
  return null;
}

function evidenceQuality(venue: Venue) {
  return Number(!!venue.location) + Number(!!venue.description) + Number(venue.managed) +
    Number(venue.menu.length > 0) * 4 + Number(venue.has_wifi !== null) + Number(venue.is_outdoor !== null);
}

export function uniqueVenues(venues: Venue[]) {
  const found = new Map<string, Venue>();
  for (const venue of venues) {
    const name = normalize(venue.name);
    if (!name || /^(?:mekso )?test (?:cafe|kafe)$|^deneme(?: kafesi)?$/.test(name)) continue;
    const key = name + '|' + normalize(venue.location);
    const previous = found.get(key);
    if (!previous || evidenceQuality(venue) > evidenceQuality(previous)) found.set(key, venue);
  }
  return [...found.values()];
}

type Evidence = { label: string; strength: number; state: 'yes' | 'no' | 'unknown' };

function traitEvidence(venue: Venue, trait: Trait): Evidence {
  const label = labels[trait];
  const yes = (value = label, strength = 3): Evidence => ({ label: value, strength, state: 'yes' });
  const no = (): Evidence => ({ label, strength: 0, state: 'no' });
  const unknown = (): Evidence => ({ label, strength: 0, state: 'unknown' });
  if (trait === 'wifi' || trait === 'outdoor') {
    const enabled = trait === 'wifi' ? venue.has_wifi : venue.is_outdoor;
    return enabled === true ? yes() : enabled === false ? no() : unknown();
  }
  const description = normalize(venue.description);
  if (trait === 'quiet' && /\b(gurultulu\w*|sakin degil|sessiz degil)\b/.test(description)) return no();
  if (trait === 'colorful' && /\b(renksiz\w*|renkli degil)\b/.test(description)) return no();
  if (food.includes(trait)) {
    const match = venue.menu.find(item => isMenuProduct(item) && signals[trait].test(normalize(item.name + ' ' + (item.category || ''))));
    if (match) return yes('menüde ' + match.name, 4);
    if (signals[trait].test(description)) return yes(label + ' açıklamada geçiyor');
    if (trait === 'coffee' && signals.coffee.test(normalize(venue.name))) return yes('kahve odaklı mekân adı', 2);
    return unknown();
  }
  if (signals[trait].test(description)) return yes(label + ' açıklamada geçiyor');
  return unknown();
}

export function rankVenues(venues: Venue[], intent: RequestIntent, preference: string) {
  const normalized = normalize(preference);
  const catalog = uniqueVenues(venues);
  const explicitMention = catalog.some(venue => normalized.includes(normalize(venue.name)));
  const selected = catalog.flatMap(venue => {
    const matched: string[] = [];
    const category = categoryOf(venue);
    const unconfirmed: string[] = [];
    let score = 0;
    let missingRequired = 0;
    const add = (text: string, points: number) => { matched.push(text); score += points; };
    const unknown = (text: string, required = false) => { unconfirmed.push(text); if (required) missingRequired++; };

    const name = normalize(venue.name);
    const targetName = normalize(intent.venueName);
    const isNamed = targetName ? name === targetName || name.includes(targetName) || targetName.includes(name)
      : explicitMention && normalized.includes(name);
    if ((targetName || explicitMention) && !isNamed) return [];
    if (isNamed) add('istediğin mekân', 12);

    if (intent.category) {
      if (category !== normalize(intent.category)) return [];
      add(venue.category || intent.category, 3);
    }
    if (intent.area) {
      const area = normalize(intent.area);
      if (normalize(venue.location).includes(area) || name.includes(area)) add(venue.location || intent.area, 5);
      else if (venue.location) return [];
      else unknown(intent.area + ' konumu', true);
    }

    for (const trait of intent.avoid) {
      const evidence = traitEvidence(venue, trait);
      if (evidence.state === 'yes' && evidence.strength >= 3) return [];
      if (evidence.state === 'no') add(trait === 'wifi' ? 'Wi‑Fi bulunmuyor' : trait === 'outdoor' ? 'açık alan yok' : 'aranan ortamla uyumlu', 3);
      else unknown(labels[trait] + ' bilgisi', strict.has(trait));
    }
    for (const trait of intent.traits) {
      const evidence = traitEvidence(venue, trait);
      if (evidence.state === 'yes') add(evidence.label, evidence.strength);
      else if (evidence.state === 'no' && (strict.has(trait) || atmosphere.has(trait))) return [];
      else unknown(labels[trait], strict.has(trait));
    }

    if (intent.maxPrice) {
      const desiredItems = intent.traits.filter(trait => food.includes(trait));
      const prices = venue.menu.filter(item => isMenuProduct(item) && typeof item.price === 'number' && item.price > 0 &&
        (!desiredItems.length || desiredItems.some(trait => signals[trait].test(normalize(item.name + ' ' + (item.category || ''))))))
        .sort((a, b) => a.price! - b.price!);
      const cheapest = prices[0];
      if (cheapest && cheapest.price! > intent.maxPrice) return [];
      if (cheapest) {
        const repeated = matched.indexOf('menüde ' + cheapest.name);
        if (repeated !== -1) matched.splice(repeated, 1);
        add('menü örneği ' + cheapest.name + ' · ' + cheapest.price + ' TL', 6);
      } else unknown('belirttiğin bütçeye uygun menü fiyatı', true);
    } else if (intent.budgetTier) {
      const tier = tierOf(venue.price_level);
      if (tier !== null && (intent.budgetTier === 1 ? tier > 1 : tier !== intent.budgetTier)) return [];
      if (tier !== null) add('kayıtlı fiyat seviyesi ' + '₺'.repeat(tier), 5);
      else unknown('fiyat seviyesi', true);
    }
    // Missing ambience descriptions can still yield a clearly labelled catalog alternative.
    if (!matched.length && !missingRequired && intent.traits.length > 0 &&
      intent.traits.every(trait => atmosphere.has(trait)) &&
      (category === 'kafe' || category === 'restoran')) {
      const label = category === 'kafe' ? 'Katalogda kayıtlı kafe' : 'Katalogda kayıtlı restoran';
      add(venue.location ? label + ' · ' + venue.location : label, category === 'kafe' ? 1 : 0);
    }
    if (!matched.length) return [];
    const partial = unconfirmed.length > 0;
    return [{ id: venue.id, name: venue.name, category: venue.category, location: venue.location,
      reason: matched.slice(0, 5).join(' · '), unconfirmed: [...new Set(unconfirmed)],
      partial, score, missingRequired, rating: venue.rating, reviewCount: venue.review_count }];
  }).sort((a, b) => a.missingRequired - b.missingRequired || Number(a.partial) - Number(b.partial) ||
    b.score - a.score || ((b.rating ?? 3.5) * b.reviewCount + 17.5) / (b.reviewCount + 5) -
    ((a.rating ?? 3.5) * a.reviewCount + 17.5) / (a.reviewCount + 5) || a.name.localeCompare(b.name, 'tr'));

  const exact = selected.filter(item => !item.partial);
  return (exact.length ? exact : selected).slice(0, 3)
    .map(({ score, missingRequired, rating, reviewCount, ...result }) => ({
      ...result, ...(reviewCount > 0 && rating !== null ? { rating, reviewCount } : {}),
    }));
}
