// Holiday Forge v1.15 — SillyTavern extension
// Generate, track and inject in-world holidays. Per-chat state, theme-adaptive, mobile-first, EN/RU.

// No static imports from SillyTavern internals (paths/exports change between versions and a failed import
// silently kills the whole extension). Everything comes from the global SillyTavern context.
let ctxCache = null;
let ctxAt = 0;
const getContext = () => {
    const now = performance.now();
    if (!ctxCache || now - ctxAt > 250) { ctxCache = globalThis.SillyTavern.getContext(); ctxAt = now; }
    return ctxCache;
};
const dropCtx = () => { ctxCache = null; };
let stModule = null;
import('../../../../script.js').then((m) => { stModule = m; }).catch(() => {});
let extMod = null;
import('../../../extensions.js').then((m) => { extMod = m; }).catch(() => {});
const ES_FALLBACK = {};
const ES = () => getContext().extensionSettings || extMod?.extension_settings || ES_FALLBACK;
const saveSettingsDebounced = () => { (getContext().saveSettingsDebounced || stModule?.saveSettingsDebounced)?.(); };

const VERSION = '1.16.0';
const MODULE = 'holidayForge';
const META = 'holidayForge';
const PROMPT_KEY = 'HOLIDAY_FORGE';

const TYPES = {
    religious: { fa: 'fa-church', color: '#e0b04a' },
    cultural: { fa: 'fa-masks-theater', color: '#d9718f' },
    seasonal: { fa: 'fa-leaf', color: '#5fb87a' },
    personal: { fa: 'fa-cake-candles', color: '#7aa2f7' },
};

// Holiday icons (Font Awesome 6 free, bundled with SillyTavern). The LLM picks a word from this list.
const ICONS = {
    tree: 'fa-tree', snow: 'fa-snowflake', star: 'fa-star', egg: 'fa-egg', sun: 'fa-sun', heart: 'fa-heart',
    flower: 'fa-seedling', shield: 'fa-shield-halved', flag: 'fa-flag', ghost: 'fa-ghost', moon: 'fa-moon',
    leaf: 'fa-leaf', wheat: 'fa-wheat-awn', fire: 'fa-fire', bell: 'fa-bell', church: 'fa-church', cross: 'fa-cross',
    dove: 'fa-dove', gift: 'fa-gift', glass: 'fa-champagne-glasses', music: 'fa-music', mask: 'fa-masks-theater',
    ring: 'fa-ring', cake: 'fa-cake-candles', book: 'fa-book', crown: 'fa-crown', work: 'fa-briefcase',
    school: 'fa-graduation-cap', beach: 'fa-umbrella-beach', candy: 'fa-candy-cane', mug: 'fa-mug-hot',
    skull: 'fa-skull', feather: 'fa-feather', cookie: 'fa-cookie', tent: 'fa-campground', pray: 'fa-hands-praying',
    drum: 'fa-drum', fish: 'fa-fish', gem: 'fa-gem', dragon: 'fa-dragon', wizard: 'fa-hat-wizard', anchor: 'fa-anchor',
};
const ICON_WORDS = Object.keys(ICONS);

function iconKey(v) {
    const x = String(v || '').trim().toLowerCase().replace(/^fa-/, '');
    if (ICONS[x]) return x;
    const hit = Object.entries(ICONS).find(([, fa]) => fa === `fa-${x}`);
    return hit ? hit[0] : '';
}

const ICON_BY_NAME = [
    [/(нов(ый|ого|ым)\s+год|new\s*year|hogmanay|сочельник)/i, 'tree'],
    [/(рождеств|christmas|xmas|yule|святки)/i, 'star'],
    [/(пасх|easter)/i, 'egg'],
    [/(маслениц|pancake|shrovetide)/i, 'sun'],
    [/(валентин|valentine|влюбл|любов|love)/i, 'heart'],
    [/(8\s*марта|женск|women|mother|матер)/i, 'flower'],
    [/(защитник|отечеств|defender|veteran|воин|war|battle|битв|войн)/i, 'shield'],
    [/(независим|единств|independence|national|republic|конституц|founding|основан)/i, 'flag'],
    [/(хэллоуин|halloween|самайн|samhain|мертв|мёртв|dead|spirit|дух)/i, 'ghost'],
    [/(купал|солнцеворот|солнцестоя|midsummer|solstice|bonfire|костер|костёр)/i, 'fire'],
    [/(урожа|жатв|harvest|осенин|thanksgiving|grain|зерн)/i, 'wheat'],
    [/(луна|лунн|moon|night|ночь|рамадан|ramadan|пост\b|fast|lent)/i, 'moon'],
    [/(зим|winter|snow|снег|мороз|frost)/i, 'snow'],
    [/(свадьб|венчан|wedding|годовщин|anniversary)/i, 'ring'],
    [/(день\s*рожд|именин|birthday)/i, 'cake'],
    [/(знани|выпускн|школ|академ|university|graduation|school)/i, 'school'],
    [/(корпоратив|работ|офис|corporate|guild|гильд|trade|торг)/i, 'work'],
    [/(вечеринк|party|бал\b|ball\b|пир\b|feast|банкет|banquet)/i, 'glass'],
    [/(концерт|фестивал|concert|festival|музык|песн|song)/i, 'music'],
    [/(маскарад|карнавал|carnival|masquerade|театр)/i, 'mask'],
    [/(поминк|поминал|память|memorial|funeral|похорон|remembrance)/i, 'feather'],
    [/(молитв|prayer|pray|храм|temple|святы|holy|sacred|божеств|god|богин|goddess)/i, 'pray'],
    [/(корон|coron|королев|король|king|queen|imperial|император)/i, 'crown'],
    [/(море|sea|ocean|рыб|fisher|корабл|harbor|порт)/i, 'anchor'],
    [/(дракон|dragon)/i, 'dragon'],
    [/(магия|magic|маг\b|wizard|arcane|колдов)/i, 'wizard'],
    [/(поездк|путешеств|пикник|trip|picnic|вылазк|pilgrim|паломн)/i, 'tent'],
    [/(чаепит|посиделк|tea\b)/i, 'mug'],
    [/(подар|gift)/i, 'gift'],
    [/(книг|book|scholar|learning|library)/i, 'book'],
];
const ICON_BY_TYPE = { religious: 'church', cultural: 'mask', seasonal: 'leaf', personal: 'cake' };

function holidayIcon(h) {
    if (!h) return 'fa-calendar-days';
    if (h.icon && ICONS[h.icon]) return ICONS[h.icon];
    const name = `${h.name || ''} ${h.description || ''}`;
    for (const [re, k] of ICON_BY_NAME) if (re.test(name)) return ICONS[k];
    return ICONS[ICON_BY_TYPE[h.type]] || 'fa-star';
}

const hIcon = (h) => `<i class="fa-solid ${holidayIcon(h)}"></i>`;

const GREGORIAN = [
    ['January', 31], ['February', 28], ['March', 31], ['April', 30], ['May', 31], ['June', 30],
    ['July', 31], ['August', 31], ['September', 30], ['October', 31], ['November', 30], ['December', 31],
];
const GREG_RU = [
    ['Январь', 'января'], ['Февраль', 'февраля'], ['Март', 'марта'], ['Апрель', 'апреля'], ['Май', 'мая'], ['Июнь', 'июня'],
    ['Июль', 'июля'], ['Август', 'августа'], ['Сентябрь', 'сентября'], ['Октябрь', 'октября'], ['Ноябрь', 'ноября'], ['Декабрь', 'декабря'],
];

const STYLE_PROMPTS = {
    balanced: 'Balanced mix of grand festivals and small everyday observances.',
    grounded: 'Realistic, grounded and culturally plausible; avoid anything over-the-top.',
    whimsical: 'Playful, colorful and imaginative, with quirky customs.',
    solemn: 'Serious, ceremonial and reverent in tone, with weighty traditions.',
};

const DEFAULTS = {
    enabled: true,
    lang: 'auto',
    genLang: 'chat',
    apiProfile: '',
    useLore: false,
    inject: true,
    depth: 2,
    frequency: 1,
    tokenBudget: 200,
    window: 14,
    maxItems: 3,
    dateFormat: 'DMY',
    offset: 0,
    flow: 0,
    style: 'balanced',
    count: 8,
    strip: true,
    tracker: 'last',
    dateFollow: 'local',
    dateAiEvery: 10,
    horaeSync: true,
    tagSync: true,
    timeTrack: 'ai',
    timeEvery: 1,
    dateTags: 'RP_DATE, STORY_DATE',
    datePriority: 'horae',
    topLayer: false,
    loreMode: 'active',
    loreBooks: [],
    trackerPos: 'top',
    toast: true,
    autoGenerate: false,
    defaultProfile: 'default',
    profiles: {},
};

/* ------------------------------------------------------------------- i18n */

const L = {
    en: {
        tab_overview: 'Overview', tab_holidays: 'Holidays', tab_history: 'History', tab_profiles: 'Profiles', tab_settings: 'Settings',
        type_religious: 'religious', type_cultural: 'cultural', type_seasonal: 'seasonal', type_personal: 'personal',
        style_balanced: 'balanced', style_grounded: 'grounded', style_whimsical: 'whimsical', style_solemn: 'solemn',
        all: 'All', today: 'Today', tomorrow: 'Tomorrow', in_days: (n) => `in ${n}d`,
        u_days: 'days', u_hours: 'hours', u_min: 'min', s_d: 'd', s_h: 'h', s_m: 'm', cd_note: 'exact time until it starts',
        no_holidays: 'No holidays in this chat yet.', gen_first: 'Generate holidays',
        scene_ideas: '<i class="fa-solid fa-lightbulb"></i> Scene ideas', thinking: '<i class="fa-solid fa-hourglass-half"></i> Thinking…', next3: 'Next 3', nothing_upcoming: 'Nothing upcoming.',
        clock: 'In-world date:', day: 'Day', month: 'Month', year: 'Year', hour: 'Hour',
        set_date: 'Set date', plus1: '+1 day', plus7: '+7 days',
        edit: '<i class="fa-solid fa-pen"></i> Edit', hide: '<i class="fa-solid fa-eye-slash"></i> Hide', show: '<i class="fa-solid fa-eye"></i> Show', del: '<i class="fa-solid fa-trash"></i> Delete', hidden: 'hidden',
        src_manual: '<i class="fa-solid fa-pen-nib"></i> manual', src_generated: '<i class="fa-solid fa-wand-magic-sparkles"></i> generated', src_lorebook: '<i class="fa-solid fa-book-open"></i> lorebook',
        traditions: 'Traditions', tone: 'Tone', description: 'Description',
        gen_h: '<i class="fa-solid fa-wand-magic-sparkles"></i> Generate with LLM', gen_ph: 'Optional: e.g. harvest festivals, a holiday for the elves, something tied to the war…',
        count: 'Count', generate: '<i class="fa-solid fa-wand-magic-sparkles"></i> Generate', generating: '<i class="fa-solid fa-hourglass-half"></i> Generating…', add_own: '<i class="fa-solid fa-plus"></i> Add own', scan_lore: '<i class="fa-solid fa-book-open"></i> Scan lorebook',
        api_profile: 'API profile', api_current: 'Current connection', api_missing: 'Connection Manager extension not found or has no profiles.',
        nothing_here: 'Nothing here.', new_holiday: '<i class="fa-solid fa-plus"></i> New holiday', edit_holiday: '<i class="fa-solid fa-pen"></i> Edit holiday',
        name: 'Name', year_opt: 'Year (optional, one-off)', type: 'Type', save: '<i class="fa-solid fa-floppy-disk"></i> Save', cancel: 'Cancel',
        tone_ph: 'e.g. joyful, solemn', editor_note: 'Saved entries become manual and override generated ones with the same name.',
        scan_chat: '<i class="fa-solid fa-magnifying-glass"></i> Scan chat',
        hist_note: 'Looks for holiday names in messages. A holiday counts as passed once it is mentioned and its in-world date is behind the current date, or when you mark it manually.',
        hist_empty: 'No celebrations on the timeline yet.', passed: 'passed', mentioned: 'mentioned', msg: 'msg', mark_cel: 'Mark as celebrated',
        prof_chat_h: '<i class="fa-solid fa-earth-europe"></i> World profile for this chat', new: '<i class="fa-solid fa-plus"></i> New', dup: '<i class="fa-solid fa-clone"></i> Duplicate', delete: '<i class="fa-solid fa-trash"></i> Delete',
        edit_prof: (n) => `<i class="fa-solid fa-pen"></i> Edit “${n}”`, prof_name: 'Profile name', world_name: 'World name', faith: 'Faith system',
        faith_ph: 'e.g. Moon Church, ancestor worship', region: 'Region / culture', calendar: 'Calendar',
        cal_greg: 'Gregorian (12 months)', cal_custom: 'Custom', months_label: 'Months (Name:days, comma or newline separated)',
        months_ph: 'Frostmoon:30, Seedmoon:28, Sunpeak:31', rules: 'Custom rules',
        rules_ph: 'e.g. No holidays on the winter solstice; the empire bans religious festivals',
        export: '<i class="fa-solid fa-download"></i> Export JSON', import: '<i class="fa-solid fa-upload"></i> Import JSON',
        s_gen: 'Generation', style: 'Style', per_gen: 'Holidays per generation', auto_gen: 'Auto-generate when a chat has no holidays',
        use_lore: 'Include lorebook (World Info) when generating',
        s_ai: 'Character awareness', enabled: 'Extension enabled', inject: 'Inject holidays into the prompt',
        budget: 'Token budget', depth: 'Injection depth', freq: 'Every N messages', lookahead: 'Look-ahead (days)', maxitems: 'Max holidays',
        s_disp: 'Dates & display', date_fmt: 'Date format', fmt_dmy: 'Day Month Year', fmt_mdy: 'Month Day, Year', fmt_ymd: 'Year Month Day',
        offset: 'Calendar offset (days)', flow: 'Time flow (in-world minutes per real minute, 0 = frozen)',
        strip_opt: 'Show next-holiday strip above the chat', toast_opt: '“Today is a holiday” toast',
        tracker_opt: 'Tracker inside chat messages', tr_last: 'last message only', tr_all: 'every character message', tr_off: 'off',
        s_lang: 'Language', lang_ui: 'Interface language', lang_auto: 'Auto', gen_lang: 'Generated text language', gl_chat: 'Match the chat',
        open_chat: 'Open a chat to use Holiday Forge.', drawer_enabled: 'Enabled', drawer_open: 'Open Holiday Forge',
        tr_closest: 'Closest holidays', tr_open: 'Open Holiday Forge', icon: 'Icon', icon_auto: 'Auto',
        tab_calendar: 'Calendar', cal_today: 'Today', cal_add: 'Add holiday on this day', cal_none_day: 'No holidays on this day.',
        cal_celebrated: (y) => `Celebrated in year ${y}`, cal_memory: 'Memory of past years',
        cal_memory_empty: 'Nothing remembered yet. Tick “Celebrated” on a day in the calendar (or in History) and it is kept here and repeats next year.',
        repeat_opt: 'Repeats every year', one_off: 'one-off',
        hist_help: '“Scan whole chat” is a free, instant text search for holidays that are already in your list. “Find new” asks the AI to read the chat and add holidays that are not in the list yet.',
        scan_whole: 'Scan whole chat', scanning: 'Scanning…', find_recent: 'Find new (last 40 messages)', find_all: 'Find new in whole chat…',
        c_whole: (m, n) => `Scan the whole chat with the AI?\n\n${m} messages will be sent to your model in ${n} requests. This can take a long time and use many tokens. You can cancel at any time; holidays found so far are kept.`,
        diag_btn: 'Diagnostics', diag_hint: 'Runs a self-test and copies technical info that you can paste to the developer.', diag_run: 'Run & copy', diag_copy: 'Copy',
        diag_copied: 'Diagnostics copied', diag_ready: 'Diagnostics ready: select and copy the text',
        inline_btn: 'Open here (inline)',
        t_hidden: 'The panel seems to be hidden behind other elements. Use “Open here (inline)” in the Extensions list and run Diagnostics.',
        src_chat: '<i class="fa-solid fa-comment"></i> chat', tr_none_left: 'No more holidays this year.',
        tr_next_year: (n, d) => `Next: ${n} in ${d} days.`,
        tab_birthdays: 'Birthdays', bd_h: 'Birthdays', role_bot: 'bot', role_persona: 'persona', role_npc: 'NPC',
        bd_hint: 'Birthdays repeat every year, appear in the countdown, calendar and widget, and are passed to the characters like other holidays. The year of birth is optional: with it the age is shown and passed along.',
        bd_find_bot: 'Find in bot card', bd_find_persona: 'Find in persona card', bd_add_bot: 'Bot', bd_add_persona: 'Persona', bd_add_npc: 'NPC', bd_add_h: 'Add manually:',
        bd_title: (p) => `${p}’s birthday`, bd_desc: (p, role, age) => `Birthday of ${p} (${role}).${age ? ` Turns ${age}.` : ''}`,
        bd_person: 'Name', bd_role: 'Whose birthday', bd_year: 'Year of birth (optional)', bd_new: 'New birthday', bd_edit: 'Edit birthday',
        bd_empty: 'No birthdays yet. Find them in the cards or add one manually.', bd_born: (y) => `born ${y}`, bd_age_now: (n) => `age ${n}`,
        bd_need_name: 'Enter a name', bd_card_empty: (what) => `The ${what} card has no text to search`,
        bd_none_found: (who) => `No birthday found in the card of “${who}”. You can add it manually.`,
        bd_confirm: (person, role, label, ev) => `Found a birthday:\n\n${person} (${role}), ${label}\n\nBased on: ${ev}\n\nAdd it?`,
        bd_added: (p) => `Birthday added: ${p}`, bd_updated: (p) => `Birthday updated: ${p}`, src_card: '<i class="fa-solid fa-id-card"></i> card',
        hr_ok: (l) => `Understood as: ${l}`, hr_bad: 'Could not read this as a date. Copy the Diagnostics and send them to the developer so this format can be added.',
        hr_sync: 'Sync with Horae now', hr_synced: 'Date updated from Horae', hr_same: 'The date already matches Horae',
        hr_opt: 'Follow the Horae extension’s date', tg_opt: 'Follow custom date tags in messages (works without Horae)',
        dp_opt: 'If Horae and a date tag disagree (needs both options on)', dp_horae: 'trust Horae first, tags as a fallback', dp_tag: 'trust the date tag first, Horae as a fallback',
        tg_names: 'Date tag names (comma separated). Reads [NAME: date], <!-- NAME: date --> and <NAME>date</NAME>', tg_none: 'No date tag found in the recent messages.',
        tg_found: (l, ago) => `Date tag found (${ago} message${ago === 1 ? '' : 's'} back): ${l}`, ds_tag: 'from date tag',
        hr_opt_old: 'Follow the Horae extension’s date when Horae is active', hr_none: 'Horae: not detected', hr_disabled: (v) => `Horae ${v}: installed but switched off`,
        hr_found: (v, d) => `Horae ${v} is active. Its current date: ${d}`, hr_hint: 'Horae keeps its own story timeline. When it is active, Holiday Forge takes the date and time from it (it has priority over reading the chat text) and falls back to the chat only if Horae has no readable date.',
        ds_horae: 'synced with Horae', ds_chat: 'from chat', ds_manual: 'manual',
        df_opt: 'Follow the date in the chat', df_off: 'off (set the date manually)', df_local: 'automatic, free (reads dates in recent messages)', df_ai: 'automatic + AI check every N messages',
        df_every: 'AI check every N messages', df_hint: 'Automatic mode reads an explicit date such as “23 December 2026, 18:30” from the first or last lines of the newest messages, or from lines that say date/time. The AI option also asks the model when no date is found (uses extra requests).',
        tt_opt: 'Track time movement with AI (works with any extension)', tt_off: 'off', tt_ai: 'on: the AI reads new messages and moves the clock',
        tt_every: 'Check every N messages', tt_now: 'Track time now', tt_none: 'No AI time update yet.', tt_nochange: 'no time change',
        tt_last: (x) => `Last AI update: ${x}`, tt_done: (x) => `Time updated: ${x}`, tt_failed: 'The AI did not give a usable answer. Try again.',
        tt_hint: 'Used only when the newest message has no explicit date and no date source (Horae, date tags) covers it. It sends one small request with the last few messages, without the chat history. Pick a fast API profile (Settings, API profile) so the chat is never delayed.',
        ds_ai: 'tracked by AI',
        lore_none_mode: 'Do not use lorebooks (also skips World Info in the AI requests)', lore_none_note: 'No lorebook text is sent for generation, and SillyTavern’s own World Info and Author’s Note are skipped in Holiday Forge’s AI requests.',
        lore_count: (n, m) => `Selected: ${n} of ${m}`, lore_clear: 'Clear', lore_all: 'Select all',
        sel_btn: 'Select', sel_n: (n) => `${n} selected`, sel_all: 'Select all', sel_none: 'None', sel_delete: (n) => `Delete (${n})`, sel_done: 'Done',
        c_del_many: (n) => `Delete ${n} holiday${n === 1 ? '' : 's'}? This cannot be undone.`, t_deleted: (n) => `Deleted: ${n}`,
        lw_h: 'Build a world from a lorebook', lw_hint: 'Reads the lorebook entries chosen below (the first ~12,000 characters) and fills the profile from them: world, faith, region, calendar and rules. It stays within what the lore says.',
        lw_hol: 'Also create holidays described in (or fitting) the lorebook', lw_btn: 'Build from lorebook',
        fd_h: 'Build a world from a fandom', fd_hint: 'Type a franchise (Naruto, Avatar: The Last Airbender, Harry Potter…). The AI fills the profile from what it knows about that world. Check the result, the AI can be wrong about details.',
        fd_name: 'Fandom / franchise', fd_name_ph: 'Naruto, Avatar: The Last Airbender, Harry Potter…', fd_focus: 'Focus (optional)', fd_focus_ph: 'e.g. Konoha, Fire Nation, 1990s',
        fd_mode: 'Apply to', fd_new: 'A new profile', fd_over: 'Overwrite the current profile', fd_hol: 'Also generate canon holidays', fd_btn: 'Build world',
        t_fd_need: 'Type a fandom name first', t_fd_bad: 'The AI did not return a usable profile. Try again or name the fandom more precisely.',
        t_fd_done: (n, a) => `World “${n}” is ready${a ? `, ${a} holidays added` : ''}`,
        scan_date: 'Scan date from chat',
        c_rpdate: (label, ev) => `The AI thinks the current story date is:\n\n${label}\n\nBased on: ${ev}\n\nSet the in-world date to this?`,
        t_date_none: 'Could not find a date in the recent chat', t_date_set: (l) => `In-world date set: ${l}`,
        io_h: 'Import / Export', io_export: 'Export (downloads a JSON file):', io_holidays: 'Holidays', io_world_h: 'World + holidays', io_world: 'World only', io_all: 'All worlds',
        io_import: 'Import a file exported from Holiday Forge:', io_mode: 'If this chat already has holidays', io_merge: 'Merge (keep existing, add new)', io_replace: 'Replace them all',
        io_with_hol: 'Also import the holidays found in the file', io_file: 'Choose file…', io_paste: 'Paste JSON instead', io_import_paste: 'Import pasted JSON',
        t_io_empty: 'No holidays to export', t_io_done: (p, a, m) => `Imported: ${p} world(s), ${a} new holiday(s), ${m} merged`, io_short_exp: 'Export', io_short_imp: 'Import',
        lore_src: 'Lorebook source', lore_active: 'Active lorebooks (global, character, chat)', lore_selected: 'Only the lorebooks I pick',
        lore_none: 'No lorebooks found', toplayer_opt: 'Always show the panel above everything (use if the panel is hidden)',
        t_added: (n) => `Added ${n} holiday${n > 1 ? 's' : ''}`, t_nothing: 'Nothing new was added',
        t_fail: 'Generation failed or the reply was not valid JSON. Try again.', t_scanned: 'Chat scanned',
        t_name: 'Give it a name', t_lore_none: 'No usable lorebook entries found', t_invalid: 'Invalid profile file',
        t_imported: 'Profile imported', t_keep1: 'Keep at least one profile', t_ideas_fail: 'Could not get ideas',
        t_api_missing: 'API profile not found, using the current connection',
        c_del: (n) => `Delete “${n}”?`, c_prof: (n) => `Delete profile “${n}”?`, c_imp: 'Also import the holidays from this file into the current chat?',
        t_today: 'Today is a holiday',
        tracker_pos: 'Tracker position', tp_top: 'top of the message', tp_bottom: 'bottom of the message',
        busy: 'Working…', cancel: 'Cancel', tr_empty: 'No holidays yet', tr_empty_hint: 'Tap to open and generate', tr_also: 'Also today',
        find_chat: '<i class="fa-solid fa-wand-magic-sparkles"></i> Find new in chat',
        t_scan_res: (h, m) => `Found mentions of ${h} holiday${h === 1 ? '' : 's'} (${m} messages checked)`,
        t_scan_zero: (h, m) => `No mentions found — ${h} holidays, ${m} messages checked`,
        t_scan_noh: 'No holidays yet — generate or add some first', t_cancelled: 'Cancelled',
        t_fail_d: (m) => `Failed: ${m}`, t_chat_none: 'No new holidays found in the chat',
        gl_line: { chat: 'Write all names and text in the same language as the roleplay (chat and character card).', en: 'Write all names and text in English.', ru: 'Write all names and text in Russian.' },
    },
    ru: {
        tab_overview: 'Обзор', tab_holidays: 'Праздники', tab_history: 'История', tab_profiles: 'Профили', tab_settings: 'Настройки',
        type_religious: 'религиозный', type_cultural: 'культурный', type_seasonal: 'сезонный', type_personal: 'личный',
        style_balanced: 'сбалансированный', style_grounded: 'реалистичный', style_whimsical: 'причудливый', style_solemn: 'торжественный',
        all: 'Все', today: 'Сегодня', tomorrow: 'Завтра', in_days: (n) => `через ${n} дн.`,
        u_days: 'дней', u_hours: 'часов', u_min: 'мин', s_d: 'д', s_h: 'ч', s_m: 'м', cd_note: 'точное время до начала',
        no_holidays: 'В этом чате пока нет праздников.', gen_first: 'Сгенерировать праздники',
        scene_ideas: '<i class="fa-solid fa-lightbulb"></i> Идеи для сцен', thinking: '<i class="fa-solid fa-hourglass-half"></i> Думаю…', next3: 'Ближайшие 3', nothing_upcoming: 'Ничего не намечается.',
        clock: 'Дата в мире:', day: 'День', month: 'Месяц', year: 'Год', hour: 'Час',
        set_date: 'Установить дату', plus1: '+1 день', plus7: '+7 дней',
        edit: '<i class="fa-solid fa-pen"></i> Изменить', hide: '<i class="fa-solid fa-eye-slash"></i> Скрыть', show: '<i class="fa-solid fa-eye"></i> Показать', del: '<i class="fa-solid fa-trash"></i> Удалить', hidden: 'скрыт',
        src_manual: '<i class="fa-solid fa-pen-nib"></i> вручную', src_generated: '<i class="fa-solid fa-wand-magic-sparkles"></i> сгенерирован', src_lorebook: '<i class="fa-solid fa-book-open"></i> лорбук',
        traditions: 'Традиции', tone: 'Тон', description: 'Описание',
        gen_h: '<i class="fa-solid fa-wand-magic-sparkles"></i> Генерация через LLM', gen_ph: 'Необязательно: например, праздники урожая, праздник эльфов, что-то связанное с войной…',
        count: 'Кол-во', generate: '<i class="fa-solid fa-wand-magic-sparkles"></i> Сгенерировать', generating: '<i class="fa-solid fa-hourglass-half"></i> Генерация…', add_own: '<i class="fa-solid fa-plus"></i> Свой праздник', scan_lore: '<i class="fa-solid fa-book-open"></i> Скан лорбука',
        api_profile: 'API-профиль', api_current: 'Текущее подключение', api_missing: 'Расширение Connection Manager не найдено или в нём нет профилей.',
        nothing_here: 'Здесь пусто.', new_holiday: '<i class="fa-solid fa-plus"></i> Новый праздник', edit_holiday: '<i class="fa-solid fa-pen"></i> Изменить праздник',
        name: 'Название', year_opt: 'Год (необязательно, разовый)', type: 'Тип', save: '<i class="fa-solid fa-floppy-disk"></i> Сохранить', cancel: 'Отмена',
        tone_ph: 'например, радостный, торжественный', editor_note: 'Сохранённые записи становятся ручными и заменяют сгенерированные с тем же названием.',
        scan_chat: '<i class="fa-solid fa-magnifying-glass"></i> Сканировать чат',
        hist_note: 'Ищет названия праздников в сообщениях. Праздник считается прошедшим, если он упомянут и его внутримировая дата уже позади, либо если вы отметили его вручную.',
        hist_empty: 'В хронологии пока нет праздников.', passed: 'прошёл', mentioned: 'упомянут', msg: 'сообщ.', mark_cel: 'Отметить как отпразднованный',
        prof_chat_h: '<i class="fa-solid fa-earth-europe"></i> Профиль мира для этого чата', new: '<i class="fa-solid fa-plus"></i> Новый', dup: '<i class="fa-solid fa-clone"></i> Дублировать', delete: '<i class="fa-solid fa-trash"></i> Удалить',
        edit_prof: (n) => `<i class="fa-solid fa-pen"></i> Редактирование «${n}»`, prof_name: 'Название профиля', world_name: 'Название мира', faith: 'Система верований',
        faith_ph: 'например, Лунная церковь, культ предков', region: 'Регион / культура', calendar: 'Календарь',
        cal_greg: 'Григорианский (12 месяцев)', cal_custom: 'Свой', months_label: 'Месяцы (Название:дней, через запятую или с новой строки)',
        months_ph: 'Морозень:30, Сеяние:28, Солнцепик:31', rules: 'Свои правила',
        rules_ph: 'например, нет праздников в зимнее солнцестояние; империя запрещает религиозные обряды',
        export: '<i class="fa-solid fa-download"></i> Экспорт JSON', import: '<i class="fa-solid fa-upload"></i> Импорт JSON',
        s_gen: 'Генерация', style: 'Стиль', per_gen: 'Праздников за раз', auto_gen: 'Автогенерация, если в чате нет праздников',
        use_lore: 'Учитывать лорбук (World Info) при генерации',
        s_ai: 'Осведомлённость персонажей', enabled: 'Расширение включено', inject: 'Добавлять праздники в промпт',
        budget: 'Лимит токенов', depth: 'Глубина вставки', freq: 'Каждые N сообщений', lookahead: 'Горизонт (дней)', maxitems: 'Макс. праздников',
        s_disp: 'Даты и отображение', date_fmt: 'Формат даты', fmt_dmy: 'День Месяц Год', fmt_mdy: 'Месяц День, Год', fmt_ymd: 'Год Месяц День',
        offset: 'Смещение календаря (дней)', flow: 'Ход времени (минут в мире за реальную минуту, 0 = стоит)',
        strip_opt: 'Полоса с ближайшим праздником над чатом', toast_opt: 'Уведомление «Сегодня праздник»',
        tracker_opt: 'Трекер внутри сообщений чата', tr_last: 'только последнее сообщение', tr_all: 'каждое сообщение персонажа', tr_off: 'выкл.',
        s_lang: 'Язык', lang_ui: 'Язык интерфейса', lang_auto: 'Авто', gen_lang: 'Язык сгенерированного текста', gl_chat: 'Как в чате',
        open_chat: 'Откройте чат, чтобы пользоваться Holiday Forge.', drawer_enabled: 'Включено', drawer_open: 'Открыть Holiday Forge',
        tr_closest: 'Ближайшие праздники', tr_open: 'Открыть Holiday Forge', icon: 'Значок', icon_auto: 'Авто',
        tab_calendar: 'Календарь', cal_today: 'Сегодня', cal_add: 'Добавить праздник на этот день', cal_none_day: 'В этот день праздников нет.',
        cal_celebrated: (y) => `Отпразднован в ${y} году`, cal_memory: 'Память о прошлых годах',
        cal_memory_empty: 'Пока ничего не запомнено. Отметьте «Отпразднован» в календаре (или в Истории) — это сохранится здесь и повторится в следующем году.',
        repeat_opt: 'Повторяется каждый год', one_off: 'разовый',
        hist_help: '«Скан всего чата» — бесплатный мгновенный текстовый поиск праздников, которые уже есть в списке. «Найти новые» просит ИИ прочитать чат и добавить праздники, которых в списке ещё нет.',
        scan_whole: 'Скан всего чата', scanning: 'Сканирую…', find_recent: 'Найти новые (последние 40 сообщений)', find_all: 'Найти новые во всём чате…',
        c_whole: (m, n) => `Просканировать весь чат через ИИ?\n\nСообщений: ${m}, они уйдут вашей модели в ${n} запросах. Это может занять много времени и токенов. Можно отменить в любой момент — уже найденные праздники сохранятся.`,
        diag_btn: 'Диагностика', diag_hint: 'Запускает самопроверку и копирует технические данные, которые можно отправить разработчику.', diag_run: 'Запустить и скопировать', diag_copy: 'Копировать',
        diag_copied: 'Диагностика скопирована', diag_ready: 'Диагностика готова: выделите и скопируйте текст',
        inline_btn: 'Открыть здесь (во вкладке)',
        t_hidden: 'Похоже, панель скрыта за другими элементами. Нажмите «Открыть здесь» в списке расширений и запустите диагностику.',
        src_chat: '<i class="fa-solid fa-comment"></i> чат', tr_none_left: 'В этом году праздников больше нет.',
        tr_next_year: (n, d) => `Дальше: ${n} через ${d} дн.`,
        tab_birthdays: 'Дни рождения', bd_h: 'Дни рождения', role_bot: 'бот', role_persona: 'персона', role_npc: 'NPC',
        bd_hint: 'Дни рождения повторяются каждый год, попадают в отсчёт, календарь и виджет и передаются персонажам, как и другие праздники. Год рождения необязателен: с ним показывается и передаётся возраст.',
        bd_find_bot: 'Найти в карточке бота', bd_find_persona: 'Найти в карточке персоны', bd_add_bot: 'Бот', bd_add_persona: 'Персона', bd_add_npc: 'NPC', bd_add_h: 'Добавить вручную:',
        bd_title: (p) => `День рождения: ${p}`, bd_desc: (p, role, age) => `День рождения: ${p} (${role}).${age ? ` Исполняется ${age}.` : ''}`,
        bd_person: 'Имя', bd_role: 'Чей день рождения', bd_year: 'Год рождения (необязательно)', bd_new: 'Новый день рождения', bd_edit: 'Изменить день рождения',
        bd_empty: 'Пока нет дней рождения. Найдите их в карточках или добавьте вручную.', bd_born: (y) => `родился в ${y}`, bd_age_now: (n) => `возраст ${n}`,
        bd_need_name: 'Введите имя', bd_card_empty: (what) => `В карточке (${what}) нет текста для поиска`,
        bd_none_found: (who) => `В карточке «${who}» день рождения не найден. Можно добавить вручную.`,
        bd_confirm: (person, role, label, ev) => `Найден день рождения:\n\n${person} (${role}), ${label}\n\nОснование: ${ev}\n\nДобавить?`,
        bd_added: (p) => `День рождения добавлен: ${p}`, bd_updated: (p) => `День рождения обновлён: ${p}`, src_card: '<i class="fa-solid fa-id-card"></i> карточка',
        hr_ok: (l) => `Распознано как: ${l}`, hr_bad: 'Не удалось прочитать это как дату. Скопируйте диагностику и отправьте разработчику, чтобы добавить этот формат.',
        hr_sync: 'Синхронизировать с Horae сейчас', hr_synced: 'Дата обновлена из Horae', hr_same: 'Дата уже совпадает с Horae',
        hr_opt: 'Следовать за датой расширения Horae', tg_opt: 'Следовать за своими тегами даты в сообщениях (работает без Horae)',
        dp_opt: 'Если Horae и тег даты расходятся (нужны обе опции)', dp_horae: 'сначала Horae, теги как запасной вариант', dp_tag: 'сначала тег даты, Horae как запасной вариант',
        tg_names: 'Названия тегов даты (через запятую). Читает [ИМЯ: дата], <!-- ИМЯ: дата --> и <ИМЯ>дата</ИМЯ>', tg_none: 'В последних сообщениях тег даты не найден.',
        tg_found: (l, ago) => `Тег даты найден (сообщений назад: ${ago}): ${l}`, ds_tag: 'по тегу даты',
        hr_opt_old: 'Следовать за датой расширения Horae, если Horae активно', hr_none: 'Horae: не найдено', hr_disabled: (v) => `Horae ${v}: установлено, но выключено`,
        hr_found: (v, d) => `Horae ${v} активно. Текущая дата в нём: ${d}`, hr_hint: 'Horae ведёт свою временную шкалу истории. Когда оно активно, Holiday Forge берёт дату и время из него (приоритет выше, чем у чтения текста чата) и возвращается к чату, только если у Horae нет понятной даты.',
        ds_horae: 'синхронно с Horae', ds_chat: 'из чата', ds_manual: 'вручную',
        df_opt: 'Следовать за датой в чате', df_off: 'выкл. (дату ставлю вручную)', df_local: 'автоматически, бесплатно (читает даты в последних сообщениях)', df_ai: 'автоматически + проверка ИИ каждые N сообщений',
        df_every: 'Проверка ИИ каждые N сообщений', df_hint: 'Автоматический режим читает явную дату вроде «23 декабря 2026, 18:30» из первых или последних строк новых сообщений, либо из строк со словами «дата/время». Вариант с ИИ дополнительно спрашивает модель, если дата не найдена (это дополнительные запросы).',
        tt_opt: 'Отслеживать ход времени через ИИ (работает с любым расширением)', tt_off: 'выкл.', tt_ai: 'вкл.: ИИ читает новые сообщения и двигает часы',
        tt_every: 'Проверять каждые N сообщений', tt_now: 'Отследить время сейчас', tt_none: 'Обновлений времени через ИИ пока не было.', tt_nochange: 'время не изменилось',
        tt_last: (x) => `Последнее обновление ИИ: ${x}`, tt_done: (x) => `Время обновлено: ${x}`, tt_failed: 'ИИ не дал пригодного ответа. Попробуйте ещё раз.',
        tt_hint: 'Работает, только когда в новом сообщении нет явной даты и её не даёт источник (Horae, теги даты). Отправляет один небольшой запрос с последними сообщениями, без истории чата. Выберите быстрый API-профиль (Настройки, API-профиль), чтобы чат не тормозил.',
        ds_ai: 'отслежено ИИ',
        lore_none_mode: 'Не использовать лорбуки (World Info тоже не попадает в запросы ИИ)', lore_none_note: 'Текст лорбуков не отправляется для генерации, а собственные World Info и Author’s Note SillyTavern пропускаются в запросах Holiday Forge.',
        lore_count: (n, m) => `Выбрано: ${n} из ${m}`, lore_clear: 'Очистить', lore_all: 'Выбрать все',
        sel_btn: 'Выбрать', sel_n: (n) => `Выбрано: ${n}`, sel_all: 'Все', sel_none: 'Снять', sel_delete: (n) => `Удалить (${n})`, sel_done: 'Готово',
        c_del_many: (n) => `Удалить праздников: ${n}? Это нельзя отменить.`, t_deleted: (n) => `Удалено: ${n}`,
        lw_h: 'Создать мир по лорбуку', lw_hint: 'Читает выбранные ниже записи лорбука (первые ~12 000 символов) и заполняет профиль: мир, верования, регион, календарь и правила. ИИ держится того, что написано в лоре.',
        lw_hol: 'Также создать праздники, описанные в лорбуке (или подходящие к нему)', lw_btn: 'Создать по лорбуку',
        fd_h: 'Создать мир по фандому', fd_hint: 'Введите франшизу (Naruto, Аватар: Легенда об Аанге, Гарри Поттер…). ИИ заполнит профиль тем, что знает об этом мире. Проверьте результат: в деталях ИИ может ошибаться.',
        fd_name: 'Фандом / франшиза', fd_name_ph: 'Naruto, Аватар: Легенда об Аанге, Гарри Поттер…', fd_focus: 'Фокус (необязательно)', fd_focus_ph: 'например, Коноха, Народ Огня, 1990-е',
        fd_mode: 'Применить к', fd_new: 'Новому профилю', fd_over: 'Перезаписать текущий профиль', fd_hol: 'Также сгенерировать канонические праздники', fd_btn: 'Создать мир',
        t_fd_need: 'Сначала введите название фандома', t_fd_bad: 'ИИ не вернул пригодный профиль. Попробуйте ещё раз или назовите фандом точнее.',
        t_fd_done: (n, a) => `Мир «${n}» готов${a ? `, добавлено праздников: ${a}` : ''}`,
        scan_date: 'Определить дату из чата',
        c_rpdate: (label, ev) => `ИИ считает, что сейчас в истории:\n\n${label}\n\nОснование: ${ev}\n\nУстановить эту дату в мире?`,
        t_date_none: 'В последних сообщениях дата не найдена', t_date_set: (l) => `Дата в мире установлена: ${l}`,
        io_h: 'Импорт / Экспорт', io_export: 'Экспорт (скачивает JSON-файл):', io_holidays: 'Праздники', io_world_h: 'Мир + праздники', io_world: 'Только мир', io_all: 'Все миры',
        io_import: 'Импорт файла, экспортированного из Holiday Forge:', io_mode: 'Если в этом чате уже есть праздники', io_merge: 'Объединить (оставить текущие, добавить новые)', io_replace: 'Заменить все',
        io_with_hol: 'Также импортировать праздники из файла', io_file: 'Выбрать файл…', io_paste: 'Вставить JSON вместо файла', io_import_paste: 'Импортировать вставленный JSON',
        t_io_empty: 'Нет праздников для экспорта', t_io_done: (p, a, m) => `Импортировано: миров ${p}, новых праздников ${a}, объединено ${m}`, io_short_exp: 'Экспорт', io_short_imp: 'Импорт',
        lore_src: 'Источник лорбука', lore_active: 'Активные лорбуки (глобальные, персонажа, чата)', lore_selected: 'Только выбранные мной лорбуки',
        lore_none: 'Лорбуки не найдены', toplayer_opt: 'Всегда показывать панель поверх всего (если панель скрыта)',
        t_added: (n) => `Добавлено праздников: ${n}`, t_nothing: 'Ничего нового не добавлено',
        t_fail: 'Не удалось сгенерировать или ответ не в формате JSON. Попробуйте ещё раз.', t_scanned: 'Чат просканирован',
        t_name: 'Укажите название', t_lore_none: 'Подходящих записей лорбука не найдено', t_invalid: 'Неверный файл профиля',
        t_imported: 'Профиль импортирован', t_keep1: 'Нужен хотя бы один профиль', t_ideas_fail: 'Не удалось получить идеи',
        t_api_missing: 'API-профиль не найден, используется текущее подключение',
        c_del: (n) => `Удалить «${n}»?`, c_prof: (n) => `Удалить профиль «${n}»?`, c_imp: 'Импортировать также праздники из файла в текущий чат?',
        t_today: 'Сегодня праздник',
        tracker_pos: 'Положение трекера', tp_top: 'вверху сообщения', tp_bottom: 'внизу сообщения',
        busy: 'Работаю…', cancel: 'Отмена', tr_empty: 'Праздников пока нет', tr_empty_hint: 'Нажмите, чтобы открыть и сгенерировать', tr_also: 'Также сегодня',
        find_chat: '<i class="fa-solid fa-wand-magic-sparkles"></i> Найти новые в чате',
        t_scan_res: (h, m) => `Найдены упоминания праздников: ${h} (сообщений проверено: ${m})`,
        t_scan_zero: (h, m) => `Упоминаний нет — праздников: ${h}, сообщений проверено: ${m}`,
        t_scan_noh: 'Праздников пока нет — сначала сгенерируйте или добавьте', t_cancelled: 'Отменено',
        t_fail_d: (m) => `Ошибка: ${m}`, t_chat_none: 'Новых праздников в чате не найдено',
        gl_line: { chat: 'Write all names and text in the same language as the roleplay (chat and character card).', en: 'Write all names and text in English.', ru: 'Write all names and text in Russian.' },
    },
};

