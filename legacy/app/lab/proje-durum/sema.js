// sema.js: proje dosyası şeması (valibot). Saf mantık: DOM/GPU yok.
//
// Dosya biçimi (JSON): { version, nodes: [düğüm...], connections: [bağlantı...] } (çalışma durumu sözlük, dosya dizi).
// Tür başına parametre şeması config'teki `types`'tan türetilir (tek kaynak). Aralık dışı değer, bilinmeyen tür,
// var olmayan düğüme bağlantı ve yinelenen kimlik hata yolu (`nodes.3.params.opacity`) ile bildirilir.
import * as v from 'valibot';
import { projeDurum as defaultCfg } from './config.js';

const arrayItem = (input, key) => ({ type: 'array', origin: 'value', input, key, value: input[key] });
const objectItem = (input, key) => ({ type: 'object', origin: 'value', input, key, value: input[key] });

function paramSchema({ min, max }) {
  return v.optional(v.pipe(
    v.number(),
    v.finite(),
    v.minValue(min, `en az ${min} olmalı`),
    v.maxValue(max, `en çok ${max} olmalı`),
  ));
}

export function createProjectSchema(cfg = defaultCfg) {
  const id = v.pipe(
    v.string(),
    v.minLength(1),
    v.maxLength(cfg.idMaxLength),
    v.regex(new RegExp(cfg.idPattern), 'kimlik harfle başlamalı; harf, rakam, _ ve - içerebilir'),
  );

  // Tür → nesne şeması. variant('type') bilinmeyen türü `type` yoluna bağlar.
  const nodeOptions = Object.entries(cfg.types).map(([type, spec]) => v.strictObject({
    id,
    kind: v.literal(spec.kind),
    type: v.literal(type),
    name: v.pipe(v.string(), v.minLength(1), v.maxLength(cfg.nameMaxLength)),
    params: v.strictObject(Object.fromEntries(Object.entries(spec.params).map(([k, p]) => [k, paramSchema(p)]))),
  }));
  const node = v.variant('type', nodeOptions);

  const c = cfg.connection;
  const num = v.pipe(v.number(), v.finite(), v.minValue(c.range.min), v.maxValue(c.range.max));
  const connection = v.strictObject({
    id,
    signal: id,
    node: id,
    param: v.pipe(v.string(), v.minLength(1)),
    range: v.tuple([num, num]),
    smooth: v.pipe(v.number(), v.minValue(c.smooth.min), v.maxValue(c.smooth.max)),
    curve: v.picklist(c.curves),
    invert: v.boolean(),
  });

  // Bütünlük: yalnız şekil geçerliyse çalışır (typed). Tüm sorunlar tek geçişte, kendi yoluyla eklenir.
  const integrity = v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const { nodes, connections } = dataset.value;
    const byId = new Map();
    nodes.forEach((n, i) => {
      if (byId.has(n.id)) {
        addIssue({ message: `yinelenen düğüm kimliği: ${n.id}`, input: n.id, path: [objectItem(dataset.value, 'nodes'), arrayItem(nodes, i), objectItem(n, 'id')] });
      } else byId.set(n.id, n);
    });
    const seenConn = new Set();
    connections.forEach((cn, i) => {
      const at = (key) => [objectItem(dataset.value, 'connections'), arrayItem(connections, i), objectItem(cn, key)];
      if (seenConn.has(cn.id)) addIssue({ message: `yinelenen bağlantı kimliği: ${cn.id}`, input: cn.id, path: at('id') });
      seenConn.add(cn.id);
      const from = byId.get(cn.signal);
      const to = byId.get(cn.node);
      if (!from) addIssue({ message: `var olmayan düğüm: ${cn.signal}`, input: cn.signal, path: at('signal') });
      else if (from.kind !== 'signal') addIssue({ message: `${cn.signal} bir sinyal değil`, input: cn.signal, path: at('signal') });
      if (!to) addIssue({ message: `var olmayan düğüm: ${cn.node}`, input: cn.node, path: at('node') });
      else if (!(cn.param in cfg.types[to.type].params)) addIssue({ message: `${to.type} türünde "${cn.param}" parametresi yok`, input: cn.param, path: at('param') });
      if (cn.signal === cn.node) addIssue({ message: 'düğüm kendine bağlanamaz', input: cn.node, path: at('node') });
    });
  });

  return v.pipe(
    v.strictObject({ version: v.literal(cfg.schemaVersion), nodes: v.array(node), connections: v.array(connection) }),
    integrity,
  );
}

export const projectSchema = createProjectSchema();

/** → { ok: true, value } | { ok: false, errors: [{ path: 'nodes.0.params.opacity', message }] } */
export function validateProject(input, schema = projectSchema) {
  const r = v.safeParse(schema, input);
  if (r.success) return { ok: true, value: r.output };
  return { ok: false, errors: r.issues.map((issue) => ({ path: v.getDotPath(issue) ?? '', message: issue.message })) };
}
