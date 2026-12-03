// Parse Mirage's compact line output into a structured record.
//
//   <think>trace</think>
//   S key=value; key=value                      scene fields
//   E<n> name [#count] @position * <ref>... {key=value; ...}   entity (refs ground it)
//   R <a> predicate <b>                          relation between entity ids
//   V <actor> action [<target>]                  event (any other single-letter line with 2-3 fields)
//
// Reference tokens are mapped to "\u0001<index>\u0002" before parsing.

const REF = new RegExp(`${String.fromCharCode(1)}(\\d+)${String.fromCharCode(2)}`, 'g');

function kv(s) {
  const out = {};
  for (const part of s.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

const idOf = (s) => { const n = Number(String(s).replace(/^E/, '')); return Number.isInteger(n) ? n : String(s); };

export function parseRecord(ids, tokenizer, refBase, nObj) {
  // decode text runs, inserting ref markers
  let text = '';
  let run = [];
  const flush = () => { if (run.length) { text += tokenizer.decode(run); run = []; } };
  for (const id of ids) {
    if (id >= refBase) { flush(); text += `\u0001${id - refBase}\u0002`; } else run.push(id);
  }
  flush();
  const rec = { scene: {}, entities: [], relations: [], events: [], texts: [], reasoning: '' };
  const th = text.match(/<think>([\s\S]*?)(<\/think>|$)/);
  if (th) { rec.reasoning = th[1].trim(); text = text.slice(th.index + th[0].length); }
  for (let line of text.split('\n')) {
    line = line.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/^S\s+(.*)$/))) { Object.assign(rec.scene, kv(m[1])); continue; }
    if ((m = line.match(/^E(\d+)\s+(.*)$/))) {
      let rest = m[2];
      const ent = { id: Number(m[1]), name: '', position: '', refs: [], description: {}, count: null };
      const brace = rest.indexOf('{');
      if (brace >= 0) { ent.description = kv(rest.slice(brace + 1).replace(/\}\s*$/, '')); rest = rest.slice(0, brace); }
      for (const r of rest.matchAll(REF)) ent.refs.push(Number(r[1]));
      rest = rest.replace(REF, ' ');
      const star = rest.indexOf('*');
      if (star >= 0) rest = rest.slice(0, star);
      const at = rest.indexOf('@');
      if (at >= 0) { ent.position = rest.slice(at + 1).trim(); rest = rest.slice(0, at); }
      const cnt = rest.match(/#\s*(\d+)/);
      if (cnt) { ent.count = Number(cnt[1]); rest = rest.replace(/#\s*\d+/, ''); }
      ent.name = rest.trim();
      rec.entities.push(ent);
      continue;
    }
    if ((m = line.match(/^R\s+(\S+)\s+(\S+)\s+(\S+)/))) {
      rec.relations.push({ subject: idOf(m[1]), predicate: m[2], object: idOf(m[3]) });
      continue;
    }
    if ((m = line.match(/^T\s+(.*)$/))) { // text reference line: T <ref> [on] <entity>
      const r = [...m[1].matchAll(REF)].map((x) => Number(x[1]));
      const on = m[1].replace(REF, ' ').match(/(\d+)\s*$/);
      for (const k of r) if (k >= nObj) rec.texts.push({ index: k - nObj, on: on ? Number(on[1]) : null });
      continue;
    }
    if ((m = line.match(/^[A-Z]\s+(\S+)\s+(\S+)(?:\s+(\S+))?\s*$/))) {
      const ev = { actor: idOf(m[1]), action: m[2] };
      if (m[3] !== undefined) ev.target = idOf(m[3]);
      rec.events.push(ev);
    }
  }
  return rec;
}