function lang() {
    const v = ES()[MODULE]?.lang;
    if (v === 'en' || v === 'ru') return v;
    const ui = (localStorage.getItem('language') || navigator.language || 'en').toLowerCase();
    return ui.startsWith('ru') ? 'ru' : 'en';
}

function t(k, ...a) {
    const v = L[lang()][k] ?? L.en[k] ?? k;
    return typeof v === 'function' ? v(...a) : v;
}

/* ------------------------------------------------------------------ state */

const ui = { tab: 'overview', editing: null, editingProfile: null, busy: false, filter: 'all', ideas: {}, open: false, trackerOpen: false, runId: 0, editIcon: '', editDraft: null, importMode: 'merge', importHol: true, dateSource: 'manual', bdEditing: null, bdDraft: null, selMode: false, selected: {}, fdName: '', fdFocus: '', fdMode: 'new', fdHol: true, loreNames: [], calY: null, calM: 1, calSel: null, diagText: '', inline: false, scanning: false, progress: null };
let runState = null;
const inj = { text: '' };
const diagLog = [];
const dlog = (m) => { diagLog.push(`${new Date().toISOString().slice(11, 19)} ${m}`); if (diagLog.length > 60) diagLog.shift(); };
window.addEventListener?.('error', (e) => {
    const f = String(e.filename || '');
    if (/holiday/i.test(f) || /holiday forge/i.test(String(e.message))) dlog(`ERR ${e.message} @${f.split('/').slice(-2).join('/')}:${e.lineno}`);
});
window.addEventListener?.('unhandledrejection', (e) => {
    const m = String(e.reason?.stack || e.reason || '');
    if (/holiday/i.test(m)) dlog('REJ ' + m.slice(0, 200));
});
let scanTimer = null;
let obsTimer = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => `hf_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let sCache = null;
function S() {
    const root = ES();
    if (root[MODULE] && root[MODULE] === sCache) return sCache;
    const s = (root[MODULE] ??= {});
    const hadTagSync = 'tagSync' in s;
    for (const k of Object.keys(DEFAULTS)) {
        if (!(k in s)) s[k] = structuredClone(DEFAULTS[k]);
    }
    if (!hadTagSync) s.tagSync = !!s.horaeSync; // before 1.16 date tags followed the Horae switch
    if (!Object.keys(s.profiles).length) s.profiles.default = newProfile('default', 'Default world');
    if (!s.profiles[s.defaultProfile]) s.defaultProfile = Object.keys(s.profiles)[0];
    sCache = s;
    return s;
}

function newProfile(id, name) {
    return { id, name, world: '', faith: '', calendarType: 'gregorian', months: '', region: '', rules: '' };
}

const freshState = () => ({ profileId: null, holidays: [], celebrated: {}, mentions: {}, clock: null, toastKey: null, autoDone: false });

function chatIdNow() {
    const ctx = getContext();
    return ctx.chatId ?? ctx.getCurrentChatId?.() ?? null;
}

function hasChat() {
    const ctx = getContext();
    return !!chatIdNow() || ctx.characterId !== undefined || !!ctx.groupId;
}

function C() {
    const ctx = getContext();
    const md = ctx.chatMetadata || stModule?.chat_metadata;
    if (md && typeof md === 'object') {
        md[META] ??= freshState();
        return md[META];
    }
    // fallback if chat metadata is not exposed: keep state in extension settings, keyed by chat
    if (!hasChat()) return null;
    const key = String(chatIdNow() ?? ctx.characterId ?? ctx.groupId);
    const store = (ES().holidayForgeChats ??= {});
    return (store[key] ??= freshState());
}

function saveChat() {
    const ctx = getContext();
    if (ctx.chatMetadata || stModule?.chat_metadata) {
        if (ctx.saveMetadataDebounced) ctx.saveMetadataDebounced();
        else if (ctx.saveMetadata) ctx.saveMetadata();
        else stModule?.saveMetadata?.();
    } else {
        saveSettingsDebounced();
    }
}

function P() {
    const s = S();
    return s.profiles[C()?.profileId] || s.profiles[s.defaultProfile];
}

/* --------------------------------------------------------------- calendar */

function parseMonths(str) {
    return String(str || '')
        .split(/[,\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
            const i = x.lastIndexOf(':');
            if (i < 0) return null;
            const name = x.slice(0, i).trim();
            const days = parseInt(x.slice(i + 1), 10);
            return name && days > 0 ? { name, days } : null;
        })
        .filter(Boolean);
}

function calendar(p) {
    if (p.calendarType === 'custom') {
        const m = parseMonths(p.months);
        if (m.length) return m;
    }
    const ru = lang() === 'ru';
    return GREGORIAN.map(([name, days], i) => ({ name: ru ? GREG_RU[i][0] : name, gen: ru ? GREG_RU[i][1] : undefined, days }));
}

const yearLen = (cal) => cal.reduce((a, m) => a + m.days, 0);
const mIdx = (cal, m) => clamp(parseInt(m, 10) || 1, 1, cal.length);
const dClamp = (cal, m, d) => clamp(parseInt(d, 10) || 1, 1, cal[mIdx(cal, m) - 1].days);

function dayOfYear(cal, m, d) {
    m = mIdx(cal, m);
    let n = 0;
    for (let i = 0; i < m - 1; i++) n += cal[i].days;
    return n + dClamp(cal, m, d) - 1;
}

const toDay = (cal, y, m, d) => y * yearLen(cal) + dayOfYear(cal, m, d);

function fromDay(cal, s) {
    const L2 = yearLen(cal);
    const y = Math.floor(s / L2);
    let r = s - y * L2;
    let m = 0;
    while (r >= cal[m].days) { r -= cal[m].days; m++; }
    return { y, m: m + 1, d: r + 1 };
}

function ensureClock() {
    const st = C();
    if (st.clock) return st.clock;
    const p = P();
    const cal = calendar(p);
    if (p.calendarType === 'custom') {
        st.clock = { y: 1, m: 1, d: 1, h: 8, min: 0, anchor: Date.now() };
    } else {
        const n = new Date();
        st.clock = { y: n.getFullYear(), m: n.getMonth() + 1, d: dClamp(cal, n.getMonth() + 1, n.getDate()), h: 8, min: 0, anchor: Date.now() };
    }
    saveChat();
    return st.clock;
}

function clockMinutes(withOffset = true) {
    const c = ensureClock();
    const cal = calendar(P());
    const s = S();
    let m = toDay(cal, c.y, c.m, c.d) * 1440 + c.h * 60 + c.min;
    if (s.flow > 0) m += Math.floor(((Date.now() - c.anchor) / 60000) * s.flow);
    if (withOffset) m += Math.round(s.offset) * 1440;
    return m;
}

function storeClock(total) {
    const cal = calendar(P());
    const day = Math.floor(total / 1440);
    const rem = total - day * 1440;
    C().clock = { ...fromDay(cal, day), h: Math.floor(rem / 60), min: rem % 60, anchor: Date.now() };
    C().clockSet = true;
    saveChat();
}

function nowParts() {
    const cal = calendar(P());
    const total = clockMinutes(true);
    const day = Math.floor(total / 1440);
    const rem = total - day * 1440;
    return { cal, total, day, h: Math.floor(rem / 60), min: rem % 60, ...fromDay(cal, day) };
}

function fmtMD(cal, m, d) {
    const c = cal[mIdx(cal, m) - 1];
    return S().dateFormat === 'DMY' ? `${d} ${c.gen || c.name}` : `${c.name} ${d}`;
}

function fmtDate(cal, y, m, d) {
    const c = cal[mIdx(cal, m) - 1];
    switch (S().dateFormat) {
        case 'MDY': return `${c.name} ${d}, ${y}`;
        case 'YMD': return `${y} ${c.name} ${d}`;
        default: return `${d} ${c.gen || c.name} ${y}`;
    }
}

/* --------------------------------------------------------------- holidays */

const holidays = () => C()?.holidays ?? [];
const visible = () => holidays().filter((h) => !h.hidden);

function occurrence(cal, h, nowDay) {
    const { y } = fromDay(cal, nowDay);
    if (h.year !== null && h.year !== undefined && h.year !== '') return toDay(cal, +h.year, h.month, h.day);
    let s = toDay(cal, y, h.month, h.day);
    if (s < nowDay) s = toDay(cal, y + 1, h.month, h.day);
    return s;
}

const hasFixedYear = (h) => h.year !== null && h.year !== undefined && h.year !== '';

function celebratedIn(h, y) {
    const st = C();
    let c = st.celebrated[h.id];
    if (c === true) { c = { [y]: true }; st.celebrated[h.id] = c; } // legacy boolean -> per-year memory
    return !!(c && typeof c === 'object' && c[y]);
}

function setCelebrated(id, y, val) {
    const st = C();
    let c = st.celebrated[id];
    if (!c || typeof c !== 'object') c = {};
    c[y] = !!val; // explicit false = "user unticked it", so auto-marking will not bring it back
    st.celebrated[id] = c;
}

/** Upcoming holidays. A holiday already marked as passed/celebrated this year is not counted down to again until the next year starts. */
function upcoming(opts = {}) {
    const { cal, total, day, y } = nowParts();
    return visible()
        .map((h) => {
            const serial = occurrence(cal, h, day);
            return { h, serial, delta: serial - day, mins: serial * 1440 - total, year: fromDay(cal, serial).y };
        })
        .filter((x) => x.delta >= 0)
        .filter((x) => opts.all || !celebratedIn(x.h, x.year))
        .filter((x) => opts.all || !(x.year > y && isPassed(x.h)))
        .sort((a, b) => a.serial - b.serial);
}

function nextYearHint() {
    const n = upcoming({ all: true })[0];
    return n ? `${t('tr_none_left')} ${t('tr_next_year', n.h.name, n.delta)}` : t('tr_none_left');
}

function mergeGenerated(list) {
    const st = runState || C();
    const known = new Set(st.holidays.map((h) => h.name.toLowerCase())); // manual entries always win, no dupes
    let added = 0;
    for (const h of list) {
        const key = h.name.toLowerCase();
        if (known.has(key)) continue;
        st.holidays.push(h);
        known.add(key);
        added++;
    }
    saveChat();
    return added;
}

/* ------------------------------------------------------------------- scan */

const STOP = new Set(['the', 'of', 'and', 'day', 'feast', 'festival', 'a', 'an', 'in', 'on', 'to', 'день', 'праздник', 'фестиваль', 'и', 'в', 'на']);

function nameMatchers(name) {
    const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    let sig = words.filter((w) => w.length >= 3 && !STOP.has(w));
    if (!sig.length) sig = words;
    // prefix stems tolerate Russian/English inflections ("Праздник Урожая" matches "праздника урожая")
    return sig.map((w) => {
        const stem = w.length > 6 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w;
        return new RegExp(`(^|[^\\p{L}\\p{N}])${reEsc(stem)}`, 'iu');
    });
}

// SillyTavern's /hide marks messages as is_system; they are still real story messages, so they must be scanned.
const isMsg = (m) => !!(m && m.mes && !['command', 'assistant_note'].includes(m.extra?.type) && !m.extra?.isSmallSys);

const matcherCache = new Map();
const matchersFor = (name) => {
    let m = matcherCache.get(name);
    if (!m) { m = nameMatchers(name); matcherCache.set(name, m); }
    return m;
};
const scanState = { key: null, sig: '', upto: 0 };
const perf = { scans: 0, lastScanMs: 0, lastScanFull: true };

/** incremental = only look at messages added since the last scan (used after each new message); otherwise the whole chat. */
function scanChat(msgs, incremental = false) {
    const st = C();
    if (!st) return null;
    const t0 = performance.now();
    const ctxChat = getContext().chat || [];
    const all = msgs || ctxChat;
    const hs = holidays();
    const key = String(chatIdNow());
    const sig = hs.map((h) => h.id + ':' + h.name).join('|');
    const inc = incremental && !msgs && scanState.key === key && scanState.sig === sig && scanState.upto > 0 && all.length >= scanState.upto;
    const mentions = inc ? st.mentions : {};
    const before = inc ? null : JSON.stringify(st.mentions);
    let changed = false;
    const start = inc ? scanState.upto : 0;
    for (const h of hs) {
        const res = matchersFor(h.name);
        if (!res.length) continue;
        for (let i = start; i < all.length; i++) {
            const m = all[i];
            if (!isMsg(m)) continue;
            if (!res.every((re) => re.test(m.mes))) continue;
            const rec = (mentions[h.id] ??= { first: i, last: i, count: 0, snippet: '' });
            rec.last = i;
            rec.count++;
            changed = true;
            const hit = res[0].exec(m.mes);
            const at = hit ? hit.index : 0;
            rec.snippet = m.mes.slice(Math.max(0, at - 40), at + h.name.length + 60).replace(/\s+/g, ' ').trim();
        }
    }
    if (!inc) { changed = JSON.stringify(mentions) !== before; st.mentions = mentions; }
    scanState.key = key;
    scanState.sig = sig;
    scanState.upto = !msgs || msgs === ctxChat ? all.length : 0;
    if (autoMarkPassed()) changed = true;
    if (changed) saveChat(); // saving chat metadata is not free, so only when something changed
    perf.scans++;
    perf.lastScanMs = Math.round((performance.now() - t0) * 10) / 10;
    perf.lastScanFull = !inc;
    return { holidays: hs.length, found: Object.keys(mentions).length, messages: all.filter(isMsg).length };
}

function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
        const run = () => { scanChat(undefined, true); if (ui.open) renderBody(); };
        if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 4000 }); else run();
    }, 2500);
}

function isPassed(h) {
    const st = C();
    const { cal, day, y } = nowParts();
    if (celebratedIn(h, y)) return true;
    const c = st.celebrated[h.id];
    if (c && typeof c === 'object' && c[y] === false) return false;
    if (!st.mentions[h.id]) return false;
    if (hasFixedYear(h)) return toDay(cal, +h.year, h.month, h.day) < day;
    return toDay(cal, y, h.month, h.day) < day;
}

/** Freeze "mentioned and date passed" into the per-year memory so it survives the year rollover. */
function autoMarkPassed() {
    const st = C();
    const { cal, day, y } = nowParts();
    let changed = false;
    for (const h of holidays()) {
        if (!st.mentions[h.id]) continue;
        const c = st.celebrated[h.id];
        if (c && typeof c === 'object' && c[y] !== undefined) continue;
        const date = hasFixedYear(h) ? toDay(cal, +h.year, h.month, h.day) : toDay(cal, y, h.month, h.day);
        if (date < day) { setCelebrated(h.id, hasFixedYear(h) ? +h.year : y, true); changed = true; }
    }
    return changed;
}

/* -------------------------------------------------------------- injection */

// Cheap local estimate (non-Latin text costs more tokens per character). Calling SillyTavern's tokenizer here
// delayed every generation, and some tokenizers do a network request.
const tokens = (text) => {
    let ascii = 0;
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
    return Math.ceil(ascii / 3.8 + (text.length - ascii) / 1.8);
};

function buildInjection() {
    const s = S();
    if (!s.enabled || !s.inject || !hasChat() || !C() || !visible().length) return '';
    const { cal, y, m, d } = nowParts();
    const list = upcoming().filter((x) => x.delta <= s.window).slice(0, Math.max(1, s.maxItems));
    if (!list.length) return '';
    const short = (x, n) => (x && x.length > n ? x.slice(0, n - 1).trimEnd() + '…' : x || '');
    const lines = [`[Holiday Forge — in-world date: ${fmtDate(cal, y, m, d)}]`];
    for (const x of list) {
        const h = x.h;
        if (h.kind === 'birthday') { lines.push(birthdayLine(x, cal)); continue; }
        if (x.delta === 0) {
            lines.push(`TODAY: ${h.name} (${h.type}). ${short(h.description, 180)}${h.traditions ? ' Traditions: ' + short(h.traditions, 140) + '.' : ''}${h.tone ? ' Mood: ' + h.tone + '.' : ''}`);
        } else {
            lines.push(`In ${x.delta} day${x.delta === 1 ? '' : 's'} (${fmtMD(cal, h.month, h.day)}): ${h.name} (${h.type}). ${short(h.description, 120)}`);
        }
    }
    lines.push('Characters may mention these occasions naturally when it fits; never force them.');
    let text = lines.join('\n');
    while (tokens(text) > s.tokenBudget && lines.length > 2) {
        lines.splice(lines.length - 2, 1);
        text = lines.join('\n');
    }
    if (tokens(text) > s.tokenBudget) text = lines.slice(0, 2).join('\n');
    return text;
}

function applyInjection() {
    const s = S();
    const len = (getContext().chat || []).length;
    const on = inj.text && (s.frequency <= 1 || len % s.frequency === 0);
    getContext().setExtensionPrompt?.(PROMPT_KEY, on ? inj.text : '', 1 /* IN_CHAT */, clamp(s.depth, 0, 20), false, 0 /* SYSTEM */);
}

function refreshInjection() {
    try {
        inj.text = buildInjection();
    } catch (e) {
        console.warn('[Holiday Forge] injection failed', e);
        inj.text = '';
    }
    applyInjection();
}

/* ------------------------------------------- lorebook, API profiles, LLM */

function profiles() {
    const cm = getContext().extensionSettings?.connectionManager || ES().connectionManager;
    return Array.isArray(cm?.profiles) ? cm.profiles : [];
}

const HOLIDAY_RE = /holiday|festival|feast|celebrat|ritual|ceremon|solstice|equinox|harvest|carnival|fest\b|day of|eve\b|праздн|фестивал|торжеств|ритуал|обряд|церемон|солнцестоян|равноденств|урожа|карнавал|день\s/i;

async function collectLore(opts = {}) {
    if (S().loreMode === 'none') return { text: '', count: 0, books: [] };
    const ctx = getContext();
    let wi = {};
    try { wi = await import('../../../world-info.js'); } catch (e) { dlog('world-info import failed: ' + (e?.message || e)); }
    const active = new Set(wi.selected_world_info || []);
    const ch = ctx.characters?.[ctx.characterId];
    const linked = ch?.data?.extensions?.world;
    if (linked) active.add(linked);
    const chatBook = ctx.chatMetadata?.[wi.METADATA_KEY || 'world_info'];
    if (chatBook) active.add(chatBook);
    const file = ch?.avatar?.replace(/\.[^/.]+$/, '');
    const extra = wi.world_info?.charLore?.find((e) => e.name === file);
    (extra?.extraBooks || []).forEach((n) => active.add(n));
    const picked = S().loreMode === 'selected';
    const names = picked ? new Set(S().loreBooks || []) : active;

    const entries = [];
    for (const n of names) {
        try {
            const data = await wi.loadWorldInfo(n);
            Object.values(data?.entries || {}).forEach((e) => { if (!e.disable) entries.push(e); });
        } catch (e) { console.warn('[Holiday Forge] lorebook load failed', n, e); }
    }
    if (!picked) (ch?.data?.character_book?.entries || []).forEach((e) => { if (e.enabled !== false) entries.push({ comment: e.comment, key: e.keys, content: e.content }); });

    const fmt = (e) => `${e.comment || (e.key || []).join(', ')}: ${String(e.content || '').replace(/\s+/g, ' ').trim()}`;
    let pool = opts.all ? entries : entries.filter((e) => HOLIDAY_RE.test(`${e.comment || ''} ${(e.key || []).join(' ')} ${e.content || ''}`));
    if (!pool.length) pool = entries;
    let text = '';
    for (const e of pool) {
        const line = fmt(e).slice(0, opts.per || 900);
        if (text.length + line.length > (opts.max || 7000)) break;
        text += line + '\n';
    }
    return { text: text.trim(), count: pool.length, books: [...names] };
}

function contextBlock() {
    const ctx = getContext();
    const cut = (x, n) => String(x || '').slice(0, n);
    const parts = [];
    const ch = ctx.characters?.[ctx.characterId];
    if (ch) parts.push(`Character: ${ch.name}\n${cut(ch.description, 1500)}\n${cut(ch.personality, 600)}\n${cut(ch.scenario, 800)}`.trim());
    const persona = ctx.powerUserSettings?.persona_description;
    if (persona) parts.push(`User persona (${ctx.name1}): ${cut(persona, 800)}`);
    const tail = (ctx.chat || []).filter((m) => m && !m.is_system && m.mes).slice(-10)
        .map((m) => `${m.name}: ${cut(m.mes, 500)}`).join('\n');
    if (tail) parts.push(`Recent chat:\n${tail}`);
    return parts.join('\n\n');
}

async function viaProfile(profileId, prompt, maxTokens) {
    const svc = getContext().ConnectionManagerRequestService;
    const messages = [
        { role: 'system', content: `You assist with a roleplay world. Use this context as the source of truth.\n\n${contextBlock()}` },
        { role: 'user', content: prompt },
    ];
    const res = await svc.sendRequest(profileId, messages, maxTokens, { stream: false, extractData: true, includePreset: true, includeInstruct: true }, {});
    return String(res?.content ?? res ?? '');
}

async function quiet(prompt, maxTokens = 1800) {
    const s = S();
    const ctx = getContext();
    const svc = ctx.ConnectionManagerRequestService;
    let profId = s.apiProfile;
    if (profId && !profiles().some((p) => p.id === profId)) {
        window.toastr?.warning(t('t_api_missing'));
        profId = '';
    }
    if (profId && svc) return await viaProfile(profId, prompt, maxTokens);

    let out = '';
    try {
        out = await ctx.generateQuietPrompt({ quietPrompt: prompt, skipWIAN: S().loreMode === 'none' });
    } catch (e) {
        console.warn('[Holiday Forge] quiet prompt (object form) failed', e);
    }
    if (!out || typeof out !== 'string') {
        try { out = await ctx.generateQuietPrompt(prompt, false, S().loreMode === 'none'); } catch (e) { console.warn('[Holiday Forge] quiet prompt (legacy form) failed', e); }
    }
    if ((!out || !String(out).trim()) && svc) {
        const sel = ctx.extensionSettings?.connectionManager?.selectedProfile || ES().connectionManager?.selectedProfile;
        if (sel) return await viaProfile(sel, prompt, maxTokens);
    }
    return String(out || '');
}

function parseJsonList(text) {
    const x = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '').trim();
    const a = x.indexOf('[');
    const b = x.lastIndexOf(']');
    if (a >= 0 && b > a) {
        try {
            const d = JSON.parse(x.slice(a, b + 1).replace(/,\s*([\]}])/g, '$1'));
            if (Array.isArray(d)) return d;
        } catch { /* fall back to object-by-object parsing */ }
    }
    const objs = [];
    let depth = 0, start = -1, inStr = false, skip = false;
    for (let i = 0; i < x.length; i++) {
        const c = x[i];
        if (inStr) { if (skip) skip = false; else if (c === '\\') skip = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') { inStr = true; continue; }
        if (c === '{') { if (depth === 0) start = i; depth++; }
        else if (c === '}') {
            depth--;
            if (depth === 0 && start >= 0) {
                try { objs.push(JSON.parse(x.slice(start, i + 1).replace(/,\s*}/g, '}'))); } catch { /* skip broken item */ }
                start = -1;
            }
            if (depth < 0) depth = 0;
        }
    }
    if (objs.length === 1 && Array.isArray(objs[0].holidays)) return objs[0].holidays;
    if (objs.length) return objs;
    console.warn('[Holiday Forge] unparseable reply:', text);
    throw new Error(t('t_fail'));
}

function profileBlock(p, cal) {
    return [
        `- World: ${p.world || 'infer from the character card / world info'}`,
        `- Faith / belief system: ${p.faith || 'infer from context'}`,
        `- Region / culture: ${p.region || 'infer from context'}`,
        `- Calendar: ${p.calendarType === 'custom' ? 'custom' : 'Gregorian'}; months numbered ${cal.map((m, i) => `${i + 1}=${m.name}(${m.days}d)`).join(', ')}`,
        p.rules ? `- Custom rules: ${p.rules}` : '',
    ].filter(Boolean).join('\n');
}

function normalize(list, cal, source) {
    return list
        .filter((x) => x && x.name)
        .map((x) => {
            let month = x.month;
            if (typeof month === 'string' && isNaN(+month)) {
                const q = month.trim().toLowerCase();
                const i = cal.findIndex((c) => c.name.toLowerCase() === q || (c.gen && c.gen.toLowerCase() === q));
                let j = i;
                if (j < 0 && cal.length === 12) {
                    // gregorian calendar: accept English or Russian month names whatever the UI language is
                    j = GREGORIAN.findIndex(([n], k) => n.toLowerCase() === q || GREG_RU[k][0].toLowerCase() === q || GREG_RU[k][1] === q);
                }
                month = j >= 0 ? j + 1 : 1;
            }
            month = mIdx(cal, month);
            return {
                id: uid(),
                name: String(x.name).trim(),
                month,
                day: dClamp(cal, month, x.day),
                year: null,
                repeat: true,
                type: TYPES[x.type] ? x.type : 'cultural',
                description: String(x.description || '').trim(),
                traditions: String(x.traditions || '').trim(),
                tone: String(x.tone || '').trim(),
                icon: iconKey(x.icon),
                source,
                hidden: false,
            };
        });
}

const JSON_SHAPE = (cal) => `Return ONLY a valid JSON array. No markdown, no commentary. Each item:
{"name":"","month":<number 1-${cal.length}>,"day":<number>,"type":"religious|cultural|seasonal|personal","description":"1-2 sentences","traditions":"1-3 short customs","tone":"2-3 words","icon":"<one word from: ${ICON_WORDS.join(', ')}>"}
Keep the "type" value in English. ${t('gl_line')[S().genLang] || t('gl_line').chat}`;

async function generate(userPrompt) {
    const s = S();
    const p = P();
    const cal = calendar(p);
    const existing = holidays().map((h) => h.name).join('; ') || 'none';
    let lore = '';
    if (s.useLore) {
        try { lore = (await collectLore()).text; } catch (e) { console.warn('[Holiday Forge] lore', e); }
    }
    const profileNoRules = profileBlock(p, cal).split('\n').filter((l) => !l.startsWith('- Custom rules')).join('\n');
    const rules = String(p.rules || '').trim();
    const realWorld = /real[- ]?world|real life|real holidays|реальн|настоящ/i.test(`${rules} ${p.world || ''}`);
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text or dialogue.]
Create ${s.count} holidays and celebrations for the world described below.

WORLD PROFILE
${profileNoRules}

${rules ? `RULES: binding. Follow every rule literally. They override your own taste, the style hint, and anything in the character card, world info or chat.
${rules}
` : ''}
HOW TO WORK
- The profile and the rules decide what the holidays are. The character card, world info and chat are background only: never let them pull the holidays away from the profile.
${realWorld ? '- The setting uses REAL-WORLD holidays: choose holidays that actually exist (national and public holidays, traditional seasonal festivals, worldwide ones such as Christmas, New Year, Halloween, with their real dates), described accurately for this setting. Do not invent substitutes for them.\n' : '- If the profile or rules point to a real country or era, use real holidays of it with their real dates instead of inventing new ones.\n'}- Do not turn every holiday into a feature of the fandom (powers, factions, special abilities, ...). Only do that where the rules explicitly allow it, and then only for a few entries; most should be ordinary for the setting.
- Give a varied mix (public holidays, seasonal festivals, school or community events, personal observances) that fits the region, era and technology level.
STYLE: ${STYLE_PROMPTS[s.style] || STYLE_PROMPTS.balanced}
USER REQUEST: ${userPrompt || 'none, use your judgement within the rules'}
ALREADY EXISTING (do not duplicate): ${existing}
${lore ? `LOREBOOK EXCERPTS (background):\n${lore}\n` : ''}
${JSON_SHAPE(cal)}`;
    const raw = await quiet(prompt);
    return mergeGenerated(normalize(parseJsonList(raw), cal, 'generated'));
}

