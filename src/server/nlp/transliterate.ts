// Lightweight phonetic Devanagari -> Latin normalizer for matching spoken/typed Hindi commands
// against business records, products, and aliases without altering stored display names.

const VOWELS: Record<string, string> = {
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', अं: 'an', अः: 'ah',
};

const MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n',
  'ः': 'h', '्': '', '़': '', 'ॉ': 'o', 'ॅ': 'e',
};

const CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h',
};

const NUKTA_MAP: Record<string, string> = {
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
};

const W_START = '(?<![\\u0900-\\u0963\\u0970-\\u097F])';
const W_END = '(?![\\u0900-\\u0963\\u0970-\\u097F])';

function dw(pattern: string): RegExp {
  return new RegExp(`${W_START}(?:${pattern})${W_END}`, 'g');
}

const DEV_PHRASE_MAP: Array<[RegExp, string | ((sub: string) => string)]> = [
  [dw('अमूल\\s*गोल्ड'), 'amul gold'],
  [dw('अमूल\\s*शक्ति'), 'amul shakti'],
  [dw('अमूल\\s*ताजा|अमूल\\s*ताज़ा'), 'amul taaza'],
  [dw('अमूल\\s*बटर'), 'amul butter'],
  [dw('ताजा\\s*दही|ताज़ा\\s*दही|दही'), 'curd'],
  [dw('लीटर|लिटर'), 'litre'],
  [dw('किलो'), 'kg'],
  [dw('पैक|पैकेट'), 'pack'],
  [dw('रुपये|रुपए|रुपया'), 'rupaye'],
  [dw('छुट्टी'), 'chutti'],
  [dw('हाफ[\\s-]*डे'), 'half day'],
  [dw('फुल[\\s-]*डे'), 'full day'],
  [dw('प्रेजेंट|हाजिर|हाज़िर'), 'present'],
  [dw('एडवांस'), 'advance'],
  [dw('सैलरी|वेतन|पगार'), 'salary'],
  [dw('हिसाब'), 'hisaab'],
  [dw('खाता'), 'khata'],
  [dw('कस्टमर|ग्राहक'), 'customer'],
  [dw('कर्मचारी|स्टाफ|एम्प्लॉयी'), 'employee'],
  [dw('बनाओ|बनाएं'), 'banao'],
  [dw('नया|नई|नए'), 'naya'],
  [dw('दे\\s*दो'), 'de do'],
  [dw('दे\\s*दिए|दे\\s*दिया'), 'de diye'],
  [dw('दिए|दिया'), 'diya'],
  [dw('कर\\s*दो'), 'kar do'],
  [dw('मार्क'), 'mark'],
  [dw('बताओ|दिखाओ'), 'batao'],
  [dw('बैलेंस|बकाया'), 'balance'],
  [dw('नाम'), 'naam'],
  [dw('छोड़ो|स्किप'), 'skip'],
  [dw('रद्द'), 'cancel'],
  [dw('वापस|रिवर्स|अंडू'), 'undo'],
  [dw('हटाओ|डिलीट|निकालो'), 'delete'],
  [dw('पिछला|आखिरी'), 'pichla'],
  [dw('लगा\\s*दो|लगाओ'), 'laga do'],
  [dw('दे\\s*देना'), 'de dena'],
  [dw('जोड़ो|ऐड'), 'add'],
  [dw('आज'), 'aaj'],
  [dw('पर\\s*हैं|पर\\s*है'), 'par hain'],
  [dw('को'), 'ko'],
  [dw('ने'), 'ne'],
  [dw('की'), 'ki'],
  [dw('का'), 'ka'],
  [dw('से'), 'se'],
  [dw('नवंबर|नवम्बर'), 'november'],
  [dw('दिसंबर|दिसम्बर'), 'december'],
  [dw('अक्टूबर'), 'october'],
  [dw('जनवरी'), 'january'],
  [dw('फरवरी|फ़रवरी'), 'february'],
  [dw('मार्च'), 'march'],
  [dw('अप्रैल'), 'april'],
  [dw('मई'), 'may'],
  [dw('जून'), 'june'],
  [dw('जुलाई'), 'july'],
  [dw('अगस्त'), 'august'],
  [dw('सितंबर|सितम्बर'), 'september'],
  [dw('डीएक्टिवेट|बंद'), 'deactivate'],
  // Attached postpositions after multi-syllable nouns (e.g. रमेशको -> रमेश ko)
  [/(?<=[\u0905-\u0939][\u0901-\u094D]?[\u0905-\u0939][\u0901-\u094D]?)(?:को|ने|का|की|से)(?![\u0900-\u0963\u0970-\u097F])/g, (m) => ({ 'को': ' ko', 'ने': ' ne', 'का': ' ka', 'की': ' ki', 'से': ' se' }[m] || m)],
  // Compound suffixes attached to names (e.g. रमेशभाई -> रमेश bhai)
  [/भाई(?![\u0900-\u0963\u0970-\u097F])/g, ' bhai'],
  [/बेन(?![\u0900-\u0963\u0970-\u097F])/g, ' ben'],
  [/बहन(?![\u0900-\u0963\u0970-\u097F])/g, ' ben'],
  [/काका(?![\u0900-\u0963\u0970-\u097F])/g, ' kaka'],
  [/जी(?![\u0900-\u0963\u0970-\u097F])/g, ' ji'],
];

