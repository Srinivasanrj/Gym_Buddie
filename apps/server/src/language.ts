import { languageOf, STEP_LANGUAGES } from '@coachmate/rules';

type Name = (typeof STEP_LANGUAGES)[number]['english'];
const set = (words: string) => new Set(words.split(' '));
// Common words of each language as people type them in English letters. A word that several languages share is in each of their lists, so it never decides alone.
const TYPED: Record<Name, Set<string>> = {
  Hindi: set('hai hain nahi nahin kya kaise kaisa kaisi kyun kyu mujhe mera meri mere aaj kal karna karu karun karoon karo karein kare raha rahi rahe mann bahut bohot dard thak achha accha acha haan yaar tum aap kuch abhi chahiye gaya gayi hua hoon kitna kitne kab toh lekin aur bhi wala chalo jaana jana jaun hota hoti lena dekh lo le sakte sakta sakti hum tera teri tere bas thoda mein karte karta karti jaunga jaungi karunga karungi'),
  Tamil: set('enna illa illai iniku inniku innaiku innaikku indha naan enaku enakku unaku unakku romba venum vendam venuma panna pannu pannalam pannalama pannanum panren pannunga valikuthu valikkuthu valikudhu irukku iruku irukken irukka epdi eppadi seri sari nalla naalaiku nalaiku naalaikku nalaikku poganum poga polama polam konjam ippo sollu mudiyala mudiyathu edhu ethu evlo inga unga namma aana apram appuram pannitu podalam ah'),
  Telugu: set('ela enti emi nenu naaku naku meeru nuvvu neeku cheyali cheyyali cheyyana cheyi cheyyi cheddam chedham chestha chesta chesthe chesthava unnanu undi undhi unna ledu ledhu kaadu kadu repu eeroju ivvala ivala eroju chala chaala baga baaga noppi ekkuva vellali velthunna vellana vella velli cheppu avunu konchem kavali kavala ippudu inka kuda manam teesko'),
  Kannada: set('naanu nanu nanage nange yenu enu hege illa beku beda maadli madli maadbeku madbeku maadona madona maadi maadu ivattu ivathu nale naale tumba thumba novu hogbeku hogli hogona idhe gottilla swalpa aagtilla neenu nimma nimge eega mattu ashte sakkath channagi yaake'),
  Malayalam: set('njan njaan njangal enikku enikk enik entha enthu enthaa engane innu naale nale venda venam veno cheyyam cheyyanam cheyyano cheyyan cheyyu undu alle vedana vayya pokanam pokano pokam ente ninte nalla illa ningal nee ippol kurachu mathi aanu aano ennal pinne namukku edukku edukkam'),
  Marathi: set('mala maza majha majhi majhe tula tujha kaay kasa kashi kase aahe ahe ahes aahes ahet nahi udya khup karu karaycha karaychay karaychi dukhat dukhtay jaycha jayche jau kela zala zhala jhala aaj aani ani thoda thodi ata aata mag chal kadhi pahije nako ghe'),
  Bengali: set('ami amar amake tumi tomar kemon korbo korte korchi korbe kore koro aaj aj ajke kal kalke bhalo valo khub lagche lagchhe parbo parchi jabo jete jabe hobe nei ache achhe kichu ektu byatha betha keno ekhon tahole naki nao'),
  Gujarati: set('chhe che chho hu mane maru mari taru tane shu su kem kevi kevu aaj aaje kaale karvu karvanu karvani karie javu javanu nathi bahu saru thayu dukhe tame atyare pachi thodu joie levo lai kari'),
  Punjabi: set('mainu menu tenu tusi tussi kiven kidda kiddan ajj bhalke vadhiya changa chahida chahidi karaan kariye karde hega haiga nahi nai bahut dard hai hun oye sada tuhada tuhanu thoda jaana karna kal kithe'),
  Odia: set('mote mora mu tume tumara kemiti kana aji kali karibi karibaku kariba jibi jiba hauchi heuchi achhi nahin bhala bahut tike ebe kahinki paribi darkar'),
};
// English words that are also in a list above.
const ENGLISH_TOO = set('menu mane mare sari kali mu hu su le lo hum bas inga kana mote mora aj ani ah unna nee che chal mag nao nai');
const ENGLISH = set('i i\'m im i\'ll i\'ve you your me my we us it it\'s the a an and or but so if to of in on at for with from about is are was be been am do does did don\'t dont can can\'t could should would will what what\'s when where why how who which this that these not no yes just really very too more less some any all today tomorrow tonight yesterday now later then week day go going get got have has had want need feel feeling train training work workout gym rest tired lazy sore hurts pain good bad start plan show tell give help much many long hard easy skip only minute minutes min mins hour hours half quick fast short longer shorter harder easier abs core legs leg chest back arms arm shoulder shoulders biceps triceps glutes butt body upper lower full push pull squat squats pushups pullups plank cardio stretch warm warmup up down out home office dumbbells dumbbell bench machine machines weights weight sets set reps rep session burn pump morning evening week weekend days monday tuesday wednesday thursday friday saturday sunday name call new first next last time free busy without instead something another different again build muscle lose fat strong stronger fit look first');
const SMALL = set('ok okay k yes yeah yep yup no nope sure thanks thank you hmm hm cool done fine great nice lol haha hi hey hello bro please pls');