async function scanLorebook() {
    const p = P();
    const cal = calendar(p);
    const lore = await collectLore();
    if (!lore.text) return -1;
    const existing = holidays().map((h) => h.name).join('; ') || 'none';
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
Below are lorebook (World Info) entries of this roleplay world. Extract every holiday, festival, ritual day or celebration that they mention or clearly imply. Use their dates if given; otherwise choose a fitting date for the calendar. Do not invent unrelated holidays.
World profile:
${profileBlock(p, cal)}
Already existing (skip these): ${existing}
Lorebook entries:
${lore.text}

${JSON_SHAPE(cal)}
If nothing is found, return [].`;
    const raw = await quiet(prompt);
    return mergeGenerated(normalize(parseJsonList(raw), cal, 'lorebook'));
}

/** The whole chat, even if the in-memory list only holds part of it: ask the server for the full file, fall back to memory. */
async function getFullChat() {
    const ctx = getContext();
    const mem = ctx.chat || [];
    try {
        const id = chatIdNow();
        const ch = ctx.characters?.[ctx.characterId];
        let url = null, body = null;
        if (id && ctx.groupId) { url = '/api/chats/group/get'; body = { id }; }
        else if (id && ch) { url = '/api/chats/get'; body = { ch_name: ch.name, file_name: String(id).replace(/\.jsonl$/, ''), avatar_url: ch.avatar }; }
        if (url && ctx.getRequestHeaders) {
            const r = await fetch(url, { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(body) });
            if (r.ok) {
                const data = await r.json();
                if (Array.isArray(data)) {
                    const msgs = data.filter((m) => m && !m.chat_metadata && m.mes !== undefined);
                    dlog(`full chat: server ${msgs.length}, memory ${mem.length}`);
                    if (msgs.length > mem.length) return msgs;
                }
            } else dlog(`full chat fetch HTTP ${r.status}`);
        }
    } catch (e) { dlog('full chat fetch failed: ' + (e?.message || e)); }
    return mem;
}

const chatList = (msgs) => (msgs || []).filter(isMsg);

function chunkMessages(list, maxChars = 8000, perMsg = 1200) {
    const chunks = [];
    let cur = [];
    let len = 0;
    for (const m of list) {
        const line = `${m.name}: ${String(m.mes).replace(/\s+/g, ' ').slice(0, perMsg)}`;
        if (len + line.length > maxChars && cur.length) { chunks.push(cur.join('\n')); cur = []; len = 0; }
        cur.push(line);
        len += line.length + 1;
    }
    if (cur.length) chunks.push(cur.join('\n'));
    return chunks;
}

async function findInChat(whole, msgs) {
    const p = P();
    const cal = calendar(p);
    const list = chatList(msgs || getContext().chat);
    if (!list.length) return -1;
    const chunks = chunkMessages(whole ? list : list.slice(-40));
    const run = ui.runId;
    let added = 0, failed = 0;
    for (let i = 0; i < chunks.length; i++) {
        if (ui.runId !== run) break; // cancelled
        ui.progress = { done: i, total: chunks.length };
        updateProgress();
        const existing = holidays().map((h) => h.name).join('; ') || 'none';
        const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
Read this roleplay excerpt${chunks.length > 1 ? ` (part ${i + 1} of ${chunks.length} of a longer chat)` : ''}. List every holiday, festival or celebration that the characters mention, plan or celebrate. Use dates from the text if given, otherwise pick a fitting date for the calendar.
World profile:
${profileBlock(p, cal)}
Already existing (skip these): ${existing}
Excerpt:
${chunks[i]}

${JSON_SHAPE(cal)}
If nothing is found, return [].`;
        try {
            added += mergeGenerated(normalize(parseJsonList(await quiet(prompt)), cal, 'chat'));
        } catch (e) {
            failed++;
            dlog(`chunk ${i + 1} failed: ${e?.message || e}`);
            if (failed >= 3 && added === 0 && failed === i + 1) throw e;
        }
    }
    ui.progress = null;
    return added;
}

function monthFromAny(cal, v) {
    if (typeof v === 'number' || /^\d+$/.test(String(v).trim())) return mIdx(cal, v);
    const q = String(v).trim().toLowerCase();
    let i = cal.findIndex((c) => c.name.toLowerCase() === q || (c.gen && c.gen.toLowerCase() === q));
    if (i < 0 && cal.length === 12) i = GREGORIAN.findIndex(([n], k) => n.toLowerCase() === q || GREG_RU[k][0].toLowerCase() === q || GREG_RU[k][1] === q);
    return i >= 0 ? i + 1 : null;
}

/** Ask the model for the story's current date. Returns { label, minutes, evidence } or null. Hidden messages are included. */
async function scanRpDate() {
    const p = P();
    const cal = calendar(p);
    const list = chatList(getContext().chat);
    if (!list.length) return null;
    let text = '';
    for (let i = list.length - 1; i >= 0 && text.length < 9000; i--) {
        text = `${list[i].name}: ${String(list[i].mes).replace(/\s+/g, ' ').slice(0, 1200)}\n${text}`;
    }
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
Read this roleplay excerpt and work out the CURRENT in-story date at the END of the excerpt (the latest moment). Use explicit dates, weekdays, holidays, seasons and relative words such as "tomorrow" or "last night" that refer to dated events. If the story never gives or implies a date, answer {"found":false}.
Calendar: ${p.calendarType === 'custom' ? 'custom' : 'Gregorian'}; months numbered ${cal.map((m, i) => `${i + 1}=${m.name}(${m.days}d)`).join(', ')}
Return ONLY a JSON object, no markdown, no commentary:
{"found":true,"day":<number>,"month":<number 1-${cal.length}>,"year":<number or null>,"hour":<0-23 or null>,"evidence":"short quote or reason"}
Excerpt:
${text}`;
    const o = parseJsonList(await rawQuiet(prompt, 500))[0];
    if (!o || o.found === false) return null;
    const month = monthFromAny(cal, o.month);
    if (!month || !o.day) return null;
    const np = nowParts();
    const yr = o.year === null || o.year === undefined || Number.isNaN(Math.round(+o.year)) ? np.y : Math.round(+o.year);
    const hr = o.hour === null || o.hour === undefined || Number.isNaN(Math.round(+o.hour)) ? np.h : clamp(Math.round(+o.hour), 0, 23);
    const day = dClamp(cal, month, o.day);
    return {
        label: `${fmtDate(cal, yr, month, day)}, ${String(hr).padStart(2, '0')}:00`,
        minutes: toDay(cal, yr, month, day) * 1440 + hr * 60 - Math.round(S().offset) * 1440,
        evidence: String(o.evidence || '—').slice(0, 200),
    };
}

function parseJsonObject(text) {
    const x = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '').trim();
    const a = x.indexOf('{');
    const b = x.lastIndexOf('}');
    if (a >= 0 && b > a) {
        try {
            const d = JSON.parse(x.slice(a, b + 1).replace(/,\s*([\]}])/g, '$1'));
            if (d && typeof d === 'object' && !Array.isArray(d)) return d;
        } catch { /* fall back to scanning for the first complete object */ }
    }
    let depth = 0, start = -1, inStr = false, skip = false;
    for (let i = 0; i < x.length; i++) {
        const c = x[i];
        if (inStr) { if (skip) skip = false; else if (c === '\\') skip = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') { inStr = true; continue; }
        if (c === '{') { if (depth === 0) start = i; depth++; }
        else if (c === '}') {
            depth--;
            if (depth === 0 && start >= 0) {
                try { return JSON.parse(x.slice(start, i + 1).replace(/,\s*}/g, '}')); } catch { start = -1; }
            }
            if (depth < 0) depth = 0;
        }
    }
    console.warn('[Holiday Forge] unparseable world reply:', text);
    throw new Error(t('t_fd_bad'));
}

/** Fill a world profile (and optionally canon holidays) from what the model knows about a franchise. Returns null: it shows its own toast. */
async function buildWorldFromFandom(fandom, focus, withHolidays, mode) {
    const s = S();
    const count = clamp(s.count || 8, 3, 15);
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Ignore the current chat's own setting: use ONLY your knowledge of the franchise below. Do not write story text.]
Franchise: ${fandom}${focus ? `\nFocus: ${focus}` : ''}
Describe this setting as a world profile that will be used to generate in-world holidays and celebrations. Fields:
- "name": short profile name
- "world": 2-4 sentences: setting, era, tone, key peoples and regions
- "faith": canon religions, belief systems or spiritual traditions (short)
- "region": cultures, nations or places that matter for celebrations
- "calendarType": "custom" ONLY if the canon has its own named months or calendar, otherwise "gregorian"
- "months": for a custom calendar "Name:days, Name:days, ..."; otherwise ""
- "rules": 2-5 short rules for holidays in this world (for example which real-world holidays do NOT exist, the seasonal cycle, technology level, canon festivals to use)
${withHolidays ? `- "holidays": ${count} canon festivals, celebrations or traditional observances of the franchise (or very faithful to its culture). Each: {"name":"","month":<number>,"day":<number>,"type":"religious|cultural|seasonal|personal","description":"1-2 sentences","traditions":"1-3 short customs","tone":"2-3 words","icon":"<one word from: ${ICON_WORDS.join(', ')}>"}. Number months by the calendar you define above.` : ''}
Do not invent canon facts you are unsure about; stay generic and say so briefly in "rules" instead.
Return ONLY one JSON object. No markdown, no commentary. Keep "type" and "calendarType" values in English. ${t('gl_line')[s.genLang] || t('gl_line').chat}`;
    return applyWorld(parseJsonObject(await quiet(prompt, withHolidays ? 2800 : 1200)), fandom, withHolidays, mode);
}