export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

export function hasGujarati(text: string): boolean {
  return /[\u0A80-\u0AFF]/.test(text);
}

const GU_VOWELS: Record<string, string> = {
  અ: 'a', આ: 'a', ઇ: 'i', ઈ: 'i', ઉ: 'u', ઊ: 'u', ઋ: 'ri',
  એ: 'e', ઐ: 'ai', ઓ: 'o', ઔ: 'au', અં: 'an', અઃ: 'ah',
};

const GU_MATRAS: Record<string, string> = {
  'ા': 'a', 'િ': 'i', 'ી': 'i', 'ુ': 'u', 'ૂ': 'u', 'ૃ': 'ri',
  'ે': 'e', 'ૈ': 'ai', 'ો': 'o', 'ૌ': 'au', 'ં': 'n', 'ઁ': 'n',
  'ઃ': 'h', '્': '', 'ૉ': 'o', 'ૅ': 'e',
};

const GU_CONSONANTS: Record<string, string> = {
  ક: 'k', ખ: 'kh', ગ: 'g', ઘ: 'gh', ઙ: 'n',
  ચ: 'ch', છ: 'chh', જ: 'j', ઝ: 'jh', ઞ: 'n',
  ટ: 't', ઠ: 'th', ડ: 'd', ઢ: 'dh', ણ: 'n',
  ત: 't', થ: 'th', દ: 'd', ધ: 'dh', ન: 'n',
  પ: 'p', ફ: 'ph', બ: 'b', ભ: 'bh', મ: 'm',
  ય: 'y', ર: 'r', લ: 'l', ળ: 'l', વ: 'v', શ: 'sh',
  ષ: 'sh', સ: 's', હ: 'h',
};

const GU_W_START = '(?<![\\u0A80-\\u0AFF])';
const GU_W_END = '(?![\\u0A80-\\u0AFF])';

function gw(pattern: string): RegExp {
  return new RegExp(`${GU_W_START}(?:${pattern})${GU_W_END}`, 'g');
}

