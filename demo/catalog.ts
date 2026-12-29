import type { SnapshotKey, SnapshotEnvelope } from '../src/use-revision-read.js';

export type ReplyFormat = 'current' | 'old' | 'unsupported' | 'invalid';
export type View = 'drawing' | 'search' | 'supplier-history';
export type Receipt = Readonly<{receivedOn: string; clearedOn: string | null; quantity: string}>;
export type Part = Readonly<{code: string; name: string}>;
export type DeskData = {request: number} & (
  | {kind: 'drawing'; quantity: string}
  | {kind: 'search'; matches: readonly Part[]}
  | {kind: 'supplier-history'; receipts: readonly Receipt[]}
);

const parts = [
  {code:'0007', name:'Guide rail'},
  {code:'0012', name:'Rail stop'},
  {code:'0023', name:'Mounting plate'},
  {code:'0034', name:'Bearing housing'},
];

export const supplierEntity = (supplier: string, part: string, days: string) =>
  JSON.stringify([supplier,part,days]);

export function filters(key: SnapshotKey) {
  const [supplier,part,days] = JSON.parse(key.entity) as [string,string,string];
  return {supplier,part,days};
}

/** The fictional service takes its own snapshot of the selection when work starts. */
export function sampleReply(key: SnapshotKey, request: number, format: ReplyFormat = 'current'): SnapshotEnvelope {
  const echo = {...key};
  if (format === 'old') echo.snapshot = '40';
  if (format === 'unsupported') echo.contract = 'other.v2';
  const base = {kind:key.view,request};
  const invalid = format === 'invalid';
  if (key.view === 'search') {
    const matches = parts.filter(row => [row.code,row.name].join(' ').toLowerCase().includes(key.entity.toLowerCase()));
    return {key:echo, data:{...base,matches:invalid ? [{code:7,name:'Guide rail'}] : matches}};
  }
  const change = (key.plant === 'east' ? 1 : 0) + (key.workspace === 'lab' ? 3 : 0)
    + 2 * (Number(key.snapshot) - 41);
  if (key.view === 'drawing') {
    const quantity = change + (key.revision === 'A' ? 4 : 5);
    return {key:echo, data:{...base,quantity:invalid ? quantity : String(quantity)}};
  }
  const {supplier, part, days} = filters(key);
  const qty = 8 + change + (supplier === 'S8' ? 12 : 0) + (part === '0012' ? 5 : 0);
  const receipts = [
    {receivedOn:'2026-12-22', quantity:qty.toFixed(2), ...(!invalid && {clearedOn:null})},
    {receivedOn:'2026-12-06', quantity:'12', clearedOn:'2026-12-08'},
    {receivedOn:'2026-11-04', quantity:'0', clearedOn:'2026-11-05'},
  ].slice(0,days === '30' ? 2 : 3);
  return {key:echo, data:{...base,receipts}};
}

function record(value: unknown, ...required:string[]): Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !required.every(field=>Object.hasOwn(value,field))) throw new TypeError();
  return value as Record<string, unknown>;
}

function list<T>(value: unknown, decode:(row:unknown)=>T): T[] {
  if (!Array.isArray(value)) throw new TypeError();
  const rows:T[]=[];
  for(let i=0;i<value.length;i++){
    if(!Object.hasOwn(value,i)) throw new TypeError();
    rows.push(decode(value[i]));
  }
  return rows;
}

function text(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) throw new TypeError();
  return value;
}

function date(value: unknown) {
  const day = text(value,/^\d{4}-\d\d-\d\d$/);
  if (new Date(day).toISOString().slice(0,10) !== day) throw new TypeError();
  return day;
}

function receipt(value: unknown): Receipt {
  const row = record(value,'receivedOn','clearedOn','quantity');
  const receivedOn = date(row.receivedOn);
  const clearedOn = row.clearedOn === null ? null : date(row.clearedOn);
  if (clearedOn && clearedOn < receivedOn) throw new TypeError();
  return {receivedOn,clearedOn,quantity:text(row.quantity,/^\d+(?:\.\d+)?$/)};
}

function part(value: unknown): Part {
  const row = record(value,'code','name');
  return {code:text(row.code,/^\d{4}$/), name:text(row.name,/\S/)};
}

export function decodeDesk(key: SnapshotKey) {
  return (payload: unknown): DeskData => {
    const body = record(payload,'kind','request');
    const {kind,request} = body;
    if (kind !== key.view || typeof request !== 'number' || !Number.isSafeInteger(request) || request < 1) {
      throw new TypeError();
    }
    if (kind === 'drawing' && Object.hasOwn(body,'quantity')) return {kind,request,quantity:text(body.quantity,/^\d+$/)};
    if (kind === 'search' && Object.hasOwn(body,'matches')) return {kind,request,matches:list(body.matches,part)};
    if (kind === 'supplier-history' && Object.hasOwn(body,'receipts')) return {kind,request,receipts:list(body.receipts,receipt)};
    throw new TypeError();
  };
}
