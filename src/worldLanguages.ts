export type LanguageRegion =
  | 'Ghana & West Africa'
  | 'Africa'
  | 'Europe'
  | 'Asia'
  | 'Middle East'
  | 'Americas'
  | 'Oceania'
  | 'Global & Classical';

export interface WorldLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  badge: string;
  region: LanguageRegion;
  dir: 'ltr' | 'rtl';
  description?: string;
}

const RAW_WORLD_LANGUAGES: Array<
  [code: string, label: string, nativeLabel: string, region: LanguageRegion, dir?: 'ltr' | 'rtl']
> = [
  // Global & English variants + Constructed/Classical
  ['en', 'English', 'English', 'Global & Classical'],
  ['en-GB', 'English (United Kingdom)', 'English (UK)', 'Europe'],
  ['eo', 'Esperanto', 'Esperanto', 'Global & Classical'],
  ['ia', 'Interlingua', 'Interlingua', 'Global & Classical'],
  ['ie', 'Interlingue', 'Interlingue', 'Global & Classical'],
  ['io', 'Ido', 'Ido', 'Global & Classical'],
  ['la', 'Latin', 'Latina', 'Global & Classical'],
  ['vo', 'Volapük', 'Volapük', 'Global & Classical'],

  // Ghana & West Africa
  ['tw', 'Twi (Akan)', 'Asante Twi / Akuapem Twi', 'Ghana & West Africa'],
  ['ak', 'Akan', 'Akan', 'Ghana & West Africa'],
  ['fat', 'Fante (Akan)', 'Mfantse', 'Ghana & West Africa'],
  ['gaa', 'Ga', 'Gã', 'Ghana & West Africa'],
  ['ee', 'Ewe', 'Eʋegbe', 'Ghana & West Africa'],
  ['dag', 'Dagbani', 'Dagbanli', 'Ghana & West Africa'],
  ['dga', 'Dagaare', 'Dagaare', 'Ghana & West Africa'],
  ['gur', 'Frafra (Gurenɛ)', 'Gurenɛ', 'Ghana & West Africa'],
  ['nzi', 'Nzema', 'Nzema', 'Ghana & West Africa'],
  ['ha', 'Hausa', 'Harshen Hausa', 'Ghana & West Africa'],
  ['yo', 'Yoruba', 'Èdè Yorùbá', 'Ghana & West Africa'],
  ['ig', 'Igbo', 'Asụsụ Igbo', 'Ghana & West Africa'],
  ['ff', 'Fula (Fulfulde)', 'Fulfulde / Pulaar', 'Ghana & West Africa'],
  ['wo', 'Wolof', 'Wollof', 'Ghana & West Africa'],
  ['bm', 'Bambara', 'Bamanankan', 'Ghana & West Africa'],
  ['kr', 'Kanuri', 'Kanuri', 'Ghana & West Africa'],

  // Rest of Africa
  ['sw', 'Swahili', 'Kiswahili', 'Africa'],
  ['am', 'Amharic', 'አማርኛ', 'Africa'],
  ['ti', 'Tigrinya', 'ትግርኛ', 'Africa'],
  ['om', 'Oromo', 'Afaan Oromoo', 'Africa'],
  ['so', 'Somali', 'Soomaaliga', 'Africa'],
  ['aa', 'Afar', 'Afaraf', 'Africa'],
  ['af', 'Afrikaans', 'Afrikaans', 'Africa'],
  ['zu', 'Zulu', 'isiZulu', 'Africa'],
  ['xh', 'Xhosa', 'isiXhosa', 'Africa'],
  ['st', 'Southern Sotho', 'Sesotho', 'Africa'],
  ['tn', 'Tswana', 'Setswana', 'Africa'],
  ['ss', 'Swati', 'SiSwati', 'Africa'],
  ['ve', 'Venda', 'Tshivenḓa', 'Africa'],
  ['ts', 'Tsonga', 'Xitsonga', 'Africa'],
  ['nr', 'South Ndebele', 'isiNdebele', 'Africa'],
  ['nd', 'North Ndebele', 'isiNdebele', 'Africa'],
  ['sn', 'Shona', 'chiShona', 'Africa'],
  ['ny', 'Chichewa / Nyanja', 'ChiCheŵa', 'Africa'],
  ['rw', 'Kinyarwanda', 'Ikinyarwanda', 'Africa'],
  ['rn', 'Kirundi', 'Ikirundi', 'Africa'],
  ['lg', 'Ganda (Luganda)', 'Luganda', 'Africa'],
  ['ln', 'Lingala', 'Lingála', 'Africa'],
  ['kg', 'Kongo', 'Kikongo', 'Africa'],
  ['lu', 'Luba-Katanga', 'Kiluba', 'Africa'],
  ['ki', 'Kikuyu', 'Gĩkũyũ', 'Africa'],
  ['mg', 'Malagasy', 'Malagasy', 'Africa'],
  ['sg', 'Sango', 'Yângâ tî sängö', 'Africa'],
  ['hz', 'Herero', 'Otjiherero', 'Africa'],
  ['ng', 'Ndonga', 'Owambo', 'Africa'],
  ['kj', 'Kuanyama', 'Kuanyama', 'Africa'],
  ['ber', 'Tamazight (Amazigh)', 'ⵜⴰⵎⴰⵣⵉⵖⵜ', 'Africa'],

  // Europe
  ['fr', 'French', 'Français', 'Europe'],
  ['es', 'Spanish', 'Español', 'Europe'],
  ['de', 'German', 'Deutsch', 'Europe'],
  ['pt', 'Portuguese', 'Português', 'Europe'],
  ['it', 'Italian', 'Italiano', 'Europe'],
  ['nl', 'Dutch', 'Nederlands', 'Europe'],
  ['ru', 'Russian', 'Русский', 'Europe'],
  ['pl', 'Polish', 'Polski', 'Europe'],
  ['uk', 'Ukrainian', 'Українська', 'Europe'],
  ['ro', 'Romanian', 'Română', 'Europe'],
  ['el', 'Greek', 'Ελληνικά', 'Europe'],
  ['cs', 'Czech', 'Čeština', 'Europe'],
  ['hu', 'Hungarian', 'Magyar', 'Europe'],
  ['sv', 'Swedish', 'Svenska', 'Europe'],
  ['da', 'Danish', 'Dansk', 'Europe'],
  ['fi', 'Finnish', 'Suomi', 'Europe'],
  ['no', 'Norwegian', 'Norsk', 'Europe'],
  ['nb', 'Norwegian Bokmål', 'Norsk bokmål', 'Europe'],
  ['nn', 'Norwegian Nynorsk', 'Norsk nynorsk', 'Europe'],
  ['sk', 'Slovak', 'Slovenčina', 'Europe'],
  ['bg', 'Bulgarian', 'Български', 'Europe'],
  ['hr', 'Croatian', 'Hrvatski', 'Europe'],
  ['sr', 'Serbian', 'Српски', 'Europe'],
  ['bs', 'Bosnian', 'Bosanski', 'Europe'],
  ['sl', 'Slovenian', 'Slovenščina', 'Europe'],
  ['et', 'Estonian', 'Eesti', 'Europe'],
  ['lv', 'Latvian', 'Latviešu', 'Europe'],
  ['lt', 'Lithuanian', 'Lietuvių', 'Europe'],
  ['is', 'Icelandic', 'Íslenska', 'Europe'],
  ['ga', 'Irish', 'Gaeilge', 'Europe'],
  ['gd', 'Scottish Gaelic', 'Gàidhlig', 'Europe'],
  ['cy', 'Welsh', 'Cymraeg', 'Europe'],
  ['gv', 'Manx', 'Gaelg', 'Europe'],
  ['kw', 'Cornish', 'Kernewek', 'Europe'],
  ['br', 'Breton', 'Brezhoneg', 'Europe'],
  ['eu', 'Basque', 'Euskara', 'Europe'],
  ['ca', 'Catalan', 'Català', 'Europe'],
  ['gl', 'Galician', 'Galego', 'Europe'],
  ['oc', 'Occitan', 'Occitan', 'Europe'],
  ['an', 'Aragonese', 'Aragonés', 'Europe'],
  ['co', 'Corsican', 'Corsu', 'Europe'],
  ['sc', 'Sardinian', 'Sardu', 'Europe'],
  ['rm', 'Romansh', 'Rumantsch', 'Europe'],
  ['lb', 'Luxembourgish', 'Lëtzebuergesch', 'Europe'],
  ['fy', 'Western Frisian', 'Frysk', 'Europe'],
  ['fo', 'Faroese', 'Føroyskt', 'Europe'],
  ['mt', 'Maltese', 'Malti', 'Europe'],
  ['sq', 'Albanian', 'Shqip', 'Europe'],
  ['mk', 'Macedonian', 'Македонски', 'Europe'],
  ['be', 'Belarusian', 'Беларуская', 'Europe'],
  ['se', 'Northern Sami', 'Davvisámegiella', 'Europe'],
  ['wa', 'Walloon', 'Walon', 'Europe'],
  ['li', 'Limburgish', 'Limburgs', 'Europe'],
  ['cu', 'Church Slavonic', 'Словѣньскъ', 'Europe'],
  ['av', 'Avaric', 'Авар мацӀ', 'Europe'],
  ['ce', 'Chechen', 'Нохчийн мотт', 'Europe'],
  ['cv', 'Chuvash', 'Чăваш чĕлхи', 'Europe'],
  ['kv', 'Komi', 'Коми кыв', 'Europe'],
  ['os', 'Ossetian', 'Ирон æвзаг', 'Europe'],
  ['ba', 'Bashkir', 'Башҡорт теле', 'Europe'],
  ['tt', 'Tatar', 'Татар теле', 'Europe'],

  // Middle East & RTL Languages
  ['ar', 'Arabic', 'العربية', 'Middle East', 'rtl'],
  ['he', 'Hebrew', 'עברית', 'Middle East', 'rtl'],
  ['fa', 'Persian (Farsi)', 'فارسی', 'Middle East', 'rtl'],
  ['prs', 'Dari (Afghan Persian)', 'دری', 'Middle East', 'rtl'],
  ['tr', 'Turkish', 'Türkçe', 'Middle East'],
  ['ku', 'Kurdish (Kurmanji)', 'Kurdî', 'Middle East'],
  ['ckb', 'Kurdish (Sorani)', 'کوردی سۆرانی', 'Middle East', 'rtl'],
  ['yi', 'Yiddish', 'ייִדיש', 'Middle East', 'rtl'],
  ['az', 'Azerbaijani', 'Azərbaycan dili', 'Middle East'],
  ['hy', 'Armenian', 'Հայերեն', 'Middle East'],
  ['ka', 'Georgian', 'ქართული', 'Middle East'],
  ['ab', 'Abkhazian', 'Аҧсуа бызшәа', 'Middle East'],

  // Asia
  ['zh', 'Chinese (Simplified)', '中文 (简体)', 'Asia'],
  ['zh-TW', 'Chinese (Traditional)', '中文 (繁體)', 'Asia'],
  ['yue', 'Cantonese', '廣東話 / 粵語', 'Asia'],
  ['ja', 'Japanese', '日本語', 'Asia'],
  ['ko', 'Korean', '한국어', 'Asia'],
  ['hi', 'Hindi', 'हिन्दी', 'Asia'],
  ['bn', 'Bengali', 'বাংলা', 'Asia'],
  ['ur', 'Urdu', 'اردو', 'Asia', 'rtl'],
  ['pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'Asia'],
  ['te', 'Telugu', 'తెలుగు', 'Asia'],
  ['mr', 'Marathi', 'मराठी', 'Asia'],
  ['ta', 'Tamil', 'தமிழ்', 'Asia'],
  ['gu', 'Gujarati', 'ગુજરાતી', 'Asia'],
  ['kn', 'Kannada', 'ಕನ್ನಡ', 'Asia'],
  ['ml', 'Malayalam', 'മലയാളം', 'Asia'],
  ['or', 'Odia (Oriya)', 'ଓଡ଼ିଆ', 'Asia'],
  ['as', 'Assamese', 'অসমীয়া', 'Asia'],
  ['ne', 'Nepali', 'नेपाली', 'Asia'],
  ['si', 'Sinhala', 'සිංහල', 'Asia'],
  ['sa', 'Sanskrit', 'संस्कृतम्', 'Asia'],
  ['sd', 'Sindhi', 'سنڌي', 'Asia', 'rtl'],
  ['ks', 'Kashmiri', 'कॉशुर / کٲشُر', 'Asia', 'rtl'],
  ['bh', 'Bihari / Bhojpuri', 'भोजपुरी', 'Asia'],
  ['pi', 'Pali', 'पालि', 'Asia'],
  ['mai', 'Maithili', 'मैथिली', 'Asia'],
  ['dv', 'Dhivehi (Maldivian)', 'ދިވެހި', 'Asia', 'rtl'],
  ['th', 'Thai', 'ไทย', 'Asia'],
  ['vi', 'Vietnamese', 'Tiếng Việt', 'Asia'],
  ['id', 'Indonesian', 'Bahasa Indonesia', 'Asia'],
  ['ms', 'Malay', 'Bahasa Melayu', 'Asia'],
  ['tl', 'Tagalog / Filipino', 'Tagalog / Filipino', 'Asia'],
  ['fil', 'Filipino', 'Filipino', 'Asia'],
  ['jv', 'Javanese', 'Basa Jawa', 'Asia'],
  ['su', 'Sundanese', 'Basa Sunda', 'Asia'],
  ['ceb', 'Cebuano', 'Sinugboanon', 'Asia'],
  ['ilo', 'Ilocano', 'Ilokano', 'Asia'],
  ['my', 'Burmese (Myanmar)', 'မြန်မာစာ', 'Asia'],
  ['km', 'Khmer (Cambodian)', 'ភាសាខ្មែរ', 'Asia'],
  ['lo', 'Lao', 'ພາສາລາວ', 'Asia'],
  ['hmn', 'Hmong', 'Hmoob', 'Asia'],
  ['mn', 'Mongolian', 'Монгол хэл', 'Asia'],
  ['kk', 'Kazakh', 'Қазақ тілі', 'Asia'],
  ['uz', 'Uzbek', 'Oʻzbekcha', 'Asia'],
  ['ky', 'Kyrgyz', 'Кыргызча', 'Asia'],
  ['tg', 'Tajik', 'Тоҷикӣ', 'Asia'],
  ['tk', 'Turkmen', 'Türkmençe', 'Asia'],
  ['ug', 'Uyghur', 'ئۇيغۇرچە', 'Asia', 'rtl'],
  ['ps', 'Pashto', 'پښتو', 'Asia', 'rtl'],
  ['bo', 'Tibetan', 'བོད་ཡིག', 'Asia'],
  ['dz', 'Dzongkha (Bhutanese)', 'རྫོང་ཁ', 'Asia'],
  ['ii', 'Sichuan Yi', 'ꆈꌠ꒿', 'Asia'],
  ['za', 'Zhuang', 'Sawcuengh', 'Asia'],

  // Americas
  ['es-419', 'Spanish (Latin America)', 'Español (Latinoamérica)', 'Americas'],
  ['pt-BR', 'Portuguese (Brazil)', 'Português (Brasil)', 'Americas'],
  ['fr-CA', 'French (Canada)', 'Français (Canada)', 'Americas'],
  ['qu', 'Quechua', 'Runa Simi', 'Americas'],
  ['gn', 'Guarani', "Avañe'ẽ", 'Americas'],
  ['ay', 'Aymara', 'Aymar aru', 'Americas'],
  ['ht', 'Haitian Creole', 'Kreyòl ayisyen', 'Americas'],
  ['kl', 'Greenlandic (Kalaallisut)', 'Kalaallisut', 'Americas'],
  ['iu', 'Inuktitut', 'ᐃᓄᒃᑎᑐᑦ', 'Americas'],
  ['ik', 'Inupiaq', 'Iñupiatun', 'Americas'],
  ['nv', 'Navajo', 'Diné bizaad', 'Americas'],
  ['oj', 'Ojibwe', 'Anishinaabemowin', 'Americas'],
  ['cr', 'Cree', 'ᓀᐦᐃᔭᐍᐏᐣ', 'Americas'],
  ['pap', 'Papiamento', 'Papiamentu', 'Americas'],

  // Oceania & Pacific
  ['mi', 'Māori', 'Te Reo Māori', 'Oceania'],
  ['sm', 'Samoan', "Gagana fa'a Sāmoa", 'Oceania'],
  ['to', 'Tongan', 'Lea faka-Tonga', 'Oceania'],
  ['fj', 'Fijian', 'Vosa Vakaviti', 'Oceania'],
  ['ty', 'Tahitian', 'Reo Tahiti', 'Oceania'],
  ['tpi', 'Tok Pisin (Papua New Guinea)', 'Tok Pisin', 'Oceania'],
  ['bi', 'Bislama', 'Bislama', 'Oceania'],
  ['ho', 'Hiri Motu', 'Hiri Motu', 'Oceania'],
  ['mh', 'Marshallese', 'Kajin M̧ajeļ', 'Oceania'],
  ['na', 'Nauruan', 'Dorerin Naoero', 'Oceania'],
  ['ch', 'Chamorro', "Finu' Chamorro", 'Oceania'],
  ['haw', 'Hawaiian', 'ʻŌlelo Hawaiʻi', 'Oceania'],
];

const seenCodes = new Set<string>();
export const WORLD_LANGUAGES: WorldLanguageOption[] = RAW_WORLD_LANGUAGES.filter(([code]) => {
  if (seenCodes.has(code)) return false;
  seenCodes.add(code);
  return true;
}).map(([code, label, nativeLabel, region, dir]) => ({
  code,
  label,
  nativeLabel,
  badge: code.toUpperCase(),
  region,
  dir: dir || 'ltr',
  description: `${label} (${nativeLabel}) — ${region}`,
}));

export const WORLD_LANGUAGE_CODES: Set<string> = new Set(WORLD_LANGUAGES.map((l) => l.code));

export const WORLD_LANGUAGE_MAP: Record<string, WorldLanguageOption> = Object.fromEntries(
  WORLD_LANGUAGES.map((l) => [l.code, l])
);

export const LANGUAGE_REGIONS: LanguageRegion[] = [
  'Ghana & West Africa',
  'Africa',
  'Europe',
  'Asia',
  'Middle East',
  'Americas',
  'Oceania',
  'Global & Classical',
];

export function isSupportedWorldLanguage(code: string): boolean {
  if (!code || typeof code !== 'string') return false;
  if (WORLD_LANGUAGE_CODES.has(code)) return true;
  const trimmed = code.trim();
  if (WORLD_LANGUAGE_CODES.has(trimmed)) return true;
  return false;
}

export function getWorldLanguageMeta(code: string): WorldLanguageOption {
  return WORLD_LANGUAGE_MAP[code] || WORLD_LANGUAGE_MAP['en'];
}