/** Turn the model's world JSON into a profile (new or overwritten) and optionally add its holidays. Returns null: it shows its own toast. */
function applyWorld(o, fallbackName, withHolidays, mode) {
    const s = S();
    const clean = (v, n) => String(v || '').trim().slice(0, n);
    let calendarType = o.calendarType === 'custom' ? 'custom' : 'gregorian';
    let months = clean(o.months, 600);
    if (calendarType === 'custom' && parseMonths(months).length < 2) { calendarType = 'gregorian'; months = ''; }
    const fields = { name: clean(o.name || fallbackName, 60), world: clean(o.world, 900), faith: clean(o.faith, 400), region: clean(o.region, 400), rules: clean(o.rules, 900), calendarType, months };
    if (!fields.world && !fields.faith && !fields.rules) throw new Error(t('t_fd_bad'));

    const st = C();
    let prof;
    if (mode === 'overwrite') {
        prof = P();
        Object.assign(prof, fields);
    } else {
        const id = uid();
        if (Object.values(s.profiles).some((x) => x.name === fields.name)) fields.name += ' (2)';
        prof = s.profiles[id] = { ...newProfile(id, fields.name), ...fields };
        if (st) st.profileId = id;
    }
    // a different calendar makes the old in-world date meaningless: reset it (use "Scan date from chat" afterwards)
    if (st && (calendarType === 'custom' || mode !== 'overwrite')) st.clock = null;
    saveSettingsDebounced();
    saveChat();

    let added = 0;
    if (withHolidays && st && Array.isArray(o.holidays)) added = mergeGenerated(normalize(o.holidays, calendar(prof), 'generated'));
    window.toastr?.success(t('t_fd_done', prof.name, added));
    return null;
}