const words = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").match(/[a-z][a-z']*/g) ?? [];
// The regional language of words typed in English letters. sure: it is clearly this one, and not a close neighbour.
export function typedIn(text: string): { name: Name | null; hits: number; sure: boolean; could: Name[] } {
  const all = [...new Set(words(text))], counts = (Object.entries(TYPED) as [Name, Set<string>][])
    .map(([name, list]) => { const found = all.filter((w) => list.has(w)), own = found.filter((w) => !ENGLISH_TOO.has(w)); return { name, hits: own.length ? found.length : 0 }; }).sort((a, b) => b.hits - a.hits);
  const [first, second] = counts;
  return first.hits ? { name: first.name, hits: first.hits, sure: first.hits > second.hits, could: counts.filter((c) => c.hits === first.hits).map((c) => c.name) } : { name: null, hits: 0, sure: false, could: [] };
}

// Marathi uses the same letters as Hindi. These words are not used in Hindi.
const MARATHI = /(?<![\u0900-\u097F])(?:आहे|आहेत|आहेस|काय|मी|मला|माझा|माझी|माझे|नाही|करू|आणि|दुखत|दुखतो|दुखते|खूप|झाले|झाला)(?![\u0900-\u097F])/;
// letters: a regional language in English letters, such as Hinglish or Tanglish. name is null when it is not clear which language it is.
export type Tongue = { kind: 'english' } | { kind: 'letters'; name: Name | null } | { kind: 'script'; name: Name };
// Always the language of the newest message. Only a word like "ok", which could be any language, keeps the language of the message before.
export function tongueOf(text: string, before: readonly string[] = []): Tongue {
  const code = languageOf(text), script = STEP_LANGUAGES.find((l) => l.code === code)?.english;
  if (script) return { kind: 'script', name: script === 'Hindi' && MARATHI.test(text) ? 'Marathi' : script };
  const all = words(text), { name, hits, sure, could } = typedIn(text);
  if (hits && !sure && before.length) { // Words that several languages share: the message before settles it, if it can.
    const last = tongueOf(before.at(-1)!, before.slice(0, -1));
    if (last.kind !== 'english' && last.name && could.includes(last.name)) return { kind: 'letters', name: last.name };
  }
  if (hits) return { kind: 'letters', name: sure ? name : null };
  if (all.every((w) => SMALL.has(w))) return before.length ? tongueOf(before.at(-1)!, before.slice(0, -1)) : { kind: 'english' };
  // Mostly words that are not known here: perhaps a regional language spelled another way, so the model has to look.
  const known = all.filter((w) => ENGLISH.has(w) || SMALL.has(w)).length;
  return known * 3 >= all.length || all.length < 3 ? { kind: 'english' } : { kind: 'letters', name: null };
}

const SCRIPT_NAMES: Partial<Record<Name, string>> = { Hindi: 'Devanagari', Marathi: 'Devanagari' };
export function replyIn(text: string, before: readonly string[] = []): string {
  const t = tongueOf(text, before);
  if (t.kind === 'english') return 'English only, with no words or letters from any other language, even if earlier messages were in one';
  if (t.kind === 'script') return `${t.name}, ${t.name === 'Marathi' ? 'not Hindi, ' : ''}in ${SCRIPT_NAMES[t.name] ?? t.name} letters`;
  return t.name ? `${t.name} mixed with English, the way friends text${t.name === 'Hindi' ? '' : ', not Hindi'}, using only English letters (a to z)`
    : 'the same language as the user\'s newest message, using only English letters (a to z). If it is a regional Indian language mixed with English, work out which one from its words and mix it the same way. Do not assume it is Hindi. If it is plain English, use English only';
}
// Whether a reply is in the language that was asked for. When it is not clear, it passes.
export function rightTongue(reply: string, wanted: Tongue): boolean {
  const code = languageOf(reply), { name, hits, sure } = typedIn(reply);
  if (wanted.kind === 'script') return code !== 'en-IN';
  if (code !== 'en-IN') return false;
  if (wanted.kind === 'english') return hits < 2;
  if (!wanted.name) return true;
  if (!hits) return words(reply).length < 6;
  return name === wanted.name || !sure || hits < 2;
}
