const CANONICAL_CATEGORIES = [
  'Dates',
  'Ajwa Dates',
  'Medjool Dates',
  'Safawi Dates',
  'Sukkari Dates',
  'Mabroom Dates',
  'Amber Dates',
  'Kalmi Dates',
  'Dry Fruits',
  'Nuts',
  'Honey',
  'Seeds',
  'Spices',
  'Gift Box',
  'Other',
];

const ALIASES = {
  genaral: 'Other',
  general: 'Other',
  catagory: 'Other',
  catagorey: 'Other',
  catagories: 'Other',
  date: 'Dates',
  dates: 'Dates',
  ajwa: 'Ajwa Dates',
  'ajwa date': 'Ajwa Dates',
  'ajwa dates': 'Ajwa Dates',
  medjool: 'Medjool Dates',
  'medjool date': 'Medjool Dates',
  'medjool dates': 'Medjool Dates',
  safawi: 'Safawi Dates',
  'safawi date': 'Safawi Dates',
  'safawi dates': 'Safawi Dates',
  sukkari: 'Sukkari Dates',
  'sukkari date': 'Sukkari Dates',
  'sukkari dates': 'Sukkari Dates',
  mabroom: 'Mabroom Dates',
  'mabroom date': 'Mabroom Dates',
  'mabroom dates': 'Mabroom Dates',
  amber: 'Amber Dates',
  'amber date': 'Amber Dates',
  'amber dates': 'Amber Dates',
  kalmi: 'Kalmi Dates',
  'kalmi date': 'Kalmi Dates',
  'kalmi dates': 'Kalmi Dates',
  'dry fruit': 'Dry Fruits',
  'dry fruits': 'Dry Fruits',
  nut: 'Nuts',
  nuts: 'Nuts',
  honey: 'Honey',
  seed: 'Seeds',
  seeds: 'Seeds',
  spice: 'Spices',
  spices: 'Spices',
  'gift box': 'Gift Box',
  giftbox: 'Gift Box',
  'gift boxes': 'Gift Box',
  other: 'Other',
};

const normalizeKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');

const normalizeCategory = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return 'Other';
  const key = normalizeKey(raw);
  if (ALIASES[key]) return ALIASES[key];
  const canonical = CANONICAL_CATEGORIES.find((c) => normalizeKey(c) === key);
  return canonical || raw;
};

module.exports = { CANONICAL_CATEGORIES, normalizeCategory };