/** Fill a world profile (and optionally holidays) from the lorebook entries (all active books, or only the ones picked). */
async function buildWorldFromLore(withHolidays, mode) {
    const s = S();
    const lore = await collectLore({ all: true, max: 12000, per: 1200 });
    if (!lore.text) return -1;
    const count = clamp(s.count || 8, 3, 15);
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
Below are lorebook (World Info) entries that describe a roleplay world. Build a world profile that will be used to generate in-world holidays and celebrations. Use ONLY what the entries say; where they say nothing, stay generic instead of inventing facts. Fields:
- "name": short profile name
- "world": 2-4 sentences: setting, era, tone, key peoples and regions
- "faith": religions, belief systems or spiritual traditions described (short)
- "region": cultures, nations or places that matter for celebrations
- "calendarType": "custom" ONLY if the lore defines its own named months or calendar, otherwise "gregorian"
- "months": for a custom calendar "Name:days, Name:days, ..."; otherwise ""
- "rules": 2-5 short rules for holidays in this world, taken from the lore (for example banned or unknown festivals, seasonal cycle, technology level)
${withHolidays ? `- "holidays": up to ${count} holidays or festivals that the lore describes or clearly implies; if it gives fewer, add fitting ones consistent with the lore. Each: {"name":"","month":<number>,"day":<number>,"type":"religious|cultural|seasonal|personal","description":"1-2 sentences","traditions":"1-3 short customs","tone":"2-3 words","icon":"<one word from: ${ICON_WORDS.join(', ')}>"}. Number months by the calendar you define above.` : ''}
Lorebook entries:
${lore.text}

Return ONLY one JSON object. No markdown, no commentary. Keep "type" and "calendarType" values in English. ${t('gl_line')[s.genLang] || t('gl_line').chat}`;
    const fallback = lore.books.length === 1 ? lore.books[0] : 'Lorebook world';
    return applyWorld(parseJsonObject(await quiet(prompt, withHolidays ? 2800 : 1200)), fallback, withHolidays, mode);
}

async function ideasFor(h) {
    const p = P();
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
Suggest 3 short, concrete scene ideas (one sentence each, as a bullet list) for how the characters could spend "${h.name}" (${h.type}: ${descOf(h)}) in this roleplay. Use the characters, setting and current mood of the chat. World: ${p.world || 'see context'}; faith: ${p.faith || 'see context'}. ${t('gl_line')[S().genLang] || t('gl_line').chat}`;
    return (await quiet(prompt, 600)).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

/* ------------------------------------------------------------------- html */

const typeChip = (ty) => `<span class="hf-chip" style="--c:${TYPES[ty]?.color || '#999'}"><i class="fa-solid ${TYPES[ty]?.fa || 'fa-star'}"></i> ${esc(t('type_' + ty))}</span>`;
const srcLabel = (h) => t('src_' + (h.source || 'generated'));

function cdTiles(totalMin) {
    const m = Math.max(0, totalMin);
    const tile = (n, l) => `<div class="hf-tile"><b>${n}</b><span>${l}</span></div>`;
    return tile(Math.floor(m / 1440), t('u_days')) + tile(Math.floor((m % 1440) / 60), t('u_hours')) + tile(m % 60, t('u_min'));
}

function inlineCd(mins) {
    const m = Math.max(0, Math.floor(mins));
    const days = Math.ceil(m / 1440); // equals the calendar-day distance, like "in 5d" in the lists
    if (days >= 2) return `${days}${t('s_d')}`;
    const h = Math.floor(m / 60);
    return h > 0 ? `${h}${t('s_h')} ${m % 60}${t('s_m')}` : `${m}${t('s_m')}`;
}

function whenLabel(delta) {
    return delta === 0 ? t('today') : delta === 1 ? t('tomorrow') : t('in_days', delta);
}

function miniRow(x, cal) {
    const h = x.h;
    return `<div class="hf-row" style="--c:${TYPES[h.type]?.color}">
        <div class="hf-ico">${hIcon(h)}</div>
        <div class="hf-grow"><div class="hf-name">${esc(h.name)}</div><div class="hf-sub">${esc(fmtMD(cal, h.month, h.day))}</div></div>
        <div class="hf-when ${x.delta === 0 ? 'now' : ''}">${whenLabel(x.delta)}</div></div>`;
}

async function loadLoreNames() {
    try {
        const wi = await import('../../../world-info.js');
        if (Array.isArray(wi.world_names)) ui.loreNames = [...wi.world_names];
        const sv = S();
        if (ui.loreNames.length && Array.isArray(sv.loreBooks)) { // forget books that no longer exist
            const keep = sv.loreBooks.filter((b) => ui.loreNames.includes(b));
            if (keep.length !== sv.loreBooks.length) { sv.loreBooks = keep; saveSettingsDebounced(); }
        }
    } catch (e) { dlog('lore names: ' + (e?.message || e)); }
    if (!ui.loreNames.length && Array.isArray(getContext().worldNames)) ui.loreNames = [...getContext().worldNames];
    if (ui.open && ['holidays', 'settings'].includes(ui.tab) && !ui.editing) renderBody();
}

function loreSelect() {
    const s = S();
    const names = ui.loreNames || [];
    const books = Array.isArray(s.loreBooks) ? s.loreBooks : [];
    const picked = names.length ? books.filter((b) => names.includes(b)) : books;
    const mode = s.loreMode === 'selected' || s.loreMode === 'none' ? s.loreMode : 'active';
    const opt = (v, label) => `<option value="${v}" ${mode === v ? 'selected' : ''}>${label}</option>`;
    return `<label>${t('lore_src')}<select class="text_pole" data-set="loreMode">${opt('active', t('lore_active'))}${opt('selected', t('lore_selected'))}${opt('none', t('lore_none_mode'))}</select></label>
        ${mode === 'none' ? `<div class="hf-sub">${t('lore_none_note')}</div>` : ''}
        ${mode === 'selected' ? `<div class="hf-loremeta"><b class="hf-lorecount">${t('lore_count', picked.length, names.length)}</b>
            <span class="hf-lorebtns"><button type="button" class="hf-btn small" data-hf="lore-all">${t('lore_all')}</button>
            <button type="button" class="hf-btn small" data-hf="lore-clear" ${picked.length ? '' : 'disabled'}>${t('lore_clear')}</button></span></div>
            <div class="hf-lorelist">${names.length ? names.map((n) => `<label class="checkbox_label"><input type="checkbox" data-lore="${esc(n)}" ${books.includes(n) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('') : `<div class="hf-sub">${t('lore_none')}</div>`}</div>` : ''}`;
}

function refreshLoreCount() {
    const names = ui.loreNames || [];
    const picked = (S().loreBooks || []).filter((b) => !names.length || names.includes(b)).length;
    document.querySelectorAll('.hf-lorecount').forEach((el) => { el.textContent = t('lore_count', picked, names.length); });
    document.querySelectorAll('[data-hf="lore-clear"]').forEach((b) => { b.disabled = !picked; });
}

function apiSelect() {
    const s = S();
    const ps = profiles();
    const ok = !!getContext().ConnectionManagerRequestService && ps.length > 0;
    return `<label>${t('api_profile')}<select class="text_pole" data-set="apiProfile" ${ok ? '' : 'disabled'}>
        <option value="">${t('api_current')}</option>
        ${ps.map((p) => `<option value="${esc(p.id)}" ${s.apiProfile === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
        ${ok ? '' : `<small>${t('api_missing')}</small>`}</label>`;
}

function viewOverview() {
    const np = nowParts();
    const list = upcoming();
    const today = list.filter((x) => x.delta === 0);
    const next = list.find((x) => x.delta > 0);
    let html = '';
    if (!visible().length) {
        html += `<div class="hf-empty"><div class="hf-bigico"><i class="fa-solid fa-calendar-days"></i></div><p>${t('no_holidays')}</p>
            <button class="hf-btn primary" data-hf="goto" data-tab="holidays">${t('gen_first')}</button></div>`;
    } else {
        for (const x of today) {
            html += `<div class="hf-today" style="--c:${TYPES[x.h.type]?.color}"><div class="hf-today-h"><i class="fa-solid fa-champagne-glasses"></i> ${t('today')} — ${esc(x.h.name)}</div>
                <div class="hf-sub">${esc(descOf(x.h, x.year))}</div>${x.h.traditions ? `<div class="hf-sub"><b>${t('traditions')}:</b> ${esc(x.h.traditions)}</div>` : ''}
                <button class="hf-btn small" data-hf="ideas" data-id="${x.h.id}">${t('scene_ideas')}</button>
                <div class="hf-ideas">${esc(ui.ideas[x.h.id] || '')}</div></div>`;
        }
        if (next) {
            html += `<div class="hf-hero" style="--c:${TYPES[next.h.type]?.color}">
                <div class="hf-hero-top">${typeChip(next.h.type)}<span class="hf-sub">${esc(fmtMD(np.cal, next.h.month, next.h.day))}</span></div>
                <div class="hf-hero-name">${esc(next.h.name)}</div>
                <div class="hf-cd" data-serial="${next.serial}">${cdTiles(next.mins)}</div>
                <div class="hf-sub">${t('cd_note')}</div>
                <div class="hf-sub">${esc(descOf(next.h, next.year))}</div>
                <button class="hf-btn small" data-hf="ideas" data-id="${next.h.id}">${t('scene_ideas')}</button>
                <div class="hf-ideas">${esc(ui.ideas[next.h.id] || '')}</div></div>`;
        }
        html += `<div class="hf-h">${t('next3')}</div><div class="hf-card">${list.slice(0, 3).map((x) => miniRow(x, np.cal)).join('') || `<div class="hf-sub">${esc(nextYearHint())}</div>`}</div>`;
    }
    const monthOpts = np.cal.map((m, i) => `<option value="${i + 1}" ${i + 1 === np.m ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
    html += `<details class="hf-card hf-clock"><summary><i class="fa-solid fa-clock"></i><span class="hf-clock-line">${t('clock')} <b>${esc(fmtDate(np.cal, np.y, np.m, np.d))}, ${String(np.h).padStart(2, '0')}:${String(np.min).padStart(2, '0')}</b></span><span class="hf-badge">${t('ds_' + ui.dateSource)}</span></summary>
        <div class="hf-grid">
            <label>${t('day')}<input class="text_pole" type="number" id="hf_cd_d" value="${np.d}" min="1"></label>
            <label>${t('month')}<select class="text_pole" id="hf_cd_m">${monthOpts}</select></label>
            <label>${t('year')}<input class="text_pole" type="number" id="hf_cd_y" value="${np.y}"></label>
            <label>${t('hour')}<input class="text_pole" type="number" id="hf_cd_h" value="${np.h}" min="0" max="23"></label>
        </div>
        <div class="hf-actions">
            <button class="hf-btn primary" data-hf="setclock">${t('set_date')}</button>
            <button class="hf-btn" data-hf="advance" data-n="1">${t('plus1')}</button>
            <button class="hf-btn" data-hf="advance" data-n="7">${t('plus7')}</button>
        </div></details>`;
    html += `<div class="hf-actions"><button class="hf-btn" data-hf="scan-date" ${ui.busy ? 'disabled' : ''}><i class="fa-solid fa-magnifying-glass-location"></i> ${t('scan_date')}</button></div>`;
    return html;
}

function holidayCard(h, cal) {
    const mention = C().mentions[h.id];
    return `<details class="hf-hcard" style="--c:${TYPES[h.type]?.color}">
        <summary><div class="hf-ico">${hIcon(h)}</div>
            <div class="hf-grow"><div class="hf-name">${esc(h.name)} ${h.hidden ? `<span class="hf-badge">${t('hidden')}</span>` : ''}</div>
            <div class="hf-sub">${esc(fmtMD(cal, h.month, h.day))}${h.year ? ' ' + esc(h.year) : ''} · ${srcLabel(h)}${h.repeat === false ? ' · ' + t('one_off') : ''}${mention ? ` · <i class="fa-solid fa-comment"></i> ×${mention.count}` : ''}</div></div>
            ${typeChip(h.type)}</summary>
        <div class="hf-hbody">
            ${descOf(h) ? `<p>${esc(descOf(h))}</p>` : ''}
            ${h.traditions ? `<p><b>${t('traditions')}:</b> ${esc(h.traditions)}</p>` : ''}
            ${h.tone ? `<p><b>${t('tone')}:</b> ${esc(h.tone)}</p>` : ''}
            <div class="hf-actions">
                <button class="hf-btn small" data-hf="edit" data-id="${h.id}">${t('edit')}</button>
                <button class="hf-btn small" data-hf="hide" data-id="${h.id}">${h.hidden ? t('show') : t('hide')}</button>
                <button class="hf-btn small danger" data-hf="del" data-id="${h.id}">${t('del')}</button>
            </div></div></details>`;
}

function viewHolidays() {
    const { cal } = nowParts();
    const s = S();
    if (ui.editing) return viewEditor(cal);
    const filters = ['all', ...Object.keys(TYPES)];
    const list = holidays()
        .filter((h) => ui.filter === 'all' || h.type === ui.filter)
        .sort((a, b) => dayOfYear(cal, a.month, a.day) - dayOfYear(cal, b.month, b.day));
    const dis = ui.busy ? 'disabled' : '';
    if (ui.selMode) return viewSelection(list, filters, cal);
    return `<div class="hf-card">
            <div class="hf-h">${t('gen_h')}</div>
            <textarea class="text_pole" id="hf_gen_prompt" rows="2" placeholder="${esc(t('gen_ph'))}"></textarea>
            ${apiSelect()}
            <label class="checkbox_label"><input type="checkbox" data-set="useLore" ${s.useLore ? 'checked' : ''} ${s.loreMode === 'none' ? 'disabled' : ''}><span>${t('use_lore')}</span></label>
            ${loreSelect()}
            <div class="hf-actions">
                <label class="hf-inline">${t('count')} <input class="text_pole hf-num" type="number" id="hf_gen_count" min="1" max="20" value="${s.count}"></label>
                <button class="hf-btn primary" data-hf="generate" ${dis}>${ui.busy ? t('generating') : t('generate')}</button>
            </div>
            <div class="hf-actions">
                <button class="hf-btn" data-hf="lore-scan" ${dis}>${t('scan_lore')}</button>
                <button class="hf-btn" data-hf="add">${t('add_own')}</button>
            </div>
            <div class="hf-actions">
                <button class="hf-btn small" data-hf="exp-holidays"><i class="fa-solid fa-download"></i> ${t('io_short_exp')}</button>
                <button class="hf-btn small" data-hf="profile-import"><i class="fa-solid fa-upload"></i> ${t('io_short_imp')}</button>
            </div>
            <input type="file" id="hf_import_file" accept=".json,application/json" hidden></div>
        ${holidays().length > 1 ? `<div class="hf-actions"><button class="hf-btn small" data-hf="sel-start"><i class="fa-regular fa-square-check"></i> ${t('sel_btn')}</button></div>` : ''}
        <div class="hf-filters">${filters.map((f) => `<button class="hf-pill ${ui.filter === f ? 'on' : ''}" data-hf="filter" data-f="${f}">${f === 'all' ? t('all') : '<i class="fa-solid ' + TYPES[f].fa + '"></i> ' + t('type_' + f)}</button>`).join('')}</div>
        ${list.map((h) => holidayCard(h, cal)).join('') || `<div class="hf-empty"><p>${t('nothing_here')}</p></div>`}`;
}

function filtersHtml(filters) {
    return `<div class="hf-filters">${filters.map((f) => `<button class="hf-pill ${ui.filter === f ? 'on' : ''}" data-hf="filter" data-f="${f}">${f === 'all' ? t('all') : '<i class="fa-solid ' + TYPES[f].fa + '"></i> ' + t('type_' + f)}</button>`).join('')}</div>`;
}

/** Selection mode of the Holidays tab: tap rows to tick them, then delete all ticked at once. */
function viewSelection(list, filters, cal) {
    const n = Object.keys(ui.selected).filter((id) => ui.selected[id]).length;
    const rows = list.map((h) => {
        const on = !!ui.selected[h.id];
        return `<div class="hf-selrow ${on ? 'on' : ''}" data-hf="sel-toggle" data-id="${h.id}" style="--c:${TYPES[h.type]?.color}">
            <i class="${on ? 'fa-solid fa-square-check' : 'fa-regular fa-square'} hf-selbox"></i><div class="hf-ico">${hIcon(h)}</div>
            <div class="hf-grow"><div class="hf-name">${esc(h.name)}</div><div class="hf-sub">${esc(fmtMD(cal, h.month, h.day))} · ${srcLabel(h)}</div></div>${typeChip(h.type)}</div>`;
    }).join('');
    return `<div class="hf-card hf-seltools"><div class="hf-h">${t('sel_n', n)}</div>
        <div class="hf-actions"><button class="hf-btn small" data-hf="sel-all">${t('sel_all')}</button><button class="hf-btn small" data-hf="sel-none">${t('sel_none')}</button>
        <button class="hf-btn small danger" data-hf="sel-delete" ${n ? '' : 'disabled'}><i class="fa-solid fa-trash"></i> ${t('sel_delete', n)}</button>
        <button class="hf-btn small" data-hf="sel-done">${t('sel_done')}</button></div></div>
        ${filtersHtml(filters)}${rows || `<div class="hf-empty"><p>${t('nothing_here')}</p></div>`}`;
}

function iconPickerHtml(cur) {
    const btn = (key, fa, label) => `<button type="button" class="hf-ip ${cur === key ? 'on' : ''}" data-hf="pick-icon" data-icon="${key}" title="${esc(label)}"><i class="fa-solid ${fa}"></i></button>`;
    return btn('', 'fa-wand-magic-sparkles', t('icon_auto')) + ICON_WORDS.map((k) => btn(k, ICONS[k], k)).join('');
}

function viewEditor(cal) {
    const h = ui.editing === 'new'
        ? { name: '', month: 1, day: 1, year: '', type: 'cultural', description: '', traditions: '', tone: '', repeat: true, ...(ui.editDraft || {}) }
        : holidays().find((x) => x.id === ui.editing) || {};
    return `<div class="hf-card"><div class="hf-h">${ui.editing === 'new' ? t('new_holiday') : t('edit_holiday')}</div>
        <label>${t('name')}<input class="text_pole" id="hf_e_name" value="${esc(h.name)}"></label>
        <div class="hf-grid">
            <label>${t('month')}<select class="text_pole" id="hf_e_month">${cal.map((m, i) => `<option value="${i + 1}" ${+h.month === i + 1 ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
            <label>${t('day')}<input class="text_pole" type="number" id="hf_e_day" min="1" value="${h.day}"></label>
            <label>${t('year_opt')}<input class="text_pole" type="number" id="hf_e_year" value="${h.year ?? ''}"></label>
            <label>${t('type')}<select class="text_pole" id="hf_e_type">${Object.keys(TYPES).map((ty) => `<option value="${ty}" ${h.type === ty ? 'selected' : ''}>${esc(t('type_' + ty))}</option>`).join('')}</select></label>
        </div>
        <label>${t('tone')}<input class="text_pole" id="hf_e_tone" value="${esc(h.tone)}" placeholder="${esc(t('tone_ph'))}"></label>
        <label>${t('description')}<textarea class="text_pole" id="hf_e_desc" rows="3">${esc(h.description)}</textarea></label>
        <label>${t('traditions')}<textarea class="text_pole" id="hf_e_trad" rows="3">${esc(h.traditions)}</textarea></label>
        <label class="checkbox_label"><input type="checkbox" id="hf_e_repeat" ${h.repeat !== false ? 'checked' : ''}><span>${t('repeat_opt')}</span></label>
        <div class="hf-h">${t('icon')}</div>
        <div class="hf-iconpick">${iconPickerHtml(ui.editIcon)}</div>
        <div class="hf-actions"><button class="hf-btn primary" data-hf="save-holiday">${t('save')}</button><button class="hf-btn" data-hf="cancel-edit">${t('cancel')}</button></div>
        <div class="hf-sub">${t('editor_note')}</div></div>`;
}

/* ---------------------------------------------------------------- birthdays */

function descOf(h, year) {
    if (h.kind !== 'birthday') return h.description || '';
    if (year === undefined) {
        const np = nowParts();
        year = fromDay(np.cal, occurrence(np.cal, h, np.day)).y;
    }
    const age = h.birthYear != null && year != null ? year - h.birthYear : null;
    return t('bd_desc', h.person || h.name, t('role_' + (h.role || 'npc')), age != null && age > 0 ? age : null);
}

/** The line that goes into the prompt (always English, like the rest of the injected text). */
function birthdayLine(x, cal) {
    const h = x.h;
    const who = h.role === 'bot' ? 'the character' : h.role === 'persona' ? "the user's persona" : 'an NPC';
    const age = h.birthYear != null ? x.year - h.birthYear : null;
    const turn = age != null && age > 0 ? `, turning ${age}` : '';
    return x.delta === 0
        ? `TODAY: birthday of ${h.person} (${who})${turn}.`
        : `In ${x.delta} day${x.delta === 1 ? '' : 's'} (${fmtMD(cal, h.month, h.day)}): birthday of ${h.person} (${who})${turn}.`;
}

function defaultPerson(role) {
    const ctx = getContext();
    if (role === 'bot') return ctx.characters?.[ctx.characterId]?.name || ctx.name2 || '';
    if (role === 'persona') return ctx.name1 || '';
    return '';
}

/** Adds a birthday as a normal recurring holiday (so countdown, calendar, widget and prompt injection just work). */
function addBirthday({ person, role, month, day, birthYear, source }) {
    const st = C();
    const existing = st.holidays.find((h) => h.kind === 'birthday' && h.role === role && String(h.person).toLowerCase() === person.toLowerCase());
    if (existing) {
        Object.assign(existing, { month, day, birthYear: birthYear ?? existing.birthYear ?? null, name: t('bd_title', person), hidden: false });
        saveChat();
        return 'updated';
    }
    st.holidays.push({
        id: uid(), kind: 'birthday', person, role, birthYear: birthYear ?? null, name: t('bd_title', person), month, day, year: null, repeat: true,
        type: 'personal', description: '', traditions: '', tone: '', icon: 'cake', source: source || 'manual', hidden: false,
    });
    saveChat();
    return 'added';
}

const BD_KEY = /(birth\s*-?\s*day|b-?day|date of birth|birth\s*date|(?<![\p{L}])born(?![\p{L}])|день рождения|дата рождения|родил(?:ся|ась|ось)|生日|出生|誕生日|생일)/iu;

function localAge(text) {
    const m = /(?:(?<![\p{L}])age|возраст)\s*[:\-–—]?\s*(\d{1,3})(?!\d)/iu.exec(text)
        || /(\d{1,3})\s*[- ]?\s*(?:years?[- ]old|y\.?o\.?(?![\p{L}])|лет(?![\p{L}])|года?(?![\p{L}]))/iu.exec(text);
    const n = m ? +m[1] : null;
    return n && n >= 1 && n <= 999 ? n : null;
}

/** Free and instant: a sentence that mentions birthday / born / date of birth and contains a date. */
function localBirthday(text, cal) {
    const sentences = String(text).replace(/<[^>]*>/g, ' ').split(/\n|(?<=[.!?。])\s+/);
    for (const raw of sentences) {
        const sn = raw.trim();
        if (!sn || !BD_KEY.test(sn)) continue;
        const k = sn.search(BD_KEY);
        const seg = sn.slice(Math.max(0, k - 10), k + 110);
        const hit = parseHoraeDate({ date: seg, time: '', abs: '' }, cal);
        if (hit) return { m: hit.m, d: hit.d, birthYear: hit.y ?? null, age: localAge(text), evidence: seg.trim().slice(0, 160) };
    }
    return null;
}

async function aiFindBirthday(src, role, cal) {
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
Read this ${role === 'persona' ? 'user persona' : 'character card'} text for "${src.person}". Find ${src.person}'s birthday (date of birth) ONLY if the text states it or clearly implies an exact date. A zodiac sign or season is not enough. Do not guess or invent. Also report the stated age if there is one.
Calendar: months numbered ${cal.map((m, i) => `${i + 1}=${m.name}(${m.days}d)`).join(', ')}
Return ONLY a JSON object, no markdown, no commentary:
{"found":true,"day":<number>,"month":<number 1-${cal.length}>,"birthYear":<number or null>,"age":<number or null>,"evidence":"short quote"}
or {"found":false}
Text:
${src.text.slice(0, 6000)}`;
    const o = parseJsonList(await quiet(prompt, 400))[0];
    if (!o || o.found === false) return null;
    const m = monthFromAny(cal, o.month);
    if (!m || !o.day) return null;
    const by = Math.round(+o.birthYear);
    const age = Math.round(+o.age);
    return { m, d: dClamp(cal, m, o.day), birthYear: Number.isNaN(by) ? null : by, age: Number.isNaN(age) || age < 1 ? null : age, evidence: String(o.evidence || '—').slice(0, 160) };
}

async function cardText(role) {
    const ctx = getContext();
    if (role === 'persona') {
        let desc = ctx.powerUserSettings?.persona_description;
        if (!desc) {
            try { desc = (await import('../../../power-user.js')).power_user?.persona_description; } catch (e) { dlog('persona text: ' + (e?.message || e)); }
        }
        return { person: ctx.name1 || 'User', text: String(desc || '') };
    }
    const ch = ctx.characters?.[ctx.characterId];
    const text = [ch?.description, ch?.personality, ch?.scenario, ch?.first_mes].filter(Boolean).join('\n');
    return { person: ch?.name || ctx.name2 || 'Character', text };
}

/** Find the birthday in the bot's or the persona's card: text search first (free), then the AI. Always asks before adding. */
async function findBirthday(role) {
    const cal = calendar(P());
    const np = nowParts();
    const src = await cardText(role);
    if (!src.text.trim()) { window.toastr?.warning(t('bd_card_empty', t('role_' + role))); return null; }
    const found = localBirthday(src.text, cal) || await aiFindBirthday(src, role, cal);
    if (!found) { window.toastr?.info(t('bd_none_found', src.person)); return null; }
    let birthYear = found.birthYear ?? null;
    if (birthYear == null && found.age != null) { // derive the year of birth from the stated age
        const passed = toDay(cal, np.y, found.m, found.d) <= np.day;
        birthYear = np.y - found.age - (passed ? 0 : 1);
    }
    if (birthYear != null && birthYear > np.y) birthYear = null;
    const label = `${fmtMD(cal, found.m, found.d)}${birthYear != null ? `, ${t('bd_born', birthYear)}` : ''}`;
    if (!confirm(t('bd_confirm', src.person, t('role_' + role), label, found.evidence))) return null;
    const r = addBirthday({ person: src.person, role, month: found.m, day: found.d, birthYear, source: 'card' });
    window.toastr?.success(t(r === 'added' ? 'bd_added' : 'bd_updated', src.person));
    return null;
}

function viewBirthdays() {
    const np = nowParts();
    const cal = np.cal;
    if (ui.bdEditing) return viewBirthdayEditor(cal);
    const ctx = getContext();
    const list = holidays().filter((h) => h.kind === 'birthday')
        .map((h) => { const serial = occurrence(cal, h, np.day); return { h, delta: serial - np.day, serial }; })
        .sort((a, b) => a.serial - b.serial);
    const dis = ui.busy ? 'disabled' : '';
    let html = `<div class="hf-card"><div class="hf-h"><i class="fa-solid fa-cake-candles"></i> ${t('bd_h')}</div><div class="hf-sub">${t('bd_hint')}</div>
        <div class="hf-actions">
            <button class="hf-btn primary" data-hf="bd-find" data-role="bot" ${dis}><i class="fa-solid fa-id-card"></i> ${t('bd_find_bot')}</button>
            <button class="hf-btn primary" data-hf="bd-find" data-role="persona" ${dis}><i class="fa-solid fa-user"></i> ${t('bd_find_persona')}</button></div>
        <div class="hf-sub">${esc(defaultPerson('bot') || '—')} · ${esc(defaultPerson('persona') || '—')}</div>
        <div class="hf-sub" style="margin-top:10px">${t('bd_add_h')}</div>
        <div class="hf-actions">
            <button class="hf-btn" data-hf="bd-add" data-role="bot"><i class="fa-solid fa-plus"></i> ${t('bd_add_bot')}</button>
            <button class="hf-btn" data-hf="bd-add" data-role="persona"><i class="fa-solid fa-plus"></i> ${t('bd_add_persona')}</button>
            <button class="hf-btn" data-hf="bd-add" data-role="npc"><i class="fa-solid fa-plus"></i> ${t('bd_add_npc')}</button></div></div>`;
    if (!list.length) return html + `<div class="hf-empty"><div class="hf-bigico"><i class="fa-solid fa-cake-candles"></i></div><p>${t('bd_empty')}</p></div>`;
    html += list.map(({ h, delta }) => {
        const passed = h.birthYear != null ? toDay(cal, np.y, h.month, h.day) <= np.day : false;
        const ageNow = h.birthYear != null ? np.y - h.birthYear - (passed ? 0 : 1) : null;
        return `<div class="hf-card hf-bdrow" style="--c:${TYPES.personal.color}">
            <div class="hf-row"><div class="hf-ico">${hIcon(h)}</div>
                <div class="hf-grow"><div class="hf-name">${esc(h.person)} <span class="hf-badge">${esc(t('role_' + (h.role || 'npc')))}</span>${h.hidden ? ` <span class="hf-badge">${t('hidden')}</span>` : ''}</div>
                <div class="hf-sub">${esc(fmtMD(cal, h.month, h.day))}${h.birthYear != null ? ` · ${t('bd_born', h.birthYear)}` : ''}${ageNow != null && ageNow > 0 ? ` · ${t('bd_age_now', ageNow)}` : ''} · ${srcLabel(h)}</div></div>
                <div class="hf-when ${delta === 0 ? 'now' : ''}">${whenLabel(delta)}</div></div>
            <div class="hf-actions"><button class="hf-btn small" data-hf="edit" data-id="${h.id}">${t('edit')}</button>
                <button class="hf-btn small" data-hf="hide" data-id="${h.id}">${h.hidden ? t('show') : t('hide')}</button>
                <button class="hf-btn small danger" data-hf="del" data-id="${h.id}">${t('del')}</button></div></div>`;
    }).join('');
    return html;
}

function viewBirthdayEditor(cal) {
    const ex = ui.bdEditing === 'new' ? null : holidays().find((x) => x.id === ui.bdEditing);
    const d = ex || { person: '', role: 'npc', month: 1, day: 1, birthYear: null, ...(ui.bdDraft || {}) };
    const auto = !ex && ui.bdDraft?.auto ? '1' : '0';
    return `<div class="hf-card"><div class="hf-h"><i class="fa-solid fa-cake-candles"></i> ${ex ? t('bd_edit') : t('bd_new')}</div>
        <label>${t('bd_role')}<select class="text_pole" id="hf_bd_role">${['bot', 'persona', 'npc'].map((r) => `<option value="${r}" ${d.role === r ? 'selected' : ''}>${esc(t('role_' + r))}</option>`).join('')}</select></label>
        <label>${t('bd_person')}<input class="text_pole" id="hf_bd_person" data-auto="${auto}" value="${esc(d.person)}"></label>
        <div class="hf-grid">
            <label>${t('month')}<select class="text_pole" id="hf_bd_month">${cal.map((m, i) => `<option value="${i + 1}" ${+d.month === i + 1 ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
            <label>${t('day')}<input class="text_pole" type="number" id="hf_bd_day" min="1" value="${d.day}"></label>
            <label>${t('bd_year')}<input class="text_pole" type="number" id="hf_bd_year" value="${d.birthYear ?? ''}"></label></div>
        <div class="hf-actions"><button class="hf-btn primary" data-hf="bd-save">${t('save')}</button><button class="hf-btn" data-hf="bd-cancel">${t('cancel')}</button></div></div>`;
}

function weekdayNames() {
    try {
        const f = new Intl.DateTimeFormat(lang(), { weekday: 'short', timeZone: 'UTC' });
        return [0, 1, 2, 3, 4, 5, 6].map((i) => f.format(new Date(Date.UTC(2024, 0, 1 + i)))); // 2024-01-01 is a Monday
    } catch { return ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']; }
}

function holidaysOn(cal, y, m, d) {
    return visible().filter((h) => mIdx(cal, h.month) === m && dClamp(cal, h.month, h.day) === d && (!hasFixedYear(h) || +h.year === y));
}

function calStep(dir) {
    const cal = nowParts().cal;
    let m = ui.calM + dir;
    let y = ui.calY;
    if (m < 1) { m = cal.length; y--; } else if (m > cal.length) { m = 1; y++; }
    ui.calM = m; ui.calY = y; ui.calSel = null;
    renderBody();
}

function viewCalendar() {
    const np = nowParts();
    const cal = np.cal;
    const st = C();
    if (ui.calY === null) { ui.calY = np.y; ui.calM = np.m; }
    ui.calM = mIdx(cal, ui.calM);
    const y = ui.calY, m = ui.calM, nd = cal[m - 1].days;
    let off = 0, heads = '';
    if (P().calendarType !== 'custom') {
        const dt = new Date(Date.UTC(2000, m - 1, 1));
        dt.setUTCFullYear(y);
        off = (dt.getUTCDay() + 6) % 7;
        heads = weekdayNames().map((w) => `<div class="hf-wd">${esc(w)}</div>`).join('');
    }
    let cells = '';
    for (let i = 0; i < off; i++) cells += '<div class="hf-day empty"></div>';
    for (let d = 1; d <= nd; d++) {
        const hs = holidaysOn(cal, y, m, d);
        const isToday = y === np.y && m === np.m && d === np.d;
        const past = y < np.y || (y === np.y && (m < np.m || (m === np.m && d < np.d)));
        const marks = hs.slice(0, 3).map((h) => `<i class="fa-solid ${holidayIcon(h)} ${celebratedIn(h, y) ? 'done' : ''}" style="--c:${TYPES[h.type]?.color}"></i>`).join('');
        cells += `<button class="hf-day ${isToday ? 'today' : ''} ${past ? 'past' : ''} ${ui.calSel === d ? 'sel' : ''}" data-hf="cal-day" data-d="${d}"><span class="hf-dn">${d}</span><span class="hf-dm">${marks}${hs.length > 3 ? `<small>+${hs.length - 3}</small>` : ''}</span></button>`;
    }
    let html = `<div class="hf-calhead">
        <button class="hf-btn small" data-hf="cal-yprev" aria-label="-1 year"><i class="fa-solid fa-angles-left"></i></button>
        <button class="hf-btn small" data-hf="cal-prev" aria-label="-1 month"><i class="fa-solid fa-chevron-left"></i></button>
        <div class="hf-caltitle">${esc(cal[m - 1].name)} ${y}</div>
        <button class="hf-btn small" data-hf="cal-next" aria-label="+1 month"><i class="fa-solid fa-chevron-right"></i></button>
        <button class="hf-btn small" data-hf="cal-ynext" aria-label="+1 year"><i class="fa-solid fa-angles-right"></i></button></div>
        <div class="hf-calgrid">${heads}${cells}</div>
        <div class="hf-actions"><button class="hf-btn small" data-hf="cal-today"><i class="fa-solid fa-crosshairs"></i> ${t('cal_today')}</button></div>`;

    if (ui.calSel) {
        const hs = holidaysOn(cal, y, m, ui.calSel);
        html += `<div class="hf-card"><div class="hf-h">${esc(fmtDate(cal, y, m, ui.calSel))}</div>`;
        html += hs.length ? hs.map((h) => `<div class="hf-calitem" style="--c:${TYPES[h.type]?.color}">
            <div class="hf-row"><div class="hf-ico">${hIcon(h)}</div><div class="hf-grow"><div class="hf-name">${esc(h.name)}</div><div class="hf-sub">${esc(descOf(h, y))}</div></div>${typeChip(h.type)}</div>
            <label class="checkbox_label"><input type="checkbox" data-hf="celebrate-y" data-id="${h.id}" data-y="${y}" ${celebratedIn(h, y) ? 'checked' : ''}><span>${t('cal_celebrated', y)}</span></label>
            <button class="hf-btn small" data-hf="edit" data-id="${h.id}">${t('edit')}</button></div>`).join('') : `<div class="hf-sub">${t('cal_none_day')}</div>`;
        html += `<div class="hf-actions"><button class="hf-btn small" data-hf="cal-add"><i class="fa-solid fa-plus"></i> ${t('cal_add')}</button></div></div>`;
    }

    const mem = visible().map((h) => {
        const c = st.celebrated[h.id];
        const ys = c && typeof c === 'object' ? Object.keys(c).filter((k) => c[k]).map(Number).sort((a, b) => a - b) : [];
        return { h, ys };
    }).filter((x) => x.ys.length);
    html += `<div class="hf-h">${t('cal_memory')}</div><div class="hf-card">${mem.length ? mem.map(({ h, ys }) => `<div class="hf-row" style="--c:${TYPES[h.type]?.color}"><div class="hf-ico">${hIcon(h)}</div><div class="hf-grow"><div class="hf-name">${esc(h.name)}</div><div class="hf-sub">${esc(fmtMD(cal, h.month, h.day))} · ${ys.join(', ')}</div></div></div>`).join('') : `<div class="hf-sub">${t('cal_memory_empty')}</div>`}</div>`;
    return html;
}

function viewHistory() {
    const { cal } = nowParts();
    const st = C();
    const items = visible()
        .filter((h) => isPassed(h) || st.mentions[h.id])
        .map((h) => ({ h, m: st.mentions[h.id], passed: isPassed(h) }))
        .sort((a, b) => (a.m?.last ?? 1e9) - (b.m?.last ?? 1e9));
    const dis = ui.busy || ui.scanning ? 'disabled' : '';
    let html = `<div class="hf-actions"><button class="hf-btn primary" data-hf="scan" ${dis}><i class="fa-solid fa-magnifying-glass"></i> ${ui.scanning ? t('scanning') : t('scan_whole')}</button></div>
        <div class="hf-actions"><button class="hf-btn" data-hf="chat-find" ${dis}><i class="fa-solid fa-wand-magic-sparkles"></i> ${t('find_recent')}</button><button class="hf-btn" data-hf="chat-find-all" ${dis}><i class="fa-solid fa-layer-group"></i> ${t('find_all')}</button></div>
        <div class="hf-sub">${t('hist_help')}</div><div class="hf-sub">${t('hist_note')}</div>`;
    if (!items.length) return html + `<div class="hf-empty"><div class="hf-bigico"><i class="fa-solid fa-scroll"></i></div><p>${t('hist_empty')}</p></div>`;
    html += '<div class="hf-timeline">';
    for (const { h, m, passed } of items) {
        html += `<div class="hf-tl ${passed ? 'done' : ''}" style="--c:${TYPES[h.type]?.color}">
            <div class="hf-dot"></div>
            <div class="hf-tl-body"><div class="hf-name">${hIcon(h)} ${esc(h.name)} <span class="hf-badge">${passed ? t('passed') : t('mentioned')}</span></div>
            <div class="hf-sub">${esc(fmtMD(cal, h.month, h.day))}${m ? ` · ${t('msg')} #${m.first}${m.count > 1 ? `–#${m.last}` : ''} · ×${m.count}` : ''}</div>
            ${m?.snippet ? `<div class="hf-quote">…${esc(m.snippet)}…</div>` : ''}
            <label class="checkbox_label"><input type="checkbox" data-hf="celebrate" data-id="${h.id}" ${celebratedIn(h, nowParts().y) ? 'checked' : ''}><span>${t('mark_cel')}</span></label></div></div>`;
    }
    return html + '</div>';
}

function viewProfiles() {
    const s = S();
    const activeId = C()?.profileId || s.defaultProfile;
    const ids = Object.keys(s.profiles);
    const ep = s.profiles[ui.editingProfile || activeId];
    return `<div class="hf-card"><div class="hf-h">${t('prof_chat_h')}</div>
        <select class="text_pole" id="hf_profile_pick">${ids.map((id) => `<option value="${id}" ${id === activeId ? 'selected' : ''}>${esc(s.profiles[id].name)}</option>`).join('')}</select>
        <div class="hf-actions"><button class="hf-btn" data-hf="profile-new">${t('new')}</button><button class="hf-btn" data-hf="profile-dup">${t('dup')}</button><button class="hf-btn danger" data-hf="profile-del">${t('delete')}</button></div></div>
        ${fandomCard()}
        ${loreWorldCard()}
        <div class="hf-card"><div class="hf-h">${t('edit_prof', esc(ep.name))}</div>
        <label>${t('prof_name')}<input class="text_pole" data-p="name" value="${esc(ep.name)}"></label>
        <label>${t('world_name')}<input class="text_pole" data-p="world" value="${esc(ep.world)}"></label>
        <label>${t('faith')}<input class="text_pole" data-p="faith" value="${esc(ep.faith)}" placeholder="${esc(t('faith_ph'))}"></label>
        <label>${t('region')}<input class="text_pole" data-p="region" value="${esc(ep.region)}"></label>
        <label>${t('calendar')}<select class="text_pole" data-p="calendarType"><option value="gregorian" ${ep.calendarType === 'gregorian' ? 'selected' : ''}>${t('cal_greg')}</option><option value="custom" ${ep.calendarType === 'custom' ? 'selected' : ''}>${t('cal_custom')}</option></select></label>
        ${ep.calendarType === 'custom' ? `<label>${t('months_label')}<textarea class="text_pole" rows="3" data-p="months" placeholder="${esc(t('months_ph'))}">${esc(ep.months)}</textarea></label>` : ''}
        <label>${t('rules')}<textarea class="text_pole" rows="3" data-p="rules" placeholder="${esc(t('rules_ph'))}">${esc(ep.rules)}</textarea></label>
        </div>
        ${ioCard()}`;
}

function loreWorldCard() {
    return `<div class="hf-card"><div class="hf-h"><i class="fa-solid fa-book-open"></i> ${t('lw_h')}</div><div class="hf-sub">${t('lw_hint')}</div>
        ${loreSelect()}
        <label>${t('fd_mode')}<select class="text_pole" id="hf_lw_mode"><option value="new" ${ui.fdMode !== 'overwrite' ? 'selected' : ''}>${t('fd_new')}</option><option value="overwrite" ${ui.fdMode === 'overwrite' ? 'selected' : ''}>${t('fd_over')}</option></select></label>
        <label class="checkbox_label"><input type="checkbox" id="hf_lw_hol" ${ui.fdHol ? 'checked' : ''}><span>${t('lw_hol')}</span></label>
        <div class="hf-actions"><button class="hf-btn primary" data-hf="lore-world" ${ui.busy ? 'disabled' : ''}><i class="fa-solid fa-wand-magic-sparkles"></i> ${t('lw_btn')}</button></div></div>`;
}

function fandomCard() {
    return `<div class="hf-card"><div class="hf-h"><i class="fa-solid fa-dragon"></i> ${t('fd_h')}</div><div class="hf-sub">${t('fd_hint')}</div>
        <label>${t('fd_name')}<input class="text_pole" id="hf_fd_name" value="${esc(ui.fdName)}" placeholder="${esc(t('fd_name_ph'))}"></label>
        <label>${t('fd_focus')}<input class="text_pole" id="hf_fd_focus" value="${esc(ui.fdFocus)}" placeholder="${esc(t('fd_focus_ph'))}"></label>
        <label>${t('fd_mode')}<select class="text_pole" id="hf_fd_mode"><option value="new" ${ui.fdMode !== 'overwrite' ? 'selected' : ''}>${t('fd_new')}</option><option value="overwrite" ${ui.fdMode === 'overwrite' ? 'selected' : ''}>${t('fd_over')}</option></select></label>
        <label class="checkbox_label"><input type="checkbox" id="hf_fd_hol" ${ui.fdHol ? 'checked' : ''}><span>${t('fd_hol')}</span></label>
        <div class="hf-actions"><button class="hf-btn primary" data-hf="fandom-build" ${ui.busy ? 'disabled' : ''}><i class="fa-solid fa-wand-magic-sparkles"></i> ${t('fd_btn')}</button></div></div>`;
}

function ioCard() {
    return `<div class="hf-card"><div class="hf-h"><i class="fa-solid fa-file-export"></i> ${t('io_h')}</div>
        <div class="hf-sub">${t('io_export')}</div>
        <div class="hf-actions">
            <button class="hf-btn" data-hf="exp-holidays"><i class="fa-solid fa-download"></i> ${t('io_holidays')}</button>
            <button class="hf-btn" data-hf="exp-world-h"><i class="fa-solid fa-download"></i> ${t('io_world_h')}</button>
            <button class="hf-btn" data-hf="exp-world"><i class="fa-solid fa-download"></i> ${t('io_world')}</button>
            <button class="hf-btn" data-hf="exp-all"><i class="fa-solid fa-download"></i> ${t('io_all')}</button></div>
        <div class="hf-sub" style="margin-top:12px">${t('io_import')}</div>
        <label>${t('io_mode')}<select class="text_pole" id="hf_import_mode"><option value="merge" ${ui.importMode === 'merge' ? 'selected' : ''}>${t('io_merge')}</option><option value="replace" ${ui.importMode === 'replace' ? 'selected' : ''}>${t('io_replace')}</option></select></label>
        <label class="checkbox_label"><input type="checkbox" id="hf_import_hol" ${ui.importHol ? 'checked' : ''}><span>${t('io_with_hol')}</span></label>
        <div class="hf-actions"><button class="hf-btn primary" data-hf="profile-import"><i class="fa-solid fa-upload"></i> ${t('io_file')}</button></div>
        <details><summary>${t('io_paste')}</summary><textarea class="text_pole" id="hf_paste" rows="5"></textarea>
            <div class="hf-actions"><button class="hf-btn" data-hf="import-paste">${t('io_import_paste')}</button></div></details>
        <input type="file" id="hf_import_file" accept=".json,application/json" hidden></div>`;
}

function diagCard() {
    return `<div class="hf-card"><div class="hf-h"><i class="fa-solid fa-stethoscope"></i> ${t('diag_btn')}</div><div class="hf-sub">${t('diag_hint')}</div>
        <div class="hf-actions"><button class="hf-btn primary" data-hf="diag-run">${t('diag_run')}</button><button class="hf-btn" data-hf="diag-copy">${t('diag_copy')}</button></div>
        <textarea class="text_pole hf-diag-area" readonly rows="8">${esc(ui.diagText)}</textarea></div>`;
}

function viewSettings() {
    const s = S();
    const chk = (k, l) => `<label class="checkbox_label"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><span>${l}</span></label>`;
    const num = (k, l, min, max, step = 1) => `<label>${l}<input class="text_pole" type="number" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></label>`;
    const sel = (k, l, opts) => `<label>${l}<select class="text_pole" data-set="${k}">${opts.map(([v, n]) => `<option value="${v}" ${String(s[k]) === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    return `<div class="hf-card"><div class="hf-h">${t('s_lang')}</div>
            ${sel('lang', t('lang_ui'), [['auto', t('lang_auto')], ['en', 'English'], ['ru', 'Русский']])}
            ${sel('genLang', t('gen_lang'), [['chat', t('gl_chat')], ['en', 'English'], ['ru', 'Русский']])}</div>
        <div class="hf-card"><div class="hf-h">${t('s_gen')}</div>
            ${apiSelect()}
            ${sel('style', t('style'), Object.keys(STYLE_PROMPTS).map((k) => [k, t('style_' + k)]))}
            ${num('count', t('per_gen'), 1, 20)}
            ${chk('useLore', t('use_lore'))}
            ${loreSelect()}
            ${chk('autoGenerate', t('auto_gen'))}</div>
        <div class="hf-card"><div class="hf-h">${t('s_ai')}</div>
            ${chk('enabled', t('enabled'))}
            ${chk('inject', t('inject'))}
            <div class="hf-grid">${num('tokenBudget', t('budget'), 40, 1500, 10)}${num('depth', t('depth'), 0, 20)}${num('frequency', t('freq'), 1, 20)}${num('window', t('lookahead'), 1, 365)}${num('maxItems', t('maxitems'), 1, 10)}</div></div>
        <div class="hf-card"><div class="hf-h">${t('s_disp')}</div>
            ${sel('dateFormat', t('date_fmt'), [['DMY', t('fmt_dmy')], ['MDY', t('fmt_mdy')], ['YMD', t('fmt_ymd')]])}
            ${num('offset', t('offset'), -3650, 3650)}
            ${num('flow', t('flow'), 0, 1440)}
            ${sel('dateFollow', t('df_opt'), [['off', t('df_off')], ['local', t('df_local')], ['ai', t('df_ai')]])}
            ${sel('timeTrack', t('tt_opt'), [['ai', t('tt_ai')], ['off', t('tt_off')]])}
            ${num('timeEvery', t('tt_every'), 1, 50)}
            ${ttStatusHtml()}
            <div class="hf-sub">${t('tt_hint')}</div>
            ${chk('horaeSync', t('hr_opt'))}
            ${chk('tagSync', t('tg_opt'))}
            ${sel('datePriority', t('dp_opt'), [['horae', t('dp_horae')], ['tag', t('dp_tag')]])}
            <label>${t('tg_names')}<input class="text_pole" data-set="dateTags" value="${esc(s.dateTags)}"></label>
            ${tagStatusHtml()}
            ${horaeStatusHtml()}
            <div class="hf-sub">${t('hr_hint')}</div>
            ${num('dateAiEvery', t('df_every'), 2, 200)}
            <div class="hf-sub">${t('df_hint')}</div>
            ${sel('tracker', t('tracker_opt'), [['last', t('tr_last')], ['all', t('tr_all')], ['off', t('tr_off')]])}
            ${sel('trackerPos', t('tracker_pos'), [['top', t('tp_top')], ['bottom', t('tp_bottom')]])}
            ${chk('strip', t('strip_opt'))}
            ${chk('toast', t('toast_opt'))}
            ${chk('topLayer', t('toplayer_opt'))}</div>
        ${diagCard()}`;
}

function tabsHtml() {
    return TABS.map(([k, i]) => `<button data-hf="tab" data-tab="${k}"><span>${i}</span>${t('tab_' + k)}</button>`).join('');
}

function busyBanner() {
    if (!ui.busy) return '';
    const p = ui.progress;
    const pct = p ? Math.round((p.done / p.total) * 100) : 0;
    return `<div class="hf-busy"><span class="hf-spin"></span><span class="hf-grow"><span class="hf-busy-label">${t('busy')}${p ? ` ${p.done}/${p.total}` : ''}</span>${p ? `<span class="hf-bar"><i style="width:${pct}%"></i></span>` : ''}</span><button class="hf-btn small" data-hf="cancel">${t('cancel')}</button></div>`;
}

function updateProgress() {
    const el = document.querySelector('.hf-busy');
    if (!el) return renderBody();
    const p = ui.progress;
    if (!p) return;
    const bar = el.querySelector('.hf-bar i');
    if (bar) bar.style.width = `${Math.round((p.done / p.total) * 100)}%`;
    const lab = el.querySelector('.hf-busy-label');
    if (lab) lab.textContent = `${t('busy')} ${p.done}/${p.total}`;
}

const TABS = [['overview', '<i class="fa-solid fa-house"></i>'], ['holidays', '<i class="fa-solid fa-gift"></i>'], ['birthdays', '<i class="fa-solid fa-cake-candles"></i>'], ['calendar', '<i class="fa-solid fa-calendar-days"></i>'], ['history', '<i class="fa-solid fa-scroll"></i>'], ['profiles', '<i class="fa-solid fa-earth-europe"></i>'], ['settings', '<i class="fa-solid fa-gear"></i>']];

function renderBody() {
    try {
        renderBodyInner();
    } catch (e) {
        console.error('[Holiday Forge] render failed', e);
        const body = document.querySelector('#hf-sheet .hf-body');
        if (body) body.innerHTML = `<div class="hf-empty"><p>${esc(e?.message || e)}</p></div>`;
    }
}

function renderBodyInner() {
    if (!ui.open) return;
    const body = document.querySelector('#hf-sheet .hf-body');
    if (!body) return;
    const scroll = body.scrollTop;
    if (!hasChat() || !C()) {
        body.innerHTML = `<div class="hf-empty"><div class="hf-bigico"><i class="fa-solid fa-comment"></i></div><p>${t('open_chat')}</p></div>`;
    } else {
        const views = { overview: viewOverview, holidays: viewHolidays, birthdays: viewBirthdays, calendar: viewCalendar, history: viewHistory, profiles: viewProfiles, settings: viewSettings };
        body.innerHTML = busyBanner() + views[ui.tab]();
    }
    body.scrollTop = scroll;
    document.querySelectorAll('#hf-sheet .hf-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
    const dEl = document.querySelector('#hf-sheet .hf-date');
    if (dEl && hasChat()) {
        const np = nowParts();
        dEl.textContent = fmtDate(np.cal, np.y, np.m, np.d);
    }
}

function renderStrip() {
    let el = document.getElementById('hf-strip');
    const s = S();
    if (!s.enabled || !s.strip || !hasChat() || !visible().length) { el?.remove(); return; }
    if (!el) {
        el = document.createElement('div');
        el.id = 'hf-strip';
        el.addEventListener('click', openPanel);
        const chat = document.getElementById('chat');
        chat?.parentElement?.insertBefore(el, chat);
    }
    const { cal } = nowParts();
    const list = upcoming();
    const today = list.find((x) => x.delta === 0);
    const next = list.find((x) => x.delta > 0);
    if (today) el.innerHTML = `<i class="fa-solid fa-champagne-glasses"></i> <b>${t('today')}:</b> ${esc(today.h.name)}`;
    else if (next) el.innerHTML = `${hIcon(next.h)} <b>${esc(next.h.name)}</b> <span class="hf-cd-inline" data-serial="${next.serial}">${inlineCd(next.mins)}</span> <small>${esc(fmtMD(cal, next.h.month, next.h.day))}</small>`;
    else el.innerHTML = '<i class="fa-solid fa-calendar-days"></i> Holiday Forge';
}

/* ----------------------------------------------- tracker inside chat messages */

function ringInner(mins) {
    const m = Math.max(0, Math.floor(mins));
    const days = Math.ceil(m / 1440);
    const R = 15.5;
    const CIRC = 2 * Math.PI * R;
    const prog = mins <= 0 ? 1 : clamp(1 - days / 60, 0.05, 1);
    const label = mins <= 0 ? '<i class="fa-solid fa-champagne-glasses"></i>' : days >= 2 ? `${days}` : m >= 60 ? `${Math.floor(m / 60)}${t('s_h')}` : `${m}${t('s_m')}`;
    return `<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="hf-ring-bg" cx="20" cy="20" r="${R}"/><circle class="hf-ring-fg" cx="20" cy="20" r="${R}" stroke-dasharray="${(CIRC * prog).toFixed(1)} ${CIRC.toFixed(1)}" transform="rotate(-90 20 20)"/></svg><b>${label}</b>`;
}

function trackerHtml() {
    const { cal } = nowParts();
    const list = upcoming();
    if (!list.length) {
        return `<div class="hf-tracker hf-tr-empty" data-hf-open="1"><span class="hf-tr-ico-big"><i class="fa-solid fa-calendar-days"></i></span><span class="hf-tr-main"><span class="hf-tr-title">Holiday Forge</span><span class="hf-tr-sub">${esc(visible().length ? nextYearHint() : t('tr_empty') + ' · ' + t('tr_empty_hint'))}</span></span></div>`;
    }
    const todays = list.filter((x) => x.delta === 0);
    const focus = todays[0] || list[0];
    const h = focus.h;
    const others = list.filter((x) => x !== focus && !todays.includes(x)).slice(0, 3);
    const sub = focus.delta === 0
        ? `<b>${t('today')}</b> · ${esc(fmtMD(cal, h.month, h.day))}`
        : `<span class="hf-cd-inline hf-tr-cd" data-serial="${focus.serial}">${inlineCd(focus.mins)}</span> · ${esc(fmtMD(cal, h.month, h.day))}`;
    const row = (x) => `<div class="hf-tr-item" style="--c:${TYPES[x.h.type]?.color}"><span class="hf-tr-ico">${hIcon(x.h)}</span><span class="hf-tr-iname">${esc(x.h.name)}</span><span class="hf-tr-when">${x.delta === 0 ? t('today') : esc(fmtMD(cal, x.h.month, x.h.day)) + ' · ' + whenLabel(x.delta)}</span></div>`;
    return `<details class="hf-tracker" style="--c:${TYPES[h.type]?.color}" ${ui.trackerOpen ? 'open' : ''}>
        <summary>
            <span class="hf-ring" data-serial="${focus.serial}">${ringInner(focus.mins)}</span>
            <span class="hf-tr-main"><span class="hf-tr-title">${hIcon(h)} ${esc(h.name)}</span><span class="hf-tr-sub">${sub}</span></span>
            <span class="hf-tr-chev">▾</span>
        </summary>
        <div class="hf-tr-body">
            <div class="hf-tr-meta">${typeChip(h.type)}${h.tone ? `<span>${esc(h.tone)}</span>` : ''}</div>
            ${descOf(h, focus.year) ? `<div class="hf-tr-desc">${esc(descOf(h, focus.year))}</div>` : ''}
            ${h.traditions ? `<div class="hf-tr-desc"><b>${t('traditions')}:</b> ${esc(h.traditions)}</div>` : ''}
            ${todays.length > 1 ? `<div class="hf-tr-list-h">${t('tr_also')}</div>${todays.slice(1).map(row).join('')}` : ''}
            ${others.length ? `<div class="hf-tr-list-h">${t('tr_closest')}</div>${others.map(row).join('')}` : ''}
            <button class="hf-tr-open" data-hf-open="1">${t('tr_open')}</button>
            <button class="hf-tr-open" data-hf-diag="1"><i class="fa-solid fa-stethoscope"></i> ${t('diag_btn')}</button>
            ${ui.diagText ? `<textarea class="text_pole hf-diag-area" readonly rows="6">${esc(ui.diagText)}</textarea>` : ''}
        </div></details>`;
}

function lastBotMes(chat) {
    for (let el = chat.lastElementChild; el; el = el.previousElementSibling) {
        if (el.classList.contains('mes') && el.getAttribute('is_user') !== 'true' && el.getAttribute('is_system') !== 'true') return el;
    }
    return null;
}

function ensureTracker(force = false) {
    const s = S();
    const chat = document.getElementById('chat');
    if (!chat) return;
    const clear = () => chat.querySelectorAll('.hf-tracker-wrap').forEach((n) => n.remove());
    if (!s.enabled || s.tracker === 'off' || !hasChat() || !C()) return clear();

    let targets;
    if (s.tracker === 'all') targets = [...chat.querySelectorAll('.mes:not([is_user="true"]):not([is_system="true"])')];
    else { const last = lastBotMes(chat); targets = last ? [last] : []; }
    chat.querySelectorAll('.hf-tracker-wrap').forEach((n) => { if (!targets.includes(n.closest('.mes'))) n.remove(); });

    const top = s.trackerPos !== 'bottom';
    let html = null;
    for (const mes of targets) {
        const mt = mes.querySelector('.mes_text');
        if (!mt || !mt.parentElement) continue;
        let wrap = mes.querySelector('.hf-tracker-wrap');
        let fresh = false;
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'hf-tracker-wrap';
            fresh = true;
        }
        const inPlace = top ? wrap.nextElementSibling === mt : wrap.previousElementSibling === mt;
        if (!inPlace) { if (top) mt.parentElement.insertBefore(wrap, mt); else mt.after(wrap); }
        if (force || fresh) { html ??= trackerHtml(); wrap.innerHTML = html; } // the HTML is only built when needed
    }
}

/* ---------------------------------------------------------------- actions */

function refreshAll() {
    renderBody();
    renderStrip();
    ensureTracker(true);
    refreshInjection();
}

function toastToday() {
    const s = S();
    if (!s.enabled || !s.toast || !hasChat()) return;
    const st = C();
    const np = nowParts();
    const x = upcoming().find((i) => i.delta === 0);
    const key = `${np.y}-${np.m}-${np.d}`;
    if (x && st.toastKey !== key) {
        st.toastKey = key;
        saveChat();
        window.toastr?.info(`${x.h.name} — ${descOf(x.h, x.year)}`.slice(0, 160), t('t_today'));
    }
}

const withTimeout = (p, ms) => {
    let timer;
    const limit = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), ms); });
    return Promise.race([p, limit]).finally(() => clearTimeout(timer));
};

function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const slug = (x) => String(x || 'world').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'world';

function memoryOf(list) {
    const st = C();
    const mem = {};
    for (const h of list) {
        const c = st.celebrated[h.id];
        if (c && typeof c === 'object') {
            const ys = Object.keys(c).filter((k) => c[k]).map(Number);
            if (ys.length) mem[h.id] = ys;
        }
    }
    return mem;
}

const exportHead = (kind) => ({ hf: 2, kind, app: 'holiday-forge', version: VERSION, exportedAt: new Date().toISOString() });

function exportHolidays() {
    const list = holidays();
    return { ...exportHead('holidays'), world: P().name, holidays: list, memory: memoryOf(list) };
}

function exportWorld(withHolidays) {
    const o = { ...exportHead('world'), profile: P() };
    if (withHolidays) { o.holidays = holidays(); o.memory = memoryOf(o.holidays); }
    return o;
}

const exportAllWorlds = () => ({ ...exportHead('bundle'), profiles: Object.values(S().profiles) });

function importProfiles(arr, assign) {
    const s = S();
    const ids = [];
    for (const raw of arr) {
        if (!raw || typeof raw !== 'object') continue;
        const id = uid();
        let name = String(raw.name || 'Imported');
        if (Object.values(s.profiles).some((p) => p.name === name)) name += ' (imported)';
        s.profiles[id] = {
            ...newProfile(id, name), world: String(raw.world || ''), faith: String(raw.faith || ''), region: String(raw.region || ''),
            rules: String(raw.rules || ''), calendarType: raw.calendarType === 'custom' ? 'custom' : 'gregorian', months: String(raw.months || ''),
        };
        ids.push(id);
    }
    saveSettingsDebounced();
    if (assign && ids.length === 1 && C()) { C().profileId = ids[0]; saveChat(); }
    return ids.length;
}

function importHolidayList(list, memory, mode) {
    const st = C();
    const cal = calendar(P());
    if (mode === 'replace') { st.holidays = []; st.celebrated = {}; st.mentions = {}; }
    const byName = new Map(st.holidays.map((h) => [h.name.toLowerCase(), h]));
    let added = 0, merged = 0;
    for (const raw of list) {
        if (!raw || !raw.name) continue;
        const key = String(raw.name).trim().toLowerCase();
        let target = byName.get(key);
        if (!target) {
            const month = mIdx(cal, raw.month);
            const yr = parseInt(raw.year, 10);
            target = {
                id: uid(), name: String(raw.name).trim(), month, day: dClamp(cal, month, raw.day), year: Number.isNaN(yr) ? null : yr,
                repeat: raw.repeat !== false, type: TYPES[raw.type] ? raw.type : 'cultural', description: String(raw.description || ''),
                traditions: String(raw.traditions || ''), tone: String(raw.tone || ''), icon: iconKey(raw.icon),
                source: ['manual', 'generated', 'lorebook', 'chat', 'card'].includes(raw.source) ? raw.source : 'manual', hidden: !!raw.hidden,
                ...(raw.kind === 'birthday' ? { kind: 'birthday', person: String(raw.person || ''), role: ['bot', 'persona', 'npc'].includes(raw.role) ? raw.role : 'npc', birthYear: Number.isNaN(parseInt(raw.birthYear, 10)) ? null : parseInt(raw.birthYear, 10) } : {}),
            };
            st.holidays.push(target);
            byName.set(key, target);
            added++;
        } else merged++;
        const ys = memory?.[raw.id];
        if (Array.isArray(ys)) {
            const c = (st.celebrated[target.id] = st.celebrated[target.id] && typeof st.celebrated[target.id] === 'object' ? st.celebrated[target.id] : {});
            for (const y of ys) if (c[y] === undefined) c[y] = true;
        }
    }
    saveChat();
    scanChat();
    return { added, merged };
}

/** Accepts v2 files (holidays / world / bundle), v1 files ({profile, holidays}), a bare profile, or a bare array of holidays. */
function importData(data, mode, withHolidays) {
    const res = { profiles: 0, added: 0, merged: 0 };
    if (Array.isArray(data)) data = { kind: 'holidays', holidays: data };
    if (!data || typeof data !== 'object') throw new Error('not a Holiday Forge file');
    const kind = data.kind || (Array.isArray(data.profiles) ? 'bundle' : data.profile ? 'world' : Array.isArray(data.holidays) ? 'holidays' : data.name !== undefined ? 'world' : null);
    if (!kind) throw new Error('unknown format');
    if (kind === 'bundle') {
        res.profiles = importProfiles(data.profiles || [], false);
    } else if (kind === 'world') {
        res.profiles = importProfiles([data.profile || data], true);
        if (withHolidays && Array.isArray(data.holidays) && hasChat() && C()) Object.assign(res, importHolidayList(data.holidays, data.memory, mode), { profiles: res.profiles });
    } else {
        if (!hasChat() || !C()) throw new Error(t('open_chat'));
        Object.assign(res, importHolidayList(data.holidays || [], data.memory, mode));
    }
    return res;
}

async function doImport(src) {
    try {
        const data = typeof src === 'string' ? JSON.parse(src) : src;
        const r = importData(data, ui.importMode, ui.importHol);
        window.toastr?.success(t('t_io_done', r.profiles, r.added, r.merged));
        refreshAll();
    } catch (e) {
        console.error('[Holiday Forge] import', e);
        window.toastr?.error(`${t('t_invalid')}${e?.message ? ` (${e.message})` : ''}`);
    }
}

async function runBusy(fn, noneKey = 't_lore_none', ms = 180000) {
    if (ui.busy) return;
    const id = ++ui.runId;
    runState = C();
    ui.busy = true;
    renderBody();
    inj.text = '';
    applyInjection();
    try {
        const n = await withTimeout(fn(), ms);
        if (id !== ui.runId) return;
        if (n === null) { /* the function showed its own message */ }
        else if (n === -1) window.toastr?.warning(t(noneKey));
        else if (n) window.toastr?.success(t('t_added', n));
        else window.toastr?.info(t('t_nothing'));
        scanChat();
    } catch (e) {
        if (id !== ui.runId) return;
        console.error('[Holiday Forge]', e);
        window.toastr?.error(t('t_fail_d', e?.message || String(e)));
    }
    ui.busy = false;
    ui.progress = null;
    runState = null;
    refreshAll();
    toastToday();
}

function cancelBusy() {
    ui.runId++;
    ui.progress = null;
    ui.busy = false;
    runState = null;
    try { getContext().stopGeneration?.(); } catch { /* ignore */ }
    window.toastr?.info(t('t_cancelled'));
    refreshAll();
}

const actions = {
    open: () => openPanel(),
    close: () => closePanel(),
    tab: (el) => { ui.tab = el.dataset.tab; ui.editing = null; ui.selMode = false; ui.selected = {}; renderBody(); if (['holidays', 'settings'].includes(ui.tab)) loadLoreNames(); },
    goto: (el) => { ui.tab = el.dataset.tab; renderBody(); },
    filter: (el) => { ui.filter = el.dataset.f; renderBody(); },
    generate: () => {
        const c = parseInt(document.getElementById('hf_gen_count')?.value, 10);
        if (c) S().count = clamp(c, 1, 20);
        saveSettingsDebounced();
        const prompt = document.getElementById('hf_gen_prompt')?.value.trim();
        runBusy(() => generate(prompt));
    },
    'scan-date': async () => {
        if (ui.busy) return;
        const id = ++ui.runId;
        runState = C();
        ui.busy = true;
        renderBody();
        inj.text = ''; // the injected (wrong) date must not bias the model
        applyInjection();
        let res = null, err = null;
        try { res = await withTimeout(scanRpDate(), 120000); } catch (e) { err = e; }
        if (id !== ui.runId) return; // cancelled
        ui.busy = false;
        runState = null;
        refreshAll();
        if (err) { console.error('[Holiday Forge]', err); return window.toastr?.error(t('t_fail_d', err?.message || String(err))); }
        if (!res) return window.toastr?.warning(t('t_date_none'));
        if (!confirm(t('c_rpdate', res.label, res.evidence))) return;
        ui.dateSource = 'manual';
        storeClock(res.minutes);
        refreshAll();
        toastToday();
        window.toastr?.success(t('t_date_set', res.label));
    },
    'horae-sync': () => {
        const r = followAny(true, false);
        if (r === 'applied') { refreshAll(); toastToday(); window.toastr?.success(t('hr_synced')); }
        else if (r === 'same') window.toastr?.info(t('hr_same'));
        else window.toastr?.warning(t('hr_bad'));
        renderBody();
    },
    'track-now': () => aiTrackTime(true, true),
    'bd-find': (el) => runBusy(() => findBirthday(el.dataset.role), 't_nothing'),
    'bd-add': (el) => { ui.bdEditing = 'new'; ui.bdDraft = { role: el.dataset.role, person: defaultPerson(el.dataset.role), auto: true }; renderBody(); },
    'bd-cancel': () => { ui.bdEditing = null; ui.bdDraft = null; renderBody(); },
    'bd-save': () => {
        const cal = nowParts().cal;
        const v = (id) => document.getElementById(id)?.value.trim() ?? '';
        const person = v('hf_bd_person');
        if (!person) return window.toastr?.warning(t('bd_need_name'));
        const role = ['bot', 'persona', 'npc'].includes(v('hf_bd_role')) ? v('hf_bd_role') : 'npc';
        const month = mIdx(cal, v('hf_bd_month'));
        const by = parseInt(v('hf_bd_year'), 10);
        const data = { person, role, month, day: dClamp(cal, month, v('hf_bd_day')), birthYear: Number.isNaN(by) ? null : by };
        if (ui.bdEditing === 'new') {
            window.toastr?.success(t(addBirthday({ ...data, source: 'manual' }) === 'added' ? 'bd_added' : 'bd_updated', person));
        } else {
            const h = holidays().find((x) => x.id === ui.bdEditing);
            if (h) { Object.assign(h, data, { name: t('bd_title', person) }); saveChat(); }
        }
        ui.bdEditing = null;
        ui.bdDraft = null;
        scanChat();
        refreshAll();
    },
    'sel-start': () => { ui.selMode = true; ui.selected = {}; renderBody(); },
    'sel-done': () => { ui.selMode = false; ui.selected = {}; renderBody(); },
    'sel-toggle': (el) => { ui.selected[el.dataset.id] = !ui.selected[el.dataset.id]; renderBody(); },
    'sel-none': () => { ui.selected = {}; renderBody(); },
    'sel-all': () => { holidays().filter((h) => ui.filter === 'all' || h.type === ui.filter).forEach((h) => { ui.selected[h.id] = true; }); renderBody(); },
    'sel-delete': () => {
        const ids = Object.keys(ui.selected).filter((id) => ui.selected[id]);
        if (!ids.length || !confirm(t('c_del_many', ids.length))) return;
        const st = C();
        const drop = new Set(ids);
        st.holidays = st.holidays.filter((h) => !drop.has(h.id));
        ids.forEach((id) => { delete st.celebrated[id]; delete st.mentions[id]; });
        saveChat();
        ui.selMode = false;
        ui.selected = {};
        refreshAll();
        window.toastr?.success(t('t_deleted', ids.length));
    },
    'lore-clear': () => { S().loreBooks = []; saveSettingsDebounced(); renderBody(); },
    'lore-all': () => { S().loreBooks = [...(ui.loreNames || [])]; saveSettingsDebounced(); renderBody(); },
    'lore-world': () => runBusy(() => buildWorldFromLore(ui.fdHol, ui.fdMode), 't_lore_none'),
    'fandom-build': () => {
        const name = document.getElementById('hf_fd_name')?.value.trim() ?? ui.fdName;
        ui.fdName = name;
        ui.fdFocus = document.getElementById('hf_fd_focus')?.value.trim() ?? ui.fdFocus;
        if (!name) return window.toastr?.warning(t('t_fd_need'));
        runBusy(() => buildWorldFromFandom(name, ui.fdFocus, ui.fdHol, ui.fdMode), 't_fd_bad');
    },
    'lore-scan': () => runBusy(scanLorebook),
    'chat-find': () => runBusy(() => findInChat(false), 't_chat_none'),
    'chat-find-all': async () => {
        if (ui.busy) return;
        const msgs = await getFullChat();
        const list = chatList(msgs);
        const n = chunkMessages(list).length;
        if (!n) return window.toastr?.warning(t('t_chat_none'));
        if (!confirm(t('c_whole', list.length, n))) return;
        runBusy(() => findInChat(true, msgs), 't_chat_none', 6 * 3600 * 1000);
    },
    cancel: () => cancelBusy(),
    add: () => { ui.editing = 'new'; ui.editIcon = ''; renderBody(); },
    edit: (el) => {
        const h = holidays().find((x) => x.id === el.dataset.id);
        if (h?.kind === 'birthday') { ui.tab = 'birthdays'; ui.bdEditing = h.id; ui.bdDraft = null; renderBody(); return; }
        ui.editing = el.dataset.id;
        ui.editIcon = h?.icon || '';
        renderBody();
    },
    'pick-icon': (el) => {
        ui.editIcon = el.dataset.icon;
        el.parentElement.querySelectorAll('.hf-ip').forEach((b) => b.classList.toggle('on', b === el));
    },
    'cancel-edit': () => { ui.editing = null; ui.editDraft = null; renderBody(); },
    'save-holiday': () => {
        const cal = nowParts().cal;
        const v = (id) => document.getElementById(id)?.value.trim() ?? '';
        const name = v('hf_e_name');
        if (!name) return window.toastr?.warning(t('t_name'));
        const month = mIdx(cal, v('hf_e_month'));
        const yr = v('hf_e_year');
        const repeat = document.getElementById('hf_e_repeat')?.checked !== false;
        const data = {
            name, month, day: dClamp(cal, month, v('hf_e_day')), year: yr !== '' ? parseInt(yr, 10) : repeat ? null : nowParts().y,
            type: v('hf_e_type'), tone: v('hf_e_tone'), icon: ui.editIcon || '', repeat, description: v('hf_e_desc'), traditions: v('hf_e_trad'),
            source: 'manual', hidden: false,
        };
        const st = C();
        if (ui.editing === 'new') {
            st.holidays = st.holidays.filter((h) => h.name.toLowerCase() !== name.toLowerCase() || h.source === 'manual');
            st.holidays.push({ id: uid(), ...data });
        } else {
            const h = st.holidays.find((x) => x.id === ui.editing);
            if (h) Object.assign(h, data);
        }
        saveChat();
        ui.editing = null;
        ui.editDraft = null;
        scanChat();
        refreshAll();
    },
    hide: (el) => { const h = holidays().find((x) => x.id === el.dataset.id); if (h) { h.hidden = !h.hidden; saveChat(); refreshAll(); } },
    del: (el) => {
        const st = C();
        const h = st.holidays.find((x) => x.id === el.dataset.id);
        if (!h || !confirm(t('c_del', h.name))) return;
        st.holidays = st.holidays.filter((x) => x.id !== h.id);
        delete st.celebrated[h.id];
        delete st.mentions[h.id];
        saveChat();
        refreshAll();
    },
    celebrate: (el) => { setCelebrated(el.dataset.id, nowParts().y, el.checked); saveChat(); refreshAll(); },
    'celebrate-y': (el) => { setCelebrated(el.dataset.id, +el.dataset.y, el.checked); saveChat(); refreshAll(); },
    'cal-prev': () => calStep(-1),
    'cal-next': () => calStep(1),
    'cal-yprev': () => { ui.calY--; ui.calSel = null; renderBody(); },
    'cal-ynext': () => { ui.calY++; ui.calSel = null; renderBody(); },
    'cal-today': () => { const np = nowParts(); ui.calY = np.y; ui.calM = np.m; ui.calSel = np.d; renderBody(); },
    'cal-day': (el) => { ui.calSel = +el.dataset.d; renderBody(); },
    'cal-add': () => { ui.editing = 'new'; ui.editIcon = ''; ui.editDraft = { month: ui.calM, day: ui.calSel, year: '' }; ui.tab = 'holidays'; renderBody(); },
    'diag-run': () => runDiag(),
    'diag-copy': async () => { if (ui.diagText) { const ok = await copyText(ui.diagText); window.toastr?.[ok ? 'success' : 'info'](t(ok ? 'diag_copied' : 'diag_ready')); } },
    scan: async () => {
        if (ui.scanning) return;
        ui.scanning = true;
        renderBody();
        let r = null;
        try { r = scanChat(await getFullChat()); } catch (e) { dlog('scan: ' + (e?.message || e)); r = scanChat(); }
        ui.scanning = false;
        refreshAll();
        if (!r) return;
        if (!r.holidays) window.toastr?.warning(t('t_scan_noh'));
        else if (!r.found) window.toastr?.info(t('t_scan_zero', r.holidays, r.messages));
        else window.toastr?.success(t('t_scan_res', r.found, r.messages));
    },
    setclock: () => {
        ui.dateSource = 'manual';
        const cal = calendar(P());
        const g = (id) => parseInt(document.getElementById(id)?.value, 10) || 0;
        const m = mIdx(cal, g('hf_cd_m'));
        const total = toDay(cal, g('hf_cd_y'), m, dClamp(cal, m, g('hf_cd_d'))) * 1440 + clamp(g('hf_cd_h'), 0, 23) * 60 - Math.round(S().offset) * 1440;
        storeClock(total);
        refreshAll();
        toastToday();
    },
    advance: (el) => { ui.dateSource = 'manual'; storeClock(clockMinutes(false) + parseInt(el.dataset.n, 10) * 1440); refreshAll(); toastToday(); },
    ideas: async (el) => {
        const h = holidays().find((x) => x.id === el.dataset.id);
        if (!h) return;
        el.disabled = true;
        el.innerHTML = t('thinking');
        try { ui.ideas[h.id] = await ideasFor(h); } catch { window.toastr?.error(t('t_ideas_fail')); }
        renderBody();
    },
    'profile-new': () => {
        const s = S();
        const id = uid();
        s.profiles[id] = newProfile(id, 'New world');
        C().profileId = id;
        saveSettingsDebounced(); saveChat(); refreshAll();
    },
    'profile-dup': () => {
        const s = S();
        const src = P();
        const id = uid();
        s.profiles[id] = { ...src, id, name: src.name + ' (copy)' };
        C().profileId = id;
        saveSettingsDebounced(); saveChat(); refreshAll();
    },
    'profile-del': () => {
        const s = S();
        const p = P();
        if (Object.keys(s.profiles).length < 2) return window.toastr?.warning(t('t_keep1'));
        if (!confirm(t('c_prof', p.name))) return;
        delete s.profiles[p.id];
        if (s.defaultProfile === p.id) s.defaultProfile = Object.keys(s.profiles)[0];
        C().profileId = null;
        saveSettingsDebounced(); saveChat(); refreshAll();
    },
    'exp-holidays': () => {
        if (!holidays().length) return window.toastr?.warning(t('t_io_empty'));
        download(`holiday-forge-holidays-${slug(P().name)}.json`, JSON.stringify(exportHolidays(), null, 2));
    },
    'exp-world-h': () => download(`holiday-forge-world-${slug(P().name)}.json`, JSON.stringify(exportWorld(true), null, 2)),
    'exp-world': () => download(`holiday-forge-world-${slug(P().name)}-profile.json`, JSON.stringify(exportWorld(false), null, 2)),
    'exp-all': () => download('holiday-forge-all-worlds.json', JSON.stringify(exportAllWorlds(), null, 2)),
    'import-paste': () => {
        const txt = document.getElementById('hf_paste')?.value.trim();
        if (txt) doImport(txt);
    },
    'profile-import': () => document.getElementById('hf_import_file')?.click(),
};

async function importFile(file) {
    try { await doImport(await file.text()); } catch (e) { window.toastr?.error(t('t_invalid')); }
}

/* ------------------------------------------------------------- panel mount */

function buildPanel() {
    if (document.getElementById('hf-overlay')) return;
    const o = document.createElement('div');
    o.id = 'hf-overlay';
    o.className = 'hf-hidden';
    o.innerHTML = `<div id="hf-sheet" role="dialog" aria-modal="true" aria-label="Holiday Forge">
        <div class="hf-grab"><span></span></div>
        <div class="hf-head"><div class="hf-title"><i class="fa-solid fa-calendar-days"></i> Holiday Forge</div><div class="hf-date"></div>
            <button class="hf-x" data-hf="close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>
        <nav class="hf-tabs">${tabsHtml()}</nav>
        <div class="hf-body"></div></div>`;
    document.body.appendChild(o);

    const sh0 = o.querySelector('#hf-sheet');
    o.addEventListener('click', (e) => { if (e.target === o) closePanel(); });
    sh0.addEventListener('click', (e) => {
        const el = e.target.closest('[data-hf]');
        if (!el || el.tagName === 'INPUT') return;
        try { actions[el.dataset.hf]?.(el); } catch (err) { console.error('[Holiday Forge]', err); window.toastr?.error('Holiday Forge: ' + (err?.message || err)); }
    });
    sh0.addEventListener('change', (e) => {
        const el = e.target;
        if (el.dataset.lore !== undefined) {
            const s = S();
            const set = new Set(Array.isArray(s.loreBooks) ? s.loreBooks : []);
            if (el.checked) set.add(el.dataset.lore); else set.delete(el.dataset.lore);
            s.loreBooks = [...set];
            saveSettingsDebounced();
            refreshLoreCount();
            return;
        }
        if (el.dataset.hf === 'celebrate') return actions.celebrate(el);
        if (el.dataset.hf === 'celebrate-y') return actions['celebrate-y'](el);
        if (el.id === 'hf_profile_pick') { C().profileId = el.value; ui.editingProfile = null; saveChat(); return refreshAll(); }
        if (el.id === 'hf_import_file' && el.files[0]) { importFile(el.files[0]); el.value = ''; return; }
        if (el.id === 'hf_import_mode') { ui.importMode = el.value; return; }
        if (el.id === 'hf_import_hol') { ui.importHol = el.checked; return; }
        if (el.id === 'hf_fd_name') { ui.fdName = el.value; return; }
        if (el.id === 'hf_fd_focus') { ui.fdFocus = el.value; return; }
        if (el.id === 'hf_fd_mode') { ui.fdMode = el.value; return; }
        if (el.id === 'hf_fd_hol') { ui.fdHol = el.checked; return; }
        if (el.id === 'hf_lw_mode') { ui.fdMode = el.value; return; }
        if (el.id === 'hf_lw_hol') { ui.fdHol = el.checked; return; }
        if (el.id === 'hf_bd_role') {
            const pe = document.getElementById('hf_bd_person');
            if (pe && (!pe.value.trim() || pe.dataset.auto === '1')) { pe.value = defaultPerson(el.value); pe.dataset.auto = pe.value ? '1' : '0'; }
            return;
        }
        if (el.id === 'hf_bd_person') { el.dataset.auto = '0'; return; }
        if (el.dataset.p) {
            P()[el.dataset.p] = el.value;
            saveSettingsDebounced();
            if (['calendarType', 'months'].includes(el.dataset.p)) { scanChat(); refreshAll(); } else { if (el.dataset.p === 'name') renderBody(); refreshInjection(); }
            return;
        }
        if (el.dataset.set) {
            const s = S();
            const k = el.dataset.set;
            const keepClock = k === 'flow' || k === 'offset' ? clockMinutes(false) : null;
            s[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (parseFloat(el.value) || 0) : el.value;
            if (keepClock !== null && hasChat()) storeClock(keepClock);
            saveSettingsDebounced();
            if (k === 'lang') return relocalize();
            syncDrawer();
            refreshAll();
        }
    });

    // swipe down on the handle closes the bottom sheet
    const sheet = o.querySelector('#hf-sheet');
    const grab = sheet.querySelector('.hf-grab');
    let y0 = null;
    grab.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    grab.addEventListener('touchmove', (e) => {
        if (y0 === null) return;
        sheet.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - y0)}px)`;
    }, { passive: true });
    grab.addEventListener('touchend', (e) => {
        const dy = e.changedTouches[0].clientY - (y0 ?? 0);
        sheet.style.transform = '';
        y0 = null;
        if (dy > 90) closePanel();
    });
    grab.addEventListener('click', closePanel);
}

function openPanel() {
    try {
        openPanelInner();
    } catch (e) {
        console.error('[Holiday Forge] open failed', e);
        window.toastr?.error('Holiday Forge: ' + (e?.message || e));
    }
}

function restoreSheet() {
    const sh = document.getElementById('hf-sheet');
    const o = document.getElementById('hf-overlay');
    if (sh && o && sh.parentElement !== o) o.appendChild(sh);
    const host = document.getElementById('hf_inline_host');
    if (host) host.hidden = true;
    ui.inline = false;
}

function overlayVisible() {
    const sh = document.getElementById('hf-sheet');
    if (!sh) return false;
    const r = sh.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return false;
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 8, 30));
    return !!el && sh.contains(el);
}

function enterTopLayer() {
    const o = document.getElementById('hf-overlay');
    try {
        if (o?.showPopover && !o.matches(':popover-open')) {
            o.setAttribute('popover', 'manual');
            o.showPopover();
        }
    } catch (e) { dlog('popover failed: ' + (e?.message || e)); }
}

/** If something in SillyTavern's layout covers the panel, move it to the browser's top layer (and remember that). */
function ensureVisible() {
    if (!ui.open || ui.inline) return;
    if (overlayVisible()) { dlog('panel visible'); return; }
    dlog('panel NOT visible, trying top layer');
    enterTopLayer();
    setTimeout(() => {
        if (!ui.open) return;
        if (overlayVisible()) {
            S().topLayer = true;
            saveSettingsDebounced();
            dlog('visible after top layer; remembered');
        } else {
            dlog('still hidden after top layer');
            window.toastr?.warning(t('t_hidden'));
        }
    }, 300);
}

function openPanelInner() {
    buildPanel();
    restoreSheet();
    ui.open = true;
    document.getElementById('hf-overlay').classList.remove('hf-hidden');
    document.body.classList.add('hf-lock');
    dlog('open panel');
    if (S().topLayer) enterTopLayer();
    if (hasChat() && C()) { ensureClock(); scanChat(); }
    renderBody();
    loadLoreNames();
    setTimeout(ensureVisible, 300);
}

/** Show the panel inside the Extensions drawer instead of a popup (always reachable). */
function openInline() {
    try {
        buildPanel();
        const host = document.getElementById('hf_inline_host');
        const sh = document.getElementById('hf-sheet');
        if (!host || !sh) return;
        host.appendChild(sh);
        host.hidden = false;
        ui.inline = true;
        ui.open = true;
        document.getElementById('hf-overlay').classList.add('hf-hidden');
        dlog('open inline');
        if (hasChat() && C()) { ensureClock(); scanChat(); }
        renderBody();
        host.scrollIntoView?.({ block: 'start' });
    } catch (e) {
        dlog('inline failed: ' + (e?.message || e));
        window.toastr?.error('Holiday Forge: ' + (e?.message || e));
    }
}

function closePanel() {
    const o = document.getElementById('hf-overlay');
    try { if (o?.matches?.(':popover-open')) o.hidePopover(); } catch { /* ignore */ }
    o?.removeAttribute('popover');
    ui.open = false;
    ui.editing = null;
    ui.editDraft = null;
    if (ui.inline) restoreSheet();
    o?.classList.add('hf-hidden');
    document.body.classList.remove('hf-lock');
}

function relocalize() {
    // keep the panel element (it may live in the browser's top layer); only refresh the texts
    const wasInline = ui.inline;
    if (wasInline) restoreSheet();
    document.getElementById('hf_drawer')?.remove();
    document.getElementById('hf_wand')?.remove();
    const nav = document.querySelector('#hf-sheet .hf-tabs');
    if (nav) nav.innerHTML = tabsHtml();
    mountDrawer();
    if (wasInline) openInline();
    refreshAll();
}

/* ---------------------------------------------------------- extension drawer */

function mountDrawer() {
    if (!document.getElementById('hf_drawer')) {
        const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
        if (host) {
            const d = document.createElement('div');
            d.id = 'hf_drawer';
            d.className = 'extension_container';
            d.innerHTML = `<div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header"><b><i class="fa-solid fa-calendar-days"></i> Holiday Forge</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
                <div class="inline-drawer-content">
                    <label class="checkbox_label"><input type="checkbox" id="hf_drawer_enabled"><span>${t('drawer_enabled')}</span></label>
                    <div class="menu_button" id="hf_drawer_open"><i class="fa-solid fa-calendar-days"></i> ${t('drawer_open')}</div>
                    <div class="menu_button" id="hf_drawer_inline"><i class="fa-solid fa-table-columns"></i> ${t('inline_btn')}</div>
                    <div class="menu_button" id="hf_drawer_diag"><i class="fa-solid fa-stethoscope"></i> ${t('diag_btn')}</div>
                    <textarea class="text_pole" id="hf_diag_out" rows="8" readonly hidden style="width:100%;font-size:12px"></textarea>
                    <div id="hf_inline_host" class="hf-inline-host" hidden></div>
                </div></div>`;
            host.appendChild(d);
            d.querySelector('#hf_drawer_enabled').addEventListener('change', (e) => { S().enabled = e.target.checked; saveSettingsDebounced(); refreshAll(); });
            d.querySelector('#hf_drawer_open').addEventListener('click', openPanel);
            d.querySelector('#hf_drawer_inline').addEventListener('click', openInline);
            d.querySelector('#hf_drawer_diag').addEventListener('click', runDiag);
            syncDrawer();
        }
    }
    const menu = document.getElementById('extensionsMenu');
    if (menu && !document.getElementById('hf_wand')) {
        const w = document.createElement('div');
        w.id = 'hf_wand';
        w.className = 'list-group-item flex-container flexGap5';
        w.innerHTML = '<div class="fa-solid fa-calendar-days extensionsMenuExtensionButton"></div><span>Holiday Forge</span>';
        w.dataset.hfWand = '1';
        menu.appendChild(w);
    }
}

async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* try the legacy way */ }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    } catch { return false; }
}

const descEl = (el) => {
    if (!el) return null;
    const parts = [];
    for (let n = el, i = 0; n && i < 3; n = n.parentElement, i++) {
        parts.push(`${String(n.tagName || '').toLowerCase()}${n.id ? '#' + n.id : ''}${typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`);
    }
    return parts.join(' < ');
};

async function testOpen() {
    const res = {};
    try {
        openPanel();
        await new Promise((r) => setTimeout(r, 800));
        const sh = document.getElementById('hf-sheet');
        const r = sh?.getBoundingClientRect();
        res.open = ui.open;
        res.visible = overlayVisible();
        res.sheetRect = r && [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
        res.topAtSheet = r ? descEl(document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 8, 30))) : null;
        res.topAtCenter = descEl(document.elementFromPoint(innerWidth / 2, innerHeight / 2));
        res.popoverOpen = !!document.getElementById('hf-overlay')?.matches?.(':popover-open');
        closePanel();
    } catch (e) { res.error = e?.message || String(e); }
    return res;
}

async function collectDiag(withTest) {
    const out = [];
    const add = (k, v) => out.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
    const safe = (f) => { try { return f(); } catch (e) { return `ERR ${e?.message || e}`; } };
    const ctx = safe(() => getContext());
    add('Holiday Forge', VERSION);
    add('UA', safe(() => navigator.userAgent));
    add('viewport', safe(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, vv: visualViewport ? [Math.round(visualViewport.width), Math.round(visualViewport.height)] : null })));
    add('css', safe(() => ({ colorMix: CSS.supports('color', 'color-mix(in srgb, red 50%, blue)'), dvh: CSS.supports('height', '100dvh'), inset: CSS.supports('inset', '0'), backdrop: CSS.supports('backdrop-filter', 'blur(2px)'), popover: 'popover' in HTMLElement.prototype, dialog: typeof HTMLDialogElement })));
    add('ctx', safe(() => ({ keys: Object.keys(ctx).length, chatId: !!chatIdNow(), chatLen: (ctx.chat || []).length, chatHidden: (ctx.chat || []).filter((m) => m?.is_system).length, chatCounted: (ctx.chat || []).filter(isMsg).length, chatMetadata: !!ctx.chatMetadata, characterId: ctx.characterId, groupId: !!ctx.groupId, eventTypes: !!(ctx.eventTypes || ctx.event_types), connMgr: !!ctx.ConnectionManagerRequestService, profiles: profiles().length, quiet: typeof ctx.generateQuietPrompt, setPrompt: typeof ctx.setExtensionPrompt, saveMeta: typeof ctx.saveMetadataDebounced, extSettings: !!ctx.extensionSettings, headers: typeof ctx.getRequestHeaders })));
    add('settings', safe(() => { const s = { ...S() }; s.profiles = Object.keys(s.profiles).length; return s; }));
    add('state', safe(() => { const st = C(); return st ? { holidays: st.holidays.length, mentions: Object.keys(st.mentions).length, celebrated: Object.keys(st.celebrated).length, clock: st.clock } : null; }));
    add('ui', safe(() => ({ tab: ui.tab, open: ui.open, busy: ui.busy, inline: ui.inline })));
    add('dom', safe(() => {
        const q = (x) => document.querySelector(x);
        const o = q('#hf-overlay');
        const cs = o ? getComputedStyle(o) : null;
        const sh = q('#hf-sheet');
        const r = sh ? sh.getBoundingClientRect() : null;
        const bs = getComputedStyle(document.body);
        return {
            overlay: !!o, hiddenClass: o?.classList.contains('hf-hidden'), display: cs?.display, position: cs?.position, z: cs?.zIndex, visibility: cs?.visibility, opacity: cs?.opacity,
            parent: o?.parentElement?.tagName, popoverAttr: o?.getAttribute('popover'), sheetRect: r && [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
            body: { transform: bs.transform, filter: bs.filter, overflow: bs.overflow, position: bs.position, contain: bs.contain },
            openDialogs: document.querySelectorAll('dialog[open]').length, widgets: document.querySelectorAll('.hf-tracker-wrap').length,
            drawer: !!q('#hf_drawer'), wand: !!q('#hf_wand'), strip: !!q('#hf-strip'), extContainer: !!(q('#extensions_settings2') || q('#extensions_settings')),
        };
    }));
    if (withTest) add('openTest', await testOpen());
    add('timeTrack', safe(() => ({ setting: S().timeTrack, every: S().timeEvery, last: lastTrack.at ? lastTrack.text : null, clockSet: !!C()?.clockSet, source: ui.dateSource })));
    add('tags', safe(() => { const f = latestTag(); return { setting: S().dateTags, found: f ? { raw: f.hit.raw, parsed: { y: f.hit.y, m: f.hit.m, d: f.hit.d, h: f.hit.h, min: f.hit.min }, messagesBack: f.ago } : null, source: ui.dateSource }; }));
    add('horae', safe(() => {
        const H = globalThis.Horae;
        if (!H) return { present: false };
        const r = readHorae();
        return { present: true, version: H.version, enabled: !!H.isEnabled?.(), raw: r, parsed: r ? parseHoraeDate(r, nowParts().cal) : null, latestEvent: horaeLatestEvent(), last: horaeLast, source: ui.dateSource };
    }));
    add('perf', perf);
    add('log', diagLog.slice(-30));
    return out.join('\n');
}

function syncDiag() {
    document.querySelectorAll('.hf-diag-area, #hf_diag_out').forEach((el) => { el.value = ui.diagText; el.hidden = false; });
}

async function runDiag() {
    ui.diagText = '…';
    syncDiag();
    const text = await collectDiag(!ui.open);
    ui.diagText = text;
    syncDiag();
    ensureTracker(true);
    if (ui.open) renderBody();
    const ok = await copyText(text);
    window.toastr?.[ok ? 'success' : 'info'](t(ok ? 'diag_copied' : 'diag_ready'));
}

function mountPoll() {
    let n = 0;
    const iv = setInterval(() => {
        n++;
        try { mountDrawer(); } catch (e) { console.warn('[Holiday Forge] mount', e); }
        const done = document.getElementById('hf_drawer') && document.getElementById('hf_wand');
        if (done || n >= 60) clearInterval(iv);
    }, 500);
}

function syncDrawer() {
    const c = document.getElementById('hf_drawer_enabled');
    if (c) c.checked = S().enabled;
}

/* -------------------------------------------------------------------- init */

const dateRxCache = new Map();

function dateMatchers(cal) {
    const key = cal.map((c) => `${c.name}/${c.gen || ''}`).join('|');
    let r = dateRxCache.get(key);
    if (r) return r;
    const words = new Map();
    cal.forEach((c, i) => { words.set(c.name.toLowerCase(), i + 1); if (c.gen) words.set(c.gen.toLowerCase(), i + 1); });
    if (cal.length === 12) {
        GREGORIAN.forEach(([n], i) => { words.set(n.toLowerCase(), i + 1); words.set(n.slice(0, 3).toLowerCase(), i + 1); });
        words.set('sept', 9);
        GREG_RU.forEach(([n, g], i) => { words.set(n.toLowerCase(), i + 1); words.set(g, i + 1); });
    }
    const nonLatin = (w) => /[^\x00-\x7f]/.test(w);
    // Russian words get a lenient ending ("декабря", "декабре", "декабрь"); Latin ones must match exactly
    const alt = [...words.keys()].sort((a, b) => b.length - a.length)
        .map((w) => (nonLatin(w) && w.length >= 5 ? `${reEsc(w.slice(0, -1))}\\p{L}{0,2}` : reEsc(w))).join('|');
    const M = `(?<!\\p{L})(?:${alt})(?!\\p{L})`;
    const monthOf = (tok) => {
        const t = tok.toLowerCase().replace(/\.$/, '');
        if (words.has(t)) return words.get(t);
        for (const [w, i] of words) if (nonLatin(w) && w.length >= 5 && t.startsWith(w.slice(0, -1)) && t.length - (w.length - 1) <= 2) return i;
        return null;
    };
    r = {
        A: new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th|-?(?:го|е))?\\.?\\s*(?:of\\s+)?(${M})\\.?(?:\\s*,?\\s*(\\d{3,4})(?![\\d\\p{L}]))?`, 'giu'),
        B: new RegExp(`(${M})\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{3,4})(?![\\d\\p{L}]))?`, 'giu'),
        C: /(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?!\d)/g,
        ISO: /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g,
        T: /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)(?:\s*([ap]\.?m\.?))?/gi,
        monthOf,
        alt,
    };
    dateRxCache.set(key, r);
    return r;
}

/** A free, instant date reader. It only trusts date "stamps": lines that say date/time/today, the very start or end of a message,
 *  and short lines among the first/last lines (info blocks, scene headers). Dates inside long prose are ignored. */
function localDate(text, cal) {
    if (!text) return null;
    const plain = String(text).replace(/<[^>]*>/g, ' ').trim();
    if (!plain) return null;
    const KEY = /(date|дата|📅|🗓|time|время|today|сегодня)/i;
    const lines = plain.split('\n').map((l) => l.trim()).filter(Boolean);
    const keyLines = lines.filter((l) => l.length < 200 && KEY.test(l));
    const edge = [...lines.slice(0, 5), ...lines.slice(-5)].filter((l) => l.length <= 120);
    const chunks = [...new Set([...keyLines, plain.slice(0, 45), ...edge, plain.slice(-45)])];
    const R = dateMatchers(cal);
    const mdy = S().dateFormat === 'MDY';
    const find = (chunk) => {
        const hits = [];
        const push = (idx, m, d, y) => {
            if (m >= 1 && m <= cal.length && d >= 1 && d <= cal[m - 1].days) hits.push({ idx, m, d, y: y && y >= 100 ? y : null });
        };
        for (const x of chunk.matchAll(R.A)) push(x.index, R.monthOf(x[2]), +x[1], x[3] ? +x[3] : null);
        for (const x of chunk.matchAll(R.B)) push(x.index, R.monthOf(x[1]), +x[2], x[3] ? +x[3] : null);
        for (const x of chunk.matchAll(R.C)) push(x.index, mdy ? +x[1] : +x[2], mdy ? +x[2] : +x[1], +x[3]);
        for (const x of chunk.matchAll(R.ISO)) push(x.index, +x[2], +x[3], +x[1]);
        return hits.length ? hits.sort((p, q) => q.idx - p.idx)[0] : null;
    };
    const timeIn = (chunk, near) => {
        let best = null;
        for (const x of chunk.matchAll(R.T)) {
            const dist = near === undefined ? x.index : Math.abs(x.index - near);
            if ((near === undefined || dist <= 120) && (!best || dist < best.dist)) best = { dist, x };
        }
        if (!best) return null;
        let h = +best.x[1];
        const ap = (best.x[3] || '').toLowerCase().replace(/[.\s]/g, '');
        if (ap === 'pm' && h < 12) h += 12;
        if (ap === 'am' && h === 12) h = 0;
        return { h, min: +best.x[2] };
    };
    for (const chunk of chunks) {
        const hit = find(chunk);
        if (!hit) continue;
        // time: next to the date, otherwise in the first/last few lines (a separate "time" line of an info block)
        const t = timeIn(chunk, hit.idx) || timeIn([...lines.slice(0, 3), ...lines.slice(-3)].join('\n'));
        if (t) { hit.h = t.h; hit.min = t.min; }
        return hit;
    }
    return null;
}

/** Returns 'applied' (clock moved), 'same' (chat date equals the clock) or null (no date found). */
function followDate(initial = false) {
    const s = S();
    if (!s.enabled || s.dateFollow === 'off' || !hasChat() || !C()) return null;
    const np = nowParts();
    const msgs = chatList(getContext().chat);
    const lookback = initial ? 8 : 1; // only the newest message counts as a live date stamp
    for (let i = msgs.length - 1; i >= Math.max(0, msgs.length - lookback); i--) {
        const hit = localDate(msgs[i].mes, np.cal);
        if (!hit) continue;
        const y = hit.y ?? np.y;
        const h = hit.h ?? np.h;
        const min = hit.h !== undefined ? hit.min : np.min;
        const total = toDay(np.cal, y, hit.m, hit.d) * 1440 + h * 60 + min - Math.round(s.offset) * 1440;
        if (total === clockMinutes(false)) return 'same';
        ui.dateSource = 'chat';
        storeClock(total);
        dlog(`date from chat: ${y}-${hit.m}-${hit.d} ${h}:${String(min).padStart(2, '0')}`);
        return 'applied';
    }
    return null;
}

/* ------------------------------------------------------------------ Horae */

/** Horae (SillyTavern-Horae) exposes a read-only API on window.Horae. Its story date is free text, e.g. "1024年 春之月12日" or "23 December 2026". */
function readHorae() {
    try {
        const H = globalThis.Horae;
        if (!H || !H.isEnabled?.()) return null;
        const ts = H.getLatestState?.()?.timestamp;
        if (!ts) return null;
        return { date: String(ts.story_date || '').trim(), time: String(ts.story_time || '').trim(), abs: String(ts.absolute || '').trim() };
    } catch (e) {
        dlog('Horae read failed: ' + (e?.message || e));
        return null;
    }
}

function horaeStatus() {
    const H = globalThis.Horae;
    if (!H) return t('hr_none');
    let on = false;
    try { on = !!H.isEnabled?.(); } catch { /* ignore */ }
    if (!on) return t('hr_disabled', H.version || '?');
    const r = readHorae();
    return t('hr_found', H.version || '?', r ? `${r.date || '—'} ${r.time || ''}`.trim() : '—');
}

const pad2 = (n) => String(n).padStart(2, '0');

function timeOf(str) {
    const tm = /(\d{1,2})\s*[:：]\s*(\d{2})\s*([ap]\.?m\.?)?/i.exec(str || '');
    if (!tm) return null;
    let h = +tm[1];
    const ap = (tm[3] || '').toLowerCase().replace(/[.\s]/g, '');
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return h <= 23 && +tm[2] <= 59 ? { h, min: +tm[2] } : null;
}

/** One free-text date -> { m, d, y|null } or null. allowShort also accepts "12/30", "30.12" (no year). */
function parseDateText(text, cal, allowShort) {
    if (!text) return null;
    const R = dateMatchers(cal);
    let m = null, d = null, y = null, x;
    // 2026年12月23日 / 12月23日 (also Korean 년 월 일)
    if ((x = /(?:(\d{3,4})\s*[年년]\s*)?(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日일号]?/.exec(text))) { y = x[1] ? +x[1] : null; m = +x[2]; d = +x[3]; }
    // 2026/12/23, 2026-12-23, 2026.12.23 (also 2026/1/5)
    if (!m && (x = /(?<!\d)(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})(?!\d)/.exec(text))) { y = +x[1]; m = +x[2]; d = +x[3]; }
    // month names in any order, with or without a space ("23 December 2026", "Tide 12", "Dec 23rd")
    if (!m) { const h = localDate(text, cal); if (h) { m = h.m; d = h.d; y = h.y; } }
    // custom month names glued to the day: "1024年 春之月12日"
    if (!m && (x = new RegExp(`(?:(\\d{3,4})\\s*[年년]?\\s*)?(${R.alt})\\s*(\\d{1,2})`, 'iu').exec(text))) {
        const mm = R.monthOf(x[2]);
        if (mm) { m = mm; d = +x[3]; y = x[1] ? +x[1] : null; }
    }
    // two numbers only: "12/30", "30.12"; the order is clear when one of them is above the month count, otherwise the date-format setting decides
    if (!m && allowShort && (x = /(?<![\d./-])(\d{1,2})\s*[./-]\s*(\d{1,2})(?![\d./-])/.exec(text))) {
        const a = +x[1], b = +x[2];
        if (a > cal.length) { d = a; m = b; }
        else if (b > cal.length) { m = a; d = b; }
        else if (S().dateFormat === 'MDY') { m = a; d = b; }
        else { d = a; m = b; }
    }
    if (!m || !d || m < 1 || m > cal.length || d < 1 || d > cal[m - 1].days) return null;
    return { m, d, y: y && y >= 1 ? y : null };
}

function parseHoraeDate(r, cal) {
    const a = parseDateText(r.abs, cal, false);
    const b = parseDateText(r.date, cal, true);
    const hit = a && a.y ? a : b && b.y ? b : b || a; // prefer the candidate that carries a year
    if (!hit) return null;
    const out = { ...hit };
    const tm = timeOf(r.time) || timeOf(r.abs) || timeOf(r.date);
    if (tm) { out.h = tm.h; out.min = tm.min; }
    return out;
}

/** The newest event's timestamp: a second source when the state's own date cannot be read. */
function horaeLatestEvent() {
    try {
        const evs = globalThis.Horae?.getEvents?.(1);
        const last = Array.isArray(evs) && evs.length ? evs[evs.length - 1] : null;
        const ts = last?.timestamp;
        return ts ? { date: String(ts.story_date || '').trim(), time: String(ts.story_time || '').trim(), abs: '' } : null;
    } catch { return null; }
}

let horaeSig = '';
let horaeOk = false;
let horaeLast = null;

/** 'applied' | 'same' | 'unreadable' (Horae has a date text we cannot read) | null (Horae off / switched off here / no date text at all). */
function followHorae(force = false) {
    const s = S();
    if (!s.enabled || !s.horaeSync || !hasChat() || !C()) return null;
    const r = readHorae();
    if (!r) return null;
    const np = nowParts();
    const sig = `${chatIdNow()}|${r.date}|${r.time}|${r.abs}`;
    if (!force && sig === horaeSig) {
        if (horaeOk) return 'same'; // nothing new from Horae: leave the clock alone (a manual change stays)
        return r.date || r.abs ? 'unreadable' : null;
    }
    let hit = parseHoraeDate(r, np.cal);
    let via = hit ? 'state' : null;
    if (!hit) {
        const ev = horaeLatestEvent();
        if (ev) { hit = parseHoraeDate(ev, np.cal); if (hit) via = 'event'; }
    }
    horaeSig = sig;
    horaeOk = !!hit;
    horaeLast = { date: r.date, time: r.time, abs: r.abs, via, ok: !!hit };
    dlog(`Horae: "${r.date}" "${r.time}" "${r.abs}" -> ${hit ? `${hit.y ?? '·'}-${hit.m}-${hit.d} (${via})` : 'not understood'}`);
    if (!hit) return r.date || r.abs ? 'unreadable' : null;
    const y = hit.y ?? np.y;
    const h = hit.h ?? np.h;
    const min = hit.h !== undefined ? hit.min : np.min;
    const total = toDay(np.cal, y, hit.m, hit.d) * 1440 + h * 60 + min - Math.round(s.offset) * 1440;
    if (total === clockMinutes(false)) { if (force) ui.dateSource = 'horae'; return 'same'; }
    ui.dateSource = 'horae';
    storeClock(total);
    return 'applied';
}

/** Hidden date tags that bots/presets/Horae put into messages, e.g. <!-- [RP_DATE:16 November 2026 10:05] -->. */
const tagRxCache = new Map();
function tagRegex() {
    const names = String(S().dateTags || 'RP_DATE').split(',').map((x) => x.trim()).filter(Boolean);
    const key = names.join('|');
    let rx = tagRxCache.get(key);
    if (!rx) {
        const alt = names.map(reEsc).join('|');
        // [NAME: value], <!-- NAME: value -->, NAME=value, or an XML-style <NAME>value</NAME>
        rx = new RegExp(`(?:${alt})\\s*[:：=]\\s*(.+?)\\s*(?:\\]|-->|[\\r\\n]|$)|<\\s*(?:${alt})\\s*>\\s*([\\s\\S]+?)\\s*<\\s*\\/\\s*(?:${alt})\\s*>`, 'gi');
        tagRxCache.set(key, rx);
    }
    rx.lastIndex = 0;
    return rx;
}

/** The last readable date tag in a message (also a <horae>…time:…</horae> block). Works on the raw text, so hidden comments are seen. */
function tagDate(text, cal) {
    if (!text) return null;
    const str = String(text);
    let found = null;
    for (const x of str.matchAll(tagRegex())) {
        const val = (x[1] ?? x[2] ?? '').trim();
        const hit = val ? parseHoraeDate({ date: val, time: '', abs: '' }, cal) : null;
        if (hit) found = { ...hit, raw: val };
    }
    if (found) return found;
    const hb = /<horae>([\s\S]*?)<\/horae>/i.exec(str);
    if (hb) {
        const ln = /(?:^|\n)\s*(?:time|timestamp|时间)\s*[:：]\s*(.+)/i.exec(hb[1]);
        if (ln) {
            const hit = parseHoraeDate({ date: ln[1], time: '', abs: '' }, cal);
            if (hit) return { ...hit, raw: ln[1].trim() };
        }
    }
    return null;
}

function latestTag(limit = 12) {
    const np = nowParts();
    const msgs = chatList(getContext().chat);
    for (let i = msgs.length - 1; i >= Math.max(0, msgs.length - limit); i--) {
        const hit = tagDate(msgs[i].mes, np.cal);
        if (hit) return { hit, ago: msgs.length - 1 - i, idx: i };
    }
    return null;
}

let tagSig = '';

/** 'applied' | 'same' | null. Looks at the newest `limit` messages (hidden ones included).
 *  Like Horae, a tag only moves the clock when it is new or changed, so a manual correction is not undone by the next re-check. */
function followTags(limit, force = false) {
    const s = S();
    if (!s.enabled || !s.tagSync || !hasChat() || !C()) return null;
    const f = latestTag(limit);
    if (!f) return null;
    const sig = `${chatIdNow()}|${f.idx}|${f.hit.raw}`;
    if (!force && sig === tagSig) return 'same';
    tagSig = sig;
    const np = nowParts();
    const { hit } = f;
    const y = hit.y ?? np.y;
    const h = hit.h ?? np.h;
    const min = hit.h !== undefined ? hit.min : np.min;
    const total = toDay(np.cal, y, hit.m, hit.d) * 1440 + h * 60 + min - Math.round(s.offset) * 1440;
    if (total === clockMinutes(false)) { if (force) ui.dateSource = 'tag'; return 'same'; }
    ui.dateSource = 'tag';
    storeClock(total);
    dlog(`date from tag: ${y}-${hit.m}-${hit.d} ${h}:${pad2(min)} ("${hit.raw}")`);
    return 'applied';
}

function tagStatusHtml() {
    const f = latestTag();
    if (!f) return `<div class="hf-sub">${t('tg_none')}</div>`;
    const np = nowParts();
    const label = `${fmtDate(np.cal, f.hit.y ?? np.y, f.hit.m, f.hit.d)}${f.hit.h !== undefined ? `, ${pad2(f.hit.h)}:${pad2(f.hit.min)}` : ''}`;
    return `<div class="hf-sub hf-mono">“${esc(f.hit.raw)}”</div><div class="hf-sub">${t('tg_found', label, f.ago)}</div>`;
}

/** Order of trust (Settings: "If Horae and a date tag disagree"): by default Horae's own state first, then date tags in the chat,
 *  then free text. A date that Horae has but we cannot read is never overridden by free text. withText=false is used by background re-checks. */
function followAny(initial = false, withText = true) {
    const tagFirst = S().datePriority === 'tag';
    if (tagFirst) {
        const t1 = followTags(3, initial);
        if (t1) return t1;
    }
    const h = followHorae(initial);
    if (h && h !== 'unreadable') return h;
    const t2 = followTags(40, initial);
    if (t2) return t2;
    if (h === 'unreadable') return h;
    return withText ? followDate(initial) : null;
}

/** What the settings page shows: Horae's raw date text and how we understood it. */
function horaeStatusHtml() {
    const base = `<div class="hf-sub">${esc(horaeStatus())}</div>`;
    const H = globalThis.Horae;
    let on = false;
    try { on = !!H?.isEnabled?.(); } catch { /* ignore */ }
    if (!H || !on) return base;
    const r = readHorae();
    if (!r) return base;
    const np = nowParts();
    let hit = parseHoraeDate(r, np.cal);
    if (!hit) { const ev = horaeLatestEvent(); if (ev) hit = parseHoraeDate(ev, np.cal); }
    const label = hit ? `${fmtDate(np.cal, hit.y ?? np.y, hit.m, hit.d)}${hit.h !== undefined ? `, ${pad2(hit.h)}:${pad2(hit.min)}` : ''}` : null;
    return `${base}<div class="hf-sub hf-mono">story_date: “${esc(r.date)}” · story_time: “${esc(r.time)}” · absolute: “${esc(r.abs)}”</div>
        <div class="hf-sub">${label ? t('hr_ok', label) : t('hr_bad')}</div>
        <div class="hf-actions"><button class="hf-btn small" data-hf="horae-sync"><i class="fa-solid fa-rotate"></i> ${t('hr_sync')}</button></div>`;
}

let horaeTimer = null;
function scheduleHoraeRecheck(ms = 3500) {
    clearTimeout(horaeTimer); // Horae may finish analysing the message a bit later
    horaeTimer = setTimeout(() => { if (followAny(false, false) === 'applied') { refreshAll(); toastToday(); } }, ms);
}

let followTimer = null, aiCounter = 0, aiDateBusy = false;

/** Optional: ask the model for the date when no explicit date was found (every N messages, silently). */
async function aiFollowDate() {
    if (aiDateBusy || ui.busy) return;
    aiDateBusy = true;
    inj.text = '';
    applyInjection(); // our own (possibly wrong) date must not bias the model
    try {
        const res = await withTimeout(scanRpDate(), 90000);
        if (res && Math.floor(res.minutes / 60) !== Math.floor(clockMinutes(false) / 60)) {
            ui.dateSource = 'chat';
            storeClock(res.minutes);
            dlog('date from AI: ' + res.label);
        }
    } catch (e) { dlog('AI date failed: ' + (e?.message || e)); }
    aiDateBusy = false;
    refreshAll();
}

const TRACK_SYS = 'You track in-story time for a roleplay. Answer with one JSON object only.';

/** A small request that does NOT carry the chat history (cheap and fast). Uses the chosen API profile if there is one,
 *  otherwise SillyTavern's raw generation, and only as a last resort the normal quiet prompt. */
async function rawQuiet(prompt, maxTokens = 200) {
    const s = S();
    const ctx = getContext();
    const svc = ctx.ConnectionManagerRequestService;
    const profId = s.apiProfile && profiles().some((x) => x.id === s.apiProfile) ? s.apiProfile : '';
    if (profId && svc) {
        const res = await svc.sendRequest(profId, [{ role: 'system', content: TRACK_SYS }, { role: 'user', content: prompt }], maxTokens, { stream: false, extractData: true, includePreset: true, includeInstruct: true }, {});
        return String(res?.content ?? res ?? '');
    }
    if (typeof ctx.generateRaw === 'function') {
        try {
            const o = await ctx.generateRaw({ prompt, systemPrompt: TRACK_SYS, responseLength: maxTokens });
            if (o && typeof o === 'string') return o;
        } catch (e) { dlog('generateRaw (object form) failed: ' + (e?.message || e)); }
        try {
            const o = await ctx.generateRaw(prompt, null, false, false, TRACK_SYS, maxTokens);
            if (o && typeof o === 'string') return o;
        } catch (e) { dlog('generateRaw (legacy form) failed: ' + (e?.message || e)); }
    }
    return quiet(prompt, maxTokens);
}

/** True when something other than the AI tracker covers the newest message: an explicit date in it, or a working Horae. */
function externalSourceLive() {
    const s = S();
    const cal = nowParts().cal;
    const last = chatList(getContext().chat).slice(-1)[0];
    if (last) {
        if (s.tagSync && tagDate(last.mes, cal)) return true;
        if (localDate(last.mes, cal)) return true;
    }
    if (s.horaeSync) {
        const r = readHorae();
        if (r && (r.date || r.abs) && parseHoraeDate(r, cal)) return true;
    }
    return false;
}

let timeCounter = 0, timePending = false;
const lastTrack = { at: 0, text: '' };

/** Ask for the in-story time movement caused by the newest message(s) and work out the new clock value in code. */
async function trackTime(catchUp = false) {
    const p = P();
    const cal = calendar(p);
    const np = nowParts();
    const s = S();
    const list = chatList(getContext().chat);
    if (!list.length) return null;
    const fresh = catchUp ? Math.min(6, list.length) : Math.max(1, s.timeEvery);
    const recent = list.slice(-(fresh + 2));
    const cut = (m, n) => String(m.mes).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
    const text = recent.map((m, i) => { const isNew = i >= recent.length - fresh; return `[${isNew ? 'NEW' : 'earlier'}] ${m.name}: ${cut(m, isNew ? 1500 : 500)}`; }).join('\n');
    const label = `${fmtDate(cal, np.y, np.m, np.d)}, ${pad2(np.h)}:${pad2(np.min)}`;
    const plural = fresh > 1 ? 's' : '';
    const prompt = `[OOC SYSTEM TASK — pause the roleplay. Do not write story text.]
You track the passage of IN-STORY time.
The story clock showed ${label} before the NEW message${plural}.${catchUp ? ' It may be out of date: use any dates, weekdays, holidays, seasons or time words in the text to correct it.' : ''}
Calendar: ${p.calendarType === 'custom' ? 'custom' : 'Gregorian'}; months numbered ${cal.map((m, i) => `${i + 1}=${m.name}(${m.days}d)`).join(', ')}
Messages (judge the NEW ones; the earlier ones are only context):
${text}

Work out the in-story date and time at the END of the NEW message${plural}:
- If the text states a date or a clock time, report it.
- Otherwise estimate the time that passed because of what happens in the NEW message${plural}: a short exchange 1-10 minutes, a meal 30-60, a night's sleep until morning, travel by distance, "next day / a week later / three months later" exactly as stated. Do not leave minutes at 0 unless it is the very same moment.
Return ONLY one JSON object, no markdown:
{"date":<explicit date such as "16 November 2026", or null>,"time":<"HH:MM" if stated or clearly implied, else null>,"days":<whole days passed, 0 if none>,"minutes":<minutes passed, 0 if none>,"reason":"short phrase"}`;
    const o = parseJsonList(await rawQuiet(prompt, 220))[0];
    if (!o || typeof o !== 'object') return null;
    const base = clockMinutes(false);
    const tm = o.time ? timeOf(String(o.time)) : null;
    let total = null;
    if (o.date && String(o.date).toLowerCase() !== 'null') {
        const hit = parseHoraeDate({ date: String(o.date), time: tm ? String(o.time) : '', abs: '' }, cal);
        if (hit) {
            const h = hit.h ?? tm?.h ?? np.h;
            const min = hit.h !== undefined ? hit.min : tm ? tm.min : np.min;
            total = toDay(cal, hit.y ?? np.y, hit.m, hit.d) * 1440 + h * 60 + min - Math.round(s.offset) * 1440;
        }
    }
    if (total === null) {
        let days = Math.max(0, Math.round(+o.days) || 0);
        let mins = Math.max(0, Math.round(+o.minutes) || 0);
        if (days > 3650) days = 0;
        if (mins > 1440 * 30) mins = 0;
        if (tm) { // a clock time was given: land on it (the next day if it is earlier than now and no days were given)
            let cand = Math.floor((base + days * 1440) / 1440) * 1440 + tm.h * 60 + tm.min;
            if (days === 0 && cand < base) cand = base - cand <= 30 ? base : cand + 1440;
            total = cand;
        } else total = base + days * 1440 + mins;
    }
    const nd = Math.floor(total / 1440);
    const rem = total - nd * 1440;
    const d = fromDay(cal, nd);
    return { total, same: total === base, reason: String(o.reason || '').slice(0, 80), label: `${fmtDate(cal, d.y, d.m, d.d)}, ${pad2(Math.floor(rem / 60))}:${pad2(rem % 60)}` };
}

async function aiTrackTime(catchUp = false, announce = false) {
    const s = S();
    if (!s.enabled || !hasChat() || !C()) return;
    if (aiDateBusy || ui.busy) {
        if (announce) window.toastr?.info(t('busy'));
        else timePending = true; // run once more when the current request is done
        return;
    }
    aiDateBusy = true;
    inj.text = ''; // the fallback (quiet prompt) would otherwise see our own, possibly outdated, date
    applyInjection();
    let res = null;
    try { res = await withTimeout(trackTime(catchUp), 90000); } catch (e) { dlog('time tracking failed: ' + (e?.message || e)); }
    aiDateBusy = false;
    if (res) {
        const text = res.same ? t('tt_nochange') : `${res.label}${res.reason ? ` (${res.reason})` : ''}`;
        lastTrack.at = Date.now();
        lastTrack.text = text;
        if (!res.same) {
            ui.dateSource = 'ai';
            storeClock(res.total);
            dlog(`time tracked: ${res.label} (${res.reason})`);
        }
    }
    refreshAll();
    if (res && !res.same) toastToday();
    if (announce) window.toastr?.[res ? 'success' : 'warning'](res ? t('tt_done', lastTrack.text) : t('tt_failed'));
    if (timePending) { timePending = false; aiTrackTime(); }
}

function ttStatusHtml() {
    return `<div class="hf-sub">${lastTrack.at ? esc(t('tt_last', lastTrack.text)) : t('tt_none')}</div>
        <div class="hf-actions"><button class="hf-btn small" data-hf="track-now"><i class="fa-solid fa-hourglass-half"></i> ${t('tt_now')}</button></div>`;
}

function scheduleFollow(fromAi) {
    clearTimeout(followTimer);
    followTimer = setTimeout(() => {
        const s = S();
        let r = null;
        try { r = followAny(false); } catch (e) { dlog('follow: ' + (e?.message || e)); }
        if (r === 'applied') { refreshAll(); toastToday(); } else refreshInjection();
        if (!fromAi || !s.enabled || !hasChat() || !C()) return;
        let live = false;
        try { live = externalSourceLive(); } catch (e) { dlog('source check: ' + (e?.message || e)); }
        if (live) return; // an explicit date source covers this message
        if (s.timeTrack === 'ai') {
            if (++timeCounter >= Math.max(1, s.timeEvery)) { timeCounter = 0; aiTrackTime(); }
        } else if (s.dateFollow === 'ai' && ++aiCounter >= Math.max(2, s.dateAiEvery)) { aiCounter = 0; aiFollowDate(); }
    }, 800);
}

const caughtUp = new Set();

async function onChat() {
    if (ui.busy) { ui.runId++; ui.busy = false; runState = null; }
    ui.editing = null;
    ui.ideas = {};
    ui.selMode = false;
    ui.selected = {};
    if (!hasChat()) { renderStrip(); ensureTracker(true); inj.text = ''; applyInjection(); renderBody(); return; }
    const st = C();
    ensureClock();
    try { followAny(true); } catch (e) { dlog('follow: ' + (e?.message || e)); }
    scheduleHoraeRecheck(2500); // Horae builds its own state on chat load too, usually a moment after us
    const chatKey = String(chatIdNow());
    if (S().timeTrack === 'ai' && !caughtUp.has(chatKey)) {
        caughtUp.add(chatKey);
        setTimeout(() => {
            try { if (S().enabled && S().timeTrack === 'ai' && hasChat() && C() && !externalSourceLive()) aiTrackTime(true); } catch (e) { dlog('catch-up: ' + (e?.message || e)); }
        }, 3500);
    }
    scanChat();
    refreshAll();
    toastToday();
    const s = S();
    if (s.enabled && s.autoGenerate && st && !st.holidays.length && !st.autoDone && (getContext().chat || []).length > 0) {
        st.autoDone = true;
        saveChat();
        runBusy(() => generate(''));
    }
}

let tickN = 0;
function tick() {
    if (document.hidden) return;
    const s = S();
    if (!s.enabled || s.flow <= 0 || !hasChat()) return; // with frozen in-world time nothing changes by itself
    const total = clockMinutes(true);
    document.querySelectorAll('.hf-cd').forEach((el) => { el.innerHTML = cdTiles(+el.dataset.serial * 1440 - total); });
    document.querySelectorAll('.hf-cd-inline').forEach((el) => { el.textContent = inlineCd(+el.dataset.serial * 1440 - total); });
    document.querySelectorAll('.hf-ring').forEach((el) => { el.innerHTML = ringInner(+el.dataset.serial * 1440 - total); });
    if (++tickN % 12 === 0) { toastToday(); refreshInjection(); } // about once a minute
}

jQuery(async () => {
    try {
        S();
        mountPoll();
        buildPanel();

        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.open) closePanel(); });
        document.addEventListener('toggle', (e) => { if (e.target?.classList?.contains('hf-tracker')) ui.trackerOpen = e.target.open; }, true);
        document.addEventListener('click', (e) => {
            if (e.target.closest?.('[data-hf-wand]')) { dlog('wand click'); setTimeout(openPanel, 80); }
            else if (e.target.closest?.('[data-hf-diag]')) runDiag();
            else if (e.target.closest?.('[data-hf-open]')) openPanel();
        });

        const chatEl = document.getElementById('chat');
        if (chatEl) {
            new MutationObserver(() => {
                clearTimeout(obsTimer);
                obsTimer = setTimeout(() => ensureTracker(false), 150);
            }).observe(chatEl, { childList: true });
        }

        const ctx = getContext();
        const es = ctx.eventSource;
        const ev = ctx.eventTypes || ctx.event_types || {};
        const on = (name, fn) => { if (ev[name]) es.on(ev[name], (...a) => { dropCtx(); return fn(...a); }); };
        const later = () => setTimeout(() => ensureTracker(false), 200);

        on('APP_READY', () => { mountDrawer(); onChat(); });
        on('CHAT_CHANGED', onChat);
        on('MESSAGE_RECEIVED', () => { scheduleScan(); scheduleFollow(true); scheduleHoraeRecheck(1200); later(); });
        ['MESSAGE_RENDERED', 'CHARACTER_MESSAGE_RENDERED'].forEach((n) => on(n, () => scheduleHoraeRecheck(800)));
        on('MESSAGE_SENT', () => { scheduleScan(); scheduleFollow(false); });
        on('MESSAGE_DELETED', () => { scheduleScan(); later(); });
        ['CHARACTER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED'].forEach((n) => on(n, later));
        ['MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED'].forEach((n) => on(n, () => { scheduleFollow(false); scheduleHoraeRecheck(); }));
        try { es.on('horae:settingsChanged', () => { if (followHorae(true) === 'applied') { refreshAll(); toastToday(); } if (ui.open) renderBody(); }); } catch { /* Horae not installed */ }
        setInterval(() => { // safety net in case Horae finishes after our checks
            if (document.hidden) return;
            const st = S();
            if (!(st.horaeSync && globalThis.Horae) && !st.tagSync) return;
            if (followAny(false, false) === 'applied') { refreshAll(); toastToday(); }
        }, 4000);
        on('GENERATION_STARTED', (type, _params, dryRun) => {
            if (type === 'quiet' || dryRun) return applyInjection();
            refreshInjection(); // synchronous: never delays a generation
        });

        setInterval(tick, 5000);
        onChat();
        if (S().seen !== VERSION) {
            S().seen = VERSION;
            saveSettingsDebounced();
            setTimeout(() => window.toastr?.success(`Holiday Forge ${VERSION} loaded`), 1500);
        }
    } catch (e) {
        console.error('[Holiday Forge] init failed', e);
        window.toastr?.error('Holiday Forge failed to start: ' + (e?.message || e));
    }
});