const GUJ_PHRASE_MAP: Array<[RegExp, string | ((sub: string) => string)]> = [
  [gw('અમૂલ\\s*ગોલ્ડ'), 'amul gold'],
  [gw('અમૂલ\\s*શક્તિ'), 'amul shakti'],
  [gw('અમૂલ\\s*તાજા'), 'amul taaza'],
  [gw('અમૂલ\\s*બટર'), 'amul butter'],
  [gw('તાજું\\s*દહીં|દહીં'), 'curd'],
  [gw('લીટર|લિટર'), 'litre'],
  [gw('કિલો'), 'kg'],
  [gw('પૈસા|રૂપિયા|રૂપિયો'), 'rupiya'],
  [gw('રજા|છુટ્ટી'), 'leave'],
  [gw('હાફ[\\s-]*ડે'), 'half day'],
  [gw('ફુલ[\\s-]*ડે'), 'full day'],
  [gw('એડવાન્સ'), 'advance'],
  [gw('પગાર|સેલેરી'), 'pagar'],
  [gw('હિસાબ'), 'hisab'],
  [gw('ખાતું|ખાતુ'), 'khata'],
  [gw('ગ્રાહક|કસ્ટમર'), 'customer'],
  [gw('કર્મચારી|સ્ટાફ'), 'staff'],
  [gw('નવો|નવી|નવું'), 'navo'],
  [gw('આપી\\s*દીધ[ાુી]'), 'aapi didha'],
  [gw('આપી\\s*દો|આપી\\s*દે'), 'aapi do'],
  [gw('આપજો|આપી\\s*દેજો'), 'aapjo'],
  [gw('આપો'), 'aapo'],
  [gw('લખી\\s*લો|લખજો'), 'lakhi lo'],
  [gw('કરી\\s*દો'), 'kari do'],
  [gw('બતાવો|દેખાડો'), 'batavo'],
  [gw('બેલેન્સ|બાકી'), 'balance'],
  [gw('નામ'), 'naam'],
  [gw('રદ'), 'cancel'],
  [gw('પાછું|અન્ડુ'), 'undo'],
  [gw('કાઢી\\s*નાખો|હટાવો'), 'delete'],
  [gw('ગઈકાલ|કાલે'), 'kal'],
  [gw('આજે'), 'aaje'],
  [gw('નવેમ્બર'), 'november'],
  [gw('ડિસેમ્બર'), 'december'],
  [gw('ઓક્ટોબર'), 'october'],
  [gw('જાન્યુઆરી'), 'january'],
  [gw('ફેબ્રુઆરી'), 'february'],
  [gw('માર્ચ'), 'march'],
  [gw('એપ્રિલ'), 'april'],
  [gw('મે'), 'may'],
  [gw('જૂન'), 'june'],
  [gw('જુલાઈ'), 'july'],
  [gw('ઓગસ્ટ'), 'august'],
  [gw('સપ્ટેમ્બર'), 'september'],
  // Attached Gujarati postpositions after >=2-syllable nouns (e.g. રમેશને -> રમેશ ne)
  [/(?<=[\u0A85-\u0AB9][\u0A81-\u0ACD]?[\u0A85-\u0AB9][\u0A81-\u0ACD]?)(?:ને|નો|ની|નું|થી|માં)(?![\u0A80-\u0AFF])/g, (m) => ({ 'ને': ' ne', 'નો': ' no', 'ની': ' ni', 'નું': ' nu', 'થી': ' thi', 'માં': ' ma' }[m] || m)],
  [/ભાઈ(?![\u0A80-\u0AFF])/g, ' bhai'],
  [/બેન(?![\u0A80-\u0AFF])/g, ' ben'],
  [/કાકા(?![\u0A80-\u0AFF])/g, ' kaka'],
  [/જી(?![\u0A80-\u0AFF])/g, ' ji'],
];

export function transliterateGujarati(input: string): string {
  if (!hasGujarati(input)) return input;

  let text = input;
  for (const [re, repl] of GUJ_PHRASE_MAP) {
    text = typeof repl === 'function' ? text.replace(re, repl) : text.replace(re, ` ${repl} `);
  }

  let out = '';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (GU_VOWELS[ch]) {
      out += GU_VOWELS[ch];
      continue;
    }

    if (GU_CONSONANTS[ch]) {
      const base = GU_CONSONANTS[ch];
      if (next && GU_MATRAS[next] !== undefined) {
        out += base + GU_MATRAS[next];
        i += 1;
      } else if (!next || /\s|[.,!?]/.test(next)) {
        out += base;
      } else {
        out += base + 'a';
      }
      continue;
    }

    if (GU_MATRAS[ch] !== undefined) {
      out += GU_MATRAS[ch];
      continue;
    }

    out += ch;
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function transliterateDevanagari(input: string): string {
  if (!hasDevanagari(input)) return input;

  let text = input;
  for (const [re, repl] of DEV_PHRASE_MAP) {
    text = typeof repl === 'function' ? text.replace(re, repl) : text.replace(re, ` ${repl} `);
  }

  let out = '';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Check nukta combination
    if (next === '़' && NUKTA_MAP[ch + next]) {
      const base = NUKTA_MAP[ch + next];
      const after = chars[i + 2];
      if (after && MATRAS[after] !== undefined) {
        out += base + MATRAS[after];
        i += 2;
      } else {
        out += base + 'a';
        i += 1;
      }
      continue;
    }

    if (VOWELS[ch]) {
      out += VOWELS[ch];
      continue;
    }

    if (CONSONANTS[ch]) {
      const base = CONSONANTS[ch];
      if (next && MATRAS[next] !== undefined) {
        out += base + MATRAS[next];
        i += 1;
      } else if (!next || /\s|[.,!?।]/.test(next)) {
        // Schwa deletion at word end in Hindi (e.g. दिनेश -> dinesh, रमेश -> ramesh)
        out += base;
      } else {
        out += base + 'a';
      }
      continue;
    }

    if (MATRAS[ch] !== undefined) {
      out += MATRAS[ch];
      continue;
    }

    out += ch;
  }

  return out
    .replace(/\s+/g, ' ')
    .trim();
}

export function transliterateIndicToLatin(input: string): string {
  let out = input;
  if (hasDevanagari(out)) out = transliterateDevanagari(out);
  if (hasGujarati(out)) out = transliterateGujarati(out);
  return out;
}

