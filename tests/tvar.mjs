// Testy popisují chat po lidsku (vztah, pauza, podvod, rozepsano, reply). Model ho ale vrací zkráceně, ve tvaru REPLY.schema.
import { MOVES } from '../lib/prompt.mjs';

/** Popis chatu z testu → to, co na něj vrátí model. jina = druhý nápad, lepsi = který z nich model vybral. */
export function shortly({ kind = 'chat', cizi, podvod, vztah, pauza, odkud, tah = 'zareaguj', rozepsano, reply, jina, lepsi, last = '', lang = 'cs', situace = 's', problem = '' }) {
  const only = odkud === 'vi_jen_uzivatel' && MOVES[tah] !== 'vi_jen_uzivatel';
  return {
    co: kind !== 'chat' ? kind : podvod === 'ano' ? 'podvod' : cizi === 'ano' ? 'chat_kamarada' : vztah || 'nejasne',
    last,
    lang,
    draft: rozepsano || '',
    situace,
    tah: pauza === 'ano' ? 'oziv' : only ? 'uhni' : tah,
    prvni: reply || '',
    druha: jina || '',
    lepsi: lepsi || 'prvni',
    problem,
  };
}
