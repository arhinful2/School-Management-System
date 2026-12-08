import type { School } from '../types';

export type HolidayCategory = 'public_holiday' | 'non_public_holiday';

export interface CountryOption {
  code: string;
  name: string;
  flagLabel: string;
  defaultCurrency: string;
}

export interface CountryHolidayEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  category: HolidayCategory;
  countryCode: string;
  countryName: string;
  description: string;
  schoolImpact: 'School Closed (Statutory)' | 'School Open / Observance';
}

export const SUPPORTED_COUNTRIES: CountryOption[] = [
  { code: 'GH', name: 'Ghana', flagLabel: 'GH', defaultCurrency: 'GHS' },
  { code: 'NG', name: 'Nigeria', flagLabel: 'NG', defaultCurrency: 'NGN' },
  { code: 'KE', name: 'Kenya', flagLabel: 'KE', defaultCurrency: 'KES' },
  { code: 'ZA', name: 'South Africa', flagLabel: 'ZA', defaultCurrency: 'ZAR' },
  { code: 'GB', name: 'United Kingdom', flagLabel: 'UK', defaultCurrency: 'GBP' },
  { code: 'US', name: 'United States', flagLabel: 'US', defaultCurrency: 'USD' },
  { code: 'CA', name: 'Canada', flagLabel: 'CA', defaultCurrency: 'CAD' },
  { code: 'IN', name: 'India', flagLabel: 'IN', defaultCurrency: 'INR' },
  { code: 'INTL', name: 'International / Global', flagLabel: 'GL', defaultCurrency: 'USD' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function iso(year: number, month1to12: number, day: number): string {
  return `${year}-${pad2(month1to12)}-${pad2(day)}`;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function nthWeekdayOfMonth(year: number, month1to12: number, weekday0SunTo6Sat: number, nth: number): string {
  const first = new Date(Date.UTC(year, month1to12 - 1, 1));
  const firstWd = first.getUTCDay();
  const offset = (weekday0SunTo6Sat - firstWd + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return iso(year, month1to12, day);
}

function lastWeekdayOfMonth(year: number, month1to12: number, weekday0SunTo6Sat: number): string {
  const last = new Date(Date.UTC(year, month1to12, 0));
  const lastWd = last.getUTCDay();
  const offset = (lastWd - weekday0SunTo6Sat + 7) % 7;
  return iso(year, month1to12, last.getUTCDate() - offset);
}

// Anonymous Gregorian Computus for Easter Sunday
function getEasterSundayIso(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

// Accurate astronomical Eid/Islamic lunar holiday lookup (2024–2030) with arithmetic fallback
const ISLAMIC_HOLIDAYS_BY_YEAR: Record<
  number,
  { eidFitr: string; eidAdha: string; maulud: string; ashura: string }
> = {
  2024: { eidFitr: '2024-04-10', eidAdha: '2024-06-16', maulud: '2024-09-15', ashura: '2024-07-16' },
  2025: { eidFitr: '2025-03-31', eidAdha: '2025-06-06', maulud: '2025-09-05', ashura: '2025-07-05' },
  2026: { eidFitr: '2026-03-20', eidAdha: '2026-05-27', maulud: '2026-08-26', ashura: '2026-06-25' },
  2027: { eidFitr: '2027-03-09', eidAdha: '2027-05-16', maulud: '2027-08-15', ashura: '2027-06-15' },
  2028: { eidFitr: '2028-02-26', eidAdha: '2028-05-05', maulud: '2028-08-03', ashura: '2028-06-03' },
  2029: { eidFitr: '2029-02-14', eidAdha: '2029-04-24', maulud: '2029-07-23', ashura: '2029-05-23' },
  2030: { eidFitr: '2030-02-04', eidAdha: '2030-04-13', maulud: '2030-07-12', ashura: '2030-05-12' },
};

function getIslamicDates(year: number) {
  if (ISLAMIC_HOLIDAYS_BY_YEAR[year]) return ISLAMIC_HOLIDAYS_BY_YEAR[year];
  const base = ISLAMIC_HOLIDAYS_BY_YEAR[2026];
  const deltaDays = Math.round((year - 2026) * -10.875);
  const shiftToYear = (d: string) => {
    const shifted = addDaysIso(d, deltaDays);
    return `${year}-${shifted.slice(5)}`;
  };
  return {
    eidFitr: shiftToYear(base.eidFitr),
    eidAdha: shiftToYear(base.eidAdha),
    maulud: shiftToYear(base.maulud),
    ashura: shiftToYear(base.ashura),
  };
}

export function normalizeCountryCode(raw?: string | null): string {
  const val = String(raw || '').trim().toUpperCase();
  if (!val) return '';
  if (val === 'NG' || val === 'NGA' || val.includes('NIGERIA')) return 'NG';
  if (val === 'GH' || val === 'GHA' || val.includes('GHANA')) return 'GH';
  if (val === 'KE' || val === 'KEN' || val.includes('KENYA')) return 'KE';
  if (val === 'ZA' || val === 'ZAF' || val.includes('SOUTH AFRICA')) return 'ZA';
  if (val === 'GB' || val === 'UK' || val.includes('UNITED KINGDOM') || val.includes('BRITAIN')) return 'GB';
  if (val === 'US' || val === 'USA' || val.includes('UNITED STATES') || val.includes('AMERICA')) return 'US';
  if (val === 'CA' || val === 'CAN' || val.includes('CANADA')) return 'CA';
  if (val === 'IN' || val === 'IND' || val.includes('INDIA')) return 'IN';
  if (val === 'INTL' || val.includes('INTERN')) return 'INTL';
  return '';
}

export function detectSchoolCountryCode(school?: Partial<School> | null): string {
  if (!school) return 'GH';
  const explicit = normalizeCountryCode(school.country);
  if (explicit) return explicit;

  const haystack = `${school.address || ''} ${school.district || ''} ${school.name || ''} ${school.currency || ''}`.toLowerCase();
  if (
    haystack.includes('nigeria') ||
    haystack.includes('lagos') ||
    haystack.includes('abuja') ||
    haystack.includes('ibadan') ||
    haystack.includes('kano') ||
    haystack.includes('enugu') ||
    haystack.includes('port harcourt') ||
    haystack.includes('ngn')
  ) {
    return 'NG';
  }
  if (
    haystack.includes('kenya') ||
    haystack.includes('nairobi') ||
    haystack.includes('mombasa') ||
    haystack.includes('kes')
  ) {
    return 'KE';
  }
  if (
    haystack.includes('south africa') ||
    haystack.includes('johannesburg') ||
    haystack.includes('cape town') ||
    haystack.includes('pretoria') ||
    haystack.includes('zar')
  ) {
    return 'ZA';
  }
  if (
    haystack.includes('united kingdom') ||
    haystack.includes('london') ||
    haystack.includes('manchester') ||
    haystack.includes('gbp')
  ) {
    return 'GB';
  }
  if (
    haystack.includes('united states') ||
    haystack.includes('new york') ||
    haystack.includes('california') ||
    haystack.includes('texas')
  ) {
    return 'US';
  }
  if (haystack.includes('canada') || haystack.includes('toronto') || haystack.includes('ontario')) {
    return 'CA';
  }
  if (haystack.includes('india') || haystack.includes('mumbai') || haystack.includes('delhi')) {
    return 'IN';
  }
  return 'GH';
}

export function getCountryMeta(code: string): CountryOption {
  const norm = normalizeCountryCode(code) || 'GH';
  return SUPPORTED_COUNTRIES.find((c) => c.code === norm) || SUPPORTED_COUNTRIES[0];
}

export function getCountryHolidaysForYear(countryCodeInput: string, year: number): CountryHolidayEntry[] {
  const code = normalizeCountryCode(countryCodeInput) || 'GH';
  const meta = getCountryMeta(code);
  const easter = getEasterSundayIso(year);
  const goodFriday = addDaysIso(easter, -2);
  const easterMonday = addDaysIso(easter, 1);
  const islamic = getIslamicDates(year);

  const items: Array<{
    date: string;
    title: string;
    category: HolidayCategory;
    description: string;
  }> = [];

  const push = (date: string, title: string, category: HolidayCategory, description: string) => {
    items.push({ date, title, category, description });
  };

  if (code === 'NG') {
    // Nigeria Public Holidays (Federal Statutory)
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'Federal statutory public holiday marking the start of the calendar year.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'Christian statutory public holiday commemorating the Crucifixion.');
    push(easterMonday, 'Easter Monday', 'public_holiday', 'Christian statutory public holiday following Easter Sunday.');
    push(islamic.eidFitr, 'Eid al-Fitr (Id el-Fitr)', 'public_holiday', 'Federal public holiday celebrating the conclusion of Ramadan fasting (subject to moon sighting).');
    push(addDaysIso(islamic.eidFitr, 1), 'Eid al-Fitr Holiday (Day 2)', 'public_holiday', 'Additional federal public holiday day for Eid al-Fitr celebrations.');
    push(iso(year, 5, 1), "Workers' Day", 'public_holiday', 'National Labour Day honoring Nigerian workers and educators.');
    push(islamic.eidAdha, 'Eid al-Adha (Id el-Kabir / Ileya)', 'public_holiday', 'Federal public holiday observing the Festival of Sacrifice (subject to moon sighting).');
    push(addDaysIso(islamic.eidAdha, 1), 'Eid al-Adha Holiday (Day 2)', 'public_holiday', 'Second day of the Federal Eid al-Adha statutory holiday.');
    push(iso(year, 6, 12), 'Democracy Day', 'public_holiday', 'Nigerian national public holiday commemorating the return and sustenance of democracy.');
    push(islamic.maulud, 'Eid al-Maulud (Id el-Maulud)', 'public_holiday', 'Federal public holiday commemorating the birth of Prophet Muhammad.');
    push(iso(year, 10, 1), 'Independence Day', 'public_holiday', 'National public holiday celebrating Nigeria Independence (October 1, 1960).');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Statutory Christian public holiday celebrating the Nativity.');
    push(iso(year, 12, 26), 'Boxing Day', 'public_holiday', 'Federal public holiday following Christmas Day.');

    // Nigeria Non-Public Holidays & School/National Observances
    push(iso(year, 1, 15), 'Armed Forces Remembrance Day', 'non_public_holiday', 'National observance honoring Nigerian military veterans and fallen heroes. Schools remain in session.');
    push(iso(year, 2, 14), "Valentine's Day", 'non_public_holiday', 'Cultural observance day across communities; regular school classes hold.');
    push(iso(year, 3, 8), "International Women's Day", 'non_public_holiday', 'Global observance celebrating women and girls education and leadership.');
    push(nthWeekdayOfMonth(year, 3, 1, 2), 'Commonwealth Day', 'non_public_holiday', 'Commonwealth member-states observance day; schools remain open.');
    push(addDaysIso(easter, -21), 'Mothering Sunday', 'non_public_holiday', 'Traditional church and family observance celebrating mothers.');
    push(iso(year, 5, 27), "Children's Day (School Observance)", 'non_public_holiday', 'National Children Day in Nigeria — schools typically host parades, march-past, and funfair activities.');
    push(iso(year, 6, 16), 'Day of the African Child', 'non_public_holiday', 'AU continental observance promoting quality education and child welfare.');
    push(nthWeekdayOfMonth(year, 6, 0, 3), "Father's Day", 'non_public_holiday', 'Family observance honoring fathers and guardians.');
    push(iso(year, 7, 6), 'Nigerian Army Day', 'non_public_holiday', 'Commemorative defence observance; non-public working school day.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'UNESCO/national observance recognizing teachers and academic staff.');
    push(iso(year, 11, 1), 'National Youth Day', 'non_public_holiday', 'Nigerian Youth Day observance highlighting youth leadership and civic innovation.');
  } else if (code === 'GH') {
    // Ghana Public Holidays (Statutory Public Holidays Act)
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'Statutory public holiday marking the start of the calendar year.');
    push(iso(year, 1, 7), 'Constitution Day', 'public_holiday', 'Statutory Ghanaian holiday commemorating the coming into force of the 1992 Constitution.');
    push(iso(year, 3, 6), 'Independence Day', 'public_holiday', 'Statutory national holiday celebrating Ghana Independence (March 6, 1957).');
    push(goodFriday, 'Good Friday', 'public_holiday', 'Statutory Christian public holiday before Easter.');
    push(easterMonday, 'Easter Monday', 'public_holiday', 'Statutory Christian public holiday following Easter Sunday.');
    push(islamic.eidFitr, 'Eid al-Fitr', 'public_holiday', 'Statutory public holiday marking the end of Ramadan (subject to moon sighting).');
    push(iso(year, 5, 1), 'May Day (Workers’ Day)', 'public_holiday', 'Statutory public holiday honoring workers across Ghana.');
    push(islamic.eidAdha, 'Eid al-Adha', 'public_holiday', 'Statutory public holiday observing the Feast of Sacrifice.');
    push(iso(year, 8, 4), "Founders' Day", 'public_holiday', 'Statutory holiday honoring the founders of Ghana’s independence struggle.');
    push(iso(year, 9, 21), 'Kwame Nkrumah Memorial Day', 'public_holiday', 'Statutory holiday commemorating Dr. Kwame Nkrumah.');
    push(nthWeekdayOfMonth(year, 12, 5, 1), "Farmers' Day", 'public_holiday', 'Statutory national holiday (first Friday of December) honoring farmers and fishers.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Statutory Christian public holiday.');
    push(iso(year, 12, 26), 'Boxing Day', 'public_holiday', 'Statutory public holiday following Christmas Day.');

    // Ghana Non-Public Holidays & School Observances
    push(iso(year, 2, 14), 'National Chocolate Day', 'non_public_holiday', 'Ghana Tourism Authority cultural celebration promoting made-in-Ghana cocoa; schools open.');
    push(iso(year, 3, 8), "International Women's Day", 'non_public_holiday', 'Global observance celebrating women and girl-child STEM empowerment.');
    push(nthWeekdayOfMonth(year, 5, 0, 2), "Mother's Day", 'non_public_holiday', 'Cultural family observance celebrating mothers.');
    push(iso(year, 5, 25), 'Africa Union (AU) Day', 'non_public_holiday', 'Commemorative day celebrating Pan-African unity (non-statutory working day).');
    push(iso(year, 6, 16), 'Day of the African Child', 'non_public_holiday', 'AU educational observance highlighting child rights and literacy.');
    push(nthWeekdayOfMonth(year, 6, 0, 3), "Father's Day", 'non_public_holiday', 'Family observance honoring fathers.');
    push(iso(year, 7, 1), 'Republic Day (Commemorative)', 'non_public_holiday', 'Commemorative observance marking Ghana attaining Republic status in 1960 (non-public holiday).');
    push(iso(year, 9, 15), 'My First Day at School (GES Observance)', 'non_public_holiday', 'Ghana Education Service welcome event for Kindergarten & Basic 1 learners.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'National observance honoring educators and headteachers.');
    push(iso(year, 11, 20), "World Children's Day", 'non_public_holiday', 'UNICEF global student rights observance.');
  } else if (code === 'KE') {
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'Statutory Kenyan public holiday.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'Statutory Christian public holiday.');
    push(easterMonday, 'Easter Monday', 'public_holiday', 'Statutory Christian public holiday.');
    push(islamic.eidFitr, 'Eid al-Fitr', 'public_holiday', 'Statutory public holiday celebrating the end of Ramadan.');
    push(iso(year, 5, 1), 'Labour Day', 'public_holiday', 'National public holiday honoring Kenyan workers.');
    push(iso(year, 6, 1), 'Madaraka Day', 'public_holiday', 'National holiday commemorating Kenyan internal self-rule (1963).');
    push(islamic.eidAdha, 'Eid al-Adha', 'public_holiday', 'Designated Muslim public holiday observing Eid al-Adha.');
    push(iso(year, 10, 10), 'Mazingira / Utamaduni Day', 'public_holiday', 'Kenyan public holiday celebrating environment and cultural heritage.');
    push(iso(year, 10, 20), 'Mashujaa Day', 'public_holiday', 'Heroes’ Day honoring those who contributed to Kenya’s independence.');
    push(iso(year, 12, 12), 'Jamhuri Day', 'public_holiday', 'Independence & Republic Day national holiday.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Statutory public holiday.');
    push(iso(year, 12, 26), 'Boxing Day', 'public_holiday', 'Statutory public holiday.');
    push(iso(year, 3, 8), "International Women's Day", 'non_public_holiday', 'Non-public global observance.');
    push(iso(year, 6, 16), 'Day of the African Child', 'non_public_holiday', 'Non-public educational observance.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'Observance honoring teachers across Kenya.');
  } else if (code === 'ZA') {
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'South African statutory public holiday.');
    push(iso(year, 3, 21), 'Human Rights Day', 'public_holiday', 'Commemorating human rights and the Sharpeville legacy.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'Statutory Easter public holiday.');
    push(easterMonday, 'Family Day', 'public_holiday', 'Statutory public holiday following Easter Sunday.');
    push(iso(year, 4, 27), 'Freedom Day', 'public_holiday', 'Celebrating the first democratic elections in 1994.');
    push(iso(year, 5, 1), "Workers' Day", 'public_holiday', 'Statutory Labour Day.');
    push(iso(year, 6, 16), 'Youth Day', 'public_holiday', 'Commemorating the 1976 Soweto youth uprising and learners.');
    push(iso(year, 8, 9), "National Women's Day", 'public_holiday', 'Commemorating the 1956 Women’s March.');
    push(iso(year, 9, 24), 'Heritage Day', 'public_holiday', 'Celebrating South Africa’s diverse cultural heritage.');
    push(iso(year, 12, 16), 'Day of Reconciliation', 'public_holiday', 'Statutory national reconciliation holiday.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Statutory public holiday.');
    push(iso(year, 12, 26), 'Day of Goodwill', 'public_holiday', 'Statutory public holiday.');
    push(iso(year, 7, 18), 'Nelson Mandela International Day', 'non_public_holiday', 'Non-public civic service & education observance.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'Non-public observance honoring educators.');
  } else if (code === 'GB') {
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'UK Bank Holiday.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'UK Bank Holiday.');
    push(easterMonday, 'Easter Monday', 'public_holiday', 'England, Wales & NI Bank Holiday.');
    push(nthWeekdayOfMonth(year, 5, 1, 1), 'Early May Bank Holiday', 'public_holiday', 'First Monday in May Bank Holiday.');
    push(lastWeekdayOfMonth(year, 5, 1), 'Spring Bank Holiday', 'public_holiday', 'Last Monday in May Bank Holiday.');
    push(lastWeekdayOfMonth(year, 8, 1), 'Summer Bank Holiday', 'public_holiday', 'Last Monday in August Bank Holiday.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'UK Bank Holiday.');
    push(iso(year, 12, 26), 'Boxing Day', 'public_holiday', 'UK Bank Holiday.');
    push(iso(year, 3, 6), 'World Book Day (UK Schools)', 'non_public_holiday', 'Widely celebrated across UK primary & secondary schools.');
    push(iso(year, 11, 11), 'Remembrance Day', 'non_public_holiday', 'Non-public national observance with two-minute silence.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'Non-public educational observance.');
  } else if (code === 'US') {
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'US Federal public holiday.');
    push(nthWeekdayOfMonth(year, 1, 1, 3), 'Martin Luther King Jr. Day', 'public_holiday', 'Federal holiday honoring Dr. Martin Luther King Jr.');
    push(nthWeekdayOfMonth(year, 2, 1, 3), "Presidents' Day", 'public_holiday', 'Federal holiday honoring US Presidents.');
    push(lastWeekdayOfMonth(year, 5, 1), 'Memorial Day', 'public_holiday', 'Federal holiday honoring fallen military personnel.');
    push(iso(year, 6, 19), 'Juneteenth National Independence Day', 'public_holiday', 'Federal holiday commemorating emancipation.');
    push(iso(year, 7, 4), 'Independence Day', 'public_holiday', 'US Federal Fourth of July holiday.');
    push(nthWeekdayOfMonth(year, 9, 1, 1), 'Labor Day', 'public_holiday', 'Federal holiday honoring workers.');
    push(iso(year, 11, 11), 'Veterans Day', 'public_holiday', 'Federal holiday honoring military veterans.');
    push(nthWeekdayOfMonth(year, 11, 4, 4), 'Thanksgiving Day', 'public_holiday', 'Federal holiday (4th Thursday of November).');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'US Federal public holiday.');
    push(iso(year, 2, 14), "Valentine's Day", 'non_public_holiday', 'Cultural observance; school classes open.');
    push(nthWeekdayOfMonth(year, 5, 2, 1), 'National Teacher Appreciation Day', 'non_public_holiday', 'US school observance celebrating educators.');
    push(iso(year, 10, 31), 'Halloween (School Observance)', 'non_public_holiday', 'Cultural autumn observance.');
  } else if (code === 'CA') {
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'Canadian statutory holiday.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'Canadian statutory holiday.');
    push(iso(year, 7, 1), 'Canada Day', 'public_holiday', 'National statutory holiday.');
    push(nthWeekdayOfMonth(year, 9, 1, 1), 'Labour Day', 'public_holiday', 'Canadian statutory holiday.');
    push(iso(year, 9, 30), 'National Day for Truth and Reconciliation', 'public_holiday', 'Federal statutory holiday.');
    push(nthWeekdayOfMonth(year, 10, 1, 2), 'Thanksgiving Day', 'public_holiday', 'Canadian Thanksgiving holiday.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Canadian statutory holiday.');
    push(iso(year, 12, 26), 'Boxing Day', 'public_holiday', 'Canadian holiday.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'Non-public educational observance.');
  } else if (code === 'IN') {
    push(iso(year, 1, 26), 'Republic Day', 'public_holiday', 'National gazetted public holiday.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'Gazetted public holiday.');
    push(islamic.eidFitr, 'Id-ul-Fitr', 'public_holiday', 'Gazetted holiday.');
    push(islamic.eidAdha, 'Id-ul-Zuha (Bakrid)', 'public_holiday', 'Gazetted holiday.');
    push(iso(year, 8, 15), 'Independence Day', 'public_holiday', 'National gazetted public holiday.');
    push(iso(year, 10, 2), 'Gandhi Jayanti', 'public_holiday', 'National gazetted holiday.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Gazetted holiday.');
    push(iso(year, 9, 5), "Teachers' Day (India)", 'non_public_holiday', 'Non-public school celebration honoring Dr. Sarvepalli Radhakrishnan.');
    push(iso(year, 11, 14), "Children's Day (Bal Diwas)", 'non_public_holiday', 'Non-public school observance celebrating students.');
  } else {
    // International / Global
    push(iso(year, 1, 1), "New Year's Day", 'public_holiday', 'International calendar public holiday.');
    push(goodFriday, 'Good Friday', 'public_holiday', 'International Christian observance & public holiday.');
    push(easterMonday, 'Easter Monday', 'public_holiday', 'International public holiday.');
    push(iso(year, 5, 1), 'International Workers’ Day', 'public_holiday', 'Global Labour Day.');
    push(iso(year, 12, 25), 'Christmas Day', 'public_holiday', 'Public holiday.');
    push(iso(year, 12, 26), 'Boxing Day', 'public_holiday', 'Public holiday.');
    push(iso(year, 1, 24), 'International Day of Education', 'non_public_holiday', 'UNESCO observance celebrating learning and access.');
    push(iso(year, 3, 8), "International Women's Day", 'non_public_holiday', 'Global observance.');
    push(iso(year, 6, 5), 'World Environment Day', 'non_public_holiday', 'UN educational observance on sustainability.');
    push(iso(year, 10, 5), "World Teachers' Day", 'non_public_holiday', 'UNESCO observance honoring teachers.');
    push(iso(year, 11, 20), "World Children's Day", 'non_public_holiday', 'UNICEF observance.');
  }

  return items
    .map((item, idx) => ({
      id: `holiday-${code}-${year}-${item.date}-${idx}`,
      date: item.date,
      title: item.title,
      category: item.category,
      countryCode: code,
      countryName: meta.name,
      description: item.description,
      schoolImpact:
        item.category === 'public_holiday'
          ? ('School Closed (Statutory)' as const)
          : ('School Open / Observance' as const),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function findHolidayOnDate(countryCode: string, isoDate: string): CountryHolidayEntry | null {
  if (!isoDate || isoDate.length < 4) return null;
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isFinite(year)) return null;
  const holidays = getCountryHolidaysForYear(countryCode, year);
  return holidays.find((h) => h.date === isoDate && h.category === 'public_holiday') || holidays.find((h) => h.date === isoDate) || null;
}
